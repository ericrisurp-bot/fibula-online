import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom' });
try {
  const [{ GameEngine }, christmas, { isInsideLake }, { CONFIG }, { isWorldRectVisible }] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/christmasTree.ts'),
    server.ssrLoadModule('/src/game/lake.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
    server.ssrLoadModule('/src/game/viewportCulling.ts'),
  ]);

  assert.equal(christmas.canHitChristmasTree('day', 20), false);
  assert.equal(christmas.canHitChristmasTree('dawn', 20), false);
  assert.equal(christmas.canHitChristmasTree('night', 5), false);
  assert.equal(christmas.canHitChristmasTree('night', 6), true);
  assert.equal(christmas.canHitChristmasTree('night', 7), true);
  assert.equal(christmas.canHitChristmasTree('night', 8), true);
  assert.equal(christmas.canHitChristmasTree('night', 9), true);

  assert.equal(christmas.christmasHitEffect({ status: 'ok', gift: true }), 'gift');
  assert.equal(christmas.christmasHitEffect({ status: 'ok', gift: false }), 'continue');
  assert.equal(christmas.christmasHitEffect({ status: 'limit' }), 'limit');
  assert.equal(christmas.christmasHitEffect({ status: 'closed' }), 'inactive');
  assert.equal(christmas.christmasHitEffect({ status: 'error' }), 'inactive');

  const png = readFileSync(new URL('../public/icons/arvore-natal.png', import.meta.url));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'sprite deve ser PNG');
  assert.equal(png.readUInt32BE(16), 400, 'sprite deve ter 400 px de largura');
  assert.equal(png.readUInt32BE(20), 714, 'sprite deve ter 714 px de altura');
  assert.equal(png[25], 6, 'sprite deve ter canal alfa RGBA');

  const engineSource = readFileSync(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  assert.ok(engineSource.includes('const CHRISTMAS_GIFT_ATTRACTION_RADIUS = 300;'),
    'presentes devem ser atraídos de uma distância confortável');
  assert.ok(engineSource.includes('this.anchorGatherTool(tree.x, tree.y + 42, tree.y + 126)'),
    'machado da árvore natalina deve ser desenhado à frente do sprite');

  const canvasSource = readFileSync(new URL('../src/game/christmasTreeCanvas.ts', import.meta.url), 'utf8');
  assert.equal(canvasSource.includes('shadowBlur'), false, 'árvore de Natal não usa shadowBlur');
  assert.equal(canvasSource.includes('globalAlpha'), false, 'sprite não usa alpha animado');
  assert.equal(canvasSource.includes('Math.sin(elapsed * 5.5)'), false, 'árvore não pode ter balanço contínuo');


  const christmasCanvas = await server.ssrLoadModule('/src/game/christmasTreeCanvas.ts');
  const geometry = christmasCanvas.CHRISTMAS_TREE_GEOMETRY;
  assert.equal(geometry.displayHeight, 340, 'altura total do sprite deve ser 340 unidades do mundo');
  assert.equal(geometry.imageWidth, 400);
  assert.equal(geometry.imageHeight, 714);
  assert.equal(geometry.baseAnchorRatio, 0.91, 'âncora do tronco deve ficar a 91% da imagem');
  assert.equal(geometry.collisionBaseOffset, 112, 'a base lógica continua no ponto de colisão');
  assert.equal(geometry.cullingCenterYOffset, -27.4);
  assert.equal(geometry.cullingMargin, 190);

  // Testa a rotação observável do canvas, sem acoplar o teste à expressão-fonte.
  const originalImage = globalThis.Image;
  try {
    globalThis.Image = class {
      naturalWidth = geometry.imageWidth;
      naturalHeight = geometry.imageHeight;
      src = '';
      async decode() {}
    };
    assert.ok(await christmasCanvas.preloadChristmasTreeImage(), 'sprite deve carregar para testar a rotação');
    const rotations = [];
    const context = {
      save() {},
      translate() {},
      rotate(value) { rotations.push(value); },
      drawImage() {},
      restore() {},
    };
    christmasCanvas.drawChristmasTree(context, 0, 0, 1.2, 0);
    assert.equal(Object.is(rotations.pop(), 0), true, 'sem golpe, a rotação deve ser exatamente +0');

    const elapsed = (Math.PI / 2 + Math.PI * 2 * 3) / 19;
    const swing = 1;
    const swingAge = Math.max(0, 1 - (elapsed - swing) / 0.65);
    christmasCanvas.drawChristmasTree(context, 0, 0, elapsed, swing);
    const hitRotation = rotations.pop();
    assert.ok(Math.abs(hitRotation) <= 0.06, 'amplitude do tremor não pode ultrapassar 0.06 rad');
    assert.ok(Math.abs(hitRotation / (Math.sin(elapsed * 19) * swingAge) - 0.06) < 1e-10,
      'amplitude do tremor durante o golpe deve ser 0.06 rad');
  } finally {
    if (originalImage === undefined) delete globalThis.Image;
    else globalThis.Image = originalImage;
  }
  assert.equal(canvasSource.includes('drawLargeTreeScaled'), false, 'não deve restar o desenho low-poly por código');
  assert.equal(canvasSource.includes('drawChristmasOrnaments'), false, 'não deve restar a composição de enfeites por código');
  const visibleAtLeftSpriteEdge = isWorldRectVisible(
    -geometry.imageWidth * geometry.displayHeight / geometry.imageHeight / 2,
    geometry.cullingCenterYOffset,
    geometry.cullingMargin, 0, 0, 100, 100,
  );
  assert.equal(visibleAtLeftSpriteEdge, true, 'culling deve manter a árvore visível enquanto a borda direita do sprite toca a tela');
  const visibleAtTopSpriteEdge = isWorldRectVisible(
    50, geometry.cullingCenterYOffset, geometry.cullingMargin, 0, 0, 100, 100,
  );
  assert.equal(visibleAtTopSpriteEdge, true, 'culling deve manter a copa visível quando a âncora está acima do viewport');

  // 200 seeds: a árvore sempre nasce dentro das margens e sem colisões do mundo.
  for (let seed = 1; seed <= 200; seed += 1) {
    const engine = new GameEngine(() => {}, { seed, headless: true });
    assert.equal(engine.enableChristmasTree(), true, `seed ${seed}: árvore deve encontrar posição`);
    const tree = engine.state.christmasTree;
    assert.ok(tree);
    const base = { x: tree.x, y: tree.y + geometry.collisionBaseOffset };
    const margin = CONFIG.map.wall + 210;
    assert.ok(tree.x >= margin && tree.y >= margin);
    assert.ok(tree.x <= engine.world - margin && tree.y <= engine.world - margin);
    assert.equal(isInsideLake(engine.state.lake, base.x, base.y, 56), false, `seed ${seed}: lago`);
    assert.ok(engine.state.trees.every(other => Math.hypot(base.x - engine.treeBase(other).x, base.y - engine.treeBase(other).y) >= 50 + 9.6 * engine.treeScale(other)), `seed ${seed}: árvore`);
    assert.ok(engine.state.rocks.every(rock => Math.hypot(base.x - rock.x, base.y - rock.y) >= 50 + engine.rockFootprintRadius(rock)), `seed ${seed}: rocha`);
    assert.ok(engine.state.cottonPlants.every(plant => Math.hypot(base.x - plant.x, base.y - plant.y) >= 50 + engine.cottonFootprintRadius(plant)), `seed ${seed}: algodão`);
    assert.ok(engine.state.vegetablePlants.every(plant => Math.hypot(base.x - plant.x, base.y - plant.y) >= 50 + engine.vegetableFootprintRadius(plant)), `seed ${seed}: vegetais`);
    if (engine.state.jabuticabaTree) assert.ok(Math.hypot(base.x - engine.state.jabuticabaTree.x, base.y - (engine.state.jabuticabaTree.y + 94.25)) >= 79, `seed ${seed}: jabuticabeira`);
    assert.ok(Math.hypot(base.x - engine.state.cart.x, base.y - engine.state.cart.y) >= 50 + CONFIG.cart.collisionRadius, `seed ${seed}: carroça`);
    assert.ok(Math.hypot(base.x - engine.state.player.x, base.y - engine.state.player.y) >= 50 + CONFIG.player.radius, `seed ${seed}: jogador`);
    assert.ok(Math.hypot(base.x - engine.state.refinery.x, base.y - engine.state.refinery.y) >= 50 + CONFIG.refinery.treeClearRadius, `seed ${seed}: refinaria`);
    assert.ok(Math.hypot(base.x - engine.state.tecelaria.x, base.y - engine.state.tecelaria.y) >= 50 + CONFIG.tecelaria.clearRadius, `seed ${seed}: tecelaria`);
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
  assert.equal(queue.enqueue(6), true);
  assert.equal(queue.inFlight, true);
  assert.equal(queue.enqueue(7), true);
  assert.equal(queue.hasPending, true);
  assert.equal(queue.enqueue(8), true);
  assert.equal(queue.enqueue(10), true);
  resolvers[0]({ status: 'ok', gift: true, hits_left: 19 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [6, 7], 'golpes aguardando devem ser enviados em ordem');
  resolvers[1]({ status: 'ok', gift: false, hits_left: 18 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [6, 7, 8]);
  resolvers[2]({ status: 'limit', hits_left: 0 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(queue.inFlight, false);
  assert.equal(queue.hasPending, false, 'limite do servidor deve descartar a fila ainda não enviada');
  assert.deepEqual(received.map(value => value.status), ['ok', 'ok', 'limit']);

  // Falha de RPC vira estado de erro e não escapa da fila.
  let failureResult;
  const failureQueue = christmas.createChristmasHitQueue(async () => { throw new Error('offline'); }, result => { failureResult = result; });
  assert.equal(failureQueue.enqueue(8), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(failureResult, { status: 'error' });

  const giftEngine = new GameEngine(() => {}, { seed: 99, headless: true });
  assert.equal(giftEngine.enableChristmasTree(), true);
  giftEngine.resolveChristmasTreeHit({ status: 'ok', gift: true, hits_left: 19 });
  assert.equal(giftEngine.state.christmasTree.hits, 1, 'golpe aceito deve contar no progresso da árvore');
  assert.equal(giftEngine.state.discardedDrops.some(drop => drop.itemId === 'presente_natal'), true);
  const giftDrop = giftEngine.state.discardedDrops.find(drop => drop.itemId === 'presente_natal');
  assert.ok(Math.hypot(giftDrop.x - giftEngine.state.christmasTree.x, giftDrop.y - (giftEngine.state.christmasTree.y + geometry.collisionBaseOffset)) >= 112,
    'presente deve nascer fora da área de colisão da árvore');
  giftEngine.state.player.x = giftDrop.x - 180;
  giftEngine.state.player.y = giftDrop.y - CONFIG.player.footOffset;
  giftDrop.age = 1;
  for (let i = 0; i < 20 && giftEngine.state.discardedDrops.some(drop => drop.itemId === 'presente_natal'); i += 1) {
    giftEngine.attractMaterials(0.1, 0);
  }
  assert.equal(giftEngine.state.inventory.some(stack => stack.itemId === 'presente_natal'), true,
    'presente deve ser atraído e coletado automaticamente quando há espaço na mochila');
  giftEngine.stop();

  for (const status of ['limit', 'closed']) {
    const engine = new GameEngine(() => {}, { seed: status.length + 100, headless: true });
    engine.enableChristmasTree();
    engine.resolveChristmasTreeHit({ status });
    assert.equal(engine.state.christmasTree, null, status + ': árvore deve sair do mapa');
    if (status === 'limit') {
      assert.equal(engine.state.floatingDamage.filter(item => item.label === 'A árvore já deu o que tinha hoje').length, 1);
    } else {
      assert.equal(engine.state.floatingDamage.some(item => item.label === 'A árvore já deu o que tinha hoje'), false);
    }
    engine.stop();
  }

  for (const status of ['error', 'night_locked']) {
    const engine = new GameEngine(() => {}, { seed: status.length + 200, headless: true });
    engine.enableChristmasTree();
    engine.resolveChristmasTreeHit({ status });
    assert.ok(engine.state.christmasTree, status + ': falha temporária não deve remover a árvore');
    assert.equal(engine.state.christmasTree.inactive, false);
    engine.stop();
  }

  const brokenEngine = new GameEngine(() => {}, { seed: 300, headless: true });
  brokenEngine.enableChristmasTree();
  for (let hit = 19; hit >= 0; hit -= 1) {
    brokenEngine.resolveChristmasTreeHit({ status: 'ok', gift: false, hits_left: hit });
  }
  assert.equal(brokenEngine.state.christmasTree, null, 'árvore deve desaparecer quando o servidor confirmar zero tentativas restantes');
  brokenEngine.stop();

  console.log('OK: árvore em 200 seeds, colisões, portão noturno, fila limitada, falhas isoladas e coleta do presente.');
} finally {
  await server.close();
}
