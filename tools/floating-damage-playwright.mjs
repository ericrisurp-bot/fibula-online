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
  await mkdir('artifacts/floating-damage', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${address.port}/`);
  const first = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/game/engine.ts');
    const game = new GameEngine(() => {}, { seed: 0xF10A7, headless: true });
    game.updatingFloatingDamage = true;
    game.addFloatingLabel(470, 230, '+8', '#4dff82');
    game.addFloatingDamage(470, 230, 30, '#ff4545');
    game.updatingFloatingDamage = false;
    game.layoutFloatingDamageBatch();
    const canvas = document.createElement('canvas');
    canvas.width = 1920; canvas.height = 1080; canvas.id = 'floating-preview';
    canvas.style.width = '960px'; canvas.style.height = '540px';
    document.body.replaceChildren(canvas); document.body.style.margin = '0';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.scale(2, 2);
    ctx.fillStyle = '#314d3a'; ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1;
    for (let x = 0; x < 960; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 540); ctx.stroke(); }
    for (let y = 0; y < 540; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke(); }
    ctx.fillStyle = '#b9c99a'; ctx.beginPath(); ctx.arc(470, 286, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#243c2c'; ctx.beginPath(); ctx.arc(470, 286, 28, 0, Math.PI * 2); ctx.fill();
    for (const damage of game.state.floatingDamage) {
      const progress = Math.min(1, damage.age / damage.duration);
      const pop = progress < 0.18 ? 0.82 + (progress / 0.18) * 0.3 : 1.12 - Math.min(1, (progress - 0.18) / 0.82) * 0.12;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.translate(damage.x, damage.y - progress * 46); ctx.scale(pop * damage.scale, pop * damage.scale);
      ctx.font = '900 25px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(8, 12, 14, 0.92)';
      const value = damage.label ?? String(damage.amount);
      ctx.strokeText(value, 0, 0); ctx.fillStyle = damage.color; ctx.fillText(value, 0, 0); ctx.restore();
    }
    const boxes = game.state.floatingDamage.map(item => { const metrics = ctx.measureText(item.label ?? String(item.amount)); const scale = item.scale; return { x: item.x, y: item.y, width: metrics.width * scale, height: (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) * scale }; });
    return { count: game.state.floatingDamage.length, slots: game.state.floatingDamage.map(item => item.slot), boxes };
  });
  assert.equal(first.count, 2);
  assert.deepEqual([...first.slots].sort(), [0, 1]);
  for (let left = 0; left < first.boxes.length; left++) for (let right = left + 1; right < first.boxes.length; right++) {
    const a = first.boxes[left], b = first.boxes[right];
    assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2, 'caixas de dano e cura não podem se sobrepor');
  }
  await page.screenshot({ path: 'artifacts/floating-damage/damage-and-heal-simultaneous.png' });

  const explosion = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/game/engine.ts');
    const game = new GameEngine(() => {}, { seed: 0x4040, headless: true });
    game.updatingFloatingDamage = true;
    for (let index = 0; index < 40; index++) {
      const cluster = Math.floor(index / 8);
      const within = index % 8;
      game.addFloatingDamage(170 + cluster * 160 + within * 4, 250, 40 - index, '#9c8be8', 2 / 3);
    }
    game.updatingFloatingDamage = false;
    game.layoutFloatingDamageBatch();
    const canvas = document.querySelector('#floating-preview');
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(2, 2);
    ctx.fillStyle = '#314d3a'; ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1;
    for (let x = 0; x < 960; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 540); ctx.stroke(); }
    for (let y = 0; y < 540; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke(); }
    ctx.save();
    for (const damage of game.state.floatingDamage) {
      const progress = Math.min(1, damage.age / damage.duration);
      const pop = progress < 0.18 ? 0.82 + (progress / 0.18) * 0.3 : 1.12 - Math.min(1, (progress - 0.18) / 0.82) * 0.12;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.translate(damage.x, damage.y - progress * 46); ctx.scale(pop * damage.scale, pop * damage.scale);
      ctx.font = '900 25px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(8, 12, 14, 0.92)';
      const value = String(damage.amount);
      ctx.strokeText(value, 0, 0); ctx.fillStyle = damage.color; ctx.fillText(value, 0, 0); ctx.restore();
    }
    ctx.restore();
    return { count: game.state.floatingDamage.length, slots: game.state.floatingDamage.map(item => item.slot) };
  });
  assert.equal(explosion.count, 40);
  assert.ok(explosion.slots.includes(4) && explosion.slots.includes(5), 'explosão deve exercitar deslocamento horizontal');
  await page.screenshot({ path: 'artifacts/floating-damage/mage-explosion-many-numbers.png' });
  console.log('PLAYWRIGHT_FLOATING_DAMAGE: capturas simultâneo dano/cura e explosão 40 números geradas.');
} finally {
  await browser.close();
  await server.close();
}
