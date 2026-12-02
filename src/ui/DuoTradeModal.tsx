import LoadingSpinner from './LoadingSpinner';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getCookingServerState, type CookingMeal } from '../game/cooking';
import { parseCoreItemId } from '../game/cores';
import { cookingMealArtwork, inventoryItemIcon, itemLabel, itemRarityGlow, itemRarityKey } from '../game/itemPresentation';
import {
  answerDuoTradeRequest, cancelDuoTrade, confirmDuoTrade, getDuoTradeSnapshot,
  requestDuoTrade, setDuoTradeOffer, type DuoTradeItem, type DuoTradeSnapshot,
} from '../game/duoTrade';

type Stack = { itemId: string; quantity: number };
type Weapon = { id: string; model: string; rarity: string; tier: number; damage: number; surp: boolean; core_surp: boolean };
type MealEntry = CookingMeal & { mealState: 'prepared' | 'ready' | 'pending' };
type Tab = 'resources' | 'equipment' | 'meals';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Props = {
  client: SupabaseClient;
  userId: string;
  roomId: string;
  friendName: string;
  onClose: () => void;
  onCompleted: () => void;
};

const weaponNames: Record<string, string> = {
  espada: 'Espada', arco: 'Arco', cajado: 'Cajado', bastao: 'Bastão da Natureza',
};

function itemKey(item: DuoTradeItem): string {
  if (item.kind === 'stack') return 'stack:' + item.itemId;
  if (item.kind === 'weapon') return 'weapon:' + item.weaponId;
  return 'meal:' + item.mealId;
}

function WeaponArtwork({ model }: { model: string }) {
  if (model === 'arco') return <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 5Q31 20 9 35M9 5l4 2M9 35l4-2M11 20h17m-5-5 5 5-5 5" fill="none" stroke="#e7d4a7" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M9 5Q23 20 9 35" fill="none" stroke="#9b6b42" strokeWidth="1.5"/></svg>;
  if (model === 'cajado' || model === 'bastao') return <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 35 27 7" stroke="#a9794e" strokeWidth="4" strokeLinecap="round"/><circle cx="28" cy="7" r="5" fill="#a78bdb" stroke="#e8dcff" strokeWidth="1.5"/><path d="m28 0 1 3m6 4-3 1m-7 4 1-3" stroke="#e8dcff" strokeWidth="1.5" strokeLinecap="round"/></svg>;
  return <svg viewBox="0 0 40 40" aria-hidden="true"><path d="m20 3 5 24-5 9-5-9Z" fill="#d9e5f3" stroke="#7b9ab9" strokeWidth="1.5"/><path d="M20 8v23M12 25h16M20 31v6" stroke="#c99a56" strokeWidth="2.5" strokeLinecap="round"/></svg>;
}

function TradeItemArtwork({ item, weapons, meals }: { item: DuoTradeItem; weapons: Weapon[]; meals: MealEntry[] }) {
  if (item.kind === 'stack') return <>{inventoryItemIcon(item.itemId)}</>;
  if (item.kind === 'weapon') {
    const weapon = weapons.find(entry => entry.id === item.weaponId);
    const model = weapon?.model ?? (item.label?.toLowerCase().includes('arco') ? 'arco' : item.label?.toLowerCase().includes('cajado') ? 'cajado' : 'espada');
    return <WeaponArtwork model={model} />;
  }
  const meal = meals.find(entry => entry.id === item.mealId);
  return meal ? <>{cookingMealArtwork(meal)}</> : <span className="duo-trade-meal-fallback">{item.icon || '🍲'}</span>;
}

