import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const legacyPath = new URL('../src/game/engine.legacy-donkey-lake-bench.ts', import.meta.url);
// O checkout do Actions pode ser raso; buscar explicitamente o baseline histórico usado por esta simulação.
const legacyCommit = 'd616fd77aa5b54c34e014b733fcbdfac8b0a64d6';
execFileSync('git', ['fetch', '--no-tags', 'origin', legacyCommit], { stdio: 'ignore' });
await writeFile(legacyPath, execFileSync('git', ['show', 'FETCH_HEAD:src/game/engine.ts'], { encoding: 'utf8' }), 'utf8');

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const [{ GameEngine }, { GameEngine: LegacyGameEngine }, { CONFIG }, { isInsideLake, lakeDetourWaypoint }] = await Promise.all([
    server.ssrLoadModule('/src/game/engine.ts'),
    server.ssrLoadModule('/src/game/engine.legacy-donkey-lake-bench.ts'),
    server.ssrLoadModule('/src/game/config.ts'),
    server.ssrLoadModule('/src/game/lake.ts'),
  ]);
  const lake = { x: 0, y: 0, rx: 180, ry: 125, size: 'medium' };
  const from = { x: -520, y: 0 };
  const to = { x: 520, y: 0 };
  const left = lakeDetourWaypoint(lake, from, to, 45, 1);
  const right = lakeDetourWaypoint(lake, from, to, 45, -1);
  assert.ok(left && right, 'os dois lados devem produzir waypoint quando o segmento cruza a elipse');
  assert.ok(left.y < 0 && right.y > 0, 'os lados devem produzir desvios opostos');
  assert.equal(lakeDetourWaypoint(lake, from, { x: -520, y: 400 }, 45, 1), null, 'segmento livre não deve criar waypoint');

  const dt = 0.04;
  const maxTicks = 3000;
  const arrivalDistance = CONFIG.donkey.playerStopDistance + 20;
  const scenarioAngles = Array.from({ length: 8 }, (_, index) => index * Math.PI / 4);
  let completedScenarios = 0;
  const completedAngleIndices = new Set();
  const completedDistanceOffsets = new Set();

  function makeEngine(Engine, seed, angle, distanceOffset, movingPlayer) {
    const engine = new Engine(() => {}, { headless: true, seed });
    engine.phase = 'day';
    engine.phaseElapsed = 0;
    engine.state.dayNight = 'day';
    engine.hordeTarget = 0;
    engine.hordeSpawned = 0;
    engine.hordeScheduled = 0;
    engine.treeSpawnCountdown = 1e9;
    engine.rockSpawnCountdown = 1e9;
    engine.cottonSpawnCountdown = 1e9;
    engine.vegetableSpawnCountdown = 1e9;
    engine.chickenSpawnCountdown = 1e9;
    engine.wolfSpawnCountdown = 1e9;
    engine.state.enemies = [];

    const worldLake = engine.state.lake;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const baseDistance = Math.max(worldLake.rx, worldLake.ry) + 260 + distanceOffset;
    const obstacles = engine.obstacleCircles(true);
    const worldObstacles = obstacles.slice(0, Math.max(0, obstacles.length - engine.lakeCollisionCircles.length));
    assert.ok(engine.state.trees.length > 0 && engine.state.rocks.length > 0, 'mundo de teste deve manter árvores e pedras reais');
    const pathClear = (from, to, radiusToCheck) => {
      const vx = to.x - from.x;
      const vy = to.y - from.y;
      const length2 = vx * vx + vy * vy;
      return worldObstacles.every(obstacle => {
        const t = length2 > 0
          ? Math.max(0, Math.min(1, ((obstacle.x - from.x) * vx + (obstacle.y - from.y) * vy) / length2))
          : 0;
        const dx = from.x + vx * t - obstacle.x;
        const dy = from.y + vy * t - obstacle.y;
        return dx * dx + dy * dy >= (radiusToCheck + obstacle.radius + 12) ** 2;
      });
    };
    let selected = null;
    for (let radius = baseDistance; radius <= baseDistance + 1800; radius += 50) {
      const playerFeet = { x: worldLake.x + ux * radius, y: worldLake.y + uy * radius };
      const donkey = { x: worldLake.x - ux * radius, y: worldLake.y - uy * radius };
      const cartAngle = Math.atan2(uy, ux);
      const cart = {
        x: donkey.x - Math.cos(cartAngle) * CONFIG.donkey.cartDistance,
        y: donkey.y - Math.sin(cartAngle) * CONFIG.donkey.cartDistance,
      };
      const wall = CONFIG.map.wall + CONFIG.cart.wallMargin + CONFIG.donkey.collisionRadius;
      if ([playerFeet, donkey, cart].some(point =>
        point.x < wall || point.y < wall || point.x > engine.world - wall || point.y > engine.world - wall)) continue;
      const clear = (point, radiusToCheck) => obstacles.every(obstacle =>
        Math.hypot(point.x - obstacle.x, point.y - obstacle.y) >= radiusToCheck + obstacle.radius + 12);
      if (!clear(playerFeet, CONFIG.player.footRadius)
        || !clear(donkey, CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance + 20)
        || !clear(cart, CONFIG.cart.collisionRadius + CONFIG.donkey.obstacleClearance + 20)) continue;
      const detourMargin = CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance;
      const cartDetourMargin = CONFIG.cart.collisionRadius + CONFIG.donkey.obstacleClearance;
      const left = lakeDetourWaypoint(worldLake, donkey, playerFeet, detourMargin, 1)
        ?? lakeDetourWaypoint(worldLake, cart, playerFeet, cartDetourMargin, 1);
      const right = lakeDetourWaypoint(worldLake, donkey, playerFeet, detourMargin, -1)
        ?? lakeDetourWaypoint(worldLake, cart, playerFeet, cartDetourMargin, -1);
      if (!left || !right) continue;
      const leftLength = Math.hypot(left.x - donkey.x, left.y - donkey.y) + Math.hypot(playerFeet.x - left.x, playerFeet.y - left.y);
      const rightLength = Math.hypot(right.x - donkey.x, right.y - donkey.y) + Math.hypot(playerFeet.x - right.x, playerFeet.y - right.y);
      const firstWaypoint = leftLength <= rightLength ? left : right;
      if (!pathClear(donkey, firstWaypoint, CONFIG.donkey.collisionRadius)) continue;
      selected = { playerFeet, donkey, cart, cartAngle };
      break;
    }
    if (!selected) {
      engine.stop();
      return null;
    }

    engine.state.player.x = selected.playerFeet.x;
    engine.state.player.y = selected.playerFeet.y - CONFIG.player.footOffset;
    engine.state.player.moving = movingPlayer;
    const cart = engine.state.cart;
    cart.x = selected.cart.x;
    cart.y = selected.cart.y;
    cart.angle = selected.cartAngle;
    cart.stage = 'built';
    cart.health = cart.maxHealth;
    cart.following = false;
    cart.carried = false;
    cart.moving = false;
    assert.equal(engine.callCart(), true, 'chamada distante deve ser aceita');
    return { engine, movingPlayer, ux, uy };
  }

  for (let angleIndex = 0; angleIndex < scenarioAngles.length; angleIndex++) {
    for (const distanceOffset of [0, 240]) {
      const movingPlayer = angleIndex === 4 && distanceOffset === 240;
      const setup = makeEngine(GameEngine, 20261207 + angleIndex * 17 + distanceOffset, scenarioAngles[angleIndex], distanceOffset, movingPlayer);
      if (!setup) continue;
      const { engine } = setup;
      let stoppedTicks = 0;
      let arrived = false;
      let closestDistance = Infinity;
      let closestTick = -1;
      try {
        for (let tick = 0; tick < maxTicks; tick++) {
          const cart = engine.state.cart;
          const previousDonkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
          const previousDonkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
          engine.elapsed += dt;
          if (movingPlayer) {
            engine.state.player.x += -Math.sin(scenarioAngles[angleIndex]) * 0.02;
            engine.state.player.y += Math.cos(scenarioAngles[angleIndex]) * 0.02;
          }
          engine.updateDonkeyCart(dt);
          const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
          const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
          assert.equal(isInsideLake(engine.state.lake, donkeyX, donkeyY, CONFIG.donkey.collisionRadius), false,
            'burrinho não pode entrar na água');
          assert.equal(isInsideLake(engine.state.lake, cart.x, cart.y, CONFIG.cart.collisionRadius), false,
            'carroça não pode entrar na água');
          const targetX = engine.state.player.x;
          const targetY = engine.state.player.y + CONFIG.player.footOffset;
          const distance = Math.hypot(targetX - donkeyX, targetY - donkeyY);
          if (distance < closestDistance) { closestDistance = distance; closestTick = tick; }
          if (distance <= arrivalDistance) {
            arrived = true;
            break;
          }
          const moved = Math.hypot(donkeyX - previousDonkeyX, donkeyY - previousDonkeyY);
          stoppedTicks = moved < 0.05 ? stoppedTicks + 1 : 0;
          if (stoppedTicks >= 25) {
            console.error('Diagnóstico do travamento:', {
              tick, cart: { x: cart.x, y: cart.y, angle: cart.angle },
              donkey: { x: donkeyX, y: donkeyY }, target: { x: targetX, y: targetY },
              distance, speed: engine.donkeySpeed, stalled: engine.donkeyStalled,
              lake: engine.state.lake,
              waypoint: engine.donkeyDetourSide === null ? null : (lakeDetourWaypoint(engine.state.lake, { x: donkeyX, y: donkeyY }, { x: targetX, y: targetY }, CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance, engine.donkeyDetourSide) ?? lakeDetourWaypoint(engine.state.lake, cart, { x: targetX, y: targetY }, CONFIG.cart.collisionRadius + CONFIG.donkey.obstacleClearance, engine.donkeyDetourSide)),
              nearestTrees: engine.state.trees.map(tree => {
                const base = engine.treeBase(tree);
                return { x: base.x, y: base.y, distance: Math.hypot(base.x - donkeyX, base.y - donkeyY), radius: engine.treeFootprintRadius(tree) };
              }).sort((a, b) => a.distance - b.distance).slice(0, 3),
              nearestRocks: engine.state.rocks.map(rock => ({
                x: rock.x, y: rock.y, distance: Math.hypot(rock.x - donkeyX, rock.y - donkeyY), radius: engine.rockFootprintRadius(rock),
              })).sort((a, b) => a.distance - b.distance).slice(0, 3),
              progressSamples: engine.donkeyProgressSamples.slice(-5),
              detourSide: engine.donkeyDetourSide,
            });
            assert.fail('carroça ficou parada por mais de 1 s fora da chegada (ângulo ' + angleIndex * 45 + '°, offset ' + distanceOffset + ')');
          }
        }
        if (!arrived) {
          const cart = engine.state.cart;
          const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
          const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
          const targetX = engine.state.player.x;
          const targetY = engine.state.player.y + CONFIG.player.footOffset;
          console.error('Diagnóstico sem chegada:', {
            cart: { x: cart.x, y: cart.y, angle: cart.angle },
            donkey: { x: donkeyX, y: donkeyY }, target: { x: targetX, y: targetY },
            distance: Math.hypot(targetX - donkeyX, targetY - donkeyY),
            speed: engine.donkeySpeed, stalled: engine.donkeyStalled,
            following: cart.following, carried: cart.carried, moving: cart.moving,
            donkeyCalled: engine.donkeyCalled, closestDistance, closestTick,
            avoidSide: engine.donkeyAvoidSide, avoidTimer: engine.donkeyAvoidTimer,
            nearestObstacles: engine.obstacleCircles(true).map(obstacle => ({
              x: obstacle.x, y: obstacle.y, radius: obstacle.radius,
              donkeyDistance: Math.hypot(obstacle.x - donkeyX, obstacle.y - donkeyY),
              cartDistance: Math.hypot(obstacle.x - cart.x, obstacle.y - cart.y),
            })).sort((a, b) => Math.min(a.donkeyDistance, a.cartDistance) - Math.min(b.donkeyDistance, b.cartDistance)).slice(0, 8),
            detourSide: engine.donkeyDetourSide, lake: engine.state.lake,
            donkeyWaypoint: engine.donkeyDetourSide === null ? null : lakeDetourWaypoint(
              engine.state.lake, { x: donkeyX, y: donkeyY }, { x: targetX, y: targetY },
              CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance,
              engine.donkeyDetourSide,
            ),
            cartWaypoint: engine.donkeyDetourSide === null ? null : lakeDetourWaypoint(
              engine.state.lake, cart, { x: targetX, y: targetY },
              CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance,
              engine.donkeyDetourSide,
            ),
          });
        }
        assert.ok(arrived,
          'carroça não chegou em ' + maxTicks + ' ticks (ângulo ' + angleIndex * 45 + '°, offset ' + distanceOffset + ', jogador móvel=' + movingPlayer + ')');
        completedScenarios += 1;
        completedAngleIndices.add(angleIndex);
        completedDistanceOffsets.add(distanceOffset);
        console.log('OK: ângulo ' + angleIndex * 45 + '°, distância extra ' + distanceOffset + ', jogador móvel=' + movingPlayer + '.');
      } finally {
        engine.stop();
      }
    }
  }
  assert.ok(completedScenarios >= 5 && completedAngleIndices.size >= 4 && completedDistanceOffsets.size === 2,
    'cenários insuficientes em ângulos/distâncias variados: ' + completedScenarios + ' cenários, ' + completedAngleIndices.size + ' ângulos, ' + completedDistanceOffsets.size + ' distâncias');
  console.log('OK: ' + completedScenarios + ' trajetos em ângulos/distâncias variados, obstáculos originais preservados, água evitada e jogador móvel coberto.');

  function benchmark(Engine, seed) {
    const setup = makeEngine(Engine, seed, 0, 240, false);
    assert.ok(setup, 'benchmark precisa de posição inicial válida');
    const { engine } = setup;
    const iterations = 12000;
    engine.state.player.moving = true;
    const initialCart = { x: engine.state.cart.x, y: engine.state.cart.y, angle: engine.state.cart.angle };
    try {
      for (let i = 0; i < 1000; i++) {
        Object.assign(engine.state.cart, initialCart);
        engine.elapsed += dt;
        engine.updateDonkeyCart(dt);
      }
      const start = performance.now();
      for (let i = 0; i < iterations; i++) {
        Object.assign(engine.state.cart, initialCart);
        engine.elapsed += dt;
        engine.updateDonkeyCart(dt);
      }
      return (performance.now() - start) / iterations;
    } finally {
      engine.stop();
    }
  }

  const legacySamples = [];
  const currentSamples = [];
  for (let sample = 0; sample < 3; sample++) {
    legacySamples.push(benchmark(LegacyGameEngine, 20261447));
    currentSamples.push(benchmark(GameEngine, 20261447));
  }
  legacySamples.sort((a, b) => a - b);
  currentSamples.sort((a, b) => a - b);
  const legacyAverageMs = legacySamples[1];
  const currentAverageMs = currentSamples[1];
  const ratio = currentAverageMs / legacyAverageMs;
  console.log('Bench updateDonkeyCart: main=' + legacyAverageMs.toFixed(5) + ' ms/tick, branch=' + currentAverageMs.toFixed(5) + ' ms/tick, variação=' + ((ratio - 1) * 100).toFixed(1) + '%.');
  assert.ok(ratio <= 1.2, 'custo subiu ' + ((ratio - 1) * 100).toFixed(1) + '% (limite 20%)');
} finally {
  await server.close();
  await unlink(legacyPath).catch(() => {});
}
