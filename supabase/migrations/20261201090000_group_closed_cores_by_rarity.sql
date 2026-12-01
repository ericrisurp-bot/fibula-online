-- Closed cores share one inventory identity per rarity.
-- Their category/model are no longer assigned at drop time; the reveal RPC rolls them.
-- Existing closed-core quantities are consolidated without changing revealed cores
-- or any unrelated/malformed inventory entries.

update public.fibula_house_storage h
set inventory = (
  select coalesce(jsonb_agg(merged.entry order by merged.first_ordinal), '[]'::jsonb)
  from (
    select
      jsonb_build_object(
        'itemId', 'core:' || split_part(e.value->>'itemId', ':', 2),
        'quantity', sum((e.value->>'quantity')::numeric)
      ) as entry,
      min(e.ordinality) as first_ordinal
    from jsonb_array_elements(case when jsonb_typeof(h.inventory) = 'array' then h.inventory else '[]'::jsonb end) with ordinality as e(value, ordinality)
    where coalesce(e.value->>'itemId', '') ~ '^core:(normal|common|uncommon|rare|legendary)(:(weapon:(espada|arco|cajado)|armor|accessory))?$'
      and coalesce(e.value->>'quantity', '') ~ '^[1-9][0-9]*$'
    group by split_part(e.value->>'itemId', ':', 2)

    union all

    select e.value as entry, e.ordinality as first_ordinal
    from jsonb_array_elements(case when jsonb_typeof(h.inventory) = 'array' then h.inventory else '[]'::jsonb end) with ordinality as e(value, ordinality)
    where not (
      coalesce(e.value->>'itemId', '') ~ '^core:(normal|common|uncommon|rare|legendary)(:(weapon:(espada|arco|cajado)|armor|accessory))?$'
      and coalesce(e.value->>'quantity', '') ~ '^[1-9][0-9]*$'
    )
  ) as merged
), updated_at = now()
where jsonb_typeof(h.inventory) = 'array'
  and exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(h.inventory) = 'array' then h.inventory else '[]'::jsonb end) as e(value)
    where coalesce(e.value->>'itemId', '') ~ '^core:(normal|common|uncommon|rare|legendary):(weapon:(espada|arco|cajado)|armor|accessory)$'
  );