function tradeItemLabel(item: DuoTradeItem, weapons: Weapon[], meals: MealEntry[]): string {
  if (item.kind === 'stack') return itemLabel(item.itemId);
  if (item.kind === 'weapon') {
    const weapon = weapons.find(entry => entry.id === item.weaponId);
    const model = weapon?.model ?? (item.label?.toLowerCase().includes('arco') ? 'arco' : item.label?.toLowerCase().includes('cajado') ? 'cajado' : 'espada');
    return weaponNames[model] ?? item.label ?? 'Arma';
  }
  return meals.find(entry => entry.id === item.mealId)?.name ?? item.label ?? 'Refeição';
}

export default function DuoTradeModal({ client, userId, roomId, friendName, onClose, onCompleted }: Props) {
  const [trade, setTrade] = useState<DuoTradeSnapshot | null>(null);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [weapons, setWeapons] = useState<Weapon[]>([]);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [tab, setTab] = useState<Tab>('resources');
  const [selectedStackId, setSelectedStackId] = useState('');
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
  const saveErrorRef = useRef('');

  const isHost = trade?.hostId === userId;
  const ownOffer = isHost ? trade?.hostOffer ?? [] : trade?.guestOffer ?? [];
  const peerOffer = isHost ? trade?.guestOffer ?? [] : trade?.hostOffer ?? [];
  const selfConfirmed = isHost ? trade?.hostConfirmed : trade?.guestConfirmed;
  const peerConfirmed = isHost ? trade?.guestConfirmed : trade?.hostConfirmed;
  const incomingRequest = trade?.status === 'requested' && trade.requesterId !== userId;
  const waitingRequest = trade?.status === 'requested' && trade.requesterId === userId;

  const applySnapshot = useCallback((next: DuoTradeSnapshot | null) => {
    if (!next) {
      setTrade(null);
      setSnapshotLoaded(true);
      return;
    }
    const previous = lastSnapshotRef.current;
    const nextOwn = next.hostId === userId ? next.hostOffer : next.guestOffer;
    const nextPeer = next.hostId === userId ? next.guestOffer : next.hostOffer;
    const previousPeer = previous
      ? previous.hostId === userId ? previous.guestOffer : previous.hostOffer
      : [];
    if (previous && next.revision !== revisionRef.current && JSON.stringify(previousPeer) !== JSON.stringify(nextPeer)) {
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
  }, [onCompleted, userId]);

  const refresh = useCallback(async () => {
    const next = await getDuoTradeSnapshot(client, roomId);
    applySnapshot(next);
  }, [applySnapshot, client, roomId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [house, weaponRows, cooking] = await Promise.all([
          client.from('fibula_house_storage').select('inventory').eq('user_id', userId).maybeSingle(),
          client.from('fibula_weapons').select('id,model,rarity,tier,damage,surp,core_surp').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
          getCookingServerState(client),
        ]);
        if (house.error) throw house.error;
        if (weaponRows.error) throw weaponRows.error;
        if (!active) return;
        setStacks(Array.isArray(house.data?.inventory)
          ? house.data.inventory.filter((value: unknown): value is Stack => {
            if (!value || typeof value !== 'object') return false;
            const row = value as Record<string, unknown>;
            return typeof row.itemId === 'string' && Number.isSafeInteger(row.quantity) && (row.quantity as number) > 0;
          })
          : []);
        setWeapons(Array.isArray(weaponRows.data) ? weaponRows.data as Weapon[] : []);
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
        saveErrorRef.current = '';
        setSaveState('saved');
        await refresh();
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível salvar sua oferta.';
      saveErrorRef.current = message;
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
    saveErrorRef.current = '';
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
    setNotice('Oferta alterada, confirme de novo.');
    setError('');
  };

  const addUniqueItem = (item: DuoTradeItem) => {
    if (ownOffer.length >= 5) { setError('Você pode oferecer no máximo 5 itens.'); return; }
    if (ownOffer.some(entry => itemKey(entry) === itemKey(item))) return;
    updateOffer([...ownOffer, item]);
  };

  const removeOfferItem = (item: DuoTradeItem) => updateOffer(ownOffer.filter(entry => itemKey(entry) !== itemKey(item)));

  const selectedStack = stacks.find(stack => stack.itemId === selectedStackId);
  const selectedStackOffered = ownOffer.find((item): item is Extract<DuoTradeItem, { kind: 'stack' }> => item.kind === 'stack' && item.itemId === selectedStackId);
  const availableSelected = selectedStack ? Math.max(0, selectedStack.quantity - (selectedStackOffered?.quantity ?? 0)) : 0;

  const resources = useMemo(() => stacks.filter(stack => {
    const parsed = parseCoreItemId(stack.itemId);
    return !parsed && !stack.itemId.startsWith('rcore:');
  }), [stacks]);
  const coreEquipment = useMemo(() => stacks.filter(stack => {
    const parsed = parseCoreItemId(stack.itemId);
    return stack.itemId.startsWith('rcore:') && parsed?.kind === 'revealed'
      && (parsed.core.category === 'armor' || parsed.core.category === 'accessory');
  }), [stacks]);

  const confirmCurrentTrade = async (tradeId: string) => {
    const revision = revisionRef.current;
    void revision; // reservado para confirmDuoTrade(client, tradeId, revision) quando a RPC receber o parâmetro.
    return confirmDuoTrade(client, tradeId);
  };

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      if (success) setNotice(success);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.');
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
    const existingIndex = ownOffer.findIndex(item => item.kind === 'stack' && item.itemId === selectedStack.itemId);
    const next = [...ownOffer];
    const stackItem: DuoTradeItem = { kind: 'stack', itemId: selectedStack.itemId, quantity: amount + (existingIndex >= 0 && next[existingIndex].kind === 'stack' ? next[existingIndex].quantity : 0) };
    if (existingIndex >= 0) next[existingIndex] = stackItem;
    else next.push(stackItem);
    updateOffer(next);
    setSelectedStackId('');
    setQuantity('1');
  };

  const openStackPicker = (stack: Stack) => {
    const alreadyOffered = ownOffer.some(item => item.kind === 'stack' && item.itemId === stack.itemId);
    if (alreadyOffered || ownOffer.length >= 5) return;
    setSelectedStackId(stack.itemId);
    setQuantity('1');
    setError('');
  };

  const addWeapon = (weapon: Weapon) => addUniqueItem({
    kind: 'weapon', weaponId: weapon.id,
    label: weaponNames[weapon.model] ?? 'Arma', rarity: weapon.rarity, tier: weapon.tier,
  });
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
      aria-label={item ? (readonly ? tradeItemLabel(item, [], []) : 'Remover ' + tradeItemLabel(item, weapons, meals)) : 'Slot vazio'}>
      {item ? <>
        <span className="duo-trade-slot-art" style={item.kind === 'stack' ? itemRarityGlow(item.itemId) : {}}><TradeItemArtwork item={item} weapons={weapons} meals={meals} /></span>
        <small>{tradeItemLabel(item, weapons, meals)}</small>
        <b>{item.kind === 'stack' ? '×' + item.quantity : '1'}</b>
      </> : <span className="duo-trade-slot-placeholder">+</span>}
    </button>;
  });

  const renderStack = (stack: Stack) => {
    const offered = ownOffer.some(item => item.kind === 'stack' && item.itemId === stack.itemId);
    const remaining = stack.quantity - (ownOffer.find(item => item.kind === 'stack' && item.itemId === stack.itemId)?.quantity ?? 0);
    return <button type="button" key={stack.itemId}
      className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot' + (offered ? ' is-offered' : selectedStackId === stack.itemId ? ' is-selected' : '')}
      data-rarity={itemRarityKey(stack.itemId)}
      disabled={offered || ownOffer.length >= 5 || remaining <= 0}
      onClick={() => openStackPicker(stack)}
      aria-label={itemLabel(stack.itemId) + ', disponível ' + remaining}>
      <span style={itemRarityGlow(stack.itemId)}>{inventoryItemIcon(stack.itemId)}</span>
      <small>{itemLabel(stack.itemId)}</small>
      <b>×{stack.quantity}</b>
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
      aria-label={itemLabel(stack.itemId) + (offered ? ', já na oferta' : ', adicionar à oferta')}>
      <span style={itemRarityGlow(stack.itemId)}>{inventoryItemIcon(stack.itemId)}</span>
      <small>{itemLabel(stack.itemId)}</small>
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
          return <button type="button" key={weapon.id}
            className={'quick-slot lobby-chest-slot filled duo-trade-inventory-slot' + (offered ? ' is-offered' : '')}
            data-rarity={weapon.rarity}
            disabled={offered || ownOffer.length >= 5}
            onClick={() => addWeapon(weapon)}
            aria-label={weaponNames[weapon.model] ?? 'Arma'}>
            <span><WeaponArtwork model={weapon.model} /></span>
            <small>{weaponNames[weapon.model] ?? 'Arma'}</small>
            <b>T{weapon.tier}</b>
            {offered && <i>Na oferta</i>}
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
          aria-label={meal.name}>
          <span>{cookingMealArtwork(meal)}</span>
          <small>{meal.name}</small>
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
            <button type="button" className={tab === 'resources' ? 'active' : ''} onClick={() => { setTab('resources'); setSelectedStackId(''); }}>Recursos</button>
            <button type="button" className={tab === 'equipment' ? 'active' : ''} onClick={() => { setTab('equipment'); setSelectedStackId(''); }}>Equipamentos</button>
            <button type="button" className={tab === 'meals' ? 'active' : ''} onClick={() => { setTab('meals'); setSelectedStackId(''); }}>Refeições</button>
          </nav>
          <div className="duo-trade-chest-scroll">
            <div className="lobby-chest-grid duo-trade-inventory-grid">
              {inventoryContent}
              {tab === 'resources' && resources.length === 0 && <p className="duo-trade-empty">Nenhum recurso disponível.</p>}
              {tab === 'equipment' && weapons.length + coreEquipment.length === 0 && <p className="duo-trade-empty">Nenhum equipamento disponível.</p>}
              {tab === 'meals' && meals.length === 0 && <p className="duo-trade-empty">Nenhuma refeição disponível.</p>}
            </div>
          </div>
          {selectedStack && availableSelected > 0 && <div className="duo-trade-quantity-bar">
            <strong>{itemLabel(selectedStack.itemId)}</strong>
            <button type="button" aria-label="Diminuir quantidade" disabled={Number(quantity) <= 1} onClick={() => setQuantity(String(Math.max(1, Number(quantity || 1) - 1)))}>−</button>
            <input aria-label="Quantidade para adicionar" type="number" min="1" max={availableSelected} value={quantity}
              onChange={event => setQuantity(event.target.value)} />
            <button type="button" aria-label="Aumentar quantidade" disabled={Number(quantity) >= availableSelected} onClick={() => setQuantity(String(Math.min(availableSelected, Number(quantity || 1) + 1)))}>+</button>
            <button type="button" className="max" onClick={() => setQuantity(String(availableSelected))}>Máx</button>
            <button type="button" className="add" disabled={ownOffer.length >= 5 || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > availableSelected}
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
      {trade?.status === 'cancelled' && <p role="status">Esta solicitação de troca foi encerrada.</p>}
      {snapshotLoaded && !trade && <button type="button" disabled={busy} onClick={() => void run(() => requestDuoTrade(client, roomId), 'Solicitação enviada.')}>Solicitar troca</button>}
      {trade?.status === 'cancelled' && <button type="button" disabled={busy} onClick={() => void run(() => requestDuoTrade(client, roomId), 'Nova solicitação enviada.')}>Solicitar nova troca</button>}
      <footer><button type="button" className="secondary" onClick={onClose}>Fechar</button></footer>
    </section>
  </div>;
}
