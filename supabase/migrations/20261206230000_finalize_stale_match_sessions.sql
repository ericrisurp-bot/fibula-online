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

create unique index if not exists fibula_solo_match_sessions_one_started_per_user_idx
  on public.fibula_solo_match_sessions (user_id)
  where status = 'started';

-- Profile creation/switching must use the same heartbeat lease as the
-- scheduled cleanup. Expire stale Solo sessions synchronously so an old
-- 'started' row cannot block a profile change until the cron's next tick.
create or replace function private.fibula_profile_assert_can_switch(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  perform public.fibula_duo_expire_stale();

  if exists (
    select 1
      from public.fibula_duo_room_participants p
      join public.fibula_duo_rooms r on r.id = p.room_id
     where p.user_id = p_user_id
       and p.left_at is null
       and r.phase in ('lobby', 'starting', 'playing')
  ) then
    raise exception 'Saia do Duo antes de trocar de perfil.';
  end if;

  with stale_sessions as (
    update public.fibula_solo_match_sessions s
       set status = 'abandoned',
           completed_at = v_now,
           kills = null,
           survival_nights = null
     where s.user_id = p_user_id
       and s.status = 'started'
       and s.last_seen_at < v_now - interval '5 minutes'
    returning s.id, s.last_seen_at
  )
  insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
  select p_user_id, stale.id, 'heartbeat_timeout_abandoned',
         pg_catalog.jsonb_build_object(
           'reason', 'profile_switch_guard_cleanup',
           'last_seen_at', stale.last_seen_at
         )
    from stale_sessions stale;

  if exists (
    select 1
      from public.fibula_solo_match_sessions s
     where s.user_id = p_user_id
       and s.status = 'started'
       and s.last_seen_at >= v_now - interval '5 minutes'
  ) then
    raise exception 'Termine ou abandone a partida atual antes de trocar de perfil.';
  end if;
end;
$function$;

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
  perform private.fibula_assert_profile_epoch();
  if v_user_id is null
    or (select auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  insert into public.fibula_profiles (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  -- Serialize starts without taking the profile row lock used by result
  -- finalization, avoiding a profile/session lock-order deadlock.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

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
  v_last_seen_at timestamptz;
begin
  perform private.fibula_assert_profile_epoch();
  if v_user_id is null
    or (select auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  select s.status, s.last_seen_at into v_status, v_last_seen_at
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

  if v_last_seen_at < pg_catalog.clock_timestamp() - interval '5 minutes' then
    update public.fibula_solo_match_sessions
       set status = 'abandoned',
           completed_at = pg_catalog.clock_timestamp(),
           kills = null,
           survival_nights = null
     where id = p_session_id
       and user_id = v_user_id
       and status = 'started';

    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'heartbeat_timeout_abandoned', pg_catalog.jsonb_build_object(
      'reason', 'heartbeat_arrived_after_timeout',
      'last_seen_at', v_last_seen_at
    ));
    return 'abandoned';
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

create or replace function public.fibula_finish_solo_match(
  p_session_id uuid,
  p_kills integer,
  p_survival_nights integer,
  p_ruleset_version text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_session public.fibula_solo_match_sessions%rowtype;
  v_now timestamptz := clock_timestamp();
  v_elapsed_seconds numeric;
  v_max_started_nights integer;
  v_max_survival_nights integer;
  v_max_kills integer := 0;
  v_night_index integer;
  v_night_target integer;
  v_night_elapsed numeric;
  v_progress numeric;
  v_stage_progress numeric;
  v_completed_stages integer;
  v_scheduled_fraction numeric;
  v_distribution numeric[] := array[0.30, 0.20, 0.25, 0.15, 0.10];
begin
  perform private.fibula_assert_profile_epoch();
  if v_user_id is null
    or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  select *
    into v_session
    from public.fibula_solo_match_sessions
   where id = p_session_id
     and user_id = v_user_id
   for update;

  if not found then
    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'unknown_session', jsonb_build_object(
      'kills', p_kills, 'survival_nights', p_survival_nights
    ));
    return 'rejected';
  end if;

  if v_session.status <> 'started' then
    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'duplicate_submission', jsonb_build_object(
      'status', v_session.status, 'kills', p_kills, 'survival_nights', p_survival_nights
    ));
    return 'duplicate';
  end if;

  if v_session.last_seen_at < v_now - interval '5 minutes' then
    update public.fibula_solo_match_sessions
       set status = 'abandoned', completed_at = v_now,
           kills = null, survival_nights = null
     where id = p_session_id and status = 'started';

    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'heartbeat_timeout_abandoned', jsonb_build_object(
      'reason', 'finish_arrived_after_heartbeat_timeout',
      'last_seen_at', v_session.last_seen_at
    ));
    return 'rejected';
  end if;

  v_elapsed_seconds := greatest(0, extract(epoch from (v_now - v_session.started_at)));

  if p_kills is null or p_kills < 0
    or p_survival_nights is null or p_survival_nights < 0
    or p_ruleset_version is distinct from v_session.ruleset_version
    or p_ruleset_version is distinct from 'solo-v1' then
    update public.fibula_solo_match_sessions
       set status = 'rejected', completed_at = v_now,
           kills = p_kills, survival_nights = p_survival_nights
     where id = p_session_id;

    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'invalid_summary_or_ruleset', jsonb_build_object(
      'kills', p_kills, 'survival_nights', p_survival_nights,
      'submitted_ruleset', p_ruleset_version,
      'session_ruleset', v_session.ruleset_version,
      'elapsed_seconds', v_elapsed_seconds
    ));
    return 'rejected';
  end if;

  -- CONFIG.dayNight: ciclo nominal 90s, mas uma noite concluída pode encerrar
  -- após 30s de spawns + 5s de transição + 60s de dia. Para o limite máximo,
  -- considera início já durante a noite e encerramento imediato após a última leva.
  v_max_started_nights := floor(v_elapsed_seconds / 95)::integer + 1;
  v_max_survival_nights := floor((v_elapsed_seconds + 60) / 95)::integer;

  -- CONFIG.dayNight.firstNightSpawnCount=5, addedPerNight=5,
  -- nightSpawnDuration=30 e distribuição [0.30,0.20,0.25,0.15,0.10].
  -- Reproduz o teto de inimigos que poderiam ter sido agendados até o tempo do servidor.
  for v_night_index in 1..v_max_started_nights loop
    v_night_elapsed := v_elapsed_seconds - ((v_night_index - 1) * 95);
    if v_night_elapsed < 0 then
      exit;
    end if;

    v_progress := least(1, greatest(0, v_night_elapsed / 30));
    v_stage_progress := v_progress * 5;
    v_completed_stages := least(5, floor(v_stage_progress)::integer);
    v_scheduled_fraction := 0;

    if v_completed_stages > 0 then
      for stage_index in 1..v_completed_stages loop
        v_scheduled_fraction := v_scheduled_fraction + v_distribution[stage_index];
      end loop;
    end if;

    if v_completed_stages < 5 then
      v_scheduled_fraction := v_scheduled_fraction
        + v_distribution[v_completed_stages + 1] * (v_stage_progress - v_completed_stages);
    end if;

    v_night_target := 5 + ((v_night_index - 1) * 5);
    v_max_kills := v_max_kills + least(
      v_night_target,
      ceil(v_night_target * v_scheduled_fraction)::integer
    );
  end loop;

  if p_survival_nights > v_max_survival_nights or p_kills > v_max_kills then
    update public.fibula_solo_match_sessions
       set status = 'rejected', completed_at = v_now,
           kills = p_kills, survival_nights = p_survival_nights
     where id = p_session_id;

    insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
    values (v_user_id, p_session_id, 'impossible_match_result', jsonb_build_object(
      'reported_kills', p_kills,
      'maximum_possible_kills', v_max_kills,
      'reported_survival_nights', p_survival_nights,
      'maximum_possible_survival_nights', v_max_survival_nights,
      'elapsed_seconds', v_elapsed_seconds,
      'ruleset_version', p_ruleset_version
    ));
    return 'rejected';
  end if;

  update public.fibula_solo_match_sessions
     set status = 'accepted', completed_at = v_now,
         kills = p_kills, survival_nights = p_survival_nights
   where id = p_session_id;

  insert into public.fibula_solo_match_results (user_id, match_id, kills, survival_nights)
  values (v_user_id, p_session_id, p_kills, p_survival_nights)
  on conflict (user_id, match_id) do nothing;

  if found then
    update public.fibula_profiles
       set kills = kills + p_kills,
           highest_survival_level = greatest(highest_survival_level, p_survival_nights),
           updated_at = v_now
     where user_id = v_user_id;
    return 'accepted';
  end if;

  insert into public.fibula_solo_match_alerts (user_id, session_id, alert_type, details)
  values (v_user_id, p_session_id, 'duplicate_result_record', jsonb_build_object(
    'kills', p_kills, 'survival_nights', p_survival_nights
  ));
  return 'duplicate';
