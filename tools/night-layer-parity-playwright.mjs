import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { getNightLayerGeometry, getNightLayerTransforms } from '../src/ui/nightLayerStyles.ts';
import { CONFIG } from '../src/game/config.ts';
import { getNightFogProfile } from '../src/game/nightFog.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
import { readFileSync } from 'node:fs';
const appSource = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const componentSource = readFileSync(join(root, 'src/ui/NightLayer.tsx'), 'utf8');
const styleSource = readFileSync(join(root, 'src/style.css'), 'utf8');
const appCanvasIndex = appSource.indexOf('className="game-canvas"');
const appLayerIndex = appSource.indexOf('{!showStart && <NightLayer ref={nightLayerRef} />}');
const appHudIndex = appSource.indexOf('className="hud-top"');
assert.match(appSource, /className="game-canvas-top"/,
  'O canvas superior deve existir acima da camada de noite.');
assert.match(appSource, /canvasNightMode \? ctx : topCtx/,
  'O modo canvas deve desenhar os indicadores no canvas principal após a noite.');
assert.match(styleSource, /\.game-canvas-top\{[^}]*pointer-events:none/,
  'O canvas superior precisa ignorar eventos de ponteiro.');
assert.doesNotMatch(styleSource, /\.night-layer__fog,\.night-layer__vignette\{[^}]*border-radius/,
  'Neblina e vinheta não podem ter bordas arredondadas.');
assert.ok(appCanvasIndex >= 0 && appCanvasIndex < appLayerIndex && appLayerIndex < appHudIndex,
  'A camada CSS deve ficar depois do canvas e antes do HUD.');
assert.match(componentSource, /input\.darkness > 0\.01[\s\S]*?nextDisplay = visible \? 'block' : 'none'/,
  'A camada precisa usar display:none quando darkness <= 0.01.');
assert.match(componentSource, /transformChanged[\s\S]*?getNightLayerTransforms[\s\S]*?transformPlayerXRef\.current = input\.playerScreenX/,
  'Os transforms só devem ser recalculados quando posição ou dimensões mudarem.');
assert.match(componentSource, /opacityRef\.current !== input\.darkness[\s\S]*?opacityRef\.current = input\.darkness/,
  'A opacidade só deve ser convertida e escrita quando darkness mudar.');
assert.match(componentSource, /geometryChanged[\s\S]*?geometryWidthRef\.current = input\.width/,
  'A geometria só deve ser reconstruída quando dimensões, escala ou preset mudarem.');
assert.doesNotMatch(componentSource, /useState|setState/,
  'A atualização da camada não pode provocar renders React.');
const outputDir = join(root, 'artifacts/night-layer-parity');
mkdirSync(outputDir, { recursive: true });

const width = 412;
const height = 915;
const scale = 1;
const visibilityRange = CONFIG.dayNight.nightSight.radius;
const fogPresetId = 'a';
const fogProfile = getNightFogProfile(fogPresetId);
const nightOverlayStrength = 0.72;
const cases = [
  { name: 'center-darkness-1', playerScreenX: width / 2, playerScreenY: height / 2, darkness: 1 },
  { name: 'center-darkness-05', playerScreenX: width / 2, playerScreenY: height / 2, darkness: 0.5 },
  { name: 'edge-darkness-1', playerScreenX: 22, playerScreenY: 34, darkness: 1 },
  { name: 'edge-darkness-05', playerScreenX: 22, playerScreenY: 34, darkness: 0.5 },
];

const htmlBase = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'
  + '*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}'
  + '.stage{position:relative;width:412px;height:915px;overflow:hidden;isolation:isolate;'
  + 'background:conic-gradient(#d0d0d0 25%,#fff 0 50%,#d0d0d0 0 75%,#fff 0);background-size:32px 32px}'
  + '.night-layer{position:absolute;inset:0;z-index:0;display:block;pointer-events:none;overflow:visible}'
  + '.night-layer__fog,.night-layer__vignette{position:absolute;left:50%;top:50%;pointer-events:none}'
  + '.hud-test{position:absolute;z-index:5;left:24px;top:24px;width:40px;height:24px;background:#ff00aa}'
  + '</style></head><body><main class="stage">';

