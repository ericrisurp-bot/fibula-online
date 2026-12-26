import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
const viewports = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 800, height: 360 },
];
const outputDir = new URL('../artifacts/market-side-nav/', import.meta.url);
await mkdir(outputDir, { recursive: true });
const scenarios = [
  { name: 'explorar', heading: 'Anúncios disponíveis', active: 'browse', claims: false, empty: false },
  { name: 'meus-anuncios', heading: 'Seus anúncios ativos', active: 'mine', claims: false, empty: false },
  { name: 'resgate-vazio', heading: 'Resgate', active: 'claims', claims: true, empty: true },
  { name: 'resgate-itens', heading: 'Resgate', active: 'claims', claims: true, empty: false },
];
const sideNav = `<nav class="side-nav" aria-label="Navegação das páginas">
  <button class="side-nav-button is-inactive">Status</button>
  <button class="side-nav-button is-inactive">Arsenal</button>
  <button class="side-nav-button is-inactive">Amigos</button>
  <button class="side-nav-button is-inactive">Baú</button>
  <button class="side-nav-button side-nav-lobby is-inactive">Lobby</button>
</nav>`;
const tabs = active => `<nav class="market-bottom-filters" aria-label="Seções do Market">
  <div class="market-scope-tabs ranking-mode-tabs" role="tablist" aria-label="Seção">
    <button role="tab" aria-selected="${active === 'browse'}" class="${active === 'browse' ? 'active' : ''}">Explorar</button>
    <button role="tab" aria-selected="${active === 'mine'}" class="${active === 'mine' ? 'active' : ''}">Meus anúncios</button>
    <button role="tab" aria-selected="false">Meus lances</button>
    <button role="tab" aria-selected="${active === 'claims'}" class="${active === 'claims' ? 'active' : ''}">Resgate</button>
  </div>
</nav>`;
const listing = (name, badge = '') => `<article class="market-listing-card">
  <header class="market-listing-heading"><span class="market-listing-icon">📦</span><div class="market-listing-title"><strong>${name}</strong><small>Material · Comum</small></div><div class="market-listing-tags">${badge ? `<span>${badge}</span>` : ''}</div></header>
  <p class="market-listing-details">Madeira · lote inteiro</p><div class="market-listing-price"><strong>Lance inicial: 100 🪙</strong></div>
  <div class="market-listing-meta"><span>Quantidade <b>× 10</b></span><span class="market-listing-expiry">Sem lances · expira em <b>6d 5h</b></span></div>
  <div class="market-listing-actions"><button>Dar lance</button></div>
</article>`;
const claims = empty => empty
  ? '<div class="market-empty"><strong>Nada para resgatar.</strong></div>'
  : `<section class="market-claim-group"><h3>Itens que voltaram</h3><div class="market-claim-list">
      <article class="market-claim-card"><div class="market-claim-main"><span class="market-claim-icon">🪵</span><div><strong>Madeira</strong><small>Item · Material</small></div><b>× 10</b></div><button>Retirar</button></article>
      <article class="market-claim-card"><div class="market-claim-main"><span class="market-claim-icon">🪙</span><div><strong>Moedas devolvidas</strong></div><b>🪙 250</b></div><button>Retirar</button></article>
    </div></section>`;
