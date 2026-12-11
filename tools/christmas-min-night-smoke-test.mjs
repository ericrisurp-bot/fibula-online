import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom' });
try {
  const christmas = await server.ssrLoadModule('/src/game/christmasTree.ts');
  const engineSource = await (await import('node:fs/promises')).readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const cases = [
    { name: '6', value: 6, expected: 6 },
    { name: '8', value: 8, expected: 8 },
    { name: '3', value: 3, expected: 3 },
    { name: 'ausente', value: undefined, expected: 6 },
    { name: 'null', value: null, expected: 6 },
    { name: 'string', value: '8', expected: 6 },
    { name: '1.5', value: 1.5, expected: 6 },
    { name: '-1', value: -1, expected: 6 },
    { name: '101', value: 101, expected: 6 },
  ];

  assert.equal(christmas.CHRISTMAS_MIN_NIGHT, 6);
  assert.ok(engineSource.includes('canHitChristmasTree(this.phase, this.nightNumber, this.christmasMinNight)'),
    'o golpe do motor deve consultar o limite capturado para a partida');

  for (const item of cases) {
    const minNight = christmas.resolveChristmasMinNight(item.value);
    assert.equal(minNight, item.expected, item.name + ': resolver deve aplicar o padrão/valor válido');

    for (let night = 2; night <= 9; night += 1) {
      const expected = night >= item.expected;
      assert.equal(christmas.canHitChristmasTree('night', night, minNight), expected,
        item.name + ': golpe na noite ' + night);
      assert.equal(christmas.canHitChristmasTree('day', night, minNight), false,
        item.name + ': fase diurna não pode golpear na noite ' + night);
    }

    const accepted = [];
    const queue = christmas.createChristmasHitQueue(
      async night => { accepted.push(night); return { status: 'ok', gift: false }; },
      () => {},
      minNight,
    );
    for (let night = 2; night <= 9; night += 1) {
      assert.equal(queue.enqueue(night), night >= item.expected,
        item.name + ': fila na noite ' + night);
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(accepted, Array.from({ length: 10 - item.expected }, (_, index) => item.expected + index),
      item.name + ': fila deve enviar somente noites permitidas');
  }

  console.log('OK: min_night 6, 8, 3, ausente, null, string, 1.5, -1 e 101; fila e golpe validados nas noites 2 a 9.');
} finally {
  await server.close();
}