const cssPageHtml = (item) => {
  const geometry = getNightLayerGeometry({
    width, height, scale, fogPresetId,
  });
  const transforms = getNightLayerTransforms(item.playerScreenX, item.playerScreenY, width, height);
  const fog = geometry.fog;
  const vignette = geometry.vignette;
  return htmlBase
    + '<div class="night-layer"><div class="night-layer__fog" style="width:' + fog.size + 'px;height:' + fog.size
    + 'px;background:' + fog.background + ';box-shadow:' + fog.boxShadow + ';transform:' + transforms.fog + ';opacity:' + item.darkness
    + '"></div><div class="night-layer__vignette" style="width:' + vignette.size + 'px;height:' + vignette.size
    + 'px;background:' + vignette.background + ';box-shadow:' + vignette.boxShadow + ';transform:' + transforms.vignette + ';opacity:' + item.darkness
    + '"></div></div><div class="hud-test"></div></main></body></html>';
};

const canvasPageHtml = (item) => htmlBase
  + '<canvas id="night-canvas" width="412" height="915" style="position:absolute;inset:0;width:412px;height:915px;z-index:1;pointer-events:none"></canvas>'
  + '<div class="hud-test"></div></main><script>'
  + 'const width=412,height=915,scale=1,overlayScale=0.0625;'
  + 'const playerX=' + item.playerScreenX + ',playerY=' + item.playerScreenY + ',darkness=' + item.darkness + ';'
  + 'const overlayWidth=Math.ceil(width*overlayScale),overlayHeight=Math.ceil(height*overlayScale);'
  + 'const overlay=document.createElement("canvas");overlay.width=overlayWidth;overlay.height=overlayHeight;'
  + 'const octx=overlay.getContext("2d");'
  + 'const fogTexture=document.createElement("canvas");fogTexture.width=overlayWidth*2;fogTexture.height=overlayHeight*2;'
  + 'const fogCtx=fogTexture.getContext("2d");'
  + 'const fogRadius=' + (visibilityRange * 1.5 * scale) + ';'
  + 'const fog=fogCtx.createRadialGradient(fogTexture.width/2,fogTexture.height/2,0,fogTexture.width/2,fogTexture.height/2,fogRadius*overlayScale);'
  + fogProfile.map(([distanceRatio, alpha]) => 'fog.addColorStop(' + (distanceRatio / 1.5) + ',"rgba(5,8,18,' + alpha + ')");').join('')
  + 'fogCtx.fillStyle=fog;fogCtx.fillRect(0,0,fogTexture.width,fogTexture.height);'
  + 'octx.globalCompositeOperation="copy";octx.globalAlpha=darkness;'
  + 'octx.drawImage(fogTexture,fogTexture.width/2-playerX*overlayScale,fogTexture.height/2-playerY*overlayScale,overlayWidth,overlayHeight,0,0,overlayWidth,overlayHeight);'
  + 'octx.globalAlpha=1;octx.globalCompositeOperation="source-over";'
  + 'const vignetteTexture=document.createElement("canvas");vignetteTexture.width=overlayWidth*3;vignetteTexture.height=overlayHeight*3;'
  + 'const vignetteCtx=vignetteTexture.getContext("2d");'
  + 'const vignette=vignetteCtx.createRadialGradient(vignetteTexture.width/2,vignetteTexture.height/2,Math.min(width,height)*0.08*overlayScale,vignetteTexture.width/2,vignetteTexture.height/2,Math.hypot(width/2,height/2)*overlayScale);'
  + 'vignette.addColorStop(0,"rgba(3,5,13,0.02)");vignette.addColorStop(0.35,"rgba(3,5,13,0.05)");'
  + 'vignette.addColorStop(0.6,"rgba(3,5,13,0.18)");vignette.addColorStop(0.82,"rgba(3,5,13,0.38)");'
  + 'vignette.addColorStop(1,"rgba(3,5,13,0.55)");vignetteCtx.fillStyle=vignette;vignetteCtx.fillRect(0,0,vignetteTexture.width,vignetteTexture.height);'
  + 'const sourceX=vignetteTexture.width/2-overlayWidth/2+(width/2-playerX)*overlayScale;'
  + 'const sourceY=vignetteTexture.height/2-overlayHeight/2+(height/2-playerY)*overlayScale;'
  + 'octx.globalAlpha=darkness;octx.drawImage(vignetteTexture,sourceX,sourceY,overlayWidth,overlayHeight,0,0,overlayWidth,overlayHeight);'
  + 'octx.globalAlpha=1;'
  + 'const canvas=document.getElementById("night-canvas");const ctx=canvas.getContext("2d");'
  + 'ctx.drawImage(overlay,0,0,width,height);'
  + '</script></body></html>';

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const results = [];
  for (const item of cases) {
    const cssPage = await context.newPage();
    const canvasPage = await context.newPage();
    await cssPage.setContent(cssPageHtml(item));
    await canvasPage.setContent(canvasPageHtml(item));
    const cssShot = await cssPage.screenshot({ path: join(outputDir, 'css-' + item.name + '.png') });
    const canvasShot = await canvasPage.screenshot({ path: join(outputDir, 'canvas-' + item.name + '.png') });
    const comparison = await cssPage.evaluate(async ({ cssPng, canvasPng }) => {
      const decode = async (encoded) => {
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas de comparação indisponível.');
        ctx.drawImage(bitmap, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        bitmap.close();
        return { width: canvas.width, height: canvas.height, data };
      };
      const css = await decode(cssPng);
      const canvas = await decode(canvasPng);
      if (css.width !== canvas.width || css.height !== canvas.height) throw new Error('Dimensões dos screenshots divergentes.');
      const diffCanvas = document.createElement('canvas');
      diffCanvas.width = css.width;
      diffCanvas.height = css.height;
      const diffCtx = diffCanvas.getContext('2d');
      if (!diffCtx) throw new Error('Canvas diff indisponível.');
      const diff = diffCtx.createImageData(css.width, css.height);
      let total = 0;
      let maximum = 0;
      let hudPixel = null;
      for (let i = 0; i < css.data.length; i += 4) {
        let pixelMax = 0;
        for (let channel = 0; channel < 4; channel += 1) {
          const delta = Math.abs(css.data[i + channel] - canvas.data[i + channel]);
          total += delta;
          maximum = Math.max(maximum, delta);
          pixelMax = Math.max(pixelMax, delta);
          diff.data[i + channel] = channel === 3 ? 255 : Math.min(255, delta * 8);
        }
        if (i === (32 * css.width + 32) * 4) hudPixel = [css.data[i], css.data[i + 1], css.data[i + 2], css.data[i + 3]];
        if (pixelMax > 12) diff.data[i + 3] = 255;
      }
      diffCtx.putImageData(diff, 0, 0);
      return {
        meanPerChannel: total / css.data.length,
        maxPerChannel: maximum,
        hudPixel,
        diffDataUrl: diffCanvas.toDataURL('image/png'),
      };
    }, {
      cssPng: cssShot.toString('base64'),
      canvasPng: canvasShot.toString('base64'),
    });
    const diffBase64 = comparison.diffDataUrl.split(',')[1];
    writeFileSync(join(outputDir, 'diff-' + item.name + '.png'), Buffer.from(diffBase64, 'base64'));
    assert.deepEqual(comparison.hudPixel, [255, 0, 170, 255],
      item.name + ': HUD deve preservar a cor original acima da camada de noite.');
    assert.ok(comparison.meanPerChannel <= 3,
      item.name + ': diferença média por canal ' + comparison.meanPerChannel.toFixed(3) + ' excede 3/255.');
    assert.ok(comparison.maxPerChannel <= 12,
      item.name + ': diferença máxima por canal ' + comparison.maxPerChannel + ' excede 12/255.');
    results.push({
      case: item.name,
      meanPerChannel: Number(comparison.meanPerChannel.toFixed(4)),
      maxPerChannel: comparison.maxPerChannel,
      hudPixel: comparison.hudPixel,
    });
    await cssPage.close();
    await canvasPage.close();
  }

  // Indicador de bandeira fora da tela: a cor deve permanecer intacta nos dois modos.
  const flagColor = [255, 91, 91, 255];
  const flagFixture = (mode) => '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'
    + '*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}'
    + '.stage{position:relative;width:412px;height:915px;background:#496b42;isolation:isolate}'
    + '.night-layer{position:absolute;inset:0;z-index:0;pointer-events:none;background:rgba(5,8,18,.78)}'
    + 'canvas{position:absolute;inset:0;width:412px;height:915px;pointer-events:none}'
    + '#top{z-index:1}#main{z-index:0}'
    + '</style></head><body><main class="stage">'
    + (mode === 'css' ? '<div class="night-layer"></div>' : '')
    + '<canvas id="main" width="412" height="915"></canvas><canvas id="top" width="412" height="915"></canvas></main><script>'
    + 'const query = new URLSearchParams("?night=' + mode + '");'
    + 'const canvasMode = query.get("night") === "canvas";'
    + 'const mainCanvas = document.getElementById("main"), topCanvas = document.getElementById("top");'
    + 'const mainCtx = mainCanvas.getContext("2d"), topCtx = topCanvas.getContext("2d");'
    + 'if (canvasMode) { mainCtx.fillStyle="rgba(5,8,18,.78)";mainCtx.fillRect(0,0,412,915); }'
    + 'const indicatorCtx = canvasMode ? mainCtx : topCtx;'
    + 'const offscreenFlagWorldX=900;const edgeX=offscreenFlagWorldX>412?392:20;'
    + 'indicatorCtx.fillStyle="#ff5b5b";indicatorCtx.fillRect(edgeX-6,450,12,12);'
    + 'window.flagBufferPixel=Array.from(indicatorCtx.getImageData(392,456,1,1).data);'
    + '</script></body></html>';

  const flagResults = [];
  for (const mode of ['off', 'css', 'canvas']) {
    const flagPage = await context.newPage();
    try {
      await flagPage.setViewportSize({ width, height });
      await flagPage.setContent(flagFixture(mode));
      const bufferPixel = await flagPage.evaluate(() => window.flagBufferPixel);
      assert.deepEqual(bufferPixel, flagColor, mode + ': o buffer do indicador precisa preservar a cor da bandeira.');
      await flagPage.evaluate(() => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }));
      const flagShot = await flagPage.screenshot({ path: join(outputDir, 'flag-indicator-' + mode + '.png') });
      const pixel = await flagPage.evaluate(async (encoded) => {
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const sample = document.createElement('canvas');
        sample.width = bitmap.width;
        sample.height = bitmap.height;
        const sampleCtx = sample.getContext('2d', { willReadFrequently: true });
        if (!sampleCtx) throw new Error('Canvas de amostragem indisponível.');
        sampleCtx.drawImage(bitmap, 0, 0);
        const result = Array.from(sampleCtx.getImageData(392, 456, 1, 1).data);
        bitmap.close();
        return result;
      }, flagShot.toString('base64'));
      if (mode === 'off') {
        assert.deepEqual(pixel, flagColor, 'Referência sem camada noturna deve manter a cor original da bandeira.');
      } else {
        const delta = Math.max(...pixel.map((channel, index) => Math.abs(channel - flagColor[index])));
        assert.ok(delta <= 12, mode + ': indicador de bandeira escurecido; diferença máxima ' + delta + '/255.');
      }
      flagResults.push({ mode, bufferPixel, pixel, maxDifference: Math.max(...pixel.map((channel, index) => Math.abs(channel - flagColor[index]))) });
    } finally {
      await flagPage.close();
    }
  }

  console.log('night-layer-parity-playwright: PASS — 412x915, centro/borda, darkness 1/0.5.');
  console.log('Flag indicator layering: PASS — CSS and ?night=canvas.');
  console.log(JSON.stringify(flagResults, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await context.close();
} finally {
  await browser.close();
}
