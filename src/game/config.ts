// Ajustes de balanceamento centralizados para facilitar as próximas etapas.
// Altere esta versão sempre que o balanceamento de classes ou inimigos mudar.
export const BALANCE_VERSION = '2026-11-c';

export const CART_REPAIR_WOOD = 10;
export const CART_REPAIR_COTTON = 10;
export const CAMP_CHEST_WOOD = 15;
export const CART_LEVEL = 1;
export const KILL_PROFICIENCY_POINTS = 1.1;

export function clampGuideWoodRemaining(value: unknown, total: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return total;
  return Math.min(total, Math.max(0, Math.floor(value)));
}
const AURA_RADIUS = 40;
const SWORD_REACH_BEYOND_AURA = 50;
const WEAPONS = {
  espada: { label: 'Espada', range: AURA_RADIUS + SWORD_REACH_BEYOND_AURA, damage: 20, attackSpeed: 1.0, knockback: 12, kind: 'melee' as const, projectileSpeed: 0 },
  cajado: { label: 'Cajado', range: 290, damage: 20, attackSpeed: 0.92, kind: 'orb' as const, projectileSpeed: 390 },
  arco: { label: 'Arco', range: 420, damage: 16, attackSpeed: 1.15, kind: 'arrow' as const, projectileSpeed: 560 },
  bastao: { label: 'Cajado da Natureza', range: 290, damage: 19, attackSpeed: 0.92, kind: 'orb' as const, projectileSpeed: 390 },
} as const;
const NIGHT_SIGHT_RADIUS = Math.max(...Object.values(WEAPONS).map((weapon) => weapon.range));

export type ResourceRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export const VEGETABLE_RARITY_RULES = {
  common: { chancePercent: 0.18, minNight: 1 },
  uncommon: { chancePercent: 0.16, minNight: 8 },
  rare: { chancePercent: 0.15, minNight: 15 },
  legendary: { chancePercent: 0.12, minNight: 30 },
} as const;

export const RESOURCE_RARITY_RULES = {
  common: { chancePercent: 0.09, minNight: 1 },
  uncommon: { chancePercent: 0.07, minNight: 8 },
  rare: { chancePercent: 0.05, minNight: 15 },
  legendary: { chancePercent: 0.02, minNight: 30 },
} as const;

export const CONFIG_PROFICIENCY_RARITY_BONUS = {
  sameRarityMaxChance: 0.15,
  maxChance: 0.07,
  knifeMaxChance: 0.14,
  maxLevel: 100,
  sizeSuperiorRarityMultiplier: { medium: 1.1, large: 1.2 },
  weights: { common: 60, uncommon: 28, rare: 11.5, legendary: 0.5 },
} as const;

