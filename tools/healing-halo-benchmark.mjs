import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0, strictPort: false }, appType: 'spa', logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Não foi possível obter a porta do Vite.');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + address.port + '/tools/fixtures/day-night-dial-hud.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const { drawHealingHalo, getHealingHaloSprite } = await import('/src/game/healingHaloCache.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 320;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D indisponível.');
    const firstSprite = getHealingHaloSprite();
    const sameSprite = firstSprite === getHealingHaloSprite();
    for (let index = 0; index < 1000; index += 1) drawHealingHalo(context, 160, 160, 0.35);
    const startedAt = performance.now();
    for (let index = 0; index < 10000; index += 1) drawHealingHalo(context, 160, 160, 0.35);
    const elapsedMs = performance.now() - startedAt;
    return { sameSprite, elapsedMs, perDrawMs: elapsedMs / 10000 };
  });
  assert.equal(result.sameSprite, true, 'o halo deve reutilizar o mesmo sprite em cache');
  assert.ok(Number.isFinite(result.perDrawMs) && result.perDrawMs < 0.1, 'custo por desenho inesperado: ' + result.perDrawMs + ' ms');
  console.log('HEALING_HALO_BENCHMARK: 10.000 drawImage = ' + result.elapsedMs.toFixed(3) + ' ms; ' + result.perDrawMs.toFixed(6) + ' ms/desenho (Chromium CI).');
} finally {
  await browser.close();
  await server.close();
}
