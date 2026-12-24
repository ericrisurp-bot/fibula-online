import { useCallback, useEffect, useMemo, useState } from 'react';
import { fibulaSupabase } from '../auth/supabase';
import { inventoryItemIcon, itemLabel, itemRarityGlow, rarityGlowStyle } from '../game/itemPresentation';
import { parseCoreItemId } from '../game/cores';
import {
  getMarketConfig, getMarketListings, MARKET_CLASSES,
  formatMarketCountdown, type MarketCategory, type MarketClassKey, type MarketConfig,
  type MarketAttribute, type MarketListing, type MarketScope,
} from '../game/market';
import BackToLobbyButton from './BackToLobbyButton';
import LoadingSpinner from './LoadingSpinner';
import PageFrame from './PageFrame';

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
  { value: 'material', label: 'Materiais' },
];
const CLASS_LABELS: Record<MarketClassKey, string> = {
  guerreiro: 'Guerreiro', mago: 'Mago', arqueiro: 'Arqueiro', druida: 'Druida',
};
const CATEGORY_LABELS: Record<MarketCategory, string> = {
  material: 'Materiais', nucleo_fechado: 'Núcleo fechado', nucleo_aberto: 'Núcleo aberto',
  arma: 'Arma', capacete: 'Capacete', peitoral: 'Armadura', calca: 'Calça',
  bota: 'Bota', luva: 'Luva', acessorio: 'Acessórios',
};
const RARITY_LABELS: Record<string, string> = {
  normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Raro', legendary: 'Lendário',
};
const formatCoins = (value: number) => new Intl.NumberFormat('pt-BR').format(value);
const formatDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

