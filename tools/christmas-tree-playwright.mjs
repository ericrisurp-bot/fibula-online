import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const baselineEnvironment = execFileSync('git', ['show', 'origin/main:src/game/environment.ts'], { encoding: 'utf8' });
const baselinePath = new URL('../src/game/environment.main-parity.ts', import.meta.url);
await writeFile(baselinePath, baselineEnvironment, 'utf8');

const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'spa' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/christmas-tree', { recursive: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/`);
  await page.evaluate(async () => {
    const [{ drawChristmasTree }, { drawTree }] = await Promise.all([
      import('/src/game/christmasTreeCanvas.ts'),
      import('/src/game/environment.ts'),
    ]);
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#1b3028;display:grid;place-items:center;overflow:hidden;';
    const canvas = document.createElement('canvas');
    canvas.id = 'christmas-tree-capture';
    canvas.style.cssText = 'width:100vw;height:100vh;display:block;';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1b3028';
      ctx.fillRect(0, 0, innerWidth, innerHeight);
      const scale = Math.min(innerWidth / 480, innerHeight / 400, 1.6);
      ctx.save();
      ctx.translate(innerWidth / 2, innerHeight / 2 + 145 * scale);
      ctx.scale(scale, scale);
      drawTree(ctx, -115, -97.5, 'large');
      drawChristmasTree(ctx, 115, -112, 4.25, 0);
      ctx.restore();
    };
    window.addEventListener('resize', resize);
    resize();
  });
  const parity = await page.evaluate(async () => {
    const [{ drawTree: drawCurrent }, { drawTree: drawMain }] = await Promise.all([
      import('/src/game/environment.ts'),
      import('/src/game/environment.main-parity.ts'),
    ]);
    for (const size of ['small', 'medium', 'large']) {
      const currentCanvas = document.createElement('canvas');
      const mainCanvas = document.createElement('canvas');
      currentCanvas.width = mainCanvas.width = 512;
      currentCanvas.height = mainCanvas.height = 512;
      const current = currentCanvas.getContext('2d');
      const baseline = mainCanvas.getContext('2d');
      if (!current || !baseline) throw new Error('Canvas 2D indisponível para paridade.');
      drawCurrent(current, 256, 256, size);
      drawMain(baseline, 256, 256, size);
      const a = current.getImageData(0, 0, 512, 512).data;
      const b = baseline.getImageData(0, 0, 512, 512).data;
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) throw new Error(`Sprite ${size} difere da main no pixel/canal ${i}: ${a[i]} !== ${b[i]}`);
      }
    }
    return true;
  });
  assert.equal(parity, true, 'sprites small/medium/large devem ser idênticos à main pixel a pixel');

  const baseAlignment = await page.evaluate(async () => {
    const { drawChristmasTree } = await import('/src/game/christmasTreeCanvas.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível para alinhamento.');
    const baseY = 240;
    drawChristmasTree(ctx, 128, baseY - 112, 0, 0);
    const pixels = ctx.getImageData(112, baseY - 4, 32, 9).data;
    let lowestBrownY = -Infinity;
    for (let y = 0; y < 9; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const offset = (y * 32 + x) * 4;
        const [red, green, blue, alpha] = pixels.slice(offset, offset + 4);
        if (alpha > 0 && red > 85 && red < 155 && green > 45 && green < 110 && blue > 20 && blue < 85) {
          lowestBrownY = Math.max(lowestBrownY, baseY - 4 + y);
        }
      }
    }
    return { lowestBrownY, baseY };
  });
  assert.ok(Number.isFinite(baseAlignment.lowestBrownY), 'sprite deve conter tronco na base de colisão');
  assert.ok(Math.abs(baseAlignment.lowestBrownY - baseAlignment.baseY) <= 3,
    'base visível do tronco deve coincidir com a base de colisão em até 3 px: ' + JSON.stringify(baseAlignment));

  const averageDrawMs = await page.evaluate(async () => {
    const { drawChristmasTree } = await import('/src/game/christmasTreeCanvas.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível para benchmark.');
    const startedAt = performance.now();
    for (let frame = 0; frame < 500; frame += 1) drawChristmasTree(ctx, 128, 128, frame / 60, 0);
    return (performance.now() - startedAt) / 500;
  });
  assert.ok(averageDrawMs < 1, `Desenho médio da árvore excedeu 1 ms: ${averageDrawMs.toFixed(3)} ms`);

  for (const viewport of [{ width: 412, height: 915, name: '412x915' }, { width: 720, height: 1600, name: '720x1600' }]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(80);
    const canvas = page.locator('#christmas-tree-capture');
    assert.equal(await canvas.count(), 1);
    await page.screenshot({ path: `artifacts/christmas-tree/${viewport.name}.png` });
  }
  console.log('OK: paridade pixel a pixel, base do tronco e capturas natalina + large em 412x915 e 720x1600.');
} finally {
  await browser.close();
  await server.close();
  await unlink(baselinePath).catch(() => {});
}
