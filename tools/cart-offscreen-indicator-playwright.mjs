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
  await mkdir('artifacts/cart-indicator', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:' + address.port + '/');
  const states = await page.evaluate(async () => {
    const api = await import('/src/game/cartOffscreenIndicator.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    canvas.style.width = '640px'; canvas.style.height = '360px';
    document.body.replaceChildren(canvas);
    document.body.style.margin = '0';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.scale(2, 2);
    const memory = api.createCartIndicatorMemory();
    const result = api.createCartIndicatorResult();
    const draw = (now, moving) => {
      const current = api.updateCartOffscreenIndicator(
        memory, result, 900, 180, 100, 180,
        0, 0, 1, 640, 360, true, moving, true, false, false,
        now, 640, 360, 90, 48,
      );
      ctx.fillStyle = '#18262a';
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = '#314b43';
      ctx.fillRect(0, 0, 640, 360);
      ctx.strokeStyle = '#58766a';
      ctx.lineWidth = 1;
      ctx.strokeRect(20, 20, 600, 320);
      api.drawCartOffscreenIndicator(ctx, current);
      return { status: current.status, show: current.show, roundedDistance: current.roundedDistance };
    };
    const moving = draw(0, true);
    draw(1000, false);
    const waiting = draw(1180, false);
    const stuck = draw(4000, false);
    return { moving, waiting, stuck };
  });
  assert.deepEqual([states.moving.status, states.waiting.status, states.stuck.status], ['moving', 'waiting', 'stuck']);
  assert.ok(states.moving.show && states.waiting.show && states.stuck.show);
  for (const name of ['moving', 'waiting', 'stuck']) {
    const state = states[name];
    await page.screenshot({ path: 'artifacts/cart-indicator/' + name + '.png' });
    console.log(name + ': ' + state.roundedDistance + ' unidades — captura salva.');
  }
} finally {
  await browser.close();
  await server.close();
}
