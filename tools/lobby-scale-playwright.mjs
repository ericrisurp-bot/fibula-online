import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { computeLobbyScale } from '../src/ui/lobbyScale.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const prCss = readFileSync(join(root, 'src/style.css'), 'utf8');
const mainCss = execFileSync('git', ['show', 'origin/main:src/style.css'], {
  cwd: root,
  encoding: 'utf8',
});
const tempDir = mkdtempSync(join(tmpdir(), 'fibula-lobby-main-'));
const mainCssPath = join(tempDir, 'main-style.css');
writeFileSync(mainCssPath, mainCss, 'utf8');
const mainCssFromTempFile = readFileSync(mainCssPath, 'utf8');
const stableVisualCss = '<style>*{animation:none!important;transition:none!important;caret-color:transparent!important}</style>';

const outputDir = join(root, 'artifacts/lobby-scale');
mkdirSync(outputDir, { recursive: true });

const baselineViewports = [
  { width: 412, height: 915, dpr: 2 },
  { width: 393, height: 852, dpr: 2 },
];
const scaledViewports = [
  { width: 540, height: 1200, dpr: 2, expectedScale: 1.31 },
  { width: 720, height: 1600, dpr: 1.5, expectedScale: 1.5 },
];

const htmlFor = (css, scaled, scale = 1) => '<!doctype html><html><head>'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"><style>'
  + css
  + '</style>' + stableVisualCss + '</head><body><main' class="lobby-screen" aria-label="Lobby de teste"'
  + (scaled ? ' data-lobby-scaled="true" style="--lobby-scale:' + scale + '"' : '')
  + '><button class="lobby-play-trigger" type="button">Jogar</button>'
  + '<button class="lobby-duo-invite" type="button" aria-label="Convidar amigo">+</button>'
  + '</main></body></html>';

const readLayout = async (page) => page.evaluate(() => {
  const screen = document.querySelector('.lobby-screen');
  const play = screen?.querySelector('.lobby-play-trigger');
  const invite = screen?.querySelector('.lobby-duo-invite');
  if (!(play instanceof HTMLElement) || !(invite instanceof HTMLElement)) {
    throw new Error('Botão Jogar ou convite Duo ausente.');
  }
  const playStyle = getComputedStyle(play);
  const inviteStyle = getComputedStyle(invite);
  const playRect = play.getBoundingClientRect();
  const inviteRect = invite.getBoundingClientRect();
  return {
    play: {
      width: playStyle.width,
      height: playStyle.height,
      ratio: playRect.width / window.innerWidth,
    },
    invite: {
      width: inviteStyle.width,
      height: inviteStyle.height,
      ratio: inviteRect.width / window.innerWidth,
    },
  };
});

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: baselineViewports[0],
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });

  const baselineRatios = {};
  for (const viewport of baselineViewports) {
    const mainPage = await context.newPage();
    const prPage = await context.newPage();
    await mainPage.setViewportSize({ width: viewport.width, height: viewport.height });
    await prPage.setViewportSize({ width: viewport.width, height: viewport.height });
    await mainPage.setContent(htmlFor(mainCssFromTempFile, false));
    await prPage.setContent(htmlFor(prCss, false));

    const mainLayout = await readLayout(mainPage);
    const prLayout = await readLayout(prPage);
    assert.deepEqual(
      prLayout,
      mainLayout,
      viewport.width + 'x' + viewport.height + ': dimensões computadas devem ser idênticas à main.',
    );

    const mainScreenshot = await mainPage.screenshot({
      path: join(outputDir, 'main-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    const prScreenshot = await prPage.screenshot({
      path: join(outputDir, 'pr-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    assert.deepEqual(
      prScreenshot,
      mainScreenshot,
      viewport.width + 'x' + viewport.height + ': screenshot do PR deve ser pixel a pixel idêntico à main.',
    );

    if (viewport.width === 412) {
      baselineRatios.play = mainLayout.play.ratio;
      baselineRatios.invite = mainLayout.invite.ratio;
    }
    await mainPage.close();
    await prPage.close();
  }

  const scaledMeasurements = [];
  for (const viewport of scaledViewports) {
    const scale = computeLobbyScale({
      cssW: viewport.width,
      cssH: viewport.height,
      dpr: viewport.dpr,
      pointerCoarse: true,
    });
    assert.equal(scale, viewport.expectedScale, viewport.width + 'x' + viewport.height + ': escala esperada.');

    const page = await context.newPage();
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.setContent(htmlFor(prCss, true, scale));
    const layout = await readLayout(page);

    for (const key of ['play', 'invite']) {
      const difference = Math.abs(layout[key].ratio / baselineRatios[key] - 1);
      assert.ok(
        difference <= 0.10,
        viewport.width + 'x' + viewport.height + ' ' + key
          + ': proporção diverge ' + (difference * 100).toFixed(2)
          + '% da referência 412x915 (limite ±10%).',
      );
    }

    scaledMeasurements.push({
      viewport: viewport.width + 'x' + viewport.height,
      scale,
      playWidthRatio: layout.play.ratio,
      inviteWidthRatio: layout.invite.ratio,
    });
    await page.screenshot({
      path: join(outputDir, 'scaled-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    await page.close();
  }

  console.log('lobby-scale-playwright: PASS — comparação real contra origin/main.');
  console.log(JSON.stringify({ baselineRatios, scaledMeasurements }, null, 2));
} finally {
  await contextCloseSafe(browser);
  rmSync(tempDir, { recursive: true, force: true });
}

async function contextCloseSafe(instance) {
  await instance.close();
}
