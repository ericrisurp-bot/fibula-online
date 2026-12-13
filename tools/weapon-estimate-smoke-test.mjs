import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { estimateWeaponDamage, formatWeaponDamagePtBr } = await server.ssrLoadModule('/src/game/weaponEstimate.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');

  const equippedDruid = {
    model: 'bastao',
    damage: 13.14,
    attributes: [{ key: 'inteligencia', value: 6.1 / 30 }],
  };
  const arsenalDruid = {
    model: 'bastao',
    damage: 7.14,
    attributes: [{ key: 'inteligencia', value: 10.5 / 30 }],
  };
  const equippedEstimate = estimateWeaponDamage('bastao', equippedDruid, 0, 1, {});
  const arsenalEstimate = estimateWeaponDamage('bastao', arsenalDruid, 0, 1, {});
  assert.equal(equippedEstimate.toFixed(1), '34.1');
  assert.equal(arsenalEstimate.toFixed(1), '28.9');
  assert.ok(equippedEstimate > arsenalEstimate, 'a arma equipada deve continuar sendo a melhor no exemplo auditado');

  const baseWithoutWeapon = estimateWeaponDamage('bastao', null, 0, 1, {});
  assert.equal(baseWithoutWeapon, CONFIG.weapons.bastao.damage,
    'sem arma equipada, a estimativa deve usar apenas o dano-base da classe');
  const mismatchedWeapon = estimateWeaponDamage('bastao', {
    model: 'espada', damage: 999, attributes: [{ key: 'forca', value: 999 }],
  }, 0, 1, {});
  assert.equal(mismatchedWeapon, baseWithoutWeapon,
    'uma arma de outro modelo/classe não pode contaminar a estimativa');

  assert.equal(formatWeaponDamagePtBr(34.1), '34,1');
  assert.equal(formatWeaponDamagePtBr(1234.56), '1.234,6');

  const classes = [
    { classId: 'guerreiro', model: 'espada', attribute: 'forca' },
    { classId: 'mago', model: 'cajado', attribute: 'inteligencia' },
    { classId: 'arqueiro', model: 'arco', attribute: 'destreza' },
    { classId: 'druida', model: 'bastao', attribute: 'inteligencia' },
  ];
  for (const [index, entry] of classes.entries()) {
    const engine = new GameEngine(() => {}, { seed: 0xD400 + index, headless: true, houseInventory: [] });
    try {
      engine.setClass(entry.classId);
      const weapon = {
        model: entry.model,
        damage: 12.5 + index,
        attributes: [{ key: entry.attribute, value: 0.2 }],
      };
      engine.setEquippedWeapon(weapon);
      const expected = estimateWeaponDamage(
        entry.model, weapon, engine.state.player.level, engine.pointsPerLevel(), {},
      );
      const enemy = {
        id: 8400 + index,
        x: engine.state.player.x + 20,
        y: engine.state.player.y,
        hp: 10000,
        hitWait: 0,
        wobble: 0,
      };
      engine.state.enemies = [enemy];
      engine.local.attackTimer = 10;
      engine.autoAttack();
      const actualAttackDamage = entry.model === 'espada'
        ? 10000 - enemy.hp
        : engine.state.shots[0]?.damage;
      assert.ok(Number.isFinite(actualAttackDamage) && actualAttackDamage > 0,
        entry.classId + ': primeiro golpe/projétil precisa ser criado');
      const dayNightMultiplier = entry.model === 'espada'
        ? 1 + engine.getDayNightState().vulnerability
        : 1;
      assert.ok(Math.abs(actualAttackDamage / dayNightMultiplier - expected) < 1e-8,
        entry.classId + ': estimativa deve coincidir com o dano real sem modificador de dia/noite');
    } finally {
      engine.stop();
    }
  }

  console.log('Weapon estimate smoke test passed: exemplo Druida 34,1 vs 28,9, base sem arma, isolamento de classe, pt-BR e regressão dos quatro ataques reais.');
} finally {
  await server.close();
}
