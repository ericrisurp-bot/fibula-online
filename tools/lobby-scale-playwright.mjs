import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { computeLobbyScale } from '../src/ui/lobbyScale.ts';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const outputDir = new URL('../artifacts/lobby-scale/', import.meta.url);
mkdirSync(outputDir, { recursive: true });

const viewports = [
  { width: 412, height: 915, dpr: 2 },
  { width: 540, height: 1200, dpr: 2 },
  { width: 720, height: 1600, dpr: 1.5 },
];

const browser = await chromium.launch({ headless: true });
const measurements = [];
try {
  const context = await browser.newContext({
    viewport: viewports[0],
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'
    + css
    + '</style></head><body><main class="lobby-screen" aria-label="Lobby de teste">'
    + '<button class="lobby-play-trigger" type="button">Jogar</button>'
    + '<button class="lobby-duo-invite" type="button" aria-label="Convidar amigo">+</button>'
    + '</main></body></html>';
  await page.setContent(html);

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const scale = computeLobbyScale({
      cssW: viewport.width,
      cssH: viewport.height,
      dpr: viewport.dpr,
      pointerCoarse: true,
    });
    const compensation = scale > 1 ? Math.min(viewport.width, viewport.height) / 412 / scale : 1;

    await page.locator('.lobby-screen').evaluate((element) => {
      element.style.setProperty('--lobby-scale', '1');
      element.style.setProperty('--lobby-size-compensation', '1');
    });
    const beforeScreenshot = await page.screenshot({
      path: outputDir.pathname + 'before-' + viewport.width + 'x' + viewport.height + '.png',
      fullPage: true,
    });

    await page.locator('.lobby-screen').evaluate((element, values) => {
      element.style.setProperty('--lobby-scale', String(values.scale));
      element.style.setProperty('--lobby-size-compensation', String(values.compensation));
    }, { scale, compensation });
    await page.waitForTimeout(50);

    const result = await page.evaluate(() => {
      const screen = document.querySelector('.lobby-screen');
      const play = screen?.querySelector('.lobby-play-trigger');
      const invite = screen?.querySelector('.lobby-duo-invite');
      if (!(play instanceof HTMLElement) || !(invite instanceof HTMLElement)) {
        throw new Error('Botão Play ou convite Duo ausente.');
      }
      return {
        play: play.getBoundingClientRect().width / window.innerWidth,
        invite: invite.getBoundingClientRect().width / window.innerWidth,
      };
    });
    measurements.push({
      viewport: viewport.width + 'x' + viewport.height,
      scale,
      play: result.play,
      invite: result.invite,
    });
    const afterScreenshot = await page.screenshot({
      path: outputDir.pathname + 'after-' + viewport.width + 'x' + viewport.height + '.png',
      fullPage: true,
    });
    if (viewport.width === 412) {
      assert.deepEqual(afterScreenshot, beforeScreenshot, '412x915 deve permanecer pixel a pixel idêntico.');
    }
  }

  for (const key of ['play', 'invite']) {
    const ratios = measurements.map((item) => item[key]);
    const min = Math.min(...ratios);
    const max = Math.max(...ratios);
    assert.ok(
      (max - min) / ratios[0] <= 0.10,
      key + ': proporções divergem mais de ±10%: ' + ratios.map((value) => value.toFixed(4)).join(', '),
    );
  }

  console.log('lobby-scale-playwright: PASS');
  console.log(JSON.stringify(measurements, null, 2));
} finally {
  await browser.close();
}
