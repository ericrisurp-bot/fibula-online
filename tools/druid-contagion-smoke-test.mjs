import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  assert.equal(CONFIG.druidContagion.maxPoisoned, 10, 'o contágio deve permitir até dez inimigos envenenados');

  const enemy = (id, x, y, poisoned = false) => ({
    id, x, y, hp: 100, hitWait: 0, wobble: 0,
    ...(poisoned ? {
      poisonRemaining: 4,
      poisonTick: 1,
      poisonDamage: 5,
      poisonSource: 'bastao',
    } : {}),
  });
  const create = seed => {
    const game = new GameEngine(() => {}, { seed, headless: true });
    game.state.classId = 'druida';
    return game;
  };

  // O alvo fatal transmite antes de killEnemy removê-lo; o alvo infectado continua a cadeia.
  const fatal = create(0xD12D);
  const source = enemy(1, 0, 0, true);
  const firstSpread = enemy(2, 10, 0);
  const chainTarget = enemy(3, 50, 0);
  fatal.state.enemies.push(source, firstSpread, chainTarget);
  fatal.spreadDruidPoisonFrom(source);
  assert.ok(firstSpread.poisonRemaining > 0, 'o primeiro vizinho deve receber veneno do alvo fatal');
  assert.equal(chainTarget.poisonRemaining, undefined, 'alvo fora do raio inicial não recebe veneno');
  fatal.killEnemy(source.id, true, 'player', 'bastao');
  fatal.local.druidContagionTimer = 0;
  fatal.updateDruidEffects(CONFIG.druidContagion.checkInterval);
  assert.ok(chainTarget.poisonRemaining > 0, 'o inimigo infectado deve propagar o veneno em cadeia');
  assert.equal(fatal.state.enemies.some(value => value.id === source.id), false, 'o alvo fatal deve ser removido normalmente');
  fatal.stop();

  // O limite global inclui a fonte e nunca ultrapassa dez inimigos simultaneamente.
  const capped = create(0xCA10);
  const capSource = enemy(100, 0, 0, true);
  capped.state.enemies.push(capSource);
  for (let id = 101; id <= 112; id++) capped.state.enemies.push(enemy(id, id - 100, 0));
  capped.spreadDruidPoisonFrom(capSource);
  const poisonedCount = capped.state.enemies.filter(value => (value.poisonRemaining ?? 0) > 0).length;
  assert.equal(poisonedCount, 10, 'fonte + alvos infectados devem respeitar o limite de dez');
  capped.stop();

  console.log('OK: contágio fatal, propagação em cadeia e limite de dez inimigos.');
} finally {
  await server.close();
}
