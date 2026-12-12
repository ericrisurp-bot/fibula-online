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
    const { drawOrbSprite, drawOrbTrail, drawOrbNightGlow, getOrbSpriteCacheSize } = await import('/src/game/orbSpriteCache.ts');
    const canvas = document.createElement('canvas');
    canvas.id = 'orbs-preview';
    canvas.width = 1280;
    canvas.height = 720;
    canvas.style.width = '640px';
    canvas.style.height = '360px';
    document.body.replaceChildren(canvas);
    document.body.style.margin = '0';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.scale(2, 2);
    const radius = 7 * 0.85;
    const xp = { id: 101, kind: 'xp', x: 230, y: 170, trail: [{ x: 175, y: 190 }, { x: 188, y: 185 }, { x: 202, y: 180 }, { x: 216, y: 175 }] };
    const heal = { id: 202, kind: 'cura', x: 410, y: 170, trail: [{ x: 355, y: 190 }, { x: 368, y: 185 }, { x: 382, y: 180 }, { x: 396, y: 175 }] };

    for (const orb of [xp, heal]) {
      for (let frame = 0; frame < 3; frame++) drawOrbSprite(ctx, orb.kind, orb.x, orb.y, radius, frame);
    }
    const cachedFrames = getOrbSpriteCacheSize();
    const noDayGlow = drawOrbNightGlow(ctx, 'xp', xp.x, xp.y, radius, 0);
    assertNoop(noDayGlow);
    const day = () => {
      ctx.fillStyle = '#66894d';
      ctx.fillRect(0, 0, 640, 360);
      drawOrbTrail(ctx, xp, radius); drawOrbSprite(ctx, xp.kind, xp.x, xp.y, radius, 1);
      drawOrbTrail(ctx, heal, radius); drawOrbSprite(ctx, heal.kind, heal.x, heal.y, radius, 1);
    };
    day();
    const dayPixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let dayVisible = 0;
    for (let index = 3; index < dayPixels.length; index += 4) if (dayPixels[index] > 0) dayVisible++;
    const dayImage = canvas.toDataURL('image/png');

    ctx.fillStyle = '#17232d';
    ctx.fillRect(0, 0, 640, 360);
    drawOrbNightGlow(ctx, xp.kind, xp.x, xp.y, radius, 1);
    drawOrbNightGlow(ctx, heal.kind, heal.x, heal.y, radius, 1);
    drawOrbTrail(ctx, xp, radius); drawOrbSprite(ctx, xp.kind, xp.x, xp.y, radius, 1);
    drawOrbTrail(ctx, heal, radius); drawOrbSprite(ctx, heal.kind, heal.x, heal.y, radius, 1);
    const nightPixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nightVisible = 0;
    for (let index = 3; index < nightPixels.length; index += 4) if (nightPixels[index] > 0) nightVisible++;
    const nightImage = canvas.toDataURL('image/png');

    const benchmarkFrames = 100;
    const start = performance.now();
    for (let frame = 0; frame < benchmarkFrames; frame++) {
      for (let index = 0; index < 60; index++) {
        const x = 20 + (index % 10) * 60;
        const y = 20 + Math.floor(index / 10) * 55;
        drawOrbNightGlow(ctx, index % 2 === 0 ? 'xp' : 'cura', x, y, radius, 1);
        drawOrbSprite(ctx, index % 2 === 0 ? 'xp' : 'cura', x, y, radius, frame % 3);
      }
    }
    const msPerFrame = (performance.now() - start) / benchmarkFrames;
    return { cachedFrames, noDayGlow, dayVisible, nightVisible, dayImage, nightImage, msPerFrame };
  });
  function assertNoop(value) {
    if (value !== false) throw new Error('Halo noturno deve ficar desligado com darkness=0.');
  }
  assert.equal(result.cachedFrames, 6, 'cache deve conter exatamente 3 frames por tipo');
  assert.equal(result.noDayGlow, false, 'não deve desenhar halo durante o dia');
  assert.ok(result.dayVisible > 100, 'bolinhas e rastros devem estar visíveis de dia');
  assert.ok(result.nightVisible > 100, 'bolinhas e halos devem estar visíveis à noite');
  await page.evaluate(async ({ dayImage, nightImage }) => {
    const save = async (data, path) => {
      const response = await fetch(data);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = path;
      link.click();
      URL.revokeObjectURL(url);
    };
    // Os PNGs principais são capturados diretamente pelo Playwright abaixo.
    document.body.dataset.dayPreview = dayImage.slice(0, 32);
    document.body.dataset.nightPreview = nightImage.slice(0, 32);
  }, { dayImage: result.dayImage, nightImage: result.nightImage });
  await page.screenshot({ path: 'artifacts/orbs/orbs-day.png' });
  await page.evaluate(async () => {
    const { drawOrbSprite, drawOrbTrail, drawOrbNightGlow } = await import('/src/game/orbSpriteCache.ts');
    const canvas = document.querySelector('#orbs-preview');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#17232d'; ctx.fillRect(0, 0, 640, 360);
    const radius = 7 * 0.85;
    const xp = { kind: 'xp', x: 230, y: 170, trail: [{ x: 175, y: 190 }, { x: 188, y: 185 }, { x: 202, y: 180 }, { x: 216, y: 175 }] };
    const heal = { kind: 'cura', x: 410, y: 170, trail: [{ x: 355, y: 190 }, { x: 368, y: 185 }, { x: 382, y: 180 }, { x: 396, y: 175 }] };
    drawOrbNightGlow(ctx, 'xp', xp.x, xp.y, radius, 1); drawOrbNightGlow(ctx, 'cura', heal.x, heal.y, radius, 1);
    drawOrbTrail(ctx, xp, radius); drawOrbSprite(ctx, xp.kind, xp.x, xp.y, radius, 1);
    drawOrbTrail(ctx, heal, radius); drawOrbSprite(ctx, heal.kind, heal.x, heal.y, radius, 1);
  });
  await page.screenshot({ path: 'artifacts/orbs/orbs-night.png' });
  console.log(`OK: 3 frames por tipo (cache=${result.cachedFrames}), captura diurna/noturna; benchmark 60 bolinhas: ${result.msPerFrame.toFixed(3)} ms/frame.`);
} finally {
  await browser.close();
  await server.close();
}