end;
$function$;

revoke all on function public.fibula_finish_solo_match(uuid, integer, integer, text) from public, anon;
grant execute on function public.fibula_finish_solo_match(uuid, integer, integer, text) to authenticated;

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

  -- Follow the live Duo lock order (room -> session -> room participant -> player)
  -- so cleanup cannot deadlock with heartbeat, report, or explicit leave RPCs.
  perform 1
    from public.fibula_duo_rooms r
   where r.phase in ('starting', 'playing')
     and (
       exists (
         select 1 from public.fibula_duo_match_sessions s
          where s.room_id = r.id and s.status = 'playing'
       )
       or exists (
         select 1 from public.fibula_duo_room_participants p
          where p.room_id = r.id
            and p.left_at is null
            and p.last_seen_at < v_now - interval '90 seconds'
       )
     )
   order by r.id
   for update of r;

  perform 1
    from public.fibula_duo_match_sessions s
    join public.fibula_duo_rooms r on r.id = s.room_id
   where s.status = 'playing'
   order by r.id
   for update of s;

  perform 1
    from public.fibula_duo_room_participants p
    join public.fibula_duo_rooms r on r.id = p.room_id
   where r.phase in ('starting', 'playing')
     and p.left_at is null
   order by p.room_id, p.user_id
   for update of p;

  perform 1
    from public.fibula_duo_match_players p
    join public.fibula_duo_match_sessions s on s.match_id = p.match_id
   where s.status = 'playing'
     and p.player_status = 'alive'
   order by p.match_id, p.user_id
   for update of p;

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
  ), closed_participants as (
    update public.fibula_duo_room_participants p
       set left_at = coalesce(p.left_at, v_now),
           ready = false
      from terminal t
     where p.room_id = t.room_id
       and p.left_at is null
    returning p.user_id
  )
  select count(*)::integer into v_duo_closed from terminal;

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
