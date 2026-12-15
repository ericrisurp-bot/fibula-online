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
  const classes = ['guerreiro', 'mago', 'arqueiro', 'druida'];
  const randomFor = seed => {
    let state = seed >>> 0 || 1;
    return () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x1_0000_0000;
    };
  };

  for (let seed = 1; seed <= 300; seed += 1) {
    const engine = new GameEngine(() => {}, { seed, headless: true });
    try {
      engine.state.player.level = 5;
      engine.state.enemies = [];
      engine.setClass('mago');
      engine.state.enemies = [];
      engine.state.player.hp = engine.state.player.maxHp;
      engine.local.healthTransitionRemaining = 0;
      engine.local.healthTransitionRate = 0;
      const random = randomFor(seed);

      for (let operation = 0; operation < 80 && !engine.state.dead; operation += 1) {
        const choice = Math.floor(random() * 4);
        if (choice === 0) {
          const currentIndex = classes.indexOf(engine.state.classId);
          const nextClass = classes[(currentIndex + 1 + Math.floor(random() * 3)) % classes.length];
          const previousRatio = engine.state.player.hp / engine.state.player.maxHp;
          engine.setClass(nextClass);
          const nextRatio = engine.state.player.hp / engine.state.player.maxHp;
          assert.ok(Math.abs(nextRatio - previousRatio) < 1e-9,
            `seed ${seed}, operação ${operation}: troca de classe alterou a porcentagem de vida`);
          const visibleHp = engine.state.player.hp;
          const effectiveHp = visibleHp + engine.local.healthTransitionRemaining;
          assert.equal(engine.local.healthTransitionRemaining, 0,
            `seed ${seed}, operação ${operation}: troca deixou HP pendente`);
          assert.ok(Math.abs(visibleHp - effectiveHp) < 1e-9,
            `seed ${seed}, operação ${operation}: HP visível difere do efetivo`);
        } else if (choice === 1) {
          const beforeDamage = engine.state.player.hp;
          const damage = Math.max(0.01, engine.state.player.maxHp * (0.04 + random() * 0.42));
          engine.applyPlayerDamage(damage);
          engine.step(0.04);
          if (engine.state.dead) {
            assert.ok(beforeDamage <= damage + 1e-9,
              `seed ${seed}, operação ${operation}: morreu com ${beforeDamage} HP antes de receber dano ${damage}`);
          }
        } else if (choice === 2) {
          engine.healPlayer(engine.state.player.maxHp * (0.02 + random() * 0.22), 'healing-orb');
        } else {
          engine.step(0.04);
        }

        assert.ok(engine.state.player.hp <= engine.state.player.maxHp + 1e-9,
          `seed ${seed}, operação ${operation}: HP ultrapassou o máximo da classe`);
        assert.ok(engine.state.player.hp >= 0 || engine.state.dead,
          `seed ${seed}, operação ${operation}: HP negativo sem morte`);
      }
    } finally {
      engine.stop();
    }
  }

  console.log('PASS: fuzz determinístico de troca, dano, cura e simulação em 300 sementes.');
} finally {
  await server.close();
}
