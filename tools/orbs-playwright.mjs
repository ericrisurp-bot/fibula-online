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
  const setup = await page.evaluate(async () => {
    const api = await import('/src/game/orbSpriteCache.ts');
    const canvas = document.createElement('canvas');
    canvas.id = 'orbs-preview'; canvas.width = 1280; canvas.height = 720;
    canvas.style.width = '640px'; canvas.style.height = '360px';
    document.body.replaceChildren(canvas); document.body.style.margin = '0';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.scale(2, 2);
    const radius = 7 * 0.85;
    const xp = { id: 101, kind: 'xp', x: 230, y: 170, trail: [{ x: 175, y: 190 }, { x: 188, y: 185 }, { x: 202, y: 180 }, { x: 216, y: 175 }] };
    const heal = { id: 202, kind: 'cura', x: 410, y: 170, trail: [{ x: 355, y: 190 }, { x: 368, y: 185 }, { x: 382, y: 180 }, { x: 396, y: 175 }] };
    for (const orb of [xp, heal]) for (let frame = 0; frame < 3; frame++) api.drawOrbSprite(ctx, orb.kind, orb.x, orb.y, radius, frame);
    const noDayGlow = api.drawOrbNightGlow(ctx, 'xp', xp.x, xp.y, radius, 0);
    ctx.fillStyle = '#66894d'; ctx.fillRect(0, 0, 640, 360);
    api.drawOrbTrail(ctx, xp, radius); api.drawOrbSprite(ctx, xp.kind, xp.x, xp.y, radius, 1);
    api.drawOrbTrail(ctx, heal, radius); api.drawOrbSprite(ctx, heal.kind, heal.x, heal.y, radius, 1);
    return { cachedFrames: api.getOrbSpriteCacheSize(), noDayGlow };
  });
  assert.equal(setup.cachedFrames, 6, 'cache deve conter exatamente 3 frames por tipo');
  assert.equal(setup.noDayGlow, false, 'não deve desenhar halo durante o dia');
  await page.screenshot({ path: 'artifacts/orbs/orbs-day.png' });

  await page.evaluate(async () => {
    const api = await import('/src/game/orbSpriteCache.ts');
    const ctx = document.querySelector('#orbs-preview').getContext('2d');
    const radius = 7 * 0.85;
    const xp = { kind: 'xp', x: 230, y: 170, trail: [{ x: 175, y: 190 }, { x: 188, y: 185 }, { x: 202, y: 180 }, { x: 216, y: 175 }] };
    const heal = { kind: 'cura', x: 410, y: 170, trail: [{ x: 355, y: 190 }, { x: 368, y: 185 }, { x: 382, y: 180 }, { x: 396, y: 175 }] };
    ctx.fillStyle = '#17232d'; ctx.fillRect(0, 0, 640, 360);
    api.drawOrbNightGlow(ctx, 'xp', xp.x, xp.y, radius, 1);
    api.drawOrbNightGlow(ctx, 'cura', heal.x, heal.y, radius, 1);
    api.drawOrbTrail(ctx, xp, radius); api.drawOrbSprite(ctx, xp.kind, xp.x, xp.y, radius, 1);
    api.drawOrbTrail(ctx, heal, radius); api.drawOrbSprite(ctx, heal.kind, heal.x, heal.y, radius, 1);
  });
  await page.screenshot({ path: 'artifacts/orbs/orbs-night.png' });

  const msPerFrame = await page.evaluate(async () => {
    const api = await import('/src/game/orbSpriteCache.ts');
    const ctx = document.querySelector('#orbs-preview').getContext('2d');
    const radius = 7 * 0.85;
    const frames = 100;
    const start = performance.now();
    for (let frame = 0; frame < frames; frame++) {
      for (let index = 0; index < 60; index++) {
        const x = 20 + (index % 10) * 60;
        const y = 20 + Math.floor(index / 10) * 55;
        const kind = index % 2 === 0 ? 'xp' : 'cura';
        api.drawOrbNightGlow(ctx, kind, x, y, radius, 1);
        api.drawOrbSprite(ctx, kind, x, y, radius, frame % 3);
      }
    }
    return (performance.now() - start) / frames;
  });
  console.log(`OK: 3 frames por tipo (cache=${setup.cachedFrames}), capturas de dia/noite; benchmark 60 bolinhas: ${msPerFrame.toFixed(3)} ms/frame.`);
} finally {
  await browser.close();
  await server.close();
}
