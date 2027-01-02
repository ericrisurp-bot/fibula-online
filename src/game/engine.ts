import { SpatialIndex } from './spatialIndex';
import { ResourceGrowthQueue, type ResourceGrowthEvent, type ResourceGrowthKind } from './resourceGrowthQueue';
import { nearestWildlifeTarget } from './wildlife';
import { CART_LEVEL, CONFIG, getCartLimits, KILL_PROFICIENCY_POINTS, RESOURCE_RARITY_RULES, VEGETABLE_RARITY_RULES, type ClassId, type ResourceRarity, type WeaponId } from './config';
import { CAMPFIRE_WOOD_BATCH_SIZE, calculateCampfireWoodProduction } from './charcoalProduction';
import { calculateCampfireSuperiorWoodRewards } from './campfireRarity';
import { calculateCampfireAutomationBatch, tryAddCartOutputBatch } from './cartAutomation';
import { soloHordeTarget } from './horde';
import { playerFeet } from './ground';
import type { SoundEvent } from '../audio/types';
import { ATTRIBUTE_USAGE, applyArmorToDamage, getAccountPointsPerLevel, getAttributeBaseValueEffect, getAttributeBonus, getAttributeEffectPerLevel, getDerivedArmor, type AttributeBaseBonuses } from './attributes';
import { COOKING_DURATION_SECONDS, normalizeCookingMealEffects, type ActiveCookingMeal, type CookingMeal } from './cooking';
import { addToCartInventory, addToInventory, getBaseItemId, getItemRarity, getRarityItemId, normalizeCartInventory, type InventoryStack } from './inventory';
import { normalizeHouseInventory } from './persistence';
import { isMatchChestItem } from './houseMatchItems';
import { CORE_DROP_APPEARANCE_CHANCE, CORE_DROP_CHANCE, addClosedCoreToInventory, closedCoreItemId, createClosedCore, parseCoreItemId, type CoreDrop } from './cores';
import { constructDonkeyCart, damageDonkeyCart, type DonkeyCartState } from './donkeyCart';
import { getDrawnMuzzle, markArrowReleased, rangedMuzzle } from './rangedWeapons';
import { distanceToLakeEdge, isInsideLake, lakeColliderCircles, lakeSteeringCircles, lakeSlideDirection, lakeDetourWaypoint, pushOutOfLake, type Lake, type LakeCircle } from './lake';
import { WEAPON_ACTIVE_ATTRIBUTES, WEAPON_CLASS_BY_MODEL, WEAPON_CORE_POINTS_PER_VALUE, type EquippedWeapon, type WeaponModel } from './weapons';
import { getWeaponBaseDamage as estimateWeaponBaseDamage, getWeaponDamageMultiplier } from './weaponEstimate';
import type { MatchClassUsage } from './classUsage';
import type { ArmorPiece } from './armor';
import type { CraftedArmor } from './armorCrafting';
import { ARMOR_PIECE_ORDER, computeArmorBonuses, type ArmorBonuses } from './armorEquipment';
import { accessoryEffectiveValue, type AccessoryType, type CraftedAccessory } from './accessoryCrafting';
import { ACCESSORY_SLOT_ORDER } from './accessoryEquipment';
import { getProficiencyProgression, type ProficiencyProgressionBaseline } from './proficiencyLevels';
import { isWithinAimCone, normalizeAimVector, type AimVector } from './aimAssist';
import { CHRISTMAS_MIN_NIGHT, findChristmasTreePosition, canHitChristmasTree, resolveChristmasMinNight } from './christmasTree';
import { COIN_DROP_LIFETIME, HOUSE_NON_COIN_SLOTS, HOUSE_TOTAL_SLOTS, houseCanAdd, houseMaxSlotsFor, rollCoinDrop } from './coins';

type Vec = { x: number; y: number };

export type ProficiencyKey =
  | 'espada' | 'arco' | 'cajado' | 'bastao_natureza'
  | 'golpes_recebidos'
  | 'machado_madeira' | 'picareta' | 'faca_esfolar' | 'vara_pesca' | 'foice_mao'
  | 'carroca_distancia';

export type ProficiencyEvent = {
  key: ProficiencyKey;
  amount: number;
};
const XP_AUTO_ATTRACTION_DELAY = 1;
const MATERIAL_ATTRACTION_RADIUS = 80;
const CHRISTMAS_GIFT_ATTRACTION_RADIUS = 300;
const MATERIAL_ATTRACTION_DELAY = 0.5;
const MATERIAL_DROP_LIFETIME = 15;
const HOUSE_STORAGE_KEY = 'fibula-house-storage';
const HOUSE_STORAGE_SLOTS = Math.min(HOUSE_TOTAL_SLOTS, HOUSE_NON_COIN_SLOTS + 1);
const MAX_SIMULTANEOUS_HEAL_LABELS = 4;
// Viewport conservador 32:9: a câmera limita a altura-base a 680 e o zoom mínimo é 1.0.
const MAX_CAMERA_VIEW_RADIUS = Math.hypot((680 * 32 / 9) / 2, 680 / 2);
type HealingSource = 'druid-blessing' | 'druid-orb' | 'druid-basic-hit' | 'archer-heal-arrow' | 'level-up' | 'healing-orb' | 'tomato-soup';

function separationCellKey(cellX: number, cellY: number): number {
  return (cellX + 512) * 1024 + (cellY + 512);
}

function createEmptyClassUsage(): MatchClassUsage {
  return {
    guerreiro: { seconds: 0, damage: 0, kills: 0 },
    mago: { seconds: 0, damage: 0, kills: 0 },
    arqueiro: { seconds: 0, damage: 0, kills: 0 },
    druida: { seconds: 0, damage: 0, kills: 0 },
  };
}

function readHouseStorage(): InventoryStack[] {
  if (typeof window === 'undefined') return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(HOUSE_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    const merged = new Map<string, number>();
    for (const item of saved) {
      if (!item || typeof item.itemId !== 'string' || !Number.isFinite(item.quantity) || item.quantity <= 0) continue;
      merged.set(item.itemId, (merged.get(item.itemId) ?? 0) + Math.floor(item.quantity));
    }
    return Array.from(merged, ([itemId, quantity]) => ({ itemId, quantity })).slice(0, HOUSE_STORAGE_SLOTS);
  } catch { return []; }
}

function persistHouseStorage(inventory: InventoryStack[]) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(HOUSE_STORAGE_KEY, JSON.stringify(inventory)); } catch { /* Armazenamento local indisponível. */ }
}
type Enemy = Vec & { id: number; hp: number; hitWait: number; wobble: number; stuckBestDistance?: number; stuckElapsed?: number; stuckTargetCart?: boolean; ghostMode?: boolean; attributeMultiplier?: number; cartTarget?: boolean; slowRemaining?: number; poisonRemaining?: number; poisonTick?: number; poisonDamage?: number; poisonSource?: WeaponId; animalKind?: 'wolf' | 'chicken'; rarity?: ResourceRarity; wanderAngle?: number; wanderTimer?: number; facingX?: 1 | -1; walkPhase?: number; moving?: boolean; fleeing?: boolean; fleeTimer?: number; wolfRecoilRemaining?: number; hits?: number; eatTargetPlantId?: number; eatSearchTimer?: number; eatPeckRemaining?: number; eatCooldownRemaining?: number };
type Tree = Vec & { id: number; hits: number; size: 'small' | 'medium' | 'large'; grownAt: number; rarity?: ResourceRarity };
type Rock = Vec & { id: number; hits: number; size: 'small' | 'medium' | 'large'; clusterId: number; rarity?: ResourceRarity; rarityCheckedAt?: number };
type CottonPlant = Vec & { id: number; hits: number; size: 'small' | 'medium' | 'large'; grownAt: number; rarity?: ResourceRarity };
type VegetableKind = 'tomato' | 'cabbage' | 'herbs';
type VegetablePlant = Vec & { id: number; kind: VegetableKind; hits: number; size: 'small' | 'medium' | 'large'; grownAt: number; rarity?: ResourceRarity; reservedByChickenId?: number };
type VegetableDrop = Vec & { id: number; kind: VegetableKind; age: number; rarity?: ResourceRarity };
type WoodDrop = Vec & { id: number; amount: number; age: number; rarity?: ResourceRarity };
type CharcoalDrop = Vec & { id: number; quantity: number; age: number };
type CampfireProductionState = { elapsedSeconds: number; totalSeconds: number; charcoalOutput: number; woodConsumed: number; superiorWoodOutputs: InventoryStack[] };
type StoneDrop = Vec & { id: number; amount: number; age: number; rarity?: ResourceRarity };
type CottonDrop = Vec & { id: number; age: number; rarity?: ResourceRarity };
type LinenDrop = Vec & { id: number; age: number };
type RefinedLeatherDrop = Vec & { id: number; age: number };
type BronzeDrop = Vec & { id: number; age: number };
type WildlifeDropKind = 'wolf_meat' | 'wolf_hide' | 'chicken_meat' | 'feather' | 'tilapia' | 'tambaqui' | 'pintado_surubim' | 'lambari' | 'tucunare';
type WildlifeDrop = Vec & { id: number; kind: WildlifeDropKind; amount: number; age: number; lifetime?: number; rarity?: ResourceRarity };
type JabuticabaTree = Vec & { id: number; hits: number };
type ChristmasTree = Vec & { id: number; hits: number; inactive: boolean; swing: number };
type JabuticabaDrop = Vec & { id: number; age: number };
type DiscardedDrop = Vec & { id: number; itemId: string; quantity: number; age: number };
type CoinDrop = Vec & { id: number; age: number; kind: 'coin' };
type MaterialDrop = WoodDrop | StoneDrop | CottonDrop | VegetableDrop | LinenDrop | RefinedLeatherDrop | BronzeDrop | WildlifeDrop | JabuticabaDrop | CoreDrop | CoinDrop;
type Orb = Vec & { id: number; value: number; age: number; kind: 'xp' | 'cura'; trail?: Vec[] };
type HealingOrb = { id: number; value: number };
type Shot = Vec & { id: number; vx: number; vy: number; damage: number; kind: 'orb' | 'arrow'; life: number; targetId: number; weapon: WeaponId; explosive?: boolean; hitEnemyIds?: number[] };
type ExplosionEffect = Vec & { id: number; age: number; duration: number; radius?: number; color?: string; angle?: number; arc?: number };
type FloatingDamage = Vec & { id: number; amount: number; label?: string; color: '#ff4545' | '#ffffff' | '#d7b66e' | '#3f8f45' | '#9c8be8' | '#f5b82e' | '#4dff82'; scale: number; baseScale: number; anchorX: number; anchorY: number; slot: number; sortAmount: number; age: number; duration: number; playerTextKind?: 'damage' | 'healing' | 'proficiency-combat' | 'proficiency-survival'; comboCount?: number; comboKey?: string; offsetX?: number; offsetY?: number; pulseRemaining?: number };
type DyingEnemy = Enemy & { deathAge: number };
type CartState = DonkeyCartState;
type RefineryState = Vec & { woodDelivered: number; stoneDelivered: number; built: boolean; stoneStock: number; stoneBuffer: InventoryStack[]; woodStock: number; charcoalStock: number; charcoalCharges: number; outputInventory: InventoryStack[]; stonesProcessed: number; tinProduced: number };

export function normalizeRefineryFuelState<T extends { x: number; y: number; charcoalStock?: unknown; charcoalCharges?: unknown }>(refinery: T): T & { charcoalStock: number; charcoalCharges: number } {
  const charcoalStock = typeof refinery.charcoalStock === 'number' && Number.isFinite(refinery.charcoalStock)
    ? Math.max(0, Math.floor(refinery.charcoalStock)) : 0;
  const charcoalCharges = typeof refinery.charcoalCharges === 'number' && Number.isFinite(refinery.charcoalCharges)
    ? Math.min(CONFIG.refinery.charcoalCyclesPerUnit, Math.max(0, Math.floor(refinery.charcoalCharges))) : 0;
  return { ...refinery, charcoalStock, charcoalCharges };
}
type TecelariaState = Vec & { bronzeDelivered: number; woodDelivered: number; cottonDelivered: number; stoneDelivered: number; built: boolean; cottonBuffer: InventoryStack[]; hideBuffer: InventoryStack[]; productionQueue: Array<{ material: 'cotton' | 'hide'; itemId: string }>; outputInventory: InventoryStack[]; cottonProcessed: number; linenProduced: number; hideProcessed: number; refinedLeatherProduced: number };
export type GameSnapshot = {
  walkPhase: number;
  player: Vec & { hp: number; maxHp: number; level: number; xp: number; nextXp: number; moving: boolean; facingX: number; facingY: number };
  house: Vec & { woodDelivered: number; built: boolean; inventory: InventoryStack[] };
  campfire: Vec | null;
  campfireProduction: CampfireProductionState | null;
  refinery: RefineryState;
  tecelaria: TecelariaState;
  lake: Lake;
  fishing: boolean;
  fishingProgress: number;
  cart: CartState;
  enemies: Enemy[]; trees: Tree[]; jabuticabaTree: JabuticabaTree | null; christmasTree: ChristmasTree | null; jabuticabaDrops: JabuticabaDrop[]; rocks: Rock[]; cottonPlants: CottonPlant[]; vegetablePlants: VegetablePlant[]; woodDrops: WoodDrop[]; charcoalDrops: CharcoalDrop[]; stoneDrops: StoneDrop[]; cottonDrops: CottonDrop[]; vegetableDrops: VegetableDrop[]; linenDrops: LinenDrop[]; refinedLeatherDrops: RefinedLeatherDrop[]; bronzeDrops: BronzeDrop[]; wildlifeDrops: WildlifeDrop[]; coreDrops: CoreDrop[]; coinDrops: CoinDrop[]; discardedDrops: DiscardedDrop[]; inventory: InventoryStack[]; xpOrbs: Orb[]; healingOrbs: HealingOrb[]; shots: Shot[]; explosions: ExplosionEffect[]; floatingDamage: FloatingDamage[]; proficiencyActivity: Array<{ key: ProficiencyKey; level: number; progressRatio: number; isMaxLevel: boolean; remainingSeconds: number }>; dyingEnemies: DyingEnemy[]; wave: number; elapsed: number; dayNight: 'day' | 'night' | 'dawn'; phaseElapsed: number; nightNumber: number; startedAtNight: boolean;
  activeMeals: ActiveCookingMeal[];
  weapon: WeaponId; classId: ClassId; swordSwingAngle: number; swordSwingTimer: number; treeChopAngle: number; treeChopTimer: number; rockMineAngle: number; rockMineTimer: number; cottonHarvestAngle: number; cottonHarvestTimer: number; knifeSwingAngle: number; knifeSwingTimer: number; gatherX: number; gatherY: number; gatherDepth: number; showRange: boolean; cameraFull: boolean; dead: boolean; kills: number; wolvesKilled?: number; chickensKilled?: number;
};
export function getRefineryFuelKindFromState(
  refinery: Pick<GameSnapshot['refinery'], 'woodStock' | 'charcoalStock' | 'charcoalCharges'>,
): 'charcoal' | 'wood' | null {
  if (refinery.charcoalStock > 0 || refinery.charcoalCharges > 0) return 'charcoal';
  if (refinery.woodStock >= CONFIG.refinery.woodPerBatch) return 'wood';
  return null;
}

type InputState = { x: number; y: number };
type CampMachineBuildResult = { ok: true } | { ok: false; reason: 'nofire' | 'already' | 'resources' | 'outside' | 'blocked' };

export type PlayerRuntime = {
  attackTimer: number;
  combatLockTimer: number;
  weaponSide: 1 | -1;
  gatheringTimer: number;
  knifeHitTimer: number;
  stepSpeed: number;
  mageAttackCount: number;
  warriorAttackCount: number;
  archerHealArrowCount: number;
  healthTransitionRemaining: number;
  healthTransitionRate: number;
  enemyDamageTimer: number;
  druidBasicHitCount: number;
  druidKillsSinceOrb: number;
  druidOrbHealTimer: number;
  druidBlessingRemaining: number;
  druidBlessingSpeedBonus: number;
  druidBlessingDamageReduction: number;
  druidContagionTimer: number;
  dailyMealHealed: number;
  input: InputState;
  keys: Set<string>;
};

function createPlayerRuntime(): PlayerRuntime {
  return {
    attackTimer: 0,
    combatLockTimer: 0,
    weaponSide: 1,
    gatheringTimer: 0,
    knifeHitTimer: 0,
    stepSpeed: 0,
    mageAttackCount: 0,
    warriorAttackCount: 0,
    archerHealArrowCount: 0,
    healthTransitionRemaining: 0,
    healthTransitionRate: 0,
    enemyDamageTimer: 0,
    druidBasicHitCount: 0,
    druidKillsSinceOrb: 0,
    druidOrbHealTimer: 0,
    druidBlessingRemaining: 0,
    druidBlessingSpeedBonus: 0,
    druidBlessingDamageReduction: 0,
    druidContagionTimer: 0,
    dailyMealHealed: 0,
    input: { x: 0, y: 0 },
    keys: new Set<string>(),
  };
}

export type PlayerEntity = {
  id: string;
  classId: ClassId;
  weapon: WeaponId;
  dead: boolean;
  bag: InventoryStack[];
  readonly pub: GameSnapshot['player'];
  readonly runtime: PlayerRuntime;
  setClass(classId: ClassId): void;
  setKey(key: string, down: boolean): void;
  setMove(x: number, y: number): void;
};

class PrimaryPlayerView implements PlayerEntity {
  readonly id = 'local';

  constructor(
    private readonly getState: () => GameSnapshot,
    readonly runtime: PlayerRuntime,
    private readonly onChange: () => void,
    private readonly getPointsPerLevel: () => number,
    private readonly getEquipmentHealthBonus: (classId: ClassId) => number,
    private readonly setAppliedEquipmentHealth: (value: number) => void,
    private readonly applyHealing: (amount: number, source: HealingSource) => number,
  ) {}

  get classId(): ClassId { return this.getState().classId; }
  set classId(value: ClassId) { this.getState().classId = value; }

  get weapon(): WeaponId { return this.getState().weapon; }
  set weapon(value: WeaponId) { this.getState().weapon = value; }

  get dead(): boolean { return this.getState().dead; }
  set dead(value: boolean) { this.getState().dead = value; }

  get bag(): InventoryStack[] { return this.getState().inventory; }
  set bag(value: InventoryStack[]) { this.getState().inventory = value; }

  get pub(): GameSnapshot['player'] { return this.getState().player; }

  setClass(classId: ClassId) {
    const state = this.getState();
    if (state.dead) return;

    const changed = state.classId !== classId;
    if (changed) {
      // Evita que projéteis da classe anterior contem como acertos básicos da nova classe.
      state.shots = [];
      this.runtime.mageAttackCount = 0;
      this.runtime.warriorAttackCount = 0;
      this.runtime.archerHealArrowCount = 0;

      const player = state.player;
      let classMaxHp = CONFIG.attributes.classStartHealth[classId];
      for (let level = 1; level <= player.level; level++) {
        classMaxHp += getAttributeEffectPerLevel(classId, level, 'vida', this.getPointsPerLevel());
      }
      const equipmentHealth = this.getEquipmentHealthBonus(classId);
      classMaxHp += equipmentHealth;
      this.setAppliedEquipmentHealth(equipmentHealth);
      const previousMaxHp = Math.max(1, player.maxHp);
      const pendingHealth = this.runtime.healthTransitionRemaining;
      const effectiveHp = Math.max(0, Math.min(previousMaxHp, player.hp + pendingHealth));
      const healthRatio = effectiveHp / previousMaxHp;
      this.runtime.healthTransitionRemaining = 0;
      this.runtime.healthTransitionRate = 0;
      player.maxHp = classMaxHp;
      // Toda a vida acompanha a mesma porcentagem, inclusive HP recebido por cura.
      // A regra vale também no nível 0: trocar de classe nunca cura nem causa dano.
      player.hp = Math.max(0, Math.min(classMaxHp, healthRatio * classMaxHp));
    }
    if (changed && classId === 'druida') {
      // Voltar ao Druida encerra qualquer bênção ainda ativa.
      this.runtime.druidBlessingRemaining = 0;
      this.runtime.druidBlessingSpeedBonus = 0;
      this.runtime.druidBlessingDamageReduction = 0;
    } else if (changed && state.classId === 'druida' && classId !== 'druida') {
      const orbCount = Math.min(state.healingOrbs.length, CONFIG.druidHeal.maxOrbs);
      if (orbCount > 0) {
        this.applyHealing(state.player.maxHp * CONFIG.druidBlessing.healPerOrb * orbCount, 'druid-blessing');
        this.runtime.druidBlessingRemaining = CONFIG.druidBlessing.duration;
        this.runtime.druidBlessingSpeedBonus = CONFIG.druidBlessing.speedPerOrb[classId as Exclude<ClassId, 'druida'>] * orbCount;
        this.runtime.druidBlessingDamageReduction = classId === 'guerreiro'
          ? CONFIG.druidBlessing.damageReductionPerOrb * orbCount
          : 0;
      }
    }

    state.classId = classId;

    // A classe selecionada define a arma; não existe troca independente de arma.
    const classWeapon: Record<ClassId, WeaponId> = {
      guerreiro: 'espada',
      mago: 'cajado',
      arqueiro: 'arco',
      druida: 'bastao',
    };
    state.weapon = classWeapon[classId];

    // Habilidades exclusivas do Druida nunca sobrevivem ao sair da classe.
    if (classId !== 'druida') {
      this.runtime.druidBasicHitCount = 0;
      this.runtime.druidKillsSinceOrb = 0;
      this.runtime.druidOrbHealTimer = 0;
      state.healingOrbs = [];
    } else if (changed) {
      this.runtime.druidBasicHitCount = 0;
      this.runtime.druidKillsSinceOrb = 0;
      this.runtime.druidOrbHealTimer = 0;
    }

    // Publica classe, arma e habilidades juntas como um único estado coerente.
    this.onChange();
  }

  setKey(key: string, down: boolean) {
    if (this.dead) return;
    const normalizedKey = key.toLowerCase();
    if (down) this.runtime.keys.add(normalizedKey);
    else this.runtime.keys.delete(normalizedKey);
  }

  setMove(x: number, y: number) {
    if (this.dead) return;
    this.runtime.input = { x, y };
    const magnitude = Math.hypot(x, y);
    if (magnitude > 0.12) {
      this.pub.facingX = x / magnitude;
      this.pub.facingY = y / magnitude;
    }
  }
}

export type GameEngineOptions = {
  /** Seed emitida pelo servidor para reproduzir a mesma sequência pseudoaleatória. */
  seed?: number;
  /** Nível geral da conta aplicado aos ganhos de atributo por nível de classe. */
  accountLevel?: number;
  /** Desativa APIs de animação/desenho para execução em ambiente sem navegador. */
  headless?: boolean;
  /** Estado inicial da casa fornecido pelo chamador em simulações sem navegador. */
  houseInventory?: InventoryStack[];
  /** Integração opcional com a coordenação Duo; ausente no Solo. */
  cooperative?: {
    /** Alvo individual definido externamente para cada noite. */
    hordeTargetForNight?: (nightNumber: number) => number;
    /** Mantém a noite escura após limpar a horda até liberação externa. */
    waitForNightRelease?: boolean;
    /** Emite uma única notificação quando a horda local é limpa e entra em espera. */
    onNightComplete?: (nightNumber: number) => void;
    /** Multiplicador dos atributos dos slimes, capturado uma vez no início de cada noite. */
    enemyAttributeMultiplierForNight?: (nightNumber: number) => number;
  };
};

function normalizeSimulationSeed(seed?: number): number {
  if (seed === undefined) return (Math.floor(Math.random() * 0x1_0000_0000) >>> 0) || 0x6d2b79f5;
  return (Math.floor(seed) >>> 0) || 0x6d2b79f5;
}

const FLOATING_TEXT_SLOT_SCALES = [1, 0.8, 0.68, 0.6, 0.55] as const;

export class GameEngine {
  private authorizedHouseWithdrawals: Record<string, number> = {};
  readonly world = CONFIG.map.size;
  state: GameSnapshot;
  readonly players: PlayerEntity[];
  onSound?: (event: SoundEvent) => void;
  onDiagnostic?: (type: string, elapsedSeconds: number) => void;
  /** Emite somente eventos de proficiência já validados pelo motor. */
  onProficiencyEvent?: (event: ProficiencyEvent) => void;
  private local: PlayerRuntime = createPlayerRuntime();
  private pendingHealingLabelAmount = 0;
  private healingLabelElapsed = 0;
  /** Mira manual local ao dispositivo; nunca faz parte do snapshot nem da persistência. */
  private aim: AimVector | null = null;
  private classUsage: MatchClassUsage = createEmptyClassUsage();
  private accountLevel = 0;
  private jabuticabaSunsetChecked = false;
  private christmasTreeHitHandler?: (nightNumber: number) => boolean;
  private christmasMinNight = CHRISTMAS_MIN_NIGHT;
  private nextId = 1;
  private floatingDamageBatch: FloatingDamage[] = new Array(CONFIG.floatingText.maxActive);
  private floatingDamageBatchCount = 0;
  private enemyFloatingDamageBatch: FloatingDamage[] = new Array(5);
  private enemyFloatingDamageHitCounts: number[] = [0, 0, 0, 0, 0];
  private enemyFloatingDamageBatchCount = 0;
  private enemyFloatingDamageHitCount = 0;
  private updatingFloatingDamage = false;
  private hordeTarget = 0;
  private hordeSpawned = 0;
  private hordeScheduled = 0;
  private phase: 'day' | 'night' | 'dawn' = 'day';
  private phaseElapsed = 0;
  private nightInvocationRemainingSeconds = 0;
  private nightInvocationDurationSeconds = 10;
  private nightInvocationStartPhaseElapsed = 0;
  private duskSignaled = false;
  private nightNumber = 0;
  private nightInvocationsCount = 0;
  private lastNightInvocationNightNumber = -1;
  private separationHostilesBuffer: Enemy[] = [];
  private separationGrid = new Map<number, Enemy[]>();
  private separationGridCells: Enemy[][] = [];
  /** Buffers reutilizados para a consulta de desvio de cada slime no passo atual. */
  private readonly enemySteeringObstacleBuffer: Array<Vec & { radius: number }> = [];
  private readonly enemySteeringObstacleSeen = new Set<Vec & { radius: number }>();
  private perfDiagnosticsEnabled = false;
  private perfDiagnostics = {
    moveEnemiesMs: 0, moveEnemiesCalls: 0, separateEnemiesMs: 0, separateCalls: 0,
    hostileCountTotal: 0, hostileCountMax: 0, candidatePairs: 0, overlapPairs: 0,
    pushes: 0, iterations: 0, maxCellOccupancy: 0,
  };
  private treeSpawnCountdown = 0;
  private rockSpawnCountdown = 0;
  private cottonSpawnCountdown = 0;
  private vegetableSpawnCountdown = 0;
  private chickenSpawnCountdown = 0;
  private wolfSpawnCountdown = 0;
  private nextRockClusterId = 1;
  private elapsed = 0;
  private growthTickAccumulator = 0;
  private growthRevision = 0;
  private resourceGrowthQueue = new ResourceGrowthQueue();
  private growthResourceById = new Map<number, Tree | CottonPlant | VegetablePlant | Rock>();
  private campSlotObstructionRevision = 0;
  private campSlotStaticBlockedCache = new Map<'bau' | 'refinery' | 'tecelaria', { revision: number; blocked: boolean }>();
  private inventoryResourceTotalsCache: { bag: InventoryStack[]; cart: InventoryStack[]; totals: Map<string, number> } | null = null;
  private lastTime = 0;
  private animation = 0;
  private paused = false;
  private exitFrozenForAbandon = false;
  private refineryProcessTimer = 0;
  private refineryCartAutomation = false;
  private refineryCartAutomationWaitingForSpace = false;
  private pendingRefineryAutomationOutputs: InventoryStack[] | null = null;
  private refineryAutomationInputBudget = new Map<string, number>();
  private refineryAutomationBufferedStone = new Map<string, number>();
  private tecelariaProcessTimer = 0;
  private tecelariaCartAutomation = false;
  private tecelariaCartAutomationWaitingForSpace = false;
  private pendingTecelariaAutomationOutputs: InventoryStack[] | null = null;
  private tecelariaAutomationInputBudget = new Map<string, number>();
  private tecelariaAutomationBufferedInputs = new Map<string, number>();
  private productionMilestoneProgress = { refineryStones: 0, tecelariaCotton: 0, tecelariaHide: 0, campfireWood: 0 };
  private tecelariaHideProcessTimer = 0;
  private campfireCartAutomation = false;
  private campfireCartProductionMode = false;
  private campfireAutomationOutputReserve = new Map<string, number>();
  private randomState: number;
  private headless: boolean;
  private cooperativeOptions: GameEngineOptions['cooperative'];
  private equippedWeapon: EquippedWeapon | null = null;
  private equippedArmors: Partial<Record<ArmorPiece, CraftedArmor>> = {};
  private equippedAccessories: Partial<Record<AccessoryType, CraftedAccessory>> = {};
  private armorBonusCache: { classId: ClassId; bonuses: ArmorBonuses } | null = null;
  private appliedEquipmentHealth = 0;
  private waitingForCooperativeNightRelease = false;
  private nightEnemyAttributeMultiplier = 1;
  /** Telemetria acumulada de testes; não integra snapshot nem renderização. */
  ghostSlimeEntriesForTests = 0;
  private pendingRockRemovalId: number | null = null;
  private lakeCollisionCircles: LakeCircle[] = [];
  private lakeAvoidanceCircles: LakeCircle[] = [];
  private fishingTimer = 0;
  private donkeySpeed = 0;
  private donkeyMovingUntil = 0;
  /** Estado transitório: chamado não é serializado no snapshot nem no servidor. */
  private donkeyCalled = false;
  private donkeyCallCooldownUntil = 0;
  private donkeyNeighAt: number | null = null;
  private donkeyWorkNeighAt: number | null = null;
  private donkeyAvoidSide: 1 | -1 = 1;
  private donkeyAvoidTimer = 0;
  private donkeyDetourSide: 1 | -1 | null = null;
  private donkeyProgressSamples: Array<{ time: number; progress: number }> = [];
  private donkeyGhostBestDistance = 0;
  private donkeyGhostStuckElapsed = 0;
  private donkeyGhostMode = false;
  /** Telemetria exclusiva dos testes, fora do snapshot/renderização. */
  ghostDonkeyEntriesForTests = 0;
  get donkeyGhostModeForTests() { return this.donkeyGhostMode; }
  private donkeyStalled = false;
  private donkeyStallDistance = 0;
  private donkeyClock = 0;
  private cartProficiencyDistanceRemainder = 0;
  private cartProficiencyTotal = 0;
  private cartProficiencyLevel = 0;
  private proficiencyTotals: Partial<Record<ProficiencyKey, number>> = {};
  private weaponKillProficiencyRemainders: Partial<Record<WeaponId, number>> = {};
  private proficiencyBaselines: Partial<Record<ProficiencyKey, ProficiencyProgressionBaseline>> = {};
  permanentCamp: { bau: boolean; refinery: boolean; tecelaria: boolean } = { bau: false, refinery: false, tecelaria: false };
  seed: number;

  constructor(private onUpdate: (state: GameSnapshot) => void, options: GameEngineOptions = {}) {
    this.cooperativeOptions = options.cooperative;
    this.accountLevel = Math.max(0, Math.floor(options.accountLevel ?? 0));
    this.seed = normalizeSimulationSeed(options.seed);
    this.randomState = this.seed;
    this.headless = options.headless ?? false;
    this.state = this.freshState();
    this.players = [new PrimaryPlayerView(
      () => this.state,
      this.local,
      () => this.emit(),
      () => this.pointsPerLevel(),
      classId => this.getEquipmentHealthBonus(classId),
      value => { this.appliedEquipmentHealth = value; },
      (amount, source) => this.healPlayer(amount, source),
    )];
    this.state.house.inventory = options.houseInventory?.map(item => ({ ...item })) ?? readHouseStorage();
    this.initializeDayNight();
    this.placeHouse();
    this.placeCart();
    this.placeRefinery();
    this.placeTecelaria();
    this.placeLake();
    this.spawnInitialTrees();
    this.treeSpawnCountdown = CONFIG.trees.spawnInterval;
    this.spawnInitialRocks();
    this.rockSpawnCountdown = this.rockSpawnDuration();
    this.spawnInitialCottonPlants();
    this.cottonSpawnCountdown = CONFIG.cotton.spawnInterval;
    this.spawnInitialVegetables();
    this.vegetableSpawnCountdown = CONFIG.vegetables.spawnInterval;
    this.spawnInitialWildlife();
    this.chickenSpawnCountdown = CONFIG.wildlife.chickens.spawnInterval;
    this.wolfSpawnCountdown = CONFIG.wildlife.wolves.spawnInterval;

  }

  get primaryPlayer(): PlayerEntity { return this.players[0]; }

  getClassUsage(): MatchClassUsage {
    return {
      guerreiro: { ...this.classUsage.guerreiro },
      mago: { ...this.classUsage.mago },
      arqueiro: { ...this.classUsage.arqueiro },
      druida: { ...this.classUsage.druida },
    };
  }

  private recordProficiency(key: ProficiencyKey, amount = 1): void {
    if (!Number.isSafeInteger(amount) || amount <= 0) return;
    const current = key === 'carroca_distancia' ? this.cartProficiencyTotal : (this.proficiencyTotals[key] ?? 0);
    const next = current + amount;
    if (Number.isSafeInteger(next)) {
      this.proficiencyTotals[key] = next;
      if (key === 'carroca_distancia') {
        this.cartProficiencyTotal = next;
        this.cartProficiencyLevel = getProficiencyProgression(key, next, this.proficiencyBaselines[key]).level;
      }
    }
    if (key === 'machado_madeira' || key === 'picareta' || key === 'faca_esfolar'
      || key === 'vara_pesca' || key === 'foice_mao') this.addProficiencyCombo('survival', key);
    try {
      this.onProficiencyEvent?.({ key, amount });
    } catch {
      // Uma falha na integração de proficiências não pode interromper a partida.
    }
  }

  private recordWeaponKillProficiency(weapon: WeaponId): void {
    const keyByWeapon: Record<WeaponId, ProficiencyKey> = {
      espada: 'espada',
      arco: 'arco',
      cajado: 'cajado',
      bastao: 'bastao_natureza',
    };
    const accumulated = (this.weaponKillProficiencyRemainders[weapon] ?? 0) + KILL_PROFICIENCY_POINTS;
    const wholePoints = Math.floor(accumulated + 1e-9);
    this.weaponKillProficiencyRemainders[weapon] = Math.max(0, accumulated - wholePoints);
    if (wholePoints > 0) {
      const proficiencyKey = keyByWeapon[weapon];
      this.recordProficiency(proficiencyKey, wholePoints);
      this.updateProficiencyActivity(proficiencyKey);
    }
  }

  private recordCartProficiencyDistance(distance: number): void {
    this.normalizeCartInventoryState();
    const cartLoad = this.state.cart.inventory.reduce((total, stack) => total + stack.quantity, 0);
    if (cartLoad <= 0) {
      this.cartProficiencyDistanceRemainder = 0;
      return;
    }
    if (!Number.isFinite(distance) || distance <= 0) return;
    this.cartProficiencyDistanceRemainder += distance;
    const wholePoints = Math.floor((this.cartProficiencyDistanceRemainder + 1e-6) / 280);
    if (wholePoints <= 0) return;
    this.cartProficiencyDistanceRemainder = Math.max(0, this.cartProficiencyDistanceRemainder - wholePoints * 280);
    this.recordProficiency('carroca_distancia', wholePoints);
  }

  /** Retorna o progresso atual da proficiência para a interface da partida. */
  getProficiencyProgress(key: ProficiencyKey) {
    const total = key === 'carroca_distancia' ? this.cartProficiencyTotal : (this.proficiencyTotals[key] ?? 0);
    return getProficiencyProgression(key, total, this.proficiencyBaselines[key]);
  }

  /** Define um acumulado inicial validado; dados inválidos são ignorados. */
  setProficiencyTotal(
    key: ProficiencyKey,
    total: number,
    baseline?: ProficiencyProgressionBaseline,
  ): void {
    if (!['espada', 'arco', 'cajado', 'bastao_natureza', 'golpes_recebidos',
      'machado_madeira', 'picareta', 'faca_esfolar', 'vara_pesca', 'foice_mao', 'carroca_distancia'].includes(key)
      || !Number.isSafeInteger(total) || total < 0) return;
    this.proficiencyTotals[key] = total;
    if (baseline) this.proficiencyBaselines[key] = baseline;
    else delete this.proficiencyBaselines[key];
    if (key === 'carroca_distancia') {
      this.cartProficiencyTotal = total;
      this.cartProficiencyLevel = getProficiencyProgression(key, total, baseline).level;
    }
  }

  /** Compatibilidade com os chamadores existentes da proficiência da carroça. */
  setCartProficiencyTotal(total: number, baseline?: ProficiencyProgressionBaseline): void {
    this.setProficiencyTotal('carroca_distancia', total, baseline);
  }

  /** accountLevel agora representa jabuticabas consumidas na conta. */
  setAccountLevel(level: number): void { this.accountLevel = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0; this.emit(); }
  private pointsPerLevel(): number { return getAccountPointsPerLevel(this.accountLevel); }

  /** Configura uma nova partida cooperativa neste motor local, antes de restart(). */
  configureCooperativeMatch(seed: number, cooperative: NonNullable<GameEngineOptions['cooperative']>): void {
    if (!Number.isSafeInteger(seed) || seed < 1) {
      throw new RangeError('A seed individual recebida do servidor é inválida.');
    }
    this.authorizedHouseWithdrawals = {};
    this.donkeyCalled = false;
    this.donkeyCallCooldownUntil = 0;
    this.donkeyNeighAt = null;
    this.seed = normalizeSimulationSeed(seed);
    this.randomState = this.seed;
    this.cooperativeOptions = cooperative;
  }

  /** Remove opções cooperativas ao iniciar uma nova partida Solo. */
  configureSoloMatch(): void {
    this.authorizedHouseWithdrawals = {};
    this.donkeyCalled = false;
    this.donkeyCallCooldownUntil = 0;
    this.donkeyNeighAt = null;
    this.cooperativeOptions = undefined;
    this.waitingForCooperativeNightRelease = false;
    this.nightInvocationRemainingSeconds = 0;
    this.appliedEquipmentHealth = this.getEquipmentHealthBonus();
  }

  /** Indica que a horda local terminou e o avanço aguarda a coordenação Duo. */
  get isWaitingForCooperativeNight(): boolean {
    return this.waitingForCooperativeNightRelease;
  }

  get nightInvocations(): number {
    return this.nightInvocationsCount;
  }

  get isNightInvocationPending(): boolean {
    return this.nightInvocationRemainingSeconds > 0;
  }

  get isCampfireWorking(): boolean {
    return !!this.state.campfireProduction || this.campfireCartProductionMode;
  }

  getDayElapsedForInvocation(): number {
    return this.phaseElapsed;
  }

  canInvokeNight(itemKind: 'charcoal' | 'wood', quantity: number): boolean {
    if (this.state.dead || !this.state.campfire || !this.state.house.built
      || !this.state.refinery.built || !this.state.tecelaria.built || this.phase !== 'day'
      || this.phaseElapsed < 0 || this.phaseElapsed > 30
      || this.state.campfireProduction || this.campfireCartProductionMode
      || this.nightInvocationRemainingSeconds > 0
      || this.lastNightInvocationNightNumber === this.nightNumber + 1
      || !Number.isSafeInteger(quantity) || quantity < 1) return false;
    const available = this.state.inventory.reduce((total, item) =>
      total + (getBaseItemId(item.itemId) === itemKind ? item.quantity : 0), 0);
    return available >= quantity;
  }

  consumeNightInvocationCost(itemKind: 'charcoal' | 'wood', quantity: number): boolean {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return false;
    const available = this.state.inventory.reduce((total, item) =>
      total + (getBaseItemId(item.itemId) === itemKind ? item.quantity : 0), 0);
    if (available < quantity) return false;
    let remaining = quantity;
    const nextInventory: InventoryStack[] = [];
    for (const item of this.state.inventory) {
      if (remaining > 0 && getBaseItemId(item.itemId) === itemKind) {
        const consumed = Math.min(item.quantity, remaining);
        remaining -= consumed;
        if (item.quantity > consumed) nextInventory.push({ ...item, quantity: item.quantity - consumed });
      } else {
        nextInventory.push(item);
      }
    }
    this.state.inventory = nextInventory;
    this.emit();
    return true;
  }

  invokeNight(itemKind: 'charcoal' | 'wood', quantity: number): boolean {
    if (!this.canInvokeNight(itemKind, quantity) || !this.consumeNightInvocationCost(itemKind, quantity)) return false;
    this.lastNightInvocationNightNumber = this.nightNumber + 1;
    this.nightInvocationsCount += 1;
    this.startNightInvocationCountdown(10, this.phaseElapsed);
    this.emit();
    return true;
  }

  /** Aplica a contagem autorizada pelo servidor nos dois clientes Duo. */
  startNightInvocationFromServer(remainingSeconds: number, dayElapsed: number): boolean {
    if (this.state.dead || !Number.isFinite(remainingSeconds) || remainingSeconds < 0
      || !Number.isFinite(dayElapsed) || dayElapsed < 0 || dayElapsed > 30) return false;
    if (this.nightInvocationRemainingSeconds > 0) {
      // Reconsultas do servidor só podem adiantar a contagem local, nunca atrasá-la.
      this.nightInvocationRemainingSeconds = Math.min(
        this.nightInvocationRemainingSeconds,
        Math.max(0, remainingSeconds),
      );
      this.nightInvocationStartPhaseElapsed = dayElapsed;
      this.state.phaseElapsed = dayElapsed;
      if (this.nightInvocationRemainingSeconds <= 1e-9) this.finishNightInvocation();
      this.emit();
      return true;
    }
    this.phase = 'day';
    this.phaseElapsed = dayElapsed;
    this.state.dayNight = 'day';
    this.state.phaseElapsed = dayElapsed;
    this.startNightInvocationCountdown(remainingSeconds, dayElapsed);
    if (this.nightInvocationRemainingSeconds <= 1e-9) this.finishNightInvocation();
    this.emit();
    return true;
  }

  private startNightInvocationCountdown(remainingSeconds: number, dayElapsed: number): void {
    this.nightInvocationDurationSeconds = 10;
    this.nightInvocationRemainingSeconds = Math.min(10, Math.max(0, remainingSeconds));
    this.nightInvocationStartPhaseElapsed = dayElapsed;
    // Mantém uma jabuticabeira já existente; cancela apenas o nascimento deste ciclo.
    this.jabuticabaSunsetChecked = true;
  }

  private finishNightInvocation(): void {
    this.nightInvocationRemainingSeconds = 0;
    this.phase = 'night';
    this.phaseElapsed = 0;
    this.state.dayNight = 'night';
    this.state.phaseElapsed = 0;
    this.duskSignaled = false;
    this.onDiagnostic?.('night', this.elapsed);
    this.onDiagnostic?.('beginNight', this.elapsed);
    this.beginNight();
  }

  /** Libera o amanhecer depois da confirmação externa dos dois mundos. */
  releaseCooperativeNight(): boolean {
    if (!this.waitingForCooperativeNightRelease || this.phase !== 'night') return false;
    this.waitingForCooperativeNightRelease = false;
    this.phase = 'dawn';
    this.phaseElapsed = 0;
    this.duskSignaled = false;
    this.jabuticabaSunsetChecked = false;
    this.emit();
    return true;
  }

  activateCookingMeal(meal: CookingMeal): boolean {
    if (this.state.dead || !this.state.house.built || !meal || (meal.slot !== 'quick' && meal.slot !== 'pan') || this.state.activeMeals.some(active => active.slot === meal.slot)) return false;
    const currentMeal = normalizeCookingMealEffects(meal);
    const active: ActiveCookingMeal = { ...currentMeal, effects: { ...currentMeal.effects }, ingredients: currentMeal.ingredients.map(item => ({ ...item })), remainingSeconds: currentMeal.durationSeconds ?? COOKING_DURATION_SECONDS };
    this.state.activeMeals = [...this.state.activeMeals, active];
    this.emit();
    return true;
  }

  activateStartingMeals(meals: CookingMeal[]): CookingMeal[] {
    if (this.state.dead || !Array.isArray(meals)) return [];
    const occupiedSlots = new Set(this.state.activeMeals.map(meal => meal.slot));
    const activated: CookingMeal[] = [];
    for (const meal of meals) {
      if (!meal || (meal.slot !== 'quick' && meal.slot !== 'pan') || occupiedSlots.has(meal.slot)) continue;
      const currentMeal = normalizeCookingMealEffects(meal);
      const active: ActiveCookingMeal = {
        ...currentMeal,
        effects: { ...currentMeal.effects },
        ingredients: currentMeal.ingredients.map(item => ({ ...item })),
        remainingSeconds: currentMeal.durationSeconds ?? COOKING_DURATION_SECONDS,
      };
      this.state.activeMeals = [...this.state.activeMeals, active];
      activated.push(currentMeal);
      occupiedSlots.add(meal.slot);
    }
    if (activated.length) this.emit();
    return activated;
  }

  private cookingBaseBonuses() {
    const bonuses: Record<'forca' | 'destreza' | 'inteligencia' | 'velocidadeAtaque' | 'velocidadeMovimento' | 'velocidadeColeta' | 'bonusDano', number> = {
      forca: 0, destreza: 0, inteligencia: 0, velocidadeAtaque: 0, velocidadeMovimento: 0, velocidadeColeta: 0, bonusDano: 0,
    };
    for (const meal of this.state.activeMeals) {
      for (const key of Object.keys(bonuses) as Array<keyof typeof bonuses>) {
        bonuses[key] = Math.max(bonuses[key], meal.effects[key] ?? 0);
      }
    }
    return bonuses;
  }

  private getActiveEquippedWeapon(): EquippedWeapon | null {
    const weapon = this.equippedWeapon;
    return weapon && WEAPON_CLASS_BY_MODEL[weapon.model] === this.state.classId ? weapon : null;
  }

  private getWeaponBaseDamage(): number {
    return estimateWeaponBaseDamage(this.state.weapon, this.getActiveEquippedWeapon());
  }

  private getAccessoryAttributeBonuses(classId: ClassId = this.state.classId): AttributeBaseBonuses {
    const bonuses: AttributeBaseBonuses = {};
    for (const type of ACCESSORY_SLOT_ORDER) {
      const accessory = this.equippedAccessories[type];
      if (!accessory) continue;
      for (const attribute of accessory.attributes) {
        const key = attribute.key === 'mobilidade' ? 'velocidadeMovimento' : attribute.key;
        if (ATTRIBUTE_USAGE[classId][key] <= 0) continue;
        bonuses[key] = (bonuses[key] ?? 0) + accessoryEffectiveValue(accessory, attribute.value);
      }
    }
    return bonuses;
  }

  private getEquipmentHealthBonus(classId: ClassId = this.state.classId): number {
    return (this.getArmorBonuses(classId)?.vida ?? 0) + (this.getAccessoryAttributeBonuses(classId).vida ?? 0);
  }

  private getWeaponAttributeBonuses(): AttributeBaseBonuses {
    const weapon = this.getActiveEquippedWeapon();
    const bonuses: AttributeBaseBonuses = this.getAccessoryAttributeBonuses();
    if (!weapon) return bonuses;
    const activeAttributes = WEAPON_ACTIVE_ATTRIBUTES[weapon.model];
    for (const attribute of weapon.attributes) {
      if (!activeAttributes.includes(attribute.key) || ATTRIBUTE_USAGE[this.state.classId][attribute.key] <= 0) continue;
      bonuses[attribute.key] = (bonuses[attribute.key] ?? 0) + attribute.value * WEAPON_CORE_POINTS_PER_VALUE;
    }
    return bonuses;
  }

  private getCombatDamageProficiencyMultiplier(): number {
    const proficiencyByClass: Record<ClassId, ProficiencyKey> = {
      guerreiro: 'espada',
      mago: 'cajado',
      arqueiro: 'arco',
      druida: 'bastao_natureza',
    };
    return 1 + this.getProficiencyLevel(proficiencyByClass[this.state.classId]) / 100;
  }

  private getCookingDamageMultiplier() {
    const bonuses = this.cookingBaseBonuses();
    const baseDamageBonus = (['forca', 'inteligencia', 'destreza'] as const)
      .reduce((sum, attribute) => sum + ATTRIBUTE_USAGE[this.state.classId][attribute] * bonuses[attribute], 0);
    const weaponMultiplier = getWeaponDamageMultiplier(
      this.state.weapon,
      this.getActiveEquippedWeapon(),
      this.state.player.level,
      this.pointsPerLevel(),
      this.getAccessoryAttributeBonuses(),
    );
    const baseDamage = this.getWeaponBaseDamage();
    const flatDamageBonus = bonuses.bonusDano;
    return weaponMultiplier
      * (1 + baseDamageBonus / 100)
      * this.getCombatDamageProficiencyMultiplier()
      + (baseDamage > 0 ? flatDamageBonus / baseDamage : 0);
  }

  setEquippedWeapon(weapon: EquippedWeapon | null): void {
    if (weapon === null) {
      this.equippedWeapon = null;
      return;
    }
    const models: readonly WeaponModel[] = ['espada', 'arco', 'cajado', 'bastao'];
    const attributeKeys = ['forca', 'inteligencia', 'destreza', 'velocidadeAtaque', 'vida', 'armadura', 'resistenciaMagica', 'velocidadeMovimento', 'esquiva'] as const;
    if (!models.includes(weapon.model) || typeof weapon.damage !== 'number' || !Number.isFinite(weapon.damage)
      || weapon.damage <= 0 || !Array.isArray(weapon.attributes)
      || !weapon.attributes.every(attribute => !!attribute && typeof attribute === 'object'
        && attributeKeys.includes(attribute.key as typeof attributeKeys[number])
        && Number.isFinite(attribute.value) && attribute.value >= 0)) {
      this.equippedWeapon = null;
      return;
    }
    this.equippedWeapon = { model: weapon.model, damage: weapon.damage, attributes: weapon.attributes.map(attribute => ({ ...attribute })) };
    // A compatibilidade é consultada novamente pelo getter após qualquer troca de classe.
    this.getActiveEquippedWeapon();
  }

  private getArmorBonuses(classId: ClassId = this.state.classId): ArmorBonuses | null {
    if (!CONFIG.rulesV2.enabled || !ARMOR_PIECE_ORDER.some(piece => Boolean(this.equippedArmors[piece]))) return null;
    if (this.armorBonusCache?.classId === classId) return this.armorBonusCache.bonuses;
    const bonuses = computeArmorBonuses(this.equippedArmors, classId);
    this.armorBonusCache = { classId, bonuses };
    return bonuses;
  }

  private adjustEquipmentHealthMaximum(healthDelta: number): void {
    if (!Number.isFinite(healthDelta) || healthDelta === 0) return;
    const player = this.state.player;
    player.maxHp = Math.max(1, player.maxHp + healthDelta);
    if (healthDelta > 0) {
      player.hp = Math.min(player.maxHp, player.hp + healthDelta);
    } else {
      player.hp = Math.max(0, Math.min(player.hp, player.maxHp));
    }
    this.local.healthTransitionRemaining = 0;
    this.local.healthTransitionRate = 0;
  }

  setEquippedArmors(armors: Partial<Record<ArmorPiece, CraftedArmor>>): void {
    const valid: Partial<Record<ArmorPiece, CraftedArmor>> = {};
    for (const piece of ARMOR_PIECE_ORDER) {
      const armor = armors?.[piece];
      if (!armor || typeof armor.id !== 'string' || !armor.id.trim() || armor.piece !== piece
        || !Array.isArray(armor.attributes)
        || !armor.attributes.every(attribute => !!attribute && typeof attribute.key === 'string' && Number.isFinite(attribute.value))
        || !Number.isFinite(armor.liningValue)) continue;
      valid[piece] = { ...armor, attributes: armor.attributes.map(attribute => ({ ...attribute })) };
    }
    this.equippedArmors = valid;
    this.armorBonusCache = null;
    const nextEquipmentHealth = this.getEquipmentHealthBonus();
    const healthIncrease = nextEquipmentHealth - this.appliedEquipmentHealth;
    if (healthIncrease !== 0) {
      this.adjustEquipmentHealthMaximum(healthIncrease);
    }
    this.appliedEquipmentHealth = nextEquipmentHealth;
  }

  setEquippedAccessories(accessories: Partial<Record<AccessoryType, CraftedAccessory>>): void {
    const valid: Partial<Record<AccessoryType, CraftedAccessory>> = {};
    const allowedKeys = ['forca', 'inteligencia', 'destreza', 'vida', 'armadura', 'mobilidade', 'esquiva'] as const;
    for (const type of ACCESSORY_SLOT_ORDER) {
      const accessory = accessories?.[type];
      if (!accessory || typeof accessory.id !== 'string' || !accessory.id.trim() || accessory.type !== type
        || !Array.isArray(accessory.attributes)
        || !accessory.attributes.every(attribute => !!attribute && allowedKeys.includes(attribute.key as typeof allowedKeys[number])
          && Number.isFinite(attribute.value) && attribute.value > 0)) continue;
      valid[type] = { ...accessory, attributes: accessory.attributes.map(attribute => ({ ...attribute })) };
    }
    this.equippedAccessories = valid;
    const nextEquipmentHealth = this.getEquipmentHealthBonus();
    const healthIncrease = nextEquipmentHealth - this.appliedEquipmentHealth;
    if (healthIncrease !== 0) {
      this.adjustEquipmentHealthMaximum(healthIncrease);
    }
    this.appliedEquipmentHealth = nextEquipmentHealth;
  }

  setPermanentCamp(progress: { bau: boolean; refinery: boolean; tecelaria: boolean }): void {
    this.permanentCamp = {
      bau: progress.bau === true,
      refinery: progress.refinery === true,
      tecelaria: progress.tecelaria === true,
    };
  }

  getProductionMilestoneProgress(): { refineryStones: number; tecelariaCotton: number; tecelariaHide: number; campfireWood: number } {
    return { ...this.productionMilestoneProgress };
  }

  setProductionMilestoneProgress(progress: Partial<{ refineryStones: number; tecelariaCotton: number; tecelariaHide: number; campfireWood: number }>): void {
    const normalize = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
      ? Math.min(44, Math.max(0, Math.floor(value))) : 0;
    this.productionMilestoneProgress = {
      refineryStones: normalize(progress.refineryStones),
      tecelariaCotton: normalize(progress.tecelariaCotton),
      tecelariaHide: normalize(progress.tecelariaHide),
      campfireWood: normalize(progress.campfireWood),
    };
  }

  setHouseInventory(inventory: InventoryStack[]) {
    this.state.house.inventory = inventory.map(item => ({ ...item }));
    persistHouseStorage(this.state.house.inventory);
    this.emit();
  }

  private freshState(classId: ClassId = 'guerreiro'): GameSnapshot {
    const classWeapon: Record<ClassId, WeaponId> = {
      guerreiro: 'espada',
      mago: 'cajado',
      arqueiro: 'arco',
      druida: 'bastao',
    };
    const equipmentHealth = this.getEquipmentHealthBonus(classId);
    const startingHealth = CONFIG.attributes.classStartHealth[classId] + equipmentHealth;
    this.appliedEquipmentHealth = equipmentHealth;
    return {
      activeMeals: [],
      player: { x: this.world / 2, y: this.world / 2, hp: startingHealth, maxHp: startingHealth, level: 0, xp: 0, nextXp: CONFIG.xp.levelBase, moving: false, facingX: 0, facingY: 1 },
      house: { x: this.world / 4, y: this.world / 4, woodDelivered: 0, built: false, inventory: [] },
      campfire: null,
      campfireProduction: null,
      refinery: normalizeRefineryFuelState({ x: this.world * 0.7, y: this.world * 0.7, woodDelivered: 0, stoneDelivered: 0, built: false, stoneStock: 0, stoneBuffer: [], woodStock: 0, outputInventory: [], stonesProcessed: 0, tinProduced: 0 }),
      tecelaria: { x: this.world * 0.25, y: this.world * 0.75, bronzeDelivered: 0, woodDelivered: 0, cottonDelivered: 0, stoneDelivered: 0, built: false, cottonBuffer: [], hideBuffer: [], productionQueue: [], outputInventory: [], cottonProcessed: 0, linenProduced: 0, hideProcessed: 0, refinedLeatherProduced: 0 },
      lake: { x: 0, y: 0, rx: 0, ry: 0, size: 'small' }, fishing: false, fishingProgress: 0,
      cart: { x: this.world * 0.75, y: this.world * 0.25, angle: Math.PI, wheelPhase: 0, following: true, moving: false, stage: 'broken', health: 0, maxHealth: CONFIG.cart.maxHealth, everBuilt: false, carried: false, inventory: [] },
      enemies: [], trees: [], jabuticabaTree: null, christmasTree: null, jabuticabaDrops: [], rocks: [], cottonPlants: [], vegetablePlants: [], woodDrops: [], charcoalDrops: [], stoneDrops: [], cottonDrops: [], vegetableDrops: [], linenDrops: [], refinedLeatherDrops: [], bronzeDrops: [], wildlifeDrops: [], coreDrops: [], coinDrops: [], discardedDrops: [], inventory: [], xpOrbs: [], healingOrbs: [], shots: [], explosions: [], floatingDamage: [], proficiencyActivity: [], dyingEnemies: [], walkPhase: 0, wave: 1, elapsed: 0, dayNight: 'day', phaseElapsed: 0, nightNumber: 0, startedAtNight: false, weapon: classWeapon[classId], classId, swordSwingAngle: 0, swordSwingTimer: 0, treeChopAngle: 0, treeChopTimer: 0, rockMineAngle: 0, rockMineTimer: 0, cottonHarvestAngle: 0, cottonHarvestTimer: 0, knifeSwingAngle: 0, knifeSwingTimer: 0, gatherX: 0, gatherY: 0, gatherDepth: 0,
      showRange: false, cameraFull: false, dead: false, kills: 0, wolvesKilled: 0, chickensKilled: 0,
    };
  }

  start() {
    this.authorizedHouseWithdrawals = {};
    if (this.state.dead || this.headless || this.paused || this.exitFrozenForAbandon) return;
    this.lastTime = performance.now();
    this.animation = requestAnimationFrame(this.loop);
  }
  pause(): void {
    if (this.paused || this.state.dead || this.headless) return;
    this.paused = true;
    this.stop();
  }
  resume(): void {
    if (!this.paused || this.state.dead || this.headless || this.exitFrozenForAbandon) return;
    this.paused = false;
    this.local.keys.clear();
    this.local.input = { x: 0, y: 0 };
    this.aim = null;
    this.state.player.moving = false;
    this.lastTime = performance.now();
    this.animation = requestAnimationFrame(this.loop);
  }
  get isPaused(): boolean { return this.paused; }
  get isCooperative(): boolean { return this.cooperativeOptions !== undefined; }
  /** Congela definitivamente a simulação após a confirmação local de abandono. */
  freezeForExit(): void {
    this.exitFrozenForAbandon = true;
    this.paused = true;
    this.stop();
    this.local.keys.clear();
    this.local.input = { x: 0, y: 0 };
    this.aim = null;
    this.state.player.moving = false;
  }
  stop() {
    if (this.animation) cancelAnimationFrame(this.animation);
    this.animation = 0;
  }

  /** Avança a simulação por um passo controlado, sem depender do relógio do navegador. */
  step(dt: number) {
    if (this.state.dead || this.paused || this.exitFrozenForAbandon || !Number.isFinite(dt) || dt <= 0) return;
    const previousVisibleState = this.visibleStateKey();
    const usageClassId = this.state.classId;
    const stepDt = Math.min(dt, 0.04);
    this.update(stepDt);
    this.classUsage[usageClassId].seconds += stepDt;
    if (this.visibleStateKey() !== previousVisibleState) this.emit();
  }

  private random(): number {
    let value = this.randomState;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.randomState = value >>> 0;
    return this.randomState / 0x1_0000_0000;
  }
  setKey(key: string, down: boolean) { if (this.paused) return; this.primaryPlayer.setKey(key, down); }
  setMove(x: number, y: number) { if (this.paused) return; this.primaryPlayer.setMove(x, y); }
  setClass(classId: ClassId) {
    const previousClassId = this.state.classId;
    this.primaryPlayer.setClass(classId);
    if (this.state.classId !== previousClassId) this.armorBonusCache = null;
    // Revalida o modelo equipado para a classe que acabou de ser selecionada.
    this.getActiveEquippedWeapon();
  }
  private normalizeCartInventoryState(): void {
    const current = this.state.cart.inventory;
    let needsNormalization = false;
    for (let index = 0; index < current.length && !needsNormalization; index += 1) {
      const stack = current[index];
      if (!stack || typeof stack.itemId !== 'string' || !stack.itemId
        || !Number.isSafeInteger(stack.quantity) || stack.quantity <= 0) {
        needsNormalization = true;
        break;
      }
      for (let previous = 0; previous < index; previous += 1) {
        if (current[previous].itemId === stack.itemId) {
          needsNormalization = true;
          break;
        }
      }
    }
    // O caminho normal (até cinco tipos únicos) não aloca Map/arrays no loop do jogo.
    if (needsNormalization) this.state.cart.inventory = normalizeCartInventory(current);
  }

  private getAvailableResourceCount(itemId: string): number {
    this.normalizeCartInventoryState();
    let cache = this.inventoryResourceTotalsCache;
    if (!cache || cache.bag !== this.state.inventory || cache.cart !== this.state.cart.inventory) {
      const totals = new Map<string, number>();
      for (const stack of [...this.state.inventory, ...this.state.cart.inventory]) {
        const baseId = getBaseItemId(stack.itemId);
        totals.set(baseId, (totals.get(baseId) ?? 0) + stack.quantity);
      }
      cache = { bag: this.state.inventory, cart: this.state.cart.inventory, totals };
      this.inventoryResourceTotalsCache = cache;
    }
    return cache.totals.get(itemId) ?? 0;
  }

  private applyBatchCosts(costs: ReadonlyArray<readonly [string, number]>, consume: boolean): boolean {
    if (costs.some(([itemId, quantity]) => this.getAvailableResourceCount(itemId) < quantity)) return false;
    if (!consume) return true;
    const remove = (inventory: InventoryStack[], itemId: string, requested: number) => {
      let remaining = requested;
      const next = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== itemId || remaining <= 0) return [stack];
        const used = Math.min(stack.quantity, remaining);
        remaining -= used;
        return stack.quantity > used ? [{ ...stack, quantity: stack.quantity - used }] : [];
      });
      return { inventory: next, consumed: requested - remaining };
    };
    for (const [itemId, quantity] of costs) {
      const bag = remove(this.state.inventory, itemId, quantity);
      this.state.inventory = bag.inventory;
      const remaining = quantity - bag.consumed;
      if (remaining > 0) this.state.cart.inventory = remove(this.state.cart.inventory, itemId, remaining).inventory;
    }
    return true;
  }

  private getCampSlotPosition(slot: 'bau' | 'refinery' | 'tecelaria'): Vec | null {
    const campfire = this.state.campfire;
    if (!campfire) return null;
    const offset = CONFIG.campLayout[slot];
    return { x: campfire.x + offset.dx, y: campfire.y + offset.dy };
  }

  private invalidateCampSlotObstructions() {
    this.campSlotObstructionRevision += 1;
  }

  private isCampSlotBlocked(slot: 'bau' | 'refinery' | 'tecelaria'): boolean {
    const position = this.getCampSlotPosition(slot);
    if (!position) return true;
    const radius = slot === 'tecelaria' ? 42 : slot === 'refinery' ? 47 : 32;
    const clearance = CONFIG.campfire.minDistance;
    let cached = this.campSlotStaticBlockedCache.get(slot);
    if (!cached || cached.revision !== this.campSlotObstructionRevision) {
      const distance = (other: Vec) => Math.hypot(position.x - other.x, position.y - other.y);
      const blockedByTree = this.state.trees.some(tree =>
        distance(this.treeBase(tree)) < clearance + radius + this.treeFootprintRadius(tree));
      const blockedByRock = this.state.rocks.some(rock =>
        distance(rock) < clearance + radius + this.rockFootprintRadius(rock));
      const blockedByLake = distanceToLakeEdge(this.state.lake, position.x, position.y) < clearance + radius;
      const margin = CONFIG.map.wall + CONFIG.house.wallMargin + radius;
      const outsideMap = position.x < margin || position.y < margin
        || position.x > this.world - margin || position.y > this.world - margin;
      const structures = [
        ...(slot !== 'bau' && this.state.house.built ? [{ x: this.state.house.x, y: this.state.house.y + 1, radius: 32 }] : []),
        ...(slot !== 'refinery' && this.state.refinery.built ? [{ x: this.state.refinery.x, y: this.state.refinery.y + 1, radius: 47 }] : []),
        ...(slot !== 'tecelaria' && this.state.tecelaria.built ? [{ x: this.state.tecelaria.x, y: this.state.tecelaria.y + 1, radius: 42 }] : []),
      ];
      const blockedByStructure = structures.some(other =>
        distance(other) < clearance + radius + other.radius);
      const campfire = this.state.campfire;
      const blockedByCampfire = !!campfire && distance(campfire) < 27 + radius;
      cached = {
        revision: this.campSlotObstructionRevision,
        blocked: blockedByTree || blockedByRock || blockedByLake || outsideMap || blockedByStructure || blockedByCampfire,
      };
      this.campSlotStaticBlockedCache.set(slot, cached);
    }
    if (cached.blocked) return true;
    return Math.hypot(position.x - this.state.cart.x, position.y - this.state.cart.y)
      < clearance + radius + CONFIG.cart.collisionRadius;
  }

  placeCampfire(): { ok: true } | { ok: false; reason: 'already' | 'resources' | 'blocked' } {
    if (this.state.campfire) return { ok: false, reason: 'already' };
    const feet = playerFeet(this.state.player);
    const { woodCost, stoneCost, cottonCost, minDistance } = CONFIG.campfire;
    const costs = [['wood', woodCost], ['stone', stoneCost], ['cotton', cottonCost]] as const;
    if (costs.some(([itemId, cost]) => this.getAvailableResourceCount(itemId) < cost)) {
      return { ok: false, reason: 'resources' };
    }
    const blockedByTree = this.state.trees.some(tree => Math.hypot(feet.x - this.treeBase(tree).x, feet.y - this.treeBase(tree).y) < minDistance + this.treeFootprintRadius(tree));
    const blockedByRock = this.state.rocks.some(rock => Math.hypot(feet.x - rock.x, feet.y - rock.y) < minDistance + this.rockFootprintRadius(rock));
    const blockedByLake = distanceToLakeEdge(this.state.lake, feet.x, feet.y) < minDistance;
    const obstacles = [
      ...(this.state.house.built ? [{ x: this.state.house.x, y: this.state.house.y + 1, radius: 32 }] : []),
      ...(this.state.refinery.built ? [{ x: this.state.refinery.x, y: this.state.refinery.y + 1, radius: 47 }] : []),
      ...(this.state.tecelaria.built ? [{ x: this.state.tecelaria.x, y: this.state.tecelaria.y + 1, radius: 42 }] : []),
      { x: this.state.cart.x, y: this.state.cart.y + 1, radius: CONFIG.cart.collisionRadius },
    ];
    const blockedByStructure = obstacles.some(o => Math.hypot(feet.x - o.x, feet.y - o.y) < minDistance + o.radius);
    const margin = CONFIG.map.wall + CONFIG.house.wallMargin;
    const outsideMap = feet.x < margin || feet.y < margin || feet.x > this.world - margin || feet.y > this.world - margin;
    if (blockedByTree || blockedByRock || blockedByLake || blockedByStructure || outsideMap
      || (['tecelaria', 'refinery', 'bau'] as const).some(slot => {
        const offset = CONFIG.campLayout[slot];
        const position = { x: feet.x + offset.dx, y: feet.y + offset.dy };
        const radius = slot === 'tecelaria' ? 42 : slot === 'refinery' ? 47 : 32;
        const margin = CONFIG.map.wall + CONFIG.house.wallMargin + radius;
        if (position.x < margin || position.y < margin || position.x > this.world - margin || position.y > this.world - margin) return true;
        if (this.state.trees.some(tree => Math.hypot(position.x - this.treeBase(tree).x, position.y - this.treeBase(tree).y) < minDistance + radius + this.treeFootprintRadius(tree))) return true;
        if (this.state.rocks.some(rock => Math.hypot(position.x - rock.x, position.y - rock.y) < minDistance + radius + this.rockFootprintRadius(rock))) return true;
        if (distanceToLakeEdge(this.state.lake, position.x, position.y) < minDistance + radius) return true;
        return Math.hypot(position.x - this.state.cart.x, position.y - this.state.cart.y) < minDistance + radius + CONFIG.cart.collisionRadius;
      })) return { ok: false, reason: 'blocked' };
    const consume = (inventory: InventoryStack[], itemId: string, requested: number) => {
      let remaining = requested;
      const next = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== itemId || remaining <= 0) return [stack];
        const used = Math.min(stack.quantity, remaining); remaining -= used;
        return stack.quantity > used ? [{ ...stack, quantity: stack.quantity - used }] : [];
      });
      return { inventory: next, consumed: requested - remaining };
    };
    for (const [itemId, cost] of costs) {
      const bagResult = consume(this.state.inventory, itemId, cost);
      this.state.inventory = bagResult.inventory;
      const remaining = cost - bagResult.consumed;
      if (remaining > 0) {
        this.state.cart.inventory = consume(this.state.cart.inventory, itemId, remaining).inventory;
      }
    }
    this.state.campfire = { x: feet.x, y: feet.y };
    this.invalidateCampSlotObstructions();
    const permanentSlots = [
      { enabled: this.permanentCamp.bau, slot: 'bau' as const, target: this.state.house },
      { enabled: this.permanentCamp.refinery, slot: 'refinery' as const, target: this.state.refinery },
      { enabled: this.permanentCamp.tecelaria, slot: 'tecelaria' as const, target: this.state.tecelaria },
    ];
    for (const structure of permanentSlots) {
      if (!structure.enabled) continue;
      const position = this.getCampSlotPosition(structure.slot)!;
      structure.target.x = position.x;
      structure.target.y = position.y;
      structure.target.built = true;
    }
    this.emit();
    return { ok: true };
  }

  startCampfireCharcoalProduction():
    | { ok: true; woodConsumed: number; charcoalProduced: number; productionDays: number }
    | { ok: false; reason: 'notbuilt' | 'far' | 'dead' | 'busy' | 'none' } {
    if (this.state.dead) return { ok: false, reason: 'dead' };
    if (!this.state.campfire || !this.state.house.built || !this.state.refinery.built || !this.state.tecelaria.built) {
      return { ok: false, reason: 'notbuilt' };
    }
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - this.state.campfire.x, feet.y - this.state.campfire.y) > CONFIG.house.interactRadius) {
      return { ok: false, reason: 'far' };
    }
    if (this.state.campfireProduction || this.campfireCartProductionMode) return { ok: false, reason: 'busy' };

    const woodInBag = this.state.inventory.reduce((total, stack) =>
      total + (getBaseItemId(stack.itemId) === 'wood' ? stack.quantity : 0), 0);
    if (woodInBag <= 0) return { ok: false, reason: 'none' };

    const production = calculateCampfireWoodProduction(woodInBag);
    const superiorWood = calculateCampfireSuperiorWoodRewards(
      this.state.inventory, production.woodConsumed, this.productionMilestoneProgress.campfireWood, () => this.random(),
    );
    let remaining = production.woodConsumed;
    this.state.inventory = this.state.inventory.flatMap(stack => {
      if (getBaseItemId(stack.itemId) !== 'wood' || remaining <= 0) return [stack];
      const consumed = Math.min(stack.quantity, remaining);
      remaining -= consumed;
      const left = stack.quantity - consumed;
      return left > 0 ? [{ ...stack, quantity: left }] : [];
    });
    this.state.campfireProduction = production.productionDays > 0 ? {
      elapsedSeconds: 0,
      totalSeconds: production.productionDays * CONFIG.campfire.cycleSeconds,
      charcoalOutput: production.charcoalProduced,
      woodConsumed: production.woodConsumed,
      superiorWoodOutputs: superiorWood.outputs,
    } : null;
    if (production.productionDays === 0 && this.state.campfire) {
      for (const output of superiorWood.outputs) {
        this.state.woodDrops.push({
          id: this.nextId++, x: this.state.campfire.x + 22, y: this.state.campfire.y + 30,
          amount: output.quantity, age: 0, rarity: getItemRarity(output.itemId),
        });
      }
    }
    this.productionMilestoneProgress.campfireWood = superiorWood.progress;
    this.emit();
    return {
      ok: true,
      woodConsumed: production.woodConsumed,
      charcoalProduced: production.charcoalProduced,
      productionDays: production.productionDays,
    };
  }

  private beginCampfireCartAutomationBatch():
    | { ok: true; woodConsumed: number; charcoalProduced: number }
    | { ok: false; reason: 'none' | 'full' } {
    const cart = this.state.cart;
    const reserveLeft = new Map<string, number>();
    const reserveRemaining = new Map(this.campfireAutomationOutputReserve);
    const reservedByStack = new Map<InventoryStack, number>();
    for (const stack of cart.inventory) {
      const reserved = Math.min(reserveRemaining.get(stack.itemId) ?? 0, stack.quantity);
      if (reserved > 0) {
        reserveLeft.set(stack.itemId, (reserveLeft.get(stack.itemId) ?? 0) + reserved);
        reserveRemaining.set(stack.itemId, (reserveRemaining.get(stack.itemId) ?? 0) - reserved);
        reservedByStack.set(stack, reserved);
      }
    }
    this.campfireAutomationOutputReserve = reserveLeft;
    const workableInventory = cart.inventory.flatMap(stack => {
      if (getBaseItemId(stack.itemId) !== 'wood') return [];
      const reserved = reservedByStack.get(stack) ?? 0;
      const quantity = stack.quantity - reserved;
      return quantity > 0 ? [{ ...stack, quantity }] : [];
    });
    const woodAvailable = workableInventory.reduce((total, stack) => total + stack.quantity, 0);
    const batch = calculateCampfireAutomationBatch(Math.min(15, woodAvailable));
    if (batch.woodConsumed <= 0 || batch.charcoalProduced <= 0) {
      this.campfireCartAutomation = false;
      this.campfireCartProductionMode = false;
      return { ok: false, reason: 'none' };
    }

    const superiorWood = calculateCampfireSuperiorWoodRewards(
      workableInventory, batch.woodConsumed, this.productionMilestoneProgress.campfireWood, () => this.random(),
    );
    const limits = getCartLimits(CART_LEVEL);
    const output = [
      { itemId: 'charcoal', quantity: batch.charcoalProduced },
      ...superiorWood.outputs,
    ];
    let remaining = batch.woodConsumed;
    const inventoryAfterWoodConsumption = cart.inventory.flatMap(stack => {
      if (getBaseItemId(stack.itemId) !== 'wood' || remaining <= 0) return [stack];
      const reserved = reservedByStack.get(stack) ?? 0;
      const consumed = Math.min(stack.quantity - reserved, remaining);
      remaining -= consumed;
      const left = stack.quantity - consumed;
      return left > 0 ? [{ ...stack, quantity: left }] : [];
    });
    const capacityCheck = tryAddCartOutputBatch(inventoryAfterWoodConsumption, output, {
      maxSlots: limits.slots,
      maxTotal: limits.capacity,
    });
    if (!capacityCheck.ok) {
      this.campfireCartAutomation = false;
      this.campfireCartProductionMode = true;
      return { ok: false, reason: 'full' };
    }

    // A madeira consumida libera capacidade para o carvão, que só entra ao fim do lote.
    cart.inventory = inventoryAfterWoodConsumption;
    this.state.campfireProduction = {
      elapsedSeconds: 0,
      totalSeconds: (batch.woodConsumed / CAMPFIRE_WOOD_BATCH_SIZE) * CONFIG.campfire.cycleSeconds,
      charcoalOutput: batch.charcoalProduced,
      woodConsumed: batch.woodConsumed,
      superiorWoodOutputs: superiorWood.outputs,
    };
    this.productionMilestoneProgress.campfireWood = superiorWood.progress;
    this.campfireCartAutomation = true;
    this.campfireCartProductionMode = true;
    return {
      ok: true,
      woodConsumed: batch.woodConsumed,
      charcoalProduced: batch.charcoalProduced,
    };
  }

  /** Inicia ou retoma a produção automática de carvão usando a carroça estacionada. */
  startCampfireCartAutomation():
    | { ok: true }
    | { ok: false; reason: 'notbuilt' | 'far' | 'dead' | 'cart' | 'moving' | 'busy' | 'none' | 'full' } {
    if (this.state.dead) return { ok: false, reason: 'dead' };
    const campfire = this.state.campfire;
    if (!campfire || !this.state.house.built || !this.state.refinery.built || !this.state.tecelaria.built) {
      return { ok: false, reason: 'notbuilt' };
    }
    const cart = this.state.cart;
    if (cart.stage !== 'built' || cart.carried) return { ok: false, reason: 'cart' };
    if (cart.moving) return { ok: false, reason: 'moving' };
    const feet = playerFeet(this.state.player);
    const radius = CONFIG.house.interactRadius;
    if (Math.hypot(feet.x - campfire.x, feet.y - campfire.y) > radius
      || Math.hypot(cart.x - campfire.x, cart.y - campfire.y) > radius) {
      return { ok: false, reason: 'far' };
    }
    if (this.state.campfireProduction && !this.campfireCartProductionMode) {
      return { ok: false, reason: 'busy' };
    }

    cart.following = false;
    if (this.campfireCartProductionMode) {
      this.campfireCartAutomation = true;
      if (!this.state.campfireProduction) {
        const next = this.beginCampfireCartAutomationBatch();
        if (!next.ok) {
          this.emit();
          return next;
        }
      }
      this.emit();
      return { ok: true };
    }

    this.campfireAutomationOutputReserve.clear();
    const started = this.beginCampfireCartAutomationBatch();
    if (!started.ok) {
      this.emit();
      return started;
    }
    this.emit();
    return { ok: true };
  }

  /** Pausa a automação; um lote já iniciado pode ser retomado sem perder progresso. */
  stopCampfireCartAutomation(): void {
    if (!this.campfireCartAutomation && !this.campfireCartProductionMode) return;
    this.donkeyWorkNeighAt = null;
    this.campfireCartAutomation = false;
    if (!this.state.campfireProduction) this.campfireCartProductionMode = false;
    this.emit();
  }
  
  /** Construção atualmente comandada pela carroça, inclusive quando aguarda espaço ou retomada. */
  getCartAutomationBuilding(): 'refinery' | 'tecelaria' | 'campfire' | null {
    if (this.refineryCartAutomation || this.refineryCartAutomationWaitingForSpace) return 'refinery';
    if (this.tecelariaCartAutomation || this.tecelariaCartAutomationWaitingForSpace) return 'tecelaria';
    if (this.campfireCartAutomation || this.campfireCartProductionMode) return 'campfire';
    return null;
  }

  /** Indica se existe uma automação em execução, em contraste com uma pausa/espera. */
  isCartAutomationRunning(): boolean {
    return this.refineryCartAutomation || this.tecelariaCartAutomation || this.campfireCartAutomation;
  }

  /** Informa se a carroça está efetivamente avançando um ciclo de produção. */
  isCartAutomationWorking(): boolean {
    return (this.refineryCartAutomation && this.refineryProcessTimer > 0)
      || (this.tecelariaCartAutomation && (this.tecelariaProcessTimer > 0 || this.tecelariaHideProcessTimer > 0))
      || (this.campfireCartAutomation && (this.state.campfireProduction?.elapsedSeconds ?? 0) > 0);
  }

  private scheduleDonkeyWorkNeigh(): void {
    if (this.phase === 'night' || this.state.dead || this.state.cart.stage !== 'built' || this.state.cart.carried) {
      this.donkeyWorkNeighAt = null;
      return;
    }
    this.donkeyWorkNeighAt = this.elapsed + 0.7;
  }

  /**
   * Y prioriza a construção compatível mais próxima da carroça.
   * Retorna false somente quando não há construção ao alcance, permitindo
   * que a interface mantenha o comando antigo de chamar/seguir o burrinho.
   */
  toggleCartConstructionAutomation(): boolean {
    if (this.state.dead) return false;

    if (this.refineryCartAutomation) {
      this.stopRefineryCartAutomation();
      return true;
    }
    if (this.tecelariaCartAutomation) {
      this.stopTecelariaCartAutomation();
      return true;
    }
    if (this.campfireCartAutomation) {
      this.stopCampfireCartAutomation();
      return true;
    }

    // Estados de espera/pausa retomam o mesmo lote, sem sortear bônus novamente.
    if (this.refineryCartAutomationWaitingForSpace) {
      const result = this.startRefineryCartAutomation();
      if (result.ok) {
        this.onSound?.({ type: 'cartCall' });
        this.scheduleDonkeyWorkNeigh();
      }
      return true;
    }
    if (this.tecelariaCartAutomationWaitingForSpace) {
      const result = this.startTecelariaCartAutomation();
      if (result.ok) {
        this.onSound?.({ type: 'cartCall' });
        this.scheduleDonkeyWorkNeigh();
      }
      return true;
    }
    if (this.campfireCartProductionMode) {
      // Um lote pausado deixa de comandar o burrinho: o próximo Y libera a
      // produção restante para a fogueira e volta a ser o chamado normal.
      if (!this.campfireCartAutomation) {
        this.campfireCartProductionMode = false;
        this.emit();
        return false;
      }
      const result = this.startCampfireCartAutomation();
      if (result.ok) {
        this.onSound?.({ type: 'cartCall' });
        this.scheduleDonkeyWorkNeigh();
      }
      return true;
    }

    const cart = this.state.cart;
    if (cart.stage !== 'built' || cart.carried) return false;
    const feet = playerFeet(this.state.player);
    const candidates: Array<{ distance: number; start: () => { ok: boolean } }> = [];
    const addCandidate = (x: number, y: number, radius: number, start: () => { ok: boolean }) => {
      const cartDistance = Math.hypot(cart.x - x, cart.y - y);
      const playerDistance = Math.hypot(feet.x - x, feet.y - y);
      if (cartDistance <= radius && playerDistance <= radius) {
        candidates.push({ distance: cartDistance, start });
      }
    };

    if (this.state.refinery.built) {
      addCandidate(this.state.refinery.x, this.state.refinery.y, CONFIG.refinery.interactRadius,
        () => this.startRefineryCartAutomation());
    }
    if (this.state.tecelaria.built) {
      addCandidate(this.state.tecelaria.x, this.state.tecelaria.y, CONFIG.tecelaria.interactRadius,
        () => this.startTecelariaCartAutomation());
    }
    if (this.state.campfire && this.state.house.built && this.state.refinery.built && this.state.tecelaria.built) {
      addCandidate(this.state.campfire.x, this.state.campfire.y, CONFIG.house.interactRadius,
        () => this.startCampfireCartAutomation());
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => a.distance - b.distance);
    const result = candidates[0].start();
    if (result.ok) {
      this.onSound?.({ type: 'cartCall' });
      this.scheduleDonkeyWorkNeigh();
    }
    return true;
  }

  getChestBuildStatus(): { ok: true } | { ok: false; reason: 'nofire' | 'already' | 'resources' | 'outside' | 'blocked' } {
    const campfire = this.state.campfire;
    if (!campfire) return { ok: false, reason: 'nofire' };
    if (this.state.house.built) return { ok: false, reason: 'already' };

    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - campfire.x, feet.y - campfire.y) > CONFIG.campfire.buildRadius) {
      return { ok: false, reason: 'outside' };
    }

    if (!this.permanentCamp.bau && this.getAvailableResourceCount('wood') < CONFIG.campChest.woodCost) {
      return { ok: false, reason: 'resources' };
    }

    if (this.isCampSlotBlocked('bau')) return { ok: false, reason: 'blocked' };
    return { ok: true };
  }

  buildChest(): { ok: true } | { ok: false; reason: 'nofire' | 'already' | 'resources' | 'outside' | 'blocked' } {
    const status = this.getChestBuildStatus();
    if (!status.ok) return status;

    const consumeWood = (inventory: InventoryStack[], requested: number) => {
      let remaining = requested;
      const next = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== 'wood' || remaining <= 0) return [stack];
        const used = Math.min(stack.quantity, remaining);
        remaining -= used;
        return stack.quantity > used ? [{ ...stack, quantity: stack.quantity - used }] : [];
      });
      return { inventory: next, consumed: requested - remaining };
    };
    if (!this.permanentCamp.bau) {
      const bagResult = consumeWood(this.state.inventory, CONFIG.campChest.woodCost);
      this.state.inventory = bagResult.inventory;
      const remaining = CONFIG.campChest.woodCost - bagResult.consumed;
      if (remaining > 0) this.state.cart.inventory = consumeWood(this.state.cart.inventory, remaining).inventory;
    }

    const slot = this.getCampSlotPosition('bau')!;
    this.state.house.x = slot.x;
    this.state.house.y = slot.y;
    this.state.house.built = true;
    this.permanentCamp.bau = true;
    this.invalidateCampSlotObstructions();
    this.emit();
    return { ok: true };
  }

  private getCampMachineBuildStatus(machine: 'refinery' | 'tecelaria'): CampMachineBuildResult {
    const campfire = this.state.campfire;
    if (!campfire) return { ok: false, reason: 'nofire' };
    const target = machine === 'refinery' ? this.state.refinery : this.state.tecelaria;
    if (target.built) return { ok: false, reason: 'already' };

    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - campfire.x, feet.y - campfire.y) > CONFIG.campfire.buildRadius) {
      return { ok: false, reason: 'outside' };
    }

    const machineCosts = CONFIG.campMachines[machine];
    const costs = [
      ['wood', machineCosts.woodCost],
      ['stone', machineCosts.stoneCost],
      ['cotton', machineCosts.cottonCost],
    ] as const;
    if (!this.permanentCamp[machine] && !this.applyBatchCosts(costs, false)) return { ok: false, reason: 'resources' };

    if (this.isCampSlotBlocked(machine)) return { ok: false, reason: 'blocked' };
    return { ok: true };
  }

  getRefineryCampStatus(): CampMachineBuildResult {
    return this.getCampMachineBuildStatus('refinery');
  }

  buildRefineryAtCamp(): CampMachineBuildResult {
    const status = this.getRefineryCampStatus();
    if (!status.ok) return status;
    const costs = [
      ['wood', CONFIG.campMachines.refinery.woodCost],
      ['stone', CONFIG.campMachines.refinery.stoneCost],
      ['cotton', CONFIG.campMachines.refinery.cottonCost],
    ] as const;
    if (!this.permanentCamp.refinery && !this.applyBatchCosts(costs, true)) return { ok: false, reason: 'resources' };
    const slot = this.getCampSlotPosition('refinery')!;
    this.state.refinery.x = slot.x;
    this.state.refinery.y = slot.y;
    this.state.refinery.built = true;
    this.permanentCamp.refinery = true;
    this.invalidateCampSlotObstructions();
    this.emit();
    return { ok: true };
  }

  getTecelariaCampStatus(): CampMachineBuildResult {
    return this.getCampMachineBuildStatus('tecelaria');
  }

  buildTecelariaAtCamp(): CampMachineBuildResult {
    const status = this.getTecelariaCampStatus();
    if (!status.ok) return status;
    const costs = [
      ['wood', CONFIG.campMachines.tecelaria.woodCost],
      ['stone', CONFIG.campMachines.tecelaria.stoneCost],
      ['cotton', CONFIG.campMachines.tecelaria.cottonCost],
    ] as const;
    if (!this.permanentCamp.tecelaria && !this.applyBatchCosts(costs, true)) return { ok: false, reason: 'resources' };
    const slot = this.getCampSlotPosition('tecelaria')!;
    this.state.tecelaria.x = slot.x;
    this.state.tecelaria.y = slot.y;
    this.state.tecelaria.built = true;
    this.permanentCamp.tecelaria = true;
    this.invalidateCampSlotObstructions();
    this.emit();
    return { ok: true };
  }

  buildHouse() {
    const house = this.state.house;
    if (this.state.dead || house.built) return;

    const playerNearHouse = Math.hypot(playerFeet(this.state.player).x - house.x, playerFeet(this.state.player).y - house.y) <= CONFIG.house.interactRadius;
    // O jogador continua interagindo a 100 unidades; a carroça pode entregar
    // materiais a 260 (100 de interação + 100 de parada do burrinho + 60 do engate).
    const cartNearHouse = Math.hypot(this.state.cart.x - house.x, this.state.cart.y - house.y) <= CONFIG.house.cartDeliveryRadius;
    const cartCanDeliver = this.state.cart.carried ? playerNearHouse : cartNearHouse;
    if (!playerNearHouse) return;

    const consumeWood = (inventory: InventoryStack[], requested: number) => {
      let toRemove = requested;
      let consumed = 0;
      const nextInventory = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== 'wood' || toRemove <= 0) return [stack];
        const used = Math.min(stack.quantity, toRemove);
        toRemove -= used;
        consumed += used;
        const left = stack.quantity - used;
        return left > 0 ? [{ ...stack, quantity: left }] : [];
      });
      return { inventory: nextInventory, consumed };
    };

    let remaining = CONFIG.house.buildCost - house.woodDelivered;
    if (remaining <= 0) return;

    if (playerNearHouse) {
      const result = consumeWood(this.state.inventory, remaining);
      this.state.inventory = result.inventory;
      house.woodDelivered += result.consumed;
      remaining -= result.consumed;
    }

    if (cartCanDeliver && remaining > 0) {
      const result = consumeWood(this.state.cart.inventory, remaining);
      this.state.cart.inventory = result.inventory;
      house.woodDelivered += result.consumed;
    }

    if (house.woodDelivered >= CONFIG.house.buildCost) {
      house.woodDelivered = CONFIG.house.buildCost;
      house.built = true;
      this.invalidateCampSlotObstructions();
    }
    this.emit();
  }
  buildRefinery() {
    const refinery = this.state.refinery;
    if (this.state.dead || refinery.built) return;
    const playerNear = Math.hypot(playerFeet(this.state.player).x - refinery.x, playerFeet(this.state.player).y - refinery.y) <= CONFIG.refinery.interactRadius;
    const cartNear = Math.hypot(this.state.cart.x - refinery.x, this.state.cart.y - refinery.y) <= CONFIG.refinery.interactRadius;
    const cartCanDeliver = this.state.cart.carried ? playerNear : cartNear;
    if (!playerNear) return;
    const consume = (inventory: InventoryStack[], itemId: string, requested: number) => {
      let toRemove = requested, consumed = 0;
      const nextInventory = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== itemId || toRemove <= 0) return [stack];
        const used = Math.min(stack.quantity, toRemove);
        toRemove -= used; consumed += used;
        const left = stack.quantity - used;
        return left > 0 ? [{ ...stack, quantity: left }] : [];
      });
      return { inventory: nextInventory, consumed };
    };
    if (playerNear) {
      const woodLeft = CONFIG.refinery.buildCostWood - refinery.woodDelivered;
      const stoneLeft = CONFIG.refinery.buildCostStone - refinery.stoneDelivered;
      if (woodLeft > 0) {
        const result = consume(this.state.inventory, 'wood', woodLeft);
        this.state.inventory = result.inventory; refinery.woodDelivered += result.consumed;
      }
      if (stoneLeft > 0) {
        const result = consume(this.state.inventory, 'stone', stoneLeft);
        this.state.inventory = result.inventory; refinery.stoneDelivered += result.consumed;
      }
    }
    if (cartCanDeliver) {
      const woodLeft = CONFIG.refinery.buildCostWood - refinery.woodDelivered;
      const stoneLeft = CONFIG.refinery.buildCostStone - refinery.stoneDelivered;
      if (woodLeft > 0) {
        const result = consume(this.state.cart.inventory, 'wood', woodLeft);
        this.state.cart.inventory = result.inventory; refinery.woodDelivered += result.consumed;
      }
      if (stoneLeft > 0) {
        const result = consume(this.state.cart.inventory, 'stone', stoneLeft);
        this.state.cart.inventory = result.inventory; refinery.stoneDelivered += result.consumed;
      }
    }
    if (refinery.woodDelivered >= CONFIG.refinery.buildCostWood && refinery.stoneDelivered >= CONFIG.refinery.buildCostStone) {
      refinery.woodDelivered = CONFIG.refinery.buildCostWood;
      refinery.stoneDelivered = CONFIG.refinery.buildCostStone;
      refinery.built = true;
      this.invalidateCampSlotObstructions();
    }
    this.emit();
  }

  buildTecelaria() {
    const building = this.state.tecelaria;
    if (this.state.dead || building.built) return;
    const playerNear = Math.hypot(playerFeet(this.state.player).x - building.x, playerFeet(this.state.player).y - building.y) <= CONFIG.tecelaria.interactRadius;
    const cartNear = Math.hypot(this.state.cart.x - building.x, this.state.cart.y - building.y) <= CONFIG.tecelaria.interactRadius;
    const cartCanDeliver = this.state.cart.carried ? playerNear : cartNear;
    if (!playerNear) return;
    const consume = (inventory: InventoryStack[], itemId: string, requested: number) => {
      let toRemove = requested, consumed = 0;
      const nextInventory = inventory.flatMap(stack => {
        if (getBaseItemId(stack.itemId) !== itemId || toRemove <= 0) return [stack];
        const used = Math.min(stack.quantity, toRemove);
        toRemove -= used; consumed += used;
        const left = stack.quantity - used;
        return left > 0 ? [{ ...stack, quantity: left }] : [];
      });
      return { inventory: nextInventory, consumed };
    };
    const costs: Array<[string, 'bronzeDelivered' | 'woodDelivered' | 'cottonDelivered' | 'stoneDelivered', number]> = [
      ['bronze', 'bronzeDelivered', CONFIG.tecelaria.buildCostBronze],
      ['wood', 'woodDelivered', CONFIG.tecelaria.buildCostWood],
      ['cotton', 'cottonDelivered', CONFIG.tecelaria.buildCostCotton],
      ['stone', 'stoneDelivered', CONFIG.tecelaria.buildCostStone],
    ];
    for (const [itemId, key, cost] of costs) {
      let remaining = cost - building[key];
      if (remaining <= 0) continue;
      const bag = consume(this.state.inventory, itemId, remaining);
      this.state.inventory = bag.inventory;
      building[key] += bag.consumed;
      remaining -= bag.consumed;
      if (cartCanDeliver && remaining > 0) {
        const cart = consume(this.state.cart.inventory, itemId, remaining);
        this.state.cart.inventory = cart.inventory;
        building[key] += cart.consumed;
      }
    }
    if (building.bronzeDelivered >= CONFIG.tecelaria.buildCostBronze && building.woodDelivered >= CONFIG.tecelaria.buildCostWood && building.cottonDelivered >= CONFIG.tecelaria.buildCostCotton && building.stoneDelivered >= CONFIG.tecelaria.buildCostStone) {
      building.bronzeDelivered = CONFIG.tecelaria.buildCostBronze;
      building.woodDelivered = CONFIG.tecelaria.buildCostWood;
      building.cottonDelivered = CONFIG.tecelaria.buildCostCotton;
      building.stoneDelivered = CONFIG.tecelaria.buildCostStone;
      building.built = true;
      this.invalidateCampSlotObstructions();
    }
    this.emit();
  }

  private getTecelariaAccessError(): 'notbuilt' | 'far' | 'dead' | null {
    const building = this.state.tecelaria;
    if (!building.built) return 'notbuilt';
    if (this.state.dead) return 'dead';
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - building.x, feet.y - building.y) > CONFIG.tecelaria.interactRadius) return 'far';
    return null;
  }

  private getStackBufferCapacity(buffer: InventoryStack[], totalCapacity: number, slotCapacity: number, usedOverride?: number) {
    const maxSlots = Math.floor(totalCapacity / slotCapacity);
    const limits = { maxSlots, maxPerSlot: slotCapacity };
    const used = usedOverride ?? buffer.reduce((total, stack) => total + stack.quantity, 0);
    const remaining = Math.max(0, totalCapacity - used);
    const full = remaining <= 0 || (buffer.length >= maxSlots
      && buffer.every(item => item.quantity >= slotCapacity));
    return { maxSlots, limits, remaining, full };
  }

  private addToBuffer(buffer: InventoryStack[], itemId: string, requested: number, slotCount: number, slotCapacity: number) {
    const next = buffer.map(stack => ({ ...stack }));
    const existingRoom = next.reduce((total, stack) =>
      total + (stack.itemId === itemId ? Math.max(0, slotCapacity - stack.quantity) : 0), 0);
    const freeSlots = Math.max(0, slotCount - next.length);
    const moved = Math.min(Math.max(0, Math.floor(requested)), existingRoom + freeSlots * slotCapacity);
    if (moved <= 0) return { inventory: buffer, added: 0 };

    let remaining = moved;
    for (const stack of next) {
      if (remaining <= 0) break;
      if (stack.itemId !== itemId) continue;
      const added = Math.min(remaining, Math.max(0, slotCapacity - stack.quantity));
      stack.quantity += added;
      remaining -= added;
    }

    while (remaining > 0 && next.length < slotCount) {
      const quantity = Math.min(remaining, slotCapacity);
      next.push({ itemId, quantity });
      remaining -= quantity;
    }
    return { inventory: next, added: moved - remaining };
  }

  private enqueueTecelariaProduction(material: 'cotton' | 'hide', itemId: string) {
    const building = this.state.tecelaria;
    const buffer = material === 'cotton' ? building.cottonBuffer : building.hideBuffer;
    const total = buffer.reduce((sum, stack) => sum + (stack.itemId === itemId ? stack.quantity : 0), 0);
    const queued = building.productionQueue.filter(job => job.material === material && job.itemId === itemId).length;
    const readyBatches = Math.floor(total / 3);
    for (let index = queued; index < readyBatches; index += 1) {
      building.productionQueue.push({ material, itemId });
    }
  }

  /** Inicia o fornecimento contínuo da carroça para a tecelaria. */
  startTecelariaCartAutomation(): { ok: true } | { ok: false; reason: 'notbuilt' | 'far' | 'cart' | 'moving' | 'dead' } {
    const building = this.state.tecelaria;
    const cart = this.state.cart;
    if (this.state.dead) return { ok: false, reason: 'dead' };
    if (!building.built) return { ok: false, reason: 'notbuilt' };
    if (cart.stage !== 'built' || cart.carried) return { ok: false, reason: 'cart' };
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - building.x, feet.y - building.y) > CONFIG.tecelaria.interactRadius
      || Math.hypot(cart.x - building.x, cart.y - building.y) > CONFIG.tecelaria.interactRadius) {
      return { ok: false, reason: 'far' };
    }
    if (cart.moving) return { ok: false, reason: 'moving' };
    this.tecelariaCartAutomation = true;
    if (!this.tecelariaCartAutomationWaitingForSpace) {
      this.pendingTecelariaAutomationOutputs = null;
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
      this.tecelariaAutomationInputBudget = this.snapshotCartAutomationBudget(['cotton', 'wolf_hide']);
      this.tecelariaAutomationBufferedInputs.clear();
    }
    this.tecelariaCartAutomationWaitingForSpace = false;
    cart.following = false;
    this.emit();
    return { ok: true };
  }

  stopTecelariaCartAutomation(): void {
    if (!this.tecelariaCartAutomation && !this.tecelariaCartAutomationWaitingForSpace) return;
    this.donkeyWorkNeighAt = null;
    this.tecelariaCartAutomation = false;
    // A pausa manual conserva o lote aleatório e o tempo já acumulado.
    this.tecelariaCartAutomationWaitingForSpace = true;
    this.emit();
  }

  private takeCartResourceForTecelaria(itemId: string, quantity: number): boolean {
    const cart = this.state.cart;
    const budget = this.tecelariaAutomationInputBudget.get(itemId) ?? 0;
    if (budget < quantity) return false;
    const index = cart.inventory.findIndex(stack => getBaseItemId(stack.itemId) === itemId && stack.quantity >= quantity);
    if (index < 0) return false;
    const stack = cart.inventory[index];
    const remaining = stack.quantity - quantity;
    cart.inventory = cart.inventory.flatMap((item, itemIndex) =>
      itemIndex !== index ? [item] : remaining > 0 ? [{ ...item, quantity: remaining }] : []);
    this.tecelariaAutomationInputBudget.set(itemId, budget - quantity);
    return true;
  }

  private processTecelariaCartAutomation(dt: number): void {
    const building = this.state.tecelaria;
    const cart = this.state.cart;
    const stop = () => {
      this.tecelariaCartAutomation = false;
      this.tecelariaCartAutomationWaitingForSpace = false;
      this.pendingTecelariaAutomationOutputs = null;
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
    };
    if (this.state.dead || !building.built || cart.stage !== 'built' || cart.carried || cart.moving
      || Math.hypot(cart.x - building.x, cart.y - building.y) > CONFIG.tecelaria.interactRadius) {
      stop();
      return;
    }

    // A automação só enfileira lotes que ela própria transferiu da carroça.
    if (!building.productionQueue.some(job => (this.tecelariaAutomationBufferedInputs.get(job.itemId) ?? 0) >= 3)) {
      const source = cart.inventory.find(stack =>
        (getBaseItemId(stack.itemId) === 'cotton' || getBaseItemId(stack.itemId) === 'wolf_hide')
        && stack.quantity >= 3
        && (this.tecelariaAutomationInputBudget.get(getBaseItemId(stack.itemId)) ?? 0) >= 3);
      if (!source) {
        stop();
        return;
      }
      const material = getBaseItemId(source.itemId) === 'cotton' ? 'cotton' : 'hide';
      const buffer = material === 'cotton' ? building.cottonBuffer : building.hideBuffer;
      const slots = material === 'cotton' ? CONFIG.tecelaria.cottonSlots : CONFIG.tecelaria.hideSlots;
      const slotCapacity = material === 'cotton' ? CONFIG.tecelaria.cottonSlotCapacity : CONFIG.tecelaria.hideSlotCapacity;
      const added = this.addToBuffer(buffer, source.itemId, 3, slots, slotCapacity);
      if (added.added !== 3) return;
      this.takeCartResourceForTecelaria(getBaseItemId(source.itemId), 3);
      this.tecelariaAutomationBufferedInputs.set(source.itemId,
        (this.tecelariaAutomationBufferedInputs.get(source.itemId) ?? 0) + 3);
      if (material === 'cotton') building.cottonBuffer = added.inventory;
      else building.hideBuffer = added.inventory;
      this.enqueueTecelariaProduction(material, source.itemId);
    }

    const jobIndex = building.productionQueue.findIndex(candidate =>
      (this.tecelariaAutomationBufferedInputs.get(candidate.itemId) ?? 0) >= 3);
    const job = jobIndex >= 0 ? building.productionQueue[jobIndex] : undefined;
    if (!job) {
      this.tecelariaCartAutomation = false;
      this.tecelariaCartAutomationWaitingForSpace = false;
      return;
    }
    const { material, itemId } = job;
    const buffer = material === 'cotton' ? building.cottonBuffer : building.hideBuffer;
    const input = buffer.find(stack => stack.itemId === itemId && stack.quantity >= 3);
    if (!input) {
      stop();
      return;
    }

    const interval = material === 'cotton'
      ? CONFIG.tecelaria.cottonProcessInterval
      : CONFIG.tecelaria.hideProcessInterval;
    const timer = material === 'cotton' ? this.tecelariaProcessTimer : this.tecelariaHideProcessTimer;
    const nextTimer = timer + dt;
    if (nextTimer < interval) {
      if (material === 'cotton') this.tecelariaProcessTimer = nextTimer;
      else this.tecelariaHideProcessTimer = nextTimer;
      return;
    }

    if (!this.pendingTecelariaAutomationOutputs) {
      const inputRarity = getItemRarity(itemId);
      const nextRarity: Record<ResourceRarity, ResourceRarity | null> = {
        common: 'uncommon',
        uncommon: 'rare',
        rare: 'legendary',
        legendary: null,
      };
      const outputBaseId = material === 'cotton' ? 'linen' : 'refined_leather';
      const outputs: InventoryStack[] = [{ itemId: getRarityItemId(outputBaseId, inputRarity), quantity: 1 }];
      const superiorRarity = inputRarity ? nextRarity[inputRarity] : 'common';
      const superiorBaseId = material === 'cotton' ? 'cotton' : 'wolf_hide';
      const superiorItemId = superiorRarity ? getRarityItemId(superiorBaseId, superiorRarity) : null;
      const progressKey = material === 'cotton' ? 'tecelariaCotton' : 'tecelariaHide';
      const progressBefore = this.productionMilestoneProgress[progressKey];
      if (progressBefore + 3 >= CONFIG.tecelaria.superiorMaterialEvery && superiorItemId) {
        outputs.push({ itemId: superiorItemId, quantity: 1 });
      }
      if (superiorItemId) {
        for (let index = 0; index < 3; index += 1) {
          if (this.random() < CONFIG.tecelaria.bonusChance) outputs.push({ itemId: superiorItemId, quantity: 1 });
        }
      }
      this.pendingTecelariaAutomationOutputs = outputs;
    }

    const cartLimits = getCartLimits(CART_LEVEL);
    const returned = tryAddCartOutputBatch(cart.inventory, this.pendingTecelariaAutomationOutputs, {
      maxSlots: cartLimits.slots,
      maxTotal: cartLimits.capacity,
    });
    if (!returned.ok) {
      this.tecelariaCartAutomation = false;
      this.tecelariaCartAutomationWaitingForSpace = true;
      this.emit();
      return;
    }

    cart.inventory = returned.inventory;
    this.pendingTecelariaAutomationOutputs = null;
    input.quantity -= 3;
    this.tecelariaAutomationBufferedInputs.set(itemId,
      Math.max(0, (this.tecelariaAutomationBufferedInputs.get(itemId) ?? 0) - 3));
    if (material === 'cotton') {
      building.cottonBuffer = building.cottonBuffer.filter(stack => stack.quantity > 0);
      building.cottonProcessed += 3;
      building.linenProduced += 1;
      this.productionMilestoneProgress.tecelariaCotton = (
        this.productionMilestoneProgress.tecelariaCotton + 3
      ) % CONFIG.tecelaria.superiorMaterialEvery;
    } else {
      building.hideBuffer = building.hideBuffer.filter(stack => stack.quantity > 0);
      building.hideProcessed += 3;
      building.refinedLeatherProduced += 1;
      this.productionMilestoneProgress.tecelariaHide = (
        this.productionMilestoneProgress.tecelariaHide + 3
      ) % CONFIG.tecelaria.superiorMaterialEvery;
    }
    building.productionQueue.splice(jobIndex, 1);
    const nextJob = building.productionQueue.find(candidate =>
      (this.tecelariaAutomationBufferedInputs.get(candidate.itemId) ?? 0) >= 3);
    if (!nextJob || nextJob.material !== material) {
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
    } else if (material === 'cotton') {
      this.tecelariaProcessTimer = Math.max(0, nextTimer - interval);
      this.tecelariaHideProcessTimer = 0;
    } else {
      this.tecelariaHideProcessTimer = Math.max(0, nextTimer - interval);
      this.tecelariaProcessTimer = 0;
    }
  }

  private processTecelaria(dt: number) {
    if (this.tecelariaCartAutomation) {
      this.processTecelariaCartAutomation(dt);
      return;
    }
    if (this.tecelariaCartAutomationWaitingForSpace && this.pendingTecelariaAutomationOutputs !== null) return;
    const building = this.state.tecelaria;
    if (!building.built) {
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
      return;
    }

    // Compatibilidade com estados antigos/testes sem fila explícita.
    if (building.productionQueue.length === 0) {
      for (const material of ['cotton', 'hide'] as const) {
        const buffer = material === 'cotton' ? building.cottonBuffer : building.hideBuffer;
        for (const itemId of new Set(buffer.map(stack => stack.itemId))) {
          this.enqueueTecelariaProduction(material, itemId);
        }
      }
    }

    const job = building.productionQueue[0];
    if (!job) return;
    const { material, itemId } = job;
    const buffer = material === 'cotton' ? building.cottonBuffer : building.hideBuffer;
    const eligible = buffer.find(stack => stack.itemId === itemId && stack.quantity >= 3);
    if (!eligible) {
      // Um estado legado inconsistente não deve bloquear os demais lotes.
      building.productionQueue.shift();
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
      return;
    }

    const timer = material === 'cotton' ? this.tecelariaProcessTimer : this.tecelariaHideProcessTimer;
    const interval = material === 'cotton'
      ? CONFIG.tecelaria.cottonProcessInterval
      : CONFIG.tecelaria.hideProcessInterval;
    if (material === 'cotton') this.tecelariaHideProcessTimer = 0;
    else this.tecelariaProcessTimer = 0;

    const inputRarity = getItemRarity(itemId);
    const nextRarity: Record<ResourceRarity, ResourceRarity | null> = {
      common: 'uncommon',
      uncommon: 'rare',
      rare: 'legendary',
      legendary: null,
    };
    const outputBaseId = material === 'cotton' ? 'linen' : 'refined_leather';
    const outputItemId = getRarityItemId(outputBaseId, inputRarity);
    const superiorRarity = inputRarity ? nextRarity[inputRarity] : 'common';
    // Os bônus seguem a lógica da Refinaria: retornam a matéria-prima superior,
    // nunca uma versão superior do produto processado.
    const superiorMaterialBaseId = material === 'cotton' ? 'cotton' : 'wolf_hide';
    const superiorMaterialItemId = superiorRarity ? getRarityItemId(superiorMaterialBaseId, superiorRarity) : null;
    const progressKey = material === 'cotton' ? 'tecelariaCotton' : 'tecelariaHide';
    const progressBefore = this.productionMilestoneProgress[progressKey];
    const completesSuperiorMilestone = progressBefore + 3 >= CONFIG.tecelaria.superiorMaterialEvery;

    const outputLimits = {
      maxSlots: CONFIG.tecelaria.outputCapacity,
      maxPerSlot: CONFIG.inventory.maxPerSlot,
    };
    const guaranteed = addToInventory(building.outputInventory, outputItemId, 1, outputLimits);
    if (guaranteed.added !== 1) return;

    let guaranteedOutputInventory = guaranteed.inventory;
    if (completesSuperiorMilestone && superiorMaterialItemId) {
      const guaranteedSuperior = addToInventory(guaranteedOutputInventory, superiorMaterialItemId, 1, outputLimits);
      if (guaranteedSuperior.added !== 1) return;
      guaranteedOutputInventory = guaranteedSuperior.inventory;
    }

    const nextTimer = timer + dt;
    if (nextTimer < interval) {
      if (material === 'cotton') this.tecelariaProcessTimer = nextTimer;
      else this.tecelariaHideProcessTimer = nextTimer;
      return;
    }

    eligible.quantity -= 3;
    const nextBuffer = buffer.filter(stack => stack.quantity > 0);
    let produced = guaranteed.added;
    let outputInventory = guaranteedOutputInventory;
    if (superiorMaterialItemId) {
      for (let index = 0; index < 3; index += 1) {
        if (this.random() >= CONFIG.tecelaria.bonusChance) continue;
        const bonus = addToInventory(outputInventory, superiorMaterialItemId, 1, outputLimits);
        outputInventory = bonus.inventory;
      }
    }
    this.productionMilestoneProgress[progressKey] = (progressBefore + 3) % CONFIG.tecelaria.superiorMaterialEvery;
    if (material === 'cotton') {
      building.cottonBuffer = nextBuffer;
      building.cottonProcessed += 3;
      building.linenProduced += produced;
      this.tecelariaProcessTimer = nextTimer - interval;
    } else {
      building.hideBuffer = nextBuffer;
      building.hideProcessed += 3;
      building.refinedLeatherProduced += produced;
      this.tecelariaHideProcessTimer = nextTimer - interval;
    }
    building.outputInventory = outputInventory;
    building.productionQueue.shift();

    const nextJob = building.productionQueue[0];
    if (!nextJob || nextJob.material !== material) {
      this.tecelariaProcessTimer = 0;
      this.tecelariaHideProcessTimer = 0;
    }
    // Produto base e garantia de raridade são preservados; bônus de 3% que não couber é descartado.
  }

  loadTecelariaCottonFromBag(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' } {
    const accessError = this.getTecelariaAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const building = this.state.tecelaria;
    const stack = this.state.inventory[bagIndex];
    if (!stack || getBaseItemId(stack.itemId) !== 'cotton') return { ok: false, moved: 0, reason: 'none' };
    const requested = stack.quantity;
    const added = this.addToBuffer(
      building.cottonBuffer, stack.itemId, requested,
      CONFIG.tecelaria.cottonSlots, CONFIG.tecelaria.cottonSlotCapacity,
    );
    if (added.added <= 0) return { ok: false, moved: 0, reason: 'full' };
    const moved = added.added;
    const left = stack.quantity - moved;
    building.cottonBuffer = added.inventory;
    this.enqueueTecelariaProduction('cotton', stack.itemId);
    this.state.inventory = this.state.inventory.flatMap((item, index) =>
      index !== bagIndex ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    this.emit();
    return { ok: true, moved };
  }

  loadTecelariaHideFromBag(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' } {
    const accessError = this.getTecelariaAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const building = this.state.tecelaria;
    const stack = this.state.inventory[bagIndex];
    if (!stack || getBaseItemId(stack.itemId) !== 'wolf_hide') return { ok: false, moved: 0, reason: 'none' };
    const requested = stack.quantity;
    const added = this.addToBuffer(
      building.hideBuffer, stack.itemId, requested,
      CONFIG.tecelaria.hideSlots, CONFIG.tecelaria.hideSlotCapacity,
    );
    if (added.added <= 0) return { ok: false, moved: 0, reason: 'full' };
    const moved = added.added;
    const left = stack.quantity - moved;
    building.hideBuffer = added.inventory;
    this.enqueueTecelariaProduction('hide', stack.itemId);
    this.state.inventory = this.state.inventory.flatMap((item, index) =>
      index !== bagIndex ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    this.emit();
    return { ok: true, moved };
  }

  takeTecelariaOutputStack(itemId: string): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'empty' } {
    const accessError = this.getTecelariaAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const building = this.state.tecelaria;
    const index = building.outputInventory.findIndex(stack => stack.itemId === itemId);
    if (index < 0) return { ok: false, moved: 0, reason: 'empty' };
    const stack = building.outputInventory[index];
    const result = addToInventory(this.state.inventory, stack.itemId, stack.quantity, CONFIG.inventory);
    if (result.added <= 0) return { ok: false, moved: 0, reason: 'full' };
    const left = stack.quantity - result.added;
    building.outputInventory = building.outputInventory.flatMap((item, currentIndex) =>
      currentIndex !== index ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    this.state.inventory = result.inventory;
    this.emit();
    return { ok: true, moved: result.added };
  }

  loadRefineryStone(amount: number): { ok: true; moved: number } | { ok: false; reason: 'notbuilt' | 'far' | 'full' | 'none' } {
    const refinery = this.state.refinery;
    if (!refinery.built) return { ok: false, reason: 'notbuilt' };
    const feet = playerFeet(this.state.player);
    const playerNear = Math.hypot(feet.x - refinery.x, feet.y - refinery.y) <= CONFIG.refinery.interactRadius;
    if (!playerNear) return { ok: false, reason: 'far' };
    const requested = Math.max(0, Math.floor(amount));
    const { maxSlots, limits, remaining: totalCapacity, full } = this.getRefineryStoneBufferCapacity();
    if (requested <= 0) return { ok: false, reason: 'none' };
    if (full) {
      return { ok: false, reason: 'full' };
    }
    if (this.state.inventory.every(stack => getBaseItemId(stack.itemId) !== 'stone')
      && this.state.cart.inventory.every(stack => getBaseItemId(stack.itemId) !== 'stone')) {
      return { ok: false, reason: 'none' };
    }
    const cartNear = Math.hypot(this.state.cart.x - refinery.x, this.state.cart.y - refinery.y) <= CONFIG.refinery.interactRadius;
    const cartCanDeliver = this.state.cart.carried ? playerNear : cartNear;
    let remaining = Math.min(requested, totalCapacity);
    let moved = 0;
    const transfer = (inventory: InventoryStack[]) => {
      const next: InventoryStack[] = [];
      for (const stack of inventory) {
        if (getBaseItemId(stack.itemId) !== 'stone' || remaining <= 0) {
          next.push(stack);
          continue;
        }
        const wanted = Math.min(stack.quantity, remaining);
        const added = addToInventory(refinery.stoneBuffer, stack.itemId, wanted, limits);
        const used = added.added;
        if (used > 0) refinery.stoneBuffer = added.inventory;
        remaining -= used;
        moved += used;
        const left = stack.quantity - used;
        if (left > 0) next.push({ ...stack, quantity: left });
      }
      return next;
    };
    this.state.inventory = transfer(this.state.inventory);
    if (cartCanDeliver && remaining > 0) this.state.cart.inventory = transfer(this.state.cart.inventory);
    refinery.stoneStock = refinery.stoneBuffer.reduce((total, stack) => total + stack.quantity, 0);
    if (moved > 0) this.emit();
    return moved > 0 ? { ok: true, moved } : { ok: false, reason: refinery.stoneStock >= CONFIG.refinery.stoneCapacity || refinery.stoneBuffer.length >= maxSlots ? 'full' : 'none' };
  }

  loadRefineryWood(amount: number): { ok: true; moved: number } | { ok: false; reason: 'notbuilt' | 'far' | 'full' | 'none' } {
    const refinery = this.state.refinery;
    if (!refinery.built) return { ok: false, reason: 'notbuilt' };
    const feet = playerFeet(this.state.player);
    const playerNear = Math.hypot(feet.x - refinery.x, feet.y - refinery.y) <= CONFIG.refinery.interactRadius;
    if (!playerNear) return { ok: false, reason: 'far' };
    const requested = Math.max(0, Math.floor(amount));
    const capacity = this.getRefineryWoodRemainingCapacity();
    if (requested <= 0) return { ok: false, reason: 'none' };
    if (capacity <= 0) return { ok: false, reason: 'full' };
    if (this.state.inventory.every(stack => getBaseItemId(stack.itemId) !== 'wood')
      && this.state.cart.inventory.every(stack => getBaseItemId(stack.itemId) !== 'wood')) {
      return { ok: false, reason: 'none' };
    }
    const cartNear = Math.hypot(this.state.cart.x - refinery.x, this.state.cart.y - refinery.y) <= CONFIG.refinery.interactRadius;
    const cartCanDeliver = this.state.cart.carried ? playerNear : cartNear;
    let remaining = Math.min(requested, capacity);
    let moved = 0;
    const transfer = (inventory: InventoryStack[]) => inventory.flatMap(stack => {
      if (getBaseItemId(stack.itemId) !== 'wood' || remaining <= 0) return [stack];
      const used = Math.min(stack.quantity, remaining);
      remaining -= used;
      moved += used;
      const left = stack.quantity - used;
      return left > 0 ? [{ ...stack, quantity: left }] : [];
    });
    this.state.inventory = transfer(this.state.inventory);
    if (cartCanDeliver && remaining > 0) this.state.cart.inventory = transfer(this.state.cart.inventory);
    refinery.woodStock += moved;
    if (moved > 0) this.emit();
    return moved > 0 ? { ok: true, moved } : { ok: false, reason: refinery.woodStock >= CONFIG.refinery.woodCapacity ? 'full' : 'none' };
  }

  loadRefineryCharcoal(amount: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' } {
    const accessError = this.getRefineryAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const refinery = this.state.refinery;
    const requested = Math.max(0, Math.floor(amount));
    const capacity = Math.max(0, CONFIG.refinery.charcoalCapacity - refinery.charcoalStock);
    if (requested <= 0) return { ok: false, moved: 0, reason: 'none' };
    if (capacity <= 0) return { ok: false, moved: 0, reason: 'full' };
    if (this.state.inventory.every(stack => getBaseItemId(stack.itemId) !== 'charcoal')
      && this.state.cart.inventory.every(stack => getBaseItemId(stack.itemId) !== 'charcoal')) {
      return { ok: false, moved: 0, reason: 'none' };
    }
    const cartNear = Math.hypot(this.state.cart.x - refinery.x, this.state.cart.y - refinery.y) <= CONFIG.refinery.interactRadius;
    const cartCanDeliver = this.state.cart.carried || cartNear;
    let remaining = Math.min(requested, capacity);
    let moved = 0;
    const transfer = (inventory: InventoryStack[]) => inventory.flatMap(stack => {
      if (getBaseItemId(stack.itemId) !== 'charcoal' || remaining <= 0) return [stack];
      const used = Math.min(stack.quantity, remaining);
      remaining -= used;
      moved += used;
      const left = stack.quantity - used;
      return left > 0 ? [{ ...stack, quantity: left }] : [];
    });
    this.state.inventory = transfer(this.state.inventory);
    if (cartCanDeliver && remaining > 0) this.state.cart.inventory = transfer(this.state.cart.inventory);
    refinery.charcoalStock += moved;
    if (moved > 0) this.emit();
    return moved > 0 ? { ok: true, moved } : { ok: false, moved: 0, reason: refinery.charcoalStock >= CONFIG.refinery.charcoalCapacity ? 'full' : 'none' };
  }

  collectRefineryOutput(): { ok: true; moved: number; left: number } | { ok: false; reason: 'notbuilt' | 'far' | 'empty' } {
    const refinery = this.state.refinery;
    if (!refinery.built) return { ok: false, reason: 'notbuilt' };
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - refinery.x, feet.y - refinery.y) > CONFIG.refinery.interactRadius) return { ok: false, reason: 'far' };
    if (refinery.outputInventory.length === 0) return { ok: false, reason: 'empty' };
    let inventory = this.state.inventory;
    let moved = 0;
    refinery.outputInventory = refinery.outputInventory.flatMap(stack => {
      const result = addToInventory(inventory, stack.itemId, stack.quantity, CONFIG.inventory);
      inventory = result.inventory;
      moved += result.added;
      const left = stack.quantity - result.added;
      return left > 0 ? [{ ...stack, quantity: left }] : [];
    });
    this.state.inventory = inventory;
    const left = refinery.outputInventory.reduce((total, stack) => total + stack.quantity, 0);
    if (moved > 0) this.emit();
    return { ok: true, moved, left };
  }

  getRefineryFuelKind(): 'charcoal' | 'wood' | null {
    return getRefineryFuelKindFromState(this.state.refinery);
  }

  private getRefineryAccessError(): 'notbuilt' | 'far' | 'dead' | null {
    const refinery = this.state.refinery;
    if (!refinery.built) return 'notbuilt';
    if (this.state.dead) return 'dead';
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - refinery.x, feet.y - refinery.y) > CONFIG.refinery.interactRadius) return 'far';
    return null;
  }

  private getRefineryStoneBufferCapacity() {
    return this.getStackBufferCapacity(this.state.refinery.stoneBuffer, CONFIG.refinery.stoneCapacity, CONFIG.refinery.stoneSlotCapacity, this.state.refinery.stoneStock);
  }

  private getRefineryWoodRemainingCapacity() {
    return Math.max(0, CONFIG.refinery.woodCapacity - this.state.refinery.woodStock);
  }

  loadRefineryStoneFromBag(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' } {
    const accessError = this.getRefineryAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const refinery = this.state.refinery;
    const stack = this.state.inventory[bagIndex];
    if (!stack || getBaseItemId(stack.itemId) !== 'stone') return { ok: false, moved: 0, reason: 'none' };
    const requested = stack.quantity;
    const added = this.addToBuffer(
      refinery.stoneBuffer, stack.itemId, requested,
      CONFIG.refinery.stoneCapacity / CONFIG.refinery.stoneSlotCapacity,
      CONFIG.refinery.stoneSlotCapacity,
    );
    if (added.added <= 0) return { ok: false, moved: 0, reason: 'full' };
    const moved = added.added;
    const left = stack.quantity - moved;
    refinery.stoneBuffer = added.inventory;
    this.state.inventory = this.state.inventory.flatMap((item, index) =>
      index !== bagIndex ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    refinery.stoneStock = refinery.stoneBuffer.reduce((total, item) => total + item.quantity, 0);
    this.emit();
    return { ok: true, moved };
  }

  loadRefineryWoodFromBag(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' | 'mixed' } {
    const accessError = this.getRefineryAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const refinery = this.state.refinery;
    const stack = this.state.inventory[bagIndex];
    if (!stack || getBaseItemId(stack.itemId) !== 'wood') return { ok: false, moved: 0, reason: 'none' };
    if (this.getRefineryFuelKind() === 'charcoal') return { ok: false, moved: 0, reason: 'mixed' };
    const capacity = this.getRefineryWoodRemainingCapacity();
    if (capacity <= 0) return { ok: false, moved: 0, reason: 'full' };
    const moved = Math.min(stack.quantity, capacity);
    const left = stack.quantity - moved;
    this.state.inventory = this.state.inventory.flatMap((item, index) =>
      index !== bagIndex ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    refinery.woodStock += moved;
    this.emit();
    return { ok: true, moved };
  }

  loadRefineryCharcoalFromBag(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'none' | 'mixed' } {
    const accessError = this.getRefineryAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const refinery = this.state.refinery;
    const stack = this.state.inventory[bagIndex];
    if (!stack || getBaseItemId(stack.itemId) !== 'charcoal') return { ok: false, moved: 0, reason: 'none' };
    if (this.getRefineryFuelKind() === 'wood') return { ok: false, moved: 0, reason: 'mixed' };
    const capacity = Math.max(0, CONFIG.refinery.charcoalCapacity - refinery.charcoalStock);
    if (capacity <= 0) return { ok: false, moved: 0, reason: 'full' };
    const moved = Math.min(stack.quantity, capacity);
    const left = stack.quantity - moved;
    this.state.inventory = this.state.inventory.flatMap((item, index) =>
      index !== bagIndex ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    refinery.charcoalStock += moved;
    this.emit();
    return { ok: true, moved };
  }

  takeRefineryOutputStack(itemId: string): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'full' | 'empty' } {
    const accessError = this.getRefineryAccessError();
    if (accessError) return { ok: false, moved: 0, reason: accessError };
    const refinery = this.state.refinery;
    const index = refinery.outputInventory.findIndex(stack => stack.itemId === itemId);
    if (index < 0) return { ok: false, moved: 0, reason: 'empty' };
    const stack = refinery.outputInventory[index];
    const result = addToInventory(this.state.inventory, stack.itemId, stack.quantity, CONFIG.inventory);
    if (result.added <= 0) return { ok: false, moved: 0, reason: 'full' };
    const left = stack.quantity - result.added;
    refinery.outputInventory = refinery.outputInventory.flatMap((item, currentIndex) =>
      currentIndex !== index ? [item] : left > 0 ? [{ ...item, quantity: left }] : []);
    this.state.inventory = result.inventory;
    this.emit();
    return { ok: true, moved: result.added };
  }

  private snapshotCartAutomationBudget(baseIds: string[]): Map<string, number> {
    const budget = new Map<string, number>();
    for (const stack of this.state.cart.inventory) {
      const baseId = getBaseItemId(stack.itemId);
      if (baseIds.includes(baseId)) budget.set(baseId, (budget.get(baseId) ?? 0) + stack.quantity);
    }
    return budget;
  }

  /** Inicia o fornecimento contínuo da carroça para a refinaria. O controle Y será ligado em etapa própria. */
  startRefineryCartAutomation(): { ok: true } | { ok: false; reason: 'notbuilt' | 'far' | 'cart' | 'moving' | 'dead' } {
    const refinery = this.state.refinery;
    const cart = this.state.cart;
    if (this.state.dead) return { ok: false, reason: 'dead' };
    if (!refinery.built) return { ok: false, reason: 'notbuilt' };
    if (cart.stage !== 'built' || cart.carried) return { ok: false, reason: 'cart' };
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - refinery.x, feet.y - refinery.y) > CONFIG.refinery.interactRadius
      || Math.hypot(cart.x - refinery.x, cart.y - refinery.y) > CONFIG.refinery.interactRadius) {
      return { ok: false, reason: 'far' };
    }
    if (cart.moving) return { ok: false, reason: 'moving' };
    this.refineryCartAutomation = true;
    if (!this.refineryCartAutomationWaitingForSpace) {
      this.pendingRefineryAutomationOutputs = null;
      this.refineryProcessTimer = 0;
      this.refineryAutomationInputBudget = this.snapshotCartAutomationBudget(['stone', 'wood', 'charcoal']);
      this.refineryAutomationBufferedStone.clear();
    }
    this.refineryCartAutomationWaitingForSpace = false;
    cart.following = false;
    this.emit();
    return { ok: true };
  }

  stopRefineryCartAutomation(): void {
    if (!this.refineryCartAutomation && !this.refineryCartAutomationWaitingForSpace) return;
    this.donkeyWorkNeighAt = null;
    this.refineryCartAutomation = false;
    // A pausa manual conserva o lote aleatório e o tempo já acumulado.
    this.refineryCartAutomationWaitingForSpace = true;
    this.emit();
  }

  private takeCartResourceForRefinery(itemId: string, quantity: number): boolean {
    const cart = this.state.cart;
    const budget = this.refineryAutomationInputBudget.get(itemId) ?? 0;
    if (budget < quantity) return false;
    const index = cart.inventory.findIndex(stack => getBaseItemId(stack.itemId) === itemId && stack.quantity >= quantity);
    if (index < 0) return false;
    const stack = cart.inventory[index];
    const remaining = stack.quantity - quantity;
    cart.inventory = cart.inventory.flatMap((item, itemIndex) =>
      itemIndex !== index ? [item] : remaining > 0 ? [{ ...item, quantity: remaining }] : []);
    this.refineryAutomationInputBudget.set(itemId, budget - quantity);
    return true;
  }

  private processRefineryCartAutomation(dt: number): void {
    const refinery = this.state.refinery;
    const cart = this.state.cart;
    const stop = () => {
      this.refineryCartAutomation = false;
      this.refineryCartAutomationWaitingForSpace = false;
      this.pendingRefineryAutomationOutputs = null;
      this.refineryProcessTimer = 0;
    };
    if (this.state.dead || !refinery.built || cart.stage !== 'built' || cart.carried || cart.moving
      || Math.hypot(cart.x - refinery.x, cart.y - refinery.y) > CONFIG.refinery.interactRadius) {
      stop();
      return;
    }

    const stonesPerBatch = CONFIG.refinery.stonesPerBatch;
    let stone = refinery.stoneBuffer.find(stack => stack.quantity >= stonesPerBatch
      && (this.refineryAutomationBufferedStone.get(stack.itemId) ?? 0) >= stonesPerBatch);
    if (!stone) {
      const cartStone = cart.inventory.find(stack => getBaseItemId(stack.itemId) === 'stone'
        && stack.quantity >= stonesPerBatch
        && (this.refineryAutomationInputBudget.get('stone') ?? 0) >= stonesPerBatch);
      if (!cartStone) {
        stop();
        return;
      }
      const slotCount = CONFIG.refinery.stoneCapacity / CONFIG.refinery.stoneSlotCapacity;
      const added = this.addToBuffer(
        refinery.stoneBuffer, cartStone.itemId, stonesPerBatch, slotCount, CONFIG.refinery.stoneSlotCapacity,
      );
      if (added.added !== stonesPerBatch) return;
      this.takeCartResourceForRefinery('stone', stonesPerBatch);
      refinery.stoneBuffer = added.inventory;
      this.refineryAutomationBufferedStone.set(cartStone.itemId,
        (this.refineryAutomationBufferedStone.get(cartStone.itemId) ?? 0) + stonesPerBatch);
      refinery.stoneStock = refinery.stoneBuffer.reduce((total, stack) => total + stack.quantity, 0);
      stone = refinery.stoneBuffer.find(stack => stack.quantity >= stonesPerBatch
        && (this.refineryAutomationBufferedStone.get(stack.itemId) ?? 0) >= stonesPerBatch);
      if (!stone) return;
    }

    const fuelKind = this.getRefineryFuelKind();
    if (fuelKind === null) {
      const charcoalRoom = Math.max(0, CONFIG.refinery.charcoalCapacity - refinery.charcoalStock);
      if (charcoalRoom > 0 && this.takeCartResourceForRefinery('charcoal', 1)) {
        refinery.charcoalStock += 1;
      } else {
        const missingWood = Math.max(0, CONFIG.refinery.woodPerBatch - refinery.woodStock);
        if (missingWood <= 0 || !this.takeCartResourceForRefinery('wood', missingWood)) {
          stop();
          return;
        }
        refinery.woodStock += missingWood;
      }
    } else if (fuelKind === 'wood' && refinery.woodStock < CONFIG.refinery.woodPerBatch) {
      const missingWood = CONFIG.refinery.woodPerBatch - refinery.woodStock;
      if (!this.takeCartResourceForRefinery('wood', missingWood)) {
        stop();
        return;
      }
      refinery.woodStock += missingWood;
    }

    this.refineryProcessTimer += dt;
    if (this.refineryProcessTimer < CONFIG.refinery.batchInterval) return;

    const nextStoneRarity: Record<ResourceRarity, ResourceRarity | null> = {
      common: 'uncommon',
      uncommon: 'rare',
      rare: 'legendary',
      legendary: null,
    };
    const inputRarity = getItemRarity(stone.itemId);
    const superiorRarity = inputRarity ? nextStoneRarity[inputRarity] : 'common';
    const superiorStoneItemId = superiorRarity ? getRarityItemId('stone', superiorRarity) : null;
    const completesSuperiorMilestone = this.productionMilestoneProgress.refineryStones
      + stonesPerBatch >= CONFIG.refinery.stonesPerSuperiorGuarantee;

    if (!this.pendingRefineryAutomationOutputs) {
      const outputs: InventoryStack[] = [{ itemId: getRarityItemId('tin', inputRarity), quantity: 1 }];
      if (completesSuperiorMilestone && superiorStoneItemId) {
        outputs.push({ itemId: superiorStoneItemId, quantity: 1 });
      }
      if (superiorStoneItemId) {
        for (let index = 0; index < stonesPerBatch; index += 1) {
          if (this.random() >= CONFIG.refinery.superiorStoneChance) continue;
          outputs.push({ itemId: superiorStoneItemId, quantity: 1 });
        }
      }
      this.pendingRefineryAutomationOutputs = outputs;
    }

    const cartLimits = getCartLimits(CART_LEVEL);
    const returned = tryAddCartOutputBatch(cart.inventory, this.pendingRefineryAutomationOutputs, {
      maxSlots: cartLimits.slots,
      maxTotal: cartLimits.capacity,
    });
    // Não consome os ingredientes nem perde bônus: o mesmo lote fica aguardando espaço na carroça.
    if (!returned.ok) {
      this.refineryCartAutomation = false;
      this.refineryCartAutomationWaitingForSpace = true;
      this.emit();
      return;
    }
    cart.inventory = returned.inventory;
    this.pendingRefineryAutomationOutputs = null;

    stone.quantity -= stonesPerBatch;
    this.refineryAutomationBufferedStone.set(stone.itemId,
      Math.max(0, (this.refineryAutomationBufferedStone.get(stone.itemId) ?? 0) - stonesPerBatch));
    if (stone.quantity <= 0) refinery.stoneBuffer = refinery.stoneBuffer.filter(stack => stack !== stone);
    refinery.stoneStock = refinery.stoneBuffer.reduce((total, stack) => total + stack.quantity, 0);
    if (refinery.charcoalCharges > 0) {
      refinery.charcoalCharges -= 1;
    } else if (refinery.charcoalStock > 0) {
      refinery.charcoalStock -= 1;
      refinery.charcoalCharges = CONFIG.refinery.charcoalCyclesPerUnit - 1;
    } else {
      refinery.woodStock -= CONFIG.refinery.woodPerBatch;
    }
    this.productionMilestoneProgress.refineryStones = (
      this.productionMilestoneProgress.refineryStones + stonesPerBatch
    ) % CONFIG.refinery.stonesPerSuperiorGuarantee;
    refinery.stonesProcessed += stonesPerBatch;
    refinery.tinProduced += 1;
    this.refineryProcessTimer = Math.max(0, this.refineryProcessTimer - CONFIG.refinery.batchInterval);
    if (!refinery.stoneBuffer.some(stack => stack.quantity >= stonesPerBatch)) this.refineryProcessTimer = 0;
  }

  private processRefinery(dt: number) {
    if (this.refineryCartAutomation) {
      this.processRefineryCartAutomation(dt);
      return;
    }
    if (this.refineryCartAutomationWaitingForSpace && this.pendingRefineryAutomationOutputs !== null) return;
    const refinery = this.state.refinery;
    const stone = refinery.stoneBuffer.find(stack => stack.quantity >= CONFIG.refinery.stonesPerBatch);
    const hasCharcoalFuel = refinery.charcoalCharges > 0 || refinery.charcoalStock > 0;
    const hasFuel = hasCharcoalFuel || refinery.woodStock >= CONFIG.refinery.woodPerBatch;
    if (!refinery.built || !stone || !hasFuel) {
      this.refineryProcessTimer = 0;
      return;
    }

    const nextStoneRarity: Record<ResourceRarity, ResourceRarity | null> = {
      common: 'uncommon',
      uncommon: 'rare',
      rare: 'legendary',
      legendary: null,
    };
    const inputRarity = getItemRarity(stone.itemId);
    const superiorRarity = inputRarity ? nextStoneRarity[inputRarity] : 'common';
    const superiorStoneItemId = superiorRarity ? getRarityItemId('stone', superiorRarity) : null;
    const completesSuperiorMilestone = this.productionMilestoneProgress.refineryStones
      + CONFIG.refinery.stonesPerBatch >= CONFIG.refinery.stonesPerSuperiorGuarantee;

    const outputLimits = {
      maxSlots: CONFIG.refinery.outputCapacity,
      maxPerSlot: CONFIG.inventory.maxPerSlot,
    };
    const guaranteedTin = addToInventory(
      refinery.outputInventory,
      getRarityItemId('tin', inputRarity),
      1,
      outputLimits,
    );
    if (guaranteedTin.added !== 1) return;

    let guaranteedOutputInventory = guaranteedTin.inventory;
    if (completesSuperiorMilestone && superiorStoneItemId) {
      const guaranteedSuperiorStone = addToInventory(guaranteedOutputInventory, superiorStoneItemId, 1, outputLimits);
      if (guaranteedSuperiorStone.added !== 1) return;
      guaranteedOutputInventory = guaranteedSuperiorStone.inventory;
    }

    this.refineryProcessTimer += dt;
    if (this.refineryProcessTimer < CONFIG.refinery.batchInterval) return;
    const elapsed = this.refineryProcessTimer;
    this.refineryProcessTimer = elapsed - CONFIG.refinery.batchInterval;

    stone.quantity -= CONFIG.refinery.stonesPerBatch;
    if (stone.quantity <= 0) refinery.stoneBuffer = refinery.stoneBuffer.filter(stack => stack !== stone);
    refinery.stoneStock = refinery.stoneBuffer.reduce((total, stack) => total + stack.quantity, 0);
    if (refinery.charcoalCharges > 0) {
      refinery.charcoalCharges -= 1;
    } else if (refinery.charcoalStock > 0) {
      refinery.charcoalStock -= 1;
      refinery.charcoalCharges = CONFIG.refinery.charcoalCyclesPerUnit - 1;
    } else {
      refinery.woodStock -= CONFIG.refinery.woodPerBatch;
    }

    let outputInventory = guaranteedOutputInventory;
    if (superiorStoneItemId) {
      for (let index = 0; index < CONFIG.refinery.stonesPerBatch; index += 1) {
        if (this.random() >= CONFIG.refinery.superiorStoneChance) continue;
        const bonus = addToInventory(outputInventory, superiorStoneItemId, 1, outputLimits);
        outputInventory = bonus.inventory;
      }
    }
    // O estanho garantido e a pedra superior do marco de 45 pedras nunca são descartados.
    // Bônus aleatórios de pedra superior que não couberem no reservatório são descartados.
    refinery.outputInventory = outputInventory;
    this.productionMilestoneProgress.refineryStones = (
      this.productionMilestoneProgress.refineryStones + CONFIG.refinery.stonesPerBatch
    ) % CONFIG.refinery.stonesPerSuperiorGuarantee;
    refinery.stonesProcessed += CONFIG.refinery.stonesPerBatch;
    refinery.tinProduced += guaranteedTin.added;
    if (!refinery.stoneBuffer.some(stack => stack.quantity >= CONFIG.refinery.stonesPerBatch)) this.refineryProcessTimer = 0;
  }

  // Compatibilidade legada: a refinaria não cria mais bronzeDrops; este coletor fica inerte para a produção da refinaria.
  private collectBronze() {
    for (const drop of [...this.state.bronzeDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'bronze', 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.bronzeDrops = this.state.bronzeDrops.filter(value => value.id !== drop.id);
    }
  }

  // Perto do burrinho, alterna entre seguir e ficar parado; longe, chama o conjunto.
  toggleCart() {
    const cart = this.state.cart;
    if (this.state.dead || cart.stage !== 'built' || cart.carried) return;
    const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
    const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - donkeyX, feet.y - donkeyY) > CONFIG.cart.interactRadius) {
      this.callCart();
      return;
    }
    this.donkeyCalled = false;
    this.donkeyNeighAt = null;
    cart.following = !cart.following;
    this.emit();
  }

  /** Chama o burrinho de longe sem persistir a ordem fora desta instância de partida. */
  callCart(): boolean {
    const cart = this.state.cart;
    if (this.state.dead || cart.stage !== 'built' || cart.carried) return false;
    const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
    const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
    const feet = playerFeet(this.state.player);
    if (Math.hypot(feet.x - donkeyX, feet.y - donkeyY) <= CONFIG.cart.interactRadius) return false;
    if (this.elapsed < this.donkeyCallCooldownUntil) return false;

    this.donkeyCallCooldownUntil = this.elapsed + CONFIG.donkey.callCooldown;
    this.onSound?.({ type: 'cartCall' });
    if (this.phase === 'night') {
      this.donkeyCalled = false;
      this.donkeyNeighAt = null;
      this.addFloatingLabel(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, 'Vem!', '#f5b82e');
      this.emit();
      return false;
    }

    this.donkeyCalled = true;
    this.donkeyNeighAt = this.elapsed + 0.7;
    cart.following = true;
    this.donkeyStalled = false;
    this.donkeyProgressSamples = [];
    this.addFloatingLabel(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, 'Vem!', '#f5b82e');
    this.emit();
    return true;
  }
  storeAllBagToCart() {
    if (this.state.dead || this.state.cart.stage !== 'built' || !this.isCartAccessible()) return;
    const cart = this.state.cart;
    const limits = getCartLimits(CART_LEVEL);
    let cartInventory = normalizeCartInventory(cart.inventory);
    const remainingInventory: InventoryStack[] = [];
    for (const stack of this.state.inventory) {
      const result = addToCartInventory(cartInventory, stack.itemId, stack.quantity, {
        maxSlots: limits.slots,
        maxTotal: limits.capacity,
      });
      cartInventory = result.inventory;
      const remaining = stack.quantity - result.added;
      if (remaining > 0) remainingInventory.push({ ...stack, quantity: remaining });
    }
    cart.inventory = cartInventory;
    this.state.inventory = remainingInventory;
    this.emit();
  }
  discardBagItem(index: number) {
    if (this.state.dead) return;
    if (!this.state.inventory[index]) return;
    const stack = this.state.inventory[index];
    const feet = playerFeet(this.state.player);
    const facingLength = Math.hypot(this.state.player.facingX, this.state.player.facingY) || 1;
    this.state.discardedDrops.push({
      id: this.nextId++,
      x: feet.x - this.state.player.facingX / facingLength * 48,
      y: feet.y - this.state.player.facingY / facingLength * 48,
      itemId: stack.itemId,
      quantity: stack.quantity,
      age: 0,
    });
    this.state.inventory = this.state.inventory.filter((_, itemIndex) => itemIndex !== index);
    this.emit();
  }
  transferBagToCart(index: number) {
    if (this.state.cart.stage !== 'built' || !this.isCartAccessible()) return;
    this.normalizeCartInventoryState();
    const stack = this.state.inventory[index];
    if (!stack) return;
    const limits = getCartLimits(CART_LEVEL);
    const result = addToCartInventory(this.state.cart.inventory, stack.itemId, stack.quantity, { maxSlots: limits.slots, maxTotal: limits.capacity });
    if (result.added <= 0) return;
    this.state.cart.inventory = result.inventory;
    const remaining = stack.quantity - result.added;
    this.state.inventory = this.state.inventory.flatMap((item, itemIndex) => itemIndex !== index ? [item] : remaining > 0 ? [{ ...item, quantity: remaining }] : []);
    this.emit();
  }
  storeAllBagToHouse() {
    if (this.state.dead || !this.state.house.built) return;
    this.normalizeCartInventoryState();
    const house = this.state.house;
    if (Math.hypot(playerFeet(this.state.player).x - house.x, playerFeet(this.state.player).y - house.y) > CONFIG.house.interactRadius) return;
    const cartNearHouse = Math.hypot(this.state.cart.x - house.x, this.state.cart.y - house.y) <= CONFIG.house.cartDeliveryRadius;
    const store = (items: InventoryStack[]) => {
      const remaining: InventoryStack[] = [];
      let stored = normalizeHouseInventory(house.inventory);
      for (const stack of items) {
        const parsedCore = parseCoreItemId(stack.itemId);
        if (stack.itemId === 'moeda') {
          const existingCoin = stored.find(item => item.itemId === 'moeda');
          if (existingCoin) existingCoin.quantity += stack.quantity;
          else if (houseCanAdd(stored, stack.itemId)) stored.push({ ...stack });
          else remaining.push({ ...stack });
          stored = normalizeHouseInventory(stored);
          continue;
        }
        if (parsedCore?.kind === 'closed') {
          const hasMatchingRarity = stored.some(item => {
            const existingCore = parseCoreItemId(item.itemId);
            return existingCore?.kind === 'closed' && existingCore.rarity === parsedCore.rarity;
          });
          if (houseCanAdd(stored, stack.itemId) || hasMatchingRarity) {
            stored = normalizeHouseInventory([...stored, stack]);
          } else remaining.push({ ...stack });
          continue;
        }
        const existing = stored.find(item => item.itemId === stack.itemId);
        if (existing) existing.quantity += stack.quantity;
        else if (houseCanAdd(stored, stack.itemId)) stored.push({ ...stack });
        else remaining.push({ ...stack });
        stored = normalizeHouseInventory(stored);
      }
      house.inventory = stored;
      return remaining;
    };
    this.state.inventory = store(this.state.inventory);
    // O comando B continua guardando a mochila, mas não descarrega a carroça
    // enquanto ela estiver efetivamente trabalhando (mesmo critério do status roxo).
    if (!this.isCartAutomationWorking() && (this.state.cart.carried || cartNearHouse)) {
      this.state.cart.inventory = store(this.state.cart.inventory);
    }
    persistHouseStorage(house.inventory);
    this.emit();
  }
  getAuthorizedHouseWithdrawals(): Record<string, number> {
    return { ...this.authorizedHouseWithdrawals };
  }
  /** Consome apenas autorizações correspondentes a subtrações efetivamente enfileiradas. */
  acknowledgeHouseWithdrawals(applied: { itemId: string; quantity: number }[]): void {
    for (const entry of applied) {
      if (entry.quantity >= 0) continue;
      const remaining = Math.max(0, (this.authorizedHouseWithdrawals[entry.itemId] ?? 0) + entry.quantity);
      if (remaining > 0) this.authorizedHouseWithdrawals[entry.itemId] = remaining;
      else delete this.authorizedHouseWithdrawals[entry.itemId];
    }
  }
  transferHouseToBag(itemId: string): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'notallowed' | 'empty' | 'full' } {
    if (this.state.dead) return { ok: false, moved: 0, reason: 'dead' };
    if (!this.state.house.built) return { ok: false, moved: 0, reason: 'notbuilt' };
    if (Math.hypot(playerFeet(this.state.player).x - this.state.house.x, playerFeet(this.state.player).y - this.state.house.y) > CONFIG.house.interactRadius) {
      return { ok: false, moved: 0, reason: 'far' };
    }
    if (!isMatchChestItem(itemId)) return { ok: false, moved: 0, reason: 'notallowed' };
    const house = this.state.house;
    const available = house.inventory.filter(item => item.itemId === itemId).reduce((total, item) => total + item.quantity, 0);
    if (available <= 0) return { ok: false, moved: 0, reason: 'empty' };
    let moved = 0;
    // Quando o burrinho também está ao alcance, prioriza a carroça.
    // Se ela não comportar a unidade, tenta a mochila sem perder o item do Baú.
    if (this.state.cart.stage === 'built' && this.isCartAccessible()) {
      this.normalizeCartInventoryState();
      const limits = getCartLimits(CART_LEVEL);
      const cartResult = addToCartInventory(this.state.cart.inventory, itemId, 1, {
        maxSlots: limits.slots,
        maxTotal: limits.capacity,
      });
      if (cartResult.added > 0) {
        this.state.cart.inventory = cartResult.inventory;
        moved = cartResult.added;
      }
    }
    if (moved === 0) {
      const bagResult = addToInventory(this.state.inventory, itemId, 1, CONFIG.inventory);
      if (bagResult.added <= 0) return { ok: false, moved: 0, reason: 'full' };
      this.state.inventory = bagResult.inventory;
      moved = bagResult.added;
    }
    let remainingToRemove = moved;
    house.inventory = house.inventory.flatMap(item => {
      if (item.itemId !== itemId || remainingToRemove <= 0) return [item];
      const removed = Math.min(item.quantity, remainingToRemove);
      remainingToRemove -= removed;
      const remaining = item.quantity - removed;
      return remaining > 0 ? [{ ...item, quantity: remaining }] : [];
    });
    this.authorizedHouseWithdrawals[itemId] = (this.authorizedHouseWithdrawals[itemId] ?? 0) + moved;
    persistHouseStorage(house.inventory);
    this.emit();
    return { ok: true, moved };
  }
  depositBagStackToHouse(bagIndex: number): { ok: true; moved: number } | { ok: false; moved: 0; reason: 'notbuilt' | 'far' | 'dead' | 'empty' | 'full' } {
    if (this.state.dead) return { ok: false, moved: 0, reason: 'dead' };
    if (!this.state.house.built) return { ok: false, moved: 0, reason: 'notbuilt' };
    const house = this.state.house;
    if (Math.hypot(playerFeet(this.state.player).x - house.x, playerFeet(this.state.player).y - house.y) > CONFIG.house.interactRadius) {
      return { ok: false, moved: 0, reason: 'far' };
    }
    const stack = this.state.inventory[bagIndex];
    if (!stack || stack.quantity <= 0) return { ok: false, moved: 0, reason: 'empty' };
    const normalizedHouse = normalizeHouseInventory(house.inventory);
    const parsedCore = parseCoreItemId(stack.itemId);
    let moved = 0;
    if (parsedCore?.kind === 'closed') {
      const hasMatchingRarity = normalizedHouse.some(item => {
        const existingCore = parseCoreItemId(item.itemId);
        return existingCore?.kind === 'closed' && existingCore.rarity === parsedCore.rarity;
      });
      if (!houseCanAdd(normalizedHouse, stack.itemId) && !hasMatchingRarity) {
        return { ok: false, moved: 0, reason: 'full' };
      }
      house.inventory = normalizeHouseInventory([...normalizedHouse, stack]);
      moved = stack.quantity;
    } else {
      const result = addToInventory(normalizedHouse, stack.itemId, stack.quantity, {
        maxSlots: houseMaxSlotsFor(normalizedHouse, stack.itemId),
        maxPerSlot: CONFIG.inventory.maxPerSlot,
      });
      if (result.added <= 0) return { ok: false, moved: 0, reason: 'full' };
      house.inventory = normalizeHouseInventory(result.inventory);
      moved = result.added;
    }
    const remaining = stack.quantity - moved;
    this.state.inventory = this.state.inventory.flatMap((item, index) => index !== bagIndex ? [item] : remaining > 0 ? [{ ...item, quantity: remaining }] : []);
    persistHouseStorage(house.inventory);
    this.emit();
    return { ok: true, moved };
  }
  transferCartToBag(index: number) {
    if (!this.isCartAccessible()) return;
    this.normalizeCartInventoryState();
    const stack = this.state.cart.inventory[index];
    if (!stack) return;
    const result = addToInventory(this.state.inventory, stack.itemId, stack.quantity, CONFIG.inventory);
    if (result.added <= 0) return;
    this.state.inventory = result.inventory;
    const remaining = stack.quantity - result.added;
    this.state.cart.inventory = this.state.cart.inventory.flatMap((item, itemIndex) => itemIndex !== index ? [item] : remaining > 0 ? [{ ...item, quantity: remaining }] : []);
    this.emit();
  }
  isCartAccessible() {
    return Math.hypot(playerFeet(this.state.player).x - this.state.cart.x, playerFeet(this.state.player).y - this.state.cart.y) <= CONFIG.cart.interactRadius;
  }
  /** Registra um impacto de slime: sempre 1 ponto, sem depender do dano do inimigo. */
  damageCartFromEnemyHit() {
    if (this.state.cart.stage !== 'built') return;
    this.state.cart = damageDonkeyCart(this.state.cart);
    if (this.state.cart.stage !== 'built') { this.donkeyCalled = false; this.donkeyNeighAt = null; }
    this.emit();
  }
  buildCart() {
    const cart = this.state.cart;
    if (this.state.dead || cart.stage !== 'broken' || Math.hypot(playerFeet(this.state.player).x - cart.x, playerFeet(this.state.player).y - cart.y) > CONFIG.cart.interactRadius) return;
    const result = constructDonkeyCart(cart, this.state.inventory);
    if (!result.built) return;
    this.state.cart = result.state;
    this.state.inventory = result.inventory;
    this.donkeyCalled = false;
    this.donkeyCallCooldownUntil = 0;
    this.donkeyNeighAt = null;
    this.emit();
  }
  /** O burrinho traciona; a carroça mantém ligação rígida e navega por candidatos legais. */
  private updateDonkeyMoving(forceStopped = false) {
    const cart = this.state.cart;
    if (forceStopped) {
      cart.moving = false;
      this.donkeyMovingUntil = 0;
      return;
    }
    if (this.donkeySpeed > 6) {
      this.donkeyMovingUntil = this.elapsed + 0.4;
      cart.moving = true;
      return;
    }
    cart.moving = this.elapsed < this.donkeyMovingUntil;
  }

  private updateDonkeyCart(dt: number) {
    const cart = this.state.cart;
    if (this.phase === 'night' || this.state.dead || cart.stage !== 'built' || cart.carried) {
      this.donkeyWorkNeighAt = null;
    } else if (this.donkeyWorkNeighAt !== null && this.elapsed >= this.donkeyWorkNeighAt) {
      const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
      const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
      this.addFloatingLabel(donkeyX, donkeyY - 42, 'Iiirrr!', '#d7b66e');
      this.donkeyWorkNeighAt = null;
    }
    if (this.donkeyCalled && this.phase === 'night') {
      this.donkeyCalled = false;
      this.donkeyNeighAt = null;
    }
    if (this.state.dead || cart.stage !== 'built' || cart.carried) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = 0;
      this.donkeyGhostStuckElapsed = 0;
      this.donkeyCalled = false;
      this.donkeyNeighAt = null;
      this.donkeySpeed = Math.max(0, this.donkeySpeed - CONFIG.donkey.deceleration * dt);
      this.updateDonkeyMoving(true);
      return;
    }
    if (!cart.following || dt <= 0) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = 0;
      this.donkeyGhostStuckElapsed = 0;
      this.donkeySpeed = Math.max(0, this.donkeySpeed - CONFIG.donkey.deceleration * dt);
      const feet = playerFeet(this.state.player);
      const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
      const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
      const visionRange = CONFIG.donkey.visionRange
        + CONFIG.cartProficiency.visionRangeBonus * (this.cartProficiencyLevel / CONFIG.cartProficiency.maxLevel);
      const distance = Math.hypot(feet.x - donkeyX, feet.y - donkeyY);
      const mustBeStopped = this.donkeyStalled
        || distance <= CONFIG.donkey.playerStopDistance
        || (this.phase === 'night' && distance > visionRange);
      this.updateDonkeyMoving(mustBeStopped);
      return;
    }
    const margin = CONFIG.map.wall + CONFIG.cart.wallMargin;

    const feet = playerFeet(this.state.player);
    const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
    const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
    const dx = feet.x - donkeyX, dy = feet.y - donkeyY;
    const distance = Math.hypot(dx, dy);
    this.donkeyClock += dt;
    this.donkeyAvoidTimer = Math.max(0, this.donkeyAvoidTimer - dt);

    const visionRange = CONFIG.donkey.visionRange
      + CONFIG.cartProficiency.visionRangeBonus * (this.cartProficiencyLevel / CONFIG.cartProficiency.maxLevel);
    if (distance <= CONFIG.donkey.playerStopDistance) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = 0;
      this.donkeyGhostStuckElapsed = 0;
      this.donkeyCalled = false;
      this.donkeyNeighAt = null;
      this.donkeyDetourSide = null;
      this.donkeySpeed = Math.max(0, this.donkeySpeed - CONFIG.donkey.deceleration * dt);
      this.donkeyProgressSamples = [];
      this.updateDonkeyMoving(true);
      return;
    }
    if (this.donkeyNeighAt !== null && this.elapsed >= this.donkeyNeighAt) {
      if (this.donkeyCalled && this.phase !== 'night' && !this.state.dead && cart.stage === 'built' && !cart.carried) {
        const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
        const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
        this.addFloatingLabel(donkeyX, donkeyY - 42, 'Iiirrr!', '#d7b66e');
      }
      this.donkeyNeighAt = null;
    }
    if (distance > visionRange && !this.donkeyCalled) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = 0;
      this.donkeyGhostStuckElapsed = 0;
      this.donkeySpeed = Math.max(0, this.donkeySpeed - CONFIG.donkey.deceleration * dt);
      this.donkeyProgressSamples = [];
      this.updateDonkeyMoving(this.donkeyStalled || this.phase === 'night');
      return;
    }

    // O progresso é medido pela distância da carroça ao jogador, sem depender
    // de o jogador estar parado. A parada intencional (donkeyStalled) não
    // alimenta este contador.
    const cartPlayerDistance = Math.hypot(feet.x - cart.x, feet.y - cart.y);
    if (this.state.cameraFull) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = cartPlayerDistance;
      this.donkeyGhostStuckElapsed = 0;
    } else if (!this.donkeyStalled && distance > CONFIG.donkey.playerStopDistance) {
      if (this.donkeyGhostBestDistance <= 0
        || cartPlayerDistance <= this.donkeyGhostBestDistance - CONFIG.donkey.ghostProgressPx) {
        this.donkeyGhostBestDistance = cartPlayerDistance;
        this.donkeyGhostStuckElapsed = 0;
      } else {
        this.donkeyGhostStuckElapsed += dt;
      }
    } else {
      this.donkeyGhostBestDistance = cartPlayerDistance;
      this.donkeyGhostStuckElapsed = 0;
    }

    // Um lado é escolhido apenas no início do contorno e mantido até o
    // segmento direto voltar a ficar livre, evitando alternância entre margens.
    const detourMargin = CONFIG.donkey.cartDistance + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance;
    const cartDetourMargin = CONFIG.cart.collisionRadius + CONFIG.donkey.obstacleClearance;
    let waypoint: Vec | null = null;
    if (this.donkeyDetourSide !== null) {
      waypoint = lakeDetourWaypoint(this.state.lake, { x: donkeyX, y: donkeyY }, feet, detourMargin, this.donkeyDetourSide);
      // O reboque pode continuar junto à margem mesmo depois de o burrinho
      // já ter deixado livre o segmento direto; mantém o contorno até ambos
      // os segmentos (burrinho e carroça) ficarem desimpedidos.
      if (!waypoint) waypoint = lakeDetourWaypoint(this.state.lake, cart, feet, cartDetourMargin, this.donkeyDetourSide);
      if (!waypoint) this.donkeyDetourSide = null;
    }
    if (!waypoint) {
      let left = lakeDetourWaypoint(this.state.lake, { x: donkeyX, y: donkeyY }, feet, detourMargin, 1);
      if (!left) left = lakeDetourWaypoint(this.state.lake, cart, feet, cartDetourMargin, 1);
      if (left) {
        let right = lakeDetourWaypoint(this.state.lake, { x: donkeyX, y: donkeyY }, feet, detourMargin, -1);
        if (!right) right = lakeDetourWaypoint(this.state.lake, cart, feet, cartDetourMargin, -1);
        if (right) {
          const leftLength = Math.hypot(left.x - donkeyX, left.y - donkeyY) + Math.hypot(feet.x - left.x, feet.y - left.y);
          const rightLength = Math.hypot(right.x - donkeyX, right.y - donkeyY) + Math.hypot(feet.x - right.x, feet.y - right.y);
          this.donkeyDetourSide = leftLength <= rightLength ? 1 : -1;
          waypoint = this.donkeyDetourSide === 1 ? left : right;
        } else {
          this.donkeyDetourSide = 1;
          waypoint = left;
        }
      } else {
        this.donkeyDetourSide = null;
      }
    }
    const targetX = waypoint?.x ?? feet.x;
    const targetY = waypoint?.y ?? feet.y;
    const targetDx = targetX - donkeyX, targetDy = targetY - donkeyY;
    const targetDistance = Math.hypot(targetDx, targetDy);
    const directionX = targetDx / (targetDistance || 1);
    const directionY = targetDy / (targetDistance || 1);
    const proficiencyFactor = CONFIG.cartProficiency.baseFactor
      + (CONFIG.cartProficiency.maxFactor - CONFIG.cartProficiency.baseFactor)
        * (this.cartProficiencyLevel / CONFIG.cartProficiency.maxLevel);
    const playerMoveSpeed = this.getPlayerMoveSpeed();
    const movingSpeed = this.state.player.moving
      ? playerMoveSpeed * proficiencyFactor
      : playerMoveSpeed * proficiencyFactor * CONFIG.donkey.idleSpeedFactor;
    const targetSpeed = Math.min(
      movingSpeed,
      (distance - CONFIG.donkey.playerStopDistance) * CONFIG.donkey.approachSpeedFactor + CONFIG.donkey.approachSpeedFloor,
    );

    if (this.donkeyStalled) {
      if (this.state.player.moving || Math.abs(distance - this.donkeyStallDistance) > CONFIG.donkey.stallResumeDistance) {
        this.donkeyStalled = false;
        this.donkeyProgressSamples = [];
      } else {
        this.donkeySpeed = Math.max(0, this.donkeySpeed - CONFIG.donkey.deceleration * dt);
        this.updateDonkeyMoving(true);
        return;
      }
    }

    const acceleration = targetSpeed > this.donkeySpeed ? CONFIG.donkey.acceleration : CONFIG.donkey.deceleration;
    this.donkeySpeed += Math.sign(targetSpeed - this.donkeySpeed) * Math.min(Math.abs(targetSpeed - this.donkeySpeed), acceleration * dt);
    const travel = Math.min(targetDistance, distance - CONFIG.donkey.playerStopDistance, this.donkeySpeed * dt);
    if (travel <= 0) { this.updateDonkeyMoving(); return; }

    // obstacleCircles(true) contém primeiro os obstáculos do mundo e, ao final,
    // os círculos aproximados do lago. O lago é validado separadamente pela elipse exata.
    const allObstacles = this.obstacleCircles(true);
    const obstacles = allObstacles.slice(0, Math.max(0, allObstacles.length - this.lakeCollisionCircles.length));
    const maxObstacleRadius = obstacles.reduce((max, obstacle) => Math.max(max, obstacle.radius), 0);
    // Margem conservadora cobre o deslocamento deste frame e a área de influência dos dois corpos.
    const nearbyRadius = CONFIG.donkey.cartDistance
      + CONFIG.donkey.obstacleClearance
      + CONFIG.donkey.collisionRadius
      + CONFIG.cart.collisionRadius
      + travel
      + maxObstacleRadius
      + 120;
    // Mantém a ordem original para preservar o desempate de nearestForward.
    const nearbyObstacles = obstacles.filter(obstacle =>
      Math.hypot(obstacle.x - donkeyX, obstacle.y - donkeyY) <= nearbyRadius
      || Math.hypot(obstacle.x - cart.x, obstacle.y - cart.y) <= nearbyRadius,
    );
    const donkeyVisibleRadius = MAX_CAMERA_VIEW_RADIUS + CONFIG.donkey.ghostVisibilityMargin;
    const cartOutsideView = !this.state.cameraFull && cartPlayerDistance > donkeyVisibleRadius;
    let overlapsSolidObstacle = false;
    for (const obstacle of nearbyObstacles) {
      const donkeyDx = donkeyX - obstacle.x, donkeyDy = donkeyY - obstacle.y;
      const cartDx = cart.x - obstacle.x, cartDy = cart.y - obstacle.y;
      const donkeyClearance = CONFIG.donkey.collisionRadius + obstacle.radius + CONFIG.donkey.obstacleClearance;
      const cartClearance = CONFIG.cart.collisionRadius + obstacle.radius + CONFIG.donkey.obstacleClearance;
      if (donkeyDx * donkeyDx + donkeyDy * donkeyDy < donkeyClearance * donkeyClearance
        || cartDx * cartDx + cartDy * cartDy < cartClearance * cartClearance) {
        overlapsSolidObstacle = true;
        break;
      }
    }
    if (this.donkeyGhostMode && (!cartOutsideView || !overlapsSolidObstacle)) {
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = cartPlayerDistance;
      this.donkeyGhostStuckElapsed = 0;
    }
    if (!this.donkeyGhostMode && cartOutsideView
      && this.donkeyGhostStuckElapsed >= CONFIG.donkey.ghostStuckSeconds
      && overlapsSolidObstacle) {
      this.donkeyGhostMode = true;
      this.ghostDonkeyEntriesForTests += 1;
    }
    if (this.donkeyGhostMode) {
      // Fantasma ignora somente obstáculos sólidos. Lago e bordas continuam
      // bloqueando o conjunto; o engate conserva a distância e a rotação suave.
      const ghostDx = feet.x - donkeyX, ghostDy = feet.y - donkeyY;
      const ghostDistance = Math.hypot(ghostDx, ghostDy);
      const ghostTravel = Math.min(ghostDistance, distance - CONFIG.donkey.playerStopDistance, this.donkeySpeed * dt);
      const ghostDirectionX = ghostDx / (ghostDistance || 1);
      const ghostDirectionY = ghostDy / (ghostDistance || 1);
      const ghostDonkeyX = donkeyX + ghostDirectionX * ghostTravel;
      const ghostDonkeyY = donkeyY + ghostDirectionY * ghostTravel;
      const ghostAngleTarget = Math.atan2(ghostDirectionY, ghostDirectionX);
      let ghostAngleDelta = ((ghostAngleTarget - cart.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ghostAngleDelta = Math.max(-CONFIG.donkey.turnSpeed * dt, Math.min(CONFIG.donkey.turnSpeed * dt, ghostAngleDelta));
      const ghostAngle = cart.angle + ghostAngleDelta;
      const ghostCartX = ghostDonkeyX - Math.cos(ghostAngle) * CONFIG.donkey.cartDistance;
      const ghostCartY = ghostDonkeyY - Math.sin(ghostAngle) * CONFIG.donkey.cartDistance;
      const ghostMargin = CONFIG.map.wall + CONFIG.cart.wallMargin;
      const ghostWithinMap = ghostCartX >= ghostMargin && ghostCartY >= ghostMargin
        && ghostCartX <= this.world - ghostMargin && ghostCartY <= this.world - ghostMargin
        && ghostDonkeyX >= CONFIG.map.wall + CONFIG.donkey.collisionRadius
        && ghostDonkeyY >= CONFIG.map.wall + CONFIG.donkey.collisionRadius
        && ghostDonkeyX <= this.world - CONFIG.map.wall - CONFIG.donkey.collisionRadius
        && ghostDonkeyY <= this.world - CONFIG.map.wall - CONFIG.donkey.collisionRadius;
      const ghostOutsideLake = !isInsideLake(this.state.lake, ghostDonkeyX, ghostDonkeyY, CONFIG.donkey.collisionRadius)
        && !isInsideLake(this.state.lake, ghostCartX, ghostCartY, CONFIG.cart.collisionRadius);
      if (ghostWithinMap && ghostOutsideLake && ghostTravel > 0) {
        this.recordCartProficiencyDistance(Math.hypot(ghostCartX - cart.x, ghostCartY - cart.y));
        cart.x = ghostCartX;
        cart.y = ghostCartY;
        cart.angle = ghostAngle;
        cart.wheelPhase = (cart.wheelPhase + ghostTravel / CONFIG.donkey.wheelRadius) % (Math.PI * 2);
        cart.moving = true;
        this.donkeyMovingUntil = this.elapsed + 0.4;
        return;
      }
      this.donkeyGhostMode = false;
      this.donkeyGhostBestDistance = cartPlayerDistance;
      this.donkeyGhostStuckElapsed = 0;
    }
    const playerInsideSoftObstacle = (obstacle: Vec & { radius: number }) =>
      Math.hypot(feet.x - obstacle.x, feet.y - obstacle.y)
        <= obstacle.radius + CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance;
    const lakeSoftBypassed = isInsideLake(
      this.state.lake, feet.x, feet.y,
      CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance,
    );
    const wallSoftBypassed = feet.x <= CONFIG.map.wall + CONFIG.donkey.wallSoftDistance
      || feet.y <= CONFIG.map.wall + CONFIG.donkey.wallSoftDistance
      || feet.x >= this.world - CONFIG.map.wall - CONFIG.donkey.wallSoftDistance
      || feet.y >= this.world - CONFIG.map.wall - CONFIG.donkey.wallSoftDistance;

    let sideObstacle: (Vec & { radius: number }) | undefined;
    let sideObstacleFromCart = false;
    let sideObstacleOriginX = donkeyX;
    let sideObstacleOriginY = donkeyY;
    let nearestForward = Infinity;
    for (const obstacle of nearbyObstacles) {
      if (playerInsideSoftObstacle(obstacle)) continue;
      const ox = obstacle.x - donkeyX, oy = obstacle.y - donkeyY;
      const forward = ox * directionX + oy * directionY;
      const lateral = Math.abs(ox * directionY - oy * directionX);
      const softRadius = CONFIG.donkey.collisionRadius + obstacle.radius + CONFIG.donkey.obstacleClearance;
      if (forward > 0 && forward <= softRadius + CONFIG.donkey.cartDistance && lateral <= softRadius && forward < nearestForward) {
        nearestForward = forward;
        sideObstacle = obstacle;
        sideObstacleFromCart = false;
        sideObstacleOriginX = donkeyX;
        sideObstacleOriginY = donkeyY;
      }

      // Durante o contorno do lago, a carroça pode alcançar uma árvore
      // que já ficou atrás do burrinho, mas ainda está à frente do reboque.
      if (waypoint) {
        const cartOx = obstacle.x - cart.x, cartOy = obstacle.y - cart.y;
        const cartForward = cartOx * directionX + cartOy * directionY;
        const cartDistanceToObstacle = Math.hypot(cartOx, cartOy);
        const cartSoftRadius = CONFIG.cart.collisionRadius + obstacle.radius + CONFIG.donkey.obstacleClearance;
        if (cartForward > 0 && cartDistanceToObstacle <= cartSoftRadius + CONFIG.donkey.cartDistance
          && cartDistanceToObstacle < nearestForward) {
          nearestForward = cartDistanceToObstacle;
          sideObstacle = obstacle;
          sideObstacleFromCart = true;
          sideObstacleOriginX = cart.x;
          sideObstacleOriginY = cart.y;
        }
      }
    }
    if (!lakeSoftBypassed && isInsideLake(
      this.state.lake,
      donkeyX + directionX * (CONFIG.donkey.cartDistance + CONFIG.donkey.obstacleClearance),
      donkeyY + directionY * (CONFIG.donkey.cartDistance + CONFIG.donkey.obstacleClearance),
      CONFIG.donkey.collisionRadius + CONFIG.donkey.obstacleClearance,
    )) {
      sideObstacle ??= { x: donkeyX + directionX * CONFIG.donkey.cartDistance, y: donkeyY + directionY * CONFIG.donkey.cartDistance, radius: CONFIG.donkey.obstacleClearance };
    }

    const rigidClear = (x: number, y: number, radius: number) => {
      const wall = CONFIG.map.wall;
      if (x < wall + radius || y < wall + radius || x > this.world - wall - radius || y > this.world - wall - radius) return false;
      if (isInsideLake(this.state.lake, x, y, radius)) return false;
      for (const obstacle of nearbyObstacles) {
        if (Math.hypot(x - obstacle.x, y - obstacle.y) < radius + obstacle.radius) return false;
      }
      return true;
    };
    if (sideObstacle && this.donkeyAvoidTimer <= 0) {
      const straightDonkeyX = donkeyX + directionX * travel;
      const straightDonkeyY = donkeyY + directionY * travel;
      let straightTurn = ((Math.atan2(directionY, directionX) - cart.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      straightTurn = Math.max(-CONFIG.donkey.turnSpeed * dt, Math.min(CONFIG.donkey.turnSpeed * dt, straightTurn));
      const straightAngle = cart.angle + straightTurn;
      const straightCartX = straightDonkeyX - Math.cos(straightAngle) * CONFIG.donkey.cartDistance;
      const straightCartY = straightDonkeyY - Math.sin(straightAngle) * CONFIG.donkey.cartDistance;
      const straightPathFree = rigidClear(straightDonkeyX, straightDonkeyY, CONFIG.donkey.collisionRadius)
        && rigidClear(straightCartX, straightCartY, CONFIG.cart.collisionRadius)
        && straightCartX >= margin && straightCartY >= margin
        && straightCartX <= this.world - margin && straightCartY <= this.world - margin;
      if (straightPathFree || sideObstacleFromCart) {
        const cross = directionX * (sideObstacle.y - sideObstacleOriginY)
          - directionY * (sideObstacle.x - sideObstacleOriginX);
        this.donkeyAvoidSide = cross >= 0 ? -1 : 1;
        this.donkeyAvoidTimer = CONFIG.donkey.avoidSideDuration;
      }
    }
    const angleOffsets: number[] = [0];
    for (let degrees = CONFIG.donkey.candidateAngleStep; degrees <= CONFIG.donkey.maxCandidateAngle; degrees += CONFIG.donkey.candidateAngleStep) {
      const radians = degrees * Math.PI / 180;
      angleOffsets.push(this.donkeyAvoidSide * radians, -this.donkeyAvoidSide * radians);
    }
    const maxTurn = CONFIG.donkey.turnSpeed * dt;
    const softClear = (x: number, y: number, radius: number) => {
      if (!wallSoftBypassed && (
        x < CONFIG.map.wall + radius + CONFIG.donkey.wallSoftDistance
        || y < CONFIG.map.wall + radius + CONFIG.donkey.wallSoftDistance
        || x > this.world - CONFIG.map.wall - radius - CONFIG.donkey.wallSoftDistance
        || y > this.world - CONFIG.map.wall - radius - CONFIG.donkey.wallSoftDistance
      )) return false;
      if (!lakeSoftBypassed && isInsideLake(this.state.lake, x, y, radius + CONFIG.donkey.obstacleClearance)) return false;
      for (const obstacle of nearbyObstacles) {
        if (playerInsideSoftObstacle(obstacle)) continue;
        if (Math.hypot(x - obstacle.x, y - obstacle.y) < radius + obstacle.radius + CONFIG.donkey.obstacleClearance) return false;
      }
      return true;
    };
    let moved = false;
    // Primeiro tenta preservar a zona de contorno; se ela bloquear todos os caminhos,
    // aceita qualquer candidato fora da zona rígida para não deixar a carroça imobilizar o burrinho.
    for (const enforceSoftClearance of [true, false]) {
      for (const offset of angleOffsets) {
        const candidateAngle = Math.atan2(directionY, directionX) + offset;
        const moveX = Math.cos(candidateAngle), moveY = Math.sin(candidateAngle);
        const nextDonkeyX = donkeyX + moveX * travel;
        const nextDonkeyY = donkeyY + moveY * travel;
        let angleDelta = ((candidateAngle - cart.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        angleDelta = Math.max(-maxTurn, Math.min(maxTurn, angleDelta));
        const nextAngle = cart.angle + angleDelta;
        const nextCartX = nextDonkeyX - Math.cos(nextAngle) * CONFIG.donkey.cartDistance;
        const nextCartY = nextDonkeyY - Math.sin(nextAngle) * CONFIG.donkey.cartDistance;
        if (nextCartX < margin || nextCartY < margin || nextCartX > this.world - margin || nextCartY > this.world - margin) continue;
        if (!rigidClear(nextDonkeyX, nextDonkeyY, CONFIG.donkey.collisionRadius)
          || !rigidClear(nextCartX, nextCartY, CONFIG.cart.collisionRadius)) continue;
        if (enforceSoftClearance && (!softClear(nextDonkeyX, nextDonkeyY, CONFIG.donkey.collisionRadius)
          || !softClear(nextCartX, nextCartY, CONFIG.cart.collisionRadius))) continue;

        this.recordCartProficiencyDistance(Math.hypot(nextCartX - cart.x, nextCartY - cart.y));
        cart.x = nextCartX;
        cart.y = nextCartY;
        cart.angle = nextAngle;
        cart.wheelPhase = (cart.wheelPhase + travel / CONFIG.donkey.wheelRadius) % (Math.PI * 2);
        moved = true;
        break;
      }
      if (moved) break;
    }
    if (moved && !this.state.player.moving) {
      const progress = (cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance - donkeyX) * directionX
        + (cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance - donkeyY) * directionY;
      this.donkeyProgressSamples.push({ time: this.donkeyClock, progress });
    } else if (!this.state.player.moving) {
      this.donkeyProgressSamples.push({ time: this.donkeyClock, progress: 0 });
    }

    if (!this.state.player.moving) {
      const cutoff = this.donkeyClock - CONFIG.donkey.stallWindow;
      this.donkeyProgressSamples = this.donkeyProgressSamples.filter(sample => sample.time >= cutoff);
      if (this.donkeyClock >= CONFIG.donkey.stallWindow) {
        const recentProgress = this.donkeyProgressSamples.reduce((sum, sample) => sum + sample.progress, 0);
        const threshold = targetSpeed * CONFIG.donkey.stallWindow * CONFIG.donkey.stallProgressRatio;
        if (recentProgress < threshold && this.donkeyProgressSamples[0]?.time <= cutoff + dt) {
          this.donkeyStalled = true;
          this.donkeyStallDistance = distance;
          this.donkeySpeed = 0;
        }
      }
    } else {
      this.donkeyProgressSamples = [];
    }
    this.updateDonkeyMoving(this.donkeyStalled);
  }
  private placeCart() {
    const margin = CONFIG.map.wall + CONFIG.cart.wallMargin;
    for (let attempt = 0; attempt < 1200; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.house.playerClearRadius) continue;
      if (Math.hypot(x - this.state.house.x, y - this.state.house.y) < CONFIG.cart.minimumHouseDistance) continue;
      if (this.state.trees.some(tree => Math.hypot(x - this.treeBase(tree).x, y - this.treeBase(tree).y) < 38 + this.treeFootprintRadius(tree))) continue;
      this.state.cart = {
        x, y, angle: Math.PI, wheelPhase: 0, following: true, moving: false,
        stage: 'broken', health: 0, maxHealth: CONFIG.cart.maxHealth,
        everBuilt: false, carried: false, inventory: [],
      };
      return;
    }
    this.state.cart = {
      x: this.world * 0.75, y: this.world * 0.25, angle: Math.PI,
      wheelPhase: 0, following: true, moving: false, stage: 'broken', health: 0,
      maxHealth: CONFIG.cart.maxHealth, everBuilt: false, carried: false, inventory: [],
    };
  }
  toggleCamera() { if (this.state.dead) return; this.state.cameraFull = !this.state.cameraFull; this.emit(); }
  toggleRange() { if (this.state.dead) return; this.state.showRange = !this.state.showRange; this.emit(); }

  setAimInput(x: number, y: number): void {
    if (this.paused || this.state.dead || !this.getDayNightState().isNight) { this.aim = null; return; }
    const nextAim = normalizeAimVector(x, y, CONFIG.aimAssist.deadzone);
    if (nextAim) this.aim = nextAim;
  }

  clearAim(): void { this.aim = null; }

  setPerfDiagnosticsEnabled(enabled: boolean) {
    this.perfDiagnosticsEnabled = enabled;
    this.perfDiagnostics = {
      moveEnemiesMs: 0, moveEnemiesCalls: 0, separateEnemiesMs: 0, separateCalls: 0,
      hostileCountTotal: 0, hostileCountMax: 0, candidatePairs: 0, overlapPairs: 0,
      pushes: 0, iterations: 0, maxCellOccupancy: 0,
    };
  }

  getPerfDiagnostics() {
    let liveSlimes = 0;
    let wildlife = 0;
    for (const enemy of this.state.enemies) {
      if (enemy.animalKind) wildlife += 1;
      else liveSlimes += 1;
    }
    const snapshot = {
      ...this.perfDiagnostics,
      liveSlimes,
      wildlife,
      totalEnemies: this.state.enemies.length,
      hordeTarget: this.hordeTarget,
      hordeSpawned: this.hordeSpawned,
    };
    this.perfDiagnostics = {
      moveEnemiesMs: 0, moveEnemiesCalls: 0, separateEnemiesMs: 0, separateCalls: 0,
      hostileCountTotal: 0, hostileCountMax: 0, candidatePairs: 0, overlapPairs: 0,
      pushes: 0, iterations: 0, maxCellOccupancy: 0,
    };
    return snapshot;
  }

  getAimInput(): AimVector | null {
    if (!this.getDayNightState().isNight) { this.aim = null; return null; }
    if (!this.aim || !CONFIG.aimAssist.classes.includes(this.state.classId as typeof CONFIG.aimAssist.classes[number])) return null;
    return { ...this.aim };
  }
  restart(startingMeals: CookingMeal[] = []) {
    this.exitFrozenForAbandon = false;
    this.paused = false;
    const classId = this.state.classId;
    this.stop(); this.clearAim(); this.authorizedHouseWithdrawals = {}; this.randomState = this.seed; this.state = this.freshState(classId); this.pendingRockRemovalId = null; this.classUsage = createEmptyClassUsage(); this.state.house.inventory = readHouseStorage(); this.jabuticabaSunsetChecked = false; this.local.mageAttackCount = 0; this.local.warriorAttackCount = 0; this.local.archerHealArrowCount = 0; this.nextId = 1; this.nextRockClusterId = 1; this.hordeTarget = 0; this.hordeSpawned = 0; this.hordeScheduled = 0; this.nightNumber = 0; this.phase = 'day'; this.phaseElapsed = 0; this.duskSignaled = false; this.treeSpawnCountdown = 0; this.rockSpawnCountdown = 0; this.cottonSpawnCountdown = 0; this.chickenSpawnCountdown = 0; this.wolfSpawnCountdown = 0; this.local.attackTimer = 0; this.local.combatLockTimer = 0; this.local.gatheringTimer = 0; this.local.knifeHitTimer = 0; this.local.stepSpeed = 0;
    this.donkeySpeed = 0; this.donkeyMovingUntil = 0; this.state.cart.moving = false; this.donkeyCalled = false; this.donkeyCallCooldownUntil = 0; this.donkeyNeighAt = null; this.donkeyWorkNeighAt = null; this.donkeyAvoidSide = 1; this.donkeyAvoidTimer = 0; this.donkeyProgressSamples = []; this.donkeyStalled = false; this.donkeyStallDistance = 0; this.donkeyClock = 0; this.cartProficiencyDistanceRemainder = 0; this.weaponKillProficiencyRemainders = {};
    this.elapsed = 0; this.growthTickAccumulator = 0; this.growthRevision = 0; this.resourceGrowthQueue.clear(); this.growthResourceById.clear(); this.campSlotObstructionRevision = 0; this.campSlotStaticBlockedCache.clear(); this.inventoryResourceTotalsCache = null; this.refineryProcessTimer = 0; this.tecelariaProcessTimer = 0; this.tecelariaHideProcessTimer = 0; this.campfireCartAutomation = false; this.campfireCartProductionMode = false; this.campfireAutomationOutputReserve.clear(); this.local.healthTransitionRemaining = 0; this.local.healthTransitionRate = 0;
    this.fishingTimer = 0; this.state.fishing = false; this.local.enemyDamageTimer = 0; this.local.druidBasicHitCount = 0; this.local.druidKillsSinceOrb = 0; this.local.druidOrbHealTimer = 0; this.local.dailyMealHealed = 0; this.local.keys.clear(); this.local.input = { x: 0, y: 0 }; this.initializeDayNight(); this.placeHouse(); this.placeCart(); this.placeRefinery(); this.placeTecelaria(); this.placeLake(); this.spawnInitialTrees(); this.treeSpawnCountdown = CONFIG.trees.spawnInterval; this.spawnInitialRocks(); this.rockSpawnCountdown = this.rockSpawnDuration(); this.spawnInitialCottonPlants(); this.cottonSpawnCountdown = CONFIG.cotton.spawnInterval; this.spawnInitialVegetables(); this.vegetableSpawnCountdown = CONFIG.vegetables.spawnInterval; this.spawnInitialWildlife(); this.chickenSpawnCountdown = CONFIG.wildlife.chickens.spawnInterval; this.wolfSpawnCountdown = CONFIG.wildlife.wolves.spawnInterval; this.activateStartingMeals(startingMeals); this.start(); this.emit();
  }

  private emit() { this.normalizeCartInventoryState(); this.onUpdate({ ...this.state, lake: { ...this.state.lake }, player: { ...this.state.player }, house: { ...this.state.house, inventory: this.state.house.inventory.map(stack => ({ ...stack })) }, campfire: this.state.campfire ? { ...this.state.campfire } : null, campfireProduction: this.state.campfireProduction ? { ...this.state.campfireProduction, superiorWoodOutputs: this.state.campfireProduction.superiorWoodOutputs.map(stack => ({ ...stack })) } : null, activeMeals: this.state.activeMeals.map(meal => ({ ...meal, effects: { ...meal.effects }, ingredients: meal.ingredients.map(item => ({ ...item })) })), refinery: { ...this.state.refinery, stoneBuffer: this.state.refinery.stoneBuffer.map(stack => ({ ...stack })), outputInventory: this.state.refinery.outputInventory.map(stack => ({ ...stack })) }, tecelaria: { ...this.state.tecelaria, cottonBuffer: this.state.tecelaria.cottonBuffer.map(stack => ({ ...stack })), hideBuffer: this.state.tecelaria.hideBuffer.map(stack => ({ ...stack })), productionQueue: this.state.tecelaria.productionQueue.map(job => ({ ...job })), outputInventory: this.state.tecelaria.outputInventory.map(stack => ({ ...stack })) }, cart: { ...this.state.cart, inventory: this.state.cart.inventory.map(stack => ({ ...stack })) }, enemies: this.state.enemies.map(enemy => enemy.animalKind ? { ...enemy } : enemy), trees: [...this.state.trees], jabuticabaTree: this.state.jabuticabaTree ? { ...this.state.jabuticabaTree } : null, christmasTree: this.state.christmasTree ? { ...this.state.christmasTree } : null, jabuticabaDrops: [...this.state.jabuticabaDrops], rocks: [...this.state.rocks], cottonPlants: [...this.state.cottonPlants], vegetablePlants: [...this.state.vegetablePlants], woodDrops: [...this.state.woodDrops], charcoalDrops: this.state.charcoalDrops.map(drop => ({ ...drop })), stoneDrops: [...this.state.stoneDrops], cottonDrops: [...this.state.cottonDrops], vegetableDrops: [...this.state.vegetableDrops], linenDrops: [...this.state.linenDrops], refinedLeatherDrops: [...this.state.refinedLeatherDrops], bronzeDrops: [...this.state.bronzeDrops], wildlifeDrops: [...this.state.wildlifeDrops], coreDrops: this.state.coreDrops.map(drop => ({ ...drop, core: { ...drop.core } })), coinDrops: this.state.coinDrops.map(drop => ({ ...drop })), discardedDrops: this.state.discardedDrops.map(drop => ({ ...drop })), inventory: this.state.inventory.map(stack => ({ ...stack })), xpOrbs: [...this.state.xpOrbs], healingOrbs: [...this.state.healingOrbs], shots: [...this.state.shots], explosions: [...this.state.explosions], floatingDamage: [...this.state.floatingDamage], proficiencyActivity: this.state.proficiencyActivity.map(activity => ({ ...activity })), dyingEnemies: this.state.dyingEnemies.map(enemy => ({ ...enemy })) }); }

  // Só valores apresentados na interface participam da comparação; posições e animações ficam no Canvas.
  private visibleStateKey() {
    const s = this.state;
    const feet = playerFeet(s.player);
    const campfireNear = s.campfire
      ? Math.hypot(feet.x - s.campfire.x, feet.y - s.campfire.y) <= CONFIG.house.interactRadius
      : false;
    const chestBuildStatus = this.getChestBuildStatus();
    const refineryBuildStatus = this.getRefineryCampStatus();
    const tecelariaBuildStatus = this.getTecelariaCampStatus();
    return [
      s.player.hp, s.player.maxHp, s.player.level, s.activeMeals.map(meal => `${meal.id}:${Math.ceil(meal.remainingSeconds)}`).join(','),
      s.player.xp, s.player.nextXp, s.proficiencyActivity.map(activity => `${activity.key}:${activity.level}:${activity.progressRatio}:${activity.isMaxLevel}`).join(','), this.growthRevision, s.wave, s.dayNight, s.dayNight === 'dawn' || (s.dayNight === 'day' && s.phaseElapsed >= CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration) ? Math.floor(s.phaseElapsed * 10) / 10 : '', s.nightNumber, s.inventory.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.enemies.length, s.wildlifeDrops.length, s.coreDrops.map(drop => drop.id).join(','), s.coinDrops.map(drop => drop.id).join(','), s.discardedDrops.map(drop => drop.id).join(','), s.trees.length, s.jabuticabaTree?.hits ?? 0, s.christmasTree?.inactive ?? false, s.christmasTree?.swing ?? 0, s.jabuticabaDrops.length, s.charcoalDrops.map(drop => `${drop.id}:${drop.quantity}`).join(','), s.campfireProduction ? 1 : 0, s.rocks.length, s.cottonPlants.length, s.vegetablePlants.length, s.woodDrops.length, s.stoneDrops.length, s.cottonDrops.length, s.vegetableDrops.length, s.linenDrops.length, ...(s.refinedLeatherDrops.length || s.tecelaria.hideBuffer.length || s.tecelaria.hideProcessed || s.tecelaria.refinedLeatherProduced ? [s.refinedLeatherDrops.length, s.tecelaria.hideBuffer.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.tecelaria.hideProcessed, s.tecelaria.refinedLeatherProduced] : []), s.bronzeDrops.length, s.weapon, s.classId, s.healingOrbs.length, s.fishing, s.fishingProgress, s.showRange, campfireNear, chestBuildStatus.ok ? 'ready' : chestBuildStatus.reason, refineryBuildStatus.ok ? 'ready' : refineryBuildStatus.reason, tecelariaBuildStatus.ok ? 'ready' : tecelariaBuildStatus.reason,
      Math.hypot(playerFeet(s.player).x - s.house.x, playerFeet(s.player).y - s.house.y) <= CONFIG.house.interactRadius, Math.hypot(playerFeet(s.player).x - s.refinery.x, playerFeet(s.player).y - s.refinery.y) <= CONFIG.refinery.interactRadius, Math.hypot(playerFeet(s.player).x - s.tecelaria.x, playerFeet(s.player).y - s.tecelaria.y) <= CONFIG.tecelaria.interactRadius, Math.hypot(playerFeet(s.player).x - s.cart.x, playerFeet(s.player).y - s.cart.y) <= CONFIG.cart.interactRadius, s.house.woodDelivered, s.house.built, s.refinery.woodDelivered, s.refinery.stoneDelivered, s.refinery.built, s.refinery.stoneStock, s.refinery.stoneBuffer.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.refinery.woodStock, s.refinery.outputInventory.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.refinery.stonesProcessed, s.refinery.tinProduced, s.tecelaria.bronzeDelivered, s.tecelaria.woodDelivered, s.tecelaria.cottonDelivered, s.tecelaria.stoneDelivered, s.tecelaria.built, s.tecelaria.cottonBuffer.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.tecelaria.hideBuffer.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.tecelaria.outputInventory.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.tecelaria.cottonProcessed, s.tecelaria.linenProduced, s.tecelaria.hideProcessed, s.tecelaria.refinedLeatherProduced, s.bronzeDrops.length, s.cart.x, s.cart.y, s.cart.angle, s.cart.wheelPhase, s.cart.following, s.cart.moving, Math.hypot(playerFeet(s.player).x - (s.cart.x + Math.cos(s.cart.angle) * CONFIG.donkey.cartDistance), playerFeet(s.player).y - (s.cart.y + Math.sin(s.cart.angle) * CONFIG.donkey.cartDistance)) <= CONFIG.cart.interactRadius, s.cart.stage, s.cart.health, s.cart.maxHealth, s.cart.everBuilt, s.cart.carried, s.cart.inventory.map(stack => `${stack.itemId}:${stack.quantity}`).join(','), s.cameraFull, s.dead, s.kills, s.wolvesKilled ?? 0, s.chickensKilled ?? 0,
    ].join('|');
  }

  private loop = (now: number) => {
    if (this.state.dead || this.paused || this.exitFrozenForAbandon) return;
    const dt = Math.min((now - this.lastTime) / 1000, 0.04); this.lastTime = now;
    this.step(dt);
    if (this.state.dead) { this.stop(); return; }
    this.animation = requestAnimationFrame(this.loop);
  };
  private updateCampfireProduction(dt: number): void {
    const production = this.state.campfireProduction;
    if (this.campfireCartProductionMode) {
      if (!this.campfireCartAutomation) return;
      const campfire = this.state.campfire;
      const cart = this.state.cart;
      const radius = CONFIG.house.interactRadius;
      if (this.state.dead || !campfire || !this.state.house.built || !this.state.refinery.built
        || !this.state.tecelaria.built || cart.stage !== 'built' || cart.carried || cart.moving
        || Math.hypot(cart.x - campfire.x, cart.y - campfire.y) > radius) {
        this.campfireCartAutomation = false;
        this.emit();
        return;
      }

      if (!production) {
        const next = this.beginCampfireCartAutomationBatch();
        if (!next.ok) this.emit();
        return;
      }
      production.elapsedSeconds = Math.min(production.totalSeconds, production.elapsedSeconds + dt);
      if (production.elapsedSeconds + 1e-9 < production.totalSeconds) return;

      const limits = getCartLimits(CART_LEVEL);
      const returned = tryAddCartOutputBatch(cart.inventory, [
        { itemId: 'charcoal', quantity: production.charcoalOutput },
        ...production.superiorWoodOutputs,
      ], { maxSlots: limits.slots, maxTotal: limits.capacity });
      if (!returned.ok) {
        this.campfireCartAutomation = false;
        this.emit();
        return;
      }

      cart.inventory = returned.inventory;
      for (const output of production.superiorWoodOutputs) {
        this.campfireAutomationOutputReserve.set(
          output.itemId,
          (this.campfireAutomationOutputReserve.get(output.itemId) ?? 0) + output.quantity,
        );
      }
      this.state.campfireProduction = null;
      const next = this.beginCampfireCartAutomationBatch();
      if (!next.ok) {
        this.campfireCartAutomation = false;
        this.campfireCartProductionMode = false;
      }
      this.emit();
      return;
    }

    if (!production) return;
    production.elapsedSeconds = Math.min(production.totalSeconds, production.elapsedSeconds + dt);
    if (production.elapsedSeconds + 1e-9 < production.totalSeconds) return;

    const campfire = this.state.campfire;
    if (campfire && production.charcoalOutput > 0) {
      this.state.charcoalDrops.push({
        id: this.nextId++,
        x: campfire.x + 22,
        y: campfire.y + 30,
        quantity: production.charcoalOutput,
        age: 0,
      });
    }
    if (campfire) {
      for (const output of production.superiorWoodOutputs) {
        const rarity = getItemRarity(output.itemId);
        this.state.woodDrops.push({
          id: this.nextId++, x: campfire.x + 22, y: campfire.y + 30,
          amount: output.quantity, age: 0, rarity,
        });
      }
    }
    this.state.campfireProduction = null;
    this.emit();
  }

  private update(dt: number) {
    this.floatingDamageBatchCount = 0;
    this.enemyFloatingDamageBatchCount = 0;
    this.enemyFloatingDamageHitCount = 0;
    this.enemyFloatingDamageHitCounts.fill(0);
    for (let index = 0; index < 5; index++) this.enemyFloatingDamageBatch[index] = undefined as unknown as FloatingDamage;
    this.updatingFloatingDamage = true;
    this.state.activeMeals = this.state.activeMeals
      .map(meal => ({ ...meal, remainingSeconds: Math.max(0, meal.remainingSeconds - dt) }))
      .filter(meal => meal.remainingSeconds > 0);
    const healingWindowSeconds = CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration;
    const healingSeconds = this.phase === 'day'
      ? Math.min(dt, Math.max(0, healingWindowSeconds - this.phaseElapsed))
      : 0;
    if (healingSeconds > 0 && healingWindowSeconds > 0) {
      const healingPerSecond = this.state.activeMeals.reduce(
        (maximum, meal) => Math.max(maximum, meal.effects.healingPerSecond ?? 0),
        0,
      );
      const missingHealth = Math.max(0, this.state.player.maxHp - this.state.player.hp);
      const appliedHealing = Math.min(healingPerSecond * healingSeconds, missingHealth);
      if (appliedHealing > 0) {
        const actualHealing = this.healPlayer(appliedHealing, 'tomato-soup');
        this.local.dailyMealHealed += actualHealing;
      }
    }
    this.elapsed += dt;
    this.state.elapsed = this.elapsed;
    this.updateResourceGrowth(dt);
    if (this.phase === 'day') {
      if (this.nightInvocationRemainingSeconds > 0) {
        this.nightInvocationRemainingSeconds = Math.max(0, this.nightInvocationRemainingSeconds - dt);
        if (this.nightInvocationRemainingSeconds <= 1e-9) this.finishNightInvocation();
      } else {
      const previousPhaseElapsed = this.phaseElapsed;
      this.phaseElapsed += dt;
      if (!this.duskSignaled && this.phaseElapsed >= CONFIG.dayNight.dayDuration - CONFIG.dayNight.duskAudioSeconds) {
        this.duskSignaled = true;
        this.onDiagnostic?.('dusk', this.elapsed);
        this.onSound?.({ type: 'dayNight', phase: 'dusk' });
      }
      const sunsetAt = CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration;
      if (!this.jabuticabaSunsetChecked && previousPhaseElapsed < sunsetAt && this.phaseElapsed >= sunsetAt) {
        this.jabuticabaSunsetChecked = true;
        this.trySpawnJabuticabaTree();
      }
      if (this.phaseElapsed >= CONFIG.dayNight.dayDuration) {
        this.trySpawnJabuticabaTree();
        this.phase = 'night';
        this.phaseElapsed = 0;
        this.onDiagnostic?.('night', this.elapsed);
        this.onDiagnostic?.('beginNight', this.elapsed);
        this.beginNight();
      }
      }
    } else if (this.phase === 'night') {
      this.phaseElapsed += dt;
    } else {
      this.phaseElapsed += dt;
      if (this.phaseElapsed >= CONFIG.dayNight.transitionDuration) {
        this.phase = 'day';
        this.phaseElapsed = 0;
        this.onDiagnostic?.('day', this.elapsed);
        this.local.dailyMealHealed = 0;
        this.duskSignaled = false;
      }
    }
    let floatingDamageWrite = 0;
    for (let read = 0; read < this.state.floatingDamage.length; read++) {
      const text = this.state.floatingDamage[read]!;
      text.age += dt;
      if (text.pulseRemaining !== undefined && text.pulseRemaining > 0) {
        text.pulseRemaining = Math.max(0, text.pulseRemaining - dt);
      }
      if (text.age < text.duration) this.state.floatingDamage[floatingDamageWrite++] = text;
    }
    this.state.floatingDamage.length = floatingDamageWrite;
    let proficiencyActivityWrite = 0;
    for (let read = 0; read < this.state.proficiencyActivity.length; read++) {
      const activity = this.state.proficiencyActivity[read]!;
      if (read < 3) {
        activity.remainingSeconds = Math.max(0, activity.remainingSeconds - dt);
        if (activity.remainingSeconds <= 1e-6) continue;
      } else {
        activity.remainingSeconds = 0;
      }
      this.state.proficiencyActivity[proficiencyActivityWrite++] = activity;
    }
    this.state.proficiencyActivity.length = proficiencyActivityWrite;
    this.syncProficiencyActivityQueue();

    let explosionsWrite = 0;
    for (let read = 0; read < this.state.explosions.length; read++) {
      const effect = this.state.explosions[read]!;
      effect.age += dt;
      if (effect.age < effect.duration) this.state.explosions[explosionsWrite++] = effect;
    }
    this.state.explosions.length = explosionsWrite;

    let dyingEnemiesWrite = 0;
    for (let read = 0; read < this.state.dyingEnemies.length; read++) {
      const enemy = this.state.dyingEnemies[read]!;
      enemy.deathAge += dt;
      if (enemy.deathAge < 0.48) this.state.dyingEnemies[dyingEnemiesWrite++] = enemy;
    }
    this.state.dyingEnemies.length = dyingEnemiesWrite;
    this.local.attackTimer += dt; this.local.combatLockTimer = Math.max(0, this.local.combatLockTimer - dt); this.local.gatheringTimer += dt; this.local.enemyDamageTimer -= dt;
    this.local.druidBlessingRemaining = Math.max(0, this.local.druidBlessingRemaining - dt);
    if (this.local.druidBlessingRemaining <= 0) {
      this.local.druidBlessingSpeedBonus = 0;
      this.local.druidBlessingDamageReduction = 0;
    }
    const p = this.state.player;
    const previousPlayerPosition = { x: p.x, y: p.y };
    let dx = this.local.input.x, dy = this.local.input.y;
    if (this.local.keys.has('a') || this.local.keys.has('arrowleft')) dx -= 1;
    if (this.local.keys.has('d') || this.local.keys.has('arrowright')) dx += 1;
    if (this.local.keys.has('w') || this.local.keys.has('arrowup')) dy -= 1;
    if (this.local.keys.has('s') || this.local.keys.has('arrowdown')) dy += 1;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) { dx /= mag; dy /= mag; }
    this.state.player.moving = mag > 0.08;
    if (this.state.player.moving) {
      const directionLength = Math.hypot(dx, dy) || 1;
      this.state.player.facingX = dx / directionLength;
      this.state.player.facingY = dy / directionLength;
    }
    // A arma e o ponto de saída ficam no mesmo lado enquanto houver um alvo ao alcance.
    const rangedWeapon = CONFIG.weapons[this.state.weapon];
    const hasRangedTarget = this.state.enemies.some(enemy =>
      !enemy.animalKind && Math.hypot(enemy.x - p.x, enemy.y - p.y) <= rangedWeapon.range
    );
    if (!hasRangedTarget) {
      if (p.facingX < -0.35) this.local.weaponSide = 1;
      else if (p.facingX > 0.35) this.local.weaponSide = -1;
    }
    const speed = this.getPlayerMoveSpeed();
    p.x = this.clamp(p.x + dx * speed * dt, CONFIG.map.wall + CONFIG.player.radius, this.world - CONFIG.map.wall - CONFIG.player.radius);
    this.resolvePlayerObstacles(p, false);
    p.y = this.clamp(p.y + dy * speed * dt, CONFIG.map.wall + CONFIG.player.radius, this.world - CONFIG.map.wall - CONFIG.player.footRadius - CONFIG.player.footOffset);
    this.resolvePlayerObstacles(p, false);
    const playerSpeed = dt > 0 ? Math.hypot(p.x - previousPlayerPosition.x, p.y - previousPlayerPosition.y) / dt : 0;
    const traveledDistance = Math.hypot(p.x - previousPlayerPosition.x, p.y - previousPlayerPosition.y);
    const expectedDistance = Math.hypot(dx, dy) * speed * dt;
    const hasStepMovement = this.state.player.moving && !this.state.dead && p.hp > 0
      && expectedDistance > 0 && traveledDistance >= expectedDistance * 0.15;

    if (hasStepMovement) {
      const actualSpeed = dt > 0 ? traveledDistance / dt : 0;
      const smoothing = dt > 0 ? 1 - Math.exp(-dt / 0.12) : 1;
      this.local.stepSpeed = this.local.stepSpeed > 0
        ? this.local.stepSpeed + (actualSpeed - this.local.stepSpeed) * smoothing
        : actualSpeed;

      const previousStepIndex = Math.floor(this.state.walkPhase / Math.PI);
      this.state.walkPhase += traveledDistance / 52 * Math.PI;
      const currentStepIndex = Math.floor(this.state.walkPhase / Math.PI);
      if (currentStepIndex > previousStepIndex) {
        const interval = 52 / Math.max(40, this.local.stepSpeed);
        const stepPhase = this.getDayNightState();
        const transition = CONFIG.dayNight.transitionDuration;
        const night = Math.max(0, Math.min(1, stepPhase.isNight
          ? (CONFIG.dayNight.dayDuration - stepPhase.phaseElapsed) / transition
          : (stepPhase.phaseElapsed - (CONFIG.dayNight.dayDuration - transition)) / transition));
        for (let stepIndex = previousStepIndex + 1; stepIndex <= currentStepIndex; stepIndex++) {
          const foot = stepIndex % 2 === 1 ? 'left' : 'right';
          this.onSound?.({ type: 'step', foot, carrying: this.state.cart.carried, night, interval });
        }
      }
    } else {
      this.local.stepSpeed *= dt > 0 ? Math.exp(-dt / 0.12) : 0;
    }
    this.updateDonkeyCart(dt);

    if (this.phase === 'night' && this.hordeTarget > 0) {
      const spawnWindow = CONFIG.dayNight.nightSpawnDuration;
      const progress = Math.min(1, this.phaseElapsed / spawnWindow);
      // Mantém a distribuição das cinco ondas atuais; o nascimento final ocorre até o fim da janela.
      const distribution = CONFIG.dayNight.spawnWaveDistribution;
      const stageProgress = progress * distribution.length;
      const completedStages = Math.min(distribution.length, Math.floor(stageProgress));
      let scheduledFraction = distribution.slice(0, completedStages).reduce((sum, share) => sum + share, 0);
      if (completedStages < distribution.length) {
        scheduledFraction += distribution[completedStages] * (stageProgress - completedStages);
      }
      const targetScheduled = Math.min(this.hordeTarget, Math.ceil(this.hordeTarget * scheduledFraction));
      // Só conta como nascimento agendado quando o inimigo realmente entra no mapa.
      if (this.hordeScheduled < targetScheduled && this.spawnHordeEnemy()) this.hordeScheduled += 1;
    }
    this.updateCampfireProduction(dt); this.updateDruidEffects(dt); this.updateTreeSpawner(dt); this.updateRockSpawner(dt); this.updateCottonSpawner(dt); this.updateVegetableSpawner(dt); this.updateWildlifeSpawner(dt); const moveEnemiesStartedAt = this.perfDiagnosticsEnabled ? performance.now() : 0; this.moveEnemies(dt); if (this.perfDiagnosticsEnabled) { this.perfDiagnostics.moveEnemiesMs += performance.now() - moveEnemiesStartedAt; this.perfDiagnostics.moveEnemiesCalls += 1; } this.moveShots(dt); this.state.swordSwingTimer = Math.max(0, this.state.swordSwingTimer - dt); this.state.treeChopTimer = Math.max(0, this.state.treeChopTimer - dt); this.state.rockMineTimer = Math.max(0, this.state.rockMineTimer - dt); if (this.state.rockMineTimer <= 0 && this.pendingRockRemovalId !== null) { const pendingId = this.pendingRockRemovalId; this.pendingRockRemovalId = null; const previousRockCount = this.state.rocks.length; this.state.rocks = this.state.rocks.filter(rock => rock.id !== pendingId); if (this.state.rocks.length !== previousRockCount) this.invalidateCampSlotObstructions(); } this.state.cottonHarvestTimer = Math.max(0, this.state.cottonHarvestTimer - dt); this.state.knifeSwingTimer = Math.max(0, this.state.knifeSwingTimer - dt); this.local.knifeHitTimer = Math.max(0, this.local.knifeHitTimer - dt); this.autoAttack(); this.autoKnife(); this.updateFishing(dt); this.autoGather(); this.collectXp(dt, playerSpeed); this.attractMaterials(dt, playerSpeed); this.collectWood(); this.collectStone(); this.collectCotton(); this.collectVegetables(); this.collectLinen(); this.collectRefinedLeather(); this.collectBronze(); this.collectWildlifeDrops(); this.collectCores(); this.collectCoins(); this.collectJabuticaba(); this.collectCharcoal(dt); this.processRefinery(dt); this.processTecelaria(dt);
    if (this.state.classId === 'druida') {
      this.local.druidOrbHealTimer -= dt;
      if (p.hp > 0 && p.hp / p.maxHp < 0.4 && this.state.healingOrbs.length > 0 && this.local.druidOrbHealTimer <= 0) {
        this.state.healingOrbs.shift(); this.healPlayer(this.getWeaponBaseDamage() * this.getCookingDamageMultiplier() * (1 + this.getDayNightState().vulnerability) * CONFIG.druidHeal.orbHealDamageFraction, 'druid-orb'); this.local.druidOrbHealTimer = 0.65;
      }
    } else {
      // Invariante: nenhuma habilidade/órbe do Druida pode sobreviver fora dessa classe.
      this.local.druidBasicHitCount = 0;
      this.local.druidKillsSinceOrb = 0;
      this.local.druidOrbHealTimer = 0;
      if (this.state.healingOrbs.length > 0) this.state.healingOrbs = [];
    }
    if (this.phase === 'night' && this.hordeSpawned >= this.hordeTarget && !this.state.enemies.some(enemy => !enemy.animalKind)) {
      if (this.cooperativeOptions?.waitForNightRelease) {
        if (!this.waitingForCooperativeNightRelease) {
          this.waitingForCooperativeNightRelease = true;
          this.cooperativeOptions.onNightComplete?.(this.nightNumber);
        }
      } else {
        this.phase = 'dawn';
        this.phaseElapsed = 0;
        this.duskSignaled = false;
        this.jabuticabaSunsetChecked = false;
      }
    }
    const previousPhase = this.state.dayNight;
    if (previousPhase !== this.phase) {
      if (this.phase === 'night') this.onSound?.({ type: 'dayNight', phase: 'night' });
      else if (this.phase === 'dawn') this.onSound?.({ type: 'dayNight', phase: 'day' });
    }
    this.state.dayNight = this.phase;
    this.state.phaseElapsed = this.getDayNightState().phaseElapsed;
    this.state.nightNumber = this.nightNumber;
    this.updateHealingLabelBucket(dt);
    // Trocas não criam mais HP pendente; a soma permanece como proteção defensiva.
    if (p.hp + this.local.healthTransitionRemaining <= 0) {
      p.hp = 0;
      this.local.healthTransitionRemaining = 0;
      this.local.healthTransitionRate = 0;
      this.state.dead = true;
      this.donkeyCalled = false;
      this.donkeyNeighAt = null;
    }
    this.updatingFloatingDamage = false;
    this.layoutFloatingDamageBatch();
  }

  private updateFishing(dt: number) {
    const feet = playerFeet(this.state.player);
    const edgeDistance = distanceToLakeEdge(this.state.lake, feet.x, feet.y);
    const nearShore = edgeDistance >= -12 && edgeDistance <= CONFIG.lake.fishingRange;
    const threatened = this.state.enemies.some(enemy => (!enemy.animalKind || enemy.animalKind === 'wolf') && Math.hypot(enemy.x - feet.x, enemy.y - feet.y) <= CONFIG.weapons[this.state.weapon].range);
    const gathering = this.state.treeChopTimer > 0
      || this.state.rockMineTimer > 0
      || this.state.cottonHarvestTimer > 0
      || this.state.knifeSwingTimer > 0;
    const canFish = nearShore && !this.state.player.moving && !gathering
      && !this.state.cart.carried && !threatened;
    if (!canFish) {
      this.fishingTimer = 0;
      this.state.fishing = false;
      this.state.fishingProgress = 0;
      return;
    }
    if (this.fishingTimer === 0) {
      const dx = this.state.lake.x - feet.x, dy = this.state.lake.y - feet.y;
      const length = Math.hypot(dx, dy) || 1;
      this.state.player.facingX = dx / length;
      this.state.player.facingY = dy / length;
    }
    const previousTimer = this.fishingTimer;
    this.fishingTimer += dt;
    const pullAt = CONFIG.lake.fishingVisibleDuration;
    if (previousTimer < pullAt && this.fishingTimer >= pullAt) {
      // Uma puxada concluída conta mesmo quando a rolagem não encontra peixe.
      this.recordProficiency('vara_pesca');
      // Uma única rolagem ao recolher a vara; no máximo um peixe por ciclo.
      const fishRoll = this.random() * 100;
      let cumulativeChance = 0;
      const species = CONFIG.lake.fishByLakeSize[this.state.lake.size];
      const caughtFish = species.find(fish => {
        cumulativeChance += fish.chancePercent;
        return fishRoll < cumulativeChance;
      });
      const deliverFish = (itemId: string) => {
        const result = addToInventory(this.state.inventory, itemId, 1, CONFIG.inventory);
        if (result.added > 0) {
          this.state.inventory = result.inventory;
          this.addFloatingLabel(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, '+1', '#d7b66e');
        } else {
          this.state.wildlifeDrops.push({ id: this.nextId++, kind: itemId as WildlifeDropKind, amount: 1, x: feet.x + (this.random() - 0.5) * 16, y: feet.y + (this.random() - 0.5) * 16, age: 0, lifetime: CONFIG.lake.fishDropLifetime });
          this.addFloatingLabel(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, 'Mochila cheia', '#ff4545');
        }
      };
      if (caughtFish) deliverFish(caughtFish.itemId);
      const bonusFish = this.rollFishingSpeciesBonus(caughtFish?.itemId);
      if (bonusFish) deliverFish(bonusFish);
    }
    if (this.fishingTimer >= CONFIG.lake.fishingInterval) this.fishingTimer %= CONFIG.lake.fishingInterval;
    this.state.fishing = this.fishingTimer < pullAt;
    this.state.fishingProgress = this.state.fishing ? this.fishingTimer / pullAt : 0;
  }

  private placeLake() {
    const sizeRoll = this.random();
    const size: Lake['size'] = sizeRoll < CONFIG.lake.sizeWeights.small ? 'small'
      : sizeRoll < CONFIG.lake.sizeWeights.small + CONFIG.lake.sizeWeights.medium ? 'medium' : 'large';
    const vertical = this.random() >= 0.5;
    const structures = [
      { x: this.state.house.x, y: this.state.house.y, radius: 32 },
      { x: this.state.cart.x, y: this.state.cart.y, radius: 38 },
      { x: this.state.refinery.x, y: this.state.refinery.y, radius: 47 },
      { x: this.state.tecelaria.x, y: this.state.tecelaria.y, radius: 42 },
    ];
    const axes = (lakeSize: Lake['size']) => {
      const configured = CONFIG.lake.sizes[lakeSize];
      return { rx: vertical ? configured.ry : configured.rx, ry: vertical ? configured.rx : configured.ry };
    };
    const candidateAt = (lakeSize: Lake['size'], x: number, y: number): Lake => ({ x, y, ...axes(lakeSize), size: lakeSize });
    const valid = (lake: Lake) => {
      const margin = CONFIG.map.wall + CONFIG.lake.wallClearance;
      if (lake.x - lake.rx < margin || lake.y - lake.ry < margin
        || lake.x + lake.rx > this.world - margin || lake.y + lake.ry > this.world - margin) return false;
      for (const structure of structures) {
        const expandedX = lake.rx + structure.radius + CONFIG.lake.structureClearance;
        const expandedY = lake.ry + structure.radius + CONFIG.lake.structureClearance;
        const dx = (structure.x - lake.x) / expandedX, dy = (structure.y - lake.y) / expandedY;
        if (dx * dx + dy * dy <= 1) return false;
      }
      return !isInsideLake(lake, this.state.player.x, this.state.player.y, CONFIG.lake.playerClearance);
    };
    const sample = (lakeSize: Lake['size'], weighted: boolean): Lake | null => {
      const { rx, ry } = axes(lakeSize);
      const margin = CONFIG.map.wall + CONFIG.lake.wallClearance;
      const minX = margin + rx, maxX = this.world - margin - rx;
      const minY = margin + ry, maxY = this.world - margin - ry;
      for (let attempt = 0; attempt < CONFIG.lake.placementAttempts; attempt++) {
        const candidate = candidateAt(lakeSize, minX + this.random() * (maxX - minX), minY + this.random() * (maxY - minY));
        if (!valid(candidate)) continue;
        if (weighted) {
          const edgeDistance = Math.min(candidate.x, candidate.y, this.world - candidate.x, this.world - candidate.y);
          const edgeT = Math.max(0, Math.min(1, 1 - edgeDistance / (CONFIG.lake.edgeBiasWorldFraction * this.world)));
          const edgeWeight = 1 + 2 * edgeT;
          let nearestStructure = Infinity;
          for (const structure of structures) nearestStructure = Math.min(nearestStructure,
            Math.hypot(candidate.x - structure.x, candidate.y - structure.y) - structure.radius);
          const structureT = Math.max(0, Math.min(1, nearestStructure / CONFIG.lake.structurePreferenceDistance));
          const structureWeight = CONFIG.lake.structureMinimumWeight + (1 - CONFIG.lake.structureMinimumWeight) * structureT;
          if (this.random() >= edgeWeight * structureWeight / 3) continue;
        }
        return candidate;
      }
      return null;
    };
    let lake = sample(size, true) ?? sample(size, false);
    if (!lake) lake = sample('small', false);
    if (!lake) {
      // Fallback determinístico: primeira célula válida de uma grade fixa de 80 unidades,
      // varrida do canto superior esquerdo ao inferior direito; preserva as folgas rígidas.
      const { rx, ry } = axes('small');
      const margin = CONFIG.map.wall + CONFIG.lake.wallClearance;
      for (let y = margin + ry; y <= this.world - margin - ry && !lake; y += CONFIG.lake.fallbackGridStep) {
        for (let x = margin + rx; x <= this.world - margin - rx && !lake; x += CONFIG.lake.fallbackGridStep) {
          const candidate = candidateAt('small', x, y);
          if (valid(candidate)) lake = candidate;
        }
      }
    }
    if (!lake) throw new Error('Não foi possível posicionar o lago sem sobrepor uma estrutura.');
    this.state.lake = lake;
    this.lakeCollisionCircles = lakeColliderCircles(lake);
    this.lakeAvoidanceCircles = lakeSteeringCircles(lake);
  }

  private placeRefinery() {
    const margin = CONFIG.map.wall + CONFIG.refinery.wallMargin;
    const span = this.world - margin * 2;
    const northEastMinX = margin + CONFIG.rocks.northEastMinX * span;
    const northEastMaxY = margin + CONFIG.rocks.northEastMaxY * span;
    for (let attempt = 0; attempt < 1200; attempt++) {
      // Inverte a prioridade geográfica das pedras: 70% fora do nordeste e 30% no nordeste.
      const northEast = this.random() >= CONFIG.rocks.northEastSpawnChance;
      let x: number;
      let y: number;
      if (northEast) {
        x = northEastMinX + this.random() * (margin + span - northEastMinX);
        y = margin + this.random() * (northEastMaxY - margin);
      } else {
        do {
          x = margin + this.random() * span;
          y = margin + this.random() * span;
        } while (x >= northEastMinX && y <= northEastMaxY);
      }
      if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.refinery.playerClearRadius) continue;
      if (Math.hypot(x - this.state.house.x, y - this.state.house.y) < CONFIG.refinery.treeClearRadius + 80) continue;
      if (Math.hypot(x - this.state.cart.x, y - this.state.cart.y) < 120) continue;
      if (this.state.trees.some(tree => Math.hypot(x - this.treeBase(tree).x, y - this.treeBase(tree).y) < CONFIG.refinery.treeClearRadius + this.treeFootprintRadius(tree))) continue;
      if (this.state.rocks.some(rock => Math.hypot(x - rock.x, y - rock.y) < CONFIG.refinery.rockClearRadius + this.rockFootprintRadius(rock))) continue;
      this.state.refinery = { x, y, woodDelivered: 0, stoneDelivered: 0, built: false, stoneStock: 0, stoneBuffer: [], woodStock: 0, charcoalStock: 0, charcoalCharges: 0, outputInventory: [], stonesProcessed: 0, tinProduced: 0 };
      return;
    }
    this.state.refinery = { x: this.world * 0.72, y: this.world * 0.72, woodDelivered: 0, stoneDelivered: 0, built: false, stoneStock: 0, stoneBuffer: [], woodStock: 0, charcoalStock: 0, charcoalCharges: 0, outputInventory: [], stonesProcessed: 0, tinProduced: 0 };
  }

  private placeTecelaria() {
    const margin = CONFIG.map.wall + 120;
    for (let attempt = 0; attempt < 1200; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < 700) continue;
      if (Math.hypot(x - this.state.house.x, y - this.state.house.y) < CONFIG.house.treeClearRadius + CONFIG.tecelaria.clearRadius) continue;
      if (Math.hypot(x - this.state.refinery.x, y - this.state.refinery.y) < CONFIG.tecelaria.clearRadius + CONFIG.refinery.rockClearRadius) continue;
      if (Math.hypot(x - this.state.cart.x, y - this.state.cart.y) < CONFIG.tecelaria.clearRadius + 38) continue;
      this.state.tecelaria = { x, y, bronzeDelivered: 0, woodDelivered: 0, cottonDelivered: 0, stoneDelivered: 0, built: false, cottonBuffer: [], hideBuffer: [], productionQueue: [], outputInventory: [], cottonProcessed: 0, linenProduced: 0, hideProcessed: 0, refinedLeatherProduced: 0 };
      return;
    }
    this.state.tecelaria = { x: this.world * 0.25, y: this.world * 0.75, bronzeDelivered: 0, woodDelivered: 0, cottonDelivered: 0, stoneDelivered: 0, built: false, cottonBuffer: [], hideBuffer: [], productionQueue: [], outputInventory: [], cottonProcessed: 0, linenProduced: 0, hideProcessed: 0, refinedLeatherProduced: 0 };
  }

  private placeHouse() {
    const margin = CONFIG.map.wall + CONFIG.house.wallMargin;
    for (let attempt = 0; attempt < 1200; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.house.playerClearRadius) continue;
      if (this.state.trees.some(tree => Math.hypot(x - this.treeBase(tree).x, y - this.treeBase(tree).y) < CONFIG.house.treeClearRadius + this.treeFootprintRadius(tree))) continue;
      if (Math.hypot(x - this.state.cart.x, y - this.state.cart.y) < 90) continue;
      this.state.house = { x, y, woodDelivered: 0, built: false, inventory: [] };
      return;
    }
    // Fallback determinístico em uma região afastada do ponto inicial do jogador.
    this.state.house = { x: this.world * 0.25, y: this.world * 0.25, woodDelivered: 0, built: false, inventory: [] };
  }

  private duoRarityChanceMultiplier(): number {
    return this.cooperativeOptions ? 1.16 : 1;
  }

  private rollResourceRarity(size: 'small' | 'medium' | 'large', mediumMineral = false): ResourceRarity | undefined {
    if (size === 'small' || (size === 'medium' && !mediumMineral)) return undefined;
    const rules = [
      ['common', RESOURCE_RARITY_RULES.common],
      ['uncommon', RESOURCE_RARITY_RULES.uncommon],
      ['rare', RESOURCE_RARITY_RULES.rare],
      ['legendary', RESOURCE_RARITY_RULES.legendary],
    ] as const;
    let roll = this.random();
    for (const [rarity, rule] of rules) {
      if (size === 'medium' && rarity !== 'common' && rarity !== 'uncommon') continue;
      if (this.nightNumber < rule.minNight) continue;
      const largeResourceMultiplier = size === 'large' && rarity !== 'common'
        ? CONFIG.gathering.largeRarityBonus
        : 1;
      roll -= rule.chancePercent / 100 * this.duoRarityChanceMultiplier() * largeResourceMultiplier;
      if (roll < 0) return rarity;
    }
    return undefined;
  }

  private rollWildlifeRarity(): ResourceRarity | undefined {
    const rules = [
      ['common', RESOURCE_RARITY_RULES.common],
      ['uncommon', RESOURCE_RARITY_RULES.uncommon],
      ['rare', RESOURCE_RARITY_RULES.rare],
      ['legendary', RESOURCE_RARITY_RULES.legendary],
    ] as const;
    let roll = this.random();
    for (const [rarity, rule] of rules) {
      if (this.nightNumber < rule.minNight) continue;
      roll -= rule.chancePercent / 100;
      if (roll < 0) return rarity;
    }
    return undefined;
  }

  private rollFishingSpeciesBonus(normalFishItemId?: string): string | undefined {
    const total = this.proficiencyTotals['vara_pesca'] ?? 0;
    const level = getProficiencyProgression('vara_pesca', total, this.proficiencyBaselines['vara_pesca']).level;
    if (level <= 0) return undefined;

    const species = CONFIG.lake.fishByLakeSize[this.state.lake.size];
    const normalFishIndex = normalFishItemId
      ? species.findIndex(fish => fish.itemId === normalFishItemId)
      : -1;
    const eligible = species.filter((_, index) => index >= 1 && index > normalFishIndex);
    const totalWeight = eligible.reduce((sum, fish) => sum + fish.chancePercent, 0);
    if (eligible.length === 0 || totalWeight <= 0) return undefined;

    const bonusChance = CONFIG.lake.fishingProficiencyBonus.maxChance
      * level / CONFIG.lake.fishingProficiencyBonus.maxLevel
      * this.duoRarityChanceMultiplier();
    if (this.random() >= bonusChance) return undefined;

    const selectionRoll = this.random();
    let cumulativeWeight = 0;
    for (const fish of eligible) {
      cumulativeWeight += fish.chancePercent;
      if (selectionRoll < cumulativeWeight / totalWeight) return fish.itemId;
    }
    return eligible[eligible.length - 1]?.itemId;
  }

  private getProficiencyLevel(key: ProficiencyKey): number {
    const total = key === 'carroca_distancia' ? this.cartProficiencyTotal : (this.proficiencyTotals[key] ?? 0);
    return getProficiencyProgression(key, total, this.proficiencyBaselines[key]).level;
  }

  private rollProficiencyDropBonus(
    key: ProficiencyKey,
    targetRarity?: ResourceRarity,
    targetSize?: 'small' | 'medium' | 'large',
  ): { kind: 'same' | 'superior'; rarity?: ResourceRarity } | undefined {
    const level = this.getProficiencyLevel(key);
    if (level <= 0) return undefined;

    const scale = level / CONFIG.proficiencyRarityBonus.maxLevel * this.duoRarityChanceMultiplier();
    const sameRarityChance = CONFIG.proficiencyRarityBonus.sameRarityMaxChance * scale;
    const superiorMaxChance = key === 'faca_esfolar'
      ? CONFIG.proficiencyRarityBonus.knifeMaxChance
      : CONFIG.proficiencyRarityBonus.maxChance;
    const sizeMultiplier = targetSize === 'medium'
      ? CONFIG.proficiencyRarityBonus.sizeSuperiorRarityMultiplier.medium
      : targetSize === 'large'
        ? CONFIG.proficiencyRarityBonus.sizeSuperiorRarityMultiplier.large
        : 1;
    const superiorChance = superiorMaxChance * scale * sizeMultiplier;
    const roll = this.random();

    // Uma única rolagem escolhe entre os dois bônus; eles nunca são concedidos juntos.
    if (roll < sameRarityChance) return { kind: 'same', rarity: targetRarity };
    if (roll >= sameRarityChance + superiorChance) return undefined;

    const targetRank = targetRarity
      ? (['common', 'uncommon', 'rare', 'legendary'] as const).indexOf(targetRarity)
      : -1;
    const weights = CONFIG.proficiencyRarityBonus.weights;
    const bands = [
      { rarity: 'common' as const, weight: weights.common },
      { rarity: 'uncommon' as const, weight: weights.uncommon },
      { rarity: 'rare' as const, weight: weights.rare },
      { rarity: 'legendary' as const, weight: weights.legendary },
    ];
    const rarityRoll = this.random() * 100;
    let start = 0;
    for (const band of bands) {
      const end = start + band.weight;
      const rank = (['common', 'uncommon', 'rare', 'legendary'] as const).indexOf(band.rarity);
      const eligible = rank > targetRank && this.nightNumber >= RESOURCE_RARITY_RULES[band.rarity].minNight;
      if (eligible && rarityRoll >= start && rarityRoll < end) {
        return { kind: 'superior', rarity: band.rarity };
      }
      start = end;
    }
    return undefined;
  }

  rollProficiencyRarityBonus(key: ProficiencyKey, targetRarity?: ResourceRarity): ResourceRarity | undefined {
    const total = key === 'carroca_distancia' ? this.cartProficiencyTotal : (this.proficiencyTotals[key] ?? 0);
    const level = getProficiencyProgression(key, total, this.proficiencyBaselines[key]).level;
    if (level <= 0) return undefined;
    const maxChance = key === 'faca_esfolar'
      ? CONFIG.proficiencyRarityBonus.knifeMaxChance
      : CONFIG.proficiencyRarityBonus.maxChance;
    if (this.random() >= maxChance * level / CONFIG.proficiencyRarityBonus.maxLevel * this.duoRarityChanceMultiplier()) return undefined;
    const targetRank = targetRarity ? (['common', 'uncommon', 'rare', 'legendary'] as const).indexOf(targetRarity) : -1;
    const weights = CONFIG.proficiencyRarityBonus.weights;
    const bands = [
      { rarity: 'common' as const, weight: weights.common },
      { rarity: 'uncommon' as const, weight: weights.uncommon },
      { rarity: 'rare' as const, weight: weights.rare },
      { rarity: 'legendary' as const, weight: weights.legendary },
    ];
    const roll = this.random() * 100;
    let start = 0;
    for (const band of bands) {
      const end = start + band.weight;
      const rank = (['common', 'uncommon', 'rare', 'legendary'] as const).indexOf(band.rarity);
      const eligible = rank > targetRank && this.nightNumber >= RESOURCE_RARITY_RULES[band.rarity].minNight;
      if (eligible && roll >= start && roll < end) return band.rarity;
      start = end;
    }
    return undefined;
  }

  private spawnInitialCottonPlants() {
    for (let i = 0; i < CONFIG.cotton.startCount; i++) this.spawnCottonPlant();
  }

  private updateCottonSpawner(dt: number) {
    this.cottonSpawnCountdown -= dt;
    if (this.cottonSpawnCountdown > 0) return;
    if (this.state.cottonPlants.length < CONFIG.cotton.max) this.spawnCottonPlant();
    this.cottonSpawnCountdown = CONFIG.cotton.spawnInterval;
  }

  private validCottonPosition(x: number, y: number, size: CottonPlant['size'], minSpacing: number, ignorePlayerRadius = false, ignorePlantId?: number, checkVegetables = false) {
    const margin = CONFIG.map.wall + 80;
    if (x < margin || y < margin || x > this.world - margin || y > this.world - margin) return false;
    if (!ignorePlayerRadius && Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.cotton.plantPlayerClearRadius) return false;
    if (Math.hypot(x - this.state.house.x, y - this.state.house.y) < CONFIG.house.treeClearRadius + 24) return false;
    if (Math.hypot(x - this.state.refinery.x, y - this.state.refinery.y) < CONFIG.refinery.rockClearRadius + 24) return false;
    if (Math.hypot(x - this.state.tecelaria.x, y - this.state.tecelaria.y) < CONFIG.tecelaria.clearRadius + 24) return false;
    if (Math.hypot(x - this.state.cart.x, y - this.state.cart.y) < 62) return false;
    const radius = size === 'small' ? 12 : size === 'medium' ? 18 : 24;
    if (isInsideLake(this.state.lake, x, y, radius + 6)) return false;
    if (this.state.christmasTree && Math.hypot(x - this.state.christmasTree.x, y - (this.state.christmasTree.y + 112)) < radius + 50) return false;
    if (this.state.trees.some(tree => Math.hypot(x - this.treeBase(tree).x, y - this.treeBase(tree).y) < radius + this.treeFootprintRadius(tree))) return false;
    if (this.state.rocks.some(rock => Math.hypot(x - rock.x, y - rock.y) < radius + this.rockFootprintRadius(rock))) return false;
    if (this.state.jabuticabaTree && Math.hypot(x - this.state.jabuticabaTree.x, y - (this.state.jabuticabaTree.y + 94.25)) < radius + 29) return false;
    if (checkVegetables && this.state.vegetablePlants.some(plant => plant.id !== ignorePlantId && Math.hypot(x - plant.x, y - plant.y) < radius + this.vegetableFootprintRadius(plant))) return false;
    return this.state.cottonPlants.every(plant => {
      if (plant.id === ignorePlantId) return true;
      const otherRadius = this.cottonFootprintRadius(plant);
      return Math.hypot(x - plant.x, y - plant.y) >= Math.max(minSpacing, radius + otherRadius + 20);
    });
  }

  private spawnCottonPlant() {
    if (this.state.cottonPlants.length >= CONFIG.cotton.max) return false;
    const roll = this.random();
    const size: CottonPlant['size'] = roll < CONFIG.cotton.plantSizeWeights.small
      ? 'small'
      : roll < CONFIG.cotton.plantSizeWeights.small + CONFIG.cotton.plantSizeWeights.medium ? 'medium' : 'large';
    const margin = CONFIG.map.wall + 80;
    const spacingOptions = [CONFIG.cotton.minSpacing, 450, 300, 150, 0];
    let position: Vec | null = null;
    for (const spacing of spacingOptions) {
      for (let attempt = 0; attempt < 180 && !position; attempt++) {
        // Duas amostras uniformes concentram os nascimentos no centro sem proibir os cantos.
        const x = this.world / 2 + (this.random() + this.random() - 1) * (this.world / 2 - margin);
        const y = this.world / 2 + (this.random() + this.random() - 1) * (this.world / 2 - margin);
        if (this.validCottonPosition(x, y, size, spacing)) position = { x, y };
      }
      if (position) break;
    }
    if (!position) {
      for (let attempt = 0; attempt < 600 && !position; attempt++) {
        const x = margin + this.random() * (this.world - margin * 2);
        const y = margin + this.random() * (this.world - margin * 2);
        if (this.validCottonPosition(x, y, size, 0)) position = { x, y };
      }
    }
    if (!position) return false;
    const plant = { id: this.nextId++, x: position.x, y: position.y, hits: CONFIG.cotton.hitsToBreak[size], size, grownAt: this.elapsed, rarity: this.rollResourceRarity(size) };
    this.state.cottonPlants.push(plant);
    this.scheduleResourceGrowth('cotton', plant);
    return true;
  }


  /**
   * Ticks agregados de 1 s. grownAt é o tempo absoluto da simulação em que
   * começou o estágio atual; o relógio não depende de frames ou relógio de parede.
   */
  private scheduleResourceGrowth(kind: ResourceGrowthKind, plant: Tree | CottonPlant | VegetablePlant) {
    if (plant.size === 'large') {
      this.growthResourceById.delete(plant.id);
      return;
    }
    this.growthResourceById.set(plant.id, plant);
    const duration = plant.size === 'small' ? CONFIG.growth.smallToMediumSeconds : CONFIG.growth.mediumToLargeSeconds;
    this.resourceGrowthQueue.push({ at: plant.grownAt + duration, id: plant.id, kind, size: plant.size, grownAt: plant.grownAt });
  }

  rebuildResourceGrowthSchedule() {
    this.resourceGrowthQueue.clear();
    this.growthResourceById.clear();
    for (const tree of this.state.trees) this.scheduleResourceGrowth('tree', tree);
    for (const plant of this.state.cottonPlants) this.scheduleResourceGrowth('cotton', plant);
    for (const plant of this.state.vegetablePlants) this.scheduleResourceGrowth('vegetable', plant);
    for (const rock of this.state.rocks) this.scheduleRockRarity(rock);
  }

  private scheduleRockRarity(rock: Rock) {
    if (rock.size === 'large' || rock.rarity !== undefined) {
      this.growthResourceById.delete(rock.id);
      return;
    }
    const checkedAt = rock.rarityCheckedAt ?? this.elapsed;
    rock.rarityCheckedAt = checkedAt;
    this.growthResourceById.set(rock.id, rock);
    this.resourceGrowthQueue.push({ at: checkedAt + CONFIG.growth.rockRarityIntervalSeconds, id: rock.id, kind: 'rock', size: rock.size, grownAt: checkedAt });
  }

  private updateResourceGrowth(dt: number) {
    this.growthTickAccumulator += dt;
    while (this.growthTickAccumulator + 1e-9 >= CONFIG.growth.tickSeconds) {
      this.growthTickAccumulator -= CONFIG.growth.tickSeconds;
      this.processResourceGrowthTick();
    }
  }

  private processResourceGrowthTick() {
    const preserveDamage = (hits: number, oldMax: number, newMax: number) => Math.max(1, Math.round(newMax * hits / oldMax));
    const dueEvents: ResourceGrowthEvent[] = [];
    while (true) {
      const next = this.resourceGrowthQueue.peek();
      if (!next || next.at > this.elapsed + 1e-9) break;
      const event = this.resourceGrowthQueue.pop();
      if (event) dueEvents.push(event);
    }
    // Preserva a ordem anterior do motor (árvores, algodão, vegetais e ID crescente),
    // inclusive a sequência das rolagens aleatórias quando vários recursos vencem juntos.
    const kindOrder: Record<ResourceGrowthKind, number> = { tree: 0, cotton: 1, vegetable: 2, rock: 3 };
    dueEvents.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.id - b.id);

    let changed = false;
    for (const event of dueEvents) {
      const plant = this.growthResourceById.get(event.id);
      if (!plant || plant.size !== event.size) continue;
      if (event.kind === 'rock') {
        const rock = plant as Rock;
        if (rock.rarityCheckedAt !== event.grownAt || rock.size === 'large') continue;
        rock.rarityCheckedAt = this.elapsed;
        if (rock.rarity === undefined) rock.rarity = this.rollResourceRarity('medium', true);
        if (rock.rarity === undefined) this.scheduleRockRarity(rock);
        else this.growthResourceById.delete(rock.id);
        continue;
      }
      const growingPlant = plant as Tree | CottonPlant | VegetablePlant;
      if (growingPlant.grownAt !== event.grownAt) continue;
      const targetSize = event.size === 'small' ? 'medium' : 'large';
      let canGrow: boolean;
      if (event.kind === 'tree') {
        canGrow = this.validTreePosition(plant.x, plant.y, 0, targetSize, false, true, plant.id, true);
      } else if (event.kind === 'cotton') {
        canGrow = this.validCottonPosition(plant.x, plant.y, targetSize, 0, true, plant.id, true);
      } else {
        const vegetable = plant as VegetablePlant;
        const isShore = this.isShoreVegetable(vegetable);
        canGrow = this.validCottonPosition(vegetable.x, vegetable.y, targetSize, 0, true, vegetable.id, true)
          && !this.isVegetablePositionTooClose(vegetable.x, vegetable.y, targetSize, isShore, vegetable.id);
        // Obstáculos podem surgir depois do vegetal. Se bloquearem o próximo porte,
        // procura um local que comporte o porte grande antes de reagendar para sempre.
        if (!canGrow) {
          const replacement = this.findVegetableGrowthPosition(vegetable, isShore);
          if (replacement) {
            vegetable.x = replacement.x;
            vegetable.y = replacement.y;
            canGrow = true;
          }
        }
      }
      if (!canGrow) {
        this.resourceGrowthQueue.push({ ...event, at: this.elapsed + CONFIG.growth.tickSeconds });
        continue;
      }
      if (event.kind === 'tree') {
        const tree = plant as Tree;
        tree.hits = preserveDamage(tree.hits, CONFIG.trees.hitsToCut[tree.size], CONFIG.trees.hitsToCut[targetSize]);
        tree.size = targetSize; tree.grownAt = this.elapsed;
        if (tree.rarity === undefined) tree.rarity = this.rollResourceRarity(targetSize);
        this.invalidateCampSlotObstructions();
      } else if (event.kind === 'cotton') {
        const cotton = plant as CottonPlant;
        cotton.hits = preserveDamage(cotton.hits, CONFIG.cotton.hitsToBreak[cotton.size], CONFIG.cotton.hitsToBreak[targetSize]);
        cotton.size = targetSize; cotton.grownAt = this.elapsed;
        if (cotton.rarity === undefined) cotton.rarity = this.rollResourceRarity(targetSize);
      } else {
        const vegetable = plant as VegetablePlant;
        vegetable.hits = preserveDamage(vegetable.hits, CONFIG.vegetables.hitsToBreak[vegetable.size], CONFIG.vegetables.hitsToBreak[targetSize]);
        vegetable.size = targetSize; vegetable.grownAt = this.elapsed;
        if (vegetable.rarity === undefined) vegetable.rarity = this.vegetableRarity(targetSize);
      }
      this.scheduleResourceGrowth(event.kind, growingPlant);
      changed = true;
    }
    if (changed) this.growthRevision += 1;
  }

  private spawnInitialTrees() {
    for (let i = 0; i < CONFIG.trees.startCount; i++) this.spawnTree(true);
  }

  private updateTreeSpawner(dt: number) {
    this.treeSpawnCountdown -= dt;
    if (this.treeSpawnCountdown > 0) return;
    for (let i = 0; i < CONFIG.trees.spawnBatch && this.state.trees.length < CONFIG.trees.max; i++) {
      this.spawnTree();
    }
    this.treeSpawnCountdown = CONFIG.trees.spawnInterval;
  }

  private validTreePosition(x: number, y: number, minSpacing = 0, size: Tree['size'] = 'large', allowNearHouse = false, ignorePlayerRadius = false, ignoreTreeId?: number, checkVegetables = false) {
    const margin = CONFIG.map.wall + 80;
    if (x < margin || y < margin || x > this.world - margin || y > this.world - margin) return false;
    if (!ignorePlayerRadius && Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.trees.noSpawnRadius) return false;
    const candidate = { x, y, size } as Tree;
    const candidateBase = this.treeBase(candidate);
    const candidateFootprint = this.treeFootprintRadius(candidate);
    if (isInsideLake(this.state.lake, candidateBase.x, candidateBase.y, candidateFootprint + 6)) return false;
    if (this.state.rocks.some(rock => Math.hypot(candidateBase.x - rock.x, candidateBase.y - rock.y) < candidateFootprint + this.rockFootprintRadius(rock))) return false;
    const houseDistance = Math.hypot(candidateBase.x - this.state.house.x, candidateBase.y - this.state.house.y);
    if (allowNearHouse) {
      if (houseDistance < candidateFootprint + 38) return false;
    } else if (houseDistance < CONFIG.house.treeClearRadius + candidateFootprint) {
      return false;
    }
    if (Math.hypot(candidateBase.x - this.state.cart.x, candidateBase.y - this.state.cart.y) < candidateFootprint + 38) return false;
    if (Math.hypot(candidateBase.x - this.state.refinery.x, candidateBase.y - this.state.refinery.y) < CONFIG.refinery.treeClearRadius + candidateFootprint) return false;
    if (Math.hypot(candidateBase.x - this.state.tecelaria.x, candidateBase.y - this.state.tecelaria.y) < CONFIG.tecelaria.clearRadius + candidateFootprint) return false;
    if (this.state.cottonPlants.some(plant => Math.hypot(candidateBase.x - plant.x, candidateBase.y - plant.y) < candidateFootprint + this.cottonFootprintRadius(plant))) return false;
    if (checkVegetables && this.state.vegetablePlants.some(plant => Math.hypot(candidateBase.x - plant.x, candidateBase.y - plant.y) < candidateFootprint + this.vegetableFootprintRadius(plant))) return false;
    if (this.state.jabuticabaTree && Math.hypot(candidateBase.x - this.state.jabuticabaTree.x, candidateBase.y - (this.state.jabuticabaTree.y + 94.25)) < candidateFootprint + 29) return false;
    if (this.state.christmasTree && Math.hypot(candidateBase.x - this.state.christmasTree.x, candidateBase.y - (this.state.christmasTree.y + 112)) < candidateFootprint + 50) return false;
    return this.state.trees.every(tree => {
      if (tree.id === ignoreTreeId) return true;
      const base = this.treeBase(tree);
      return Math.hypot(candidateBase.x - base.x, candidateBase.y - base.y) >= Math.max(minSpacing, candidateFootprint + this.treeFootprintRadius(tree));
    });
  }

  private spawnTree(initial = false) {
    if (this.state.trees.length >= CONFIG.trees.max) return false;
    const margin = CONFIG.map.wall + 80;
    const roll = this.random();
    const size: Tree['size'] = roll < CONFIG.trees.sizeWeights.small ? 'small' : roll < CONFIG.trees.sizeWeights.small + CONFIG.trees.sizeWeights.medium ? 'medium' : 'large';
    // As árvores iniciais não têm espaçamento artificial; só respeitam colisões e áreas proibidas.
    const minSpacing = 0;
    let position: Vec | null = null;

    // Uma árvore espontânea perto da casa é rara; depois de existir, ela atrai normalmente.
    if (!initial && this.random() < CONFIG.trees.rareHouseSpawnChance) {
      for (let attempt = 0; attempt < 120 && !position; attempt++) {
        const angle = this.random() * Math.PI * 2;
        const minimumDistance = this.treeFootprintRadius({ x: 0, y: 0, size } as Tree) + 42;
        const distance = minimumDistance + this.random() * Math.max(1, CONFIG.trees.rareHouseRadius - minimumDistance);
        const x = this.state.house.x + Math.cos(angle) * distance;
        const y = this.state.house.y + Math.sin(angle) * distance;
        if (this.validTreePosition(x, y, minSpacing, size, true)) position = { x, y };
      }
    }

    // Bosques mais densos têm maior peso, mas núcleos com 25 árvores próximas deixam de atrair novos nascimentos.
    if (!initial && !position && this.state.trees.length > 0) {
      const nearbyCount = (tree: Tree) => this.state.trees.filter(other =>
        Math.hypot(other.x - tree.x, other.y - tree.y) <= CONFIG.trees.attractionRadius
      ).length;
      const weightedAnchors = this.state.trees.map(tree => {
        const nearby = nearbyCount(tree);
        const count = Math.min(CONFIG.trees.attractionMaxNearby, nearby);
        return { tree, count, weight: 1 + count * count };
      }).filter(item => item.count < CONFIG.trees.attractionMaxNearby);

      if (weightedAnchors.length > 0) {
        const totalWeight = weightedAnchors.reduce((sum, item) => sum + item.weight, 0);
        let ticket = this.random() * totalWeight;
        let selected = weightedAnchors[weightedAnchors.length - 1]!;
        for (const item of weightedAnchors) {
          ticket -= item.weight;
          if (ticket <= 0) { selected = item; break; }
        }

        const count = Math.max(1, selected.count);
        const attractionChance = count <= 5
          ? 0.1 + (count - 1) * 0.05
          : count <= 10
            ? 0.3 + (count - 5) * 0.05
            : count <= 15
              ? 0.55 + (count - 10) * 0.03
              : Math.min(CONFIG.trees.attractionMaxChance, 0.7 + (count - 15) * 0.02);
        if (this.random() < attractionChance) {
          const anchor = selected.tree;
          const anchorNearHouse = Math.hypot(anchor.x - this.state.house.x, anchor.y - this.state.house.y) <= CONFIG.trees.rareHouseRadius;
          for (let attempt = 0; attempt < 120 && !position; attempt++) {
            const angle = this.random() * Math.PI * 2;
            const distance = 90 + this.random() * 80;
            const x = anchor.x + Math.cos(angle) * distance;
            const y = anchor.y + Math.sin(angle) * distance;
            if (this.validTreePosition(x, y, minSpacing, size, anchorNearHouse)) position = { x, y };
          }
        }
      }
    }

    // O restante dos nascimentos continua podendo ocupar qualquer região válida do mapa.
    for (let attempt = 0; attempt < 500 && !position; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (this.validTreePosition(x, y, minSpacing, size)) position = { x, y };
    }
    if (!position) return false;
    const tree = { id: this.nextId++, x: position.x, y: position.y, hits: CONFIG.trees.hitsToCut[size], size, grownAt: this.elapsed, rarity: this.rollResourceRarity(size) };
    this.state.trees.push(tree);
    this.scheduleResourceGrowth('tree', tree);
    this.invalidateCampSlotObstructions();
    return true;
  }

  private trySpawnJabuticabaTree() {
    if (this.state.jabuticabaTree || this.random() >= CONFIG.jabuticaba.spawnChancePercent / 100) return false;
    const margin = CONFIG.map.wall + 100;
    for (let attempt = 0; attempt < 500; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (!this.validTreePosition(x, y, 0, 'large')) continue;
      if (this.state.vegetablePlants.some(plant => Math.hypot(x - plant.x, y + 94.25 - plant.y) < 65)) continue;
      this.state.jabuticabaTree = { id: this.nextId++, x, y, hits: CONFIG.jabuticaba.hitsToHarvest };
      return true;
    }
    return false;
  }

  /** Ativa a árvore somente depois de status.open=true no servidor. Cada motor Duo possui sua própria instância. */
  enableChristmasTree(minNight = CHRISTMAS_MIN_NIGHT): boolean {
    this.christmasMinNight = resolveChristmasMinNight(minNight);
    if (this.state.christmasTree) return true;
    const point = findChristmasTreePosition(this.world, CONFIG.map.wall, (this.randomState ^ Math.floor(Date.now())) >>> 0, candidate => {
      if (!this.validTreePosition(candidate.x, candidate.y, 0, 'large', false, true)) return false;
      const baseY = candidate.y + 112;
      if (isInsideLake(this.state.lake, candidate.x, baseY, 56)) return false;
      if (this.state.rocks.some(rock => Math.hypot(candidate.x - rock.x, baseY - rock.y) < 50 + this.rockFootprintRadius(rock))) return false;
      if (this.state.trees.some(other => {
        const otherBase = this.treeBase(other);
        return Math.hypot(candidate.x - otherBase.x, baseY - otherBase.y) < 50 + this.treeFootprintRadius(other);
      })) return false;
      if (this.state.cottonPlants.some(plant => Math.hypot(candidate.x - plant.x, baseY - plant.y) < 50 + this.cottonFootprintRadius(plant))) return false;
      if (this.state.vegetablePlants.some(plant => Math.hypot(candidate.x - plant.x, baseY - plant.y) < 50 + this.vegetableFootprintRadius(plant))) return false;
      if (this.state.jabuticabaTree && Math.hypot(candidate.x - this.state.jabuticabaTree.x, baseY - (this.state.jabuticabaTree.y + 94.25)) < 79) return false;
      if (Math.hypot(candidate.x - this.state.cart.x, baseY - this.state.cart.y) < 50 + CONFIG.cart.collisionRadius) return false;
      if (Math.hypot(candidate.x - this.state.player.x, baseY - this.state.player.y) < 50 + CONFIG.player.radius) return false;
      if (Math.hypot(candidate.x - this.state.refinery.x, baseY - this.state.refinery.y) < 50 + CONFIG.refinery.treeClearRadius) return false;
      if (Math.hypot(candidate.x - this.state.tecelaria.x, baseY - this.state.tecelaria.y) < 50 + CONFIG.tecelaria.clearRadius) return false;
      if (Math.hypot(candidate.x - this.state.house.x, baseY - this.state.house.y) < 190) return false;
      if (this.state.campfire && Math.hypot(candidate.x - this.state.campfire.x, baseY - this.state.campfire.y) < 180) return false;
      return true;
    });
    if (!point) return false;
    this.state.christmasTree = { id: this.nextId++, x: point.x, y: point.y, hits: 0, inactive: false, swing: 0 };
    this.emit();
    return true;
  }

  setChristmasTreeHitHandler(handler?: (nightNumber: number) => boolean): void {
    this.christmasTreeHitHandler = handler;
  }

  resolveChristmasTreeHit(result: { status: 'ok' | 'closed' | 'night_locked' | 'limit' | 'error'; gift?: boolean; hits_left?: number }): void {
    const tree = this.state.christmasTree;
    if (!tree || tree.inactive) return;
    if (result.status === 'ok') {
      tree.hits += 1;
      if (result.gift) {
        this.state.discardedDrops.push({
          id: this.nextId++, x: tree.x + (this.random() < 0.5 ? -1 : 1) * (112 + this.random() * 12),
          y: tree.y + 112, itemId: 'presente_natal', quantity: 1, age: 0,
        });
      }
      if (result.hits_left === 0) this.state.christmasTree = null;
    } else if (result.status === 'limit' || result.status === 'closed') {
      tree.inactive = true;
      this.state.christmasTree = null;
      if (result.status === 'limit') {
        this.addFloatingLabel(tree.x, tree.y - 90, 'A árvore já deu o que tinha hoje', '#f5b82e', 0.62, 3);
      }
    }
    // Erros temporários e noites bloqueadas não desativam a árvore para o restante da partida.
    this.emit();
  }

  private rockSpawnDuration() {
    return Math.max(CONFIG.rocks.spawnMin, CONFIG.rocks.spawnBase - CONFIG.rocks.spawnReductionPerRock * this.state.rocks.length);
  }

  private spawnInitialRocks() {
    for (let i = 0; i < CONFIG.rocks.startCount; i++) this.spawnRock();
  }

  private updateRockSpawner(dt: number) {
    this.rockSpawnCountdown -= dt;
    if (this.rockSpawnCountdown > 0) return;
    if (this.state.rocks.length < CONFIG.rocks.max) this.spawnRock();
    this.rockSpawnCountdown = this.rockSpawnDuration();
  }

  /** Escala visual da pedra (igual à usada no desenho em App.tsx). */
  private rockDrawScale(rock: Rock) {
    return rock.size === 'small' ? 1.22 : rock.size === 'medium' ? 1.5 : 1.85;
  }

  private rockFootprintRadius(rock: Rock) {
    return rock.size === 'small' ? 16 : rock.size === 'medium' ? 23 : 31;
  }

  private validRockPosition(x: number, y: number, size: Rock['size'], allowNearRefinery = false) {
    const margin = CONFIG.map.wall + 80;
    if (x < margin || y < margin || x > this.world - margin || y > this.world - margin) return false;
    if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.rocks.noSpawnRadius) return false;
    const radius = size === 'small' ? 16 : size === 'medium' ? 23 : 31;
    if (isInsideLake(this.state.lake, x, y, radius + 6)) return false;
    if (this.state.christmasTree && Math.hypot(x - this.state.christmasTree.x, y - (this.state.christmasTree.y + 112)) < radius + 50) return false;
    if (Math.hypot(x - this.state.house.x, y - this.state.house.y) < CONFIG.house.treeClearRadius + radius) return false;
    const refineryDistance = Math.hypot(x - this.state.refinery.x, y - this.state.refinery.y);
    if (!allowNearRefinery && refineryDistance < CONFIG.refinery.rockClearRadius + radius) return false;
    if (allowNearRefinery && refineryDistance < radius + 45) return false;
    if (allowNearRefinery && refineryDistance > CONFIG.refinery.rareRockSpawnRadius) return false;
    if (Math.hypot(x - this.state.tecelaria.x, y - this.state.tecelaria.y) < CONFIG.tecelaria.clearRadius + radius) return false;
    if (Math.hypot(x - this.state.cart.x, y - this.state.cart.y) < radius + 38) return false;
    if (this.state.trees.some(tree => Math.hypot(x - this.treeBase(tree).x, y - this.treeBase(tree).y) < radius + this.treeFootprintRadius(tree))) return false;
    if (this.state.jabuticabaTree && Math.hypot(x - this.state.jabuticabaTree.x, y - (this.state.jabuticabaTree.y + 94.25)) < radius + 29) return false;
    if (this.state.cottonPlants.some(plant => Math.hypot(x - plant.x, y - plant.y) < radius + this.cottonFootprintRadius(plant))) return false;
    if (this.state.rocks.filter(rock => Math.hypot(x - rock.x, y - rock.y) <= CONFIG.rocks.attractionRadius).length >= CONFIG.rocks.attractionMaxNearby) return false;
    return this.state.rocks.every(rock => Math.hypot(x - rock.x, y - rock.y) >= radius + this.rockFootprintRadius(rock) + 24);
  }

  private spawnRock() {
    if (this.state.rocks.length >= CONFIG.rocks.max) return false;
    const roll = this.random();
    const size: Rock['size'] = roll < CONFIG.rocks.sizeWeights.small
      ? 'small'
      : roll < CONFIG.rocks.sizeWeights.small + CONFIG.rocks.sizeWeights.medium ? 'medium' : 'large';
    const margin = CONFIG.map.wall + 80;
    let position: Vec | null = null;
    let clusterId: number | null = null;

    // Nascimento perto da refinaria é raro e independente de qualquer atração.
    if (this.random() < CONFIG.refinery.rareRockSpawnChance) {
      for (let attempt = 0; attempt < 120 && !position; attempt++) {
        const angle = this.random() * Math.PI * 2;
        const distance = 45 + this.random() * Math.max(1, CONFIG.refinery.rareRockSpawnRadius - 45);
        const x = this.state.refinery.x + Math.cos(angle) * distance;
        const y = this.state.refinery.y + Math.sin(angle) * distance;
        if (this.validRockPosition(x, y, size, true)) position = { x, y };
      }
    }

    // A densidade de pedras continua sendo a única atração de agrupamento.
    if (!position && this.state.rocks.length > 0) {
      const anchors = this.state.rocks.map(rock => ({
        rock,
        count: this.state.rocks.filter(other => other.clusterId === rock.clusterId).length,
      })).filter(item => item.count < CONFIG.rocks.attractionMaxNearby);
      if (anchors.length > 0) {
        const weighted = anchors.map(item => ({ ...item, weight: 1 + item.count * item.count }));
        const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
        let ticket = this.random() * totalWeight;
        let selected = weighted[weighted.length - 1];
        for (const item of weighted) {
          ticket -= item.weight;
          if (ticket <= 0) { selected = item; break; }
        }
        const count = Math.max(1, selected.count);
        const attractionChance = Math.min(CONFIG.rocks.attractionMaxChance, 0.1 + count * 0.05);
        if (this.random() < attractionChance) {
          for (let attempt = 0; attempt < 160 && !position; attempt++) {
            const angle = this.random() * Math.PI * 2;
            const distance = 90 + this.random() * 80;
            const x = selected.rock.x + Math.cos(angle) * distance;
            const y = selected.rock.y + Math.sin(angle) * distance;
            if (this.validRockPosition(x, y, size)) {
              position = { x, y };
              clusterId = selected.rock.clusterId;
            }
          }
        }
      }
    }

    // Fora dos agrupamentos, a região nordeste tem prioridade, sem bloquear o resto do mapa.
    for (let attempt = 0; attempt < 500 && !position; attempt++) {
      const northEast = this.random() < CONFIG.rocks.northEastSpawnChance;
      const x = northEast
        ? margin + CONFIG.rocks.northEastMinX * (this.world - margin * 2)
          + this.random() * (this.world - margin * 2) * (1 - CONFIG.rocks.northEastMinX)
        : margin + this.random() * (this.world - margin * 2);
      const y = northEast
        ? margin + this.random() * (this.world - margin * 2) * CONFIG.rocks.northEastMaxY
        : margin + this.random() * (this.world - margin * 2);
      if (!this.validRockPosition(x, y, size)) continue;
      position = { x, y };
    }
    if (!position) return false;
    if (clusterId === null) clusterId = this.nextRockClusterId++;
    const rock: Rock = { id: this.nextId++, x: position.x, y: position.y, hits: CONFIG.rocks.hitsToBreak[size], size, clusterId, rarity: this.rollResourceRarity(size, true) };
    this.state.rocks.push(rock);
    this.scheduleRockRarity(rock);
    this.invalidateCampSlotObstructions();
    return true;
  }

  /** Distância de interação medida a partir dos pés, a base física do personagem. */
  private gatherDist(tx: number, ty: number) {
    const feet = playerFeet(this.state.player);
    return Math.hypot(tx - feet.x, ty - feet.y);
  }

  /** Alcance de mineração medido a partir da base do personagem, no chão. */
  /** Distância de mineração em linha reta a partir dos pés do personagem. */
  private rockGatherDist(tx: number, ty: number) {
    const feet = playerFeet(this.state.player);
    return Math.hypot(tx - feet.x, ty - feet.y);
  }

  private isPlayerAtRock(rock: Rock) {
    // O alcance é fixo a partir dos pés; não aumenta pelo tamanho da pedra.
    return this.rockGatherDist(rock.x, rock.y) <= CONFIG.rocks.mineRange;
  }

  private hitJabuticabaTree() {
    const tree = this.state.jabuticabaTree;
    if (!tree) return;
    tree.hits -= 1;
    if (this.random() < CONFIG.jabuticaba.dropChancePercent / 100) {
      const angle = this.random() * Math.PI * 2;
      const distance = 34 + this.random() * 12;
      this.state.jabuticabaDrops.push({ id: this.nextId++, x: tree.x + Math.cos(angle) * distance, y: tree.y + 94.25 + Math.sin(angle) * distance, age: 0 });
    }
    if (tree.hits <= 0) {
      const angle = this.random() * Math.PI * 2;
      const distance = 34 + this.random() * 12;
      for (let i = 0; i < CONFIG.jabuticaba.guaranteedDropAmount; i++) {
        this.state.jabuticabaDrops.push({ id: this.nextId++, x: tree.x + Math.cos(angle) * distance, y: tree.y + 94.25 + Math.sin(angle) * distance, age: 0 });
      }
      this.state.jabuticabaTree = null;
    }
  }

  private hitRock(id: number) {
    const rock = this.state.rocks.find(value => value.id === id);
    if (!rock || rock.hits <= 0) return;
    rock.hits -= 1;
    const bonus = this.rollProficiencyDropBonus('picareta', rock.rarity, rock.size);
    if (bonus) {
      const bonusDistance = this.rockFootprintRadius(rock) + 5;
      this.state.stoneDrops.push({
        id: this.nextId++, x: rock.x + bonusDistance, y: rock.y, amount: 1, age: 0, rarity: bonus.rarity,
      });
    }
    if (rock.hits > 0) return;
    const [minAmount, maxAmount] = CONFIG.rocks.dropAmounts[rock.size];
    const amount = minAmount + Math.floor(this.random() * (maxAmount - minAmount + 1));
    const angle = this.random() * Math.PI * 2;
    const distance = this.rockFootprintRadius(rock) + 5;
    this.state.stoneDrops.push({ id: this.nextId++, x: rock.x + Math.cos(angle) * distance, y: rock.y + Math.sin(angle) * distance, amount, age: 0, rarity: rock.rarity });
    this.growthResourceById.delete(rock.id);
    this.resourceGrowthQueue?.remove(rock.id);
  }

  private hitCottonPlant(id: number) {
    const plant = this.state.cottonPlants.find(value => value.id === id);
    if (!plant) return;
    plant.hits -= 1;
    const bonus = this.rollProficiencyDropBonus('foice_mao', plant.rarity, plant.size);
    if (bonus) {
      const bonusDistance = this.cottonFootprintRadius(plant) + 5;
      this.state.cottonDrops.push({
        id: this.nextId++, x: plant.x + bonusDistance, y: plant.y, age: 0, rarity: bonus.rarity,
      });
    }
    if (this.random() < CONFIG.cotton.dropChance) {
      const angle = this.random() * Math.PI * 2;
      const distance = this.cottonFootprintRadius(plant) + 5;
      this.state.cottonDrops.push({ id: this.nextId++, x: plant.x + Math.cos(angle) * distance, y: plant.y + Math.sin(angle) * distance, age: 0, rarity: plant.rarity });
    }
    if (plant.hits <= 0) {
      for (let i = 0; i < CONFIG.cotton.guaranteedDropAmounts[plant.size]; i++) {
        const angle = this.random() * Math.PI * 2;
        const distance = this.cottonFootprintRadius(plant) + 5;
        this.state.cottonDrops.push({ id: this.nextId++, x: plant.x + Math.cos(angle) * distance, y: plant.y + Math.sin(angle) * distance, age: 0, rarity: plant.rarity });
      }
      this.state.cottonPlants = this.state.cottonPlants.filter(value => value.id !== id);
      this.growthResourceById.delete(id);
    }
  }

  private collectStone() {
    for (const drop of [...this.state.stoneDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, getRarityItemId('stone', drop.rarity), drop.amount, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      if (result.added >= drop.amount) this.state.stoneDrops = this.state.stoneDrops.filter(value => value.id !== drop.id);
      else drop.amount -= result.added;
    }
  }

  private wildlifeCount(kind: 'wolf' | 'chicken') {
    return this.state.enemies.filter(enemy => enemy.animalKind === kind).length;
  }

  private validWildlifePosition(x: number, y: number, kind: 'wolf' | 'chicken', group: Enemy[] = []) {
    const radius = kind === 'wolf' ? CONFIG.wildlife.wolves.radius : CONFIG.wildlife.chickens.radius;
    const margin = CONFIG.map.wall + 80;
    if (x < margin || y < margin || x > this.world - margin || y > this.world - margin) return false;
    if (Math.hypot(x - this.state.player.x, y - this.state.player.y) < CONFIG.wildlife.playerClearRadius) return false;
    if (this.obstacleCircles(false, false, true).some(obstacle => Math.hypot(x - obstacle.x, y - obstacle.y) < radius + obstacle.radius + 8)) return false;
    for (const animal of this.state.enemies) {
      if (!animal.animalKind) continue;
      const separation = animal.animalKind === kind ? 42 : CONFIG.wildlife.speciesSeparation;
      if (Math.hypot(x - animal.x, y - animal.y) < separation) return false;
    }
    for (const animal of group) if (Math.hypot(x - animal.x, y - animal.y) < 38) return false;
    return true;
  }

  private spawnWildlifeGroup(kind: 'wolf' | 'chicken', requested: number) {
    const rules = kind === 'wolf' ? CONFIG.wildlife.wolves : CONFIG.wildlife.chickens;
    const amount = Math.min(Math.max(0, rules.max - this.wildlifeCount(kind)), requested);
    if (amount <= 0) return 0;
    const margin = CONFIG.map.wall + 80;
    let anchor: Vec | null = null;
    for (let attempt = 0; attempt < CONFIG.wildlife.spawnAttempts && !anchor; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      if (this.validWildlifePosition(x, y, kind)) anchor = { x, y };
    }
    if (!anchor) return 0;
    const spawned: Enemy[] = [];
    for (let index = 0; index < amount; index++) {
      let position: Vec | null = null;
      for (let attempt = 0; attempt < 180 && !position; attempt++) {
        const angle = this.random() * Math.PI * 2;
        const distance = Math.sqrt(this.random()) * CONFIG.wildlife.groupRadius;
        const x = anchor.x + Math.cos(angle) * distance;
        const y = anchor.y + Math.sin(angle) * distance;
        if (this.validWildlifePosition(x, y, kind, spawned)) position = { x, y };
      }
      if (!position) continue;
      spawned.push({
        id: this.nextId++, ...position, hp: kind === 'wolf' ? 34 : 12, hitWait: 0,
        wobble: this.random() * 8, animalKind: kind, rarity: this.rollWildlifeRarity(),
        wanderAngle: this.random() * Math.PI * 2, wanderTimer: this.random() * rules.wanderInterval,
      });
    }
    this.state.enemies.push(...spawned);
    return spawned.length;
  }

  private spawnInitialWildlife() {
    this.spawnWildlifeGroup('chicken', CONFIG.wildlife.chickens.initial);
    this.spawnWildlifeGroup('wolf', CONFIG.wildlife.wolves.initial);
  }

  private updateWildlifeSpawner(dt: number) {
    this.chickenSpawnCountdown -= dt;
    if (this.chickenSpawnCountdown <= 0) {
      const free = CONFIG.wildlife.chickens.max - this.wildlifeCount('chicken');
      if (free > 0) this.spawnWildlifeGroup('chicken', Math.min(CONFIG.wildlife.chickens.groupSize, free));
      this.chickenSpawnCountdown = CONFIG.wildlife.chickens.spawnInterval;
    }
    this.wolfSpawnCountdown -= dt;
    if (this.wolfSpawnCountdown <= 0) {
      const free = CONFIG.wildlife.wolves.max - this.wildlifeCount('wolf');
      if (free > 0) this.spawnWildlifeGroup('wolf', Math.min(CONFIG.wildlife.wolves.groupSize, free));
      this.wolfSpawnCountdown = CONFIG.wildlife.wolves.spawnInterval;
    }
  }

  private releaseChickenHerbTarget(chicken: Enemy) {
    const targetId = chicken.eatTargetPlantId;
    if (targetId !== undefined) {
      for (const plant of this.state.vegetablePlants) {
        if (plant.id === targetId && plant.reservedByChickenId === chicken.id) {
          plant.reservedByChickenId = undefined;
          break;
        }
      }
    }
    chicken.eatTargetPlantId = undefined;
    chicken.eatPeckRemaining = undefined;
  }

  private removeVegetablePlant(id: number) {
    this.state.vegetablePlants = this.state.vegetablePlants.filter(plant => plant.id !== id);
    this.growthResourceById.delete(id);
    this.resourceGrowthQueue?.remove(id);
  }

  private moveWildlife(
    animal: Enemy,
    dt: number,
    obstacles: Array<Vec & { radius: number }>,
    chickens: Enemy[],
    wolves: Enemy[],
  ) {
    const kind = animal.animalKind!;
    const rules = kind === 'wolf' ? CONFIG.wildlife.wolves : CONFIG.wildlife.chickens;
    let wanderTimer = (animal.wanderTimer ?? 0) - dt;
    animal.wanderTimer = wanderTimer;
    let targetX = Math.cos(animal.wanderAngle ?? 0);
    let targetY = Math.sin(animal.wanderAngle ?? 0);
    let movementSpeed: number = rules.speed;
    let huntingChicken: Enemy | undefined;
    let facingPlayerDx: number | null = null;
    let wolfRecoil = false;

    if (kind === 'wolf') {
      huntingChicken = nearestWildlifeTarget(animal, chickens, CONFIG.wildlife.wolves.visionRange)?.target;
      if (huntingChicken && (animal.wolfRecoilRemaining ?? 0) <= 0) {
        const chickenDx = huntingChicken.x - animal.x;
        const chickenDy = huntingChicken.y - animal.y;
        const chickenDistance = Math.hypot(chickenDx, chickenDy);
        const chickenStopDistance = CONFIG.wildlife.wolves.radius + CONFIG.wildlife.chickens.radius + 3;
        targetX = chickenDx;
        targetY = chickenDy;
        facingPlayerDx = chickenDx;
        if (chickenDistance <= chickenStopDistance) movementSpeed = 0;
      } else {
        const feet = playerFeet(this.state.player);
        const dx = feet.x - animal.x;
        const dy = feet.y - animal.y;
        const distance = Math.hypot(dx, dy);
        facingPlayerDx = dx;
        if (distance <= CONFIG.wildlife.wolves.playerVisionRange) {
          const recoilRemaining = animal.wolfRecoilRemaining ?? 0;
          if (recoilRemaining > 0) {
            wolfRecoil = true;
            animal.wolfRecoilRemaining = Math.max(0, recoilRemaining - dt);
            if (distance > 0.001) {
              targetX = -dx;
              targetY = -dy;
            } else {
              // Se o lobo morde exatamente sobre os pés, usa uma direção estável de recuo.
              const fallbackAngle = (animal.wanderAngle ?? 0) + Math.PI;
              targetX = Math.cos(fallbackAngle);
              targetY = Math.sin(fallbackAngle);
            }
            movementSpeed = rules.speed * CONFIG.wildlife.wolves.recoilSpeedFactor;
          } else {
            animal.wolfRecoilRemaining = 0;
            const biteStopDistance = CONFIG.wildlife.wolves.radius + CONFIG.player.footRadius;
            if (distance <= biteStopDistance) {
              targetX = 0;
              targetY = 0;
              movementSpeed = 0;
            } else {
              targetX = dx;
              targetY = dy;
              // Evita ultrapassar o ponto de parada mesmo em passos grandes.
              movementSpeed = Math.min(rules.speed, (distance - biteStopDistance) / Math.max(dt, 0.000001));
            }
          }
        } else if (wanderTimer <= 0) {
          animal.wolfRecoilRemaining = 0;
          animal.wanderAngle = this.random() * Math.PI * 2;
          wanderTimer = rules.wanderInterval * (0.6 + this.random() * 0.8);
          animal.wanderTimer = wanderTimer;
          targetX = Math.cos(animal.wanderAngle);
          targetY = Math.sin(animal.wanderAngle);
        }
      }
    } else {
      const chickenRules = CONFIG.wildlife.chickens;
      const feet = playerFeet(this.state.player);
      const nearestWolf = nearestWildlifeTarget(animal, wolves);
      const wolf = nearestWolf ? { candidate: nearestWolf.target, distance: nearestWolf.distance } : undefined;
      const wolfDistance = wolf?.distance ?? Infinity;
      const playerDistance = Math.hypot(feet.x - animal.x, feet.y - animal.y);
      const wolfThreat = wolfDistance <= chickenRules.fleeFromWolfRange;
      const playerThreat = playerDistance <= chickenRules.fleeFromPlayerRange;
      const wasFleeing = animal.fleeing === true;
      let fleeing = wolfThreat || playerThreat;
      if (wasFleeing) {
        const threatsBeyondHysteresis = wolfDistance > chickenRules.fleeFromWolfRange * 1.3
          && playerDistance > chickenRules.fleeFromPlayerRange * 1.3;
        fleeing = !(threatsBeyondHysteresis && (animal.fleeTimer ?? 0) >= chickenRules.fleeMinDuration);
      }
      animal.fleeing = fleeing;
      if (fleeing) {
        animal.fleeTimer = wasFleeing ? (animal.fleeTimer ?? 0) + dt : dt;
        let fleeX = 0;
        let fleeY = 0;
        if (wolfThreat && wolf) {
          const weight = 1 - wolfDistance / chickenRules.fleeFromWolfRange;
          fleeX -= (wolf.candidate.x - animal.x) / (wolfDistance || 1) * weight;
          fleeY -= (wolf.candidate.y - animal.y) / (wolfDistance || 1) * weight;
        }
        if (playerThreat) {
          const weight = 1 - playerDistance / chickenRules.fleeFromPlayerRange;
          fleeX -= (feet.x - animal.x) / (playerDistance || 1) * weight;
          fleeY -= (feet.y - animal.y) / (playerDistance || 1) * weight;
        }
        const wallRange = 150;
        const wall = CONFIG.map.wall;
        if (animal.x - wall < wallRange) fleeX += 1 - (animal.x - wall) / wallRange;
        if (this.world - wall - animal.x < wallRange) fleeX -= 1 - (this.world - wall - animal.x) / wallRange;
        if (animal.y - wall < wallRange) fleeY += 1 - (animal.y - wall) / wallRange;
        if (this.world - wall - animal.y < wallRange) fleeY -= 1 - (this.world - wall - animal.y) / wallRange;
        if (Math.hypot(fleeX, fleeY) > 0.001) animal.wanderAngle = Math.atan2(fleeY, fleeX);
        targetX = Math.cos(animal.wanderAngle ?? 0);
        targetY = Math.sin(animal.wanderAngle ?? 0);
        movementSpeed = rules.speed * chickenRules.fleeSpeedFactor;
      } else {
        animal.fleeTimer = 0;
        if (wasFleeing) animal.wanderTimer = 0;
        if (wanderTimer <= 0 || wasFleeing) {
          animal.wanderAngle = this.random() * Math.PI * 2;
          wanderTimer = rules.wanderInterval * (0.6 + this.random() * 0.8);
          animal.wanderTimer = wanderTimer;
          targetX = Math.cos(animal.wanderAngle);
          targetY = Math.sin(animal.wanderAngle);
        }
      }

      const cooldown = Math.max(0, (animal.eatCooldownRemaining ?? 0) - dt);
      animal.eatCooldownRemaining = cooldown;
      if (fleeing) {
        this.releaseChickenHerbTarget(animal);
        animal.eatSearchTimer = 0;
      } else {
        let targetPlant: VegetablePlant | undefined;
        if (animal.eatTargetPlantId !== undefined) {
          const reservedResource = this.growthResourceById.get(animal.eatTargetPlantId);
          targetPlant = reservedResource && 'kind' in reservedResource
            ? reservedResource as VegetablePlant
            : undefined;
          if (!targetPlant || !['herbs', 'tomato', 'cabbage'].includes(targetPlant.kind) || targetPlant.size !== 'small'
            || targetPlant.reservedByChickenId !== animal.id) {
            this.releaseChickenHerbTarget(animal);
            targetPlant = undefined;
          }
        }
        if (!targetPlant && cooldown <= 0) {
          const searchTimer = (animal.eatSearchTimer ?? 0) - dt;
          animal.eatSearchTimer = searchTimer;
          if (searchTimer <= 0) {
            let nearest: VegetablePlant | undefined;
            let nearestDistance: number = chickenRules.eatSightRange;
            for (const plant of this.state.vegetablePlants) {
              if (!['herbs', 'tomato', 'cabbage'].includes(plant.kind) || plant.size !== 'small'
                || (plant.reservedByChickenId !== undefined && plant.reservedByChickenId !== animal.id)) continue;
              const distance = Math.hypot(plant.x - animal.x, plant.y - animal.y);
              if (distance <= nearestDistance) {
                nearest = plant;
                nearestDistance = distance;
              }
            }
            animal.eatSearchTimer = 0.5;
            if (nearest) {
              nearest.reservedByChickenId = animal.id;
              animal.eatTargetPlantId = nearest.id;
              animal.eatPeckRemaining = undefined;
              targetPlant = nearest;
            }
          }
        }
        if (targetPlant && cooldown <= 0) {
          const dx = targetPlant.x - animal.x;
          const dy = targetPlant.y - animal.y;
          const distance = Math.hypot(dx, dy);
          const stopDistance = chickenRules.radius + this.vegetableFootprintRadius(targetPlant) + 5;
          if ((animal.eatPeckRemaining ?? 0) > 0 || distance <= stopDistance) {
            targetX = 0;
            targetY = 0;
            movementSpeed = 0;
            const peckRemaining = animal.eatPeckRemaining ?? chickenRules.eatDuration;
            animal.eatPeckRemaining = Math.max(0, peckRemaining - dt);
            if (animal.eatPeckRemaining <= 0) {
              this.removeVegetablePlant(targetPlant.id);
              this.releaseChickenHerbTarget(animal);
              animal.eatCooldownRemaining = chickenRules.eatCooldown;
              animal.eatSearchTimer = 0;
            }
          } else {
            targetX = dx;
            targetY = dy;
            movementSpeed = rules.speed;
          }
        }
      }
    }

    const startX = animal.x;
    const startY = animal.y;
    const direction = this.enemyMovementDirection(animal, targetX, targetY, obstacles);
    animal.x += direction.x * movementSpeed * dt;
    animal.y += direction.y * movementSpeed * dt;
    this.resolveObstacleCollisions(animal, rules.radius, false, obstacles);
    animal.x = this.clamp(animal.x, CONFIG.map.wall + rules.radius, this.world - CONFIG.map.wall - rules.radius);
    animal.y = this.clamp(animal.y, CONFIG.map.wall + rules.radius, this.world - CONFIG.map.wall - rules.radius);
    const actualX = animal.x - startX;
    const actualY = animal.y - startY;
    const actualDistance = Math.hypot(actualX, actualY);
    animal.facingX = animal.facingX ?? 1;
    if (kind === 'wolf' && facingPlayerDx !== null) {
      if (Math.abs(facingPlayerDx) > 6) animal.facingX = facingPlayerDx > 0 ? 1 : -1;
    } else if (actualDistance > 0.0001 && Math.abs(actualX / actualDistance) > 0.15) {
      // A galinha não troca a orientação por pequenos deslocamentos laterais no contato.
      animal.facingX = actualX > 0 ? 1 : -1;
    }
    animal.moving = actualDistance > 0.05 * movementSpeed * dt;
    if (kind === 'chicken' && (animal.eatPeckRemaining ?? 0) > 0) animal.moving = false;
    animal.walkPhase = (animal.walkPhase ?? 0) + actualDistance / 9;
    animal.hitWait -= dt;

    // Se um obstáculo bloquear quase todo o recuo, encerra-o para evitar um ciclo preso.
    if (kind === 'wolf' && wolfRecoil
      && actualDistance <= Math.max(0.01, movementSpeed * dt * 0.05)) {
      animal.wolfRecoilRemaining = 0;
      animal.moving = false;
    }

    if (kind === 'wolf' && huntingChicken && this.state.enemies.includes(huntingChicken)
      && Math.hypot(huntingChicken.x - animal.x, huntingChicken.y - animal.y) <= CONFIG.wildlife.wolves.radius + CONFIG.wildlife.chickens.radius + 3) {
      this.killEnemy(huntingChicken.id, false, 'wolf');
      const chickenIndex = chickens.indexOf(huntingChicken);
      if (chickenIndex >= 0) chickens.splice(chickenIndex, 1);
    }

    if (kind === 'wolf' && animal.hitWait <= 0) {
      const feet = playerFeet(this.state.player);
      if (Math.hypot(feet.x - animal.x, feet.y - animal.y) <= rules.radius + CONFIG.player.footRadius + 3) {
        animal.hitWait = CONFIG.wildlife.wolves.contactCooldown;
        animal.wolfRecoilRemaining = CONFIG.wildlife.wolves.recoilDuration;
        if (this.random() > this.getDodgeChance()) {
          const damage = applyArmorToDamage(CONFIG.wildlife.wolves.contactDamage, this.getFinalArmor())
            * (1 - this.local.druidBlessingDamageReduction);
          if (damage > 0 && !this.state.dead && this.state.player.hp > 0) {
            this.recordProficiency('golpes_recebidos');
          }
          this.applyPlayerDamage(damage);
          this.addFloatingDamage(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, damage, '#ff4545', 1, true);
        }
      }
    }
  }

  private vegetableRarity(size: VegetablePlant['size']) {
    const rules = VEGETABLE_RARITY_RULES;
    const eligible = (Object.entries(rules) as [ResourceRarity, { chancePercent: number; minNight: number }][]).filter(([, rule]) => this.state.nightNumber >= rule.minNight);
    for (const [rarity, rule] of eligible) {
      const largeResourceMultiplier = size === 'large' && rarity !== 'common'
        ? CONFIG.gathering.largeRarityBonus
        : 1;
      if (this.random() < rule.chancePercent / 100 * this.duoRarityChanceMultiplier() * largeResourceMultiplier) return rarity;
    }
    return undefined;
  }

  private spawnInitialVegetables() {
    // Prévia visual temporária: use ?herbs-preview=1 ou ?tomato-preview=1 para comparar os três portes.
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const previewKind: VegetableKind | null = params?.get('herbs-preview') === '1'
      ? 'herbs'
      : params?.get('tomato-preview') === '1' ? 'tomato'
        : params?.get('cabbage-preview') === '1' ? 'cabbage' : null;
    if (previewKind) {
      const { x, y } = this.state.player;
      const samples: Array<{ x: number; y: number; size: VegetablePlant['size'] }> = [
        { x: x - 116, y: y - 92, size: 'small' },
        { x, y: y - 132, size: 'medium' },
        { x: x + 116, y: y - 92, size: 'large' },
      ];
      this.state.vegetablePlants = samples.map(sample => ({
        id: this.nextId++,
        x: sample.x,
        y: sample.y,
        kind: previewKind,
        size: sample.size,
        hits: CONFIG.vegetables.hitsToBreak[sample.size],
        grownAt: this.elapsed,
        rarity: this.vegetableRarity(sample.size),
      }));
      for (const plant of this.state.vegetablePlants) this.scheduleResourceGrowth('vegetable', plant);
      return;
    }
    for (let i = 0; i < CONFIG.vegetables.startCount; i++) this.spawnVegetable();
  }
  private updateVegetableSpawner(dt: number) {
    this.vegetableSpawnCountdown -= dt;
    if (this.vegetableSpawnCountdown > 0) return;
    if (this.state.vegetablePlants.length < CONFIG.vegetables.max) this.spawnVegetable();
    this.vegetableSpawnCountdown = CONFIG.vegetables.spawnInterval;
  }
  private spawnVegetable() {
    if (this.state.vegetablePlants.length >= CONFIG.vegetables.max) return false;
    const roll = this.random();
    const weights = CONFIG.vegetables.plantSizeWeights;
    const size: VegetablePlant['size'] = roll < weights.small ? 'small'
      : roll < weights.small + weights.medium ? 'medium' : 'large';
    const kinds: VegetableKind[] = ['tomato', 'cabbage', 'herbs'];
    const kind = kinds[Math.floor(this.random() * kinds.length)];
    const shoreQuota = CONFIG.lake.shoreVegetationPerKind[this.state.lake.size];
    const shoreCount = this.state.vegetablePlants.filter(plant => plant.kind === kind && this.isShoreVegetable(plant)).length;
    let position: Vec | null = null;
    // Todo vegetal nasce em um ponto que comporte o porte grande.
    const placementSize: VegetablePlant['size'] = 'large';
    if (shoreCount < shoreQuota && this.random() < CONFIG.lake.shoreAttractChance) {
      position = this.trySpawnShoreVegetable(placementSize);
    }
    for (let attempt = 0; attempt < 600 && !position; attempt++) {
      const margin = CONFIG.map.wall + 80;
      const x = this.world / 2 + (this.random() + this.random() - 1) * (this.world / 2 - margin);
      const y = this.world / 2 + (this.random() + this.random() - 1) * (this.world / 2 - margin);
      if (!this.validCottonPosition(x, y, placementSize, 0)) continue;
      const isShore = distanceToLakeEdge(this.state.lake, x, y) <= CONFIG.lake.shoreBand;
      if (isShore && shoreCount >= shoreQuota) continue;
      if (this.isVegetablePositionTooClose(x, y, placementSize, isShore)) continue;
      position = { x, y };
    }
    if (!position) return false;
    const plant = { id: this.nextId++, ...position, kind, size, hits: CONFIG.vegetables.hitsToBreak[size], grownAt: this.elapsed, rarity: this.vegetableRarity(size) };
    this.state.vegetablePlants.push(plant);
    this.scheduleResourceGrowth('vegetable', plant);
    return true;
  }

  private findVegetableGrowthPosition(plant: VegetablePlant, preferShore: boolean): Vec | null {
    const margin = CONFIG.map.wall + 80;
    for (let attempt = 0; attempt < 600; attempt++) {
      const x = margin + this.random() * (this.world - margin * 2);
      const y = margin + this.random() * (this.world - margin * 2);
      const isShore = distanceToLakeEdge(this.state.lake, x, y) <= CONFIG.lake.shoreBand;
      if (isShore !== preferShore) continue;
      if (!this.validCottonPosition(x, y, 'large', 0, true, plant.id, true)) continue;
      if (this.isVegetablePositionTooClose(x, y, 'large', isShore, plant.id)) continue;
      return { x, y };
    }
    return null;
  }

  private isShoreVegetable(plant: VegetablePlant) {
    return distanceToLakeEdge(this.state.lake, plant.x, plant.y) <= CONFIG.lake.shoreBand;
  }

  private isVegetablePositionTooClose(x: number, y: number, size: VegetablePlant['size'], isShore: boolean, ignorePlantId?: number) {
    const radius = size === 'small' ? 12 : size === 'medium' ? 18 : 24;
    return this.state.vegetablePlants.some(plant => {
      if (plant.id === ignorePlantId || this.isShoreVegetable(plant) !== isShore) return false;
      const otherRadius = this.vegetableFootprintRadius(plant);
      const spacing = isShore ? CONFIG.lake.shoreSpacing : CONFIG.vegetables.minSpacing;
      return Math.hypot(x - plant.x, y - plant.y) < radius + otherRadius + spacing;
    });
  }

  private trySpawnShoreVegetable(size: VegetablePlant['size']): Vec | null {
    const radius = size === 'small' ? 12 : size === 'medium' ? 18 : 24;
    const minGap = radius + CONFIG.lake.shoreMinGap;
    for (let attempt = 0; attempt < CONFIG.lake.shoreAttempts; attempt++) {
      const angle = this.random() * Math.PI * 2;
      const gap = minGap + this.random() * (CONFIG.lake.shoreMaxGap - minGap);
      const x = this.state.lake.x + Math.cos(angle) * (this.state.lake.rx + gap);
      const y = this.state.lake.y + Math.sin(angle) * (this.state.lake.ry + gap);
      if (!this.validCottonPosition(x, y, size, 0)) continue;
      if (distanceToLakeEdge(this.state.lake, x, y) > CONFIG.lake.shoreBand) continue;
      if (this.isVegetablePositionTooClose(x, y, size, true)) continue;
      return { x, y };
    }
    return null;
  }
  private hitVegetable(id: number) {
    const plant = this.state.vegetablePlants.find(value => value.id === id);
    if (!plant) return;
    plant.hits -= 1;
    const bonus = this.rollProficiencyDropBonus('foice_mao', plant.rarity, plant.size);
    if (bonus) {
      const bonusDistance = this.vegetableFootprintRadius(plant) + 5;
      this.state.vegetableDrops.push({
        id: this.nextId++, kind: plant.kind, x: plant.x + bonusDistance, y: plant.y, age: 0, rarity: bonus.rarity,
      });
    }
    if (this.random() < CONFIG.vegetables.dropChance) {
      const angle = this.random() * Math.PI * 2;
      const radius = this.vegetableFootprintRadius(plant);
      this.state.vegetableDrops.push({ id: this.nextId++, kind: plant.kind, x: plant.x + Math.cos(angle) * (radius + 5), y: plant.y + Math.sin(angle) * (radius + 5), age: 0, rarity: plant.rarity });
    }
    if (plant.hits <= 0) {
      for (let i = 0; i < CONFIG.vegetables.guaranteedDropAmounts[plant.size]; i++) {
        const angle = this.random() * Math.PI * 2;
        const radius = this.vegetableFootprintRadius(plant);
        this.state.vegetableDrops.push({ id: this.nextId++, kind: plant.kind, x: plant.x + Math.cos(angle) * (radius + 5), y: plant.y + Math.sin(angle) * (radius + 5), age: 0, rarity: plant.rarity });
      }
      this.removeVegetablePlant(id);
    }
  }
  private vegetableFootprintRadius(plant: VegetablePlant) { return plant.size === 'small' ? 12 : plant.size === 'medium' ? 18 : 24; }

  private isPlayerAtVegetable(plant: VegetablePlant) {
    return this.gatherDist(plant.x, plant.y) <= 46 + this.vegetableFootprintRadius(plant);
  }

  private cottonFootprintRadius(plant: CottonPlant) { return plant.size === 'small' ? 12 : plant.size === 'medium' ? 18 : 24; }

  private isPlayerAtCottonPlant(plant: CottonPlant) {
    return this.gatherDist(plant.x, plant.y) <= 46 + this.cottonFootprintRadius(plant);
  }

  private collectCotton() {
    for (const drop of [...this.state.cottonDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, getRarityItemId('cotton', drop.rarity), 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.cottonDrops = this.state.cottonDrops.filter(value => value.id !== drop.id);
    }
  }

  private collectVegetables() {
    for (const drop of [...this.state.vegetableDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, getRarityItemId(drop.kind, drop.rarity), 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.vegetableDrops = this.state.vegetableDrops.filter(value => value.id !== drop.id);
    }
  }

  private collectWildlifeDrops() {
    for (const drop of [...this.state.wildlifeDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, getRarityItemId(drop.kind, drop.rarity), drop.amount, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      if (result.added >= drop.amount) this.state.wildlifeDrops = this.state.wildlifeDrops.filter(value => value.id !== drop.id);
      else drop.amount -= result.added;
    }
  }

  private collectCores() {
    for (const drop of [...this.state.coreDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addClosedCoreToInventory(this.state.inventory, drop.core, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.coreDrops = this.state.coreDrops.filter(value => value.id !== drop.id);
    }
  }

  private collectCoins() {
    for (const drop of [...this.state.coinDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'moeda', 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.coinDrops = this.state.coinDrops.filter(value => value.id !== drop.id);
    }
  }

  private collectLinen() {
    for (const drop of [...this.state.linenDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'linen', 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.linenDrops = this.state.linenDrops.filter(value => value.id !== drop.id);
    }
  }


  private collectRefinedLeather() {
    for (const drop of [...this.state.refinedLeatherDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'refined_leather', 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.refinedLeatherDrops = this.state.refinedLeatherDrops.filter(value => value.id !== drop.id);
    }
  }

  private cutTree(id: number) {
    const tree = this.state.trees.find(value => value.id === id);
    if (!tree) return;
    this.state.trees = this.state.trees.filter(value => value.id !== id);
    this.growthResourceById.delete(id);
    this.invalidateCampSlotObstructions();
    const roll = this.random();
    const amounts = CONFIG.trees.dropAmounts;
    const amount = tree.size === 'small' ? amounts.small
      : tree.size === 'medium'
        ? (roll < amounts.mediumLowChance ? amounts.mediumLow : amounts.mediumHigh)
        : (roll < amounts.largeLowChance ? amounts.largeLow
          : roll < amounts.largeMiddleChance ? amounts.largeMiddle : amounts.largeHigh);
    const base = this.treeBase(tree);
    this.state.woodDrops.push({ id: this.nextId++, x: base.x, y: base.y, amount, age: 0, rarity: tree.rarity });
  }

  private attractMaterials(dt: number, playerSpeed: number) {
    const player = this.state.player;
    const feet = playerFeet(player);
    const drops: { drop: MaterialDrop; itemId: string; amount: number }[] = [
      ...this.state.woodDrops.map(drop => ({ drop, itemId: getRarityItemId('wood', drop.rarity), amount: drop.amount })),
      ...this.state.stoneDrops.map(drop => ({ drop, itemId: getRarityItemId('stone', drop.rarity), amount: drop.amount })),
      ...this.state.cottonDrops.map(drop => ({ drop, itemId: getRarityItemId('cotton', drop.rarity), amount: 1 })),
      ...this.state.vegetableDrops.map(drop => ({ drop, itemId: getRarityItemId(drop.kind, drop.rarity), amount: 1 })),
      ...this.state.linenDrops.map(drop => ({ drop, itemId: 'linen', amount: 1 })),
      ...this.state.refinedLeatherDrops.map(drop => ({ drop, itemId: 'refined_leather', amount: 1 })),
      ...this.state.bronzeDrops.map(drop => ({ drop, itemId: 'bronze', amount: 1 })),
      ...this.state.wildlifeDrops.map(drop => ({ drop, itemId: getRarityItemId(drop.kind, drop.rarity), amount: drop.amount })),
      ...this.state.coreDrops.map(drop => ({ drop, itemId: closedCoreItemId(drop.core), amount: 1 })),
      ...this.state.coinDrops.map(drop => ({ drop, itemId: 'moeda', amount: 1 })),
      ...this.state.jabuticabaDrops.map(drop => ({ drop, itemId: 'jabuticaba', amount: 1 })),
    ];
    let availableInventory = this.state.inventory;
    for (const { drop, itemId, amount } of drops) {
      drop.age += dt;
      const dropLifetime = 'core' in drop ? CONFIG.enemy.coreDropLifetime : 'kind' in drop && drop.kind === 'coin' ? COIN_DROP_LIFETIME : MATERIAL_DROP_LIFETIME;
      if (drop.age >= dropLifetime) continue;
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const dx = feet.x - drop.x;
      const dy = feet.y - drop.y;
      const distance = Math.hypot(dx, dy) || 1;
      if (distance > MATERIAL_ATTRACTION_RADIUS) continue;
      const result = addToInventory(availableInventory, itemId, amount, CONFIG.inventory);
      if (result.added === 0) continue;
      availableInventory = result.inventory;
      const step = Math.min(distance, (CONFIG.xp.attractionSpeed + playerSpeed) * dt);
      drop.x += (dx / distance) * step;
      drop.y += (dy / distance) * step;
    }
    this.state.woodDrops = this.state.woodDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.stoneDrops = this.state.stoneDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.cottonDrops = this.state.cottonDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.vegetableDrops = this.state.vegetableDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.linenDrops = this.state.linenDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.refinedLeatherDrops = this.state.refinedLeatherDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.bronzeDrops = this.state.bronzeDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    this.state.wildlifeDrops = this.state.wildlifeDrops.filter(drop => drop.age < (drop.lifetime ?? MATERIAL_DROP_LIFETIME));
    this.state.coreDrops = this.state.coreDrops.filter(drop => drop.age < CONFIG.enemy.coreDropLifetime);
    this.state.coinDrops = this.state.coinDrops.filter(drop => drop.age < COIN_DROP_LIFETIME);
    this.state.jabuticabaDrops = this.state.jabuticabaDrops.filter(drop => drop.age < MATERIAL_DROP_LIFETIME);
    let discardedInventory = this.state.inventory;
    for (const drop of this.state.discardedDrops) {
      drop.age += dt;
      if (drop.age < MATERIAL_ATTRACTION_DELAY || drop.age >= 30) continue;
      const dx = feet.x - drop.x;
      const dy = feet.y - drop.y;
      const distance = Math.hypot(dx, dy);
      const isChristmasGift = getBaseItemId(drop.itemId) === 'presente_natal';
      const pickupRadius = CONFIG.interaction.dropPickupRadius;
      if (isChristmasGift && distance <= CHRISTMAS_GIFT_ATTRACTION_RADIUS) {
        const result = addToInventory(discardedInventory, drop.itemId, drop.quantity, CONFIG.inventory);
        if (result.added <= 0) continue;
        if (distance <= pickupRadius) {
          discardedInventory = result.inventory;
          drop.quantity -= result.added;
        } else {
          const step = Math.min(distance, (CONFIG.xp.attractionSpeed + playerSpeed) * dt);
          drop.x += (dx / distance) * step;
          drop.y += (dy / distance) * step;
        }
        continue;
      }
      if (distance > pickupRadius) continue;
      const result = addToInventory(discardedInventory, drop.itemId, drop.quantity, CONFIG.inventory);
      if (result.added <= 0) continue;
      discardedInventory = result.inventory;
      drop.quantity -= result.added;
    }
    this.state.inventory = discardedInventory;
    this.state.discardedDrops = this.state.discardedDrops.filter(drop => drop.age < 30 && drop.quantity > 0);
  }

  private collectJabuticaba() {
    for (const drop of [...this.state.jabuticabaDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'jabuticaba', 1, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      this.state.jabuticabaDrops = this.state.jabuticabaDrops.filter(value => value.id !== drop.id);
    }
  }

  private collectWood() {
    for (const drop of [...this.state.woodDrops]) {
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, getRarityItemId('wood', drop.rarity), drop.amount, CONFIG.inventory);
      if (result.added === 0) continue;
      this.state.inventory = result.inventory;
      if (result.added >= drop.amount) this.state.woodDrops = this.state.woodDrops.filter(value => value.id !== drop.id);
      else drop.amount -= result.added;
    }
  }

  private collectCharcoal(dt: number): void {
    for (const drop of [...this.state.charcoalDrops]) {
      drop.age += dt;
      if (drop.age < MATERIAL_ATTRACTION_DELAY) continue;
      const feet = playerFeet(this.state.player);
      if (Math.hypot(drop.x - feet.x, drop.y - feet.y) > CONFIG.interaction.dropPickupRadius) continue;
      const result = addToInventory(this.state.inventory, 'charcoal', drop.quantity, CONFIG.inventory);
      if (result.added <= 0) continue;
      this.state.inventory = result.inventory;
      drop.quantity -= result.added;
      if (drop.quantity <= 0) {
        this.state.charcoalDrops = this.state.charcoalDrops.filter(value => value.id !== drop.id);
      }
      this.emit();
    }
  }

  private initializeDayNight() {
    this.waitingForCooperativeNightRelease = false;
    this.nightInvocationRemainingSeconds = 0;
    this.nightInvocationsCount = 0;
    this.lastNightInvocationNightNumber = -1;
    // Duo começa ambos os mundos no mesmo marco de dia; as seeds individuais não podem divergir a fase inicial.
    const startsAtNight = this.cooperativeOptions ? false : this.random() < 0.5;
    this.state.startedAtNight = startsAtNight;
    this.phase = startsAtNight ? 'night' : 'day';
    this.phaseElapsed = 0;
    this.duskSignaled = false;
    this.nightNumber = 0;
    this.hordeTarget = 0;
    this.hordeSpawned = 0;
    this.hordeScheduled = 0;
    this.state.dayNight = this.phase;
    this.onSound?.({ type: 'dayNight', phase: startsAtNight ? 'night' : 'day' });
    this.state.phaseElapsed = this.getDayNightState().phaseElapsed;
    this.state.nightNumber = 0;
    this.jabuticabaSunsetChecked = false;
    if (startsAtNight) this.beginNight();
  }

  getDayNightDialInput() {
    const nightHolding = this.phase === 'night'
      && this.hordeSpawned >= this.hordeTarget
      && (this.state.enemies.some(enemy => !enemy.animalKind) || this.waitingForCooperativeNightRelease);
    const visualPhaseElapsed = this.nightInvocationRemainingSeconds > 0
      ? this.nightInvocationStartPhaseElapsed
        + (this.nightInvocationDurationSeconds - this.nightInvocationRemainingSeconds)
          / this.nightInvocationDurationSeconds
          * (CONFIG.dayNight.dayDuration - this.nightInvocationStartPhaseElapsed)
      : this.phaseElapsed;
    return {
      phase: this.phase,
      phaseElapsedRaw: visualPhaseElapsed,
      nightHolding,
    };
  }

  getDayNightState() {
    const isNight = this.phase === 'night';
    const phaseElapsed = this.phase === 'night'
      ? CONFIG.dayNight.dayDuration - CONFIG.dayNight.transitionDuration
      : this.phase === 'dawn'
        ? CONFIG.dayNight.dayDuration - this.phaseElapsed
        : this.phaseElapsed;
    const vulnerability = isNight ? 0 : CONFIG.dayNight.dayDamageVulnerability;
    return { isNight, phaseElapsed, vulnerability };
  }

  private beginNight() {
    this.phaseElapsed = 0;
    this.nightNumber += 1;
    this.state.nightNumber = this.nightNumber;
    this.state.wave = this.nightNumber;
    const enemyAttributeMultiplier = this.cooperativeOptions?.enemyAttributeMultiplierForNight?.(this.nightNumber) ?? 1;
    if (!Number.isFinite(enemyAttributeMultiplier) || enemyAttributeMultiplier <= 0) {
      throw new RangeError('O multiplicador dos atributos dos slimes deve ser positivo e finito.');
    }
    this.nightEnemyAttributeMultiplier = enemyAttributeMultiplier;
    const externalTarget = this.cooperativeOptions?.hordeTargetForNight?.(this.nightNumber);
    if (externalTarget !== undefined && (!Number.isSafeInteger(externalTarget) || externalTarget < 0)) {
      throw new RangeError('O alvo externo da horda deve ser um inteiro seguro não negativo.');
    }
    this.hordeTarget = externalTarget ?? soloHordeTarget(this.nightNumber);
    this.hordeSpawned = 0;
    this.hordeScheduled = 0;
    this.waitingForCooperativeNightRelease = false;
  }

  private spawnHordeEnemy() {
    if (this.state.enemies.length >= CONFIG.dayNight.maxAlive) return false;
    this.hordeSpawned += 1;
    const player = this.state.player;
    const margin = CONFIG.map.wall + CONFIG.enemy.radius + 8;
    let x = player.x, y = player.y;
    let placed = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const angle = this.random() * Math.PI * 2;
      const distance = CONFIG.dayNight.spawnMinDistance
        + this.random() * (CONFIG.dayNight.spawnMaxDistance - CONFIG.dayNight.spawnMinDistance);
      const candidateX = player.x + Math.cos(angle) * distance;
      const candidateY = player.y + Math.sin(angle) * distance;
      if (candidateX < margin || candidateX > this.world - margin || candidateY < margin || candidateY > this.world - margin) continue;
      if (isInsideLake(this.state.lake, candidateX, candidateY, CONFIG.enemy.radius + 6)) continue;
      x = candidateX;
      y = candidateY;
      placed = true;
      break;
    }
    if (!placed) {
      // Fallback for unusual edge positions: move toward the map center and keep the spawn inside bounds.
      const dx = this.world / 2 - player.x;
      const dy = this.world / 2 - player.y;
      const distance = Math.hypot(dx, dy) || 1;
      x = this.clamp(player.x + dx / distance * CONFIG.dayNight.spawnMinDistance, margin, this.world - margin);
      y = this.clamp(player.y + dy / distance * CONFIG.dayNight.spawnMinDistance, margin, this.world - margin);
      if (isInsideLake(this.state.lake, x, y, CONFIG.enemy.radius + 6)) {
        placed = false;
        for (let scanY = margin; scanY <= this.world - margin && !placed; scanY += 80) {
          for (let scanX = margin; scanX <= this.world - margin && !placed; scanX += 80) {
            if (Math.hypot(scanX - player.x, scanY - player.y) < CONFIG.dayNight.spawnMinDistance
              || isInsideLake(this.state.lake, scanX, scanY, CONFIG.enemy.radius + 6)) continue;
            x = scanX; y = scanY; placed = true;
          }
        }
      }
    }
    if (isInsideLake(this.state.lake, x, y, CONFIG.enemy.radius + 6)) return false;
    const attributeMultiplier = this.nightEnemyAttributeMultiplier;
    const baseHealth = CONFIG.enemy.health + (this.state.wave - 1) * CONFIG.enemy.healthPerWave;
    this.state.enemies.push({ id: this.nextId++, x, y, hp: baseHealth * attributeMultiplier, hitWait: 0, wobble: this.random() * 8, attributeMultiplier });
    return true;
  }

  private enemyMovementDirection(enemy: Enemy, targetX: number, targetY: number, obstacles: Array<Vec & { radius: number }>): Vec {
    const distance = Math.hypot(targetX, targetY) || 1;
    const dirX = targetX / distance;
    const dirY = targetY / distance;
    let steerX = dirX;
    let steerY = dirY;
    const sensorDistance = CONFIG.enemy.obstacleAvoidanceDistance;

    for (const obstacle of obstacles) {
      const offsetX = obstacle.x - enemy.x;
      const offsetY = obstacle.y - enemy.y;
      const forward = offsetX * dirX + offsetY * dirY;
      const lateral = Math.abs(offsetX * dirY - offsetY * dirX);
      const clearance = CONFIG.enemy.radius + obstacle.radius + CONFIG.enemy.obstacleAvoidanceBuffer;
      if (forward <= 0 || forward > sensorDistance + clearance || lateral > clearance) continue;

      // Desvia para o lado oposto ao obstáculo; em empate, o ID mantém o lado estável.
      const cross = dirX * offsetY - dirY * offsetX;
      const side = Math.abs(cross) < 0.001 ? (enemy.id % 2 === 0 ? 1 : -1) : cross > 0 ? -1 : 1;
      const urgency = 1 - Math.min(forward, sensorDistance + clearance) / (sensorDistance + clearance);
      const strength = 1.15 + urgency;
      steerX += -dirY * side * strength;
      steerY += dirX * side * strength;
    }

    const magnitude = Math.hypot(steerX, steerY) || 1;
    return { x: steerX / magnitude, y: steerY / magnitude };
  }

  getPlayerMoveSpeed(): number {
    return (CONFIG.player.classSpeed[this.state.classId] + this.getLevelStats().speed
      + this.cookingBaseBonuses().velocidadeMovimento)
      * (1 + this.local.druidBlessingSpeedBonus);
  }

  private getLevelStats() {
    const { classId, player } = this.state;
    const weaponBonuses = this.getWeaponAttributeBonuses();
    const accessoryBonuses = this.getAccessoryAttributeBonuses();
    const armorBonuses = CONFIG.rulesV2.enabled ? this.getArmorBonuses() : null;
    return {
      speed: CONFIG.rulesV2.enabled
        ? getAttributeBaseValueEffect('velocidadeMovimento', weaponBonuses.velocidadeMovimento ?? 0) + (armorBonuses?.mobilidade ?? 0)
        : getAttributeBaseValueEffect('velocidadeMovimento', weaponBonuses.velocidadeMovimento ?? 0),
      armor: CONFIG.rulesV2.enabled
        ? getAttributeBaseValueEffect('armadura', weaponBonuses.armadura ?? 0) + (armorBonuses?.armadura ?? 0)
        : getAttributeBonus(classId, player.level, 'armadura', this.pointsPerLevel())
          + getAttributeBaseValueEffect('armadura', accessoryBonuses.armadura ?? 0),
      dodge: CONFIG.rulesV2.enabled
        ? getAttributeBaseValueEffect('esquiva', weaponBonuses.esquiva ?? 0) + (armorBonuses?.esquiva ?? 0)
        : getAttributeBonus(classId, player.level, 'esquiva', this.pointsPerLevel())
          + getAttributeBaseValueEffect('esquiva', accessoryBonuses.esquiva ?? 0),
    };
  }

  /** Armadura final da classe/equipamentos atuais; leitura pontual no encerramento da partida. */
  getFinalArmor(): number {
    const armorPercentPerPoint = CONFIG.rulesV2.armorPercentPerPoint;
    // Cada nível concede +1 ponto percentual de redução; a fórmula central mantém o teto global de 60%.
    const proficiencyArmor = CONFIG.rulesV2.enabled && armorPercentPerPoint > 0
      ? this.getProficiencyLevel('golpes_recebidos') / armorPercentPerPoint
      : 0;
    return CONFIG.player.armor
      + this.getLevelStats().armor
      + getDerivedArmor(this.state.classId, this.state.player.maxHp, this.state.nightNumber)
      + proficiencyArmor;
  }

  private getDodgeChance(): number {
    const baseDodge = CONFIG.rulesV2.enabled ? CONFIG.player.classDodge[this.state.classId] : CONFIG.player.dodge;
    const chance = baseDodge + this.getLevelStats().dodge;
    return CONFIG.rulesV2.enabled ? Math.min(0.35, chance) : chance;
  }

  /** A carroça só fica exposta enquanto o burrinho está efetivamente em deslocamento de acompanhamento. */
  private isCartActivelyFollowing(): boolean {
    const cart = this.state.cart;
    if (cart.stage !== 'built' || !cart.following || cart.carried) return false;
    const feet = playerFeet(this.state.player);
    const donkeyX = cart.x + Math.cos(cart.angle) * CONFIG.donkey.cartDistance;
    const donkeyY = cart.y + Math.sin(cart.angle) * CONFIG.donkey.cartDistance;
    const distance = Math.hypot(feet.x - donkeyX, feet.y - donkeyY);
    return distance > CONFIG.donkey.playerStopDistance && distance <= CONFIG.donkey.visionRange;
  }

  private moveEnemies(dt: number) {
    const p = this.state.player;
    const feet = playerFeet(p);
    // A lista de desvio depende apenas do cenário e do estado da carroça neste frame.
    // Reutilizá-la evita reconstruir os obstáculos para cada slime.
    const cartActivelyFollowing = this.isCartActivelyFollowing();
    // Círculos estreitos para resolver colisão física após o movimento.
    const obstaclesWithCart = this.obstacleCircles(false);
    const obstaclesWithoutCart = cartActivelyFollowing ? this.obstacleCircles(true) : obstaclesWithCart;
    // Círculos largos usados somente para orientar o desvio dos slimes.
    const steeringWithCart = this.obstacleCircles(false, true);
    const steeringWithoutCart = cartActivelyFollowing ? this.obstacleCircles(true, true) : steeringWithCart;
    // Os índices são atualizados uma vez por passo de simulação, depois dos spawns,
    // crescimento e construções do passo; todas as entidades continuam sendo simuladas.
    const steeringWithCartIndex = this.indexObstacleCircles(steeringWithCart);
    const steeringWithoutCartIndex = cartActivelyFollowing
      ? this.indexObstacleCircles(steeringWithoutCart) : steeringWithCartIndex;
    const collisionWithCartIndex = this.indexObstacleCircles(obstaclesWithCart);
    const collisionWithoutCartIndex = cartActivelyFollowing
      ? this.indexObstacleCircles(obstaclesWithoutCart) : collisionWithCartIndex;
    const rockIndex = new SpatialIndex<Rock>(128);
    for (const rock of this.state.rocks) {
      const half = this.rockFootprintRadius(rock);
      rockIndex.insert(rock, half, half);
    }
    // Separa a fauna uma vez por passo; cada animal consulta somente a espécie relevante.
    const chickens = this.state.enemies.filter(enemy => enemy.animalKind === 'chicken');
    const wolves = this.state.enemies.filter(enemy => enemy.animalKind === 'wolf');
    for (const e of this.state.enemies) {
      if (e.animalKind) { this.moveWildlife(e, dt, obstaclesWithCart, chickens, wolves); continue; }
      const dx = feet.x - e.x, dy = feet.y - e.y;
      const distanceToPlayer = Math.hypot(dx, dy);
      // A onda é o número da noite: a primeira noite já recebe o primeiro incremento.
      const speed = (CONFIG.enemy.speed + Math.floor(this.state.wave / CONFIG.enemy.speedEveryWaves) * CONFIG.enemy.speedIncrease)
        * (e.attributeMultiplier ?? 1);
      const slowRemaining = e.slowRemaining ?? 0;
      const speedMultiplier = slowRemaining > 0 ? CONFIG.druidSlow.speedMultiplier : 1;
      e.slowRemaining = Math.max(0, slowRemaining - dt);

      // A escolha é feita uma vez por slime enquanto a carroça está efetivamente seguindo.
      // 90% continuam focados no jogador; 10% passam a perseguir a carroça.
      if (!cartActivelyFollowing) e.cartTarget = undefined;
      else if (e.cartTarget === undefined && distanceToPlayer <= CONFIG.donkey.visionRange) {
        e.cartTarget = this.random() < 0.1;
      }
      const targetsCart = cartActivelyFollowing && e.cartTarget === true;
      const targetX = targetsCart ? this.state.cart.x - e.x : dx;
      const targetY = targetsCart ? this.state.cart.y - e.y : dy;
      const targetDistance = Math.hypot(targetX, targetY);
      if (e.stuckTargetCart !== targetsCart || e.stuckBestDistance === undefined) {
        e.stuckTargetCart = targetsCart;
        e.stuckBestDistance = targetDistance;
        e.stuckElapsed = 0;
      } else if (targetDistance <= e.stuckBestDistance - CONFIG.enemy.stuckProgressPx) {
        e.stuckBestDistance = targetDistance;
        e.stuckElapsed = 0;
      } else {
        e.stuckElapsed = (e.stuckElapsed ?? 0) + dt;
      }
      const nearPlayer = distanceToPlayer <= CONFIG.donkey.visionRange;
      const cartCanBeHit = cartActivelyFollowing && (targetsCart || nearPlayer);
      const steeringIndex = cartCanBeHit ? steeringWithoutCartIndex : steeringWithCartIndex;
      const obstacleClearance = CONFIG.enemy.radius
        + CONFIG.enemy.obstacleAvoidanceBuffer + steeringIndex.maxRadius;
      const steeringRange = Math.hypot(
        CONFIG.enemy.obstacleAvoidanceDistance + obstacleClearance,
        obstacleClearance,
      );
      const steeringObstacles = steeringIndex.queryRectInto(
        e.x - steeringRange, e.y - steeringRange, e.x + steeringRange, e.y + steeringRange,
        this.enemySteeringObstacleBuffer, this.enemySteeringObstacleSeen,
      );
      const visibleRadius = MAX_CAMERA_VIEW_RADIUS + CONFIG.enemy.phaseVisibilityMargin;
      const visibleToPlayer = this.state.cameraFull
        || distanceToPlayer <= visibleRadius;
      if (e.ghostMode && visibleToPlayer) {
        e.ghostMode = false;
        e.stuckElapsed = 0;
        e.stuckBestDistance = targetDistance;
      }
      if (!e.ghostMode && !visibleToPlayer
        && (e.stuckElapsed ?? 0) >= CONFIG.enemy.stuckSeconds
        && this.isEnemyNearSolidObstacle(e, obstaclesWithCart)) {
        e.ghostMode = true;
        this.ghostSlimeEntriesForTests += 1;
      }

      let directionX: number;
      let directionY: number;
      if (e.ghostMode) {
        const targetLength = targetDistance || 1;
        directionX = targetX / targetLength;
        directionY = targetY / targetLength;
      } else {
        const direction = this.enemyMovementDirection(e, targetX, targetY, steeringObstacles);
        directionX = direction.x;
        directionY = direction.y;
      }
      { const td = targetDistance || 1;
        const slide = lakeSlideDirection(this.state.lake, e.x, e.y, targetX / td, targetY / td, e.id % 2 === 0 ? 1 : -1, CONFIG.enemy.radius + 20);
        if (slide) { directionX = slide.x; directionY = slide.y; } }
      e.x += directionX * speed * speedMultiplier * dt; e.y += directionY * speed * speedMultiplier * dt;
      e.hitWait -= dt;

      const playerContact = Math.hypot(feet.x - e.x, feet.y - e.y)
        <= CONFIG.player.footRadius + CONFIG.enemy.radius + CONFIG.enemy.playerContactSlack;
      const cartContact = cartCanBeHit && Math.hypot(this.state.cart.x - e.x, this.state.cart.y - e.y)
        <= CONFIG.enemy.radius + CONFIG.cart.collisionRadius;
      if (!targetsCart && playerContact && e.hitWait <= 0) {
        // Slimes que não escolheram a carroça mantêm a regra normal de dano ao jogador.
        e.hitWait = CONFIG.enemy.contactCooldown;
        if (this.random() > this.getDodgeChance()) {
          const waveDamage = (CONFIG.enemy.contactDamage + Math.floor((this.state.wave - 1) / CONFIG.enemy.contactDamageEveryWaves) * CONFIG.enemy.contactDamageIncrease)
            * (e.attributeMultiplier ?? 1);
          const rawDamage = waveDamage * (this.getDayNightState().isNight ? 1 : 1.5);
          const damage = applyArmorToDamage(rawDamage, this.getFinalArmor())
            * (1 - this.local.druidBlessingDamageReduction);
          if (damage > 0 && !this.state.dead && p.hp > 0) {
            this.recordProficiency('golpes_recebidos');
          }
          this.applyPlayerDamage(damage);
          this.addFloatingDamage(p.x, p.y - CONFIG.player.radius * 1.8, damage, '#ff4545', 1, true);
        }
      } else if (cartContact && e.hitWait <= 0) {
        // Cada contato com a carroça remove exatamente 1 ponto, independentemente do dano da onda.
        e.hitWait = CONFIG.enemy.contactCooldown;
        this.damageCartFromEnemyHit();
      }
    }
    this.separateEnemies();
    for (const enemy of this.state.enemies.filter(value => !value.animalKind)) {
      const nearPlayer = Math.hypot(feet.x - enemy.x, feet.y - enemy.y) <= CONFIG.donkey.visionRange;
      const collisionIndex = nearPlayer && cartActivelyFollowing
        ? collisionWithoutCartIndex : collisionWithCartIndex;
      if (enemy.ghostMode) {
        const visibleRadius = MAX_CAMERA_VIEW_RADIUS + CONFIG.enemy.phaseVisibilityMargin;
        const visibleToPlayer = this.state.cameraFull
          || Math.hypot(feet.x - enemy.x, feet.y - enemy.y) <= visibleRadius;
        const stillOverlapping = this.isEnemyOverlappingSolidObstacle(enemy, obstaclesWithCart);
        if (visibleToPlayer || !stillOverlapping) {
          enemy.ghostMode = false;
          enemy.stuckElapsed = 0;
          enemy.stuckBestDistance = Math.hypot(
            (enemy.stuckTargetCart ? this.state.cart.x : feet.x) - enemy.x,
            (enemy.stuckTargetCart ? this.state.cart.y : feet.y) - enemy.y,
          );
        }
      }
      if (enemy.ghostMode) {
        // O fantasma ignora sólidos, mas continua respeitando lago e limites do mapa.
        pushOutOfLake(this.state.lake, enemy, CONFIG.enemy.radius);
        enemy.x = this.clamp(enemy.x, CONFIG.map.wall + CONFIG.enemy.radius, this.world - CONFIG.map.wall - CONFIG.enemy.radius);
        enemy.y = this.clamp(enemy.y, CONFIG.map.wall + CONFIG.enemy.radius, this.world - CONFIG.map.wall - CONFIG.enemy.radius);
      } else {
        this.resolveObstacleCollisions(enemy, CONFIG.enemy.radius, false, undefined, collisionIndex);
        this.resolveRockBoxCollisions(enemy, rockIndex);
      }
    }

    const minimumDistance = CONFIG.player.footRadius + CONFIG.enemy.radius;
    const minX = CONFIG.map.wall + CONFIG.enemy.radius;
    const maxX = this.world - CONFIG.map.wall - CONFIG.enemy.radius;
    const minY = minX;
    const maxY = maxX;
    for (const enemy of this.state.enemies.filter(value => !value.animalKind)) {
      let dx = enemy.x - feet.x;
      let dy = enemy.y - feet.y;
      let distance = Math.hypot(dx, dy);
      if (distance >= minimumDistance) continue;
      if (distance === 0) {
        const angle = ((enemy.id * 137.508) % 360) * Math.PI / 180;
        dx = Math.cos(angle);
        dy = Math.sin(angle);
        enemy.x = this.clamp(feet.x + dx * minimumDistance, minX, maxX);
        enemy.y = this.clamp(feet.y + dy * minimumDistance, minY, maxY);
        continue;
      }
      const push = minimumDistance - distance;
      enemy.x = this.clamp(enemy.x + dx / distance * push, minX, maxX);
      enemy.y = this.clamp(enemy.y + dy / distance * push, minY, maxY);
    }
  }


  /** Proximidade barata usada só após o temporizador de travamento expirar. */
  private isEnemyNearSolidObstacle(enemy: Enemy, obstacles: Array<Vec & { radius: number }>): boolean {
    const solidCount = Math.max(0, obstacles.length - this.lakeCollisionCircles.length);
    const margin = CONFIG.enemy.stuckProgressPx;
    for (let index = 0; index < solidCount; index += 1) {
      const obstacle = obstacles[index];
      const clearance = CONFIG.enemy.radius + obstacle.radius + margin;
      const dx = enemy.x - obstacle.x;
      const dy = enemy.y - obstacle.y;
      if (dx * dx + dy * dy <= clearance * clearance) return true;
    }
    for (const rock of this.state.rocks) {
      const half = this.rockFootprintRadius(rock) + CONFIG.enemy.radius + margin;
      if (Math.abs(enemy.x - rock.x) < half && Math.abs(enemy.y - rock.y) < half) return true;
    }
    return false;
  }

  /** Testa sobreposição real aproximada sem criar listas nem consultar o índice espacial. */
  private isEnemyOverlappingSolidObstacle(enemy: Enemy, obstacles: Array<Vec & { radius: number }>): boolean {
    const solidCount = Math.max(0, obstacles.length - this.lakeCollisionCircles.length);
    for (let index = 0; index < solidCount; index += 1) {
      const obstacle = obstacles[index];
      const clearance = CONFIG.enemy.radius + obstacle.radius;
      const dx = enemy.x - obstacle.x;
      const dy = enemy.y - obstacle.y;
      if (dx * dx + dy * dy < clearance * clearance) return true;
    }
    for (const rock of this.state.rocks) {
      const half = this.rockFootprintRadius(rock) + CONFIG.enemy.radius;
      if (Math.abs(enemy.x - rock.x) < half && Math.abs(enemy.y - rock.y) < half) return true;
    }
    return false;
  }

  private treeScale(tree: Tree) {
    return tree.size === 'small' ? 1.5 : tree.size === 'medium' ? 2.2 : 3;
  }

  private treeBase(tree: Tree): Vec {
    return { x: tree.x, y: tree.y + 29 * this.treeScale(tree) };
  }

  private treeFootprintRadius(tree: Tree) {
    return 20 * this.treeScale(tree);
  }

  private obstacleCircles(ignoreCart = false, useLakeSteering = false, includeUnbuiltMachines = false) {
    const circles: Array<Vec & { radius: number }> = this.state.trees.map(tree => ({
      ...this.treeBase(tree),
      radius: 9.6 * this.treeScale(tree),
    }));
    circles.push(...this.state.rocks.map(rock => ({ x: rock.x, y: rock.y, radius: this.rockFootprintRadius(rock) })));
    circles.push(...this.state.cottonPlants.map(plant => ({ x: plant.x, y: plant.y, radius: this.cottonFootprintRadius(plant) })));
    circles.push(...this.state.vegetablePlants.map(plant => ({ x: plant.x, y: plant.y, radius: this.vegetableFootprintRadius(plant) })));
    if (this.state.jabuticabaTree) circles.push({ x: this.state.jabuticabaTree.x, y: this.state.jabuticabaTree.y + 94.25, radius: 29 });
    if (this.state.christmasTree) circles.push({ x: this.state.christmasTree.x, y: this.state.christmasTree.y + 112, radius: 50 });
    if (this.state.campfire) circles.push({ x: this.state.campfire.x, y: this.state.campfire.y + 1, radius: 27 });
    if (this.state.house.built) circles.push({ x: this.state.house.x, y: this.state.house.y + 1, radius: 32 });
    if (this.state.refinery.built || includeUnbuiltMachines) circles.push({ x: this.state.refinery.x, y: this.state.refinery.y + 1, radius: 47 });
    if (this.state.tecelaria.built || includeUnbuiltMachines) circles.push({ x: this.state.tecelaria.x, y: this.state.tecelaria.y + 1, radius: 42 });
    circles.push(...(useLakeSteering ? this.lakeAvoidanceCircles : this.lakeCollisionCircles));
    if (!ignoreCart) circles.push({ x: this.state.cart.x, y: this.state.cart.y + 1, radius: CONFIG.cart.collisionRadius });
    return circles;
  }

  private resolveRockBoxCollisions(enemy: Enemy, spatialIndex?: SpatialIndex<Rock>) {
    const nearbyRocks = spatialIndex
      ? spatialIndex.queryRect(
        enemy.x - CONFIG.enemy.radius, enemy.y - CONFIG.enemy.radius,
        enemy.x + CONFIG.enemy.radius, enemy.y + CONFIG.enemy.radius,
      )
      : this.state.rocks;
    for (const rock of nearbyRocks) {
      const half = this.rockFootprintRadius(rock);
      const halfX = half + CONFIG.enemy.radius;
      const halfY = half + CONFIG.enemy.radius;
      const dx = enemy.x - rock.x;
      const dy = enemy.y - rock.y;
      if (Math.abs(dx) >= halfX || Math.abs(dy) >= halfY) continue;
      const pushX = halfX - Math.abs(dx);
      const pushY = halfY - Math.abs(dy);
      if (pushX < pushY) enemy.x = this.clamp(rock.x + (dx < 0 ? -halfX : halfX), CONFIG.map.wall + CONFIG.enemy.radius, this.world - CONFIG.map.wall - CONFIG.enemy.radius);
      else enemy.y = this.clamp(rock.y + (dy < 0 ? -halfY : halfY), CONFIG.map.wall + CONFIG.enemy.radius, this.world - CONFIG.map.wall - CONFIG.enemy.radius);
    }
  }

  private resolvePlayerObstacles(p: Vec, ignoreCart: boolean) {
    const off = CONFIG.player.footOffset;
    const feet = { x: p.x, y: p.y + off };
    this.resolveObstacleCollisions(feet, CONFIG.player.footRadius, ignoreCart);
    p.x = this.clamp(feet.x, CONFIG.map.wall + CONFIG.player.radius, this.world - CONFIG.map.wall - CONFIG.player.radius);
    p.y = this.clamp(feet.y - off, CONFIG.map.wall + CONFIG.player.radius, this.world - CONFIG.map.wall - CONFIG.player.footRadius - off);
  }

  private resolveStructureBox(entity: Vec, radius: number, centerX: number, centerY: number, halfWidth: number, halfHeight: number) {
    const nearestX = this.clamp(entity.x, centerX - halfWidth, centerX + halfWidth);
    const nearestY = this.clamp(entity.y, centerY - halfHeight, centerY + halfHeight);
    let dx = entity.x - nearestX;
    let dy = entity.y - nearestY;
    let distance = Math.hypot(dx, dy);
    if (distance >= radius) return;
    let push = radius - distance;
    if (distance === 0) {
      const toLeft = entity.x - (centerX - halfWidth);
      const toRight = centerX + halfWidth - entity.x;
      const toTop = entity.y - (centerY - halfHeight);
      const toBottom = centerY + halfHeight - entity.y;
      const edge = Math.min(toLeft, toRight, toTop, toBottom);
      if (edge === toLeft) dx = -1;
      else if (edge === toRight) dx = 1;
      else if (edge === toTop) dy = -1;
      else dy = 1;
      push = radius + edge;
      distance = 0;
    }
    const length = Math.hypot(dx, dy) || 1;
    entity.x = this.clamp(entity.x + dx / length * push, CONFIG.map.wall + radius, this.world - CONFIG.map.wall - radius);
    entity.y = this.clamp(entity.y + dy / length * push, CONFIG.map.wall + radius, this.world - CONFIG.map.wall - radius);
  }

  private indexObstacleCircles(circles: Array<Vec & { radius: number }>) {
    const index = new SpatialIndex<Vec & { radius: number }>(128);
    for (const circle of circles) index.insert(circle, circle.radius, circle.radius);
    return index;
  }

  private resolveObstacleCollisions(
    entity: Vec,
    radius: number,
    ignoreCart = false,
    cached?: Array<Vec & { radius: number }>,
    spatialIndex?: SpatialIndex<Vec & { radius: number }>,
  ) {
    const obstacleList = cached ?? (spatialIndex ? [] : this.obstacleCircles(ignoreCart));
    const campfire = this.state.campfire;
    const house = this.state.house.built ? this.state.house : null;
    const refinery = this.state.refinery.built ? this.state.refinery : null;
    const tecelaria = this.state.tecelaria.built ? this.state.tecelaria : null;
    for (let pass = 0; pass < 3; pass++) {
      const nearbyObstacles = spatialIndex
        ? spatialIndex.queryRect(
          entity.x - radius - spatialIndex.maxRadius,
          entity.y - radius - spatialIndex.maxRadius,
          entity.x + radius + spatialIndex.maxRadius,
          entity.y + radius + spatialIndex.maxRadius,
        )
        : obstacleList;
      for (const obstacle of nearbyObstacles) {
        // Estruturas usam caixas baixas na base do sprite para liberar passagem por cima.
        if (campfire && obstacle.x === campfire.x && obstacle.y === campfire.y + 1) continue;
        if (house && obstacle.x === house.x && obstacle.y === house.y + 1) continue;
        if (refinery && obstacle.x === refinery.x && obstacle.y === refinery.y + 1) continue;
        if (tecelaria && obstacle.x === tecelaria.x && obstacle.y === tecelaria.y + 1) continue;
        let dx = entity.x - obstacle.x;
        let dy = entity.y - obstacle.y;
        let distance = Math.hypot(dx, dy);
        const minimum = radius + obstacle.radius;
        if (distance >= minimum) continue;
        if (distance === 0) {
          dx = 1;
          dy = 0;
          distance = 1;
        }
        const push = minimum - distance;
        entity.x = this.clamp(entity.x + dx / distance * push, CONFIG.map.wall + radius, this.world - CONFIG.map.wall - radius);
        entity.y = this.clamp(entity.y + dy / distance * push, CONFIG.map.wall + radius, this.world - CONFIG.map.wall - radius);
      }
      if (campfire) this.resolveStructureBox(entity, radius, campfire.x, campfire.y + 30, 34, 9);
      if (house) this.resolveStructureBox(entity, radius, house.x, house.y + 24, 25, 9);
      if (refinery) this.resolveStructureBox(entity, radius, refinery.x, refinery.y + 34, 39, 12);
      if (tecelaria) this.resolveStructureBox(entity, radius, tecelaria.x, tecelaria.y + 34, 39, 12);
    }
    pushOutOfLake(this.state.lake, entity, radius);
  }

  private isPlayerAtTreeShadow(tree: Tree) {
    const scale = this.treeScale(tree);
    const shadow = this.treeBase(tree);
    const feet = playerFeet(this.state.player);
    const dx = feet.x - shadow.x;
    const dy = feet.y - shadow.y;
    const collisionR = 9.6 * scale + CONFIG.player.footRadius;
    const oldRx = (19 * scale + CONFIG.player.footRadius) * 1.2;
    const interactionRadius = Math.max(oldRx, collisionR + CONFIG.interaction.margin);
    return Math.hypot(dx, dy) <= interactionRadius;
  }

  private separateEnemies() {
    const profiling = this.perfDiagnosticsEnabled;
    const startedAt = profiling ? performance.now() : 0;
    if (profiling) this.perfDiagnostics.separateCalls += 1;
    const { minDistance, iterations } = CONFIG.enemy.separation;
    const cellSize = 64;
    const minX = CONFIG.map.wall + CONFIG.enemy.radius;
    const maxX = this.world - CONFIG.map.wall - CONFIG.enemy.radius;
    const minY = minX;
    const maxY = maxX;

    const hostiles = this.separationHostilesBuffer;
    const grid = this.separationGrid;
    const gridCells = this.separationGridCells;

    for (let iteration = 0; iteration < iterations; iteration++) {
      hostiles.length = 0;
      for (const enemy of this.state.enemies) {
        if (!enemy.animalKind) hostiles.push(enemy);
      }
      if (profiling) {
        if (iteration === 0) {
          this.perfDiagnostics.hostileCountTotal += hostiles.length;
          this.perfDiagnostics.hostileCountMax = Math.max(this.perfDiagnostics.hostileCountMax, hostiles.length);
        }
        this.perfDiagnostics.iterations += 1;
      }

      for (const cell of gridCells) cell.length = 0;
      grid.clear();
      let nextCellIndex = 0;
      for (const enemy of hostiles) {
        const key = separationCellKey(Math.floor(enemy.x / cellSize), Math.floor(enemy.y / cellSize));
        let cell = grid.get(key);
        const occupancyAfterInsert = cell ? cell.length + 1 : 1;
        if (cell) {
          cell.push(enemy);
        } else {
          cell = gridCells[nextCellIndex];
          if (cell) cell.length = 0;
          else {
            cell = [];
            gridCells.push(cell);
          }
          nextCellIndex += 1;
          cell.push(enemy);
          grid.set(key, cell);
        }
        if (profiling) this.perfDiagnostics.maxCellOccupancy = Math.max(this.perfDiagnostics.maxCellOccupancy, occupancyAfterInsert);
      }

      const cellReach = Math.ceil(minDistance / cellSize);
      for (const enemy of hostiles) {
        const cellX = Math.floor(enemy.x / cellSize);
        const cellY = Math.floor(enemy.y / cellSize);
        for (let offsetY = -cellReach; offsetY <= cellReach; offsetY++) {
          for (let offsetX = -cellReach; offsetX <= cellReach; offsetX++) {
            const neighbors = grid.get(separationCellKey(cellX + offsetX, cellY + offsetY));
            if (!neighbors) continue;
            for (const other of neighbors) {
              if (other.id <= enemy.id) continue;
              if (profiling) this.perfDiagnostics.candidatePairs += 1;
              let dx = other.x - enemy.x;
              let dy = other.y - enemy.y;
              let distance = Math.hypot(dx, dy);
              if (distance >= minDistance) continue;
              if (profiling) this.perfDiagnostics.overlapPairs += 1;
              if (distance === 0) {
                const angle = ((enemy.id * 31 + other.id * 17) % 360) * Math.PI / 180;
                dx = Math.cos(angle);
                dy = Math.sin(angle);
                distance = 1;
              }
              const overlap = minDistance - distance;
              const pushX = (dx / distance) * overlap / 2;
              const pushY = (dy / distance) * overlap / 2;
              enemy.x = this.clamp(enemy.x - pushX, minX, maxX);
              enemy.y = this.clamp(enemy.y - pushY, minY, maxY);
              other.x = this.clamp(other.x + pushX, minX, maxX);
              other.y = this.clamp(other.y + pushY, minY, maxY);
              if (profiling) this.perfDiagnostics.pushes += 1;
            }
          }
        }
      }
    }
    if (profiling) this.perfDiagnostics.separateEnemiesMs += performance.now() - startedAt;
  }

  private autoAttack() {
    if (this.state.cart.carried) return;
    const weapon = CONFIG.weapons[this.state.weapon];
    const effectiveAttackSpeed = weapon.attackSpeed
      * (1 + this.cookingBaseBonuses().velocidadeAtaque / 100);
    if (this.local.attackTimer < 1 / effectiveAttackSpeed) return;
    const p = this.state.player;
    const manualAim = this.getAimInput();
    const manualAimAngle = manualAim ? Math.atan2(manualAim.y, manualAim.x) : null;
    const normalAttackArc = Math.PI * 0.62;
    const halfAimCone = (CONFIG.aimAssist.preferredConeDeg * Math.PI / 180) / 2;
    const targets = this.state.enemies
      .filter(e => !e.animalKind)
      .map(e => ({ e, dx: e.x - p.x, dy: e.y - p.y, d: Math.hypot(e.x - p.x, e.y - p.y) }))
      .filter(v => v.d <= weapon.range)
      .sort((a, b) => a.d - b.d);
    const preferredTarget = manualAimAngle === null
      ? undefined
      : targets.find(v => isWithinAimCone(v.dx, v.dy, manualAimAngle, halfAimCone));
    // A preferência tem prioridade, mas nunca bloqueia o ataque: sem alvo no cone,
    // o motor volta ao inimigo mais próximo em qualquer direção.
    const target = preferredTarget ?? targets[0];
    if (!target) return;
    const attackAngle = preferredTarget && manualAimAngle !== null
      ? manualAimAngle
      : Math.atan2(target.e.y - p.y, target.e.x - p.x);
    this.local.attackTimer = 0;
    this.local.combatLockTimer = 0.24;
    if (weapon.kind === 'melee') {
      this.state.swordSwingAngle = attackAngle;
      this.state.swordSwingTimer = 0.24;
      this.onSound?.({ type: 'attack', classId: this.state.classId });
      const shockwaveConfig = CONFIG.warriorShockwave;
      const warriorShockwave = this.state.classId === 'guerreiro'
        && (this.local.warriorAttackCount + 1) % shockwaveConfig.everyAttack === 0;
      if (this.state.classId === 'guerreiro') {
        this.local.warriorAttackCount = (this.local.warriorAttackCount + 1) % shockwaveConfig.everyAttack;
      }
      const hits = this.state.enemies.filter(e => {
        if (e.animalKind) return false;
        const ex = e.x - p.x, ey = e.y - p.y;
        const distance = Math.hypot(ex, ey);
        const angle = Math.atan2(ey, ex);
        const difference = Math.abs(Math.atan2(Math.sin(angle - this.state.swordSwingAngle), Math.cos(angle - this.state.swordSwingAngle)));
        if (warriorShockwave) return distance <= shockwaveConfig.radius && difference <= shockwaveConfig.arc / 2;
        return distance <= weapon.range && difference <= normalAttackArc / 2;
      }).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      if (warriorShockwave) {
        this.state.explosions.push({
          x: p.x, y: p.y, id: this.nextId++, age: 0, duration: 0.24,
          radius: shockwaveConfig.radius, color: '#f2d06b',
          angle: this.state.swordSwingAngle, arc: shockwaveConfig.arc,
        });
      }
      // A onda empurra todos os alvos no leque, mas limita o dano aos 15 mais próximos.
      const damageTargets = warriorShockwave ? hits.slice(0, shockwaveConfig.maxTargets) : hits;
      for (const enemy of damageTargets) {
        const vulnerability = this.getDayNightState().vulnerability;
        const damage = this.getWeaponBaseDamage() * this.getCookingDamageMultiplier() * (1 + vulnerability)
          * (warriorShockwave ? shockwaveConfig.damageMultiplier : 1);
        this.recordClassDamage(enemy, damage);
        enemy.hp -= damage;
        this.addFloatingDamage(enemy.x, enemy.y - CONFIG.enemy.radius * 1.7, damage, '#ffffff');
        this.registerDruidBasicHit(damage);
      }
      for (const enemy of damageTargets.filter(e => e.hp <= 0)) this.killEnemy(enemy.id, true, 'player', 'espada');
      // Mantém o empurrão em todos os inimigos sobreviventes dentro do arco, inclusive os sem dano.
      for (const enemy of hits) {
        if (enemy.hp <= 0 || !this.state.enemies.some(alive => alive.id === enemy.id)) continue;
        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;
        const distance = Math.hypot(dx, dy) || 1;
        const knockback = CONFIG.weapons.espada.knockback
          * (warriorShockwave ? shockwaveConfig.knockbackMultiplier : 1);
        const destination = {
          x: enemy.x + dx / distance * knockback,
          y: enemy.y + dy / distance * knockback,
        };
        this.resolveObstacleCollisions(destination, CONFIG.enemy.radius);
        enemy.x = destination.x;
        enemy.y = destination.y;
      }
    } else {
      const rangedId = this.state.weapon as 'cajado' | 'bastao' | 'arco';
      const gripX = p.x + this.local.weaponSide * CONFIG.player.auraRadius;
      const gripY = p.y - CONFIG.player.radius * 0.1;
      // Para o arco, a ponta/muzzle permanece ancorada na corda; a velocidade usa o ângulo manual exato.
      const projectileAngle = preferredTarget && manualAimAngle !== null
        ? manualAimAngle
        : rangedId === 'arco'
          ? Math.atan2(target.e.y - gripY, target.e.x - gripX)
          : Math.atan2(target.e.y - p.y, target.e.x - p.x);
      // Prefere a ponta realmente desenhada no último quadro; sem desenho (ex.: simulador), usa a pose de repouso.
      const muzzle = (!this.headless ? getDrawnMuzzle(rangedId, this.state.elapsed) : null)
        ?? rangedMuzzle(rangedId, this.local.weaponSide, projectileAngle, CONFIG.player.radius);
      const shotX = p.x + muzzle.x;
      const shotY = p.y + muzzle.y;
      const dx = manualAimAngle === null ? target.e.x - shotX : Math.cos(projectileAngle);
      const dy = manualAimAngle === null ? target.e.y - shotY : Math.sin(projectileAngle);
      const dist = manualAimAngle === null ? Math.hypot(dx, dy) || 1 : 1;
      const explosive = this.state.classId === 'mago' && (this.local.mageAttackCount + 1) % CONFIG.mageExplosion.everyAttack === 0;
      if (this.state.classId === 'mago') this.local.mageAttackCount = (this.local.mageAttackCount + 1) % CONFIG.mageExplosion.everyAttack;
      const remainingRange = Math.max(0, weapon.range - Math.hypot(muzzle.x, muzzle.y));

      this.state.shots.push({ id: this.nextId++, x: shotX, y: shotY, vx: dx / dist * weapon.projectileSpeed, vy: dy / dist * weapon.projectileSpeed, damage: this.getWeaponBaseDamage() * this.getCookingDamageMultiplier(), kind: weapon.kind, life: remainingRange / weapon.projectileSpeed + 0.2, targetId: target.e.id, weapon: this.state.weapon, explosive, ...(weapon.kind === 'arrow' ? { hitEnemyIds: [] } : {}) });
      if (rangedId === 'arco') markArrowReleased(this.state.elapsed);
      this.onSound?.({ type: 'attack', classId: this.state.classId, explosive });
    }
  }
  private autoKnife() {
    if (this.state.player.moving || this.fishingTimer > 0
      || this.state.cart.carried || this.local.knifeHitTimer > 0) return;
    const feet = playerFeet(this.state.player);
    const target = this.state.enemies
      .filter((enemy): enemy is Enemy & { animalKind: 'wolf' | 'chicken' } => !!enemy.animalKind)
      .map(enemy => ({
        enemy,
        distance: Math.hypot(enemy.x - feet.x, enemy.y - feet.y),
        radius: CONFIG.wildlife[enemy.animalKind === 'wolf' ? 'wolves' : 'chickens'].radius,
      }))
      .filter(({ enemy, distance, radius }) =>
        distance - radius <= CONFIG.knife.reach && !this.arrowHitsSolidObstacle(feet, enemy),
      )
      .sort((a, b) => a.distance - b.distance)[0];
    if (!target) return;
    this.local.knifeHitTimer = CONFIG.knife.hitInterval;
    this.recordProficiency('faca_esfolar');
    const bonus = this.rollProficiencyDropBonus('faca_esfolar', target.enemy.rarity);
    if (bonus) {
      const bonusKind: WildlifeDropKind = target.enemy.animalKind === 'wolf'
        ? (this.random() < 0.5 ? 'wolf_hide' : 'wolf_meat')
        : (this.random() < 0.5 ? 'feather' : 'chicken_meat');
      this.state.wildlifeDrops.push({
        id: this.nextId++, kind: bonusKind, amount: 1,
        x: target.enemy.x, y: target.enemy.y, age: 0, rarity: bonus.rarity,
      });
    }
    this.state.knifeSwingAngle = this.anchorGatherTool(target.enemy.x, target.enemy.y, target.enemy.y + target.radius + 2);
    this.state.knifeSwingTimer = CONFIG.gathering.toolAnimationDuration;
    target.enemy.hits = (target.enemy.hits ?? 0) + 1;
    this.addFloatingLabel(target.enemy.x, target.enemy.y - target.radius * 1.35, '✦', '#d7b66e');
    this.onSound?.({ type: 'gather', kind: 'wood' });
    if (target.enemy.hits >= CONFIG.knife.hitsToKill[target.enemy.animalKind]) {
      this.killEnemy(target.enemy.id, false, 'player');
    }
  }

  /** Ancora a ferramenta no CENTRO visual do recurso (cabeça da ferramenta em cima dele). Retorna o ângulo (0 = jogador à esquerda, π = à direita). */
  private anchorGatherTool(tx: number, ty: number, depth: number) {
    this.state.gatherX = tx;
    this.state.gatherY = ty;
    this.state.gatherDepth = depth;
    return this.state.player.x <= tx ? 0 : Math.PI;
  }

  private getCookingGatheringInterval(key?: 'machado_madeira' | 'picareta' | 'foice_mao'): number {
    const proficiencyLevel = key ? this.getProficiencyLevel(key) : 0;
    const proficiencySpeedBonus = CONFIG.gathering.proficiencySpeedMaxBonus
      * proficiencyLevel / CONFIG.proficiencyRarityBonus.maxLevel;
    return CONFIG.gathering.baseInterval
      / (1 + this.cookingBaseBonuses().velocidadeColeta / 100 + proficiencySpeedBonus);
  }

  private autoGather() {
    if (this.state.player.moving || this.fishingTimer > 0
      || this.state.cart.carried || this.local.combatLockTimer > 0 || this.state.knifeSwingTimer > 0) return;
    const weapon = CONFIG.weapons[this.state.weapon];
    const p = this.state.player;
    // Combate tem prioridade, mas sua velocidade não determina a cadência de coleta.
    if (this.state.enemies.some(enemy => !enemy.animalKind && Math.hypot(enemy.x - p.x, enemy.y - p.y) <= weapon.range)) return;
    const christmasTarget = this.state.christmasTree && !this.state.christmasTree.inactive && canHitChristmasTree(this.phase, this.nightNumber, this.christmasMinNight) && this.gatherDist(this.state.christmasTree.x, this.state.christmasTree.y + 112) <= CONFIG.trees.cutRange * 1.3
      ? { tree: this.state.christmasTree, d: this.gatherDist(this.state.christmasTree.x, this.state.christmasTree.y + 112) }
      : undefined;
    const jabuticabaTarget = this.state.jabuticabaTree && this.gatherDist(this.state.jabuticabaTree.x, this.state.jabuticabaTree.y + 94.25) <= CONFIG.trees.cutRange
      ? { tree: this.state.jabuticabaTree, d: this.gatherDist(this.state.jabuticabaTree.x, this.state.jabuticabaTree.y + 94.25) }
      : undefined;
    const treeTarget = this.state.trees
      .filter(tree => this.isPlayerAtTreeShadow(tree))
      .map(tree => ({ tree, d: this.gatherDist(this.treeBase(tree).x, this.treeBase(tree).y) }))
      .sort((a, b) => a.d - b.d)[0];
    const rockTarget = this.state.rocks
      .filter(rock => rock.hits > 0 && this.isPlayerAtRock(rock))
      .map(rock => ({ rock, d: this.rockGatherDist(rock.x, rock.y) }))
      .sort((a, b) => a.d - b.d)[0];
    const vegetableTarget = this.state.vegetablePlants.filter(plant => this.isPlayerAtVegetable(plant)).map(plant => ({ plant, d: this.gatherDist(plant.x, plant.y) })).sort((a, b) => a.d - b.d)[0];
    const cottonTarget = this.state.cottonPlants
      .filter(plant => this.isPlayerAtCottonPlant(plant))
      .map(plant => ({ plant, d: this.gatherDist(plant.x, plant.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!treeTarget && !jabuticabaTarget && !christmasTarget && !rockTarget && !cottonTarget && !vegetableTarget) return;

    const selectedProficiencyKey = christmasTarget
      ? undefined
      : jabuticabaTarget
        && (!treeTarget || jabuticabaTarget.d <= treeTarget.d)
        && (!rockTarget || jabuticabaTarget.d <= rockTarget.d)
        && (!cottonTarget || jabuticabaTarget.d <= cottonTarget.d)
        && (!vegetableTarget || jabuticabaTarget.d <= vegetableTarget.d)
        ? 'machado_madeira'
        : treeTarget
          && (!rockTarget || treeTarget.d <= rockTarget.d)
          && (!cottonTarget || treeTarget.d <= cottonTarget.d)
          && (!vegetableTarget || treeTarget.d <= vegetableTarget.d)
          ? 'machado_madeira'
          : rockTarget && (!cottonTarget || rockTarget.d <= cottonTarget.d)
            && (!vegetableTarget || rockTarget.d <= vegetableTarget.d)
            ? 'picareta'
            : cottonTarget && (!vegetableTarget || cottonTarget.d <= vegetableTarget.d)
              ? 'foice_mao'
              : vegetableTarget ? 'foice_mao' : undefined;
    if (this.local.gatheringTimer < this.getCookingGatheringInterval(selectedProficiencyKey)) return;

    this.local.gatheringTimer = 0;
    if (christmasTarget) {
      const tree = christmasTarget.tree;
      let queued = false;
      try { queued = this.christmasTreeHitHandler?.(this.nightNumber) === true; } catch { /* RPC nunca interrompe o motor. */ }
      if (!queued) return;
      tree.swing = performance.now() / 1000;
      this.state.treeChopAngle = this.anchorGatherTool(tree.x, tree.y + 42, tree.y + 126);
      this.state.treeChopTimer = CONFIG.gathering.toolAnimationDuration;
      this.onSound?.({ type: 'gather', kind: 'wood', done: false });
    } else if (jabuticabaTarget && (!treeTarget || jabuticabaTarget.d <= treeTarget.d) && (!rockTarget || jabuticabaTarget.d <= rockTarget.d) && (!cottonTarget || jabuticabaTarget.d <= cottonTarget.d) && (!vegetableTarget || jabuticabaTarget.d <= vegetableTarget.d)) {
      this.state.treeChopAngle = this.anchorGatherTool(jabuticabaTarget.tree.x, jabuticabaTarget.tree.y + 35, jabuticabaTarget.tree.y + 99);
      this.state.treeChopTimer = CONFIG.gathering.toolAnimationDuration;
      this.recordProficiency('machado_madeira');
      this.hitJabuticabaTree();
      this.onSound?.({ type: 'gather', kind: 'wood', done: !this.state.jabuticabaTree });
    } else if (treeTarget && (!rockTarget || treeTarget.d <= rockTarget.d) && (!cottonTarget || treeTarget.d <= cottonTarget.d) && (!vegetableTarget || treeTarget.d <= vegetableTarget.d)) {
      const targetTree = this.state.trees.find(value => value.id === treeTarget.tree.id);
      if (!targetTree) return;
      this.state.treeChopAngle = this.anchorGatherTool(
        targetTree.x,
        targetTree.y + 6 * this.treeScale(targetTree),
        // A árvore usa escalas visuais maiores no Canvas; a ferramenta precisa
        // ficar depois dela na ordenação para não ser encoberta pela copa/tronco.
        targetTree.y + 30 * (targetTree.size === 'small' ? 1.75 : targetTree.size === 'medium' ? 2.45 : 3.25) + 1,
      );
      this.state.treeChopTimer = CONFIG.gathering.toolAnimationDuration;
      this.recordProficiency('machado_madeira');
      targetTree.hits -= 1;
      const bonus = this.rollProficiencyDropBonus('machado_madeira', targetTree.rarity, targetTree.size);
      if (bonus) {
        const base = this.treeBase(targetTree);
        this.state.woodDrops.push({
          id: this.nextId++, x: base.x, y: base.y, amount: 1, age: 0, rarity: bonus.rarity,
        });
      }
      this.onSound?.({ type: 'gather', kind: 'wood', done: targetTree.hits <= 0 });
      if (targetTree.hits <= 0) this.cutTree(targetTree.id);
    } else if (rockTarget && (!cottonTarget || rockTarget.d <= cottonTarget.d) && (!vegetableTarget || rockTarget.d <= vegetableTarget.d)) {
      this.state.rockMineAngle = this.anchorGatherTool(rockTarget.rock.x, rockTarget.rock.y - 6 * this.rockDrawScale(rockTarget.rock), rockTarget.rock.y + 12 * this.rockDrawScale(rockTarget.rock) + 1);
      this.state.rockMineTimer = CONFIG.gathering.toolAnimationDuration;
      this.recordProficiency('picareta');
      this.hitRock(rockTarget.rock.id);
      if (rockTarget.rock.hits <= 0) this.pendingRockRemovalId = rockTarget.rock.id;
      this.onSound?.({ type: 'gather', kind: 'stone', done: rockTarget.rock.hits <= 0 });
    } else if (cottonTarget && (!vegetableTarget || cottonTarget.d <= vegetableTarget.d)) {
      const targetPlant = this.state.cottonPlants.find(value => value.id === cottonTarget.plant.id);
      if (!targetPlant) return;
      this.state.cottonHarvestAngle = this.anchorGatherTool(targetPlant.x, targetPlant.y - 6, targetPlant.y + 13 * 1.2 + 1);
      this.state.cottonHarvestTimer = CONFIG.gathering.toolAnimationDuration;
      this.recordProficiency('foice_mao');
      this.hitCottonPlant(targetPlant.id);
      this.onSound?.({ type: 'gather', kind: 'cotton', done: targetPlant.hits <= 0 });
    } else if (vegetableTarget) {
      const targetPlant = this.state.vegetablePlants.find(value => value.id === vegetableTarget.plant.id);
      if (!targetPlant) return;
      this.state.cottonHarvestAngle = this.anchorGatherTool(targetPlant.x, targetPlant.y - 6, targetPlant.y + 13 * 1.2 + 1);
      this.state.cottonHarvestTimer = CONFIG.gathering.toolAnimationDuration;
      this.recordProficiency('foice_mao');
      this.hitVegetable(targetPlant.id);
      this.onSound?.({ type: 'gather', kind: 'cotton', done: targetPlant.hits <= 1 });
    }
  }

  private arrowHitsSolidObstacle(from: Vec, to: Vec) {
    if (to.x < CONFIG.map.wall || to.y < CONFIG.map.wall || to.x > this.world - CONFIG.map.wall || to.y > this.world - CONFIG.map.wall) return true;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    for (const obstacle of this.obstacleCircles(false)) {
      const projection = lengthSquared === 0 ? 0 : this.clamp(((obstacle.x - from.x) * dx + (obstacle.y - from.y) * dy) / lengthSquared, 0, 1);
      const nearestX = from.x + projection * dx;
      const nearestY = from.y + projection * dy;
      if (Math.hypot(obstacle.x - nearestX, obstacle.y - nearestY) <= obstacle.radius + 3) return true;
    }
    return false;
  }

  private moveShots(dt: number) {
    for (const shot of [...this.state.shots]) {
      const previousPosition = { x: shot.x, y: shot.y };

      // Magias (orbes) são teleguiadas ao alvo escolhido no disparo.
      // Se ele morrer/desaparecer, a magia mantém a última direção e não troca de alvo.
      let guidedTarget: Enemy | undefined;
      if (shot.kind === 'orb') {
        guidedTarget = this.state.enemies.find(enemy => enemy.id === shot.targetId);
        if (guidedTarget) {
          const speed = Math.hypot(shot.vx, shot.vy) || CONFIG.weapons.cajado.projectileSpeed;
          const dx = guidedTarget.x - shot.x;
          const dy = guidedTarget.y - shot.y;
          const distance = Math.hypot(dx, dy) || 1;
          shot.vx = dx / distance * speed;
          shot.vy = dy / distance * speed;
        }
      }

      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      // Enquanto o alvo original existir, a magia não expira antes de alcançá-lo.
      // Flechas e magias cujo alvo desapareceu continuam usando o tempo de vida normal.
      if (shot.kind === 'arrow' || !guidedTarget) shot.life -= dt;

      if (shot.kind === 'arrow' && this.arrowHitsSolidObstacle(previousPosition, shot)) {
        this.state.shots = this.state.shots.filter(s => s.id !== shot.id);
        continue;
      }

      // Verifica todo o trecho percorrido neste frame, não apenas o ponto final.
      // Flechas atingem qualquer inimigo que cruzar sua linha; magias só colidem
      // com o alvo que estavam perseguindo.
      const segmentX = shot.x - previousPosition.x;
      const segmentY = shot.y - previousPosition.y;
      const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
      const candidates = this.state.enemies
        .filter(enemy => !enemy.animalKind && (shot.kind === 'arrow'
          ? !(shot.hitEnemyIds ?? []).includes(enemy.id)
          : enemy.id === shot.targetId))
        .map(enemy => {
          const projection = segmentLengthSquared === 0 ? 0 : this.clamp(
            ((enemy.x - previousPosition.x) * segmentX + (enemy.y - previousPosition.y) * segmentY) / segmentLengthSquared,
            0,
            1,
          );
          const nearestX = previousPosition.x + projection * segmentX;
          const nearestY = previousPosition.y + projection * segmentY;
          return { enemy, projection, distance: Math.hypot(enemy.x - nearestX, enemy.y - nearestY) };
        })
        .filter(hit => hit.distance < CONFIG.enemy.radius + 6)
        .sort((a, b) => a.projection - b.projection);
      const collision = candidates[0];

      if (collision && shot.kind === 'arrow') {
        const target = collision.enemy;
        // Deixa a flecha no ponto do impacto para que ela continue pela mesma
        // linha no próximo frame e possa atravessar outros inimigos.
        shot.x = previousPosition.x + segmentX * collision.projection;
        shot.y = previousPosition.y + segmentY * collision.projection;
        const hitIds = shot.hitEnemyIds ?? (shot.hitEnemyIds = []);
        const hitIndex = hitIds.length;
        if (hitIndex >= CONFIG.archerPierce.damageFactors.length) {
          this.state.shots = this.state.shots.filter(s => s.id !== shot.id);
          continue;
        }
        const firstHit = hitIds.length === 0;
        hitIds.push(target.id);
        const damage = shot.damage * CONFIG.archerPierce.damageFactors[hitIndex] * (1 + this.getDayNightState().vulnerability);
        if (firstHit && this.state.classId === 'arqueiro') {
          this.local.archerHealArrowCount += 1;
          if (this.local.archerHealArrowCount >= CONFIG.archerHeal.arrowsPerHeal) {
            this.local.archerHealArrowCount = 0;
            this.healPlayer(damage * CONFIG.archerHeal.damageFraction, 'archer-heal-arrow');
          }
        }
        this.recordClassDamage(target, damage);
        target.hp -= damage;
        this.addFloatingDamage(target.x, target.y - CONFIG.enemy.radius * 1.7, damage, firstHit ? '#ffffff' : '#d7b66e', firstHit ? 1 : 2 / 3);
        if (target.hp <= 0) this.killEnemy(target.id, true, 'player', shot.weapon);
        if (this.state.classId === 'arqueiro') {
          const speedFactor = CONFIG.archerPierce.speedFactors[hitIndex];
          if (speedFactor !== undefined) {
            const currentSpeed = Math.hypot(shot.vx, shot.vy) || 1;
            const targetSpeed = CONFIG.weapons.arco.projectileSpeed * speedFactor;
            shot.vx = shot.vx / currentSpeed * targetSpeed;
            shot.vy = shot.vy / currentSpeed * targetSpeed;
          }
        }
        if (hitIds.length >= CONFIG.archerPierce.damageFactors.length || shot.life <= 0) {
          this.state.shots = this.state.shots.filter(s => s.id !== shot.id);
        }
      } else if (collision) {
        const target = collision.enemy;
        this.state.shots = this.state.shots.filter(s => s.id !== shot.id);
        if (shot.explosive) {
          const impact = { x: target.x, y: target.y };
          this.state.explosions.push({ ...impact, id: this.nextId++, age: 0, duration: 0.24 });
          this.onSound?.({ type: 'explosion', kind: 'mage' });
          const vulnerability = 1 + this.getDayNightState().vulnerability;
          const basicDamage = shot.damage * vulnerability;
          this.recordClassDamage(target, basicDamage);
          target.hp -= basicDamage;
          this.addFloatingDamage(target.x, target.y - CONFIG.enemy.radius * 1.7, basicDamage, '#ffffff');
          const damage = shot.damage * CONFIG.mageExplosion.damageMultiplier * vulnerability;
          const hits = this.state.enemies
            .filter(enemy => !enemy.animalKind && enemy.id !== target.id)
            .map(enemy => ({ enemy, distance: Math.hypot(enemy.x - impact.x, enemy.y - impact.y) }))
            .filter(({ distance }) => distance <= CONFIG.mageExplosion.radius)
            .sort((a, b) => a.distance - b.distance)
            .slice(0, Math.max(0, CONFIG.mageExplosion.maxTargets - 1))
            .map(({ enemy }) => enemy);
          for (const enemy of hits) {
            this.recordClassDamage(enemy, damage);
            enemy.hp -= damage;
            this.addFloatingDamage(enemy.x, enemy.y - CONFIG.enemy.radius * 1.7, damage, '#9c8be8', 2 / 3);
          }
          for (const enemy of [target, ...hits].filter(enemy => enemy.hp <= 0)) this.killEnemy(enemy.id, true, 'player', shot.weapon);
        } else {
          const effectiveDamage = shot.damage * (1 + this.getDayNightState().vulnerability);
          this.recordClassDamage(target, effectiveDamage);
          target.hp -= effectiveDamage;
          this.addFloatingDamage(target.x, target.y - CONFIG.enemy.radius * 1.7, effectiveDamage, '#ffffff');
          if (this.state.classId === 'druida') {
            for (const enemy of this.state.enemies) {
              if (enemy.animalKind || Math.hypot(enemy.x - target.x, enemy.y - target.y) > CONFIG.druidSlow.radius) continue;
              enemy.slowRemaining = Math.max(enemy.slowRemaining ?? 0, CONFIG.druidSlow.duration);
            }
            const newPoisonDamage = shot.damage * CONFIG.druidPoison.damagePerTickFactor * (1 + this.getDayNightState().vulnerability);
            const currentPoisonDamage = (target.poisonRemaining ?? 0) > 0 ? target.poisonDamage ?? 0 : 0;
            target.poisonDamage = Math.max(currentPoisonDamage, newPoisonDamage);
            target.poisonSource = 'bastao';
            target.poisonRemaining = CONFIG.druidPoison.duration;
            target.poisonTick = CONFIG.druidPoison.tickInterval;
            // Um alvo morto pelo próprio impacto ainda transmite o veneno antes de sair da lista.
            if (target.hp <= 0) this.spreadDruidPoisonFrom(target);
          }
          this.registerDruidBasicHit(effectiveDamage);
          if (target.hp <= 0) this.killEnemy(target.id, true, 'player', shot.weapon);
        }
      } else if (shot.life <= 0) {
        this.state.shots = this.state.shots.filter(s => s.id !== shot.id);
      }
    }
  }

  private spreadDruidPoisonFrom(source: Enemy): void {
    if (this.state.classId !== 'druida' || source.animalKind
      || (source.poisonRemaining ?? 0) <= 0 || (source.poisonDamage ?? 0) <= 0) return;
    let poisonedCount = 0;
    for (const enemy of this.state.enemies) {
      if (!enemy.animalKind && (enemy.poisonRemaining ?? 0) > 0) poisonedCount += 1;
    }
    if (poisonedCount >= CONFIG.druidContagion.maxPoisoned) return;
    for (const target of this.state.enemies) {
      if (poisonedCount >= CONFIG.druidContagion.maxPoisoned) break;
      if (target.animalKind || target.id === source.id || (target.poisonRemaining ?? 0) > 0) continue;
      if (Math.hypot(target.x - source.x, target.y - source.y) > CONFIG.druidContagion.radius) continue;
      target.poisonRemaining = source.poisonRemaining;
      target.poisonTick = source.poisonTick;
      target.poisonDamage = source.poisonDamage;
      target.poisonSource = source.poisonSource ?? 'bastao';
      poisonedCount += 1;
    }
  }

  private updateDruidEffects(dt: number) {
    if (this.state.classId === 'druida') {
      this.local.druidContagionTimer -= dt;
      while (this.local.druidContagionTimer <= 0) {
        this.local.druidContagionTimer += CONFIG.druidContagion.checkInterval;
        const sources = this.state.enemies.filter(enemy =>
          !enemy.animalKind && (enemy.poisonRemaining ?? 0) > 0 && (enemy.poisonDamage ?? 0) > 0,
        );
        for (const source of sources) this.spreadDruidPoisonFrom(source);
      }
    }
    // killEnemy substitui state.enemies; a iteração mantém a referência do array
    // deste passo, dispensando uma cópia temporária por frame.
    for (const enemy of this.state.enemies) {
      if (enemy.animalKind) continue;
      const activeTime = Math.min(dt, enemy.poisonRemaining ?? 0);
      if (activeTime <= 0) continue;
      enemy.poisonRemaining = Math.max(0, (enemy.poisonRemaining ?? 0) - dt);
      enemy.poisonTick = (enemy.poisonTick ?? CONFIG.druidPoison.tickInterval) - activeTime;
      while ((enemy.poisonTick ?? 0) <= 0) {
        const damage = enemy.poisonDamage ?? 0;
        this.recordClassDamage(enemy, damage);
        enemy.hp -= damage;
        this.addFloatingDamage(enemy.x, enemy.y - CONFIG.enemy.radius * 1.7, damage, '#3f8f45', 2 / 3);
        enemy.poisonTick = (enemy.poisonTick ?? 0) + CONFIG.druidPoison.tickInterval;
        if (enemy.hp <= 0) {
          this.killEnemy(enemy.id, true, 'player', enemy.poisonSource ?? 'bastao');
          break;
        }
      }
    }
  }

  private registerDruidBasicHit(currentHitDamage: number) {
    if (this.state.classId !== 'druida' || !Number.isFinite(currentHitDamage) || currentHitDamage <= 0) return;
    this.local.druidBasicHitCount += 1;
    if (this.local.druidBasicHitCount >= CONFIG.druidHeal.basicHitsPerHeal) {
      this.local.druidBasicHitCount = 0;
      this.healPlayer(currentHitDamage * CONFIG.druidHeal.basicHitDamageFraction, 'druid-basic-hit');
    }
  }

  private recordClassDamage(enemy: Enemy, amount: number): void {
    if (enemy.animalKind || !Number.isFinite(enemy.hp) || !Number.isFinite(amount) || amount <= 0) return;
    const effectiveDamage = Math.min(amount, Math.max(0, enemy.hp));
    if (effectiveDamage > 0) this.classUsage[this.state.classId].damage += effectiveDamage;
  }

  private killEnemy(id: number, countForDruidHealingOrb = true, killer: 'player' | 'wolf' = 'player', creditedWeapon?: WeaponId) {
    const e = this.state.enemies.find(v => v.id === id); if (!e) return;
    if (e.animalKind) {
      if (e.animalKind === 'chicken') this.releaseChickenHerbTarget(e);
      const drop = (kind: WildlifeDropKind, amount: number) => this.state.wildlifeDrops.push({ id: this.nextId++, kind, amount, x: e.x + (this.random() - 0.5) * 16, y: e.y + (this.random() - 0.5) * 16, age: 0, rarity: e.rarity });
      if (killer === 'player') {
        if (e.animalKind === 'wolf') this.state.wolvesKilled = (this.state.wolvesKilled ?? 0) + 1;
        else this.state.chickensKilled = (this.state.chickensKilled ?? 0) + 1;
      }
      if (e.animalKind === 'wolf') {
        drop('wolf_meat', 1 + Math.floor(this.random() * 2));
        drop('wolf_hide', 1 + Math.floor(this.random() * CONFIG.wildlife.wolves.hideDropMax));
      } else {
        if (killer === 'player') drop('chicken_meat', 1);
        drop('feather', 1 + Math.floor(this.random() * 3));
      }
      this.state.dyingEnemies.push({ ...e, deathAge: 0 });
      this.state.enemies = this.state.enemies.filter(v => v.id !== id);
      return;
    }
    if (creditedWeapon) this.recordWeaponKillProficiency(creditedWeapon);
    this.state.dyingEnemies.push({ ...e, deathAge: 0 });
    if (this.random() < CORE_DROP_CHANCE && this.random() < CORE_DROP_APPEARANCE_CHANCE) {
      const core = createClosedCore(() => this.random());
      this.state.coreDrops.push({ id: this.nextId++, x: e.x, y: e.y, age: 0, core });
    }
    if (rollCoinDrop(this.seed, e.id)) {
      this.state.coinDrops.push({ id: this.nextId++, x: e.x, y: e.y, age: 0, kind: 'coin' });
    }
    // O sorteio novo vem depois de toda a geração do núcleo para preservar a sequência anterior.
    const orbKind: Orb['kind'] = this.random() < CONFIG.orbs.healChance ? 'cura' : 'xp';
    this.state.xpOrbs.push({ id: this.nextId++, x: e.x, y: e.y, value: orbKind === 'cura' ? 0 : CONFIG.xp.perSlime, age: 0, kind: orbKind, trail: [] });
    if (countForDruidHealingOrb && this.state.classId === 'druida' && this.state.healingOrbs.length < CONFIG.druidHeal.maxOrbs) {
      this.local.druidKillsSinceOrb += 1;
      if (this.local.druidKillsSinceOrb >= CONFIG.druidHeal.killsPerOrb) {
        this.local.druidKillsSinceOrb = 0;
        this.state.healingOrbs.push({ id: this.nextId++, value: 14 });
      }
    }
    this.state.enemies = this.state.enemies.filter(v => v.id !== id); this.state.kills += 1;
    this.classUsage[this.state.classId].kills += 1;
  }

  private applyPlayerDamage(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const player = this.state.player;
    player.hp -= amount;
  }

  private healPlayer(amount: number, source: HealingSource): number {
    if (!Number.isFinite(amount) || amount <= 0 || this.state.dead) return 0;
    const player = this.state.player;
    const effectiveHp = Math.max(0, Math.min(player.maxHp, player.hp));
    const healed = Math.min(amount, Math.max(0, player.maxHp - effectiveHp));
    if (healed <= 0) return 0;
    player.hp = Math.min(player.maxHp, player.hp + healed);
    this.local.healthTransitionRemaining = 0;
    this.local.healthTransitionRate = 0;
    if (source === 'druid-basic-hit' || source === 'archer-heal-arrow' || source === 'tomato-soup') {
      this.pendingHealingLabelAmount += healed;
    } else {
      this.emitHealingLabel(healed);
    }
    return healed;
  }

  private activeHealingLabelCount(): number {
    let count = 0;
    for (const entry of this.state.floatingDamage) {
      if (entry.color === '#4dff82' && entry.label?.startsWith('+') && entry.age < entry.duration) count += 1;
    }
    return count;
  }

  private emitHealingLabel(amount: number): boolean {
    const rounded = Math.round(amount);
    if (rounded < 1) return true;
    if (this.accumulatePlayerFloatingText('healing', amount)) return true;
    if (this.activeHealingLabelCount() >= MAX_SIMULTANEOUS_HEAL_LABELS) {
      this.pendingHealingLabelAmount += amount;
      return false;
    }
    this.addFloatingLabel(this.state.player.x, this.state.player.y - CONFIG.player.radius * 1.8, `+${rounded}`, '#4dff82', 1, 0.72, amount);
    return true;
  }

  private updateHealingLabelBucket(dt: number): void {
    if (this.pendingHealingLabelAmount <= 0) {
      this.healingLabelElapsed = 0;
      return;
    }
    this.healingLabelElapsed += dt;
    if (this.healingLabelElapsed < 1) return;
    this.healingLabelElapsed = 0;
    if (Math.round(this.pendingHealingLabelAmount) < 1) return;
    const pending = this.pendingHealingLabelAmount;
    if (this.emitHealingLabel(pending)) this.pendingHealingLabelAmount = 0;
  }

  private enqueueFloatingDamage(text: FloatingDamage): void {
    while (this.state.floatingDamage.length >= CONFIG.floatingText.maxActive) {
      const oldest = this.state.floatingDamage.shift();
      if (oldest) {
        for (let index = 0; index < this.floatingDamageBatchCount; index++) {
          if (this.floatingDamageBatch[index] !== oldest) continue;
          this.floatingDamageBatch.copyWithin(index, index + 1, this.floatingDamageBatchCount);
          this.floatingDamageBatch[--this.floatingDamageBatchCount] = undefined as unknown as FloatingDamage;
          break;
        }
      }
    }
    this.state.floatingDamage.push(text);
    if (this.floatingDamageBatchCount >= CONFIG.floatingText.maxActive) {
      this.floatingDamageBatch.copyWithin(0, 1, this.floatingDamageBatchCount);
      this.floatingDamageBatchCount -= 1;
    }
    this.floatingDamageBatch[this.floatingDamageBatchCount++] = text;
    if (!this.updatingFloatingDamage) this.layoutFloatingDamageBatch();
  }

  private layoutFloatingDamageBatch(): void {
    let count = this.floatingDamageBatchCount;
    if (count === 0) return;
    // Ordenação por inserção estável em buffer pré-alocado: números maiores primeiro;
    // rótulos (amount=0) preservam sua ordem relativa de criação.
    for (let index = 1; index < count; index++) {
      const current = this.floatingDamageBatch[index]!;
      let previous = index - 1;
      while (previous >= 0 && this.floatingDamageBatch[previous]!.sortAmount < current.sortAmount) {
        this.floatingDamageBatch[previous + 1] = this.floatingDamageBatch[previous]!;
        previous -= 1;
      }
      this.floatingDamageBatch[previous + 1] = current;
    }

    const scales = FLOATING_TEXT_SLOT_SCALES;
    const spacing = CONFIG.floatingText.slotSpacing;
    const minimumSeparation = spacing * 0.85;
    // Marca todos os itens ainda não posicionados para que não ocupem o slot
    // dos primeiros durante a atribuição ordenada do mesmo passo.
    for (let index = 0; index < count; index++) this.floatingDamageBatch[index]!.slot = -1;
    for (let index = 0; index < count; index++) {
      const text = this.floatingDamageBatch[index]!;
      let slot = 0;
      for (; slot < CONFIG.floatingText.maxActive; slot++) {
        const candidateBaseY = text.playerTextKind ? (text.offsetY ?? 0) + slot * spacing : text.anchorY + slot * spacing;
        const candidateY = candidateBaseY - (text.age / text.duration) * 46;
        let occupied = false;
        for (let activeIndex = 0; activeIndex < this.state.floatingDamage.length; activeIndex++) {
          const active = this.state.floatingDamage[activeIndex]!;
          if (active === text || active.slot < 0
            || (active.age >= CONFIG.floatingText.groupMaxAge && !(active.playerTextKind && text.playerTextKind))) continue;
          if (!(active.playerTextKind && text.playerTextKind)
            && Math.abs(active.anchorX - text.anchorX) >= CONFIG.floatingText.groupRadiusX) continue;
          const activeBaseY = active.playerTextKind ? (active.offsetY ?? 0) + active.slot * spacing : active.y;
          const activeY = activeBaseY - (active.age / active.duration) * 46;
          if (Math.abs(activeY - candidateY) < minimumSeparation) {
            occupied = true;
            break;
          }
        }
        if (!occupied) break;
      }
      const assignedSlot = Math.min(slot, CONFIG.floatingText.maxActive - 1);
      text.slot = assignedSlot;
      text.x = text.playerTextKind ? text.anchorX : text.anchorX + (assignedSlot >= 4 ? (assignedSlot % 2 === 0 ? -30 : 30) : 0);
      text.y = text.anchorY + assignedSlot * spacing;
      text.scale = text.baseScale * scales[Math.min(assignedSlot, scales.length - 1)]!;
    }
    this.layoutPlayerFloatingTextStack();
    this.floatingDamageBatchCount = 0;
  }

  private layoutPlayerFloatingTextStack(): void {
    let count = 0;
    for (let index = 0; index < this.state.floatingDamage.length && count < CONFIG.floatingText.maxActive; index++) {
      const text = this.state.floatingDamage[index]!;
      if (text.playerTextKind) this.floatingDamageBatch[count++] = text;
    }
    if (count < 2) return;
    for (let index = 1; index < count; index++) {
      const current = this.floatingDamageBatch[index]!;
      let previous = index - 1;
      while (previous >= 0 && this.floatingDamageBatch[previous]!.sortAmount < current.sortAmount) {
        this.floatingDamageBatch[previous + 1] = this.floatingDamageBatch[previous]!;
        previous -= 1;
      }
      this.floatingDamageBatch[previous + 1] = current;
    }
    for (let index = 0; index < count; index++) this.floatingDamageBatch[index]!.slot = -1;
    const spacing = CONFIG.floatingText.slotSpacing;
    const minimumSeparation = spacing * 0.85;
    const scales = FLOATING_TEXT_SLOT_SCALES;
    for (let index = 0; index < count; index++) {
      const text = this.floatingDamageBatch[index]!;
      let slot = 0;
      for (; slot < CONFIG.floatingText.maxActive; slot++) {
        const candidateY = (text.offsetY ?? 0) + slot * spacing - (text.age / text.duration) * 46;
        let occupied = false;
        for (let activeIndex = 0; activeIndex < count; activeIndex++) {
          const active = this.floatingDamageBatch[activeIndex]!;
          if (active === text || active.slot < 0 || active.age >= active.duration) continue;
          const activeY = (active.offsetY ?? 0) + active.slot * spacing - (active.age / active.duration) * 46;
          if (Math.abs(activeY - candidateY) < minimumSeparation) { occupied = true; break; }
        }
        if (!occupied) break;
      }
      const assignedSlot = Math.min(slot, CONFIG.floatingText.maxActive - 1);
      text.slot = assignedSlot;
      text.x = text.anchorX;
      text.y = text.anchorY + assignedSlot * spacing;
      text.scale = text.baseScale * scales[Math.min(assignedSlot, scales.length - 1)]!;
    }
  }

  private accumulatePlayerFloatingText(kind: 'damage' | 'healing', amount: number): boolean {
    for (const text of this.state.floatingDamage) {
      if (text.playerTextKind !== kind || text.age >= CONFIG.floatingText.accumulateWindow || text.age >= text.duration) continue;
      text.amount += amount;
      text.sortAmount = text.amount;
      if (kind === 'healing') text.label = `+${Math.round(text.amount)}`;
      text.pulseRemaining = 0.12;
      let queued = false;
      for (let index = 0; index < this.floatingDamageBatchCount; index++) {
        if (this.floatingDamageBatch[index] === text) { queued = true; break; }
      }
      if (!queued && this.floatingDamageBatchCount < CONFIG.floatingText.maxActive) {
        this.floatingDamageBatch[this.floatingDamageBatchCount++] = text;
      }
      if (!this.updatingFloatingDamage) this.layoutFloatingDamageBatch();
      return true;
    }
    return false;
  }

  private accumulateEnemyFloatingDamage(x: number, y: number, amount: number, color: FloatingDamage['color'], scale: number): void {
    const bucketIndex = this.enemyFloatingDamageBatchCount < 5
      ? this.enemyFloatingDamageBatchCount
      : this.enemyFloatingDamageHitCount % 5;
    this.enemyFloatingDamageHitCount += 1;
    let text = this.enemyFloatingDamageBatch[bucketIndex];
    if (!text) {
      const magnitudeScale = Math.min(1.25, Math.max(0.75, 0.75 + Math.log10(Math.max(1, amount)) * 0.2));
      text = {
        id: this.nextId++, x, y, anchorX: x, anchorY: y, slot: 0,
        amount, color, scale: scale * magnitudeScale, baseScale: scale * magnitudeScale,
        sortAmount: amount, age: 0, duration: 0.72,
      };
      this.enemyFloatingDamageBatch[bucketIndex] = text;
      this.enemyFloatingDamageHitCounts[bucketIndex] = 1;
      this.enemyFloatingDamageBatchCount += 1;
      this.enqueueFloatingDamage(text);
      return;
    }
    const previousHits = this.enemyFloatingDamageHitCounts[bucketIndex];
    const nextHits = previousHits + 1;
    text.x = text.anchorX = (text.anchorX * previousHits + x) / nextHits;
    text.y = text.anchorY = (text.anchorY * previousHits + y) / nextHits;
    text.amount += amount;
    text.sortAmount = text.amount;
    const magnitudeScale = Math.min(1.25, Math.max(0.75, 0.75 + Math.log10(Math.max(1, text.amount)) * 0.2));
    text.baseScale = scale * magnitudeScale;
    text.scale = text.baseScale;
    this.enemyFloatingDamageHitCounts[bucketIndex] = nextHits;
  }

  private updateProficiencyActivity(key: ProficiencyKey): void {
    // A leitura usa o total efetivamente contabilizado, com o baseline do perfil.
    const progression = this.getProficiencyProgress(key);
    const existing = this.state.proficiencyActivity.find(item => item.key === key);
    if (existing) {
      existing.level = progression.level;
      existing.progressRatio = progression.progressRatio;
      existing.isMaxLevel = progression.isMaxLevel;
      if (this.state.proficiencyActivity.indexOf(existing) < 3) existing.remainingSeconds = 1;
    } else {
      this.state.proficiencyActivity.push({
        key,
        level: progression.level,
        progressRatio: progression.progressRatio,
        isMaxLevel: progression.isMaxLevel,
        remainingSeconds: 0,
      });
    }
    this.syncProficiencyActivityQueue();
  }

  private syncProficiencyActivityQueue(): void {
    const isCombat = (key: ProficiencyKey) =>
      key === 'espada' || key === 'arco' || key === 'cajado' || key === 'bastao_natureza';
    this.state.proficiencyActivity.sort((a, b) => Number(isCombat(b.key)) - Number(isCombat(a.key)));
    for (let index = 0; index < this.state.proficiencyActivity.length; index += 1) {
      const activity = this.state.proficiencyActivity[index]!;
      if (index < 3) {
        if (activity.remainingSeconds <= 0) activity.remainingSeconds = 1;
      } else {
        activity.remainingSeconds = 0;
      }
    }
  }

  private addProficiencyCombo(kind: 'combat' | 'survival', comboKey: string = kind): void {
    const proficiencyKey: ProficiencyKey | null = kind === 'combat'
      ? ({ espada: 'espada', arco: 'arco', cajado: 'cajado', bastao: 'bastao_natureza' } as const)[this.state.weapon]
      : (['machado_madeira', 'picareta', 'faca_esfolar', 'vara_pesca', 'foice_mao'].includes(comboKey) ? comboKey as ProficiencyKey : null);
    if (proficiencyKey) this.updateProficiencyActivity(proficiencyKey);
    const playerTextKind = kind === 'combat' ? 'proficiency-combat' : 'proficiency-survival';
    const color: FloatingDamage['color'] = kind === 'combat' ? '#9c8be8' : '#f5b82e';
    const offsetX = kind === 'combat' ? -28 : 28;
    const offsetY = -CONFIG.player.radius * 3.55;
    const current = this.state.floatingDamage.find(text =>
      text.playerTextKind === playerTextKind && text.age < text.duration,
    );
    const nextCount = current && current.comboKey === comboKey && current.age < 2
      ? (current.comboCount ?? 0) + 1 : 1;
    const stageScales = [0.72, 0.86, 1, 1.16, 1.34] as const;
    const scale = stageScales[Math.min(nextCount - 1, stageScales.length - 1)]!;
    if (current) {
      current.comboCount = nextCount;
      current.comboKey = comboKey;
      current.amount = nextCount;
      current.label = `+${nextCount}`;
      current.sortAmount = nextCount;
      current.color = color;
      current.baseScale = scale;
      current.scale = scale;
      current.age = 0;
      current.duration = 2.45;
      current.pulseRemaining = 0.12;
      current.offsetX = offsetX;
      current.offsetY = offsetY;
      return;
    }
    this.enqueueFloatingDamage({
      id: this.nextId++, x: this.state.player.x + offsetX, y: this.state.player.y + offsetY,
      anchorX: this.state.player.x, anchorY: this.state.player.y, slot: 0,
      amount: nextCount, label: `+${nextCount}`, color, scale, baseScale: scale,
      sortAmount: nextCount, age: 0, duration: 2.45,
      playerTextKind, comboCount: nextCount, comboKey, offsetX, offsetY, pulseRemaining: 0.12,
    });
  }

  private addFloatingDamage(x: number, y: number, amount: number, color: FloatingDamage['color'], scale = 1, playerAnchored = false) {
    // Todo dano válido aplicado a um inimigo conta como um hit visual de combate;
    // isso não altera a regra separada de pontos de proficiência concedidos por abate.
    if (!playerAnchored && Number.isFinite(amount) && amount > 0) this.addProficiencyCombo('combat');
    if (playerAnchored && this.accumulatePlayerFloatingText('damage', amount)) return;
    if (!playerAnchored && this.updatingFloatingDamage) {
      this.accumulateEnemyFloatingDamage(x, y, amount, color, scale);
      return;
    }
    const player = this.state.player;
    const offsetY = y - player.y;
    this.enqueueFloatingDamage({
      id: this.nextId++, x, y, anchorX: x, anchorY: y, slot: 0,
      amount, color, scale, baseScale: scale, sortAmount: amount, age: 0, duration: 0.72,
      ...(playerAnchored ? { playerTextKind: 'damage' as const, offsetX: 0, offsetY, pulseRemaining: 0 } : {}),
    });
  }

  private addFloatingLabel(x: number, y: number, label: string, color: FloatingDamage['color'], scale = 1, duration = 0.72, playerHealingAmount?: number) {
    const labelAmount = label.startsWith('+') ? Number(label.slice(1)) : 0;
    const playerAnchored = playerHealingAmount !== undefined;
    const player = this.state.player;
    const offsetY = y - player.y;
    this.enqueueFloatingDamage({
      id: this.nextId++, x, y, anchorX: x, anchorY: y, slot: 0,
      amount: playerHealingAmount ?? 0, label, color, scale, baseScale: scale,
      sortAmount: playerHealingAmount ?? (Number.isFinite(labelAmount) ? labelAmount : 0), age: 0, duration,
      ...(playerAnchored ? { playerTextKind: 'healing' as const, offsetX: 0, offsetY, pulseRemaining: 0 } : {}),
    });
  }

  private collectXp(dt: number, playerSpeed: number) {
    const p = this.state.player;
    const armorBonuses = CONFIG.rulesV2.enabled ? this.getArmorBonuses() : null;
    const xpMultiplier = armorBonuses ? 1 + armorBonuses.xpPartida : 1;
    const remainingOrbs: Orb[] = [];

    for (const orb of this.state.xpOrbs) {
      orb.age += dt;
      const dx = p.x - orb.x;
      const dy = p.y - orb.y;
      const distance = Math.hypot(dx, dy);

      // A bolinha aparece brevemente no local da morte antes de voar até o jogador.
      // Depois da pausa, a atração é global: nenhuma distância deixa XP abandonado no mapa.
      const absorb = () => {
        if (orb.kind === 'cura') {
          this.onSound?.({ type: 'orbHeal' });
          const missing = Math.max(0, p.maxHp - p.hp);
          const healed = Math.min(missing * CONFIG.orbs.healFractionOfMissing, p.maxHp * CONFIG.orbs.healCapPercentMaxHp);
          this.healPlayer(healed, 'healing-orb');
        } else {
          p.xp += orb.value * xpMultiplier;
          this.onSound?.({ type: 'orbXp' });
        }
      };

      if (distance <= CONFIG.player.pickupRadius) {
        absorb();
        continue;
      }

      if (orb.age >= XP_AUTO_ATTRACTION_DELAY) {
        const safeDistance = distance || 1;
        const step = Math.min(
          Math.max(0, distance - CONFIG.player.pickupRadius),
          (CONFIG.xp.attractionSpeed + playerSpeed) * dt,
        );
        const previousX = orb.x;
        const previousY = orb.y;
        orb.x += dx / safeDistance * step;
        orb.y += dy / safeDistance * step;
        if (step > 0) {
          const trail = orb.trail ?? (orb.trail = []);
          trail.push({ x: previousX, y: previousY });
          if (trail.length > 5) trail.splice(0, trail.length - 5);
        }

        if (Math.hypot(p.x - orb.x, p.y - orb.y) <= CONFIG.player.pickupRadius + 0.001) {
          absorb();
          continue;
        }
      }

      remainingOrbs.push(orb);
    }

    // Compacta a lista uma única vez, sem filtrar o array repetidamente para cada coleta.
    this.state.xpOrbs = remainingOrbs;

    while (p.xp >= p.nextXp) {
      p.xp -= p.nextXp; p.level += 1; p.nextXp = CONFIG.xp.levelBase + p.level * CONFIG.xp.levelGrowth;
      const healthGain = getAttributeEffectPerLevel(this.state.classId, p.level, 'vida', this.pointsPerLevel());
      p.maxHp += healthGain; this.healPlayer(healthGain, 'level-up');
    }
  }
  private clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)); }
}
