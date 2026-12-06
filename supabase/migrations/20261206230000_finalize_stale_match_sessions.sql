-- Ensure every started match has a server-side liveness signal and a bounded lifetime.
-- Solo uses a 30s client heartbeat and a 5m stale timeout. Duo keeps its existing
-- per-player 5s heartbeat; this worker closes a whole Duo session only when no
-- living participant remains or every living participant has gone stale.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

alter table public.fibula_solo_match_sessions
  add column if not exists last_seen_at timestamptz not null default pg_catalog.clock_timestamp();

create index if not exists fibula_solo_match_sessions_heartbeat_idx
  on public.fibula_solo_match_sessions (user_id, last_seen_at)
  where status = 'started';

-- Before enforcing the single-open-session invariant, recover duplicate legacy
-- sessions while preserving the newest session per player for a 5m rollout grace.
with ranked as (
  select s.id,
         s.user_id,
         row_number() over (partition by s.user_id order by s.started_at desc, s.id desc) as position
    from public.fibula_solo_match_sessions s
   where s.status = 'started'
), recovered as (
  update public.fibula_solo_match_sessions s
     set status = 'abandoned',
         completed_at = pg_catalog.clock_timestamp(),
         kills = null,
         survival_nights = null
    from ranked r
   where s.id = r.id
     and r.position > 1
  returning s.user_id, s.id
)
insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
select user_id, id, 'legacy_duplicate_abandoned',
       pg_catalog.jsonb_build_object('reason', 'multiple_started_sessions_during_lifecycle_migration')
  from recovered;

-- The surviving legacy session receives a short grace period to send its first
-- heartbeat after the client update is deployed.
update public.fibula_solo_match_sessions
   set last_seen_at = pg_catalog.clock_timestamp()
 where status = 'started';

create or replace function public.fibula_start_solo_match()
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_session_id uuid := pg_catalog.gen_random_uuid();
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_user_id is null
    or (select auth.jwt()->>'iss') is distinct from 'https://jkbplwnklzhayzghizwh.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  insert into public.fibula_profiles (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  -- Serialize starts for the same account, then expire stale rows before
  -- checking the one-open-session invariant.
  perform 1
    from public.fibula_profiles p
   where p.user_id = v_user_id
   for update;

  with stale as (
    update public.fibula_solo_match_sessions s
       set status = 'abandoned',
           completed_at = v_now,
           kills = null,
           survival_nights = null
     where s.user_id = v_user_id
       and s.status = 'started'
       and s.last_seen_at < v_now - interval '5 minutes'
    returning s.id, s.user_id
  )
  insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
  select user_id, id, 'heartbeat_timeout_abandoned',
         pg_catalog.jsonb_build_object('reason', 'stale_before_new_match')
    from stale;

  if exists (
    select 1
      from public.fibula_solo_match_sessions s
     where s.user_id = v_user_id
       and s.status = 'started'
  ) then
    raise exception 'Você já possui uma partida Solo ativa.';
  end if;

  insert into public.fibula_solo_match_sessions (id, user_id, ruleset_version, last_seen_at)
  values (v_session_id, v_user_id, 'solo-v1', v_now);

  return v_session_id;
end;
$function$;

