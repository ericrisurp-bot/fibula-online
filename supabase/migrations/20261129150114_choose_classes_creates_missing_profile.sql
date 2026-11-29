create or replace function public.fibula_choose_classes(p_primary_class text, p_secondary_class text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_lock private.fibula_class_locks%rowtype;
begin
  if v_user_id is null
    or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  if p_primary_class is null or p_secondary_class is null
    or p_primary_class not in ('guerreiro', 'mago', 'arqueiro', 'druida')
    or p_secondary_class not in ('guerreiro', 'mago', 'arqueiro', 'druida')
    or p_primary_class = p_secondary_class then
    raise exception 'Seleção de classes inválida.';
  end if;

  insert into public.fibula_profiles (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  perform 1 from public.fibula_profiles where user_id = v_user_id for update;
  if not found then
    raise exception 'Perfil não encontrado.';
  end if;

  select * into v_lock from private.fibula_class_locks where user_id = v_user_id;
  if found then
    if v_lock.primary_class = p_primary_class and v_lock.secondary_class = p_secondary_class then
      return jsonb_build_object('chosen', true, 'primary', v_lock.primary_class,
        'secondary', v_lock.secondary_class, 'source', v_lock.source);
    end if;
    raise exception 'As classes desta conta já foram escolhidas e são definitivas.';
  end if;

  insert into private.fibula_class_locks (user_id, primary_class, secondary_class, source)
  values (v_user_id, p_primary_class, p_secondary_class, 'player');

  update public.fibula_profiles
     set main_character = p_primary_class,
         updated_at = clock_timestamp()
   where user_id = v_user_id;

  insert into private.fibula_pd_loadouts (user_id, primary_class, secondary_class, updated_at)
  values (v_user_id, p_primary_class, p_secondary_class, clock_timestamp())
  on conflict (user_id) do update
    set primary_class = excluded.primary_class,
        secondary_class = excluded.secondary_class,
        updated_at = excluded.updated_at;

  return jsonb_build_object('chosen', true, 'primary', p_primary_class,
    'secondary', p_secondary_class, 'source', 'player');
end;
$function$;
