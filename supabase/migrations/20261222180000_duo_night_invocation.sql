-- Server-authoritative start time for leader-requested Duo night invocations.
-- The host is the only participant allowed to create an invocation. Both clients
-- read the same server timestamps; Realtime is only an invalidation signal.
alter table public.fibula_duo_match_sessions
  add column if not exists invocation_started_at timestamptz,
  add column if not exists invocation_starts_at timestamptz,
  add column if not exists invocation_night_number integer
    check (invocation_night_number is null or invocation_night_number >= 1),
  add column if not exists invocation_day_elapsed_seconds numeric
    check (invocation_day_elapsed_seconds is null or (invocation_day_elapsed_seconds >= 0 and invocation_day_elapsed_seconds <= 30));

create or replace function public.fibula_duo_request_night_invocation(
  p_match_id uuid,
  p_day_elapsed_seconds numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_room_id uuid;
  v_session public.fibula_duo_match_sessions%rowtype;
  v_player public.fibula_duo_match_players%rowtype;
  v_now timestamptz;
begin
  if v_user_id is null
    or (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão Arena não autorizada.';
  end if;
  if p_day_elapsed_seconds is null or p_day_elapsed_seconds < 0 or p_day_elapsed_seconds > 30 then
    raise exception 'A invocação só pode começar nos primeiros 30 segundos do dia.';
  end if;

  select s.room_id into v_room_id
    from public.fibula_duo_match_sessions s
   where s.match_id = p_match_id;
  if not found then
    raise exception 'Partida Duo não encontrada.';
  end if;

  -- Keep the same room -> session -> player lock order used by the other
  -- Duo lifecycle RPCs.
  perform 1
    from public.fibula_duo_rooms r
   where r.id = v_room_id
   for update;

  select s.* into v_session
    from public.fibula_duo_match_sessions s
   where s.match_id = p_match_id
   for update;
  if not found or v_session.status <> 'playing' then
    raise exception 'A partida Duo não está ativa.';
  end if;

  select p.* into v_player
    from public.fibula_duo_match_players p
   where p.match_id = p_match_id
     and p.user_id = v_user_id
   for update;
  if not found or v_player.player_status <> 'alive' then
    raise exception 'Somente um participante vivo pode invocar a noite.';
  end if;
  if v_player.role <> 'host' then
    raise exception 'Somente o líder pode invocar a noite no Duo.';
  end if;

  if v_session.invocation_night_number = v_session.current_night
    and v_session.invocation_starts_at is not null then
    return pg_catalog.jsonb_build_object(
      'accepted', true,
      'duplicate', true,
      'match_id', v_session.match_id,
      'invocation_night_number', v_session.invocation_night_number,
      'invocation_started_at', v_session.invocation_started_at,
      'invocation_starts_at', v_session.invocation_starts_at,
      'invocation_day_elapsed_seconds', v_session.invocation_day_elapsed_seconds,
      'server_now', pg_catalog.clock_timestamp()
    );
  end if;

  v_now := pg_catalog.clock_timestamp();
  update public.fibula_duo_match_sessions
     set invocation_started_at = v_now,
         invocation_starts_at = v_now + interval '10 seconds',
         invocation_night_number = current_night,
         invocation_day_elapsed_seconds = p_day_elapsed_seconds,
         updated_at = v_now
   where match_id = p_match_id
  returning * into v_session;

  return pg_catalog.jsonb_build_object(
    'accepted', true,
    'duplicate', false,
    'match_id', v_session.match_id,
    'invocation_night_number', v_session.invocation_night_number,
    'invocation_started_at', v_session.invocation_started_at,
    'invocation_starts_at', v_session.invocation_starts_at,
    'invocation_day_elapsed_seconds', v_session.invocation_day_elapsed_seconds,
    'server_now', pg_catalog.clock_timestamp()
  );
end;
$function$;

create or replace function public.fibula_duo_get_session_state(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_session public.fibula_duo_match_sessions%rowtype;
  v_player public.fibula_duo_match_players%rowtype;
begin
  if v_user_id is null
    or (select auth.jwt() ->> 'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão Arena não autorizada.';
  end if;

  select s.* into v_session
    from public.fibula_duo_match_sessions s
   where s.match_id = p_match_id;
  if not found then
    raise exception 'Partida Duo não encontrada.';
  end if;

  select p.* into v_player
    from public.fibula_duo_match_players p
   where p.match_id = p_match_id and p.user_id = v_user_id;
  if not found then
    raise exception 'Você não participa desta partida Duo.';
  end if;

  return pg_catalog.jsonb_build_object(
    'match_id', v_session.match_id,
    'status', v_session.status,
    'current_night', v_session.current_night,
    'cooperative_nights', v_session.cooperative_nights,
    'player_status', v_player.player_status,
    'player_seed', v_player.player_seed,
    'player_role', v_player.role,
    'horde_target', case when v_session.status = 'playing'
      and v_player.player_status = 'alive'
      then public.fibula_duo_player_horde_target(
        p_match_id, v_user_id, v_session.current_night
      ) else 0 end,
    'invocation_night_number', v_session.invocation_night_number,
    'invocation_started_at', v_session.invocation_started_at,
    'invocation_starts_at', v_session.invocation_starts_at,
    'invocation_day_elapsed_seconds', v_session.invocation_day_elapsed_seconds,
    'server_now', pg_catalog.clock_timestamp()
  );
end;
$function$;

revoke all on function public.fibula_duo_request_night_invocation(uuid, numeric) from public, anon;
grant execute on function public.fibula_duo_request_night_invocation(uuid, numeric) to authenticated;
revoke all on function public.fibula_duo_get_session_state(uuid) from public, anon;
grant execute on function public.fibula_duo_get_session_state(uuid) to authenticated;
