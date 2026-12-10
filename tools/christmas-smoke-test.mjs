import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

try {
const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
const { playerFeet } = await server.ssrLoadModule('/src/game/ground.ts');
const { brasiliaDayKey, isChristmasCollectionDay, isChristmasOpeningOpen } = await server.ssrLoadModule('/src/game/christmas.ts');

const instant = (value) => new Date(value);
const cases = [
  ['2026-12-09T02:59:59.000Z', '2026-12-08', false, false],
  ['2026-12-10T02:59:59.000Z', '2026-12-09', false, false],
  ['2026-12-10T03:00:00.000Z', '2026-12-10', true, false],
  ['2026-12-24T02:59:59.000Z', '2026-12-23', true, false],
  ['2026-12-25T02:59:59.000Z', '2026-12-24', true, false],
  ['2026-12-25T03:00:00.000Z', '2026-12-25', false, true],
  ['2026-12-26T02:59:59.000Z', '2026-12-25', false, true],
];
for (const [iso, key, collection, opening] of cases) {
  const date = instant(iso);
  assert.equal(brasiliaDayKey(date), key, `data de Brasília para ${iso}`);
  assert.equal(isChristmasCollectionDay(date), collection, `coleta para ${iso}`);
  assert.equal(isChristmasOpeningOpen(date), opening, `abertura para ${iso}`);
}

// Os instantes são absolutos; a conversão explícita para Brasília não depende do TZ do processo/aparelho.
const previousTz = process.env.TZ;
process.env.TZ = 'Pacific/Auckland';
try {
  assert.equal(brasiliaDayKey(instant('2026-12-10T02:59:59.000Z')), '2026-12-09');
  assert.equal(brasiliaDayKey(instant('2026-12-10T03:00:00.000Z')), '2026-12-10');
  assert.equal(brasiliaDayKey(instant('2026-12-25T02:59:59.000Z')), '2026-12-24');
  assert.equal(brasiliaDayKey(instant('2026-12-25T03:00:00.000Z')), '2026-12-25');
} finally {
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;
}

// O presente usa o mesmo caminho de depósito/retirada do Baú da partida.
const engine = new GameEngine(() => {}, { headless: true, seed: 20261210 });
engine.state.house.built = true;
const feet = playerFeet(engine.state.player);
engine.state.house.x = feet.x;
engine.state.house.y = feet.y;
engine.state.inventory = [{ itemId: 'presente_natal', quantity: 3 }];
const deposited = engine.depositBagStackToHouse(0);
assert.deepEqual(deposited, { ok: true, moved: 3 });
assert.equal(engine.state.house.inventory.find(item => item.itemId === 'presente_natal')?.quantity, 3);
assert.equal(engine.state.inventory.some(item => item.itemId === 'presente_natal'), false);
const withdrawn = engine.transferHouseToBag('presente_natal');
assert.deepEqual(withdrawn, { ok: true, moved: 1 });
assert.equal(engine.state.house.inventory.find(item => item.itemId === 'presente_natal')?.quantity, 2);
assert.equal(engine.state.inventory.find(item => item.itemId === 'presente_natal')?.quantity, 1);
engine.stop();

console.log('OK: calendário de Natal em Brasília e transferência do Presente de Natal pelo Baú da partida.');
} finally {
  await server.close();
}
