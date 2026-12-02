-- Duo lobby lifecycle: both players return to Solo on leave/kick,
-- and unaccepted invitations expire after exactly 20 seconds.
-- Coordinated matches keep their existing per-player disconnect behavior.

create or replace function public.fibula_duo_expire_stale()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_duo_lobby_heartbeat_timeout constant interval := interval '45 seconds';
  v_duo_empty_invite_timeout constant interval := interval '20 seconds';
  v_duo_match_heartbeat_timeout constant interval := interval '90 seconds';
  v_now timestamptz := pg_catalog.now();
begin
  if (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  -- Before a coordinated session exists, retain legacy startup cleanup.
  -- Once it exists, match heartbeat remains the sole authority for disconnects.
  update public.fibula_duo_rooms r
     set phase = 'finished',
         finished_at = v_now,
         updated_at = v_now
   where r.phase in ('starting', 'playing')
     and not exists (
       select 1
         from public.fibula_duo_match_sessions s
        where s.room_id = r.id
          and s.status = 'playing'
     )
     and exists (
       select 1
         from public.fibula_duo_room_participants p
        where p.room_id = r.id
          and p.left_at is null
          and p.last_seen_at < v_now - v_duo_match_heartbeat_timeout
     );

  update public.fibula_duo_room_participants p
     set left_at = v_now, ready = false
   where p.left_at is null
     and exists (
       select 1 from public.fibula_duo_rooms r
        where r.id = p.room_id and r.phase = 'finished' and r.finished_at = v_now
     );

  -- Cancel a lobby when its host stops heartbeating.
  update public.fibula_duo_rooms r
     set phase = 'cancelled', finished_at = v_now, updated_at = v_now
   where r.phase = 'lobby'
     and exists (
       select 1 from public.fibula_duo_room_participants p
        where p.room_id = r.id
          and p.user_id = r.host_id
          and p.role = 'host'
          and p.left_at is null
          and p.last_seen_at < v_now - v_duo_lobby_heartbeat_timeout
     );

  -- An unaccepted invite is valid for 20 seconds from room creation.
  update public.fibula_duo_rooms r
     set phase = 'cancelled', finished_at = v_now, updated_at = v_now
   where r.phase = 'lobby'
     and r.guest_id is null
     and r.created_at <= v_now - v_duo_empty_invite_timeout;

  -- Close every participant in lobbies cancelled by either rule.
  update public.fibula_duo_room_participants p
     set left_at = v_now, ready = false
   where p.left_at is null
     and exists (
       select 1 from public.fibula_duo_rooms r
        where r.id = p.room_id and r.phase = 'cancelled' and r.finished_at = v_now
     );

  -- A stale guest leaves the lobby; host and guest return to Solo together.
  update public.fibula_duo_rooms r
     set phase = 'cancelled', finished_at = v_now, updated_at = v_now
   where r.phase = 'lobby'
     and r.guest_id is not null
     and exists (
       select 1 from public.fibula_duo_room_participants p
        where p.room_id = r.id
          and p.user_id = r.guest_id
          and p.role = 'guest'
          and p.left_at is null
          and p.last_seen_at < v_now - v_duo_lobby_heartbeat_timeout
     );

  update public.fibula_duo_room_participants p
     set left_at = v_now, ready = false
   where p.left_at is null
     and exists (
       select 1 from public.fibula_duo_rooms r
        where r.id = p.room_id and r.phase = 'cancelled' and r.finished_at = v_now
     );
end;
$function$;

revoke all on function public.fibula_duo_expire_stale() from public, anon, authenticated;

create or replace function public.fibula_list_duo_invites()
returns table(room_id uuid, host_id uuid, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_duo_lobby_heartbeat_timeout constant interval := interval '45 seconds';
  v_duo_empty_invite_timeout constant interval := interval '20 seconds';
begin
  perform public.fibula_duo_expire_stale();

  if v_user_id is null
    or (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  return query
  select r.id, r.host_id, r.created_at
    from public.fibula_duo_rooms r
   where r.phase = 'lobby'
     and r.guest_id is null
     and r.kicked_guest_id is distinct from v_user_id
     and r.invited_user_id = v_user_id
     and r.created_at > pg_catalog.now() - v_duo_empty_invite_timeout
     and exists (
       select 1 from public.fibula_duo_room_participants p
        where p.room_id = r.id
          and p.user_id = r.host_id
          and p.role = 'host'
          and p.left_at is null
          and p.last_seen_at >= pg_catalog.now() - v_duo_lobby_heartbeat_timeout
     )
     and exists (
       select 1 from public.fibula_friend_requests f
        where f.status = 'accepted'
          and (
            (f.sender_id = r.host_id and f.receiver_id = v_user_id)
            or (f.receiver_id = r.host_id and f.sender_id = v_user_id)
          )
     )
   order by r.created_at desc;
end;
$function$;

revoke all on function public.fibula_list_duo_invites() from public, anon;
grant execute on function public.fibula_list_duo_invites() to authenticated;

-- Lobby exit cancels the entire team. During a coordinated match, only the
-- departing player disconnects; any living partner continues the same match.
create or replace function public.fibula_leave_duo_room(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_room public.fibula_duo_rooms%rowtype;
  v_session public.fibula_duo_match_sessions%rowtype;
  v_has_session boolean := false;
  v_role text;
  v_player_status text;
  v_alive_count integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  perform public.fibula_duo_expire_stale();

  if v_user_id is null
    or (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  select r.* into v_room
    from public.fibula_duo_rooms r
   where r.id = p_room_id
   for update;
  if not found then
    raise exception 'Sala Duo não encontrada.';
  end if;

  select s.* into v_session
    from public.fibula_duo_match_sessions s
   where s.room_id = p_room_id
   for update;
  v_has_session := found;

  select p.role into v_role
    from public.fibula_duo_room_participants p
   where p.room_id = p_room_id
     and p.user_id = v_user_id
     and p.left_at is null
   for update;
  if not found then
    raise exception 'Você não participa desta sala.';
  end if;

  if v_has_session and v_session.status = 'playing' then
    select p.player_status into v_player_status
      from public.fibula_duo_match_players p
     where p.match_id = v_session.match_id
       and p.user_id = v_user_id
     for update;
    if not found then
      raise exception 'Você não participa desta partida Duo.';
    end if;

    if v_player_status = 'alive' then
      update public.fibula_duo_match_players
         set player_status = 'disconnected', ended_at = v_now
       where match_id = v_session.match_id
         and user_id = v_user_id
         and player_status = 'alive';
    end if;

    update public.fibula_duo_room_participants
       set left_at = v_now, ready = false
     where room_id = p_room_id
       and user_id = v_user_id
       and left_at is null;

    select count(*)::integer into v_alive_count
      from public.fibula_duo_match_players p
     where p.match_id = v_session.match_id
       and p.player_status = 'alive';

    if v_alive_count = 0 then
      update public.fibula_duo_match_sessions
         set status = 'finished', finished_at = v_now, updated_at = v_now
       where match_id = v_session.match_id and status = 'playing';

      update public.fibula_duo_rooms
         set phase = 'finished', finished_at = v_now, updated_at = v_now
       where id = p_room_id;

      update public.fibula_duo_room_participants
         set left_at = coalesce(left_at, v_now), ready = false
       where room_id = p_room_id;
    end if;

    return true;
  end if;

  if v_has_session then
    update public.fibula_duo_rooms
       set phase = 'finished',
           finished_at = coalesce(finished_at, v_now),
           updated_at = v_now
     where id = p_room_id;
    update public.fibula_duo_room_participants
       set left_at = coalesce(left_at, v_now), ready = false
     where room_id = p_room_id;
  elsif v_room.phase in ('starting', 'playing') then
    update public.fibula_duo_rooms
       set phase = 'finished', finished_at = v_now, updated_at = v_now
     where id = p_room_id;
    update public.fibula_duo_room_participants
       set left_at = v_now, ready = false
     where room_id = p_room_id and left_at is null;
  elsif v_room.phase = 'finished' then
    update public.fibula_duo_room_participants
       set left_at = coalesce(left_at, v_now), ready = false
     where room_id = p_room_id;
  else
    update public.fibula_duo_rooms
       set phase = 'cancelled', finished_at = v_now, updated_at = v_now
     where id = p_room_id and phase = 'lobby';
    update public.fibula_duo_room_participants
       set left_at = v_now, ready = false
     where room_id = p_room_id and left_at is null;
  end if;

  return true;
end;
$function$;

-- A kick is also a full lobby cancellation: both players become Solo.
-- The function remains unavailable once the match has started.
create or replace function public.fibula_kick_duo_guest(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_room public.fibula_duo_rooms%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_user_id is null
    or (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  select r.* into v_room
    from public.fibula_duo_rooms r
   where r.id = p_room_id
   for update;

  if not found then
    raise exception 'Sala Duo não encontrada.';
  end if;
  if v_room.host_id <> v_user_id then
    raise exception 'Somente o anfitrião pode expulsar o convidado.';
  end if;
  if v_room.phase <> 'lobby' or v_room.guest_id is null then
    raise exception 'Só é possível expulsar um parceiro conectado no lobby.';
  end if;

  update public.fibula_duo_room_participants
     set left_at = v_now, ready = false
   where room_id = p_room_id
     and user_id = v_room.guest_id
     and role = 'guest'
     and left_at is null;

  if not found then
    raise exception 'O convidado não está mais ativo nesta sala.';
  end if;

  update public.fibula_duo_room_participants
     set left_at = v_now, ready = false
   where room_id = p_room_id
     and user_id = v_room.host_id
     and role = 'host'
     and left_at is null;

  update public.fibula_duo_rooms
     set phase = 'cancelled',
         finished_at = v_now,
         guest_id = null,
         kicked_guest_id = v_room.guest_id,
         updated_at = v_now
   where id = p_room_id
     and phase = 'lobby'
     and host_id = v_user_id;

  if not found then
    raise exception 'Não foi possível atualizar a sala Duo.';
  end if;

  return true;
end;
$function$;

revoke all on function public.fibula_kick_duo_guest(uuid) from public, anon;
grant execute on function public.fibula_kick_duo_guest(uuid) to authenticated;
