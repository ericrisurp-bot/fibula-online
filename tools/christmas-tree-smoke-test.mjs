import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom' });
try {
  const [{ GameEngine }, christmas, { isInsideLake }, { CONFIG }] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/christmasTree.ts'),
    server.ssrLoadModule('/src/game/lake.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
  ]);

  assert.equal(christmas.canHitChristmasTree('day', 20), false);
  assert.equal(christmas.canHitChristmasTree('dawn', 20), false);
  assert.equal(christmas.canHitChristmasTree('night', 7), false);
  assert.equal(christmas.canHitChristmasTree('night', 8), true);
  assert.equal(christmas.canHitChristmasTree('night', 9), true);

  assert.equal(christmas.christmasHitEffect({ status: 'ok', gift: true }), 'gift');
  assert.equal(christmas.christmasHitEffect({ status: 'ok', gift: false }), 'continue');
  assert.equal(christmas.christmasHitEffect({ status: 'limit' }), 'limit');
  assert.equal(christmas.christmasHitEffect({ status: 'closed' }), 'inactive');
  assert.equal(christmas.christmasHitEffect({ status: 'error' }), 'inactive');

  // 200 seeds: a árvore sempre nasce dentro das margens e sem colisões do mundo.
  for (let seed = 1; seed <= 200; seed += 1) {
    const engine = new GameEngine(() => {}, { seed, headless: true });
    assert.equal(engine.enableChristmasTree(), true, `seed ${seed}: árvore deve encontrar posição`);
    const tree = engine.state.christmasTree;
    assert.ok(tree);
    const base = { x: tree.x, y: tree.y + 112 };
    const margin = CONFIG.map.wall + 150;
    assert.ok(tree.x >= margin && tree.y >= margin);
    assert.ok(tree.x <= engine.world - margin && tree.y <= engine.world - margin);
    assert.equal(isInsideLake(engine.state.lake, base.x, base.y, 44), false, `seed ${seed}: lago`);
    assert.ok(engine.state.trees.every(other => Math.hypot(base.x - engine.treeBase(other).x, base.y - engine.treeBase(other).y) >= 38 + 9.6 * engine.treeScale(other)), `seed ${seed}: árvore`);
    assert.ok(engine.state.rocks.every(rock => Math.hypot(base.x - rock.x, base.y - rock.y) >= 38 + engine.rockFootprintRadius(rock)), `seed ${seed}: rocha`);
    assert.ok(Math.hypot(base.x - engine.state.house.x, base.y - engine.state.house.y) >= 190, `seed ${seed}: casa`);
    if (engine.state.campfire) assert.ok(Math.hypot(base.x - engine.state.campfire.x, base.y - engine.state.campfire.y) >= 180, `seed ${seed}: acampamento`);
    engine.stop();
  }

  // Um golpe em voo + um pendente; os demais são descartados até liberar a fila.
  const sent = [];
  const resolvers = [];
  const received = [];
  const queue = christmas.createChristmasHitQueue(night => {
    sent.push(night);
    return new Promise(resolve => resolvers.push(resolve));
  }, result => received.push(result));
  assert.equal(queue.enqueue(8), true);
  assert.equal(queue.inFlight, true);
  assert.equal(queue.enqueue(9), true);
  assert.equal(queue.hasPending, true);
  assert.equal(queue.enqueue(10), false);
  resolvers[0]({ status: 'ok', gift: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [8, 9]);
  resolvers[1]({ status: 'limit', hits_left: 0 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(queue.inFlight, false);
  assert.deepEqual(received.map(value => value.status), ['ok', 'limit']);

  // Falha de RPC vira estado de erro e não escapa da fila.
  let failureResult;
  const failureQueue = christmas.createChristmasHitQueue(async () => { throw new Error('offline'); }, result => { failureResult = result; });
  assert.equal(failureQueue.enqueue(8), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(failureResult, { status: 'error' });

  const giftEngine = new GameEngine(() => {}, { seed: 99, headless: true });
  assert.equal(giftEngine.enableChristmasTree(), true);
  giftEngine.resolveChristmasTreeHit({ status: 'ok', gift: true });
  assert.equal(giftEngine.state.discardedDrops.some(drop => drop.itemId === 'presente_natal'), true);
  const giftDrop = giftEngine.state.discardedDrops.find(drop => drop.itemId === 'presente_natal');
  giftDrop.x = giftEngine.state.player.x;
  giftDrop.y = giftEngine.state.player.y + CONFIG.player.footOffset;
  giftDrop.age = 1;
  giftEngine.attractMaterials(0.1, 0);
  assert.equal(giftEngine.state.inventory.some(stack => stack.itemId === 'presente_natal'), true);
  giftEngine.stop();

  for (const status of ['limit', 'closed', 'error']) {
    const engine = new GameEngine(() => {}, { seed: status.length + 100, headless: true });
    engine.enableChristmasTree();
    engine.resolveChristmasTreeHit({ status });
    assert.equal(engine.state.christmasTree.inactive, true, `${status}: árvore deve ficar inerte`);
    if (status === 'limit') {
      assert.equal(engine.state.floatingDamage.filter(item => item.label === 'A árvore já deu o que tinha hoje').length, 1);
      engine.resolveChristmasTreeHit({ status });
      assert.equal(engine.state.floatingDamage.filter(item => item.label === 'A árvore já deu o que tinha hoje').length, 1,
        'A mensagem do limite deve aparecer uma única vez.');
    } else {
      assert.equal(engine.state.floatingDamage.some(item => item.label === 'A árvore já deu o que tinha hoje'), false);
    }
    engine.stop();
  }

  console.log('OK: árvore em 200 seeds, colisões, portão noturno, fila limitada, falhas isoladas e coleta do presente.');
} finally {
  await server.close();
}