export const CONFIG = {
  floatingText: { groupRadiusX: 44, groupMaxAge: 0.5, slotSpacing: 24, maxActive: 60, accumulateWindow: 0.4 },
  growth: { smallToMediumSeconds: 420, mediumToLargeSeconds: 600, rockRarityIntervalSeconds: 420, tickSeconds: 1 },
  rulesV2: { enabled: true, armorCraftingEnabled: true, armorPercentPerPoint: 1, armorMaxReduction: 0.6 },
  proficiencyRarityBonus: CONFIG_PROFICIENCY_RARITY_BONUS,
  map: { size: 4320, wall: 34, grid: 80 },
  campfire: { woodCost: 5, stoneCost: 5, cottonCost: 5, buildRadius: 300, minDistance: 48, cycleSeconds: 20, superiorWoodChance: 0.03, woodPerSuperiorGuarantee: 45 },
  campLayout: {
    tecelaria: { dx: -150, dy: -115 },
    refinery: { dx: 150, dy: -115 },
    bau: { dx: 0, dy: 150 },
  },
  campChest: { woodCost: CAMP_CHEST_WOOD },
  campMachines: {
    refinery: { woodCost: 5, stoneCost: 15, cottonCost: 5 },
    tecelaria: { woodCost: 10, stoneCost: 5, cottonCost: 10 },
  },
  lake: {
    sizes: { small: { rx: 120, ry: 85 }, medium: { rx: 200, ry: 145 }, large: { rx: 320, ry: 230 } },
    sizeWeights: { small: 1 / 3, medium: 1 / 3, large: 1 / 3 },
    wallClearance: 120, structureClearance: 90, playerClearance: 220, placementAttempts: 400,
    edgeBiasWorldFraction: 0.25, structurePreferenceDistance: 600, structureMinimumWeight: 0.25,
    colliderStepMinimum: 12, colliderStepMinorAxisFactor: 0.18, colliderRadiusInset: 0.95,
    colliderMinimumRadius: 10, steeringCircleRadiusFactor: 1.12, fallbackGridStep: 80,
    shoreVegetationPerKind: { small: 1, medium: 2, large: 3 },
    shoreBand: 150, shoreAttractChance: 0.65, shoreMinGap: 28, shoreMaxGap: 130,
    shoreSpacing: 80, shoreAttempts: 200,
    fishingRange: 58, fishingInterval: 8.5, fishingVisibleDuration: 7, fishDropLifetime: 60,
    fishingProficiencyBonus: { maxChance: 0.03, maxLevel: 100 },
    fishByLakeSize: {
      small: [
        { itemId: 'tilapia', chancePercent: 10 },
        { itemId: 'tambaqui', chancePercent: 0.8 },
      ],
      medium: [
        { itemId: 'tilapia', chancePercent: 10 },
        { itemId: 'tambaqui', chancePercent: 0.8 },
        { itemId: 'pintado_surubim', chancePercent: 0.6 },
      ],
      large: [
        { itemId: 'tilapia', chancePercent: 10 },
        { itemId: 'tambaqui', chancePercent: 0.8 },
        { itemId: 'pintado_surubim', chancePercent: 0.6 },
        { itemId: 'lambari', chancePercent: 0.3 },
        { itemId: 'tucunare', chancePercent: 0.1 },
      ],
    },
  },
  player: { radius: 18, footOffset: 40, footRadius: 12, // footOffset ≈ ladinoFeetY(player.radius)
    auraRadius: AURA_RADIUS, toolAuraRadius: 30, speed: 145, classSpeed: { guerreiro: 145, mago: 150, druida: 150, arqueiro: 160 }, classDodge: { guerreiro: 0.032, mago: 0.04, druida: 0.04, arqueiro: 0.048 }, maxHealth: 100, armor: 0, armorFromHealthPercent: { guerreiro: 0.12, druida: 0.10, arqueiro: 0.08, mago: 0.06 }, armorFromHealthFullNight: 15, dodge: 0.04, pickupRadius: 2 },
  interaction: { margin: 28, dropPickupRadius: 30 },
  enemy: {
    radius: 16,
    speed: 108,
    speedIncrease: 6,
    speedEveryWaves: 1,
    health: 30,
    healthPerWave: 1.2,
    contactDamage: 9,
    contactDamageIncrease: 1,
    contactDamageEveryWaves: 4,
    contactCooldown: 0.8,
    playerContactSlack: 2,
    separation: { minDistance: 28, iterations: 2 },
    obstacleAvoidanceDistance: 75,
    obstacleAvoidanceBuffer: 12,
    stuckProgressPx: 6,
    stuckSeconds: 2.5,
    phaseVisibilityMargin: 120,
    coreDropLifetime: 60,
  },
  waves: { firstCount: 5, addedPerWave: 3, addedIncrease: 2, increaseEveryWaves: 5, cycle: 60, hordaDuration: 12, maxAlive: 150 },
  dayNight: { dayAmbienceLevel: 0.7, nightSight: { radius: NIGHT_SIGHT_RADIUS, readableMaxAlpha: 0.70, presets: { a: [[0, 0.10], [0.35, 0.28], [0.70, 0.45], [1.00, 0.58], [1.25, 0.82], [1.50, 0.93]], b: [[0, 0.14], [0.35, 0.36], [0.70, 0.55], [1.00, 0.68], [1.25, 0.90], [1.50, 0.97]] }, defaultPreset: 'a' }, cycle: 120, dayDuration: 90, nightSpawnDuration: 30, duskAudioSeconds: 8, transitionDuration: 5, dayDamageVulnerability: 1, spawnMinDistance: 800, spawnMaxDistance: 1000, visibilityRange: 420, nightOverlayStrength: 0.9, maxAlive: 250, firstNightSpawnCount: 5, addedPerNight: 5, spawnWaveDistribution: [0.3, 0.2, 0.25, 0.15, 0.1] },
  trees: {
    max: 50, startCount: 15, spawnInterval: 15, spawnBatch: 2, spawnBase: 25,
    spawnReductionPerTree: 1.2, spawnMin: 15, noSpawnRadius: 600, attractionRadius: 300,
    attractionMaxNearby: 20, attractionMaxChance: 0.8, rareHouseSpawnChance: 0.009,
    rareHouseRadius: 220, cutRange: 50,
    hitsToCut: {
      small: 5,
      medium: 8,
      large: 14,
    },
    dropAmounts: {
      small: 1,
      mediumLowChance: 0.5,
      mediumLow: 2,
      mediumHigh: 2,
      largeLowChance: 0.2,
      largeMiddleChance: 0.5,
      largeLow: 4,
      largeMiddle: 4,
      largeHigh: 4,
    },
    sizeWeights: { small: 0.6, medium: 0.3, large: 0.1 },
  },
  rocks: {
    max: 40, startCount: 10, spawnBase: 20, spawnReductionPerRock: 0, spawnMin: 20,
    noSpawnRadius: 600, mineRange: 45,
    dropAmounts: {
      small: [1, 1],
      medium: [2, 2],
      large: [4, 5],
    },
    attractionRadius: 300, attractionMaxNearby: 15, attractionMaxChance: 0.8,
    northEastSpawnChance: 0.7, northEastMinX: 0.55, northEastMaxY: 0.45,
    hitsToBreak: {
      small: 7,
      medium: 12,
      large: 22,
    },
    sizeWeights: { small: 0.5, medium: 0.32, large: 0.18 },
  },
  cotton: {
    max: 25, startCount: 7, spawnInterval: 20, minSpacing: 600, dropChance: 0.07,
    guaranteedDropAmounts: {
      small: 1,
      medium: 2,
      large: 4,
    },
    hitsToBreak: {
      small: 5,
      medium: 8,
      large: 14,
    },
    plantPlayerClearRadius: 220, plantSizeWeights: { small: 0.5, medium: 0.32, large: 0.18 },
  },
  vegetables: {
    max: 30, startCount: 7, spawnInterval: 20, minSpacing: 600, dropChance: 0.07,
    guaranteedDropAmounts: {
      small: 1,
      medium: 2,
      large: 4,
    },
    plantSizeWeights: { small: 0.5, medium: 0.32, large: 0.18 },
    hitsToBreak: { small: 5, medium: 8, large: 14 },
  },
  jabuticaba: { spawnChancePercent: 0.04, hitsToHarvest: 7, guaranteedDropAmount: 1, dropChancePercent: RESOURCE_RARITY_RULES.legendary.chancePercent },
  wildlife: {
    chickens: { initial: 2, max: 5, groupSize: 5, spawnInterval: 40, speed: 26, radius: 13, wanderInterval: 2.8, fleeFromWolfRange: 220, fleeFromPlayerRange: 160, fleeSpeedFactor: 2.2, fleeMinDuration: 0.8, eatSightRange: 220, eatDuration: 3, eatCooldown: 20 },
    wolves: { initial: 1, max: 3, groupSize: 3, spawnInterval: 40, speed: 66, radius: 16, wanderInterval: 4.2, visionRange: 760, playerVisionRange: 520, contactDamage: 4, contactCooldown: 1.2, recoilDuration: 0.4, recoilSpeedFactor: 0.6, hideDropMax: 3 },
    groupRadius: 82, speciesSeparation: 260, playerClearRadius: 360, spawnAttempts: 900,
  },
  gathering: {
    baseInterval: 0.9,
    proficiencySpeedMaxBonus: 0.25,
    toolAnimationDuration: 0.55,
    rangeAspect: 1.4,
    largeRarityBonus: 1.5,
  },
  knife: { hitInterval: 0.6, reach: 34, hitsToKill: { chicken: 2, wolf: 5 } },
  tecelaria: { buildCostBronze: 0, buildCostWood: 15, buildCostCotton: 8, buildCostStone: 8, interactRadius: 104, clearRadius: 180, cottonSlots: 4, cottonSlotCapacity: 9, hideSlots: 4, hideSlotCapacity: 9, outputCapacity: 10, cottonProcessInterval: 3, hideProcessInterval: 5, bonusChance: 0.03, superiorMaterialEvery: 45 },
  inventory: { maxSlots: 3, maxPerSlot: 5 },
  house: { buildCost: 30, interactRadius: 100, cartDeliveryRadius: 260, treeClearRadius: 220, playerClearRadius: 420, wallMargin: 120 },
  refinery: {
    buildCostWood: 20, buildCostStone: 15, interactRadius: 100, treeClearRadius: 220, rockClearRadius: 220, playerClearRadius: 420, wallMargin: 120,
    rareRockSpawnChance: 0.009, rareRockSpawnRadius: 220, superiorStoneChance: 0.03, stonesPerSuperiorGuarantee: 45,
    batchInterval: 10, stoneCapacity: 15, stoneSlotCapacity: 5, woodCapacity: 6, woodPerBatch: 2,
    charcoalCapacity: 3,
    charcoalCyclesPerUnit: 4,
    stonesPerBatch: 5, outputCapacity: 10,
  },
  // No nível 0, o burrinho usa 60% da velocidade-base do jogador (87 unidades/s para guerreiro).
  donkey: { visionRange: 300, playerStopDistance: 30, callCooldown: 2, idleSpeedFactor: 0.5, acceleration: 260, deceleration: 400, approachSpeedFactor: 4, approachSpeedFloor: 8, obstacleClearance: 100, cartDistance: 60, collisionRadius: 25, wheelRadius: 17, turnSpeed: 2.6, avoidSideDuration: 0.6, candidateAngleStep: 12, maxCandidateAngle: 96, wallSoftDistance: 60, stallWindow: 1, stallProgressRatio: 0.2, stallResumeDistance: 40 , ghostProgressPx: 8, ghostStuckSeconds: 3, ghostVisibilityMargin: 120 },
  cart: {
    // Progressão planejada: +5 slots e +200 unidades por nível (2: 10/500, 3: 15/700, 4: 20/900).
    // Somente o nível 1 está cadastrado nesta etapa; upgrades não são implementados aqui.
    levels: { 1: { slots: 5, capacity: 300 } },
    maxHealth: 75, interactRadius: 90, collisionRadius: 38, unloadedPullSpeed: 87, followDistance: 62, tetherDistance: 76, followSpeed: 260, wallMargin: 40, minimumHouseDistance: 700, loadSlowdownMin: 0.05, loadSlowdownMax: 0.45,
  },
  cartProficiency: { baseFactor: 0.60, maxFactor: 1.10, maxLevel: 100, visionRangeBonus: 200 },
  flags: {
    colors: [
      { id: 'yellow', label: 'Amarela', color: '#f4d03f' },
      { id: 'green', label: 'Verde', color: '#43c66e' },
      { id: 'red', label: 'Vermelha', color: '#ef5350' },
      { id: 'blue', label: 'Azul', color: '#42a5f5' },
    ],
  },
  classSwitch: { healthTransitionSeconds: 5 },
  orbs: { orbVisualScale: 0.85, healChance: 0.10, healFractionOfMissing: 0.08, healCapPercentMaxHp: 0.06 },
  xp: { perSlime: 1, radius: 7, attractionRadius: 40, attractionSpeed: 300, levelBase: 4, levelGrowth: 2 },
  attributes: {
    classStartHealth: { guerreiro: 150, mago: 90, arqueiro: 100, druida: 110 },
    baseValue: 100,
    gainPerLevel: 1,
    // Multiplicadores aplicados somente ao ganho de cada nível.
    classMultipliers: {
      guerreiro: { vida: 1.6, forca: 1.4, armadura: 1.4, resistenciaMagica: 1, inteligencia: 0.4, destreza: 0.6, velocidadeMovimento: 0.8, velocidadeAtaque: 1, alcanceAtaque: 1, esquiva: 0.8, areaAtaque: 1 },
      mago: { vida: 0.8, forca: 0.6, armadura: 0.4, resistenciaMagica: 1, inteligencia: 1.8, destreza: 0.6, velocidadeMovimento: 1, velocidadeAtaque: 1, alcanceAtaque: 1, esquiva: 1, areaAtaque: 1 },
      arqueiro: { vida: 0.8, forca: 0.8, armadura: 0.6, resistenciaMagica: 1, inteligencia: 0.4, destreza: 2.6, velocidadeMovimento: 1.4, velocidadeAtaque: 1.1, alcanceAtaque: 1, esquiva: 1.2, areaAtaque: 1 },
      druida: { vida: 1, forca: 0.6, armadura: 0.4, resistenciaMagica: 1, inteligencia: 1.25, destreza: 0.6, velocidadeMovimento: 1, velocidadeAtaque: 1, alcanceAtaque: 1, esquiva: 1, areaAtaque: 1 },
    },
    archerDamageWeights: { destreza: 0.65, forca: 0.35 },
    // Coeficientes reproduzem os ganhos atuais por nível quando o multiplicador é 1.
    effectPerPointGained: { vida: 8, armadura: 0.4, velocidadeMovimento: 1.5, velocidadeAtaque: 0.045, esquiva: 0.008 },
  },
  mageExplosion: { everyAttack: 3, radius: 120, damageMultiplier: 1.5, maxTargets: 999 },
  warriorShockwave: { everyAttack: 3, radius: 140, arc: Math.PI, damageMultiplier: 1.5, maxTargets: 7, knockbackMultiplier: 2 },
  druidSlow: { speedMultiplier: 0.7, duration: 2, radius: 100 },
  druidPoison: { duration: 4, tickInterval: 1, damagePerTickFactor: 0.2 },
  druidContagion: { radius: 40, maxPoisoned: 10, checkInterval: 0.25 },
  archerPierce: { damageFactors: [1, 0.8, 0.8, 0.7, 0.6], speedFactors: [0.9, 0.75, 0.6, 0.45, 0.3] },
  archerHeal: { arrowsPerHeal: 6, damageFraction: 0.20 },
  druidHeal: { basicHitsPerHeal: 4, basicHitDamageFraction: 0.15, orbHealDamageFraction: 0.25, killsPerOrb: 4, maxOrbs: 5 },
  druidBlessing: { healPerOrb: 0.04, duration: 6, speedPerOrb: { guerreiro: 0.016, mago: 0.008, arqueiro: 0.004 }, damageReductionPerOrb: 0.03 },
  aimAssist: { classes: ['guerreiro', 'mago', 'arqueiro', 'druida'] as const, preferredConeDeg: 90, deadzone: 0.25 },
  weapons: WEAPONS,
} as const;

export type WeaponId = keyof typeof CONFIG.weapons;

export const CLASSES = {
  guerreiro: { label: 'Guerreiro', description: 'Resistência e combate corpo a corpo' },
  mago: { label: 'Mago', description: 'Dano mágico à distância' },
  arqueiro: { label: 'Arqueiro', description: 'Precisão e alcance' },
  druida: { label: 'Druida', description: 'Magia natural à distância, regeneração e orbes de cura' },
} as const;

export type ClassId = keyof typeof CLASSES;
/** Limites de capacidade da carroça para o nível solicitado. */
export function getCartLimits(level: number): { slots: number; capacity: number } {
  const limits = CONFIG.cart.levels[level as keyof typeof CONFIG.cart.levels];
  if (!limits) throw new RangeError(`Nível de carroça não configurado: ${level}`);
  return limits;
}
