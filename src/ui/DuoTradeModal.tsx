import LoadingSpinner from './LoadingSpinner';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getCookingServerState, type CookingMeal } from '../game/cooking';
import { closedCoreStackItemId, parseCoreItemId, type CoreAttributeKey, type CoreComposition } from '../game/cores';
import { WEAPON_CORE_POINTS_PER_VALUE } from '../game/weapons';
import { getBaseItemId } from '../game/inventory';
import { cookingMealArtwork, inventoryItemIcon, itemLabel, itemRarityGlow, itemRarityKey } from '../game/itemPresentation';
import {
  answerDuoTradeRequest, cancelDuoTrade, confirmDuoTrade, getDuoTradeSnapshot,
  requestDuoTrade, setDuoTradeOffer, type DuoTradeItem, type DuoTradeSnapshot, type DuoTradeStatus,
} from '../game/duoTrade';

type Stack = { itemId: string; quantity: number };
type DisplayStack = Stack & { sourceStacks: Stack[]; previewItemId: string; closedCore: boolean };
const CORE_RARITY_LABELS = { normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Raro', legendary: 'Lendário' } as const;
type Weapon = { id: string; model: 'espada' | 'arco' | 'cajado' | 'bastao'; rarity: string; tier: number; damage: number; surp: boolean; core_surp: boolean; core_affinity: 'dano' | 'natureza' | null; attributes: Array<{ key: CoreAttributeKey; value: number }>; crafted_by: string | null };
type MealEntry = CookingMeal & { mealState: 'prepared' | 'ready' | 'pending' };
type Tab = 'resources' | 'equipment' | 'meals';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Props = {
  client: SupabaseClient;
  userId: string;
  roomId: string;
  friendName: string;
  equippedWeaponIds: Partial<Record<'guerreiro' | 'mago' | 'arqueiro' | 'druida', string>>;
  equipmentHydrated: boolean;
  onClose: () => void;
  onCompleted: () => void;
  onStatusSeen?: (tradeId: string, status: DuoTradeStatus) => void;
};

const weaponNames: Record<string, string> = {
  espada: 'Espada', arco: 'Arco', cajado: 'Cajado', bastao: 'Bastão da Natureza',
};

function itemKey(item: DuoTradeItem): string {
  if (item.kind === 'stack') return 'stack:' + item.itemId;
  if (item.kind === 'weapon') return 'weapon:' + item.weaponId;
  return 'meal:' + item.mealId;
}

const WEAPON_ARTWORK: Record<string, string> = {
  espada: 'sword-stone.png', arco: 'arch-stone.png', cajado: 'staff-stone.png', bastao: 'rod-nature.png',
};

function weaponModelFromLabel(label: string | undefined): string {
  const normalized = (label ?? '').toLocaleLowerCase('pt-BR');
  return normalized.includes('arco') ? 'arco' : normalized.includes('bast') ? 'bastao'
    : normalized.includes('cajado') ? 'cajado' : 'espada';
}

function WeaponArtwork({ model }: { model: string }) {
  const artwork = WEAPON_ARTWORK[model] ?? WEAPON_ARTWORK.espada;
  return <img src={'/assets/weapons/' + artwork} alt="" aria-hidden="true" draggable={false} />;
}

function TradeItemArtwork({ item, weapons, meals }: { item: DuoTradeItem; weapons: Weapon[]; meals: MealEntry[] }) {
  if (item.kind === 'stack') return <>{inventoryItemIcon(item.itemId)}</>;
  if (item.kind === 'weapon') {
    const weapon = weapons.find(entry => entry.id === item.weaponId);
    const model = weapon?.model ?? weaponModelFromLabel(item.label);
    return <WeaponArtwork model={model} />;
  }
  const meal = meals.find(entry => entry.id === item.mealId);
  return meal ? <>{cookingMealArtwork(meal)}</> : <span className="duo-trade-meal-fallback">{item.icon || '🍲'}</span>;
}

function tradeItemLabel(item: DuoTradeItem, weapons: Weapon[], meals: MealEntry[]): string {
  if (item.kind === 'stack') {
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind === 'revealed') return itemLabel(item.itemId);
    if (parsed?.kind === 'closed' || item.itemId.startsWith('jewelry-closed:') || item.itemId.startsWith('core:')) return 'Núcleo fechado';
    if (item.itemId.startsWith('rcore:')) return 'Núcleo revelado';
    return itemLabel(item.itemId);
  }
  if (item.kind === 'weapon') {
    const weapon = weapons.find(entry => entry.id === item.weaponId);
    if (!weapon) return item.label ?? 'Arma';
    return weaponNames[weapon.model] ?? 'Arma';
  }
  return meals.find(entry => entry.id === item.mealId)?.name ?? item.label ?? 'Refeição';
}

