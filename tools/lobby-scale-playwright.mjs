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
// O checkout do Actions pode ser raso e não trazer a ref remota origin/main.
execFileSync('git', ['fetch', '--no-tags', 'origin', 'main'], { cwd: root, stdio: 'ignore' });
const mainCss = execFileSync('git', ['show', 'FETCH_HEAD:src/style.css'], {
  cwd: root,
  encoding: 'utf8',
});
const tempDir = mkdtempSync(join(tmpdir(), 'fibula-lobby-main-'));
const mainCssPath = join(tempDir, 'main-style.css');
writeFileSync(mainCssPath, mainCss, 'utf8');
const mainCssFromTempFile = readFileSync(mainCssPath, 'utf8');

const outputDir = join(root, 'artifacts/lobby-scale');
mkdirSync(outputDir, { recursive: true });

const baselineViewports = [
  { width: 412, height: 915 },
  { width: 393, height: 852 },
];
const scaledViewports = [
  { width: 540, height: 1200, expectedScale: 1.31 },
  { width: 720, height: 1600, expectedScale: 1.5 },
];

const htmlFor = (css, scaled = false, scale = 1) => '<!doctype html><html><head>'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"><style>'
  + css
  + '</style></head><body><main class="lobby-screen" aria-label="Lobby de teste"'
  + (scaled ? ' data-lobby-scaled="true" style="--lobby-scale:' + scale + '"' : '')
  + '><button class="lobby-play-trigger" type="button">Jogar</button>'
  + '<button class="lobby-duo-invite" type="button" aria-label="Convidar amigo">+</button>'
  + '</main></body></html>';

const disableMotion = async (page) => {
  // O seletor * não alcança ::before/::after; o brilho do botão Jogar anima em ::before.
  await page.addStyleTag({
    content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}',
  });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

const MAX_SCREENSHOT_DIFFERENCE_PERCENT = 0.01;

