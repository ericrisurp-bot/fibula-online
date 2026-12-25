import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
const viewports = [
  { width: 360, height: 640 },
  { width: 412, height: 915 },
  { width: 800, height: 360 },
];
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}
html,body{margin:0;width:100%;height:100%;overflow:hidden}
:root{--rl-bg:#344d77;--rl-panel:#5d7fc8;--rl-panel-soft:#4a68a8;--rl-card:#eef5ff;--rl-card-fg:#14305f;--rl-card-muted:#4b628f;--rl-border:#1f3a6e;--rl-text:#fff;--rl-muted:#e6efff;--rl-head:#9a5a24;--rl-head-fg:#fff;--rl-gold:#f5b82e;--rl-gold-fg:#3a2600}
</style></head><body>
<main class="side-page market-page">
  <div class="station-page-content side-page-content market-page-content">
    <section class="side-page-panel market-panel">
      <header class="market-wallet"><div><span>Saldo no Baú</span><strong>🪙 1.234</strong></div><button class="market-refresh">↻ Atualizar</button></header>
      <div class="market-results-heading"><strong>Anúncios disponíveis</strong><span>1–50 · página 1</span></div>
      <div class="market-results-body"><div class="market-listings"><article class="market-listing-card"><strong>Material</strong><p class="market-listing-details">Detalhes</p></article></div></div>
      <div class="market-filter-row"><span class="market-active-filters">Categoria: Todas</span><button class="market-category-trigger" aria-label="Filtrar por categoria">🔍</button></div>
      <footer class="market-pagination"><button disabled>← Anterior</button><span>Página 1</span><button>Próxima →</button></footer>
      <nav class="market-bottom-filters"><div class="market-scope-tabs"><button>Explorar</button><button>Meus anúncios</button><button>Meus lances</button></div></nav>
    </section>
  </div>
  <button class="back-to-lobby-button">← Lobby</button>
</main></body></html>`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });
let failures = 0;
try {
  const page = await browser.newPage();
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(() => {
      const rect = selector => {
        const element = document.querySelector(selector);
        if (!(element instanceof HTMLElement)) return null;
        const r = element.getBoundingClientRect();
        return { left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height };
      };
      const intersects = (a,b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const trigger=rect('.market-category-trigger'), filter=rect('.market-filter-row'), pagination=rect('.market-pagination');
      const tabs=rect('.market-bottom-filters'), lobby=rect('.back-to-lobby-button');
      const inViewport = r => r && r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
      return {
        viewport:innerWidth+'x'+innerHeight,trigger,filter,pagination,tabs,lobby,
        triggerVisible:inViewport(trigger),paginationVisible:inViewport(pagination),tabsVisible:inViewport(tabs),
        triggerSizeOk:trigger?.width>=44 && trigger?.height>=44,
        filterBeforePagination:filter && pagination && filter.bottom<=pagination.top,
        paginationBeforeTabs:pagination && tabs && pagination.bottom<=tabs.top,
        triggerLobbyOverlap:intersects(trigger,lobby),tabsLobbyOverlap:intersects(tabs,lobby),
        paginationLobbyOverlap:intersects(pagination,lobby),
      };
    });
    const checks = [
      ['lupa visível',result.triggerVisible],
      ['alvo de toque mínimo 44x44',result.triggerSizeOk],
      ['linha do filtro acima da paginação',result.filterBeforePagination],
      ['paginação acima das abas',result.paginationBeforeTabs],
      ['abas visíveis',result.tabsVisible],
      ['paginação visível',result.paginationVisible],
      ['lupa sem sobreposição com Lobby',!result.triggerLobbyOverlap],
      ['abas sem sobreposição com Lobby',!result.tabsLobbyOverlap],
      ['paginação sem sobreposição com Lobby',!result.paginationLobbyOverlap],
    ];
    for (const [name,ok] of checks) if(!ok){failures++;console.error(result.viewport+' — '+name+' falhou');}
    console.log(JSON.stringify({...result,failures:checks.filter(([,ok])=>!ok).map(([name])=>name)}));
  }
} finally { await browser.close(); }
if(failures) process.exitCode=1;
