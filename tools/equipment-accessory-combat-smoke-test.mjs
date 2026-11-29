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
  const { computeArmorBonuses } = await server.ssrLoadModule('/src/game/armorEquipment.ts');
  const { getDamageMultiplier, getAttributeBaseValueEffect } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { WEAPON_CORE_POINTS_PER_VALUE } = await server.ssrLoadModule('/src/game/weapons.ts');
  const { accessoryEffectiveValue } = await server.ssrLoadModule('/src/game/accessoryCrafting.ts');

  const classes = [
    { id: 'guerreiro', weapon: 'espada', damageAttribute: 'forca' },
    { id: 'mago', weapon: 'cajado', damageAttribute: 'inteligencia' },
    { id: 'arqueiro', weapon: 'arco', damageAttribute: 'destreza' },
    { id: 'druida', weapon: 'bastao', damageAttribute: 'inteligencia' },
  ];
  const createEngine = (seed = 0xE011) => new GameEngine(() => {}, {
    seed, headless: true, houseInventory: [],
  });
  const close = engine => engine.stop();
  const armor = (piece, type, attributes, lining = 'couro_refinado', liningValue = 1) => ({
    id: 'test-' + piece, piece, type, rarity: 'common', stars: 2, surp: false,
    attributes, lining, liningValue, craftedBy: null, createdAt: '2026-01-01T00:00:00.000Z',
  });
  const accessory = (type, attributes) => ({
    id: 'test-' + type, type, rarity: 'legendary', metal: 'ferro', stars: 4,
    surp: false, attributes, lining: 'linho', craftedBy: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  const closeEnough = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 1e-8, message + ': esperado ' + expected + ', recebido ' + actual);

  // Armas: modelo compatível, dano fabricado e atributo de dano devem chegar ao cálculo usado no ataque.
  for (const [index, entry] of classes.entries()) {
    const engine = createEngine(0xE100 + index);
    engine.setClass(entry.id);
    const baseDamage = engine.getWeaponBaseDamage();
    const baseMultiplier = engine.getCookingDamageMultiplier();

    engine.setEquippedWeapon({
      model: entry.weapon,
      damage: 20,
      attributes: [
        { key: entry.damageAttribute, value: 2 },
        { key: 'vida', value: 100 },
        { key: 'velocidadeAtaque', value: 100 },
      ],
    });
    assert.equal(engine.getWeaponBaseDamage(), baseDamage + 20,
      entry.id + ': dano da arma fabricada deve somar ao dano-base');
    assert.ok(engine.getCookingDamageMultiplier() > baseMultiplier,
      entry.id + ': atributo de dano compatível da arma deve aumentar o multiplicador');

    const enemy = {
      id: 7000 + index,
      x: engine.state.player.x + 20,
      y: engine.state.player.y,
      hp: 10000,
      hitWait: 0,
      wobble: 0,
    };
    engine.state.enemies = [enemy];
    engine.local.attackTimer = 10;
    engine.autoAttack();
    const appliedDamage = entry.weapon === 'espada'
      ? 10000 - enemy.hp
      : engine.state.shots[0]?.damage;
    assert.ok(Number.isFinite(appliedDamage) && appliedDamage > 0,
      entry.id + ': o dano calculado precisa entrar no ataque real');

    // Arma de outra classe não pode fornecer dano nem atributos ao personagem atual.
    engine.setEquippedWeapon({
      model: classes[(index + 1) % classes.length].weapon,
      damage: 999,
      attributes: [{ key: entry.damageAttribute, value: 999 }],
    });
    assert.equal(engine.getWeaponBaseDamage(), baseDamage,
      entry.id + ': arma incompatível não pode somar dano');
    close(engine);
  }

  // Armaduras: vida, defesa, mobilidade e esquiva são efetivas nas quatro classes.
  for (const [index, entry] of classes.entries()) {
    const engine = createEngine(0xE200 + index);
    engine.setClass(entry.id);
    const initialMaxHp = engine.state.player.maxHp;
    const initialSpeed = engine.getPlayerMoveSpeed();
    const equipped = {
      peitoral: armor('peitoral', 'bronze', [
        { key: 'vida', value: 20 },
        { key: 'armadura', value: 2 },
      ]),
      luva: armor('luva', 'bronze', [
        { key: 'esquiva', value: 0.03 },
        { key: 'armadura', value: 1 },
      ]),
      bota: armor('bota', 'couro', [{ key: 'mobilidade', value: 4 }], 'linho', 2),
    };
    const expected = computeArmorBonuses(equipped, entry.id);
    engine.setEquippedArmors(equipped);

    closeEnough(engine.state.player.maxHp - initialMaxHp, expected.vida,
      entry.id + ': vida das armaduras deve aumentar a vida máxima');
    closeEnough(engine.getPlayerMoveSpeed() - initialSpeed, expected.mobilidade,
      entry.id + ': mobilidade das armaduras deve aumentar a velocidade');
    closeEnough(engine.getLevelStats().armor, expected.armadura,
      entry.id + ': armadura equipada deve entrar na defesa final');
    closeEnough(engine.getLevelStats().dodge, expected.esquiva,
      entry.id + ': esquiva equipada deve entrar no cálculo de esquiva');

    const hpAfterEquip = engine.state.player.maxHp;
    engine.setEquippedArmors(equipped);
    closeEnough(engine.state.player.maxHp, hpAfterEquip,
      entry.id + ': reaplicar a mesma armadura não pode duplicar vida');

    const expectedDodge = Math.min(0.35, CONFIG.player.classDodge[entry.id] + expected.esquiva);
    closeEnough(engine.getDodgeChance(), expectedDodge,
      entry.id + ': esquiva final deve respeitar o teto global');
    close(engine);
  }

  // Acessórios: os três slots, os quatro atributos de combate e a escala de 4 estrelas.
  for (const [index, entry] of classes.entries()) {
    const engine = createEngine(0xE300 + index);
    engine.setClass(entry.id);
    const initialMaxHp = engine.state.player.maxHp;
    const initialSpeed = engine.getPlayerMoveSpeed();
    const damageAtOneStar = 2;
    const equipped = {
      colar: accessory('colar', [
        { key: entry.damageAttribute, value: damageAtOneStar },
        { key: 'vida', value: 5 },
      ]),
      pulseira: accessory('pulseira', [
        { key: 'armadura', value: 1 },
        { key: 'esquiva', value: 0.02 },
      ]),
      cinto: accessory('cinto', [
        { key: 'mobilidade', value: 2 },
        { key: 'vida', value: 1 },
      ]),
    };
    engine.setEquippedAccessories(equipped);

    const starMultiplier = 1.75;
    closeEnough(accessoryEffectiveValue(equipped.colar, damageAtOneStar), damageAtOneStar * starMultiplier,
      'acessório de 4 estrelas deve aplicar +75%');
    const expectedLife = 6 * starMultiplier;
    const expectedArmor = 1 * starMultiplier;
    const expectedDodge = 0.02 * starMultiplier;
    const expectedMobility = 2 * starMultiplier;
    closeEnough(engine.state.player.maxHp - initialMaxHp, expectedLife,
      entry.id + ': vida dos acessórios deve aumentar a vida máxima');
    closeEnough(engine.getPlayerMoveSpeed() - initialSpeed,
      getAttributeBaseValueEffect('velocidadeMovimento', expectedMobility),
      entry.id + ': mobilidade do cinto deve afetar o deslocamento');
    closeEnough(engine.getLevelStats().armor,
      getAttributeBaseValueEffect('armadura', expectedArmor),
      entry.id + ': armadura da pulseira deve afetar a defesa');
    closeEnough(engine.getLevelStats().dodge,
      getAttributeBaseValueEffect('esquiva', expectedDodge),
      entry.id + ': esquiva da pulseira deve afetar a esquiva');

    const expectedDamageMultiplier = getDamageMultiplier(
      entry.id, engine.state.player.level, engine.pointsPerLevel(),
      { [entry.damageAttribute]: damageAtOneStar * starMultiplier },
    );
    closeEnough(engine.getCookingDamageMultiplier(), expectedDamageMultiplier,
      entry.id + ': atributo de dano do colar deve entrar no multiplicador de combate');

    const hpAfterEquip = engine.state.player.maxHp;
    engine.setEquippedAccessories(equipped);
    closeEnough(engine.state.player.maxHp, hpAfterEquip,
      entry.id + ': reaplicar os mesmos acessórios não pode duplicar vida');

    engine.restart();
    closeEnough(engine.state.player.maxHp, CONFIG.attributes.classStartHealth[entry.id] + expectedLife,
      entry.id + ': reiniciar a partida deve preservar o bônus sem duplicá-lo');
    close(engine);
  }

  // Troca de classe: atributo ofensivo exclusivo de uma classe não pode buffar outra.
  const classSwapEngine = createEngine(0xE400);
  classSwapEngine.setClass('guerreiro');
  classSwapEngine.setEquippedAccessories({
    colar: accessory('colar', [{ key: 'forca', value: 10 }, { key: 'vida', value: 1 }]),
  });
  const warriorMultiplier = classSwapEngine.getCookingDamageMultiplier();
  classSwapEngine.setClass('mago');
  const mageMultiplierWithoutMageAttribute = classSwapEngine.getCookingDamageMultiplier();
  assert.ok(warriorMultiplier > mageMultiplierWithoutMageAttribute,
    'trocar de Guerreiro para Mago não pode manter o bônus ofensivo de força');
  close(classSwapEngine);
  
  console.log('Equipment/accessory combat smoke test passed: armas, armaduras, acessórios, estrelas, quatro classes, troca de classe e reinício.');
} finally {
  await server.close();
}
