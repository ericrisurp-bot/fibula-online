import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'custom' });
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
