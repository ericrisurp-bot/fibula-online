import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = join(root, 'artifacts/christmas-splash');
mkdirSync(output, { recursive: true });
const viewports = [
  { width: 412, height: 915 }, { width: 393, height: 852 }, { width: 720, height: 1600 },
  { width: 915, height: 412 }, { width: 1280, height: 720 }, { width: 1600, height: 720 },
];
const dates = [
  { id: 'during', iso: '2026-12-10T15:00:00.000Z', active: true },
  { id: 'before', iso: '2026-12-09T15:00:00.000Z', active: false },
];
const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'spa', logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Vite não iniciou.');
const browser = await chromium.launch({ headless: true });
try {
  for (const date of dates) for (const viewport of viewports) for (const screen of ['gate', 'sword']) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    await context.addInitScript(iso => {
      const NativeDate = Date;
      const fixed = new NativeDate(iso).valueOf();
      class FixedDate extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
      }
      Object.defineProperty(window, 'Date', { value: FixedDate });
    }, date.iso);
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:' + address.port + '/tools/fixtures/christmas-splash.html?screen=' + screen + '&active=' + date.active, { waitUntil: 'networkidle' });
    if (screen === 'sword' && date.active) {
      const push = page.getByRole('button', { name: 'Push para iniciar a abertura' });
      const pushPosition = await push.evaluate(el => {
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height };
      });
      assert.equal(await push.isVisible(), true, 'PUSH fica visível antes de iniciar');
      assert.ok(Math.abs(pushPosition.x - viewport.width / 2) <= 2, 'PUSH permanece centralizado horizontalmente');
      assert.ok(Math.abs(pushPosition.y - (viewport.height / 2 + 113)) <= 2, 'PUSH mantém a posição central inferior original');
      await push.click();
    }
    if (date.active) await page.waitForFunction(() => [...document.images].filter(i => i.src.includes('/icons/natal.jpg')).every(i => i.complete && i.naturalWidth === 1696));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (screen === 'sword' && date.active) {
      await page.waitForFunction(() => {
        const sword = document.querySelector('.arena-opening-sword-slash');
        const animation = sword?.getAnimations().find(item => item.animationName === 'arenaOpeningSwordSlash');
        return animation && Number(animation.currentTime) >= 1800;
      });
    }
    const state = await page.evaluate(() => {
      const backdrop = document.querySelector('.christmas-backdrop');
      const image = document.querySelector('.christmas-backdrop-image');
      const rect = element => { const r = element.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}; };
      return {
        backdrop: backdrop ? rect(backdrop) : null,
        image: image ? rect(image) : null,
        imageFit: image ? getComputedStyle(image).objectFit : null,
        imagePosition: image ? getComputedStyle(image).objectPosition : null,
        imageRatio: image ? rect(image).width / rect(image).height : null,
        preloaded: !!document.querySelector('link[rel="preload"][as="image"][href="/icons/natal.jpg"]'),
        imageReady: backdrop?.classList.contains('is-image-ready') ?? false,
        backdropColor: backdrop ? getComputedStyle(backdrop).backgroundColor : null,
        gateText: document.querySelector('.update-gate-checking-inner')?.textContent?.trim() ?? null,
        fadeAnimation: document.querySelector('.christmas-opening-fade') ? getComputedStyle(document.querySelector('.christmas-opening-fade')).animationName : null,
        fadeDuration: document.querySelector('.christmas-opening-fade') ? getComputedStyle(document.querySelector('.christmas-opening-fade')).animationDuration : null,
        fadeDelay: document.querySelector('.christmas-opening-fade') ? getComputedStyle(document.querySelector('.christmas-opening-fade')).animationDelay : null,
        overlay: document.querySelector('.sword-opening-christmas') ? rect(document.querySelector('.sword-opening-christmas')) : null,
        sword: document.querySelector('.arena-opening-sword-slash') ? rect(document.querySelector('.arena-opening-sword-slash')) : null,
      };
    });
    assert.equal(!!state.backdrop, date.active, date.id + ' ' + screen + ' backdrop condicional');
    if (date.active) {
      assert.deepEqual(state.backdrop, {x:0,y:0,width:viewport.width,height:viewport.height,right:viewport.width,bottom:viewport.height});
      assert.equal(state.preloaded, true, 'imagem possui preload prioritário');
      assert.equal(state.imageReady, true, 'imagem foi decodificada antes da captura');
      assert.equal(state.backdropColor, 'rgb(59, 59, 115)', 'fundo base fica #3b3b73 somente após a imagem pronta');
      assert.equal(state.gateText, screen === 'gate' ? 'Buscando atualização…' : null);
      if (screen === 'sword') {
        const overlayCenter = { x: state.overlay.x + state.overlay.width / 2, y: state.overlay.y + state.overlay.height / 2 };
        const swordCenter = { x: state.sword.x + state.sword.width / 2, y: state.sword.y + state.sword.height / 2 };
        assert.ok(Math.abs(swordCenter.x - overlayCenter.x) <= 80,
          'centro horizontal da espada fica a até 80 px do centro do overlay: ' + JSON.stringify({ swordCenter, overlayCenter }));
        assert.ok(Math.abs(swordCenter.y - overlayCenter.y) <= 40,
          'centro vertical da espada fica a até 40 px do centro do overlay: ' + JSON.stringify({ swordCenter, overlayCenter }));
        assert.equal(state.fadeDuration, '0.7s', 'fade dura 700 ms');
        assert.equal(state.fadeDelay, '2.3s', 'fade começa nos últimos 700 ms dos 3000 ms');
      }
      if (viewport.height > viewport.width) {
        assert.equal(state.imageFit, 'cover', 'portrait usa cover');
        assert.equal(state.imagePosition, '50% 35%', 'portrait mantém foco vertical em 35%');
        assert.ok(state.image.x <= 0.5 && state.image.y <= 0.5 && state.image.right >= viewport.width - 0.5 && state.image.bottom >= viewport.height - 0.5, 'portrait cobre viewport sem faixas');
      } else {
        assert.equal(state.imageFit, 'contain', 'landscape usa contain');
        assert.ok(Math.abs(state.imageRatio - (1696 / 2528)) < 0.01, 'landscape preserva proporção integral do cartaz');
        assert.ok(state.image.x >= -0.5 && state.image.y >= -0.5 && state.image.right <= viewport.width + 0.5 && state.image.bottom <= viewport.height + 0.5, 'landscape mantém cartaz inteiro dentro da viewport');
      }
    } else {
      assert.equal(state.backdrop, null, 'fora do evento não cria backdrop natalino');
      if (screen === 'gate') assert.equal(state.gateText, 'Verificando atualização…', 'texto original fora do evento');
      else assert.equal(await page.locator('button').count(), 1, 'PUSH original fora do evento');
      const currentDom = await page.locator('#root').innerHTML();
      const baselinePage = await context.newPage();
      await baselinePage.goto('http://127.0.0.1:' + address.port + '/tools/fixtures/christmas-splash.html?screen=' + screen + '&baseline=true', { waitUntil: 'networkidle' });
      const mainDom = await baselinePage.locator('#root').innerHTML();
      assert.equal(currentDom, mainDom, 'DOM fora do evento deve ser idêntico ao baseline da main (' + screen + ')');
      await baselinePage.close();
    }
    await page.screenshot({ path: join(output, date.id + '-' + screen + '-' + viewport.width + 'x' + viewport.height + '.png'), fullPage: true });
    await page.close();
    await context.close();
  }
  const reduced = await browser.newContext({ viewport: {width:412,height:915}, reducedMotion: 'reduce' });
  await reduced.addInitScript(() => {
    const NativeDate=Date; const fixed=new NativeDate('2026-12-10T15:00:00.000Z').valueOf();
    class FixedDate extends NativeDate { constructor(...args){super(...(args.length?args:[fixed]));} static now(){return fixed;} }
    Object.defineProperty(window,'Date',{value:FixedDate});
  });
  const page = await reduced.newPage();
  await page.goto('http://127.0.0.1:' + address.port + '/tools/fixtures/christmas-splash.html?screen=sword&active=true', {waitUntil:'networkidle'});
  await page.getByRole('button', {name:'Push para iniciar a abertura'}).click({ force: true });
  const animation = await page.locator('.christmas-opening-fade').evaluate(el => getComputedStyle(el).animationName);
  assert.equal(animation, 'christmas-opening-cut', 'reduced-motion troca o fade por corte seco no fim');
  const duration = await page.locator('.christmas-opening-fade').evaluate(el => getComputedStyle(el).animationDuration);
  assert.equal(duration, '0.001s', 'reduced-motion não anima o escurecimento');
  const delay = await page.locator('.christmas-opening-fade').evaluate(el => getComputedStyle(el).animationDelay);
  assert.equal(delay, '2.999s', 'reduced-motion faz o corte no fim dos 3000 ms');
  await reduced.close();
  console.log('christmas-splash-playwright: PASS — 24 combinações, 6 viewports, datas dentro/fora, enquadramento portrait/landscape e reduced-motion.');
} finally { await browser.close(); await server.close(); }
