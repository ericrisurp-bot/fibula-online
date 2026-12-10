import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const viewports = [
  { width: 412, height: 915, name: '412x915' }, { width: 393, height: 852, name: '393x852' },
  { width: 720, height: 1600, name: '720x1600' }, { width: 915, height: 412, name: '915x412' },
  { width: 1280, height: 720, name: '1280x720' }, { width: 1600, height: 720, name: '1600x720' },
];
const mocks = {
  name: 'christmas-splash-test-mocks', enforce: 'pre',
  resolveId(source, importer) {
    if (source === './AndroidRelease' && importer?.endsWith('/src/ui/UpdateGate.tsx')) return '\\0christmas-test-android-release';
    if (source === '@capacitor/app') return '\\0christmas-test-capacitor-app';
  },
  load(id) {
    if (id === '\\0christmas-test-android-release') return `export function useAndroidRelease(){return {isAndroid:true,forceCheck:()=>new Promise(()=>{}),currentVersionName:'1.0.0',currentVersionCode:1,downloadLatest:async()=>{},downloading:false,downloadProgress:0,pendingApkPath:null};}`;
    if (id === '\\0christmas-test-capacitor-app') return `export const App={getInfo:async()=>({build:'1',version:'1.0.0'})};`;
  },
};
const server = await createServer({ configFile: './vite.config.ts', plugins: [mocks], server: { host: '127.0.0.1', port: 0 }, appType: 'custom', logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/christmas-splash', { recursive: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/tools/fixtures/christmas-splash.html`);
  for (const period of ['inside', 'outside']) {
    await page.evaluate(async periodName => {
      const instant = periodName === 'inside' ? '2026-12-15T15:00:00.000Z' : '2026-12-26T03:00:00.000Z';
      const NativeDate = Date;
      class FixedDate extends NativeDate { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return new NativeDate(instant).getTime(); } }
      window.Date = FixedDate;
      const nativeSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = (callback, delay, ...args) => delay === 4000 ? 0 : nativeSetTimeout(callback, delay, ...args);
      const React = await import('/node_modules/.vite/deps/react.js');
      const ReactDOM = await import('/node_modules/.vite/deps/react-dom_client.js');
      const { default: ChristmasBackdrop } = await import('/src/ui/ChristmasBackdrop.tsx');
      const { default: UpdateGate } = await import('/src/ui/UpdateGate.tsx');
      const { default: SwordOpening } = await import('/src/ui/SwordOpening.tsx');
      document.body.innerHTML = '<div id="gate-capture"></div><div id="sword-capture"></div>';
      const gate = ReactDOM.createRoot(document.getElementById('gate-capture'));
      const sword = ReactDOM.createRoot(document.getElementById('sword-capture'));
      gate.render(React.createElement(UpdateGate, null, React.createElement('div', null, 'Jogo')));
      sword.render(React.createElement(SwordOpening, { mode: 'entry', duration: 3000, onComplete: () => { window.__openingCompleted = true; } }));
      window.__testRoots = { gate, sword };
      window.__period = periodName;
      window.__ChristmasBackdrop = ChristmasBackdrop;
    }, period);
    if (period === 'inside') {
      await page.waitForSelector('#gate-capture .update-gate-checking--christmas');
      await page.waitForSelector('#sword-capture .christmas-backdrop');
    } else {
      await page.waitForTimeout(50);
      assert.equal(await page.locator('#gate-capture .update-gate-checking').count(), 0, 'fora do evento mantém atraso original de 300 ms');
      await page.waitForSelector('#gate-capture .update-gate-checking');
      assert.equal(await page.locator('#gate-capture .update-gate-checking--christmas').count(), 0);
      assert.equal(await page.locator('#sword-capture .christmas-backdrop').count(), 0);
      const originalMarkup = await page.locator('#gate-capture .update-gate-checking').evaluate(element => element.innerHTML);
      assert.equal(originalMarkup, '<div class="update-gate-checking-inner"><span class="update-gate-spinner" aria-hidden="true"></span>Verificando atualização…</div>', 'DOM de checking fora do evento permanece idêntico à main');
    }
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.waitForFunction(() => [...document.querySelectorAll('.christmas-backdrop img')].every(image => image.complete && image.naturalWidth > 0));
      const state = await page.evaluate(() => {
        const gate = document.querySelector('#gate-capture');
        const sword = document.querySelector('#sword-capture');
        const image = document.querySelector('#gate-capture .christmas-backdrop__image') || document.querySelector('#sword-capture .christmas-backdrop__image');
        const rect = image?.getBoundingClientRect();
        return {
          gateBackdrop: !!gate?.querySelector('.christmas-backdrop'),
          gateText: gate?.textContent?.replace(/\\s+/g, ' ').trim(),
          swordBackdrop: !!sword?.querySelector('.christmas-backdrop'),
          image: image ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height, fit: getComputedStyle(image).objectFit, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight } : null,
        };
      });
      assert.equal(state.gateBackdrop, period === 'inside', 'UpdateGate preserva fundo original fora do evento');
      assert.equal(state.swordBackdrop, period === 'inside', 'SwordOpening preserva fundo original fora do evento');
      if (period === 'inside') {
        assert.ok(state.gateText?.includes('Buscando atualização…'));
        assert.ok(state.image, 'imagem natalina renderizada');
        assert.deepEqual([state.image.x, state.image.y, state.image.width, state.image.height], [0, 0, viewport.width, viewport.height]);
        if (viewport.height > viewport.width) assert.equal(state.image.fit, 'cover', viewport.name + ' cobre portrait');
        else {
          assert.equal(state.image.fit, 'contain', viewport.name + ' preserva cartaz inteiro em landscape');
          const scale = Math.min(viewport.width / state.image.naturalWidth, viewport.height / state.image.naturalHeight);
          assert.ok(state.image.naturalWidth * scale <= viewport.width + 0.5 && state.image.naturalHeight * scale <= viewport.height + 0.5, viewport.name + ' imagem inteira dentro da viewport');
        }
      }
      await page.screenshot({ path: `artifacts/christmas-splash/${period}-gate-${viewport.name}.png` });
      await page.locator('#gate-capture .update-gate-checking').evaluate(element => { element.style.display = 'none'; });
      await page.screenshot({ path: `artifacts/christmas-splash/${period}-sword-${viewport.name}.png` });
      await page.locator('#gate-capture .update-gate-checking').evaluate(element => { element.style.display = ''; });
    }
    if (period === 'inside') {
      await page.locator('#sword-capture button[aria-label="Push para iniciar a abertura"]').click();
      await page.waitForTimeout(2450);
      const fade = await page.locator('#sword-capture .christmas-opening-fade').evaluate(element => Number(getComputedStyle(element).opacity));
      assert.ok(fade > 0, 'fade preto começa nos últimos 700 ms');
      await page.waitForTimeout(650);
      assert.equal(await page.evaluate(() => window.__openingCompleted === true), true, 'onComplete ocorre ao fim dos 3000 ms');
    }
    await page.evaluate(() => { window.__testRoots?.gate.unmount(); window.__testRoots?.sword.unmount(); });
  }
  const reduced = await browser.newPage({ reducedMotion: 'reduce' });
  await reduced.goto(`http://127.0.0.1:${address.port}/tools/fixtures/christmas-splash.html`);
  await reduced.evaluate(async () => {
    const instant = '2026-12-15T15:00:00.000Z'; const NativeDate = Date;
    class FixedDate extends NativeDate { constructor(...args) { super(...(args.length ? args : [instant])); } }
    window.Date = FixedDate;
    const React = await import('/node_modules/.vite/deps/react.js'); const ReactDOM = await import('/node_modules/.vite/deps/react-dom_client.js');
    const { default: SwordOpening } = await import('/src/ui/SwordOpening.tsx');
    document.body.innerHTML = '<div id="reduced"></div>';
    ReactDOM.createRoot(document.getElementById('reduced')).render(React.createElement(SwordOpening, { mode: 'entry', onComplete: () => {}, duration: 3000 }));
  });
  await reduced.locator('#reduced button').click();
  await reduced.waitForTimeout(2450);
  assert.equal(await reduced.locator('.christmas-opening-fade').evaluate(element => Number(getComputedStyle(element).opacity)), 0, 'reduced-motion não anima o escurecimento');
  await reduced.close();
  console.log('christmas-splash-playwright: PASS — UpdateGate e SwordOpening reais em seis viewports, dentro/fora do evento, landscape contain e reduced-motion.');
} finally { await browser.close(); await server.close(); }
