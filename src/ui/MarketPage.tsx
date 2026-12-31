import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fibulaSupabase } from '../auth/supabase';
import { inventoryItemIcon, itemLabel, itemRarityGlow, itemRarityKey, rarityGlowStyle } from '../game/itemPresentation';
import { parseCoreItemId } from '../game/cores';
import { armorSpriteUrl, weaponSpriteUrl } from '../game/equipmentSprites';
import { normalizeCookingMealEffects, type CookingMeal, type CookingServerState } from '../game/cooking';
import {
  getMarketConfig, getMarketListings, getMarketClaims, claimMarketClaim, placeMarketBid, cancelMarketListing, acquireMarketActionLock, releaseMarketActionLock, getMarketMinimumBid, isMarketBidAmountValid, MARKET_CLASSES,
  formatMarketCountdown, getExpiredMarketListingsKey, type MarketCategory, type MarketClassKey, type MarketConfig,
  type MarketAttribute, type MarketEquipment, type MarketKind, type MarketListing, type MarketScope, type MarketClaim,
} from '../game/market';
import LoadingSpinner from './LoadingSpinner';
import PageFrame from './PageFrame';
import SideNav, { type SideNavId } from './SideNav';

const PAGE_SIZE = 50;
const CATEGORY_OPTIONS: Array<{ value: MarketCategory; label: string }> = [
  { value: 'nucleo_fechado', label: 'Núcleos · Fechados' },
  { value: 'nucleo_aberto', label: 'Núcleos · Abertos' },
  { value: 'capacete', label: 'Equipamentos · Capacete' },
  { value: 'peitoral', label: 'Equipamentos · Armadura' },
  { value: 'calca', label: 'Equipamentos · Calça' },
  { value: 'bota', label: 'Equipamentos · Bota' },
  { value: 'luva', label: 'Equipamentos · Luva' },
  { value: 'acessorio', label: 'Equipamentos · Acessórios' },
  { value: 'arma', label: 'Armas · Todas as classes' },
  { value: 'material', label: 'Material' },
  { value: 'ingrediente', label: 'Ingredientes' },
  { value: 'food', label: 'Food' },
];
const CLASS_LABELS: Record<MarketClassKey, string> = {
  guerreiro: 'Guerreiro', mago: 'Mago', arqueiro: 'Arqueiro', druida: 'Druida',
};
const CATEGORY_LABELS: Record<MarketCategory, string> = {
  material: 'Material', ingrediente: 'Ingredientes', food: 'Food', nucleo_fechado: 'Núcleo fechado', nucleo_aberto: 'Núcleo aberto',
  arma: 'Arma', capacete: 'Capacete', peitoral: 'Armadura/Peitoral', calca: 'Calça',
  bota: 'Bota', luva: 'Luva', acessorio: 'Acessório',
};
const RARITY_LABELS: Record<string, string> = {
  normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Raro', legendary: 'Lendário',
};
const formatCoins = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

function listingTitle(listing: MarketListing): string {
  if (listing.meal) return listing.meal.name;
  if (listing.equipment) {
    if ('model' in listing.equipment) return `Arma · ${listing.equipment.model === 'espada' ? 'Espada' : listing.equipment.model === 'arco' ? 'Arco' : listing.equipment.model === 'bastao' ? 'Bastão da Natureza' : 'Cajado'}`;
    if ('piece' in listing.equipment) {
      const piece = ({ capacete: 'Capacete', peitoral: 'Peitoral', calca: 'Calça', bota: 'Bota', luva: 'Luva' } as const)[listing.equipment.piece];
      return `Armadura · ${piece}`;
    }
    return `Acessório · ${listing.equipment.type}`;
  }
  if (listing.itemId) return itemLabel(listing.itemId);
  if (listing.category === 'nucleo_fechado') return 'Núcleo fechado';
  if (listing.category === 'nucleo_aberto') return 'Núcleo aberto';
  return CATEGORY_LABELS[listing.category];
}
function normalizeRarityKey(value: unknown): 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' {
  return value === 'common' || value === 'uncommon' || value === 'rare' || value === 'legendary' ? value : 'normal';
}
function listingRarityKey(listing: MarketListing): 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' {
  if (listing.meal) return normalizeRarityKey(listing.meal.rarity);
  if (listing.itemId) return itemRarityKey(listing.itemId);
  return normalizeRarityKey(listing.rarity);
}
function claimRarityKey(claim: MarketClaim): 'normal' | 'common' | 'uncommon' | 'rare' | 'legendary' {
  if (claim.meal) return normalizeRarityKey(claim.meal.rarity);
  if (claim.itemId) return itemRarityKey(claim.itemId);
  return normalizeRarityKey(claim.equipment?.rarity);
}

