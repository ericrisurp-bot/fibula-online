import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const viewports = [
  { width: 360, height: 800, label: '360x800' },
  { width: 412, height: 915, label: '412x915' },
  { width: 800, height: 360, label: '800x360' },
];
const families = [
  {
    name: 'Arsenal',
    host: '<div class="side-page arsenal-side"></div>',
    backdrop: 'arsenal-action-backdrop',
    dialog: 'arsenal-action-dialog',
    button: 'arsenal-action-button',
    primary: 'is-primary',
    secondary: 'is-secondary',
    market: 'is-market',
    danger: 'danger',
  },
  {
    name: 'Baú',
    host: '<div class="side-page bau-side"></div>',
    backdrop: 'bau-action-backdrop',
    dialog: 'bau-action-dialog',
    button: 'bau-action-button',
    primary: 'is-primary',
    secondary: 'is-secondary',
    market: 'is-market',
    danger: 'danger',
  },
];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const family of families) {
      for (const withMarket of [false, true]) {
        const button = family.button;
        const marketButton = withMarket
          ? `<button class="${button} ${family.market}">Vender no Market</button>`
          : '';
        const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>
          ${family.host}
          <div class="${family.backdrop}">
            <section class="${family.dialog}" role="dialog" aria-modal="true">
              <header><strong>Luva</strong><button type="button" aria-label="Fechar">×</button></header>
              <button class="${button} ${family.primary}">Equipar</button>
              ${marketButton}
              <button class="${button} ${family.secondary}">Detalhes</button>
              <button class="${button} ${family.danger}">Excluir</button>
            </section>
          </div>
        </body></html>`;
        await page.setContent(html, { waitUntil: 'domcontentloaded' });
        const metrics = await page.locator(`.${family.dialog}`).evaluate(dialog => {
          const close = dialog.querySelector('header button');
          const rect = close.getBoundingClientRect();
          const touch = getComputedStyle(close, '::after');
          const hit = document.elementFromPoint(rect.left - 1, rect.top + rect.height / 2);
          return {
            width: dialog.getBoundingClientRect().width,
            height: dialog.getBoundingClientRect().height,
            clientHeight: dialog.clientHeight,
            scrollHeight: dialog.scrollHeight,
            closeWidth: rect.width,
            closeHeight: rect.height,
            touchWidth: parseFloat(touch.width),
            touchHeight: parseFloat(touch.height),
            closeTouchHit: hit === close,
          };
        });
        const maxHeight = withMarket ? 260 : 215;
        assert.ok(metrics.width <= 300.5, `${family.name} ${viewport.label}: largura ${metrics.width}px > 300px`);
        assert.ok(metrics.height <= maxHeight, `${family.name} ${viewport.label} ${withMarket ? 'com Market' : 'sem Market'}: altura ${metrics.height}px > ${maxHeight}px`);
        assert.ok(metrics.scrollHeight <= metrics.clientHeight, `${family.name} ${viewport.label}: modal precisou de rolagem interna`);
        assert.ok(metrics.closeWidth >= 40 && metrics.closeHeight >= 40, `${family.name} ${viewport.label}: botão × menor que 40x40`);
        assert.ok(metrics.touchWidth >= 44 && metrics.touchHeight >= 44, `${family.name} ${viewport.label}: área de toque do × menor que 44x44 (${metrics.touchWidth}x${metrics.touchHeight})`);
        assert.ok(metrics.closeTouchHit, `${family.name} ${viewport.label}: área de toque externa do × não foi atingida`);
        console.log(`${family.name} ${viewport.label} ${withMarket ? 'com Market' : 'sem Market'}: ${metrics.width.toFixed(0)}x${metrics.height.toFixed(0)}px, sem rolagem, × com área de toque >=44x44.`);
      }
    }
  }
  console.log('action-modal-layout: OK — Arsenal e Baú em 360x800, 412x915 e 800x360.');
} finally {
  await browser.close();
}