// A comparação usa pixels RGBA decodificados, não apenas as dimensões do PNG.
// O limite de 0,01% é um teto conservador para variação mínima de rasterização;
// dois renders independentes da main são medidos no mesmo job e devem respeitá-lo.
const compareScreenshotPixels = async (page, first, second) => page.evaluate(async ({ firstPng, secondPng }) => {
  const decode = async (base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    return image;
  };
  const [firstImage, secondImage] = await Promise.all([
    decode(firstPng),
    decode(secondPng),
  ]);
  if (firstImage.width !== secondImage.width || firstImage.height !== secondImage.height) {
    return {
      width: firstImage.width,
      height: firstImage.height,
      comparedWidth: secondImage.width,
      comparedHeight: secondImage.height,
      differentPixels: firstImage.width * firstImage.height,
      totalPixels: firstImage.width * firstImage.height,
      differencePercent: 100,
      region: null,
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = firstImage.width;
  canvas.height = firstImage.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Não foi possível criar o contexto para comparar pixels.');
  const readPixels = (image) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const firstPixels = readPixels(firstImage);
  const secondPixels = readPixels(secondImage);
  let differentPixels = 0;
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = -1;
  let maxY = -1;
  for (let offset = 0; offset < firstPixels.length; offset += 4) {
    if (firstPixels[offset] === secondPixels[offset]
      && firstPixels[offset + 1] === secondPixels[offset + 1]
      && firstPixels[offset + 2] === secondPixels[offset + 2]
      && firstPixels[offset + 3] === secondPixels[offset + 3]) continue;
    differentPixels += 1;
    const pixel = offset / 4;
    const x = pixel % canvas.width;
    const y = Math.floor(pixel / canvas.width);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const totalPixels = canvas.width * canvas.height;
  return {
    width: canvas.width,
    height: canvas.height,
    differentPixels,
    totalPixels,
    differencePercent: differentPixels / totalPixels * 100,
    region: differentPixels ? { left: minX, top: minY, right: maxX, bottom: maxY } : null,
  };
}, {
  firstPng: first.toString('base64'),
  secondPng: second.toString('base64'),
});

const readLayout = async (page) => page.evaluate(() => {
  const screen = document.querySelector('.lobby-screen');
  const play = screen?.querySelector('.lobby-play-trigger');
  const invite = screen?.querySelector('.lobby-duo-invite');
  if (!(play instanceof HTMLElement) || !(invite instanceof HTMLElement)) {
    throw new Error('Botão Jogar ou convite Duo ausente.');
  }
  const playRect = play.getBoundingClientRect();
  const inviteRect = invite.getBoundingClientRect();
  return {
    environment: {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      pointerCoarse: matchMedia('(pointer: coarse)').matches,
      hoverNone: matchMedia('(hover: none)').matches,
      maxTouchPoints: navigator.maxTouchPoints,
    },
    play: {
      width: playRect.width,
      height: playRect.height,
      ratio: playRect.width / window.innerWidth,
    },
    invite: {
      width: inviteRect.width,
      height: inviteRect.height,
      ratio: inviteRect.width / window.innerWidth,
    },
  };
});

const browser = await chromium.launch({ headless: true });
try {
  // Perfil de celular real: emulação mobile, touch, DPR 2 e viewport CSS.
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });

  const baselineRatios = {};
  const baselineMeasurements = [];
  for (const viewport of baselineViewports) {
    const mainPage = await context.newPage();
    const mainRepeatPage = await context.newPage();
    const prPage = await context.newPage();
    await mainPage.setViewportSize({ width: viewport.width, height: viewport.height });
    await mainRepeatPage.setViewportSize({ width: viewport.width, height: viewport.height });
    await prPage.setViewportSize({ width: viewport.width, height: viewport.height });
    await mainPage.setContent(htmlFor(mainCssFromTempFile));
    await mainRepeatPage.setContent(htmlFor(mainCssFromTempFile));
    await prPage.setContent(htmlFor(prCss));
    await disableMotion(mainPage);
    await disableMotion(mainRepeatPage);
    await disableMotion(prPage);

    const mainLayout = await readLayout(mainPage);
    const prLayout = await readLayout(prPage);
    assert.deepEqual(
      prLayout.play,
      mainLayout.play,
      viewport.width + 'x' + viewport.height + ': dimensões reais do Jogar devem ser idênticas à main.',
    );
    assert.deepEqual(
      prLayout.invite,
      mainLayout.invite,
      viewport.width + 'x' + viewport.height + ': dimensões reais do convite Duo devem ser idênticas à main.',
    );

    const mainScreenshot = await mainPage.screenshot({
      path: join(outputDir, 'main-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    const mainRepeatScreenshot = await mainRepeatPage.screenshot({
      path: join(outputDir, 'main-repeat-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    const prScreenshot = await prPage.screenshot({
      path: join(outputDir, 'pr-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });

    const mainRenderNoise = await compareScreenshotPixels(mainPage, mainScreenshot, mainRepeatScreenshot);
    assert.ok(
      mainRenderNoise.differencePercent <= MAX_SCREENSHOT_DIFFERENCE_PERCENT,
      viewport.width + 'x' + viewport.height + ': dois renders da main excederam o teto de '
        + MAX_SCREENSHOT_DIFFERENCE_PERCENT + '%: ' + JSON.stringify(mainRenderNoise),
    );
    const mainVsPr = await compareScreenshotPixels(mainPage, mainScreenshot, prScreenshot);
    assert.ok(
      mainVsPr.differencePercent <= MAX_SCREENSHOT_DIFFERENCE_PERCENT,
      viewport.width + 'x' + viewport.height + ': lobby do PR diverge da main em '
        + mainVsPr.differentPixels + '/' + mainVsPr.totalPixels + ' pixels ('
        + mainVsPr.differencePercent.toFixed(5) + '%), região '
        + JSON.stringify(mainVsPr.region) + '.',
    );
    console.log(JSON.stringify({
      screenshotComparison: viewport.width + 'x' + viewport.height,
      mainVsMain: mainRenderNoise,
      mainVsPr,
      maximumDifferencePercent: MAX_SCREENSHOT_DIFFERENCE_PERCENT,
    }));

    if (viewport.width === 412) {
      baselineRatios.play = mainLayout.play.ratio;
      baselineRatios.invite = mainLayout.invite.ratio;
    }
    baselineMeasurements.push({
      viewport: viewport.width + 'x' + viewport.height,
      environment: mainLayout.environment,
      play: { width: mainLayout.play.width, height: mainLayout.play.height, ratio: mainLayout.play.ratio },
      invite: { width: mainLayout.invite.width, height: mainLayout.invite.height, ratio: mainLayout.invite.ratio },
    });
    await mainPage.close();
    await mainRepeatPage.close();
    await prPage.close();
  }

  const scaledMeasurements = [];
  for (const viewport of scaledViewports) {
    const scale = computeLobbyScale({
      cssW: viewport.width,
      cssH: viewport.height,
      dpr: 2,
      pointerCoarse: true,
    });
    assert.equal(scale, viewport.expectedScale, viewport.width + 'x' + viewport.height + ': escala esperada.');

    const page = await context.newPage();
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.setContent(htmlFor(prCss, true, scale));
    await disableMotion(page);
    const layout = await readLayout(page);

    assert.equal(layout.environment.devicePixelRatio, 2, 'DPR emulado deve ser 2.');
    assert.equal(layout.environment.pointerCoarse, true, 'O teste deve usar pointer: coarse.');
    assert.equal(layout.environment.hoverNone, true, 'O teste deve usar hover: none.');
    assert.equal(layout.environment.maxTouchPoints > 0, true, 'O teste deve expor touch.');

    for (const key of ['play', 'invite']) {
      const difference = Math.abs(layout[key].ratio / baselineRatios[key] - 1);
      assert.ok(
        difference <= 0.10,
        viewport.width + 'x' + viewport.height + ' ' + key
          + ': proporção medida diverge ' + (difference * 100).toFixed(2)
          + '% da referência 412x915 (limite ±10%).',
      );
    }

    scaledMeasurements.push({
      viewport: viewport.width + 'x' + viewport.height,
      scale,
      environment: layout.environment,
      play: {
        measuredWidthPx: layout.play.width,
        measuredHeightPx: layout.play.height,
        widthRatio: layout.play.ratio,
        differenceFrom412: (layout.play.ratio / baselineRatios.play - 1) * 100,
      },
      invite: {
        measuredWidthPx: layout.invite.width,
        measuredHeightPx: layout.invite.height,
        widthRatio: layout.invite.ratio,
        differenceFrom412: (layout.invite.ratio / baselineRatios.invite - 1) * 100,
      },
    });
    await page.screenshot({
      path: join(outputDir, 'scaled-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
    await page.close();
  }

  console.log('lobby-scale-playwright: PASS — comparação real contra origin/main.');
  console.log(JSON.stringify({ baselineMeasurements, scaledMeasurements }, null, 2));
  await context.close();
} finally {
  await browser.close();
  rmSync(tempDir, { recursive: true, force: true });
}
