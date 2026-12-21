import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  const { shouldStartMovementPointer, shouldStartClassSwipePointer, normalizeAimVector } =
    await server.ssrLoadModule('/src/game/aimAssist.ts');

  // Uma mira que o motor ignora (dia) não pode alterar a simulação. Em vez de comparar com um hash fixo
  // (que quebra a cada ajuste de balanceamento), compara duas execuções idênticas do mesmo motor:
  // uma sem nenhuma entrada de mira e outra enviando mira o tempo todo durante o dia.
  const simulateHorde = (classId, sendAimDuringDay) => {
    const engine = new GameEngine(() => {}, { seed: 0xA1A1A1, headless: true, houseInventory: [] });
    engine.setClass(classId);
    engine.state.player.hp = 1_000_000;
    engine.hordeTarget = 150;
    engine.hordeSpawned = 0;
    for (let index = 0; index < 150; index++) assert.equal(engine.spawnHordeEnemy(), true);
    assert.equal(engine.state.enemies.filter(enemy => !enemy.animalKind).length, 150);
    for (let frame = 0; frame < 20 * 60; frame++) {
      if (sendAimDuringDay) engine.setAimInput(1, 0);
      engine.step(1 / 60);
    }
    if (sendAimDuringDay) assert.equal(engine.getAimInput(), null, 'A mira deve ficar desativada durante o dia.');
    const snapshot = {
      player: { x: engine.state.player.x, y: engine.state.player.y, hp: engine.state.player.hp },
      enemies: engine.state.enemies.map(enemy => ({
        id: enemy.id, x: enemy.x, y: enemy.y, hp: enemy.hp,
        hitWait: enemy.hitWait, wobble: enemy.wobble, animalKind: enemy.animalKind ?? null,
      })),
      shots: engine.state.shots.map(shot => ({
        x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy,
        damage: shot.damage, targetId: shot.targetId, weapon: shot.weapon,
      })),
      kills: engine.state.kills,
      elapsed: engine.state.elapsed,
    };
    engine.stop();
    return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  };

  for (const classId of ['guerreiro', 'mago', 'arqueiro']) {
    const withoutAim = simulateHorde(classId, false);
    assert.equal(simulateHorde(classId, false), withoutAim, `A simulação de ${classId} deve ser determinística.`);
    assert.equal(simulateHorde(classId, true), withoutAim, `Sem mira ativa (dia), ${classId} deve manter a mesma simulação.`);
  }

  const makeSlime = (id, x, y, hp = 200) => ({ id, x, y, hp, hitWait: 0, wobble: 0, attributeMultiplier: 1 });
  const makeEngine = classId => {
    const engine = new GameEngine(() => {}, { seed: 0xA1A1A1, headless: true, houseInventory: [] });
    engine.setClass(classId);
    engine.phase = 'night';
    engine.state.dayNight = 'night';
    engine.state.enemies = [];
    engine.local.attackTimer = 2;
    return engine;
  };

  const dayAim = new GameEngine(() => {}, { seed: 0xA1A1A1, headless: true, houseInventory: [] });
  dayAim.setClass('guerreiro');
  dayAim.setAimInput(1, 0);
  assert.equal(dayAim.getAimInput(), null, 'A mira deve ficar desativada durante o dia.');
  dayAim.phase = 'night';
  dayAim.state.dayNight = 'night';
  dayAim.setAimInput(1, 0);
  assert.deepEqual(dayAim.getAimInput(), { x: 1, y: 0 }, 'A mira deve ser ativada à noite.');
  dayAim.phase = 'dawn';
  dayAim.state.dayNight = 'dawn';
  assert.equal(dayAim.getAimInput(), null, 'A mira deve desligar ao amanhecer.');
  dayAim.stop();

  const warrior = makeEngine('guerreiro');
  const player = warrior.state.player;
  const front = Array.from({ length: 10 }, (_, index) => makeSlime(index + 1, player.x + 70, player.y + (index - 4.5) * 1.5));
  const behind = makeSlime(100, player.x - 70, player.y);
  warrior.state.enemies = [...front, behind];
  warrior.setAimInput(1, 0);
  warrior.autoAttack();
  assert.ok(front.every(enemy => enemy.hp < 200));
  assert.equal(behind.hp, 200);
  assert.ok(Math.abs(warrior.state.swordSwingAngle) < 1e-9);
  warrior.stop();

  const emptyWarrior = makeEngine('guerreiro');
  const behindOnly = makeSlime(1, emptyWarrior.state.player.x - 70, emptyWarrior.state.player.y);
  emptyWarrior.state.enemies = [behindOnly];
  const events = [];
  emptyWarrior.onProficiencyEvent = event => events.push(event);
  emptyWarrior.setAimInput(1, 0);
  emptyWarrior.autoAttack();
  assert.ok(behindOnly.hp < 200, 'Sem inimigo na direção preferida, o Guerreiro deve atacar o alvo mais próximo.');
  assert.ok(Math.abs(Math.abs(emptyWarrior.state.swordSwingAngle) - Math.PI) < 1e-9,
    'O ataque de fallback deve apontar para o alvo encontrado.');
  assert.equal(emptyWarrior.local.attackTimer, 0);
  assert.equal(events.length, 0, 'A proficiência de arma é contada por abate: um golpe que não mata não emite evento.');
  emptyWarrior.stop();

  for (const classId of ['arqueiro', 'mago']) {
    const ranged = makeEngine(classId);
    const origin = ranged.state.player;
    ranged.setAimInput(1, 0);
    ranged.state.enemies = [makeSlime(2, origin.x + 120 * Math.cos(29 * Math.PI / 180), origin.y + 120 * Math.sin(29 * Math.PI / 180))];
    ranged.autoAttack();
    assert.equal(ranged.state.shots.length, 1);
    const shot = ranged.state.shots[0];
    assert.ok(Math.abs(Math.atan2(shot.vy, shot.vx)) < 1e-9);
    assert.ok(Math.abs(Math.hypot(shot.vx, shot.vy) - CONFIG.weapons[ranged.state.weapon].projectileSpeed) < 1e-9);
    ranged.stop();

    const outside = makeEngine(classId);
    const outsideOrigin = outside.state.player;
    outside.setAimInput(1, 0);
    outside.state.enemies = [makeSlime(3, outsideOrigin.x + 120 * Math.cos(46 * Math.PI / 180), outsideOrigin.y + 120 * Math.sin(46 * Math.PI / 180))];
    outside.autoAttack();
    assert.equal(outside.state.shots.length, 1, 'Fora do cone preferido, deve atacar o alvo mais próximo.');
    const outsideShot = outside.state.shots[0];
    const outsideTarget = outside.state.enemies[0];
    const actualFallbackAngle = Math.atan2(outsideShot.vy, outsideShot.vx);
    if (classId === 'arqueiro') {
      const expectedFallbackAngle = Math.atan2(
        outsideTarget.y - outsideShot.y,
        outsideTarget.x - outsideShot.x,
      );
      assert.ok(Math.abs(actualFallbackAngle - expectedFallbackAngle) < 1e-6,
        'O fallback do Arqueiro deve apontar da origem real do projétil para o inimigo.');
    } else {
      assert.ok(Math.abs(actualFallbackAngle - 46 * Math.PI / 180) < 1e-9,
        'O fallback do Mago deve apontar para o inimigo.');
    }
    outside.stop();
  }

  const noCone = makeEngine('arqueiro');
  noCone.setAimInput(1, 0);
  noCone.state.enemies = [makeSlime(4, noCone.state.player.x - 100, noCone.state.player.y)];
  noCone.autoAttack();
  assert.equal(noCone.state.shots.length, 1);
  const noConeShot = noCone.state.shots[0];
  const noConeTarget = noCone.state.enemies[0];
  const noConeExpectedAngle = Math.atan2(
    noConeTarget.y - noConeShot.y,
    noConeTarget.x - noConeShot.x,
  );
  const noConeActualAngle = Math.atan2(noConeShot.vy, noConeShot.vx);
  assert.ok(Math.abs(noConeActualAngle - noConeExpectedAngle) < 1e-6,
    'O fallback do Arqueiro fora do cone deve apontar da origem real do projétil para o inimigo.');
  noCone.stop();

  const released = makeEngine('guerreiro');
  const automaticTarget = makeSlime(5, released.state.player.x - 70, released.state.player.y);
  released.state.enemies = [automaticTarget];
  released.setAimInput(1, 0);
  released.autoAttack();
  assert.ok(automaticTarget.hp < 200, 'A preferência não deve bloquear o alvo de fallback.');
  assert.deepEqual(released.getAimInput(), { x: 1, y: 0 }, 'A preferência permanece ativa depois do ataque.');
  released.clearAim();
  assert.equal(released.getAimInput(), null);
  released.stop();

  assert.ok(CONFIG.aimAssist.classes.includes('druida'), 'Druida deve aceitar mira manual.');
  const druid = makeEngine('druida');
  const druidOrigin = druid.state.player;
  druid.setAimInput(1, 0);
  assert.deepEqual(druid.getAimInput(), { x: 1, y: 0 });
  druid.state.enemies = [makeSlime(6, druidOrigin.x + 120 * Math.cos(29 * Math.PI / 180), druidOrigin.y + 120 * Math.sin(29 * Math.PI / 180))];
  druid.autoAttack();
  assert.equal(druid.state.shots.length, 1);
  const druidShot = druid.state.shots[0];
  assert.ok(Math.abs(Math.atan2(druidShot.vy, druidShot.vx)) < 1e-9, 'Bastão da Natureza deve disparar no ângulo manual.');
  druid.stop();

  const druidOutside = makeEngine('druida');
  const druidOutsideOrigin = druidOutside.state.player;
  druidOutside.setAimInput(1, 0);
  druidOutside.state.enemies = [makeSlime(7, druidOutsideOrigin.x + 120 * Math.cos(46 * Math.PI / 180), druidOutsideOrigin.y + 120 * Math.sin(46 * Math.PI / 180))];
  druidOutside.autoAttack();
  assert.equal(druidOutside.state.shots.length, 1, 'Druida também deve usar o alvo mais próximo fora da preferência.');
  assert.ok(Math.abs(Math.atan2(druidOutside.state.shots[0].vy, druidOutside.state.shots[0].vx) - 46 * Math.PI / 180) < 1e-9);
  druidOutside.stop();

  const aimTarget = { closest: selector => selector === '[data-aim-control="true"]' ? aimTarget : null };
  const normalTarget = { closest: () => null };
  assert.equal(shouldStartMovementPointer(aimTarget), false);
  assert.equal(shouldStartClassSwipePointer(aimTarget), false);
  assert.equal(shouldStartMovementPointer(normalTarget), true);
  assert.equal(shouldStartClassSwipePointer(normalTarget), true);
  assert.equal(normalizeAimVector(0.1, 0.1), null);
  assert.deepEqual(normalizeAimVector(0.6, 0.8), { x: 0.6, y: 0.8 });

  assert.equal(CONFIG.aimAssist.preferredConeDeg, 90, 'A preferência deve cobrir um cone total de 90 graus.');
  console.log('Aim assist smoke test: OK (hashes, preferência persistente, fallback de alvo, projéteis, deadzone e multitouch).');
} finally {
  await server.close();
}
