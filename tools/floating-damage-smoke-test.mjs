import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const haloSource = await readFile(new URL('../src/game/healingHaloCache.ts', import.meta.url), 'utf8');
  assert.deepEqual(CONFIG.floatingText, { groupRadiusX: 44, groupMaxAge: 0.5, slotSpacing: 24, maxActive: 60 });

  const create = seed => new GameEngine(() => {}, { seed, headless: true });
  const batch = (game, callback) => {
    game.updatingFloatingDamage = true;
    callback();
    game.updatingFloatingDamage = false;
    game.layoutFloatingDamageBatch();
  };

  const simultaneous = create(0xF10A7);
  batch(simultaneous, () => {
    simultaneous.addFloatingLabel(500, 400, '+8', '#4dff82');
    simultaneous.addFloatingDamage(500, 400, 30, '#ff4545');
  });
  const largest = simultaneous.state.floatingDamage.find(item => item.slot === 0);
  const smaller = simultaneous.state.floatingDamage.find(item => item.slot === 1);
  assert.equal(largest.amount, 30, 'maior dano deve ser ordenado primeiro mesmo criado depois do rótulo de cura');
  assert.equal(largest.slot, 0);
  assert.equal(largest.scale, 1, 'slot 0 preserva a escala cheia');
  assert.equal(smaller.label, '+8');
  assert.equal(smaller.slot, 1);
  assert.ok(Math.abs(smaller.y - largest.y) >= CONFIG.floatingText.slotSpacing * 0.85);
  assert.ok(smaller.scale < largest.scale, 'número inferior deve usar fonte menor');
  assert.equal(smaller.color, '#4dff82');
  assert.match(appSource, /effect\.color === '#4dff82' && effect\.label\?\.startsWith\('\+'\)/, 'o halo continua reconhecendo rótulos verdes +N');
  assert.match(haloSource, /HEALING_HALO_DURATION = 0\.35/);
  simultaneous.stop();

  const numericLabels = create(0xA110);
  batch(numericLabels, () => {
    numericLabels.addFloatingLabel(520, 420, '+8', '#4dff82');
    numericLabels.addFloatingLabel(520, 420, '+30', '#4dff82');
    numericLabels.addFloatingLabel(520, 420, 'Vem!', '#f5b82e');
  });
  assert.equal(numericLabels.state.floatingDamage.find(item => item.slot === 0)?.label, '+30',
    'rótulos numéricos de cura também ordenam pelo valor exibido');
  assert.equal(numericLabels.state.floatingDamage.find(item => item.slot === 2)?.label, 'Vem!',
    'rótulos sem valor preservam a ordem de criação depois dos valores numéricos');
  numericLabels.stop();

  const delayed = create(0xD31A);
  delayed.addFloatingDamage(700, 500, 30, '#ff4545');
  delayed.state.floatingDamage[0].age = 0.3;
  delayed.addFloatingLabel(700, 500, '+8', '#4dff82');
  const [first, second] = delayed.state.floatingDamage;
  assert.equal(second.slot, 1, 'o segundo número deve escolher o próximo slot livre após 0,3 s');
  for (let elapsed = 0; elapsed <= 0.72; elapsed += 0.04) {
    const firstY = first.y - Math.min(1, (first.age + elapsed) / first.duration) * 46;
    const secondY = second.y - Math.min(1, (second.age + elapsed) / second.duration) * 46;
    assert.ok(Math.abs(firstY - secondY) >= CONFIG.floatingText.slotSpacing * 0.85,
      'números com 0,3 s de diferença não podem se cruzar durante a animação');
  }
  delayed.stop();

  const distant = create(0xD157);
  batch(distant, () => {
    distant.addFloatingDamage(100, 200, 30, '#ff4545');
    distant.addFloatingDamage(145, 200, 8, '#4dff82');
  });
  assert.equal(distant.state.floatingDamage[0].slot, 0);
  assert.equal(distant.state.floatingDamage[1].slot, 0, 'alvos separados por mais de 44 px não interagem');
  assert.equal(distant.state.floatingDamage[1].x, 145);
  distant.stop();

  const explosion = create(0xE4010);
  batch(explosion, () => {
    for (let amount = 1; amount <= 6; amount++) explosion.addFloatingDamage(900, 600, amount, '#9c8be8');
  });
  const explosionBySlot = [...explosion.state.floatingDamage].sort((a, b) => a.slot - b.slot);
  assert.deepEqual(explosionBySlot.map(item => item.amount), [6, 5, 4, 3, 2, 1]);
  assert.deepEqual(explosionBySlot.map(item => item.slot), [0, 1, 2, 3, 4, 5]);
  assert.equal(explosion.state.floatingDamage[4].x, 870, 'quinto número desloca 30 px para a esquerda');
  assert.equal(explosion.state.floatingDamage[5].x, 930, 'sexto número alterna 30 px para a direita');
  assert.ok(explosionBySlot[4].scale < explosionBySlot[3].scale);
  assert.equal(explosionBySlot[5].scale, explosionBySlot[4].scale, 'slots a partir do quinto mantêm a escala mínima de 0,55');
  explosion.stop();

  const specialScales = create(0x5CA1E);
  specialScales.addFloatingDamage(1300, 700, 12, '#d7b66e', 2 / 3);
  assert.equal(specialScales.state.floatingDamage[0].scale, 2 / 3, 'escala 2/3 existente permanece intacta no slot 0');
  specialScales.addFloatingLabel(1500, 700, 'rótulo', '#f5b82e', 0.62, 3);
  const treeLabel = specialScales.state.floatingDamage[1];
  assert.equal(treeLabel.scale, 0.62, 'escala especial 0,62 permanece intacta');
  assert.equal(treeLabel.duration, 3, 'duração longa do rótulo permanece intacta');
  specialScales.stop();

  const healing = create(0xAEA1);
  healing.state.player.maxHp = 100;
  healing.state.player.hp = 50;
  assert.equal(healing.healPlayer(8, 'druid-orb'), 8);
  assert.equal(healing.state.floatingDamage[0].label, '+8');
  assert.equal(healing.state.floatingDamage[0].color, '#4dff82', 'rótulo verde da cura permanece intacto');
  healing.stop();

  const capped = create(0x60);
  for (let index = 1; index <= 65; index++) capped.addFloatingDamage(1200, 700, index, '#ffffff');
  assert.equal(capped.state.floatingDamage.length, CONFIG.floatingText.maxActive);
  assert.equal(capped.state.floatingDamage[0].amount, 6, 'ao atingir o limite, descarta primeiro os números mais antigos');
  capped.stop();

  const benchmark = create(0x4040);
  const startedAt = performance.now();
  batch(benchmark, () => {
    for (let index = 0; index < 40; index++) {
      benchmark.addFloatingDamage(1600 + (index % 5) * 8, 900 + Math.floor(index / 5) * 4, 40 - index, '#9c8be8');
    }
  });
  const elapsedMs = performance.now() - startedAt;
  assert.equal(benchmark.state.floatingDamage.length, 40);
  assert.ok(elapsedMs < 12, 'layout de 40 números excedeu 12 ms no runtime de teste: ' + elapsedMs.toFixed(3));
  console.log('FLOATING_DAMAGE_BENCHMARK: 40 números simultâneos = ' + elapsedMs.toFixed(3) + ' ms (Node/CI).');
  benchmark.stop();

  console.log('PASS: ordenação, slots, escalas, diferença de 0,3 s, alvos distantes, explosão, halo verde e limite maxActive.');
} finally {
  await server.close();
}