const makeHtml = scenario => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}
html,body{margin:0;width:100%;height:100%;overflow:hidden}
:root{--rl-bg:#344d77;--rl-panel:#5d7fc8;--rl-panel-soft:#4a68a8;--rl-card:#eef5ff;--rl-card-fg:#14305f;--rl-card-muted:#4b628f;--rl-border:#1f3a6e;--rl-text:#fff;--rl-muted:#e6efff;--rl-head:#9a5a24;--rl-head-fg:#fff;--rl-gold:#f5b82e;--rl-gold-fg:#3a2600;--side-nav-clearance:calc(68px + env(safe-area-inset-bottom))}
</style></head><body>
<main class="station-page side-page market-page">
  <div class="station-page-content side-page-content market-page-content">
    <section class="side-page-panel market-panel">
      <header class="market-wallet"><div><span>Saldo no Baú</span><strong>🪙 1.234</strong></div><button class="market-refresh">↻ Atualizar</button></header>
      ${scenario.claims ? `<div class="market-results-heading"><strong>Resgate</strong></div><div class="market-claims-body">${claims(scenario.empty)}</div>` : `
      <div class="market-results-heading"><strong>${scenario.heading}</strong><span>1–2 · página 1</span></div>
      <div class="market-results-body"><div class="market-listings">${scenario.active === 'mine' ? listing('Meu anúncio', 'Seu anúncio') : listing('Madeira')}${listing('Carne de lobo')}</div></div>
      <div class="market-filter-row"><span class="market-active-filters">Categoria: Todas</span><button class="market-category-trigger" aria-label="Filtrar por categoria">🔍</button></div>
      <footer class="market-pagination"><button disabled>← Anterior</button><span>Página 1</span><button>Próxima →</button></footer>`}
      ${tabs(scenario.active)}
    </section>
  </div>
  ${sideNav}
</main></body></html>`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });
let failures = 0;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  for (const scenario of scenarios) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setContent(makeHtml(scenario), { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(() => {
      const rect = selector => {
        const element = document.querySelector(selector);
        if (!(element instanceof HTMLElement)) return null;
        const r = element.getBoundingClientRect();
        return { left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height };
      };
      const tabs=rect('.market-bottom-filters'), side=rect('.side-nav');
      const category=rect('.market-category-trigger'), pagination=rect('.market-pagination');
      const content=rect('.market-results-body') ?? rect('.market-claims-body');
      const inside = r => r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      return {
        tabs,side,category,pagination,content,
        tabsFixed:getComputedStyle(document.querySelector('.market-bottom-filters')).position === 'fixed',
        tabsAboveSide:tabs && side && tabs.bottom <= side.top,
        tabsVisible:inside(tabs),sideVisible:inside(side),
        categoryVisible:category ? inside(category) : true,
        categoryAboveTabs:category && tabs ? category.bottom <= tabs.top : true,
        paginationAboveTabs:pagination && tabs ? pagination.bottom <= tabs.top : true,
        contentScrollable:content && ['auto','scroll'].includes(getComputedStyle(document.querySelector('.market-results-body') ?? document.querySelector('.market-claims-body')).overflowY),
        tabCount:document.querySelectorAll('.market-scope-tabs [role="tab"]').length,
        inactiveSideButtons:document.querySelectorAll('.side-nav-button.is-inactive').length,
        activeSideButtons:document.querySelectorAll('.side-nav-button.is-active').length,
        sideCurrentCount:document.querySelectorAll('.side-nav-button[aria-current]').length,
      };
    });
    const checks = [
      ['abas com posição fixa',result.tabsFixed],
      ['abas acima da SideNav',result.tabsAboveSide],
      ['abas visíveis',result.tabsVisible],
      ['SideNav visível',result.sideVisible],
      ['cinco botões inativos',result.inactiveSideButtons === 5],
      ['nenhum botão ativo ou com aria-current',result.activeSideButtons === 0 && result.sideCurrentCount === 0],
      ['quatro abas renderizadas',result.tabCount === 4],
      ['conteúdo com scroll interno',result.contentScrollable],
      ['lupa visível',result.categoryVisible],
      ['lupa acima das abas',result.categoryAboveTabs],
      ['paginação acima das abas',result.paginationAboveTabs],
    ].filter(([name]) => !(scenario.claims && ['lupa visível','lupa acima das abas','paginação acima das abas'].includes(name)));
    for (const [name,ok] of checks) if (!ok) { failures++; console.error(scenario.name+' — '+name+' falhou'); }
    const screenshot = new URL(`../artifacts/market-side-nav/${scenario.name}-390x844.png`, import.meta.url);
    await page.screenshot({ path: screenshot.pathname, fullPage: false });
    console.log(JSON.stringify({ scenario:scenario.name,viewport:'390x844',...result,failed:checks.filter(([,ok])=>!ok).map(([name])=>name),screenshot:screenshot.pathname }));
  }
  for (const viewport of viewports.filter(item => item.width !== 390)) {
    await page.setViewportSize(viewport);
    await page.setContent(makeHtml(scenarios[0]), { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(() => {
      const tabs=document.querySelector('.market-bottom-filters').getBoundingClientRect();
      const side=document.querySelector('.side-nav').getBoundingClientRect();
      return { tabsBottom:tabs.bottom, sideTop:side.top, ok:tabs.bottom <= side.top };
    });
    if (!result.ok) { failures++; console.error(viewport.width+'x'+viewport.height+' — abas sobrepõem SideNav'); }
    console.log(JSON.stringify({ viewport:viewport.width+'x'+viewport.height,...result }));
  }
} finally { await browser.close(); }
if (failures) process.exitCode = 1;