create or replace function public.fibula_solo_match_heartbeat(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_status text;
begin
  if v_user_id is null
    or (select auth.jwt()->>'iss') is distinct from 'https://jkbplwnklzhayzghizwh.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  select s.status into v_status
    from public.fibula_solo_match_sessions s
   where s.id = p_session_id
     and s.user_id = v_user_id
   for update;

  if not found then
    return 'rejected';
  end if;

  if v_status <> 'started' then
    return v_status;
  end if;

  update public.fibula_solo_match_sessions
     set last_seen_at = pg_catalog.clock_timestamp()
   where id = p_session_id
     and user_id = v_user_id
     and status = 'started';

  if found then
    return 'started';
  end if;

  select s.status into v_status
    from public.fibula_solo_match_sessions s
   where s.id = p_session_id
     and s.user_id = v_user_id;

  return coalesce(v_status, 'rejected');
end;
$function$;

revoke all on function public.fibula_solo_match_heartbeat(uuid) from public, anon;
grant execute on function public.fibula_solo_match_heartbeat(uuid) to authenticated;

-- Scheduled by pg_cron. No client JWT is expected or trusted in this function.
create or replace function public.fibula_cleanup_stale_match_sessions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_solo_abandoned integer := 0;
  v_duo_closed integer := 0;
  v_startup_rooms_closed integer := 0;
begin
  with stale as (
    update public.fibula_solo_match_sessions s
       set status = 'abandoned',
           completed_at = v_now,
           kills = null,
           survival_nights = null
     where s.status = 'started'
       and s.last_seen_at < v_now - interval '5 minutes'
    returning s.user_id, s.id
  ), alerts as (
    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    select user_id, id, 'heartbeat_timeout_abandoned',
           pg_catalog.jsonb_build_object('reason', 'scheduled_stale_session_cleanup')
      from stale
    returning id
  )
  select count(*)::integer into v_solo_abandoned from stale;

  -- Duo already detects a stale peer from the surviving player's heartbeat.
  -- This scheduled fallback handles the case where nobody remains online to
  -- trigger that logic. A living player is disconnected only after 90s stale.
  update public.fibula_duo_match_players p
     set player_status = 'disconnected',
         ended_at = v_now
    from public.fibula_duo_match_sessions s
   where s.match_id = p.match_id
     and s.status = 'playing'
     and p.player_status = 'alive'
     and p.last_seen_at < v_now - interval '90 seconds';

  with terminal as (
    update public.fibula_duo_match_sessions s
       set status = case
             when exists (
               select 1 from public.fibula_duo_match_players p
                where p.match_id = s.match_id
                  and p.player_status = 'disconnected'
             ) then 'aborted'
             else 'finished'
           end,
           finished_at = v_now,
           updated_at = v_now
     where s.status = 'playing'
       and not exists (
         select 1 from public.fibula_duo_match_players p
          where p.match_id = s.match_id
            and p.player_status = 'alive'
       )
    returning s.match_id, s.room_id
  ), closed_rooms as (
    update public.fibula_duo_rooms r
       set phase = 'finished',
           finished_at = v_now,
           updated_at = v_now
      from terminal t
     where r.id = t.room_id
    returning r.id
  )
  update public.fibula_duo_room_participants p
     set left_at = coalesce(p.left_at, v_now),
         ready = false
    from terminal t
   where p.room_id = t.room_id
     and p.left_at is null;

  get diagnostics v_duo_closed = row_count;

  -- Also close the rare startup room whose coordinated session was never
  -- created because both clients disappeared during initialization.
  update public.fibula_duo_rooms r
     set phase = 'finished',
         finished_at = v_now,
         updated_at = v_now
   where r.phase in ('starting', 'playing')
     and not exists (
       select 1 from public.fibula_duo_match_sessions s
        where s.room_id = r.id
          and s.status = 'playing'
     )
     and exists (
       select 1 from public.fibula_duo_room_participants p
        where p.room_id = r.id
          and p.left_at is null
          and p.last_seen_at < v_now - interval '90 seconds'
     );

  get diagnostics v_startup_rooms_closed = row_count;

  update public.fibula_duo_room_participants p
     set left_at = coalesce(p.left_at, v_now),
         ready = false
   where p.left_at is null
     and exists (
       select 1 from public.fibula_duo_rooms r
        where r.id = p.room_id
          and r.phase = 'finished'
          and r.finished_at = v_now
     );

  return pg_catalog.jsonb_build_object(
    'solo_abandoned', v_solo_abandoned,
    'duo_sessions_closed', v_duo_closed,
    'duo_startup_rooms_closed', v_startup_rooms_closed
  );
end;
$function$;

revoke all on function public.fibula_cleanup_stale_match_sessions() from public, anon, authenticated;

-- One minute cadence bounds the cleanup delay after the stale threshold.
select cron.schedule(
  'fibula-match-session-cleanup',
  '* * * * *',
  'select public.fibula_cleanup_stale_match_sessions();'
);