create or replace function public.fibula_core_reveal(p_item_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_inv jsonb;
  v_rarity text;
  v_source_item_id text;
  v_category text;
  v_model text;
  v_ref numeric;
  v_surp boolean;
  v_pool text[];
  v_attrs jsonb := '[]'::jsonb;
  v_key text;
  v_i int;
  v_count int;
  v_value numeric;
  v_core jsonb;
  v_new_id text;
  v_types text[];
  v_idx int := -1;
  v_el jsonb;
  v_pos int := 0;
  v_qty bigint;
  v_next jsonb := '[]'::jsonb;
  v_etype text;
  v_cotton text;
  v_ctotal bigint := 0;
  v_cleft bigint := 5;
  v_take bigint;
  v_clabel text;
begin
  if v_uid is null
    or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;

  if p_item_id is null then
    raise exception 'Núcleo inválido.';
  end if;

  if p_item_id ~ '^core:(normal|common|uncommon|rare|legendary)$'
    or p_item_id ~ '^core:(normal|common|uncommon|rare|legendary):(weapon:(espada|arco|cajado)|armor|accessory)$' then
    v_rarity := split_part(p_item_id, ':', 2);
    v_source_item_id := 'core:' || v_rarity;
  else
    raise exception 'Núcleo inválido.';
  end if;

  v_ref := case v_rarity
    when 'normal' then 0.2
    when 'common' then 0.4
    when 'uncommon' then 0.6
    when 'rare' then 0.8
    else 1
  end;

  select inventory into v_inv
  from public.fibula_house_storage
  where user_id = v_uid
  for update;

  if v_inv is null or jsonb_typeof(v_inv) <> 'array' then
    raise exception 'Baú não encontrado.';
  end if;

  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_el->>'itemId' in (v_source_item_id, p_item_id)
      and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_idx := v_pos;
      v_qty := (v_el->>'quantity')::bigint;
      exit;
    end if;
    v_pos := v_pos + 1;
  end loop;

  if v_idx < 0 then
    raise exception 'Este núcleo não está mais no Baú.';
  end if;

  v_cotton := case when v_rarity = 'normal' then 'cotton' else 'cotton:' || v_rarity end;
  v_clabel := case v_rarity
    when 'normal' then 'Normal'
    when 'common' then 'Comum'
    when 'uncommon' then 'Incomum'
    when 'rare' then 'Rara'
    else 'Lendária'
  end;

  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_el->>'itemId' = v_cotton
      and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_ctotal := v_ctotal + (v_el->>'quantity')::bigint;
    end if;
  end loop;

  if v_ctotal < 5 then
    raise exception 'Faltam % algodões % para polir.', 5 - v_ctotal, v_clabel;
  end if;

  if v_qty > 1 and jsonb_array_length(v_inv) >= 120 then
    raise exception 'Baú cheio: libere um espaço para revelar o núcleo';
  end if;

  -- Category and weapon model are rolled only after the player confirms reveal.
  v_category := case floor(random() * 3)::int
    when 0 then 'weapon'
    when 1 then 'armor'
    else 'accessory'
  end;
  if v_category = 'weapon' then
    v_types := array['espada', 'arco', 'cajado'];
    v_model := v_types[1 + floor(random() * array_length(v_types, 1))::int];
  end if;

  v_surp := random() < 0.02;

  if v_category = 'weapon' then
    v_pool := case v_model
      when 'espada' then array['forca']
      when 'arco' then array['forca', 'destreza']
      else array['inteligencia']
    end;

    foreach v_key in array v_pool loop
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;

    v_core := jsonb_build_object(
      'id', gen_random_uuid()::text,
      'category', v_category,
      'rarity', v_rarity,
      'surp', v_surp,
      'attributes', v_attrs,
      'weaponModel', v_model
    );
    if v_model = 'cajado' then
      v_core := v_core || jsonb_build_object(
        'affinity',
        case when random() < 0.5 then 'dano' else 'natureza' end
      );
    end if;
  elsif v_category = 'armor' then
    v_types := array['capacete', 'peitoral', 'leggings', 'bota', 'luva'];
    v_etype := v_types[1 + floor(random() * array_length(v_types, 1))::int];
    v_pool := case v_etype
      when 'capacete' then array['armadura', 'vida', 'velocidadeMovimento']
      when 'peitoral' then array['armadura', 'vida', 'velocidadeMovimento']
      when 'leggings' then array['vida', 'velocidadeMovimento']
      when 'bota' then array['velocidadeMovimento']
      else array['armadura', 'esquiva', 'velocidadeMovimento']
    end;

    foreach v_key in array v_pool loop
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;

    v_core := jsonb_build_object(
      'id', gen_random_uuid()::text,
      'category', v_category,
      'rarity', v_rarity,
      'surp', v_surp,
      'attributes', v_attrs,
      'equipmentType', v_etype
    );
  else
    v_pool := array['forca', 'inteligencia', 'destreza', 'vida', 'armadura', 'velocidadeMovimento', 'esquiva'];
    v_count := case when v_surp then 4 else 2 end;

    while jsonb_array_length(v_attrs) < v_count
      and coalesce(array_length(v_pool, 1), 0) > 0 loop
      v_i := 1 + floor(random() * array_length(v_pool, 1))::int;
      v_key := v_pool[v_i];
      v_pool := v_pool[1:v_i - 1] || v_pool[v_i + 1:array_length(v_pool, 1)];
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;

    v_types := array['colar', 'pulseira', 'cinto'];
    v_core := jsonb_build_object(
      'id', gen_random_uuid()::text,
      'category', v_category,
      'rarity', v_rarity,
      'surp', v_surp,
      'attributes', v_attrs,
      'equipmentType', v_types[1 + floor(random() * array_length(v_types, 1))::int]
    );
  end if;

  v_new_id := 'rcore:' || v_rarity || ':' || public.fibula_url_encode(replace(v_core::text, ' ', ''));
  if char_length(v_new_id) > 1000 then
    raise exception 'Núcleo revelado grande demais.';
  end if;

  v_pos := 0;
  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_pos = v_idx then
      if v_qty > 1 then
        v_next := v_next || jsonb_build_array(
          jsonb_set(
            jsonb_set(v_el, '{itemId}', to_jsonb(v_source_item_id)),
            '{quantity}',
            to_jsonb(v_qty - 1)
          )
        );
      else
        v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', v_new_id, 'quantity', 1));
      end if;
    elsif v_el->>'itemId' = v_cotton
      and v_cleft > 0
      and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_take := least(v_cleft, (v_el->>'quantity')::bigint);
      v_cleft := v_cleft - v_take;
      if (v_el->>'quantity')::bigint > v_take then
        v_next := v_next || jsonb_build_array(
          jsonb_set(v_el, '{quantity}', to_jsonb((v_el->>'quantity')::bigint - v_take))
        );
      end if;
    else
      v_next := v_next || jsonb_build_array(v_el);
    end if;
    v_pos := v_pos + 1;
  end loop;

  if v_qty > 1 then
    v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', v_new_id, 'quantity', 1));
  end if;

  update public.fibula_house_storage
  set inventory = v_next, updated_at = now()
  where user_id = v_uid;

  return jsonb_build_object('inventory', v_next, 'itemId', v_new_id);
end;
$function$;

-- CREATE OR REPLACE preserves the existing authenticated/service_role EXECUTE grants.
