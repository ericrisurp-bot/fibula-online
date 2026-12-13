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
  const render = async (name, cartX, cartY, moving = true) => {
    const result = await page.evaluate(async ({ cartX, cartY, moving }) => {
      const api = await import('/src/game/cartOffscreenIndicator.ts');
      const canvas = document.createElement('canvas');
      canvas.width = 1280; canvas.height = 720;
      canvas.style.width = '640px'; canvas.style.height = '360px';
      document.body.replaceChildren(canvas);
      document.body.style.margin = '0';
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D indisponível.');
      const labelDraws = [];
      const originalFillText = ctx.fillText.bind(ctx);
      ctx.fillText = (text, x, y) => { labelDraws.push({ text: String(text), x, y, width: ctx.measureText(String(text)).width }); originalFillText(text, x, y); };
      const memory = api.createCartIndicatorMemory();
      const output = api.createCartIndicatorResult();
      const current = api.updateCartOffscreenIndicator(
        memory, output, cartX, cartY, 320, 180,
        0, 0, 1, 640, 360, true, moving, true, false, false,
        0, 640, 360, 90, 48,
      );
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.fillStyle = '#314b43'; ctx.fillRect(0, 0, 640, 360);
      ctx.strokeStyle = '#58766a'; ctx.lineWidth = 1; ctx.strokeRect(20, 20, 600, 320);
      api.drawCartOffscreenIndicator(ctx, current);
      return { show: current.show, x: current.screenX, y: current.screenY, angle: current.angle, status: current.status, label: labelDraws[0] ?? null };
    }, { cartX, cartY, moving });
    assert.equal(result.show, true, name + ': seta deve estar visível fora da tela.');
    const edgeX = Math.min(Math.abs(result.x - 44), Math.abs(result.x - 596));
    const edgeY = Math.min(Math.abs(result.y - 116), Math.abs(result.y - 190));
    assert.ok(edgeX < 0.01 || edgeY < 0.01, name + ': seta deve estar projetada na borda segura.');
    assert.ok(result.label, name + ': rótulo de distância deve ser desenhado.');
    assert.ok(result.label.x - result.label.width / 2 >= 0, name + ': rótulo não pode sair pela esquerda.');
    assert.ok(result.label.x + result.label.width / 2 <= 640, name + ': rótulo não pode sair pela direita.');
    assert.ok(result.label.y - 7 >= 0 && result.label.y + 7 <= 360, name + ': altura completa do rótulo deve permanecer dentro da tela.');
    await page.screenshot({ path: 'artifacts/cart-indicator/' + name + '.png' });
    return result;
  };
  const top = await render('top', 320, -500);
  const bottom = await render('bottom', 320, 900);
  const left = await render('left', -500, 180);
  const right = await render('right', 1200, 180);
  const corner = await render('corner-top-right', 1200, -500);
  assert.equal(top.y, 116);
  assert.equal(bottom.y, 190);
  assert.equal(left.x, 44);
  assert.equal(right.x, 596);
  assert.ok(corner.x === 596 || corner.y === 116);
  const visibility = await page.evaluate(async () => {
    const api = await import('/src/game/cartOffscreenIndicator.ts');
    const memory = api.createCartIndicatorMemory(), result = api.createCartIndicatorResult();
    return api.updateCartOffscreenIndicator(memory, result, 500, 180, 320, 180, 0, 0, 1, 640, 360, true, true, true, false, false, 0, 640, 360, 90, 48).show;
  });
  assert.equal(visibility, false, 'Seta desaparece quando a carroça está visível.');
  console.log('cart-indicator-playwright: PASS — topo, baixo, esquerda, direita, canto e visibilidade.');
} finally {
  await browser.close();
  await server.close();
}
