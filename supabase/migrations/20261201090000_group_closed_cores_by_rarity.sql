-- Group closed cores by rarity while preserving each hidden category/model.
-- The bag ID stores counts in this order: sword-bow-staff-armor-accessory.

with expanded as (
  select h.user_id, e.value, e.ordinality,
         e.value->>'itemId' as item_id,
         e.value->>'quantity' as quantity_text
  from public.fibula_house_storage h
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(h.inventory) = 'array' then h.inventory else '[]'::jsonb end
  ) with ordinality as e(value, ordinality)
),
parsed as (
  select *,
    case when item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      then split_part(split_part(item_id, ':', 4), '-', 1)::numeric
      when item_id ~ '^core:(normal|common|uncommon|rare|legendary):weapon:espada$'
        and quantity_text ~ '^[1-9][0-9]*$' then quantity_text::numeric else 0 end as sword_count,
    case when item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      then split_part(split_part(item_id, ':', 4), '-', 2)::numeric
      when item_id ~ '^core:(normal|common|uncommon|rare|legendary):weapon:arco$'
        and quantity_text ~ '^[1-9][0-9]*$' then quantity_text::numeric else 0 end as bow_count,
    case when item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      then split_part(split_part(item_id, ':', 4), '-', 3)::numeric
      when item_id ~ '^core:(normal|common|uncommon|rare|legendary):weapon:cajado$'
        and quantity_text ~ '^[1-9][0-9]*$' then quantity_text::numeric else 0 end as staff_count,
    case when item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      then split_part(split_part(item_id, ':', 4), '-', 4)::numeric
      when item_id ~ '^core:(normal|common|uncommon|rare|legendary):armor$'
        and quantity_text ~ '^[1-9][0-9]*$' then quantity_text::numeric else 0 end as armor_count,
    case when item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      then split_part(split_part(item_id, ':', 4), '-', 5)::numeric
      when item_id ~ '^core:(normal|common|uncommon|rare|legendary):accessory$'
        and quantity_text ~ '^[1-9][0-9]*$' then quantity_text::numeric else 0 end as accessory_count
  from expanded
),
valid_closed as (
  select *
  from parsed
  where quantity_text ~ '^[1-9][0-9]*$'
    and (
      item_id ~ '^core:(normal|common|uncommon|rare|legendary):(weapon:(espada|arco|cajado)|armor|accessory)$'
      or (
        item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
        and sword_count + bow_count + staff_count + armor_count + accessory_count = quantity_text::numeric
      )
    )
),
grouped_closed as (
  select user_id, split_part(item_id, ':', 2) as rarity,
         sum(quantity_text::numeric)::bigint as quantity,
         sum(sword_count)::bigint as swords,
         sum(bow_count)::bigint as bows,
         sum(staff_count)::bigint as staffs,
         sum(armor_count)::bigint as armors,
         sum(accessory_count)::bigint as accessories,
         min(ordinality) as first_ordinal
  from valid_closed
  group by user_id, split_part(item_id, ':', 2)
),
preserved as (
  select p.user_id, p.value as entry, p.ordinality as first_ordinal
  from parsed p
  where not exists (
    select 1 from valid_closed c
    where c.user_id = p.user_id and c.ordinality = p.ordinality
  )
),
rebuilt as (
  select user_id,
         jsonb_build_object(
           'itemId', 'core:' || rarity || ':bag:' ||
             swords::text || '-' || bows::text || '-' || staffs::text || '-' ||
             armors::text || '-' || accessories::text,
           'quantity', quantity
         ) as entry,
         first_ordinal
  from grouped_closed
  union all
  select user_id, entry, first_ordinal from preserved
)
update public.fibula_house_storage h
set inventory = coalesce((
  select jsonb_agg(r.entry order by r.first_ordinal)
  from rebuilt r where r.user_id = h.user_id
), '[]'::jsonb),
updated_at = now()
where exists (select 1 from grouped_closed g where g.user_id = h.user_id);

