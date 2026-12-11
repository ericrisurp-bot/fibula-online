import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'spa', logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/orbs', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${address.port}/`);
  const result = await page.evaluate(async () => {
    const { drawOrbSprite, drawOrbTrail } = await import('/src/game/orbSpriteCache.ts');
    const canvas = document.createElement('canvas'); canvas.id = 'orbs-preview';
    canvas.width = 1280; canvas.height = 720; canvas.style.width = '640px'; canvas.style.height = '360px';
    document.body.replaceChildren(canvas); document.body.style.margin = '0'; document.body.style.background = '#26313b';
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.scale(2, 2);
    const xp = { kind: 'xp', x: 230, y: 170, trail: [{ x: 175, y: 190 }, { x: 188, y: 185 }, { x: 202, y: 180 }, { x: 216, y: 175 }] };
    const heal = { kind: 'cura', x: 410, y: 170, trail: [{ x: 355, y: 190 }, { x: 368, y: 185 }, { x: 382, y: 180 }, { x: 396, y: 175 }] };
    drawOrbTrail(ctx, xp, 7); drawOrbSprite(ctx, xp.kind, xp.x, xp.y, 7);
    drawOrbTrail(ctx, heal, 7); drawOrbSprite(ctx, heal.kind, heal.x, heal.y, 7);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let visible = 0; for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) visible++;
    return { visible, width: canvas.width, height: canvas.height };
  });
  assert.ok(result.visible > 100, 'esferas e rastros precisam desenhar pixels visíveis');
  assert.equal(result.width, 1280); assert.equal(result.height, 720);
  await page.screenshot({ path: 'artifacts/orbs/orbs-trail.png' });
  console.log('OK: captura Playwright das esferas de XP/cura e seus rastros.');
} finally { await browser.close(); await server.close(); }