function tradeItemRarity(item: DuoTradeItem): string {
  const rarity = item.kind === 'stack' ? itemRarityKey(item.itemId) : item.rarity ?? 'normal';
  return CORE_RARITY_LABELS[rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal';
}

function tradeItemDescription(item: DuoTradeItem, weapons: Weapon[], meals: MealEntry[]): string {
  return `${tradeItemLabel(item, weapons, meals)} · ${tradeItemRarity(item)}`;
}

function TradeRarity({ item }: { item: DuoTradeItem }) {
  const rarityKey = item.kind === 'stack' ? itemRarityKey(item.itemId) : item.rarity ?? 'normal';
  return <em className="duo-trade-rarity" data-rarity={rarityKey}>{tradeItemRarity(item)}</em>;
}

function StackRarity({ itemId }: { itemId: string }) {
  const rarityKey = itemRarityKey(itemId);
  return <em className="duo-trade-rarity" data-rarity={rarityKey}>{CORE_RARITY_LABELS[rarityKey]}</em>;
}

export default function DuoTradeModal({ client, userId, roomId, friendName, equippedWeaponIds, equipmentHydrated, onClose, onCompleted, onStatusSeen }: Props) {
  const [trade, setTrade] = useState<DuoTradeSnapshot | null>(null);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [weapons, setWeapons] = useState<Weapon[]>([]);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [tab, setTab] = useState<Tab>('resources');
  const [selectedStackId, setSelectedStackId] = useState('');
  const [selectedWeaponId, setSelectedWeaponId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const completedNotifiedRef = useRef(false);
  const revisionRef = useRef(0);
  const lastSnapshotRef = useRef<DuoTradeSnapshot | null>(null);
  const latestOfferRef = useRef<DuoTradeItem[]>([]);
  const offerVersionRef = useRef(0);
  const offerDirtyRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const isHost = trade?.hostId === userId;
  const ownOffer = isHost ? trade?.hostOffer ?? [] : trade?.guestOffer ?? [];
  const peerOffer = isHost ? trade?.guestOffer ?? [] : trade?.hostOffer ?? [];
  const selfConfirmed = isHost ? trade?.hostConfirmed : trade?.guestConfirmed;
  const peerConfirmed = isHost ? trade?.guestConfirmed : trade?.hostConfirmed;
  const incomingRequest = trade?.status === 'requested' && trade.requesterId !== userId;
  const waitingRequest = trade?.status === 'requested' && trade.requesterId === userId;

  const applySnapshot = useCallback((next: DuoTradeSnapshot | null) => {
    if (!next) {
      lastSnapshotRef.current = null;
      revisionRef.current = 0;
      setTrade(null);
      setSnapshotLoaded(true);
      return;
    }
    const previous = lastSnapshotRef.current;
    onStatusSeen?.(next.id, next.status);
    if (previous?.id === next.id && previous.status !== 'cancelled' && next.status === 'cancelled') {
      setNotice('Esta troca expirou por inatividade.');
      setError('');
    }
    const nextOwn = next.hostId === userId ? next.hostOffer : next.guestOffer;
    const offersChanged = Boolean(previous && (
      JSON.stringify(previous.hostOffer) !== JSON.stringify(next.hostOffer)
      || JSON.stringify(previous.guestOffer) !== JSON.stringify(next.guestOffer)
    ));
    const previousHadConfirmation = Boolean(previous?.hostConfirmed || previous?.guestConfirmed);
    if (previous?.id === next.id && next.revision !== revisionRef.current
      && offersChanged && previousHadConfirmation) {
      setNotice('Oferta alterada, confirme de novo.');
    }
    revisionRef.current = next.revision;
    lastSnapshotRef.current = next;
    if (!offerDirtyRef.current) latestOfferRef.current = nextOwn;
    const merged = offerDirtyRef.current
      ? next.hostId === userId
        ? { ...next, hostOffer: latestOfferRef.current, hostConfirmed: false, guestConfirmed: false }
        : { ...next, guestOffer: latestOfferRef.current, hostConfirmed: false, guestConfirmed: false }
      : next;
    setTrade(merged);
    setSnapshotLoaded(true);
    if (next.status === 'completed' && !completedNotifiedRef.current) {
      completedNotifiedRef.current = true;
      onCompleted();
    }
  }, [onCompleted, onStatusSeen, userId]);

  const refresh = useCallback(async () => {
    const next = await getDuoTradeSnapshot(client, roomId);
    applySnapshot(next);
  }, [applySnapshot, client, roomId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [house, cooking] = await Promise.all([
          client.from('fibula_house_storage').select('inventory').eq('user_id', userId).maybeSingle(),
          getCookingServerState(client),
        ]);
        if (house.error) throw house.error;
        const allWeapons: Weapon[] = [];
        const weaponPageSize = 500;
        for (let offset = 0; ; offset += weaponPageSize) {
          const weaponPage = await client.from('fibula_weapons')
            .select('id,model,rarity,tier,damage,surp,core_surp,core_affinity,attributes,crafted_by')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .range(offset, offset + weaponPageSize - 1);
          if (weaponPage.error) throw weaponPage.error;
          const page = Array.isArray(weaponPage.data) ? weaponPage.data as Weapon[] : [];
          allWeapons.push(...page.map(weapon => ({ ...weapon, attributes: Array.isArray(weapon.attributes) ? weapon.attributes : [] })));
          if (page.length < weaponPageSize) break;
        }
        if (!active) return;
        setStacks(Array.isArray(house.data?.inventory)
          ? house.data.inventory.filter((value: unknown): value is Stack => {
            if (!value || typeof value !== 'object') return false;
            const row = value as Record<string, unknown>;
            return typeof row.itemId === 'string' && Number.isSafeInteger(row.quantity) && (row.quantity as number) > 0;
          })
          : []);
        setWeapons(allWeapons);
        const entries: MealEntry[] = [];
        for (const mealState of ['prepared', 'ready', 'pending'] as const) {
          for (const meal of cooking[mealState] ?? []) entries.push({ ...meal, mealState });
        }
        setMeals(entries);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar seu inventário.');
      }
    };
    void load();
    return () => { active = false; };
  }, [client, userId]);

  useEffect(() => {
    let active = true;
    let running = false;
    const poll = async () => {
      if (!active || running) return;
      running = true;
      try {
        const next = await getDuoTradeSnapshot(client, roomId);
        if (active) applySnapshot(next);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a troca.');
      } finally {
        running = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 2500);
    return () => { active = false; window.clearInterval(timer); };
  }, [applySnapshot, client, roomId]);

  useEffect(() => {
    if (trade?.status !== 'completed') completedNotifiedRef.current = false;
  }, [trade?.id, trade?.status]);

  const sendLatestOffer = useCallback(async () => {
    if (saveInFlightRef.current || !offerDirtyRef.current || !trade?.id) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    saveInFlightRef.current = true;
    const version = offerVersionRef.current;
    const sentOffer = latestOfferRef.current;
    setSaveState('saving');
    setError('');
    try {
      await setDuoTradeOffer(client, trade.id, sentOffer);
      if (version === offerVersionRef.current) {
        offerDirtyRef.current = false;
        setSaveState('saved');
        await refresh();
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível salvar sua oferta.';
      if (version === offerVersionRef.current) {
        setSaveState('error');
        setError(message);
      }
    } finally {
      saveInFlightRef.current = false;
      if (version !== offerVersionRef.current && offerDirtyRef.current) {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        void sendLatestOffer();
      }
    }
  }, [client, refresh, trade?.id]);

  const scheduleOfferSave = useCallback((nextOffer: DuoTradeItem[]) => {
    latestOfferRef.current = nextOffer;
    offerVersionRef.current += 1;
    offerDirtyRef.current = true;
    setSaveState('idle');
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void sendLatestOffer();
    }, 400);
  }, [sendLatestOffer]);

  useEffect(() => () => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
  }, []);

  const updateOffer = (nextOffer: DuoTradeItem[]) => {
    if (!trade) return;
    if (nextOffer.length > 5) {
      setError('Você pode oferecer no máximo 5 itens.');
      return;
    }
    scheduleOfferSave(nextOffer);
    setTrade(current => current ? {
      ...current,
      hostOffer: isHost ? nextOffer : current.hostOffer,
      guestOffer: isHost ? current.guestOffer : nextOffer,
      hostConfirmed: false,
      guestConfirmed: false,
    } : current);
    if (selfConfirmed || peerConfirmed) setNotice('Oferta alterada, confirme de novo.');
    else setNotice('');
    setError('');
  };

  const addUniqueItem = (item: DuoTradeItem) => {
    if (ownOffer.length >= 5) { setError('Você pode oferecer no máximo 5 itens.'); return; }
    if (ownOffer.some(entry => itemKey(entry) === itemKey(item))) {
      setError('Item duplicado na oferta. Remova o item repetido e tente novamente.');
      return;
    }
    updateOffer([...ownOffer, item]);
  };

  const removeOfferItem = (item: DuoTradeItem) => updateOffer(ownOffer.filter(entry => itemKey(entry) !== itemKey(item)));

  const selectedWeapon = weapons.find(weapon => weapon.id === selectedWeaponId);
  const isWeaponEquipped = (weapon: Weapon) => Object.values(equippedWeaponIds).includes(weapon.id);

  const displayStacks = useMemo(() => {
    const grouped = new Map<string, DisplayStack>();
    const closedByRarity = new Map<string, { composition: CoreComposition; quantity: number; sourceStacks: Stack[] }>();
    for (const stack of stacks) {
      const parsed = parseCoreItemId(stack.itemId);
      const legacyJewelryCore = stack.itemId.startsWith('jewelry-closed:');
      if (parsed?.kind === 'closed' || legacyJewelryCore) {
        const rarity = parsed?.kind === 'closed' ? parsed.rarity : itemRarityKey(stack.itemId);
        const key = rarity;
        const composition = parsed?.kind === 'closed'
          ? parsed.grouped ? parsed.composition : {
            espada: parsed.composition.espada * stack.quantity,
            arco: parsed.composition.arco * stack.quantity,
            cajado: parsed.composition.cajado * stack.quantity,
            armor: parsed.composition.armor * stack.quantity,
            accessory: parsed.composition.accessory * stack.quantity,
          }
          : { espada: 0, arco: 0, cajado: 0, armor: 0, accessory: stack.quantity };
        const current = closedByRarity.get(key);
        if (current) {
          current.composition = {
            espada: current.composition.espada + composition.espada,
            arco: current.composition.arco + composition.arco,
            cajado: current.composition.cajado + composition.cajado,
            armor: current.composition.armor + composition.armor,
            accessory: current.composition.accessory + composition.accessory,
          };
          current.quantity += stack.quantity;
          const source = current.sourceStacks.find(entry => entry.itemId === stack.itemId);
          if (source) source.quantity += stack.quantity;
          else current.sourceStacks.push({ ...stack });
        } else {
          closedByRarity.set(key, { composition: { ...composition }, quantity: stack.quantity, sourceStacks: [{ ...stack }] });
        }
        continue;
      }
      const key = 'item:' + stack.itemId;
      const existing = grouped.get(key);
      if (existing) {
        existing.quantity += stack.quantity;
        const source = existing.sourceStacks[0];
        source.quantity += stack.quantity;
      } else {
        grouped.set(key, { ...stack, sourceStacks: [{ ...stack }], previewItemId: stack.itemId, closedCore: false });
      }
    }
    for (const [rarity, entry] of closedByRarity) {
      const itemId = closedCoreStackItemId(rarity as keyof typeof CORE_RARITY_LABELS, entry.composition);
      grouped.set('closed:' + rarity, {
        itemId, quantity: entry.quantity, sourceStacks: entry.sourceStacks,
        previewItemId: itemId, closedCore: true,
      });
    }
    return [...grouped.values()].sort((a, b) =>
      getBaseItemId(a.itemId).localeCompare(getBaseItemId(b.itemId), 'pt-BR')
      || itemRarityKey(a.itemId).localeCompare(itemRarityKey(b.itemId))
      || a.itemId.localeCompare(b.itemId));
  }, [stacks]);
  const selectedStack = displayStacks.find(stack => stack.itemId === selectedStackId);
  const availableForDisplayStack = (stack: DisplayStack) => stack.sourceStacks.reduce((total, source) => {
    const offered = ownOffer.find((item): item is Extract<DuoTradeItem, { kind: 'stack' }> => item.kind === 'stack' && item.itemId === source.itemId);
    return total + Math.max(0, source.quantity - (offered?.quantity ?? 0));
  }, 0);
  const offerableQuantityForDisplayStack = (stack: DisplayStack) => {
    let freeSlots = Math.max(0, 5 - ownOffer.length);
    let total = 0;
    for (const source of stack.sourceStacks) {
      const offered = ownOffer.find((item): item is Extract<DuoTradeItem, { kind: 'stack' }> => item.kind === 'stack' && item.itemId === source.itemId);
      const available = Math.max(0, source.quantity - (offered?.quantity ?? 0));
      if (available <= 0) continue;
      if (!offered && freeSlots <= 0) continue;
      if (!offered) freeSlots -= 1;
      total += available;
    }
    return total;
  };
  const canOfferFromDisplayStack = (stack: DisplayStack) => offerableQuantityForDisplayStack(stack) > 0;
  const availableSelected = selectedStack ? offerableQuantityForDisplayStack(selectedStack) : 0;

  const resources = useMemo(() => displayStacks.filter(stack => {
    const parsed = parseCoreItemId(stack.itemId);
    return !parsed || parsed.kind === 'closed';
  }), [displayStacks]);
  const coreEquipment = useMemo(() => displayStacks.filter(stack => {
    const parsed = parseCoreItemId(stack.itemId);
    return parsed?.kind === 'revealed';
  }), [displayStacks]);

  const confirmCurrentTrade = async (tradeId: string) => confirmDuoTrade(client, tradeId, revisionRef.current);

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      if (success) setNotice(success);
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.';
      const normalized = message.toLocaleLowerCase('pt-BR');
      if (normalized.includes('oferta mudou')) {
        try {
          await refresh();
          setNotice('A oferta mudou. Revise e confirme novamente.');
          setError('');
        } catch {
          setError('A oferta mudou. Não foi possível atualizar os itens; tente atualizar a troca novamente.');
        }
      } else if (normalized.includes('item duplicado')) {
        setError('Item duplicado na oferta. Remova o item repetido e tente novamente.');
      } else if (normalized.includes('expir') || normalized.includes('inatividade')) {
        try { await refresh(); } catch { /* mantém a tela aberta para permitir nova solicitação */ }
        setNotice('Esta troca expirou por inatividade.');
        setError('');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const addSelectedStack = () => {
    if (!selectedStack || availableSelected < 1) return;
    const amount = Number(quantity);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > availableSelected) {
      setError('Escolha uma quantidade disponível no Baú.');
      return;
    }
    let remainingToAdd = amount;
    const next: DuoTradeItem[] = [...ownOffer];
    for (const source of selectedStack.sourceStacks) {
      if (remainingToAdd <= 0) break;
      const existingIndex = next.findIndex((item): item is Extract<DuoTradeItem, { kind: 'stack' }> => item.kind === 'stack' && item.itemId === source.itemId);
      const alreadyOffered = existingIndex >= 0 ? (next[existingIndex] as Extract<DuoTradeItem, { kind: 'stack' }>).quantity : 0;
      const available = Math.max(0, source.quantity - alreadyOffered);
      const take = Math.min(available, remainingToAdd);
      if (take <= 0) continue;
      if (existingIndex >= 0) {
        const existing = next[existingIndex] as Extract<DuoTradeItem, { kind: 'stack' }>;
        next[existingIndex] = { ...existing, quantity: existing.quantity + take };
      } else {
        next.push({ kind: 'stack', itemId: source.itemId, quantity: take });
      }
      remainingToAdd -= take;
    }
    if (remainingToAdd > 0) {
      setError('Não foi possível separar essa quantidade entre os núcleos disponíveis.');
      return;
    }
    if (next.length > 5) {
      setError('Essa quantidade usa mais de 5 espaços da oferta. Reduza a quantidade ou envie menos tipos de núcleo.');
      return;
    }
    updateOffer(next);
    setSelectedStackId('');
    setQuantity('1');
  };

  const openStackPicker = (stack: DisplayStack) => {
    if (availableForDisplayStack(stack) <= 0 || !canOfferFromDisplayStack(stack)) return;
    setSelectedStackId(stack.itemId);
    setQuantity('1');
    setError('');
  };

  const addWeapon = (weapon: Weapon) => {
    if (!equipmentHydrated || isWeaponEquipped(weapon)) {
      setError('Armas equipadas não podem ser oferecidas.');
      return;
    }
    addUniqueItem({ kind: 'weapon', weaponId: weapon.id, label: weaponNames[weapon.model] ?? 'Arma', rarity: weapon.rarity, tier: weapon.tier });
    setSelectedWeaponId('');
  };
  const addMeal = (meal: MealEntry) => addUniqueItem({
    kind: 'meal', mealId: meal.id, mealState: meal.mealState,
    label: meal.name, icon: meal.icon, rarity: meal.rarity,
  });

  const offerSlots = (items: DuoTradeItem[], readonly: boolean) => Array.from({ length: 5 }, (_, index) => {
    const item = items[index];
    return <button type="button" key={index}
      className={item ? 'duo-trade-slot filled' : 'duo-trade-slot empty'}
      data-rarity={item?.kind === 'stack' ? itemRarityKey(item.itemId) : item?.rarity ?? 'normal'}
      disabled={!item || readonly}
      onClick={() => { if (item) removeOfferItem(item); }}
      title={item ? tradeItemDescription(item, weapons, meals) : undefined}
      aria-label={item ? (readonly ? tradeItemDescription(item, weapons, meals) : 'Remover ' + tradeItemDescription(item, weapons, meals)) : 'Slot vazio'}>
      {item ? <>
        <span className="duo-trade-slot-art" style={item.kind === 'stack' ? itemRarityGlow(item.itemId) : {}}><TradeItemArtwork item={item} weapons={weapons} meals={meals} /></span>
        <small className="duo-trade-item-name">{tradeItemLabel(item, weapons, meals)}</small>
        <TradeRarity item={item} />
        <b>{item.kind === 'stack' ? '×' + item.quantity : '1'}</b>
      </> : <span className="duo-trade-slot-placeholder">+</span>}
    </button>;
  });

  const renderStack = (stack: DisplayStack) => {
    const remaining = availableForDisplayStack(stack);
    const offered = remaining <= 0;
    const preview = stack.previewItemId;
    const label = stack.closedCore ? 'Núcleos fechados' : tradeItemLabel({ kind: 'stack', itemId: preview, quantity: 1 }, [], []);
    return <button type="button" key={stack.itemId}
      className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot' + (offered ? ' is-offered' : selectedStackId === stack.itemId ? ' is-selected' : '')}
      data-rarity={itemRarityKey(stack.itemId)}
      disabled={offered || !canOfferFromDisplayStack(stack)}
      onClick={() => openStackPicker(stack)}
      title={label + ' · ' + tradeItemRarity({ kind: 'stack', itemId: stack.itemId, quantity: 1 })}
      aria-label={label + ', disponível ' + remaining}>
      <span style={itemRarityGlow(preview)}>{inventoryItemIcon(preview)}</span>
      <small className="duo-trade-item-name">{label}</small>
      <StackRarity itemId={stack.itemId} />
      <b>×{remaining}</b>
      {offered && <i>Na oferta</i>}
    </button>;
  };

  const renderUniqueCore = (stack: Stack) => {
    const offered = ownOffer.some(item => item.kind === 'stack' && item.itemId === stack.itemId);
    return <button type="button" key={stack.itemId}
      className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot' + (offered ? ' is-offered' : '')}
      data-rarity={itemRarityKey(stack.itemId)}
      disabled={offered || ownOffer.length >= 5}
      onClick={() => addUniqueItem({ kind: 'stack', itemId: stack.itemId, quantity: 1 })}
      title={tradeItemDescription({ kind: 'stack', itemId: stack.itemId, quantity: 1 }, [], [])}
      aria-label={tradeItemDescription({ kind: 'stack', itemId: stack.itemId, quantity: 1 }, [], []) + (offered ? ', já na oferta' : ', adicionar à oferta')}>
      <span style={itemRarityGlow(stack.itemId)}>{inventoryItemIcon(stack.itemId)}</span>
      <small className="duo-trade-item-name">{tradeItemLabel({ kind: 'stack', itemId: stack.itemId, quantity: 1 }, [], [])}</small>
      <StackRarity itemId={stack.itemId} />
      <b>×1</b>
      {offered && <i>Na oferta</i>}
    </button>;
  };

  const inventoryContent = tab === 'resources'
    ? resources.map(renderStack)
    : tab === 'equipment'
      ? <>
        {weapons.map(weapon => {
          const offered = ownOffer.some(item => item.kind === 'weapon' && item.weaponId === weapon.id);
          const equipped = isWeaponEquipped(weapon);
          const selected = selectedWeaponId === weapon.id;
          return <button type="button" key={weapon.id}
            className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot duo-trade-weapon-slot' + (offered ? ' is-offered' : '') + (selected ? ' is-selected' : '') + (equipped ? ' is-equipped' : '')}
            data-rarity={weapon.rarity}
            disabled={!equipmentHydrated || equipped || offered || ownOffer.length >= 5}
            onClick={() => { setSelectedWeaponId(weapon.id); setSelectedStackId(''); setError(''); }}
            title={weaponNames[weapon.model] + ' · ' + (CORE_RARITY_LABELS[weapon.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal') + ' · T' + weapon.tier}
            aria-label={weaponNames[weapon.model] + ' · ' + (CORE_RARITY_LABELS[weapon.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal') + ' · T' + weapon.tier + (equipped ? ', equipada e indisponível para troca' : ', ver detalhes')}>
            <span><WeaponArtwork model={weapon.model} /></span>
            <small className="duo-trade-item-name">{weaponNames[weapon.model] ?? 'Arma'}</small>
            <em className="duo-trade-rarity" data-rarity={weapon.rarity}>{CORE_RARITY_LABELS[weapon.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal'}</em>
            <b>T{weapon.tier}</b>
            {equipped ? <i>Equipado</i> : offered ? <i>Na oferta</i> : null}
          </button>;
        })}
        {coreEquipment.map(renderUniqueCore)}
      </>
      : meals.map(meal => {
        const offered = ownOffer.some(item => item.kind === 'meal' && item.mealId === meal.id);
        return <button type="button" key={meal.id}
          className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot' + (offered ? ' is-offered' : '')}
          data-rarity={meal.rarity}
          disabled={offered || ownOffer.length >= 5}
          onClick={() => addMeal(meal)}
          title={`${meal.name} · ${CORE_RARITY_LABELS[meal.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal'}`}
          aria-label={`${meal.name} · ${CORE_RARITY_LABELS[meal.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal'}`}>
          <span>{cookingMealArtwork(meal)}</span>
          <small className="duo-trade-item-name">{meal.name}</small>
          <em className="duo-trade-rarity" data-rarity={meal.rarity}>{CORE_RARITY_LABELS[meal.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal'}</em>
          <b>1</b>
          {offered && <i>Na oferta</i>}
        </button>;
      });

  return <div className="duo-trade-backdrop" role="presentation" onClick={onClose}>
    <section className="duo-trade-dialog" role="dialog" aria-modal="true" aria-label={'Troca com ' + friendName} onClick={event => event.stopPropagation()}>
      <header className="duo-trade-header">
        <div><small>TROCA DO DUO</small><h2>{friendName}</h2></div>
        <button type="button" aria-label="Fechar" onClick={onClose}>×</button>
      </header>
      {error && <p className="duo-trade-error" role="alert">{error}</p>}
      {notice && <p className="duo-trade-notice" role="status">{notice}</p>}
      {saveState === 'saving' && <small className="duo-trade-save-state" role="status">Salvando…</small>}
      {saveState === 'saved' && <small className="duo-trade-save-state is-saved" role="status">Salvo</small>}
      {busy && <div className="fibula-loading-inline"><LoadingSpinner size={20} label="Processando troca" /></div>}
      {!snapshotLoaded && <div className="fibula-loading-inline"><LoadingSpinner size={24} /></div>}
      {incomingRequest && <div className="duo-trade-request">
        <strong>{friendName} quer trocar itens com você.</strong>
        <p>Você verá somente os itens que ele escolher oferecer.</p>
        <div className="duo-trade-actions">
          <button type="button" disabled={busy} onClick={() => void run(() => answerDuoTradeRequest(client, trade!.id, true), 'Troca aceita.')}>Aceitar</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => answerDuoTradeRequest(client, trade!.id, false), 'Solicitação recusada.')}>Recusar</button>
        </div>
      </div>}
      {waitingRequest && <div className="duo-trade-request">
        <p>Aguardando {friendName} aceitar a solicitação…</p>
        <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => cancelDuoTrade(client, trade!.id), 'Solicitação cancelada.')}>Cancelar solicitação</button>
      </div>}
      {trade?.status === 'open' && <>
        <div className="duo-trade-offers">
          <section className="duo-trade-offer-panel">
            <h3>Sua oferta <small>{ownOffer.length}/5</small></h3>
            <div className="duo-trade-slots">{offerSlots(ownOffer, false)}</div>
          </section>
          <section className="duo-trade-offer-panel">
            <h3>Oferta de {friendName} <small>{peerOffer.length}/5</small></h3>
            <div className="duo-trade-slots">{offerSlots(peerOffer, true)}</div>
          </section>
        </div>
        <p className="duo-trade-private-note">Você pode receber itens sem oferecer nada. O Baú e o inventário completo do outro jogador permanecem privados.</p>
        <section className="duo-trade-chest">
          <div className="duo-trade-chest-heading"><h3>Seu Baú</h3><small>Seleção {ownOffer.length}/5</small></div>
          <nav className="duo-trade-tabs" aria-label="Categorias do Baú">
            <button type="button" className={tab === 'resources' ? 'active' : ''} onClick={() => { setTab('resources'); setSelectedStackId(''); setSelectedWeaponId(''); }}>Recursos</button>
            <button type="button" className={tab === 'equipment' ? 'active' : ''} onClick={() => { setTab('equipment'); setSelectedStackId(''); setSelectedWeaponId(''); }}>Equipamentos</button>
            <button type="button" className={tab === 'meals' ? 'active' : ''} onClick={() => { setTab('meals'); setSelectedStackId(''); setSelectedWeaponId(''); }}>Refeições</button>
          </nav>
          <div className="duo-trade-chest-scroll">
            {!equipmentHydrated && tab === 'equipment' && <p className="duo-trade-equipment-loading" role="status">Verificando quais armas estão equipadas…</p>}
            <div className="lobby-chest-grid duo-trade-inventory-grid">
              {inventoryContent}
              {tab === 'resources' && resources.length === 0 && <p className="duo-trade-empty">Nenhum recurso disponível.</p>}
              {tab === 'equipment' && weapons.length + coreEquipment.length === 0 && <p className="duo-trade-empty">Nenhum equipamento disponível.</p>}
              {tab === 'meals' && meals.length === 0 && <p className="duo-trade-empty">Nenhuma refeição disponível.</p>}
            </div>
          </div>
          {selectedStack && availableSelected > 0 && <div className="duo-trade-quantity-bar">
            <strong>{selectedStack.closedCore ? 'Núcleos fechados' : itemLabel(selectedStack.itemId)}</strong>
            <button type="button" aria-label="Diminuir quantidade" disabled={Number(quantity) <= 1} onClick={() => setQuantity(String(Math.max(1, Number(quantity || 1) - 1)))}>−</button>
            <input aria-label="Quantidade para adicionar" type="number" min="1" max={availableSelected} value={quantity}
              onChange={event => setQuantity(event.target.value)} />
            <button type="button" aria-label="Aumentar quantidade" disabled={Number(quantity) >= availableSelected} onClick={() => setQuantity(String(Math.min(availableSelected, Number(quantity || 1) + 1)))}>+</button>
            <button type="button" className="max" onClick={() => setQuantity(String(availableSelected))}>Máx</button>
            <button type="button" className="add" disabled={!canOfferFromDisplayStack(selectedStack) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > availableSelected}
              onClick={addSelectedStack}>Adicionar</button>
          </div>}
        </section>
        <div className="duo-trade-confirmations">
          <span>Você: {selfConfirmed ? 'confirmou' : 'aguardando'}</span>
          <span>{friendName}: {peerConfirmed ? 'confirmou' : 'aguardando'}</span>
        </div>
        <div className="duo-trade-actions duo-trade-footer-actions">
          <button type="button" disabled={busy || saveState === 'saving' || offerDirtyRef.current}
            onClick={() => void run(() => confirmCurrentTrade(trade.id), 'Confirmação registrada. A transferência ocorre após os dois confirmarem.')}>Confirmar troca</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => cancelDuoTrade(client, trade.id), 'Troca cancelada.')}>Cancelar troca</button>
        </div>
      </>}
      {trade?.status === 'completed' && <p role="status">Troca concluída! Os itens foram transferidos.</p>}
      {trade?.status === 'cancelled' && <p role="status">Esta troca expirou por inatividade.</p>}
      {snapshotLoaded && !trade && <button type="button" disabled={busy} onClick={() => void run(() => requestDuoTrade(client, roomId), 'Solicitação enviada.')}>Solicitar troca</button>}
      {trade?.status === 'cancelled' && <button type="button" disabled={busy} onClick={() => void run(() => requestDuoTrade(client, roomId), 'Nova solicitação enviada.')}>Solicitar nova troca</button>}
      <footer><button type="button" className="secondary" onClick={onClose}>Fechar</button></footer>
    </section>
    {selectedWeapon && <div className="duo-trade-weapon-modal-backdrop" role="presentation" onClick={() => setSelectedWeaponId('')}>
      <section className="duo-trade-weapon-modal" role="dialog" aria-modal="true" aria-label="Detalhes da arma" onClick={event => event.stopPropagation()}>
        <header className="duo-trade-weapon-modal-header">
          <div><small>DETALHES DO EQUIPAMENTO</small><h3>{weaponNames[selectedWeapon.model] ?? 'Arma'}</h3></div>
          <button type="button" aria-label="Fechar detalhes" onClick={() => setSelectedWeaponId('')}>×</button>
        </header>
        <div className="duo-trade-weapon-modal-identity">
          <span><WeaponArtwork model={selectedWeapon.model} /></span>
          <div><strong>T{selectedWeapon.tier}</strong><small>{CORE_RARITY_LABELS[selectedWeapon.rarity as keyof typeof CORE_RARITY_LABELS] ?? 'Normal'}</small></div>
        </div>
        <div className="duo-trade-weapon-damage"><span>Dano</span><strong>{selectedWeapon.damage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</strong></div>
        {selectedWeapon.attributes.length > 0 && <div className="duo-trade-weapon-modal-attributes"><h4>Atributos do núcleo</h4><ul>{selectedWeapon.attributes.map((attribute, index) => <li key={attribute.key + '-' + index}><span>{({ forca: 'Força', inteligencia: 'Inteligência', destreza: 'Destreza', velocidadeAtaque: 'Velocidade de ataque', vida: 'Vida', armadura: 'Armadura', resistenciaMagica: 'Resistência mágica', velocidadeMovimento: 'Velocidade de movimento', esquiva: 'Esquiva' } as Record<CoreAttributeKey, string>)[attribute.key]}</span><b>+{(attribute.value * WEAPON_CORE_POINTS_PER_VALUE).toFixed(1).replace('.', ',')}</b></li>)}</ul></div>}
        {(selectedWeapon.surp || selectedWeapon.core_surp || selectedWeapon.core_affinity) && <div className="duo-trade-weapon-modal-bonuses">
          {selectedWeapon.surp && <small>Arma SURP</small>}
          {selectedWeapon.core_surp && <small>Núcleo SURP</small>}
          {selectedWeapon.core_affinity && <small>Afinidade: {selectedWeapon.core_affinity === 'natureza' ? 'Natureza' : 'Dano'}</small>}
        </div>}
        {isWeaponEquipped(selectedWeapon)
          ? <p className="duo-trade-weapon-blocked">Esta arma está equipada e não pode ser enviada.</p>
          : <button type="button" className="duo-trade-weapon-add" disabled={!equipmentHydrated || ownOffer.length >= 5 || ownOffer.some(item => item.kind === 'weapon' && item.weaponId === selectedWeapon.id)} onClick={() => addWeapon(selectedWeapon)}>Adicionar à oferta</button>}
      </section>
    </div>}
  </div>;
}
