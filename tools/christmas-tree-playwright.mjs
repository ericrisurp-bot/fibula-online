import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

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
    const { drawChristmasTree } = await import('/src/game/christmasTreeCanvas.ts');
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
      const scale = Math.min(innerWidth / 210, innerHeight / 290, 2.1);
      ctx.save();
      ctx.translate(innerWidth / 2, innerHeight / 2);
      ctx.scale(scale, scale);
      drawChristmasTree(ctx, 0, 0, 4.25, 0.2);
      ctx.restore();
    };
    window.addEventListener('resize', resize);
    resize();
  });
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
  console.log('OK: capturas Playwright da árvore em 412x915 e 720x1600.');
} finally {
  await browser.close();
  await server.close();
}