function cookingMealEffectsSummary(meal: CookingMeal): string[] {
  const effects = normalizeCookingMealEffects(meal).effects;
  const labels: Record<string, string> = { forca: 'Força', destreza: 'Destreza', inteligencia: 'Inteligência', bonusDano: 'Dano', velocidadeAtaque: 'Velocidade de ataque', velocidadeMovimento: 'Velocidade de movimento', velocidadeColeta: 'Velocidade de coleta' };
  return Object.entries(effects).filter(([, value]) => typeof value === 'number' && value > 0).map(([key, value]) => {
    const amount = Number(value.toFixed(1));
    if (key === 'healingPerSecond') return 'Regeneração: +' + Number(value.toFixed(2)) + ' vida/s durante o dia';
    if (key === 'bonusDano') return 'Dano: +' + amount;
    if (key === 'velocidadeMovimento') return 'Velocidade de movimento: +' + amount + ' unid./s';
    return (labels[key] ?? key) + ': +' + amount + '%';
  });
}
function formatMarketNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}
function attributesSummary(attributes: MarketAttribute[]): string {
  return attributes.map(attribute => `${attribute.key} ${attribute.value >= 0 ? '+' : ''}${formatMarketNumber(attribute.value)}`).join(' · ');
}
function listingDetails(listing: MarketListing): string[] {
  const details: string[] = [];
  if (listing.meal) return cookingMealEffectsSummary(listing.meal);
  const equipment = listing.equipment;
  if (equipment && 'model' in equipment) {
    details.push(`Tier ${equipment.tier}`, `Dano ${formatMarketNumber(equipment.damage)}`);
    if (equipment.surp) details.push('SURP');
    if (equipment.core_surp) details.push('Núcleo SURP');
    if (equipment.core_affinity) details.push(`Afinidade ${equipment.core_affinity === 'natureza' ? 'Natureza' : 'Dano'}`);
    if (equipment.attributes.length) details.push(attributesSummary(equipment.attributes));
  } else if (equipment && 'piece' in equipment) {
    details.push(`${equipment.stars} estrela(s)`);
    if (equipment.surp) details.push('SURP');
    if (equipment.attributes.length) details.push(attributesSummary(equipment.attributes));
    if (equipment.lining) details.push(`Forro ${equipment.lining}${equipment.lining_value !== null ? ` +${equipment.lining_value}` : ''}`);
  } else if (equipment) {
    details.push(`${equipment.metal} · ${equipment.stars} estrela(s)`);
    if (equipment.surp) details.push('SURP');
    if (equipment.attributes.length) details.push(attributesSummary(equipment.attributes));
    if (equipment.lining) details.push(`Forro ${equipment.lining}`);
  } else if (listing.kind === 'rcore' && listing.itemId) {
    const parsed = parseCoreItemId(listing.itemId);
    if (parsed?.kind === 'revealed') {
      const core = parsed.core;
      details.push(`Núcleo ${core.category === 'weapon' ? 'de arma' : core.category === 'armor' ? 'de armadura' : 'de acessório'}`);
      if (core.weaponModel) details.push(core.weaponModel);
      if (core.affinity) details.push(`Afinidade ${core.affinity === 'natureza' ? 'Natureza' : 'Dano'}`);
      if (core.attributes.length) details.push(attributesSummary(core.attributes));
      if (core.surp) details.push('SURP');
    }
  }
  return details;
}
function equipmentIcon(equipment: MarketEquipment | null, kind: MarketKind | null) {
  if (equipment && 'model' in equipment) {
    return <img src={weaponSpriteUrl(equipment.model)} width="34" height="34" alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />;
  }
  if (equipment && 'piece' in equipment) {
    return <img src={armorSpriteUrl(equipment.type, equipment.piece)} width="34" height="34" alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />;
  }
  if (equipment) return <span aria-hidden="true">💍</span>;
  if (kind === 'weapon') return <span aria-hidden="true">⚔️</span>;
  if (kind === 'armor') return <span aria-hidden="true">🛡️</span>;
  if (kind === 'accessory') return <span aria-hidden="true">💍</span>;
  return null;
}
function listingIcon(listing: MarketListing) {
  if (listing.meal) return <span aria-hidden="true">{listing.meal.icon}</span>;
  const equipment = equipmentIcon(listing.equipment, listing.kind);
  if (equipment) return equipment;
  if (listing.itemId) return inventoryItemIcon(listing.itemId);
  if (listing.kind === 'rcore') return <span aria-hidden="true">💎</span>;
  return <span aria-hidden="true">📦</span>;
}
function ListingCard({ listing, now, scope, online, onBid, onCancel, onDetails }: { listing: MarketListing; now: number; scope: MarketScope; online: boolean; onBid: (listing: MarketListing) => void; onCancel: (listing: MarketListing) => void; onDetails: (listing: MarketListing) => void }) {
  const target = listing.endsAt ?? listing.expiresAt;
  const hasBids = listing.bidCount > 0;
  const countdown = formatMarketCountdown(target, now);
  const iconStyle = listing.meal ? rarityGlowStyle(listing.meal.rarity) : listing.itemId ? itemRarityGlow(listing.itemId) : rarityGlowStyle(listing.rarity);
  const hasDetails = listingDetails(listing).length > 0 || Boolean(listing.classKey);
  return <article className="market-listing-card">
    <header className="market-listing-heading">
      <span className="market-listing-icon" data-rarity={listingRarityKey(listing)} style={iconStyle}>{listingIcon(listing)}</span>
      <div className="market-listing-title"><strong>{listingTitle(listing)}{listing.quantity > 1 ? ` × ${formatCoins(listing.quantity)}` : ''}</strong></div>
      <div className="market-listing-tags">{listing.isMine && <span>Seu anúncio</span>}{listing.isHighBidder && <span>Seu lance</span>}</div>
    </header>
    <div className="market-listing-prices">
      <span>Inicial: <strong>{formatCoins(listing.startPrice)} 🪙</strong></span>
      <span>Atual: <strong>{hasBids ? `${formatCoins(listing.currentBid ?? listing.startPrice)} 🪙` : 'sem lances'}</strong></span>
    </div>
    <div className="market-listing-expiry">{hasBids ? 'Termina em' : 'Expira em'} <b>{countdown}</b></div>
    <div className="market-listing-actions">
      {hasDetails && <button type="button" onClick={() => onDetails(listing)}>Detalhes</button>}
      {!listing.isMine && (scope === 'browse' || scope === 'bidding') && (listing.isHighBidder ? <button type="button" disabled>Seu lance é o maior</button> : <button type="button" disabled={!online} title={!online ? 'O Market precisa de internet' : undefined} onClick={() => onBid(listing)}>Dar lance</button>)}
      {listing.isMine && scope === 'mine' && listing.status === 'active' && listing.bidCount === 0 && <button type="button" onClick={() => onCancel(listing)}>Cancelar anúncio</button>}
      {listing.isMine && scope === 'mine' && listing.status === 'active' && listing.bidCount > 0 && <span className="market-cannot-cancel">Recebeu lance — não pode cancelar</span>}
    </div>
  </article>;
}
type Props = { onBack: () => void; onOpenSidePage: (id: SideNavId) => void; coinCount: number; onWalletRefresh?: () => void | Promise<unknown>; onClaimEquipmentRefresh?: (kind: 'weapon' | 'armor' | 'accessory') => void | Promise<unknown>; onCookingRefresh?: (state: CookingServerState) => void };
export default function MarketPage({ onBack, onOpenSidePage, coinCount, onWalletRefresh, onClaimEquipmentRefresh, onCookingRefresh }: Props) {
  const [scope, setScope] = useState<MarketScope>('browse');
  const [showClaims, setShowClaims] = useState(false);
  const [claims, setClaims] = useState<MarketClaim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState('');
  const [claimBusyIds, setClaimBusyIds] = useState<Set<string>>(() => new Set());
  const [claimErrors, setClaimErrors] = useState<Record<string, string>>({});
  const claimsRequestIdRef = useRef(0);
  const [category, setCategory] = useState<MarketCategory | null>(null);
  const [classKey, setClassKey] = useState<MarketClassKey | null>(null);
  const [page, setPage] = useState(0);
  const [config, setConfig] = useState<MarketConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [serverOffset, setServerOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<MarketListing | null>(null);
  const detailsListing = detailsTarget ? listings.find(item => item.id === detailsTarget.id) ?? null : null;
  const [cancelTarget, setCancelTarget] = useState<MarketListing | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const actionBusyRef = useRef(false);
  const [actionNotice, setActionNotice] = useState('');
  const categoryTriggerRef = useRef<HTMLButtonElement>(null);
  const categoryDialogRef = useRef<HTMLDivElement>(null);
  const categoryDialogWasOpenRef = useRef(false);
  const listingsRequestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const expiryRefreshInFlightRef = useRef(false);
  const lastExpiryRefreshKeyRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      listingsRequestIdRef.current += 1;
      claimsRequestIdRef.current += 1;
    };
  }, []);

  const loadConfig = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) { setConfigError(''); setLoading(false); return; }
    if (!fibulaSupabase) { setConfigError('Conexão com o servidor indisponível.'); setLoading(false); return; }
    try {
      const next = await getMarketConfig(fibulaSupabase);
      setConfig(next);
      setServerOffset(Date.parse(next.serverNow) - Date.now());
      setConfigError('');
    } catch (cause) {
      setConfigError(cause instanceof Error ? cause.message : 'Não foi possível carregar as regras do Market.');
      setLoading(false);
    }
  }, []);

  const loadListings = useCallback(async (showSpinner = false) => {
    const requestId = ++listingsRequestIdRef.current;
    const isLatestRequest = () => mountedRef.current && listingsRequestIdRef.current === requestId;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (isLatestRequest()) { setError(''); setLoading(false); setRefreshing(false); }
      return;
    }
    if (!fibulaSupabase) {
      if (isLatestRequest()) { setError('Conexão com o servidor indisponível.'); setLoading(false); setRefreshing(false); }
      return;
    }
    if (!config) return;
    if (isLatestRequest()) {
      if (showSpinner) setRefreshing(true);
      else setLoading(true);
      setError('');
    }
    try {
      const result = await getMarketListings(fibulaSupabase, {
        scope, category, classKey: category === 'arma' ? classKey : null,
        limit: PAGE_SIZE, offset: page * PAGE_SIZE, maxPrice: config.maxPrice,
      });
      if (isLatestRequest()) {
        setListings(result.listings);
        setServerOffset(Date.parse(result.serverNow) - Date.now());
      }
    } catch (cause) {
      if (isLatestRequest()) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os anúncios.');
    } finally {
      if (isLatestRequest()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [scope, category, classKey, page, config]);

  useEffect(() => {
    if (detailsTarget && !listings.some(listing => listing.id === detailsTarget.id)) setDetailsTarget(null);
  }, [detailsTarget, listings]);

  const loadClaims = useCallback(async () => {
    const requestId = ++claimsRequestIdRef.current;
    const isLatest = () => mountedRef.current && claimsRequestIdRef.current === requestId;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (isLatest()) { setClaimsError(''); setClaimsLoading(false); }
      return;
    }
    if (!fibulaSupabase) {
      if (isLatest()) { setClaimsError('Conexão com o servidor indisponível.'); setClaimsLoading(false); }
      return;
    }
    if (isLatest()) { setClaimsLoading(true); setClaimsError(''); }
    try {
      const result = await getMarketClaims(fibulaSupabase);
      if (isLatest()) { setClaims(result.claims); setServerOffset(Date.parse(result.serverNow) - Date.now()); }
    } catch (cause) {
      if (isLatest()) setClaimsError(cause instanceof Error ? cause.message : 'Não foi possível carregar os resgates.');
    } finally { if (isLatest()) setClaimsLoading(false); }
  }, []);
  useEffect(() => { void loadClaims(); }, [loadClaims]);
  useEffect(() => {
    const refreshClaims = () => { if (document.visibilityState === 'visible') void loadClaims(); };
    window.addEventListener('focus', refreshClaims);
    document.addEventListener('visibilitychange', refreshClaims);
    return () => { window.removeEventListener('focus', refreshClaims); document.removeEventListener('visibilitychange', refreshClaims); };
  }, [loadClaims]);
  const runClaim = async (claim: MarketClaim) => {
    if (!fibulaSupabase || !online || !acquireMarketActionLock(actionBusyRef)) return;
    setClaimBusyIds(current => new Set(current).add(claim.id));
    setClaimErrors(current => { const next = { ...current }; delete next[claim.id]; return next; });
    try {
      const result = await claimMarketClaim(fibulaSupabase, claim.id, claim.kind);
      if (result.cooking) onCookingRefresh?.(result.cooking);
      setClaims(current => current.filter(item => item.id !== claim.id));
      setActionNotice('Retirado.');
      window.setTimeout(() => setActionNotice(''), 3500);
      void onWalletRefresh?.();
      if (claim.kind === 'weapon' || claim.kind === 'armor' || claim.kind === 'accessory') void onClaimEquipmentRefresh?.(claim.kind);
    } catch (cause) {
      setClaimErrors(current => ({ ...current, [claim.id]: cause instanceof Error ? cause.message : 'Não foi possível retirar este resgate.' }));
    } finally {
      releaseMarketActionLock(actionBusyRef);
      setClaimBusyIds(current => { const next = new Set(current); next.delete(claim.id); return next; });
    }
  };
  const returnedClaims = claims.filter(claim => claim.type === 'item_returned');
  const wonClaims = claims.filter(claim => claim.type === 'item_won');
  const coinClaims = claims.filter(claim => claim.type === 'coins_sale' || claim.type === 'coins_refund');
  const claimTitle = (claim: MarketClaim) => claim.meal ? claim.meal.name : claim.equipment
    ? 'model' in claim.equipment ? `Arma · ${claim.equipment.model}`
      : 'piece' in claim.equipment ? `Armadura · ${claim.equipment.piece}` : `Acessório · ${claim.equipment.type}`
    : claim.itemId ? itemLabel(claim.itemId) : 'Moedas';
  const claimIcon = (claim: MarketClaim) => claim.meal ? <span aria-hidden="true">{claim.meal.icon}</span>
    : equipmentIcon(claim.equipment, claim.kind) ?? (claim.itemId ? inventoryItemIcon(claim.itemId) : <span aria-hidden="true">🪙</span>);
  const claimCard = (claim: MarketClaim) => <article className="market-claim-card" key={claim.id}>
    <div className="market-claim-main">
      <span className="market-claim-icon" data-rarity={claimRarityKey(claim)}>{claimIcon(claim)}</span>
      <div><strong>{claim.type === 'coins_refund' ? 'Moedas devolvidas' : claimTitle(claim)}</strong>
        {claim.equipment && <small>{RARITY_LABELS[claim.equipment.rarity]} · {attributesSummary(claim.equipment.attributes)}</small>}
        {claim.meal && <small>{RARITY_LABELS[claim.meal.rarity]} · {cookingMealEffectsSummary(claim.meal).join(' · ')}</small>}
        {claim.itemId && !claim.meal && <small>{claim.kind === 'rcore' ? 'Núcleo' : 'Item'}</small>}
      </div>
      <b>{claim.coins !== null ? `🪙 ${formatCoins(claim.coins)}` : claim.meal ? '1 refeição' : `× ${claim.quantity ?? 1}`}</b>
    </div>
    {claimErrors[claim.id] && <p className="market-claim-error" role="alert">{claimErrors[claim.id]}</p>}
    <button type="button" disabled={!online || claimBusyIds.has(claim.id)} onClick={() => { void runClaim(claim); }}>
      {claimBusyIds.has(claim.id) ? 'Retirando…' : 'Retirar'}
    </button>
  </article>;
  const claimGroup = (title: string, items: MarketClaim[]) => items.length > 0 && <section className="market-claim-group">
    <h3>{title}</h3><div className="market-claim-list">{items.map(claimCard)}</div>
  </section>;

  useEffect(() => { void loadConfig(); }, [loadConfig]);
  useEffect(() => { if (config) void loadListings(); }, [config, loadListings]);
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => { if (document.visibilityState === 'visible') void loadListings(true); }, 30_000);
    const onFocus = () => { if (document.visibilityState === 'visible') void loadListings(true); };
    const onOnline = () => { setOnline(true); void loadConfig(); void loadClaims(); if (config) void loadListings(true); };
    const onOffline = () => setOnline(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(tick); window.clearInterval(refresh);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadListings, loadConfig, loadClaims, config]);

  useEffect(() => {
    if (!categoryDialogOpen) {
      if (categoryDialogWasOpenRef.current) categoryTriggerRef.current?.focus();
      categoryDialogWasOpenRef.current = false;
      return;
    }
    categoryDialogWasOpenRef.current = true;
    const dialog = categoryDialogRef.current;
    const getFocusable = () => dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    getFocusable()?.[0]?.focus();
    const onFocusIn = (event: FocusEvent) => {
      if (dialog && event.target instanceof Node && !dialog.contains(event.target)) getFocusable()?.[0]?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setCategoryDialogOpen(false); return; }
      if (event.key !== 'Tab') return;
      const items = Array.from(getFocusable() ?? []) as HTMLElement[];
      if (!items.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [categoryDialogOpen]);

  const serverNow = now + serverOffset;
  const expiredListingsKey = useMemo(() => getExpiredMarketListingsKey(listings, serverNow), [listings, serverNow]);
  useEffect(() => {
    if (!expiredListingsKey) {
      lastExpiryRefreshKeyRef.current = null;
      return;
    }
    if (lastExpiryRefreshKeyRef.current === expiredListingsKey) return;
    lastExpiryRefreshKeyRef.current = expiredListingsKey;
    if (expiryRefreshInFlightRef.current) return;
    expiryRefreshInFlightRef.current = true;
    void loadListings(true).finally(() => {
      expiryRefreshInFlightRef.current = false;
    });
  }, [expiredListingsKey, loadListings]);
  const hasNextPage = listings.length === PAGE_SIZE;
  const rangeLabel = useMemo(() => listings.length ? `${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + listings.length}` : '0', [page, listings.length]);

  const minimumBid = detailsListing ? getMarketMinimumBid(detailsListing, config?.minIncrement ?? 1) : 0;
  const parsedBidAmount = /^\d+$/.test(bidAmount) ? Number(bidAmount) : NaN;
  const bidIsValid = Boolean(detailsListing && config && isMarketBidAmountValid(parsedBidAmount, detailsListing, coinCount, config));
  const runBid = async () => {
    if (!detailsListing || !config || !fibulaSupabase || !online || !bidIsValid || !acquireMarketActionLock(actionBusyRef)) return; setActionBusy(true); setActionError('');
    try {
      const result = await placeMarketBid(fibulaSupabase, { listingId: detailsListing.id, amount: parsedBidAmount });
      setListings(current => current.map(item => item.id === result.listing.id ? result.listing : item));
      setServerOffset(Date.parse(result.serverNow) - Date.now());
      setDetailsTarget(null); setBidAmount(''); void onWalletRefresh?.();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível registrar o lance.';
      setActionError(message);
      if (/terminou|lance mínimo/i.test(message)) void loadListings(true);
    } finally { releaseMarketActionLock(actionBusyRef); setActionBusy(false); }
  };
  const runCancel = async () => {
    if (!cancelTarget || !fibulaSupabase || !online || !acquireMarketActionLock(actionBusyRef)) return; setActionBusy(true); setActionError('');
    try {
      const result = await cancelMarketListing(fibulaSupabase, cancelTarget.id);
      setListings(current => current.filter(item => item.id !== cancelTarget.id));
      setServerOffset(Date.parse(result.serverNow) - Date.now());
      setCancelTarget(null); setActionNotice('Anúncio cancelado. O item ficará guardado para resgate.');
      window.setTimeout(() => setActionNotice(''), 3500); void onWalletRefresh?.();
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Não foi possível cancelar o anúncio.'); }
    finally { releaseMarketActionLock(actionBusyRef); setActionBusy(false); }
  };

  const changeScope = (next: MarketScope) => { setScope(next); setPage(0); };
  const changeCategory = (next: MarketCategory | null) => { setCategory(next); setClassKey(null); setPage(0); };
  const changeClass = (next: MarketClassKey | null) => { setClassKey(next); setPage(0); };

  return <PageFrame eyebrow="MERCADO" title="Market" onBack={onBack} hideHeader stateClassName="side-page market-page">
    <div className="station-page-content side-page-content market-page-content">
      <section className="side-page-panel market-panel">
        <header className="market-wallet">
          <div><span>Saldo no Baú</span><strong>🪙 {formatCoins(coinCount)}</strong></div>
          <button type="button" className="market-refresh" onClick={() => { void loadConfig(); void loadListings(true); }} disabled={refreshing}>
            {refreshing ? 'Atualizando…' : '↻ Atualizar'}
          </button>
        </header>
        {configError && <p className="market-error" role="alert">{configError}</p>}
        {!showClaims ? <>
        <div className="market-results-heading">
          <strong>{scope === 'browse' ? 'Anúncios disponíveis' : scope === 'mine' ? 'Seus anúncios ativos' : 'Leilões em que você participa'}</strong>
          <span>{rangeLabel} · página {page + 1}</span>
        </div>
        <div className="market-results-body">
          {!online ? <div className="market-empty" role="status"><span aria-hidden="true">📡</span><strong>O Market precisa de internet.</strong></div>
            : loading ? <div className="market-loading"><LoadingSpinner /></div>
            : error ? <div className="market-empty" role="alert"><strong>Não foi possível carregar o Market</strong><p>{error}</p><button type="button" onClick={() => { void loadConfig(); void loadListings(true); }}>Tentar de novo</button></div>
            : listings.length === 0 ? <div className="market-empty"><span aria-hidden="true">🪙</span><strong>Nenhum anúncio nesta categoria.</strong><p>Não há anúncios ativos para os filtros selecionados.</p></div>
            : <div className="market-listings" aria-live="polite">{listings.map(listing => <ListingCard key={listing.id} listing={listing} now={serverNow} scope={scope} online={online} onBid={item => { setDetailsTarget(item); setBidAmount(String(item.currentBid === null ? item.startPrice : item.currentBid + (config?.minIncrement ?? 1))); setActionError(''); }} onCancel={item => { setCancelTarget(item); setActionError(''); }} onDetails={item => { setDetailsTarget(item); setBidAmount(String(item.currentBid === null ? item.startPrice : item.currentBid + (config?.minIncrement ?? 1))); setActionError(''); }} />)}</div>}
        </div>
        <div className="market-filter-row">
          <span className="market-active-filters">Categoria: {category === null ? 'Todas' : CATEGORY_LABELS[category]}{category === 'arma' && classKey ? ' · ' + CLASS_LABELS[classKey] : ''}</span>
          <button ref={categoryTriggerRef} type="button" className="market-category-trigger" aria-label="Filtrar por categoria" aria-haspopup="dialog" aria-expanded={categoryDialogOpen} onClick={() => setCategoryDialogOpen(true)}>🔍</button>
        </div>
        <footer className="market-pagination">
          <button type="button" disabled={page === 0 || loading} onClick={() => setPage(current => Math.max(0, current - 1))}>← Anterior</button>
          <span>Página {page + 1}</span>
          <button type="button" disabled={!hasNextPage || loading} onClick={() => setPage(current => current + 1)}>Próxima →</button>
        </footer>
        </> : <div className="market-claims-body">
          {!online ? <div className="market-empty" role="status"><strong>O Market precisa de internet</strong></div>
            : claimsLoading ? <div className="market-loading"><LoadingSpinner /></div>
            : claimsError ? <div className="market-empty" role="alert"><strong>Não foi possível carregar os resgates</strong><p>{claimsError}</p><button type="button" onClick={() => { void loadClaims(); }}>Tentar de novo</button></div>
            : claims.length === 0 ? <div className="market-empty"><strong>Nada para resgatar.</strong></div>
            : <>{claimGroup('Itens que voltaram', returnedClaims)}{claimGroup('Itens arrematados', wonClaims)}{claimGroup('Moedas a receber', coinClaims)}</>}
        </div>}
        <nav className="market-bottom-filters" aria-label="Seções do Market">
          <div className="market-scope-tabs ranking-mode-tabs" role="tablist" aria-label="Seção">
            <button type="button" role="tab" className={!showClaims && scope === 'browse' ? 'active' : ''} aria-selected={!showClaims && scope === 'browse'} onClick={() => { setShowClaims(false); changeScope('browse'); }}>Explorar</button>
            <button type="button" role="tab" className={!showClaims && scope === 'mine' ? 'active' : ''} aria-selected={!showClaims && scope === 'mine'} onClick={() => { setShowClaims(false); changeScope('mine'); }}>Meus anúncios</button>
            <button type="button" role="tab" className={!showClaims && scope === 'bidding' ? 'active' : ''} aria-selected={!showClaims && scope === 'bidding'} onClick={() => { setShowClaims(false); changeScope('bidding'); }}>Meus lances</button>
            <button type="button" role="tab" className={showClaims ? 'active' : ''} aria-selected={showClaims} onClick={() => { setShowClaims(true); void loadClaims(); }}>Resgate{claims.length > 0 ? ` (${claims.length})` : ''}</button>
          </div>
        </nav>
        {actionNotice && <p className="market-action-notice" role="status">{actionNotice}</p>}
        {detailsListing && <div className="market-action-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !actionBusy) setDetailsTarget(null); }}>
          <section className="market-action-dialog market-details-dialog" role="dialog" aria-modal="true" aria-label="Detalhes do anúncio">
            <header><h2>Detalhes do anúncio</h2><button type="button" aria-label="Fechar" disabled={actionBusy} onClick={() => setDetailsTarget(null)}>×</button></header>
            <div className="market-action-card market-details-card">
              <div className="market-details-heading"><span className="market-listing-icon" data-rarity={listingRarityKey(detailsListing)} style={detailsListing.meal ? rarityGlowStyle(detailsListing.meal.rarity) : detailsListing.itemId ? itemRarityGlow(detailsListing.itemId) : rarityGlowStyle(detailsListing.rarity)}>{listingIcon(detailsListing)}</span><strong>{listingTitle(detailsListing)}</strong></div>
              <p>{CATEGORY_LABELS[detailsListing.category]} · {RARITY_LABELS[listingRarityKey(detailsListing)]}</p>
              {detailsListing.classKey && <p>Classe: <strong>{CLASS_LABELS[detailsListing.classKey]}</strong></p>}
              {listingDetails(detailsListing).length > 0 && <ul className="market-details-list">{listingDetails(detailsListing).map((detail, index) => <li key={index}>{detail}</li>)}</ul>}
              <p>Quantidade: <strong>{detailsListing.kind === 'meal' ? '1 refeição' : formatCoins(detailsListing.quantity)}</strong></p>
              <p>Lances: <strong>{detailsListing.bidCount}</strong></p>
              <div className="market-details-prices">
                <p>Inicial: <strong>{formatCoins(detailsListing.startPrice)} 🪙</strong></p>
                <p>Atual: <strong>{detailsListing.bidCount > 0 ? `${formatCoins(detailsListing.currentBid ?? detailsListing.startPrice)} 🪙` : 'sem lances'}</strong></p>
                <p>{detailsListing.bidCount > 0 ? 'Termina em' : 'Expira em'}: <strong>{formatMarketCountdown(detailsListing.endsAt ?? detailsListing.expiresAt, serverNow)}</strong></p>
              </div>
              {!detailsListing.isMine && (scope === 'browse' || scope === 'bidding') && <section className="market-bid-section">
                {detailsListing.isHighBidder ? <p>Seu lance é o maior</p> : <>
                  <p>Valor mínimo: <strong>{formatCoins(minimumBid)} 🪙</strong></p>
                  <label htmlFor="market-bid-amount">Seu lance</label>
                  <input id="market-bid-amount" type="number" inputMode="numeric" step="1" min={minimumBid} max={Math.min(coinCount, config?.maxPrice ?? coinCount)} value={bidAmount} onChange={event => setBidAmount(event.target.value)} />
                  <p>Saldo atual: <strong>{formatCoins(coinCount)} 🪙</strong></p>
                  <small>As moedas do lance ficam reservadas e voltam se alguém cobrir.</small>
                  {!online && <p role="status">O Market precisa de internet</p>}
                  {actionError && <p className="market-action-error" role="alert">{actionError}</p>}
                  <div className="market-action-buttons"><button type="button" className="market-action-primary" disabled={!online || actionBusy || !bidIsValid} onClick={() => { void runBid(); }}>{actionBusy ? 'Enviando…' : detailsListing.bidCount > 0 ? 'Cobrir lance' : 'Dar lance'}</button></div>
                </>}
              </section>}
              <div className="market-action-buttons"><button type="button" disabled={actionBusy} onClick={() => setDetailsTarget(null)}>Fechar</button></div>
            </div>
          </section>
        </div>}
        {cancelTarget && <div className="market-action-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !actionBusy) setCancelTarget(null); }}>
          <section className="market-action-dialog" role="dialog" aria-modal="true" aria-label="Cancelar anúncio">
            <header><h2>Cancelar anúncio</h2><button type="button" aria-label="Fechar" disabled={actionBusy} onClick={() => setCancelTarget(null)}>×</button></header>
            <div className="market-action-card"><p>Cancelar este anúncio? O item voltará para a sua área de resgate.</p>
              {!online && <p role="status">O Market precisa de internet</p>}
              {actionError && <p className="market-action-error" role="alert">{actionError}</p>}
              <div className="market-action-buttons"><button type="button" className="market-action-primary" disabled={!online || actionBusy} onClick={() => { void runCancel(); }}>{actionBusy ? 'Cancelando…' : 'Confirmar cancelamento'}</button><button type="button" disabled={actionBusy} onClick={() => setCancelTarget(null)}>Cancelar</button></div>
            </div>
          </section>
        </div>}
        {categoryDialogOpen && <div className="market-category-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setCategoryDialogOpen(false); }}>
          <div ref={categoryDialogRef} className="market-category-dialog" role="dialog" aria-modal="true" aria-label="Escolher categoria" tabIndex={-1}>
            <header className="market-category-dialog-head"><h2>Categorias</h2><button type="button" className="market-category-close" aria-label="Fechar categorias" onClick={() => setCategoryDialogOpen(false)}>×</button></header>
            <div className="market-category-dialog-content">
              <section className="market-category-section" aria-label="Categoria"><div className="market-category-options">
                <button type="button" className={category === null ? 'active' : ''} aria-pressed={category === null} onClick={() => { changeCategory(null); setCategoryDialogOpen(false); }}>Todas</button>
                {CATEGORY_OPTIONS.map(option => <button key={option.value} type="button" className={category === option.value ? 'active' : ''} aria-pressed={category === option.value} onClick={() => { changeCategory(option.value); setCategoryDialogOpen(false); }}>{CATEGORY_LABELS[option.value]}</button>)}
              </div></section>
              {category === 'arma' && <section className="market-category-section" aria-label="Classe"><h3>Classe</h3><div className="market-category-options">
                <button type="button" className={classKey === null ? 'active' : ''} aria-pressed={classKey === null} onClick={() => { changeClass(null); setCategoryDialogOpen(false); }}>Todas classes</button>
                {MARKET_CLASSES.map(key => <button key={key} type="button" className={classKey === key ? 'active' : ''} aria-pressed={classKey === key} onClick={() => { changeClass(key); setCategoryDialogOpen(false); }}>{CLASS_LABELS[key]}</button>)}
              </div></section>}
            </div>
          </div>
        </div>}
      </section>
    </div>
    <SideNav current={null} onLobby={onBack} onOpenPage={onOpenSidePage} />
  </PageFrame>;
}
