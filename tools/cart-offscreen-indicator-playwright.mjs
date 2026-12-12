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
  const drawState = async (now, moving) => page.evaluate(async ({ now, moving }) => {
    const api = await import('/src/game/cartOffscreenIndicator.ts');
    const canvas = document.querySelector('canvas') ?? document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    canvas.style.width = '640px'; canvas.style.height = '360px';
    if (!canvas.isConnected) document.body.replaceChildren(canvas);
    document.body.style.margin = '0';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    if (!window.__cartIndicatorFixture) {
      window.__cartIndicatorFixture = {
        memory: api.createCartIndicatorMemory(),
        result: api.createCartIndicatorResult(),
      };
    }
    const fixture = window.__cartIndicatorFixture;
    const current = api.updateCartOffscreenIndicator(
      fixture.memory, fixture.result, 900, 180, 100, 180,
      0, 0, 1, 640, 360, true, moving, true, false, false,
      now, 640, 360, 90, 48,
    );
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#18262a';
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#314b43';
    ctx.fillRect(0, 0, 640, 360);
    ctx.strokeStyle = '#58766a';
    ctx.lineWidth = 1;
    ctx.strokeRect(20, 20, 600, 320);
    api.drawCartOffscreenIndicator(ctx, current);
    return { status: current.status, show: current.show, roundedDistance: current.roundedDistance };
  }, { now, moving });
  const states = {};
  states.moving = await drawState(0, true);
  assert.equal(states.moving.status, 'moving');
  assert.ok(states.moving.show);
  await page.screenshot({ path: 'artifacts/cart-indicator/moving.png' });
  await drawState(1000, false);
  states.waiting = await drawState(1180, false);
  assert.equal(states.waiting.status, 'waiting');
  assert.ok(states.waiting.show);
  await page.screenshot({ path: 'artifacts/cart-indicator/waiting.png' });
  states.stuck = await drawState(4000, false);
  assert.equal(states.stuck.status, 'stuck');
  assert.ok(states.stuck.show);
  await page.screenshot({ path: 'artifacts/cart-indicator/stuck.png' });
  for (const name of ['moving', 'waiting', 'stuck']) {
    console.log(name + ': ' + states[name].roundedDistance + ' unidades — captura salva.');
  }
} finally {
  await browser.close();
  await server.close();
}