-- Replacing an item ID must reuse the freed logical slot during a delta sync.
create or replace function public.fibula_house_apply_delta(p_op_id uuid, p_delta jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_inv jsonb;
  v_el jsonb;
  v_id text;
  v_q bigint;
  v_cur bigint;
  v_map jsonb := '{}'::jsonb;
  v_order text[] := '{}';
  v_overflow jsonb := '[]'::jsonb;
  v_shortfall jsonb := '[]'::jsonb;
  v_next jsonb := '[]'::jsonb;
  v_active_slots integer;
  k text;
  v_inserted int;
begin
  if v_uid is null or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;
  if p_op_id is null then raise exception 'Operação inválida.'; end if;
  if p_delta is null or jsonb_typeof(p_delta) <> 'array' or jsonb_array_length(p_delta) > 100 then
    raise exception 'Alteração inválida.';
  end if;

  insert into public.fibula_house_storage (user_id, inventory)
  values (v_uid, '[]'::jsonb)
  on conflict (user_id) do nothing;

  select inventory into v_inv from public.fibula_house_storage where user_id = v_uid for update;
  if v_inv is null or jsonb_typeof(v_inv) <> 'array' then raise exception 'Baú não encontrado.'; end if;

  insert into public.fibula_house_ops(user_id, op_id, delta)
  values (v_uid, p_op_id, p_delta)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return jsonb_build_object('inventory', v_inv, 'applied', false, 'overflow', '[]'::jsonb, 'shortfall', '[]'::jsonb);
  end if;

  delete from public.fibula_house_ops where user_id = v_uid and created_at < now() - interval '30 days';

  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    v_id := v_el->>'itemId';
    if coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      if not (v_map ? v_id) then v_order := v_order || v_id; end if;
      v_map := jsonb_set(v_map, array[v_id],
        to_jsonb(coalesce((v_map->>v_id)::bigint, 0) + (v_el->>'quantity')::bigint));
    end if;
  end loop;

  for v_el in select value from jsonb_array_elements(p_delta) as entry(value) loop
    v_id := v_el->>'itemId';
    if v_id is null or char_length(v_id) not between 1 and 1000 then raise exception 'Item inválido.'; end if;
    if coalesce(v_el->>'quantity', '') !~ '^-?[1-9][0-9]{0,5}$' then raise exception 'Quantidade inválida.'; end if;
    v_q := (v_el->>'quantity')::bigint;
    v_cur := coalesce((v_map->>v_id)::bigint, 0);

    if v_q < 0 then
      if v_cur < -v_q then
        v_shortfall := v_shortfall || jsonb_build_array(jsonb_build_object('itemId', v_id, 'quantity', -v_q - v_cur));
        v_q := -v_cur;
      end if;
      if v_q <> 0 then v_map := jsonb_set(v_map, array[v_id], to_jsonb(v_cur + v_q)); end if;
    else
      if v_cur = 0 and not (v_id = any(v_order)) then
        select count(*) into v_active_slots
        from unnest(v_order) as existing(item_id)
        where coalesce((v_map->>existing.item_id)::bigint, 0) > 0;
        if v_active_slots >= 120 then
          v_overflow := v_overflow || jsonb_build_array(jsonb_build_object('itemId', v_id, 'quantity', v_q));
        else
          v_order := v_order || v_id;
          v_map := jsonb_set(v_map, array[v_id], to_jsonb(v_cur + v_q));
        end if;
      else
        if not (v_id = any(v_order)) then v_order := v_order || v_id; end if;
        v_map := jsonb_set(v_map, array[v_id], to_jsonb(v_cur + v_q));
      end if;
    end if;
  end loop;

  foreach k in array v_order loop
    if coalesce((v_map->>k)::bigint, 0) > 0 then
      v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', k, 'quantity', (v_map->>k)::bigint));
    end if;
  end loop;

  if jsonb_array_length(v_inv) > 0 and jsonb_array_length(v_next) = 0 then
    raise exception 'Alteração bloqueada: sincronização automática não pode esvaziar o Baú.';
  end if;

  update public.fibula_house_ops set result_item_count = jsonb_array_length(v_next)
  where user_id = v_uid and op_id = p_op_id;

  update public.fibula_house_storage set inventory = v_next, updated_at = now() where user_id = v_uid;
  return jsonb_build_object('inventory', v_next, 'applied', true, 'overflow', v_overflow, 'shortfall', v_shortfall);
end;
$function$;

create or replace function public.fibula_house_discard(p_item_id text, p_quantity integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_inv jsonb;
  v_have bigint;
  v_left bigint;
  v_next jsonb := '[]'::jsonb;
  v_entry jsonb;
  v_q bigint;
  v_take bigint;
  v_is_bag boolean;
  v_parts text[];
  v_swords bigint := 0;
  v_bows bigint := 0;
  v_staffs bigint := 0;
  v_armors bigint := 0;
  v_accessories bigint := 0;
  v_total bigint;
  v_roll bigint;
  v_i integer;
  v_rarity text;
  v_remaining_id text;
  v_matches integer;
begin
  if v_uid is null or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;
  if p_item_id is null or char_length(p_item_id) not between 1 and 1000 then raise exception 'Item inválido.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'Quantidade inválida.'; end if;
  select inventory into v_inv from public.fibula_house_storage where user_id = v_uid for update;
  if v_inv is null or jsonb_typeof(v_inv) <> 'array' then raise exception 'Baú não encontrado.'; end if;

  select coalesce(sum((e->>'quantity')::bigint), 0) into v_have
  from jsonb_array_elements(v_inv) e
  where e->>'itemId' = p_item_id and coalesce(e->>'quantity', '') ~ '^[1-9][0-9]*$';
  if v_have < p_quantity then raise exception 'Este item não está mais no Baú na quantidade pedida.'; end if;

  v_is_bag := p_item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$';
  if v_is_bag then
    select count(*) into v_matches from jsonb_array_elements(v_inv) e where e->>'itemId' = p_item_id;
    if v_matches <> 1 then raise exception 'Atualize o Baú antes de excluir este agrupamento.'; end if;
    v_rarity := split_part(p_item_id, ':', 2);
    v_parts := string_to_array(split_part(p_item_id, ':', 4), '-');
    v_swords := v_parts[1]::bigint; v_bows := v_parts[2]::bigint; v_staffs := v_parts[3]::bigint;
    v_armors := v_parts[4]::bigint; v_accessories := v_parts[5]::bigint;
    if v_swords + v_bows + v_staffs + v_armors + v_accessories <> v_have then
      raise exception 'Composição do núcleo inválida. Atualize o Baú.';
    end if;
    if p_quantity < v_have and p_quantity > 10000 then
      raise exception 'Para excluir uma quantidade muito grande, use Excluir tudo.';
    end if;
  end if;

  v_left := p_quantity;
  for v_entry in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_entry->>'itemId' = p_item_id and v_left > 0 then
      v_q := (v_entry->>'quantity')::bigint;
      v_take := least(v_q, v_left);
      v_left := v_left - v_take;
      if v_q > v_take and v_is_bag then
        for v_i in 1..v_take loop
          v_total := v_swords + v_bows + v_staffs + v_armors + v_accessories;
          v_roll := floor(random() * v_total)::bigint;
          if v_roll < v_swords then v_swords := v_swords - 1;
          elsif v_roll < v_swords + v_bows then v_bows := v_bows - 1;
          elsif v_roll < v_swords + v_bows + v_staffs then v_staffs := v_staffs - 1;
          elsif v_roll < v_swords + v_bows + v_staffs + v_armors then v_armors := v_armors - 1;
          else v_accessories := v_accessories - 1;
          end if;
        end loop;
        v_remaining_id := 'core:' || v_rarity || ':bag:' || v_swords::text || '-' || v_bows::text || '-' ||
          v_staffs::text || '-' || v_armors::text || '-' || v_accessories::text;
        v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', v_remaining_id, 'quantity', v_q - v_take));
      elsif v_q > v_take then
        v_next := v_next || jsonb_build_array(jsonb_set(v_entry, '{quantity}', to_jsonb(v_q - v_take)));
      end if;
    else
      v_next := v_next || jsonb_build_array(v_entry);
    end if;
  end loop;

  if v_left <> 0 then raise exception 'Não foi possível excluir a quantidade solicitada.'; end if;
  update public.fibula_house_storage set inventory = v_next, updated_at = now() where user_id = v_uid;
  return jsonb_build_object('inventory', v_next);
end;
$function$;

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
  v_parts text[];
  v_swords bigint := 0;
  v_bows bigint := 0;
  v_staffs bigint := 0;
  v_armors bigint := 0;
  v_accessories bigint := 0;
  v_total bigint;
  v_roll bigint;
  v_remaining_id text;
begin
  if v_uid is null or (auth.jwt()->>'iss') is distinct from 'https://bqzplfvjvdylbwmulisz.supabase.co/auth/v1' then
    raise exception 'Sessão não autorizada.';
  end if;
  if p_item_id is null
    or not (
      p_item_id ~ '^core:(normal|common|uncommon|rare|legendary):bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'
      or p_item_id ~ '^core:(normal|common|uncommon|rare|legendary):(weapon:(espada|arco|cajado)|armor|accessory)$'
    ) then
    raise exception 'Núcleo inválido.';
  end if;
  v_rarity := split_part(p_item_id, ':', 2);

  select inventory into v_inv from public.fibula_house_storage where user_id = v_uid for update;
  if v_inv is null or jsonb_typeof(v_inv) <> 'array' then raise exception 'Baú não encontrado.'; end if;

  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_el->>'itemId' = p_item_id and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_source_item_id := v_el->>'itemId'; v_idx := v_pos; v_qty := (v_el->>'quantity')::bigint; exit;
    elsif v_source_item_id is null
      and p_item_id ~ '^core:(normal|common|uncommon|rare|legendary):(weapon:(espada|arco|cajado)|armor|accessory)$'
      and coalesce(v_el->>'itemId', '') ~ ('^core:' || v_rarity || ':bag:[0-9]+-[0-9]+-[0-9]+-[0-9]+-[0-9]+$')
      and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_source_item_id := v_el->>'itemId'; v_idx := v_pos; v_qty := (v_el->>'quantity')::bigint; exit;
    end if;
    v_pos := v_pos + 1;
  end loop;
  if v_idx < 0 then raise exception 'Este núcleo não está mais no Baú.'; end if;

  if v_source_item_id ~ ':bag:' then
    v_parts := string_to_array(split_part(v_source_item_id, ':', 4), '-');
    v_swords := v_parts[1]::bigint; v_bows := v_parts[2]::bigint; v_staffs := v_parts[3]::bigint;
    v_armors := v_parts[4]::bigint; v_accessories := v_parts[5]::bigint;
  elsif v_source_item_id ~ ':weapon:espada$' then v_swords := v_qty;
  elsif v_source_item_id ~ ':weapon:arco$' then v_bows := v_qty;
  elsif v_source_item_id ~ ':weapon:cajado$' then v_staffs := v_qty;
  elsif v_source_item_id ~ ':armor$' then v_armors := v_qty;
  elsif v_source_item_id ~ ':accessory$' then v_accessories := v_qty;
  else raise exception 'Composição do núcleo inválida.'; end if;

  v_total := v_swords + v_bows + v_staffs + v_armors + v_accessories;
  if v_total <> v_qty or v_total < 1 then raise exception 'Composição do núcleo inválida.'; end if;
  if v_qty > 1 and jsonb_array_length(v_inv) >= 120 then raise exception 'Baú cheio: libere um espaço para revelar o núcleo'; end if;

  v_cotton := case when v_rarity = 'normal' then 'cotton' else 'cotton:' || v_rarity end;
  v_clabel := case v_rarity when 'normal' then 'Normal' when 'common' then 'Comum' when 'uncommon' then 'Incomum' when 'rare' then 'Rara' else 'Lendária' end;
  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_el->>'itemId' = v_cotton and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_ctotal := v_ctotal + (v_el->>'quantity')::bigint;
    end if;
  end loop;
  if v_ctotal < 5 then raise exception 'Faltam % algodões % para polir.', 5 - v_ctotal, v_clabel; end if;

  -- Choose one unit from the preserved drop-time composition.
  v_roll := floor(random() * v_total)::bigint;
  if v_roll < v_swords then v_category := 'weapon'; v_model := 'espada'; v_swords := v_swords - 1;
  elsif v_roll < v_swords + v_bows then v_category := 'weapon'; v_model := 'arco'; v_bows := v_bows - 1;
  elsif v_roll < v_swords + v_bows + v_staffs then v_category := 'weapon'; v_model := 'cajado'; v_staffs := v_staffs - 1;
  elsif v_roll < v_swords + v_bows + v_staffs + v_armors then v_category := 'armor'; v_armors := v_armors - 1;
  else v_category := 'accessory'; v_accessories := v_accessories - 1;
  end if;

  v_remaining_id := 'core:' || v_rarity || ':bag:' || v_swords::text || '-' || v_bows::text || '-' ||
    v_staffs::text || '-' || v_armors::text || '-' || v_accessories::text;
  v_ref := case v_rarity when 'normal' then 0.2 when 'common' then 0.4 when 'uncommon' then 0.6 when 'rare' then 0.8 else 1 end;
  v_surp := random() < 0.02;

  if v_category = 'weapon' then
    v_pool := case v_model when 'espada' then array['forca'] when 'arco' then array['forca','destreza'] else array['inteligencia'] end;
    foreach v_key in array v_pool loop
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;
    v_core := jsonb_build_object('id', gen_random_uuid()::text, 'category', v_category, 'rarity', v_rarity, 'surp', v_surp, 'attributes', v_attrs, 'weaponModel', v_model);
    if v_model = 'cajado' then v_core := v_core || jsonb_build_object('affinity', case when random() < 0.5 then 'dano' else 'natureza' end); end if;
  elsif v_category = 'armor' then
    v_types := array['capacete','peitoral','leggings','bota','luva'];
    v_etype := v_types[1 + floor(random() * array_length(v_types, 1))::int];
    v_pool := case v_etype
      when 'capacete' then array['armadura','vida','velocidadeMovimento']
      when 'peitoral' then array['armadura','vida','velocidadeMovimento']
      when 'leggings' then array['vida','velocidadeMovimento']
      when 'bota' then array['velocidadeMovimento']
      else array['armadura','esquiva','velocidadeMovimento'] end;
    foreach v_key in array v_pool loop
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;
    v_core := jsonb_build_object('id', gen_random_uuid()::text, 'category', v_category, 'rarity', v_rarity, 'surp', v_surp, 'attributes', v_attrs, 'equipmentType', v_etype);
  else
    v_pool := array['forca','inteligencia','destreza','vida','armadura','velocidadeMovimento','esquiva'];
    v_count := case when v_surp then 4 else 2 end;
    while jsonb_array_length(v_attrs) < v_count and coalesce(array_length(v_pool, 1), 0) > 0 loop
      v_i := 1 + floor(random() * array_length(v_pool, 1))::int;
      v_key := v_pool[v_i];
      v_pool := v_pool[1:v_i - 1] || v_pool[v_i + 1:array_length(v_pool, 1)];
      v_value := case when v_surp then v_ref else v_ref * (0.5 + random() * 0.5) end;
      if not v_surp and v_value >= v_ref then v_value := v_ref - 0.000001; end if;
      v_attrs := v_attrs || jsonb_build_array(jsonb_build_object('key', v_key, 'value', v_value));
    end loop;
    v_types := array['colar','pulseira','cinto'];
    v_core := jsonb_build_object('id', gen_random_uuid()::text, 'category', v_category, 'rarity', v_rarity, 'surp', v_surp, 'attributes', v_attrs,
      'equipmentType', v_types[1 + floor(random() * array_length(v_types, 1))::int]);
  end if;

  v_new_id := 'rcore:' || v_rarity || ':' || public.fibula_url_encode(replace(v_core::text, ' ', ''));
  if char_length(v_new_id) > 1000 then raise exception 'Núcleo revelado grande demais.'; end if;

  v_pos := 0;
  for v_el in select value from jsonb_array_elements(v_inv) as entry(value) loop
    if v_pos = v_idx then
      if v_qty > 1 then
        v_next := v_next || jsonb_build_array(
          jsonb_set(jsonb_set(v_el, '{itemId}', to_jsonb(v_remaining_id)), '{quantity}', to_jsonb(v_qty - 1))
        );
      else
        v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', v_new_id, 'quantity', 1));
      end if;
    elsif v_el->>'itemId' = v_cotton and v_cleft > 0 and coalesce(v_el->>'quantity', '') ~ '^[1-9][0-9]*$' then
      v_take := least(v_cleft, (v_el->>'quantity')::bigint); v_cleft := v_cleft - v_take;
      if (v_el->>'quantity')::bigint > v_take then
        v_next := v_next || jsonb_build_array(jsonb_set(v_el, '{quantity}', to_jsonb((v_el->>'quantity')::bigint - v_take)));
      end if;
    else
      v_next := v_next || jsonb_build_array(v_el);
    end if;
    v_pos := v_pos + 1;
  end loop;
  if v_qty > 1 then v_next := v_next || jsonb_build_array(jsonb_build_object('itemId', v_new_id, 'quantity', 1)); end if;

  update public.fibula_house_storage set inventory = v_next, updated_at = now() where user_id = v_uid;
  return jsonb_build_object('inventory', v_next, 'itemId', v_new_id);
end;
$function$;

-- CREATE OR REPLACE preserves the current authenticated/service_role EXECUTE grants.
