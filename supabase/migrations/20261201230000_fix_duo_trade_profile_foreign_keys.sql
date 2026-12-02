-- Duo trade participants use Arena identities stored in fibula_profiles.
-- The Duo room already references fibula_profiles(user_id); trade sessions
-- must reference the same identity source instead of this project's auth.users.

alter table public.fibula_duo_trade_sessions
  drop constraint if exists fibula_duo_trade_sessions_host_id_fkey,
  drop constraint if exists fibula_duo_trade_sessions_guest_id_fkey,
  drop constraint if exists fibula_duo_trade_sessions_requester_id_fkey;

alter table public.fibula_duo_trade_sessions
  add constraint fibula_duo_trade_sessions_host_id_fkey
    foreign key (host_id)
    references public.fibula_profiles(user_id)
    on delete cascade,
  add constraint fibula_duo_trade_sessions_guest_id_fkey
    foreign key (guest_id)
    references public.fibula_profiles(user_id)
    on delete cascade,
  add constraint fibula_duo_trade_sessions_requester_id_fkey
    foreign key (requester_id)
    references public.fibula_profiles(user_id)
    on delete cascade;
