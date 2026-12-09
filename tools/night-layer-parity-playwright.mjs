import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { getNightLayerGeometry, getNightLayerTransforms } from '../src/ui/nightLayerStyles.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
import { readFileSync } from 'node:fs';
const appSource = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const componentSource = readFileSync(join(root, 'src/ui/NightLayer.tsx'), 'utf8');
const appCanvasIndex = appSource.indexOf('className="game-canvas"');
const appLayerIndex = appSource.indexOf('{!showStart && <NightLayer ref={nightLayerRef} />}');
const appHudIndex = appSource.indexOf('className="hud-top"');
assert.ok(appCanvasIndex >= 0 && appCanvasIndex < appLayerIndex && appLayerIndex < appHudIndex,
  'A camada CSS deve ficar depois do canvas e antes do HUD.');
assert.match(componentSource, /input\.darkness > 0\.01[\s\S]*?nextDisplay = visible \? 'block' : 'none'/,
  'A camada precisa usar display:none quando darkness <= 0.01.');
assert.match(componentSource, /fog\.style\.transform !== fogTransform[\s\S]*?vignette\.style\.opacity !== opacity/,
  'A atualização por quadro deve escrever transform e opacity diretamente nos elementos.');
assert.doesNotMatch(componentSource, /useState|setState/,
  'A atualização da camada não pode provocar renders React.');
const outputDir = join(root, 'artifacts/night-layer-parity');
mkdirSync(outputDir, { recursive: true });

const width = 412;
const height = 915;
const scale = 1;
const visibilityRange = 240;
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
  + '.night-layer__fog,.night-layer__vignette{position:absolute;left:50%;top:50%;border-radius:50%;pointer-events:none}'
  + '.hud-test{position:absolute;z-index:5;left:24px;top:24px;width:40px;height:24px;background:#ff00aa}'
  + '</style></head><body><main class="stage">';

const cssPageHtml = (item) => {
  const geometry = getNightLayerGeometry({
    width, height, scale, visibilityRange, nightOverlayStrength,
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
  + 'const canvas=document.getElementById("night-canvas");const ctx=canvas.getContext("2d");'
  + 'const x=' + item.playerScreenX + ',y=' + item.playerScreenY + ',darkness=' + item.darkness + ';'
  + 'const fogRadius=' + (visibilityRange * 1.5 * scale) + ';'
  + 'const fog=ctx.createRadialGradient(x,y,0,x,y,fogRadius);'
  + 'fog.addColorStop(0,"rgba(5,8,18,0.14)");fog.addColorStop(0.45,"rgba(5,8,18,0.32)");'
  + 'fog.addColorStop(0.78,"rgba(5,8,18,0.58)");fog.addColorStop(1,"rgba(5,8,18,' + Math.min(0.78, nightOverlayStrength) + ')");'
  + 'ctx.globalAlpha=darkness;ctx.fillStyle=fog;ctx.fillRect(0,0,412,915);'
  + 'const inner=Math.min(412,915)*0.08,outer=Math.hypot(412/2,915/2);'
  + 'const vignette=ctx.createRadialGradient(x,y,inner,x,y,outer);'
  + 'vignette.addColorStop(0,"rgba(3,5,13,0.02)");vignette.addColorStop(0.35,"rgba(3,5,13,0.05)");'
  + 'vignette.addColorStop(0.6,"rgba(3,5,13,0.18)");vignette.addColorStop(0.82,"rgba(3,5,13,0.38)");'
  + 'vignette.addColorStop(1,"rgba(3,5,13,0.55)");ctx.fillStyle=vignette;ctx.fillRect(0,0,412,915);'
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
  console.log('night-layer-parity-playwright: PASS — 412x915, centro/borda, darkness 1/0.5.');
  console.log(JSON.stringify(results, null, 2));
  await context.close();
} finally {
  await browser.close();
}
