import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const viewports = [
  { width: 412, height: 915, name: '412x915' }, { width: 393, height: 852, name: '393x852' },
  { width: 720, height: 1600, name: '720x1600' }, { width: 915, height: 412, name: '915x412' },
  { width: 1280, height: 720, name: '1280x720' }, { width: 1600, height: 720, name: '1600x720' },
];
const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'spa', logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/christmas-splash', { recursive: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/`);
  await page.evaluate(async () => {
    const React = await import('/node_modules/.vite/deps/react.js').catch(() => null);
    const ReactDOM = await import('/node_modules/.vite/deps/react-dom_client.js').catch(() => null);
    if (!React || !ReactDOM) throw new Error('React ESM do Vite indisponível para fixture.');
    const { default: ChristmasBackdrop } = await import('/src/ui/ChristmasBackdrop.tsx');
    const root = ReactDOM.createRoot(document.getElementById('root'));
    root.render(React.createElement(ChristmasBackdrop));
    window.__splashRoot = root;
  });
  for (const period of ['inside', 'outside']) {
    await page.evaluate(period => {
      const instant = period === 'inside' ? '2026-12-15T15:00:00.000Z' : '2026-12-26T03:00:00.000Z';
      const NativeDate = Date;
      class FixedDate extends NativeDate { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return new NativeDate(instant).getTime(); } }
      window.Date = FixedDate;
      document.documentElement.dataset.christmasTestPeriod = period;
    }, period);
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.waitForFunction(() => [...document.querySelectorAll('.christmas-backdrop img')].length === 2 && [...document.querySelectorAll('.christmas-backdrop img')].every(image => image.complete && image.naturalWidth > 0));
      const geometry = await page.evaluate(() => {
        const image = document.querySelector('.christmas-backdrop__image');
        const rect = image.getBoundingClientRect();
        const style = getComputedStyle(image);
        return { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, fit: style.objectFit, viewport: { width: innerWidth, height: innerHeight } };
      });
      assert.equal(geometry.rect.x, 0); assert.equal(geometry.rect.y, 0);
      assert.equal(geometry.rect.width, viewport.width); assert.equal(geometry.rect.height, viewport.height);
      if (viewport.height > viewport.width) assert.equal(geometry.fit, 'cover', viewport.name + ' cobre portrait');
      else assert.equal(geometry.fit, 'contain', viewport.name + ' preserva cartaz inteiro em landscape');
      await page.screenshot({ path: `artifacts/christmas-splash/${period}-${viewport.name}.png` });
    }
  }
  await page.evaluate(() => window.__splashRoot.unmount());
  console.log('christmas-splash-playwright: PASS — seis viewports em período ativo e inativo; imagem carregada, sem layout shift e contain em landscape.');
} finally { await browser.close(); await server.close(); }
