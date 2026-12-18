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
  const sixSlimes = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/game/engine.ts');
    const game = new GameEngine(() => {}, { seed: 0x51A1E, headless: true });
    game.state.player.x = 480;
    game.state.player.y = 300;
    game.state.player.maxHp = 1000;
    game.state.player.hp = 1000;
    for (let index = 0; index < 6; index += 1) {
      game.addFloatingDamage(game.state.player.x, game.state.player.y - 52, 9, '#ff4545', 1, true);
    }
    const text = game.state.floatingDamage[0];
    const canvas = document.querySelector('#floating-preview');
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(2, 2);
    ctx.fillStyle = '#304d3b'; ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1;
    for (let x = 0; x < 960; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 540); ctx.stroke(); }
    for (let y = 0; y < 540; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke(); }
    const playerX = game.state.player.x;
    const playerY = game.state.player.y;
    const slimePositions = [
      [playerX - 68, playerY - 18], [playerX - 42, playerY - 65],
      [playerX + 12, playerY - 76], [playerX + 68, playerY - 28],
      [playerX + 52, playerY + 48], [playerX - 48, playerY + 55],
    ];
    for (const [x, y] of slimePositions) {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 15, 22, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#71d86d'; ctx.strokeStyle = '#327b45'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 20, Math.PI, 0); ctx.quadraticCurveTo(x + 21, y + 22, x, y + 18);
      ctx.quadraticCurveTo(x - 21, y + 22, x - 20, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#173d2b'; ctx.beginPath(); ctx.arc(x - 6, y + 2, 2.5, 0, Math.PI * 2); ctx.arc(x + 6, y + 2, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#c6d5a8'; ctx.beginPath(); ctx.arc(playerX, playerY, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#263c2b'; ctx.beginPath(); ctx.arc(playerX, playerY, 22, 0, Math.PI * 2); ctx.fill();
    const floatingX = game.state.player.x + (text.offsetX ?? 0);
    const floatingY = game.state.player.y + (text.offsetY ?? 0) + text.slot * 24;
    ctx.font = '900 29px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(8,12,14,.92)';
    ctx.strokeText(String(Math.round(text.amount)), floatingX, floatingY - (text.age / text.duration) * 46);
    ctx.fillStyle = text.color;
    ctx.fillText(String(Math.round(text.amount)), floatingX, floatingY - (text.age / text.duration) * 46);
    const initialX = floatingX;
    game.state.player.x += 37;
    const movedX = game.state.player.x + (text.offsetX ?? 0);
    return { count: game.state.floatingDamage.length, amount: text.amount, initialX, movedX, playerX: game.state.player.x, offsetX: text.offsetX };
  });
  assert.equal(sixSlimes.count, 1, 'seis slimes batendo juntos devem produzir um único número sobre o personagem');
  assert.equal(sixSlimes.amount, 54, 'o número deve somar o dano dos seis slimes');
  assert.equal(sixSlimes.offsetX, 0, 'o número não pode ter deslocamento horizontal');
  assert.equal(sixSlimes.movedX, sixSlimes.playerX, 'o número deve acompanhar o personagem sem se soltar na tela');
  await page.screenshot({ path: 'artifacts/floating-damage/six-slimes-single-player-damage.png' });
  const delayedAnimationBoxes = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/game/engine.ts');
    const game = new GameEngine(() => {}, { seed: 0xD31A, headless: true });
    game.addFloatingDamage(500, 250, 30, '#ff4545');
    game.state.floatingDamage[0].age = 0.3;
    game.addFloatingLabel(500, 250, '+8', '#4dff82');
    const ctx = document.querySelector('#floating-preview').getContext('2d');
    ctx.font = '900 25px ui-sans-serif, system-ui, sans-serif';
    return game.state.floatingDamage.map(item => {
      const metrics = ctx.measureText(item.label ?? String(item.amount));
      return { x: item.x, y: item.y, age: item.age, duration: item.duration, scale: item.scale,
        width: metrics.width, height: metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent };
    });
  });
  for (let elapsed = 0; elapsed <= 0.72; elapsed += 0.04) {
    const boxes = delayedAnimationBoxes.map(item => {
      const progress = Math.min(1, (item.age + elapsed) / item.duration);
      const pop = progress < 0.18 ? 0.82 + (progress / 0.18) * 0.3 : 1.12 - Math.min(1, (progress - 0.18) / 0.82) * 0.12;
      return { x: item.x, y: item.y - progress * 46, width: item.width * item.scale * pop, height: item.height * item.scale * pop };
    });
    const a = boxes[0], b = boxes[1];
    assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2,
      'caixas de números separados por 0,3 s não podem se sobrepor durante a animação');
  }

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
    ctx.font = '900 25px ui-sans-serif, system-ui, sans-serif';
    const boxes = game.state.floatingDamage.map(item => {
      const metrics = ctx.measureText(String(item.amount));
      return { x: item.x, y: item.y, width: metrics.width * item.scale, height: (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) * item.scale };
    });
    return { count: game.state.floatingDamage.length, slots: game.state.floatingDamage.map(item => item.slot), boxes };
  });
  assert.equal(explosion.count, 5, '40 acertos em um lote devem ser representados por no máximo cinco números');
  assert.equal(explosion.boxes.length, 5);
  assert.ok(explosion.slots.includes(4), 'cinco grupos devem exercitar o quinto slot visual');
  for (let left = 0; left < explosion.boxes.length; left++) for (let right = left + 1; right < explosion.boxes.length; right++) {
    const a = explosion.boxes[left], b = explosion.boxes[right];
    assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2,
      'caixas dos números da explosão não podem se sobrepor');
  }
  await page.screenshot({ path: 'artifacts/floating-damage/mage-explosion-many-numbers.png' });
  console.log('PLAYWRIGHT_FLOATING_DAMAGE: capturas simultâneo dano/cura e explosão 40 números geradas.');
} finally {
  await browser.close();
  await server.close();
}