function listingTitle(listing: MarketListing): string {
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
function attributesSummary(attributes: MarketAttribute[]): string {
  return attributes.map(attribute => `${attribute.key} ${attribute.value >= 0 ? '+' : ''}${attribute.value}`).join(' · ');
}
function listingDetails(listing: MarketListing): string[] {
  const details: string[] = [];
  const equipment = listing.equipment;
  if (equipment && 'model' in equipment) {
    details.push(`Tier ${equipment.tier}`, `Dano ${equipment.damage}`);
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
function listingIcon(listing: MarketListing) {
  if (listing.itemId) return inventoryItemIcon(listing.itemId);
  if (listing.kind === 'weapon') return <span aria-hidden="true">⚔️</span>;
  if (listing.kind === 'armor') return <span aria-hidden="true">🛡️</span>;
  if (listing.kind === 'accessory') return <span aria-hidden="true">💍</span>;
  if (listing.kind === 'rcore') return <span aria-hidden="true">💎</span>;
  return <span aria-hidden="true">📦</span>;
}
function ListingCard({ listing, now }: { listing: MarketListing; now: number }) {
  const target = listing.endsAt ?? listing.expiresAt;
  const hasBids = listing.bidCount > 0;
  const price = listing.currentBid ?? listing.startPrice;
  const rarityLabel = listing.rarity ? RARITY_LABELS[listing.rarity] : null;
  const iconStyle = listing.itemId ? itemRarityGlow(listing.itemId) : rarityGlowStyle(listing.rarity);
  const details = listingDetails(listing);
  return <article className="market-listing-card">
    <header className="market-listing-heading">
      <span className="market-listing-icon" style={iconStyle}>{listingIcon(listing)}</span>
      <div className="market-listing-title">
        <strong>{listingTitle(listing)}</strong>
        <small>{CATEGORY_LABELS[listing.category]}{rarityLabel ? ` · ${rarityLabel}` : ''}</small>
        {listing.classKey && <small>{CLASS_LABELS[listing.classKey]}</small>}
      </div>
      <div className="market-listing-tags">
        {listing.isMine && <span>Seu anúncio</span>}
        {listing.isHighBidder && <span>Seu lance é o melhor</span>}
      </div>
    </header>
    {details.length > 0 && <p className="market-listing-details">{details.join(' · ')}</p>}
    <div className="market-listing-price">
      <span>{hasBids ? 'Melhor lance' : 'Lance inicial'}</span>
      <strong>🪙 {formatCoins(price)}</strong>
    </div>
    <div className="market-listing-meta">
      <span>Quantidade <b>× {formatCoins(listing.quantity)}</b></span>
      <span>{hasBids ? 'Lances' : 'Situação'} <b>{hasBids ? listing.bidCount : 'Sem lances'}</b></span>
      <span>{hasBids ? 'Termina em' : 'Expira em'} <b>{formatMarketCountdown(target, now)}</b></span>
    </div>
  </article>;
}

type Props = { onBack: () => void; coinCount: number };
export default function MarketPage({ onBack, coinCount }: Props) {
  const [scope, setScope] = useState<MarketScope>('browse');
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

  const loadConfig = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) { setConfigError('O Market precisa de internet.'); setLoading(false); return; }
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
    if (typeof navigator !== 'undefined' && !navigator.onLine) { setError('O Market precisa de internet.'); setLoading(false); setRefreshing(false); return; }
    if (!fibulaSupabase) { setError('Conexão com o servidor indisponível.'); setLoading(false); setRefreshing(false); return; }
    if (!config) return;
    if (showSpinner) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const result = await getMarketListings(fibulaSupabase, {
        scope, category, classKey: category === 'arma' ? classKey : null,
        limit: PAGE_SIZE, offset: page * PAGE_SIZE, maxPrice: config.maxPrice,
      });
      setListings(result.listings);
      setServerOffset(Date.parse(result.serverNow) - Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os anúncios.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [scope, category, classKey, page, config]);

  useEffect(() => { void loadConfig(); }, [loadConfig]);
  useEffect(() => { if (config) void loadListings(); }, [config, loadListings]);
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => { if (document.visibilityState === 'visible') void loadListings(true); }, 30_000);
    const onFocus = () => { if (document.visibilityState === 'visible') void loadListings(true); };
    const onOnline = () => { setOnline(true); void loadConfig(); if (config) void loadListings(true); };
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
  }, [loadListings, loadConfig, config]);

  const serverNow = now + serverOffset;
  const hasNextPage = listings.length === PAGE_SIZE;
  const rangeLabel = useMemo(() => listings.length ? `${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + listings.length}` : '0', [page, listings.length]);

  const changeScope = (next: MarketScope) => { setScope(next); setPage(0); };
  const changeCategory = (next: MarketCategory | null) => { setCategory(next); setClassKey(null); setPage(0); };
  const changeClass = (next: MarketClassKey | null) => { setClassKey(next); setPage(0); };

  return <PageFrame eyebrow="MERCADO" title="Market" onBack={onBack} stateClassName="side-page market-page">
    <div className="station-page-content side-page-content market-page-content">
      <section className="side-page-panel market-panel">
        <header className="market-wallet">
          <div><span>Saldo no Baú</span><strong>🪙 {formatCoins(coinCount)}</strong></div>
          <button type="button" className="market-refresh" onClick={() => { void loadConfig(); void loadListings(true); }} disabled={refreshing}>
            {refreshing ? 'Atualizando…' : '↻ Atualizar'}
          </button>
        </header>
        {!online && <p className="market-offline" role="status">Sem conexão. Os dados exibidos podem estar desatualizados.</p>}
        {configError && <p className="market-error" role="alert">{configError}</p>}
        <nav className="market-scope-tabs" aria-label="Seção do Market">
          <button type="button" className={scope === 'browse' ? 'active' : ''} aria-pressed={scope === 'browse'} onClick={() => changeScope('browse')}>Mercado</button>
          <button type="button" className={scope === 'mine' ? 'active' : ''} aria-pressed={scope === 'mine'} onClick={() => changeScope('mine')}>Meus anúncios</button>
          <button type="button" className={scope === 'bidding' ? 'active' : ''} aria-pressed={scope === 'bidding'} onClick={() => changeScope('bidding')}>Meus lances</button>
        </nav>
        <div className="market-filters">
          <label>Categoria
            <select value={category ?? ''} onChange={event => changeCategory(event.target.value ? event.target.value as MarketCategory : null)}>
              <option value="">Todas as categorias</option>
              {CATEGORY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {category === 'arma' && <label>Classe
            <select value={classKey ?? ''} onChange={event => changeClass(event.target.value ? event.target.value as MarketClassKey : null)}>
              <option value="">Todas as classes</option>
              {MARKET_CLASSES.map(key => <option key={key} value={key}>{CLASS_LABELS[key]}</option>)}
            </select>
          </label>}
        </div>
        {config && <div className="market-rules">
          <span>Lote: <b>{formatCoins(config.lotSize)}</b></span>
          <span>Limite: <b>{config.maxActiveListings}</b></span>
          <span>Prazo: <b>{config.listingDays} dias</b></span>
          <span>Leilão: <b>{config.auctionHours} h</b></span>
          <span>Taxa: <b>{config.feePct}%</b></span>
          <span>Incremento: <b>🪙 {formatCoins(config.minIncrement)}</b></span>
          <span>Preço máximo: <b>🪙 {formatCoins(config.maxPrice)}</b></span>
        </div>}
        <div className="market-results-heading">
          <strong>{scope === 'browse' ? 'Anúncios disponíveis' : scope === 'mine' ? 'Seus anúncios ativos' : 'Leilões em que você participa'}</strong>
          <span>{rangeLabel} · página {page + 1}</span>
        </div>
        {!online ? <div className="market-empty" role="status"><span aria-hidden="true">📡</span><strong>O Market precisa de internet.</strong></div>
          : loading ? <div className="market-loading"><LoadingSpinner /></div>
          : error ? <div className="market-empty" role="alert"><strong>Não foi possível carregar o Market</strong><p>{error}</p><button type="button" onClick={() => { void loadConfig(); void loadListings(true); }}>Tentar de novo</button></div>
          : listings.length === 0 ? <div className="market-empty"><span aria-hidden="true">🪙</span><strong>Nenhum anúncio nesta categoria.</strong><p>Não há anúncios ativos para os filtros selecionados.</p></div>
          : <div className="market-listings" aria-live="polite">{listings.map(listing => <ListingCard key={listing.id} listing={listing} now={serverNow} />)}</div>}
        <footer className="market-pagination">
          <button type="button" disabled={page === 0 || loading} onClick={() => setPage(current => Math.max(0, current - 1))}>← Anterior</button>
          <span>Página {page + 1}</span>
          <button type="button" disabled={!hasNextPage || loading} onClick={() => setPage(current => current + 1)}>Próxima →</button>
        </footer>
        <p className="market-readonly-note">Esta etapa é somente para consulta. Anúncios e lances não podem ser criados ou alterados aqui.</p>
      </section>
    </div>
    <BackToLobbyButton onClick={onBack} />
  </PageFrame>;
}
