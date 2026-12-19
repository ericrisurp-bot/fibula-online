import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type MouseEvent, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { playerFeet } from './game/ground';
import { isWorldRectVisible } from './game/viewportCulling';
import { computeRenderBudget } from './game/renderBudget';
import { createAdaptiveRenderScaleController } from './game/adaptiveRenderScale';
import { shouldDrawNightLayer } from './game/nightLayerDiagnostic';
import { getNightFogProfile, resolveNightFogPreset } from './game/nightFog';
import { computeDayNightDial } from './game/dayNightDial';
import { CAMP_SPRITE_URLS, campSpriteImages, CORE_SPRITE_FILES, coreSpriteImages, ITEM_SPRITE_FILES, itemSpriteImages, preloadEssentialAssets } from './game/preloadAssets';
import { createGrassTile, drawGrassTerrainDetails, drawResourceRarityAura, drawRock, drawTree } from './game/environment';
import { drawResourceSprite, type ResourceSpriteBounds } from './game/resourceSpriteCache';
import { drawOrbNightGlow, drawOrbSprite, drawOrbTrail } from './game/orbSpriteCache';
import { drawHealingHalo, HEALING_HALO_DURATION } from './game/healingHaloCache';
import { getBaseItemId, getItemRarity, getRarityItemId } from './game/inventory';
import { isChristmasOpeningOpen } from './game/christmas';
import { CHRISTMAS_GIFT_RARITY_COLORS, CHRISTMAS_GIFT_RARITY_LABELS, christmasGiftIcon, christmasGiftMaterialName, christmasGiftTitle, parseChristmasGiftOpenResult, type ChristmasGiftOpenResult } from './game/christmasGifts';
import { findDirectionalGamepadTarget, type GamepadNavigationDirection } from './game/gamepadInput';
import { createChristmasHitQueue, resolveChristmasMinNight, type ChristmasTreeHitResult } from './game/christmasTree';
import { CHRISTMAS_TREE_GEOMETRY, drawChristmasGift, drawChristmasTree } from './game/christmasTreeCanvas';
import { isMatchChestItem } from './game/houseMatchItems';
import { coreToItemId, parseCoreItemId } from './game/cores';
import { ARSENAL_CAPACITY, EQUIPMENT_SLOTS, equipArsenalItem, unequipArsenalSlot, type ArsenalEquipment, type EquipmentLoadout, type EquipmentSlotId } from './game/arsenal';
import { CAMP_CHEST_WOOD, CART_LEVEL, CART_REPAIR_WOOD, clampGuideWoodRemaining, CLASSES, CONFIG, getCartLimits, type ClassId, type WeaponId } from './game/config';
import { getAccountPointsPerLevel } from './game/attributes';
import { getArmedClassPower } from './game/power';
import { GameEngine, getRefineryFuelKindFromState, type GameSnapshot } from './game/engine';
import { createPerfRecorder } from './game/perfRecorder';
import { buildPerfTelemetryPayload, callPerfTelemetrySafely, createPerfWindowScheduler, PERF_WINDOW_CLOSE, PERF_WINDOW_DISCARD, PERF_WINDOW_OPEN } from './game/perfTelemetry';
import { createInitialCartFlag as createInitialCartFlagData, getCartIndicatorState, getCartStatusColor, resolveCartIndicatorState, shouldDrawCartFlagEdgeIndicator, shouldDrawCartStatusAtEdge, type CartIndicatorState } from './game/initialFlags';
import type { ProficiencyProgressionBaseline } from './game/proficiencyLevels';
import { acknowledgeProficiencyBatch, isProficiencyKey, prepareProficiencyBatch, readLocalProficiencyProgressionBaselines, readProficiencyProgress, reconcileProficiencyCounters } from './game/proficiencyStorage';
import { createProficiencyBuffer } from './game/proficiencyBuffer';
import { clearLocalGameProgress, fetchResetEpoch, readLocalResetEpoch, writeLocalResetEpoch } from './game/resetEpoch';
import { getCookingCapacity, getCookingIngredientStacks, getPanMeal, getPanMealError, getCookingServerState, startCookingProduction, collectCookingMeal, queueCookingMeal, returnCookingMeal, discardCookingMeal, consumeReadyCookingMeal as consumeReadyCookingMealOnServer, takePendingCookingMeals, getQuickRecipe, isCookingIngredient, normalizeCookingMealEffects, type CookingMeal, type CookingServerState } from './game/cooking';
import { DUO_ENEMY_ATTRIBUTE_MULTIPLIER_ONE_ALIVE, DUO_ENEMY_ATTRIBUTE_MULTIPLIER_TWO_ALIVE, duoHordeTotalForNight } from './game/coop/rules';
import { DuoCycleTransport } from './game/coop/DuoCycleTransport';
import { startSoloMatchHeartbeat } from './game/SoloMatchHeartbeat';
import { filterUnauthorizedHouseDelta } from './game/houseDeltaGuard';
import { nextHouseOutboxRetryDelay } from './game/houseOutboxRetry';
import { abandonSoloMatchSession, addHouseOutboxOperation, applyHouseDelta, applyHouseDeltaLocally, computeHouseDelta, enqueueSoloMatchResult, enqueueSoloMatchStats, flushSoloMatchResultOutbox, loadCloudHouseInventory, loadHouseInventory, normalizeHouseInventory, readConfirmedHouseInventory, readHouseOutbox, readLocalHouseInventory, removeHouseOutboxOperation, coalesceHouseOutboxPendingOperations, markHouseOutboxOperationAttempted, reportHighestPd, fetchPdLoadout, savePdLoadout, type PdLoadout, fetchClassChoice, chooseClasses, startSoloMatchSession, type HouseDeltaEntry } from './game/persistence';
import { buildMatchStatsPayload } from './game/matchStats';
import { applyHouseInventoryToSnapshot, drainHouseOutboxBeforeCraft, evaluateHouseSyncGuard, isHouseInventoryGenerationCurrent, type HouseServerSnapshotGuard } from './game/houseSyncGuard';
import { waitForHouseDeathSync } from './game/houseDeathLobbySync';
import { readMatchHistory, recordMatch, type MatchHistoryEntry } from './game/matchHistory';
import { readAdventurerGuideEnabled, readGameZoom, readLandscapeMode, stepGameZoom, writeAdventurerGuideEnabled, writeGameZoom, writeLandscapeMode } from './game/devicePreferences';
import { isNativeLockAvailable, lockLandscape, lockPortrait } from './game/screenOrientation';
import { readClassUsage, recordClassUsage, type ClassUsageRecord } from './game/classUsage';
import { drawLadino, ladinoFeetY, ladinoTopY } from './game/ladino';
import { planWeaponCraft, type WeaponCraftSelection, type WeaponSlot } from './game/weaponCraftPlan';
import { planArmorCraft, armorPieceFromCore, type ArmorCraftSelection, type ArmorSlot } from './game/armorCraftPlan';
import { planAccessoryCraft, type AccessoryCraftSelection, type AccessorySlot } from './game/accessoryCraftPlan';
import { craftWeapon, deleteWeapon, drawArrowShot, drawFloatingWeapon, isFloatingWeaponVisible, listMyWeapons, WEAPON_CLASS_BY_MODEL, WEAPON_RECIPES, weaponCoreCompatibility, weaponMaterialItemId, type CraftedWeapon, type WeaponModel } from './game/weapons';
import { armorMaterialItemIds, craftArmor, deleteArmor, listMyArmors, type CraftedArmor } from './game/armorCrafting';
import { ARMOR_CORE_EQUIPMENT_TO_PIECE, type ArmorLining } from './game/armor';
import { craftAccessory, deleteAccessory, listMyAccessories, type AccessoryType, type CraftedAccessory } from './game/accessoryCrafting';
import { computeAccessoryAttributeBonuses, equipAccessoryForClass, readEquippedAccessorySelections, removeAccessoryFromSelections, resolveEquippedAccessories, sanitizeEquippedAccessorySelections, unequipAccessoryForClass, writeEquippedAccessorySelections, type EquippedAccessorySelections } from './game/accessoryEquipment';
import WeaponInfoDialog from './ui/WeaponInfoDialog';
import { ARMOR_PIECE_ORDER, computeArmorBonuses, equipArmorForClass, readEquippedArmorSelections, removeArmorFromSelections, resolveEquippedArmors, sanitizeEquippedArmorSelections, unequipArmorForClass, writeEquippedArmorSelections, type EquippedArmorSelections } from './game/armorEquipment';
import type { ArmorPiece } from './game/armor';
import { cleanItemName, cookingMealArtwork, inventoryItemIcon, itemLabel, itemRarityGlow, itemRarityKey, rarityGlowStyle } from './game/itemPresentation';

import { drawFishingRod, drawFloatingTool } from './game/tools';
import { drawCart } from './game/cart';
import { EDGE_INDICATOR_HEIGHT, EDGE_INDICATOR_WIDTH, projectIndicatorToEdge } from './game/flagIndicators';
import { drawLake } from './game/lakeRender';
import Controls from './ui/Controls';
import NightLayer, { type NightLayerHandle } from './ui/NightLayer';
import DayNightDial, { type DayNightDialHandle } from './ui/DayNightDial';
import HudMealBuffs from './ui/HudMealBuffs';
import { computeLobbyScale } from './ui/lobbyScale';
import LobbyTutorialModal from './ui/LobbyTutorialModal';
import { initialLobbyTutorialState, transitionLobbyTutorial } from './game/lobbyTutorialState.js';
import PlayerProfileModal from './ui/PlayerProfileModal';
import ProfileSwitcherModal from './components/ProfileSwitcherModal';
import { createProfile, deleteProfile, listProfiles, profileCreationChoiceText, switchProfile, type ProfileSlot, type ProfileSlotId } from './game/profiles';
import { clearProfileEquipmentSelections, findEquipmentOwnerInOtherProfile, getEquipmentIdsEquippedInOtherProfiles } from './game/profileEquipmentOwnership';
import LobbyMenu from './ui/LobbyMenu';
import PatchNotesModal from './ui/PatchNotesModal';
import { PATCH_NOTES, checkPatchNotesOnInstall, getPatchNote, getPatchNotesUpTo, markPatchNotesSeen, type PatchNote } from './data/patchNotes';
import FriendsModal from './ui/FriendsModal';
import DuoTradeModal from './ui/DuoTradeModal';
import DuoNoticeCenter, { type DuoNotice } from './ui/DuoNoticeCenter';
import DuoChat from './ui/DuoChat';
import { answerDuoTradeRequest, getDuoTradeSnapshot } from './game/duoTrade';
import { activeProfileKey, getActiveProfileSlot, setActiveProfileSlot } from './game/activeProfile';
import { waitForProfileSwitchSafe } from './game/profileSwitchGuard';
import { getProfileSwitcherBlockedReason } from './game/profileSwitcherAvailability';
import { useArenaAuth } from './auth/AuthGate';
import { fibulaSupabase } from './auth/supabase';
import { audioManager } from './audio/audioManager';
import { audioDiagnostics } from './audio/diagnostics';
import { ambience } from './audio/ambience';
import { registerCombatSounds } from './audio/combatSounds';
import { registerGatherSounds } from './audio/gatherSounds';
import { registerStepSounds } from './audio/stepSounds';
import { isKnownGamePath, navigateToLobby, navigateToPage, navigateToPlayerProfile, navigateToStation, readGameRoute, type GameRoute, type StationRouteId } from './ui/stationRoute';
import PageFrame from './ui/PageFrame';
import LoadingSpinner from './ui/LoadingSpinner';
import ForgeScene from './ui/ForgeScene';
import ForgeProductionPreview from './ui/ForgeProductionPreview';
import JewelryScene from './ui/JewelryScene';
import TailorScene from './ui/TailorScene';
import TailorCraftSlots from './ui/TailorCraftSlots';
import CoreDetail from './ui/CoreDetail';
import CoreDetailOverlay from './ui/CoreDetailOverlay';
import { planCoreReveal, type CoreRevealRarity } from './game/coreRevealPlan';
import { ArmorActionDialogs, ArmorBonusSummary, ArmorInventoryCard, ArmorPieceIcon } from './ui/ArmorArsenal';
import { AccessoryDetailsDialog, AccessoryInventoryCard } from './ui/AccessoryArsenal';
import StationNav from './ui/StationNav';
import ClassStatBars, { ClassFace } from './ui/ClassStatBars';
import StatusDuo from './ui/StatusDuo';
import BackToLobbyButton from './ui/BackToLobbyButton';
import SideNav, { type SideNavId } from './ui/SideNav';
import { AndroidReleaseButton } from './ui/AndroidRelease';
import { useUpdateGate } from './ui/UpdateGate';
import SwordOpening from './ui/SwordOpening';
type ActivePerfTelemetry = {
  mode: 'solo' | 'duo';
  scheduler: ReturnType<typeof createPerfWindowScheduler>;
  enabled: boolean;
  stopped: boolean;
  recorder: ReturnType<typeof createPerfRecorder> | null;
  windowPhase: 'day' | 'night' | null;
  windowNightNumber: number;
  windowStartedAt: number;
  lastRafTimestamp: number;
  longTasks: number;
  heapStartMb: number;
  renderStart: number;
  observer: PerformanceObserver | null;
};

type RankingEntry = {
  user_id: string;
  display_name: string | null;
  avatar_character: ClassId;
  highest_pd: number;
  highest_survival_level: number;
  kills: number;
  created_at: string;
};

let floatingWeaponSide: 1 | -1 = 1;
let proficiencyStorageWarningShown = false;

type OrbGlowCandidate = { orb: { id: number; kind: 'xp' | 'cura'; x: number; y: number } | null; distanceSquared: number };
const nearestOrbGlowCandidates: OrbGlowCandidate[] = Array.from({ length: 40 }, () => ({ orb: null, distanceSquared: Infinity }));
const ORB_GLOW_CANDIDATE_REFRESH_SECONDS = 0.12;
const ORB_GLOW_PLAYER_REFRESH_DISTANCE_SQUARED = 24 * 24;
let lastOrbGlowCandidateRefresh = Number.NEGATIVE_INFINITY;
let lastOrbGlowCandidatePlayerX = 0;
let lastOrbGlowCandidatePlayerY = 0;
let lastOrbGlowCandidateCount = -1;

// Sprites dos indicadores de borda: a sombra é rasterizada uma única vez por cor/DPR.
const flagEdgeIndicatorSprites = new Map<string, HTMLCanvasElement>();
function getFlagEdgeIndicatorSprite(color: string, dpr: number): HTMLCanvasElement | null {
  const key = `${color}:${dpr}`;
  const cached = flagEdgeIndicatorSprites.get(key);
  if (cached) return cached;

  const logicalWidth = EDGE_INDICATOR_WIDTH;
  const logicalHeight = EDGE_INDICATOR_HEIGHT;
  const sprite = document.createElement('canvas');
  sprite.width = Math.ceil(logicalWidth * dpr);
  sprite.height = Math.ceil(logicalHeight * dpr);
  const spriteCtx = sprite.getContext('2d');
  if (!spriteCtx) return null;

  spriteCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  spriteCtx.globalAlpha = 0.82;
  spriteCtx.fillStyle = color;
  spriteCtx.shadowColor = color;
  spriteCtx.shadowBlur = 5;
  spriteCtx.beginPath();
  spriteCtx.moveTo(26 + 9, 24);
  spriteCtx.lineTo(26 - 5, 24 - 4.5);
  spriteCtx.lineTo(26 - 5, 24 + 4.5);
  spriteCtx.closePath();
  spriteCtx.fill();

  flagEdgeIndicatorSprites.set(key, sprite);
  return sprite;
}


async function startChristmasTreeForMatch(engine: GameEngine) {
  if (!fibulaSupabase) return;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const statusRequest = fibulaSupabase.rpc('fibula_christmas_status');
    const timeout = new Promise<null>(resolve => { timeoutId = setTimeout(() => resolve(null), 3000); });
    const response = await Promise.race([statusRequest, timeout]);
    if (timeoutId) clearTimeout(timeoutId);
    if (!response || response.error || !response.data || typeof response.data !== 'object'
      || Array.isArray(response.data) || (response.data as Record<string, unknown>).open !== true) return;
    const minNight = resolveChristmasMinNight((response.data as Record<string, unknown>).min_night);
    if (!engine.enableChristmasTree(minNight)) return;
    const queue = createChristmasHitQueue(
      async nightNumber => {
        const { data, error } = await fibulaSupabase!.rpc('fibula_christmas_tree_hit', { p_night: nightNumber });
        if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw error ?? new Error('Resposta inválida');
        const payload = data as Record<string, unknown>;
        if (!['ok', 'closed', 'night_locked', 'limit'].includes(String(payload.status))) throw new Error('Status inválido');
        return {
          status: payload.status as ChristmasTreeHitResult['status'],
          gift: payload.gift === true,
          hits_left: typeof payload.hits_left === 'number' ? payload.hits_left : undefined,
        } as ChristmasTreeHitResult;
      },
      result => { engine.resolveChristmasTreeHit(result); },
      minNight,
    );
    engine.setChristmasTreeHitHandler(nightNumber => queue.enqueue(nightNumber));
  } catch {
    // Status indisponível ou RPC com falha: a partida segue sem árvore.
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

type AdventurerGuideObjectives = {
  cartFound: boolean; woodCollected: boolean; woodRemaining: number; cartRepaired: boolean;
  mission2WoodCollected: boolean; mission2WoodRemaining: number; mission2StoneCollected: boolean; mission2StoneRemaining: number; mission2CottonCollected: boolean; mission2CottonRemaining: number;
  campfireBuilt: boolean; lakeFound: boolean; fishingRodAvailable: boolean;
  mission4WoodCollected: boolean; mission4WoodRemaining: number; campfireReached: boolean; chestBuilt: boolean;
  permanentChestBuilt: boolean;
  itemStored: boolean; refineryWoodRemaining: number; refineryStoneRemaining: number;
  refineryBuilt: boolean; permanentRefineryBuilt: boolean; stoneRefined: boolean; nightStarted: boolean; nightSurvived: boolean;
  refineryStoneMilestoneProgress: number; tecelariaCottonMilestoneProgress: number; tecelariaHideMilestoneProgress: number;
  mission7WoodCollected: boolean; mission7WoodRemaining: number;
  mission7CottonCollected: boolean; mission7CottonRemaining: number;
  mission7StoneCollected: boolean; mission7StoneRemaining: number;
  tecelariaBuilt: boolean; permanentTecelariaBuilt: boolean; cottonRefined: boolean; wolvesKilled: number;
  chickensKilled: number; leatherRefined: boolean; survivedNights: number;
};
function clampProductionMilestoneProgress(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(44, Math.max(0, Math.floor(value))) : 0;
}

function getAdventurerGuideMission(objectives: AdventurerGuideObjectives): number {
  return !([objectives.cartFound, objectives.woodCollected, objectives.cartRepaired].every(Boolean)) ? 1
    : !([objectives.mission2WoodCollected, objectives.mission2StoneCollected, objectives.mission2CottonCollected].every(Boolean)) ? 2
    : !([objectives.campfireBuilt, objectives.lakeFound, objectives.fishingRodAvailable].every(Boolean)) ? 3
    : !([objectives.mission4WoodCollected, objectives.campfireReached, objectives.chestBuilt].every(Boolean)) ? 4
    : !([objectives.itemStored, objectives.refineryWoodRemaining === 0, objectives.refineryStoneRemaining === 0].every(Boolean)) ? 5
    : !([objectives.refineryBuilt, objectives.stoneRefined, objectives.nightSurvived].every(Boolean)) ? 6
    : !([objectives.mission7WoodCollected, objectives.mission7CottonCollected, objectives.mission7StoneCollected].every(Boolean)) ? 7
    : !([objectives.tecelariaBuilt, objectives.cottonRefined, objectives.wolvesKilled >= 2].every(Boolean)) ? 8 : 9;
}

const EMPTY_ADVENTURER_GUIDE_OBJECTIVES: AdventurerGuideObjectives = {
  cartFound: false, woodCollected: false, woodRemaining: CART_REPAIR_WOOD, cartRepaired: false,
  mission2WoodCollected: false, mission2WoodRemaining: 5, mission2StoneCollected: false, mission2StoneRemaining: 5, mission2CottonCollected: false, mission2CottonRemaining: 5,
  campfireBuilt: false, lakeFound: false, fishingRodAvailable: false,
  mission4WoodCollected: false, mission4WoodRemaining: CAMP_CHEST_WOOD, campfireReached: false, chestBuilt: false,
  permanentChestBuilt: false,
  itemStored: false, refineryWoodRemaining: 20, refineryStoneRemaining: 15,
  refineryBuilt: false, permanentRefineryBuilt: false, stoneRefined: false, nightStarted: false, nightSurvived: false,
  refineryStoneMilestoneProgress: 0, tecelariaCottonMilestoneProgress: 0, tecelariaHideMilestoneProgress: 0,
  mission7WoodCollected: false, mission7WoodRemaining: 15,
  mission7CottonCollected: false, mission7CottonRemaining: 8,
  mission7StoneCollected: false, mission7StoneRemaining: 8,
  tecelariaBuilt: false, permanentTecelariaBuilt: false, cottonRefined: false, wolvesKilled: 0,
  chickensKilled: 0, leatherRefined: false, survivedNights: 0,
};

function createNewMatchGuideObjectives(saved: Partial<AdventurerGuideObjectives>, completedMissions: number[] = []): AdventurerGuideObjectives {
  return {
    ...EMPTY_ADVENTURER_GUIDE_OBJECTIVES,
    ...saved,
    cartFound: false, woodCollected: false, woodRemaining: CART_REPAIR_WOOD, cartRepaired: false,
    mission2WoodCollected: false, mission2WoodRemaining: 5,
    mission2StoneCollected: false, mission2StoneRemaining: 5,
    mission2CottonCollected: false, mission2CottonRemaining: 5,
    campfireBuilt: false, lakeFound: false, fishingRodAvailable: false,
    mission4WoodRemaining: completedMissions.includes(4) || saved.mission4WoodCollected === true
      ? 0 : clampGuideWoodRemaining(saved.mission4WoodRemaining, CAMP_CHEST_WOOD),
    campfireReached: completedMissions.includes(4),
    chestBuilt: saved.permanentChestBuilt === true || completedMissions.includes(4),
    permanentChestBuilt: saved.permanentChestBuilt === true || completedMissions.includes(4),
    refineryBuilt: saved.permanentRefineryBuilt === true || completedMissions.includes(6),
    permanentRefineryBuilt: saved.permanentRefineryBuilt === true || completedMissions.includes(6),
    tecelariaBuilt: saved.permanentTecelariaBuilt === true || completedMissions.includes(8),
    permanentTecelariaBuilt: saved.permanentTecelariaBuilt === true || completedMissions.includes(8),
  };
}

type LobbyDuoPeer = { roomId: string; matchId: string | null; friendId: string; friendName: string; avatarCharacter: ClassId; classId: ClassId; displayName: string; duoPower: number; role: 'host' | 'guest'; status: 'connecting' | 'connected'; selfReady: boolean; peerReady: boolean; invitedAt: number; inviteSecondsRemaining: number | null };
type ForgeProductionPreviewState =
  | { kind: 'weapon'; weapon: CraftedWeapon; materials: string[] }
  | { kind: 'armor'; armor: CraftedArmor }
  | { kind: 'accessory'; accessory: CraftedAccessory };

if (typeof window !== 'undefined') {
  try { window.localStorage.removeItem('fibula-perf'); } catch { /* Preferência antiga indisponível. */ }
}

registerCombatSounds();
registerGatherSounds();
registerStepSounds();

const initial: GameSnapshot = {
  walkPhase: 0,
  activeMeals: [],
  player: { x: 1200, y: 1200, hp: 100, maxHp: 100, level: 0, xp: 0, nextXp: 4, moving: false, facingX: 0, facingY: 1 },
  house: { x: 600, y: 600, woodDelivered: 0, built: false, inventory: [] },
  campfire: null,
  campfireProduction: null,
  refinery: { x: 3000, y: 3000, woodDelivered: 0, stoneDelivered: 0, built: false, stoneStock: 0, stoneBuffer: [], woodStock: 0, charcoalStock: 0, charcoalCharges: 0, outputInventory: [], stonesProcessed: 0, tinProduced: 0 },
  tecelaria: { x: 1000, y: 3240, bronzeDelivered: 0, woodDelivered: 0, cottonDelivered: 0, stoneDelivered: 0, built: false, cottonBuffer: [], hideBuffer: [], productionQueue: [], outputInventory: [], cottonProcessed: 0, linenProduced: 0, hideProcessed: 0, refinedLeatherProduced: 0 },
  lake: { x: 0, y: 0, rx: 0, ry: 0, size: 'small' }, fishing: false, fishingProgress: 0,
  cart: { x: 1800, y: 600, angle: Math.PI, wheelPhase: 0, following: true, moving: false, stage: 'broken', health: 0, maxHealth: 0, everBuilt: false, carried: false, inventory: [] },
  enemies: [], trees: [], jabuticabaTree: null, christmasTree: null, jabuticabaDrops: [], rocks: [], cottonPlants: [], vegetablePlants: [], woodDrops: [], charcoalDrops: [], stoneDrops: [], cottonDrops: [], vegetableDrops: [], linenDrops: [], refinedLeatherDrops: [], bronzeDrops: [], wildlifeDrops: [], coreDrops: [], discardedDrops: [], inventory: [], xpOrbs: [], healingOrbs: [], shots: [], explosions: [], floatingDamage: [], dyingEnemies: [], wave: 1, elapsed: 0, dayNight: 'day', phaseElapsed: 0, nightNumber: 0, startedAtNight: false, weapon: 'espada', classId: 'guerreiro', swordSwingAngle: 0, swordSwingTimer: 0, treeChopAngle: 0, treeChopTimer: 0, rockMineAngle: 0, rockMineTimer: 0, cottonHarvestAngle: 0, cottonHarvestTimer: 0, knifeSwingAngle: 0, knifeSwingTimer: 0, gatherX: 0, gatherY: 0, gatherDepth: 0, showRange: false, cameraFull: false, dead: false, kills: 0, wolvesKilled: 0, chickensKilled: 0,
};
const JEWELRY_POLISH_COTTON_COST = 5;
const JEWELRY_RARITY_LABELS: Record<string, string> = { normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Rara', legendary: 'Lendária' };
const JEWELRY_ACCESSORY_TYPE_LABELS: Record<string, string> = { colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto' };
const JEWELRY_ACCESSORY_TYPE_ICONS: Record<AccessoryType, string> = { colar: '📿', pulseira: '💠', cinto: '🪢' };
const JEWELRY_ACCESSORY_RARITY_STEPS: Record<string, number> = { normal: 0, common: 1, uncommon: 2, rare: 3, legendary: 4 };
const PROFILE_CLASS_IDS: ClassId[] = ['guerreiro', 'mago', 'arqueiro', 'druida'];
const PROFILE_CLASS_WEAPONS: Record<ClassId, WeaponId> = {
  guerreiro: 'espada',
  mago: 'cajado',
  arqueiro: 'arco',
  druida: 'bastao',
};

const ARSENAL_SLOT_INFO: Record<EquipmentSlotId, { label: string }> = {
  capacete: { label: 'capacete' }, peitoral: { label: 'peitoral' },
  leggings: { label: 'leggings' }, bota: { label: 'bota' },
  arma: { label: 'arma' }, luva: { label: 'luva' },
  colar: { label: 'colar' }, bolsa: { label: 'bolsa' },
  pulseira: { label: 'pulseira' }, cinto: { label: 'cinto' },
};
const ARSENAL_ARMOR_SLOT_PIECES: Partial<Record<EquipmentSlotId, ArmorPiece>> = { capacete: 'capacete', peitoral: 'peitoral', leggings: 'calca', bota: 'bota', luva: 'luva' };
const ARSENAL_ARMOR_PIECE_LABELS: Record<ArmorPiece, string> = { capacete: 'Capacete', peitoral: 'Peitoral', calca: 'Calça', bota: 'Bota', luva: 'Luva' };
const ARSENAL_SLOT_LAYOUT: { slot: EquipmentSlotId; row: number; column: number }[] = [
  { slot: 'colar', row: 1, column: 1 }, { slot: 'capacete', row: 1, column: 2 },
  { slot: 'bolsa', row: 1, column: 3 }, { slot: 'arma', row: 2, column: 1 },
  { slot: 'peitoral', row: 2, column: 2 }, { slot: 'luva', row: 2, column: 3 },
  { slot: 'cinto', row: 3, column: 1 }, { slot: 'leggings', row: 3, column: 2 }, { slot: 'pulseira', row: 3, column: 3 },
  { slot: 'bota', row: 4, column: 2 },
];

function readSavedArsenal(): ArsenalEquipment[] {
  if (typeof window === 'undefined') return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem('fibula-arsenal-items') ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((item): ArsenalEquipment[] => {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.icon !== 'string') return [];
      const slot = item.slot === 'armadura' ? 'peitoral' : item.slot === 'calca' ? 'leggings' : item.slot === 'arma1' ? 'arma' : item.slot;
      return EQUIPMENT_SLOTS.includes(slot as EquipmentSlotId) ? [{ ...item, slot: slot as EquipmentSlotId }] : [];
    }).slice(0, ARSENAL_CAPACITY);
  } catch { return []; }
}

type HouseStorageStack = { itemId: string; quantity: number };
const HOUSE_STORAGE_KEY = 'fibula-house-storage';

function readSavedHouseStorage(): HouseStorageStack[] {
  if (typeof window === 'undefined') return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(HOUSE_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return normalizeHouseInventory(saved).slice(0, 50);
  } catch { return []; }
}

function readSavedLoadout(userId: string): EquipmentLoadout {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(activeProfileKey('fibula-arsenal-equipped', userId)) ?? '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).flatMap(([rawSlot, id]) => {
      const slot = rawSlot === 'armadura' ? 'peitoral' : rawSlot === 'calca' ? 'leggings' : rawSlot === 'arma1' ? 'arma' : rawSlot;
      return EQUIPMENT_SLOTS.includes(slot as EquipmentSlotId) && typeof id === 'string' ? [[slot, id]] : [];
    })) as EquipmentLoadout;
  } catch { return {}; }
}

type ClassEquipmentLoadouts = Partial<Record<ClassId, EquipmentLoadout>>;

function readSavedLoadouts(userId: string): ClassEquipmentLoadouts {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(activeProfileKey('fibula-arsenal-equipped-by-class', userId)) ?? 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([classId, loadout]) =>
        isProfileClassId(classId) && !!loadout && typeof loadout === 'object' && !Array.isArray(loadout),
      )) as ClassEquipmentLoadouts;
    }
    const legacy = readSavedLoadout(userId);
    if (!Object.keys(legacy).length) return {};
    const preferences = JSON.parse(window.localStorage.getItem(activeProfileKey('fibula-character-preferences', userId)) ?? '["guerreiro","druida"]');
    const primary = Array.isArray(preferences) && isProfileClassId(preferences[0]) ? preferences[0] : 'guerreiro';
    return { [primary]: legacy };
  } catch { return {}; }
}

const isProfileClassId = (value: unknown): value is ClassId =>
  typeof value === 'string' && PROFILE_CLASS_IDS.includes(value as ClassId);

const itemIcon = (itemId: string) => parseCoreItemId(itemId)?.kind === 'closed' ? '💎' : parseCoreItemId(itemId)?.kind === 'revealed' ? '💠' : getBaseItemId(itemId) === 'wood' ? '🪵' : getBaseItemId(itemId) === 'stone' ? '🪨' : getBaseItemId(itemId) === 'charcoal' ? '⚫' : getBaseItemId(itemId) === 'tin' ? '🥫' : getBaseItemId(itemId) === 'bronze' ? '🟤' : getBaseItemId(itemId) === 'cotton' ? '☁️' : getBaseItemId(itemId) === 'tomato' ? '🍅' : getBaseItemId(itemId) === 'cabbage' ? '🥬' : getBaseItemId(itemId) === 'herbs' ? '🌿' : getBaseItemId(itemId) === 'linen' ? '🧵' : getBaseItemId(itemId) === 'wolf_meat' ? '🥩' : getBaseItemId(itemId) === 'wolf_hide' ? '🟫' : getBaseItemId(itemId) === 'chicken_meat' ? '🍗' : getBaseItemId(itemId) === 'feather' ? '🪶' : getBaseItemId(itemId) === 'jabuticaba' ? '🫐' : getBaseItemId(itemId) === 'tilapia' ? '🐟' : getBaseItemId(itemId) === 'tambaqui' ? '🐠' : getBaseItemId(itemId) === 'pintado_surubim' ? '🐡' : getBaseItemId(itemId) === 'lambari' ? '🐟' : getBaseItemId(itemId) === 'tucunare' ? '🐠' : '📦';

const COTTON_SPRITE_BOUNDS: ResourceSpriteBounds = { left: -22, top: -37, right: 22, bottom: 28 };
const VEGETABLE_SPRITE_BOUNDS: ResourceSpriteBounds = { left: -34, top: -68, right: 34, bottom: 34 };
const JABUTICABA_FRUIT_BOUNDS: ResourceSpriteBounds = { left: -64, top: -100, right: 64, bottom: 12 };

function drawCoreSprite(ctx: CanvasRenderingContext2D, file: string, x: number, y: number, size: number): boolean {
  if (typeof Image === 'undefined') return false;
  let sprite = coreSpriteImages[file];
  if (!sprite) { sprite = new Image(); sprite.src = `/assets/cores/${file}`; coreSpriteImages[file] = sprite; return false; }
  if (!sprite.complete || sprite.naturalWidth === 0) return false;
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size); ctx.restore(); return true;
}


function drawItemSprite(ctx: CanvasRenderingContext2D, itemId: string, x: number, y: number, size: number): boolean {
 const file=ITEM_SPRITE_FILES[itemId]; if(!file||typeof Image==='undefined')return false;
 let sprite=itemSpriteImages[itemId]; if(!sprite){sprite=new Image();sprite.src=`/assets/items/${file}`;itemSpriteImages[itemId]=sprite;return false;}
 if(!sprite.complete||sprite.naturalWidth===0)return false;
 ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(sprite,x-size/2,y-size/2,size,size);ctx.restore();return true;
}

const HOUSE_ITEM_RARITY_ORDER: Record<string, number> = {
  normal: 0,
  common: 1,
  uncommon: 2,
  rare: 3,
  legendary: 4,
};

const houseItemRarityRank = (itemId: string) => {
  const parsedCore = parseCoreItemId(itemId);
  const rarity = parsedCore
    ? parsedCore.kind === 'closed' ? parsedCore.rarity : parsedCore.core.rarity
    : getItemRarity(itemId);
  return HOUSE_ITEM_RARITY_ORDER[rarity ?? 'normal'] ?? 0;
};

const compareHouseStorageStacks = (a: HouseStorageStack, b: HouseStorageStack) => {
  const nameOrder = itemLabel(a.itemId).localeCompare(itemLabel(b.itemId), 'pt-BR', { sensitivity: 'base' });
  const rarityOrder = houseItemRarityRank(a.itemId) - houseItemRarityRank(b.itemId);
  return nameOrder || rarityOrder || a.itemId.localeCompare(b.itemId);
};

const sortHouseStorageStacks = (
  items: HouseStorageStack[],
  mode: 'rarity' | 'alphabetical',
): HouseStorageStack[] => [...items].sort((a, b) => {
  const nameOrder = itemLabel(a.itemId).localeCompare(itemLabel(b.itemId), 'pt-BR', { sensitivity: 'base' });
  const rarityOrder = houseItemRarityRank(a.itemId) - houseItemRarityRank(b.itemId);
  return mode === 'rarity'
    ? rarityOrder || nameOrder || a.itemId.localeCompare(b.itemId)
    : nameOrder || rarityOrder || a.itemId.localeCompare(b.itemId);
});

const sortStationStorageStacks = (
  items: HouseStorageStack[],
  priority: (itemId: string) => number,
): HouseStorageStack[] => [...items].sort((a, b) =>
  priority(a.itemId) - priority(b.itemId) || compareHouseStorageStacks(a, b),
);


const forgeChestItemLabel = (itemId: string) => {
  const parsedCore = parseCoreItemId(itemId);
  if (parsedCore?.kind === 'closed') return 'Fechado';
  if (parsedCore?.kind === 'revealed') {
    const core = parsedCore.core;
    if (core.category === 'weapon') {
      return core.weaponModel === 'arco' ? 'Arco' : core.weaponModel === 'cajado'
        ? core.affinity === 'natureza' ? 'Bastão' : 'Cajado' : 'Espada';
    }
    const labels: Record<string, string> = {
      capacete: 'Capacete', peitoral: 'Peitoral', leggings: 'Calça', bota: 'Bota',
      luva: 'Luva', colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto',
    };
    return labels[core.equipmentType ?? ''] ?? (core.category === 'armor' ? 'Armadura' : 'Acessório');
  }
  return itemLabel(itemId);
};

const bauItemDetails = (itemId: string) => {
 const parsed = parseCoreItemId(itemId);
 if (parsed) return { usage: parsed.kind === 'closed' ? 'Leve à Joalheria para revelar.' : 'Usado na criação de equipamentos.', property: '' };
 const recipe = isCookingIngredient(itemId) ? getQuickRecipe(itemId,10) : null;
 const labels: Record<string,string> = {forca:'força',destreza:'destreza',inteligencia:'inteligência',velocidadeAtaque:'velocidade de ataque',velocidadeMovimento:'velocidade de movimento',velocidadeColeta:'velocidade de coleta',healingPerSecond:'regeneração de vida durante o dia'};
 const properties = recipe ? Object.entries(recipe.effects).filter(([,value]) => typeof value === 'number' && value > 0).map(([key]) => labels[key]).filter(Boolean) : [];
 return {property:properties.length?'Propriedade: '+properties.join(' e '):'',
  usage:isCookingIngredient(itemId)?'Uso: usado em receitas':'Uso: usado em armas, armaduras, construção e outras criações.'};
};
const bauMealEffects = (meal: CookingMeal) => {
 const currentMeal = normalizeCookingMealEffects(meal);
 const labels: Record<string,string> = {forca:'Força',destreza:'Destreza',inteligencia:'Inteligência',velocidadeAtaque:'Velocidade de ataque',velocidadeMovimento:'Velocidade de movimento',velocidadeColeta:'Velocidade de coleta'};
 return Object.entries(currentMeal.effects).filter(([,value])=>typeof value==='number'&&value>0).map(([key,value])=>{
  const percentage = Number(value.toFixed(1)) + '%';
  if (key === 'healingCapPerDay') return null;
  return key==='healingPerSecond'
   ? 'Regeneração: +'+Number(value.toFixed(2))+' vida/s, até '+Number((currentMeal.effects.healingCapPerDay??0).toFixed(1))+' HP por dia (durante o dia)'
   : (labels[key]??key)+': +'+percentage;
 }).filter((effect): effect is string => effect !== null);
};
const bauIngredientName = (itemId: string) => itemLabel(itemId).replace(/ · (Comum|Incomum|Raro|Lendário)$/,'');

const arsenalWeaponLabels: Record<WeaponModel, string> = { espada: 'Sword Stone', arco: 'Arch Stone', cajado: 'Staff Stone', bastao: 'Rod Nature' };
const ARSENAL_WEAPON_SPRITES: Record<WeaponModel, string> = { espada: 'sword-stone.png', arco: 'arch-stone.png', cajado: 'staff-stone.png', bastao: 'rod-nature.png' };
type EquippedWeaponSelections = Partial<Record<ClassId, string>>;
const equippedWeaponStorageKey = (userId: string) => activeProfileKey('fibula-equipped-weapons', userId);
function readEquippedWeaponSelections(userId: string): EquippedWeaponSelections {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(equippedWeaponStorageKey(userId)) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const selections: EquippedWeaponSelections = {};
    for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida'] as const) {
      const id = (parsed as Record<string, unknown>)[classId];
      if (typeof id === 'string' && id.length > 0) selections[classId] = id;
    }
    return selections;
  } catch { return {}; }
}
function writeEquippedWeaponSelections(userId: string, selections: EquippedWeaponSelections): void {
  try { window.localStorage.setItem(equippedWeaponStorageKey(userId), JSON.stringify(selections)); } catch { /* Armazenamento local indisponível. */ }
}
function selectedWeaponForClass(weapons: CraftedWeapon[], selections: EquippedWeaponSelections, classId: ClassId): CraftedWeapon | null {
  const id = selections[classId];
  if (!id) return null;
  const weapon = weapons.find(item => item.id === id);
  return weapon && WEAPON_CLASS_BY_MODEL[weapon.model] === classId ? weapon : null;
}
const jabuticabaLevelCost = (level: number) => {
  let cost = 4;
  for (let current = 0; current < Math.max(0, Math.floor(level)); current++) cost = Math.ceil(cost * 1.25);
  return cost;
};

const LOBBY_CRAFTING_STATIONS = [
  { id: 'bigorna', label: 'BIGORNA', icon: '⚒️', title: 'Bigorna', description: 'Estação de metalurgia para fabricar e aprimorar equipamentos metálicos.', products: 'Armas, capacetes e peças de armadura' },
  { id: 'costura', label: 'COSTURA', icon: '🧵', title: 'Alfaiataria', description: 'Mesa de costura para trabalhar tecidos e materiais flexíveis.', products: 'Luvas, botas e peças de tecido' },
  { id: 'joalheria', label: 'JOIAS', icon: '💎', title: 'Joalheria', description: 'Revele núcleos fechados e descubra os atributos de armas, armaduras e acessórios.', products: 'Revelação de núcleos' },
  { id: 'fogao', label: 'FOGÃO', icon: '🍲', title: 'Fogão e Panela', description: 'Escolha os ingredientes do Baú e coloque cada unidade na panela para preparar sua refeição.', products: 'Sopas, grelhados, guisados e ensopados' },
] as const;

function drawWildlifeSprite(ctx: CanvasRenderingContext2D, animal: GameSnapshot['enemies'][number], elapsed: number) {
  const wolf = animal.animalKind === 'wolf';
  const moving = animal.moving === true;
  const phase = animal.walkPhase ?? 0;
  const wobble = animal.wobble;
  const fleeing = !wolf && animal.fleeing === true;
  const walkBob = moving ? Math.sin(phase * 2 + wobble) * (wolf ? 1.5 : 1.1) : 0;
  const breath = moving ? 1 : 1 + Math.sin(elapsed * 2.4 + wobble) * 0.02;

  ctx.save();
  ctx.translate(animal.x, animal.y);
  ctx.fillStyle = 'rgba(0,0,0,.24)';
  ctx.beginPath(); ctx.ellipse(0, 11, wolf ? 26 : 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(animal.facingX ?? 1, 1);

  if (wolf) {
    const stride = moving ? Math.sin(phase) * 0.5 : 0;
    const tailSwing = Math.sin(elapsed * (moving ? 9 : 2.2) + wobble) * (moving ? 0.34 : 0.12);
    ctx.save();
    ctx.translate(0, walkBob);
    ctx.scale(1.35, breath);
    ctx.save(); ctx.translate(-13, 0); ctx.rotate(tailSwing * 0.7);
    ctx.strokeStyle = '#2a2623'; ctx.lineWidth = 5.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-8, 2, -14, 5); ctx.stroke();
    ctx.strokeStyle = '#5b534d'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(-1, 0); ctx.quadraticCurveTo(-8, 2, -14, 5); ctx.stroke();
    ctx.fillStyle = '#3a342f';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-5 - i * 2.1, 1 + i * 1.1); ctx.lineTo(-9 - i * 2.1, 4 + i * 1.1); ctx.lineTo(-5 - i * 2.1, 3 + i * 1.1); ctx.fill(); }
    ctx.restore();

    // Patas robustas; o mesmo stride anima os pares em oposição.
    for (const leg of [{ x: -10, angle: stride }, { x: -3, angle: -stride }, { x: 8, angle: -stride }, { x: 14, angle: stride }]) {
      ctx.save(); ctx.translate(leg.x, 3); ctx.rotate(leg.angle);
      ctx.lineCap = 'round'; ctx.strokeStyle = '#2a2623'; ctx.lineWidth = 5.4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-1, 6.5); ctx.stroke();
      ctx.strokeStyle = '#5b534d'; ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-1, 6.2); ctx.stroke();
      ctx.strokeStyle = '#211d1a'; ctx.lineWidth = 1.15;
      ctx.beginPath(); ctx.moveTo(-2.1, 6.2); ctx.lineTo(-3.1, 7.2); ctx.moveTo(-0.5, 6.4); ctx.lineTo(-1, 7.6); ctx.moveTo(1, 6.1); ctx.lineTo(1.5, 7.1); ctx.stroke();
      ctx.restore();
    }

    // Tronco inclinado: garupa baixa, ombros e peito mais altos.
    ctx.fillStyle = '#2a2623'; ctx.strokeStyle = '#2a2623'; ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-17, -4); ctx.quadraticCurveTo(-14, -12, -4, -11);
    ctx.quadraticCurveTo(5, -14, 12, -8); ctx.quadraticCurveTo(18, -5, 17, 2);
    ctx.quadraticCurveTo(9, 8, -3, 7); ctx.quadraticCurveTo(-14, 7, -18, 1); ctx.closePath();
    ctx.fillStyle = '#5b534d'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a342f';
    ctx.beginPath(); ctx.ellipse(-4, -2, 12, 7, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b9ab98';
    ctx.beginPath(); ctx.moveTo(4, -8); ctx.quadraticCurveTo(12, -8, 16, -1); ctx.quadraticCurveTo(14, 7, 7, 6); ctx.quadraticCurveTo(2, 2, 4, -8); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-1, 5, 9, 2.1, 0.08, 0, Math.PI); ctx.fill();

    // Crina eriçada em pequenos tufos ao longo do pescoço e dorso.
    ctx.fillStyle = '#3a342f'; ctx.strokeStyle = '#2a2623'; ctx.lineWidth = 0.9;
    for (let i = 0; i < 7; i++) {
      const x = -7 + i * 3.1;
      ctx.beginPath(); ctx.moveTo(x - 2, -8 + (i > 4 ? 1 : 0)); ctx.lineTo(x - 0.4, -13 - (i % 2) * 1.5); ctx.lineTo(x + 2.3, -8 + (i > 4 ? 1 : 0)); ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    // Cabeça baixa e projetada para a frente, com focinho comprido.
    ctx.save();
    ctx.translate(12, -7 + Math.sin(phase * 2 + wobble) * (moving ? 0.45 : 0.12));
    ctx.rotate(moving ? Math.sin(phase) * 0.025 : Math.sin(elapsed * 1.8 + wobble) * 0.012);
    ctx.fillStyle = '#2a2623'; ctx.strokeStyle = '#2a2623'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.quadraticCurveTo(-8, -8, -1, -11); ctx.lineTo(8, -10); ctx.quadraticCurveTo(13, -8, 14, -4); ctx.lineTo(20, -1); ctx.lineTo(18, 3); ctx.quadraticCurveTo(8, 5, 0, 4); ctx.closePath();
    ctx.fillStyle = '#5b534d'; ctx.fill(); ctx.stroke();
    // Orelhas grandes e recuadas.
    ctx.fillStyle = '#3a342f';
    ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(-8, -20); ctx.lineTo(3, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(5, -9); ctx.lineTo(9, -19); ctx.lineTo(12, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8c7164';
    ctx.beginPath(); ctx.moveTo(-2, -11); ctx.lineTo(-5.5, -17); ctx.lineTo(1, -13); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -11); ctx.lineTo(9, -16); ctx.lineTo(10, -10); ctx.closePath(); ctx.fill();

    // Bochecha e focinho em pelo claro, maxilar aberto e boca escura.
    ctx.fillStyle = '#b9ab98';
    ctx.beginPath(); ctx.moveTo(5, -3); ctx.quadraticCurveTo(12, -7, 20, -1); ctx.quadraticCurveTo(18, 3, 10, 3); ctx.quadraticCurveTo(5, 2, 5, -3); ctx.fill();
    ctx.fillStyle = '#211d1a';
    ctx.beginPath(); ctx.moveTo(8, 1); ctx.quadraticCurveTo(14, 2, 19, 0); ctx.quadraticCurveTo(17, 6, 10, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e3431';
    ctx.beginPath(); ctx.ellipse(14, 3.1, 4.2, 1.5, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#f2e9d8';
    ctx.beginPath(); ctx.moveTo(10, 1); ctx.lineTo(11.8, 5); ctx.lineTo(13, 1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(16, 1); ctx.lineTo(17, 4.5); ctx.lineTo(18.5, 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#211d1a'; ctx.beginPath(); ctx.ellipse(20, -1.1, 2.1, 1.55, 0.1, 0, Math.PI * 2); ctx.fill();
    // Olho âmbar, pupila escura e sobrancelha agressiva.
    ctx.fillStyle = '#e3b23c'; ctx.beginPath(); ctx.ellipse(7, -5.2, 2.35, 1.65, -0.18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#211d1a'; ctx.beginPath(); ctx.ellipse(7.7, -5.2, 0.75, 1.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#211d1a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(4.3, -8); ctx.lineTo(9.7, -7.1); ctx.stroke();
    ctx.restore();
    ctx.restore();
  } else {
    const chickenStride = moving ? Math.sin(phase * (fleeing ? 2 : 1)) * 0.5 : 0;
    const peck = moving ? Math.sin(phase * 2) * 2 : Math.pow(Math.max(0, Math.sin(elapsed * 1.9 + wobble)), 12) * 2.2;
    const wingBeat = Math.sin(elapsed * Math.PI * 2 * 9 + wobble);

    // Pernas curtas e pés abertos com pequenos dedos.
    ctx.strokeStyle = '#e8a94a'; ctx.lineWidth = 1.9; ctx.lineCap = 'round';
    for (const leg of [{ x: -5, angle: chickenStride }, { x: 5, angle: -chickenStride }]) {
      ctx.save(); ctx.translate(leg.x, 6); ctx.rotate(leg.angle);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 5.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 5.5); ctx.lineTo(-2.5, 7); ctx.moveTo(0, 5.5); ctx.lineTo(0, 7.2); ctx.moveTo(0, 5.5); ctx.lineTo(2.5, 7); ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (fleeing) ctx.rotate(-0.15);
    ctx.translate(0, walkBob); ctx.scale(1, breath);
    // Cauda curta e arredondada.
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#b9ad99'; ctx.lineWidth = 0.9;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(-11 - i * 1.5, -2 + i * 2.2, 3.1, 2.2, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // Corpo mais redondo, mantendo o porte original.
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#b9ad99'; ctx.lineWidth = 1.15;
    ctx.beginPath(); ctx.ellipse(-1, 1, 13, 11.2, -0.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#eadfca'; ctx.beginPath(); ctx.ellipse(-4, 4, 7.8, 5.3, -0.28, 0, Math.PI * 2); ctx.fill();
    // Asa pequena repousada no corpo; na fuga mantém a batida atual.
    if (fleeing) {
      const wingAngle = -0.5 + wingBeat * 0.6;
      ctx.save(); ctx.translate(-3, -1); ctx.rotate(wingAngle);
      ctx.fillStyle = '#eadfca'; ctx.strokeStyle = '#b9ad99'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-5, -3.5, -13, -1); ctx.quadraticCurveTo(-11, 3.5, -5, 4); ctx.quadraticCurveTo(-1, 3, 0, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, -0.8); ctx.lineTo(-13, -1.4); ctx.moveTo(-9, 0.4); ctx.lineTo(-12.5, 0.2); ctx.moveTo(-8, 1.6); ctx.lineTo(-11.5, 2.2); ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#c9bda9'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.ellipse(-4, 0, 5.5, 3.8, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(190,174,151,.75)'; ctx.beginPath(); ctx.moveTo(-7, -0.5); ctx.quadraticCurveTo(-4, 1.5, -1, 1); ctx.stroke();
    }

    // Cabeça proporcionalmente maior com bochecha rosada.
    ctx.save(); ctx.translate(8 + peck + (fleeing ? 3 : 0), fleeing ? -10 : -8);
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#b9ad99'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, 6.6, fleeing ? 7.8 : 7.3, 0.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(243,179,166,.72)'; ctx.beginPath(); ctx.arc(-4.2, 2, 2, 0, Math.PI * 2); ctx.fill();
    // Crista em três lóbulos arredondados.
    ctx.fillStyle = '#e0524a';
    ctx.beginPath(); ctx.arc(-3.5, -6.2, 2.25, 0, Math.PI * 2); ctx.arc(0, -7.5, 2.5, 0, Math.PI * 2); ctx.arc(3.5, -6.1, 2.15, 0, Math.PI * 2); ctx.fill();
    // Bico pequeno e arredondado, mais barbela.
    ctx.fillStyle = '#f0a640'; ctx.strokeStyle = '#d28b2e'; ctx.lineWidth = 0.65;
    ctx.beginPath(); ctx.moveTo(5, -0.2); ctx.quadraticCurveTo(10, 0, 10, 2); ctx.quadraticCurveTo(8, 3.8, 5, 2.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e0524a'; ctx.beginPath(); ctx.ellipse(4.6, 4.1, 1.25, 1.8, 0.15, 0, Math.PI * 2); ctx.fill();
    // Olho grande e escuro, com um único ponto branco de luz.
    ctx.fillStyle = '#211d1a'; ctx.beginPath(); ctx.arc(1.8, -2.1, 2.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(2.5, -2.9, 0.65, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}
type ArenaSession = ReturnType<typeof useArenaAuth>['session'];

export default function App() {
  const { session } = useArenaAuth();
  const userId = session.user.sub;
  const [resetStatus, setResetStatus] = useState<{ userId: string; status: 'ready' | 'failed' } | null>(null);

  useEffect(() => {
    let active = true;
    setResetStatus(null);
    void (async () => {
      const epoch = fibulaSupabase ? await fetchResetEpoch(fibulaSupabase) : undefined;
      if (epoch !== undefined) {
        if (epoch > 0 && readLocalResetEpoch(userId) !== epoch) {
          await clearLocalGameProgress();
        }
        writeLocalResetEpoch(userId, epoch);
      }
      if (active) setResetStatus({ userId, status: 'ready' });
    })().catch(() => {
      if (active) setResetStatus({ userId, status: 'failed' });
    });
    return () => { active = false; };
  }, [userId]);

  if (resetStatus?.userId !== userId) {
    return <main className="fibula-loading-screen" aria-live="polite"><LoadingSpinner /></main>;
  }
  if (resetStatus.status === 'failed') {
    return <main role="alert">Não foi possível concluir a limpeza local de progresso. Feche e abra o jogo novamente para tentar outra vez.</main>;
  }
  return <AuthenticatedGameApp session={session} />;
}

function AuthenticatedGameApp({ session }: { session: ArenaSession }) {
  const userId = session.user.sub;
  const reactRenderCountRef = useRef(0);
  reactRenderCountRef.current += 1;
  const { isBlocked: updateGateBlocked, ensureAllowed } = useUpdateGate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const topCanvasRef = useRef<HTMLCanvasElement>(null);
  const nightLayerRef = useRef<NightLayerHandle>(null);
  const dayNightDialRef = useRef<DayNightDialHandle>(null);
  const nightLayerCanvasModeRef = useRef(new URLSearchParams(window.location.search).get('night') === 'canvas');
  const nightFogPresetIdRef = useRef(resolveNightFogPreset(window.location.search));
  const lobbyCharacterCanvasRef = useRef<HTMLCanvasElement>(null);
  const duoPeerCanvasRef = useRef<HTMLCanvasElement>(null);
  const arsenalCharacterCanvasRef = useRef<HTMLCanvasElement>(null);
  const lobbyGrassCanvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const perfTelemetryRef = useRef<ActivePerfTelemetry | null>(null);
  const perfTelemetryCheckStartedRef = useRef(false);
  const proficiencyBufferRef = useRef<ReturnType<typeof createProficiencyBuffer> | null>(null);
  const profileSwitchProficiencyFlushRef = useRef<(() => Promise<boolean>) | null>(null);
  const profileSwitchBlockedKeysRef = useRef<ReadonlySet<import('./game/engine').ProficiencyKey>>(new Set());
  const equippedArmorsRef = useRef<Partial<Record<ClassId, Partial<Record<ArmorPiece, CraftedArmor>>>>>({});
  const equippedAccessoriesRef = useRef<Partial<Record<ClassId, Partial<Record<AccessoryType, CraftedAccessory>>>>>({});
  const applyClassAndEquippedWeaponRef = useRef<(id: ClassId) => void>(() => {});
  const houseLoadReadyRef = useRef(false);
  const houseChangedDuringLoadRef = useRef(false);
  const initialHouseInventoryRef = useRef(JSON.stringify(readLocalHouseInventory()));
  const lastSyncedHouseInventoryRef = useRef(JSON.stringify(readConfirmedHouseInventory()));
  const houseSyncBaselineRef = useRef(JSON.stringify(readConfirmedHouseInventory()));
  // Invalida respostas de leitura iniciadas antes de uma mutação confirmada pelo servidor.
  const houseInventoryGenerationRef = useRef(0);
  const houseServerSnapshotGuardRef = useRef<HouseServerSnapshotGuard | null>(null);
  const guardHouseServerSnapshot = (snapshot: string) => {
    houseServerSnapshotGuardRef.current = { snapshot, expiresAt: Date.now() + 5000 };
  };
  const pendingCloudHouseInventoryRef = useRef<Array<{ itemId: string; quantity: number }> | null>(null);
  const pendingHouseInventoryRef = useRef<string | null>(null);
  const houseSyncInFlightRef = useRef<Promise<'done' | 'network' | 'closed'> | null>(null);
  const houseOutboxRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const houseOutboxRetryAttemptRef = useRef(0);
  const housePendingWarningShownRef = useRef(false);
  const houseOutboxDrainRef = useRef<(allowClosed?: boolean) => Promise<'done' | 'network' | 'closed'>>(async () => 'done');
  const houseOutboxStartupReadyRef = useRef(false);
  const houseNeedsReconcileRef = useRef(false);
  const houseMatchActiveRef = useRef(false);
  const houseNeedsAuthoritativeRealignRef = useRef(false);
  const houseBlockedSignatureRef = useRef('');
  const houseBlockedFeedbackShownRef = useRef(false);
  const houseMatchClosedRef = useRef(false);
  const houseMatchFinalizeInFlightRef = useRef<Promise<boolean> | null>(null);
  const houseDeathFinalizeRef = useRef<Promise<boolean> | null>(null);
  const matchSummaryHandledRef = useRef(false);
  const matchSessionIdRef = useRef<string | null>(null);
  const soloMatchHeartbeatStopRef = useRef<(() => void) | null>(null);
  const matchResultDrainRef = useRef<Promise<number> | null>(null);
  const matchResultDrainRequestedRef = useRef(false);
  const gameStartPendingRef = useRef(false);
  const [state, setState] = useState<GameSnapshot>(() => ({ ...initial, house: { ...initial.house, inventory: readLocalHouseInventory() } }));
  const refineryOutputPreviousRef = useRef<{ total: number; slots: Array<{ itemId: string; quantity: number }> }>({ total: 0, slots: [] });
  const refineryOutputTotal = state.refinery.outputInventory.reduce((total, item) => total + item.quantity, 0);
  const refineryOutputPopIndexes = new Set<number>();
  if (refineryOutputTotal > refineryOutputPreviousRef.current.total) {
    state.refinery.outputInventory.forEach((item, index) => {
      const previous = refineryOutputPreviousRef.current.slots[index];
      const previousQuantity = previous?.itemId === item.itemId ? previous.quantity : 0;
      if (item.quantity > previousQuantity) refineryOutputPopIndexes.add(index);
    });
  }
  useEffect(() => {
    refineryOutputPreviousRef.current = {
      total: refineryOutputTotal,
      slots: state.refinery.outputInventory.map(item => ({ itemId: item.itemId, quantity: item.quantity })),
    };
  }, [refineryOutputTotal, state.refinery.outputInventory]);
  const refineryHasBatch = state.refinery.stoneBuffer.some(stack => stack.quantity >= CONFIG.refinery.stonesPerBatch);
  const refineryFuelKind = getRefineryFuelKindFromState(state.refinery);
  const refineryHasFuel = refineryFuelKind === 'charcoal'
    || (refineryFuelKind === 'wood' && state.refinery.woodStock >= CONFIG.refinery.woodPerBatch);
  const refineryBatch = state.refinery.stoneBuffer.find(stack => stack.quantity >= CONFIG.refinery.stonesPerBatch);
  const refineryCanStoreOutput = (itemId: string) => state.refinery.outputInventory.length < CONFIG.refinery.outputCapacity
    || state.refinery.outputInventory.some(stack => stack.itemId === itemId && stack.quantity < CONFIG.inventory.maxPerSlot);
  const refineryHasOutputSpace = Boolean(refineryBatch && refineryCanStoreOutput(getRarityItemId('tin', getItemRarity(refineryBatch.itemId))));
  const refineryOutputFull = refineryHasBatch && refineryHasFuel && !refineryHasOutputSpace;
  const refineryVisualState = state.refinery.stoneStock === 0 ? 'empty'
    : !refineryHasBatch ? 'waiting-stones' : !refineryHasFuel ? 'waiting-wood' : refineryOutputFull ? 'blocked' : 'refining';
  const tecelariaHasMaterial = state.tecelaria.cottonBuffer.length > 0 || state.tecelaria.hideBuffer.length > 0;
  const tecelariaCottonBatch = state.tecelaria.cottonBuffer.find(stack => stack.quantity >= 3);
  const tecelariaHideBatch = state.tecelaria.hideBuffer.find(stack => stack.quantity >= 3);
  const tecelariaHasBatch = Boolean(tecelariaCottonBatch || tecelariaHideBatch);
  const tecelariaCanStoreOutput = (itemId: string) => state.tecelaria.outputInventory.length < CONFIG.tecelaria.outputCapacity
    || state.tecelaria.outputInventory.some(stack => stack.itemId === itemId && stack.quantity < CONFIG.inventory.maxPerSlot);
  const tecelariaHasOutputSpace = Boolean(
    (tecelariaCottonBatch && tecelariaCanStoreOutput(getRarityItemId('linen', getItemRarity(tecelariaCottonBatch.itemId))))
    || (tecelariaHideBatch && tecelariaCanStoreOutput(getRarityItemId('refined_leather', getItemRarity(tecelariaHideBatch.itemId)))),
  );
  const tecelariaOutputFull = tecelariaHasBatch && !tecelariaHasOutputSpace;
  const tecelariaVisualState = !tecelariaHasMaterial ? 'empty'
    : !tecelariaHasBatch ? 'waiting' : tecelariaOutputFull ? 'blocked' : 'weaving';
  const [adventurerGuideObjectives, setAdventurerGuideObjectives] = useState<AdventurerGuideObjectives>(EMPTY_ADVENTURER_GUIDE_OBJECTIVES);
  const adventurerGuideObjectivesRef = useRef<AdventurerGuideObjectives>(EMPTY_ADVENTURER_GUIDE_OBJECTIVES);
  type SavedCampProgress = {
    completedMissions: number[];
    objectives: Partial<AdventurerGuideObjectives>;
  };
  const emptyCampProgress: SavedCampProgress = { completedMissions: [], objectives: {} };
  const campProgressRef = useRef<SavedCampProgress>(emptyCampProgress);
  const [completedMissions, setCompletedMissions] = useState<number[]>([]);
  const [campProgressReady, setCampProgressReady] = useState(false);
  const [campProgressLoadedUserId, setCampProgressLoadedUserId] = useState<string | null>(null);
  const [houseLoadReady, setHouseLoadReady] = useState(false);
  const cloudChestLoadedRef = useRef(false);
  const lobbyChestRefreshRequestRef = useRef(0);
  const [lobbyChestStatus, setLobbyChestStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // O motor é a fonte imediata do inventário; o snapshot do React pode estar um render atrás.
  const houseInventoryJson = JSON.stringify(engineRef.current?.state.house.inventory ?? state.house.inventory);
  const houseInventoryGenerationAtRender = houseInventoryGenerationRef.current;

  useEffect(() => {
    engineRef.current?.setPermanentCamp({
      bau: campProgressRef.current.objectives.permanentChestBuilt === true || completedMissions.includes(4),
      refinery: campProgressRef.current.objectives.permanentRefineryBuilt === true || completedMissions.includes(6),
      tecelaria: campProgressRef.current.objectives.permanentTecelariaBuilt === true || completedMissions.includes(8),
    });
  }, [completedMissions]);

  useEffect(() => {
    let active = true;
    let loaded = false;
    setCampProgressReady(false);
    setCampProgressLoadedUserId(null);
    campProgressRef.current = emptyCampProgress;
    setCompletedMissions([]);
    void (async () => {
      try {
        if (!fibulaSupabase) { loaded = true; return; }
        const { data, error } = await fibulaSupabase
          .from('fibula_adventurer_progress')
          .select('completed_missions,objectives')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) throw error;
        if (!active) return;
        const missions = Array.isArray(data?.completed_missions)
          ? data.completed_missions.filter((value: unknown): value is number =>
              typeof value === 'number' && Number.isInteger(value) && value >= 4 && value <= 9)
          : [];
        const completedMissions = [...new Set([...campProgressRef.current.completedMissions, ...missions])].sort((a, b) => a - b);
        const savedObjectives = data?.objectives && typeof data.objectives === 'object' && !Array.isArray(data.objectives)
          ? data.objectives as Partial<AdventurerGuideObjectives> : {};
        const objectives: Partial<AdventurerGuideObjectives> = {
          ...savedObjectives,
          refineryStoneMilestoneProgress: clampProductionMilestoneProgress(savedObjectives.refineryStoneMilestoneProgress),
          tecelariaCottonMilestoneProgress: clampProductionMilestoneProgress(savedObjectives.tecelariaCottonMilestoneProgress),
          tecelariaHideMilestoneProgress: clampProductionMilestoneProgress(savedObjectives.tecelariaHideMilestoneProgress),
          woodRemaining: clampGuideWoodRemaining(savedObjectives.woodRemaining, CART_REPAIR_WOOD),
          mission4WoodRemaining: completedMissions.includes(4) || savedObjectives.mission4WoodCollected === true
            ? 0 : clampGuideWoodRemaining(savedObjectives.mission4WoodRemaining, CAMP_CHEST_WOOD),
          permanentChestBuilt: savedObjectives.permanentChestBuilt === true || completedMissions.includes(4),
          permanentRefineryBuilt: savedObjectives.permanentRefineryBuilt === true || completedMissions.includes(6),
          permanentTecelariaBuilt: savedObjectives.permanentTecelariaBuilt === true || completedMissions.includes(8),
          ...(savedObjectives.permanentChestBuilt === true || completedMissions.includes(4) ? { chestBuilt: true } : {}),
          ...(savedObjectives.permanentRefineryBuilt === true || completedMissions.includes(6) ? { refineryBuilt: true } : {}),
          ...(savedObjectives.permanentTecelariaBuilt === true || completedMissions.includes(8) ? { tecelariaBuilt: true } : {}),
          ...(completedMissions.includes(4) ? { mission4WoodCollected: true, mission4WoodRemaining: 0, campfireReached: true, chestBuilt: true } : {}),
          ...(completedMissions.includes(5) ? { itemStored: true, refineryWoodRemaining: 0, refineryStoneRemaining: 0 } : {}),
          ...(completedMissions.includes(6) ? { refineryBuilt: true, stoneRefined: true, nightSurvived: true } : {}),
          ...(completedMissions.includes(7) ? { mission7WoodCollected: true, mission7WoodRemaining: 0, mission7CottonCollected: true, mission7CottonRemaining: 0, mission7StoneCollected: true, mission7StoneRemaining: 0 } : {}),
          ...(completedMissions.includes(8) ? { tecelariaBuilt: true, cottonRefined: true, wolvesKilled: 2 } : {}),
          ...(completedMissions.includes(9) ? { chickensKilled: 3, leatherRefined: true, survivedNights: 5 } : {}),
        };
        campProgressRef.current = { completedMissions, objectives };
        engineRef.current?.setProductionMilestoneProgress({
          refineryStones: objectives.refineryStoneMilestoneProgress,
          tecelariaCotton: objectives.tecelariaCottonMilestoneProgress,
          tecelariaHide: objectives.tecelariaHideMilestoneProgress,
        });
        setCompletedMissions(current => [...new Set([...current, ...completedMissions])].sort((a, b) => a - b));
        loaded = true;
      } catch (error) {
        console.warn('[Guia do Aventureiro] Não foi possível carregar o progresso permanente.', error);
        if (active) window.alert('Não foi possível carregar seu progresso do acampamento. Recarregue o jogo e tente novamente.');
      } finally {
        if (active) {
          setCampProgressReady(true);
          if (loaded) setCampProgressLoadedUserId(userId);
        }
      }
    })();
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    const userId = session.user.sub;
    if (!fibulaSupabase || !userId) return;
    const chestRefreshVersion = lobbyChestRefreshRequestRef.current;
    const generationAtLoadStart = houseInventoryGenerationRef.current;
    let cancelled = false;
    void loadHouseInventory(fibulaSupabase, userId).then(({ inventory, source }) => {
      if (cancelled) return;
      if (generationAtLoadStart !== houseInventoryGenerationRef.current) {
        const latestInventory = JSON.parse(lastSyncedHouseInventoryRef.current || '[]') as HouseStorageStack[];
        applyCookingInventory(latestInventory, { advanceGeneration: false });
        houseLoadReadyRef.current = true;
        setHouseLoadReady(true);
        return;
      }
      if (houseMatchActiveRef.current) {
        houseLoadReadyRef.current = true;
        setHouseLoadReady(true);
        return;
      }
      if (chestRefreshVersion !== lobbyChestRefreshRequestRef.current) {
        houseLoadReadyRef.current = true;
        setHouseLoadReady(true);
        return;
      }
      const changedWhileLoading = houseChangedDuringLoadRef.current;
      const currentHouseInventory = engineRef.current?.state.house.inventory;
      const shouldApplyCloudInventory = source === 'cloud'
        && (!changedWhileLoading || currentHouseInventory?.length === 0 || !engineRef.current);
      if (shouldApplyCloudInventory) {
        cloudChestLoadedRef.current = true;
        applyCookingInventory(inventory);
      } else {
        lastSyncedHouseInventoryRef.current = '';
      }
      houseLoadReadyRef.current = true;
      setHouseLoadReady(true);
    }).catch(() => {
      if (cancelled) return;
      houseLoadReadyRef.current = true;
      setHouseLoadReady(true);
      lastSyncedHouseInventoryRef.current = '';
    });
    return () => { cancelled = true; };
  }, [session.user.sub]);

  useEffect(() => {
    const userId = session.user.sub;
    if (!fibulaSupabase || !userId) return;
    if (!isHouseInventoryGenerationCurrent(houseInventoryGenerationAtRender, houseInventoryGenerationRef.current)) return;
    if (!houseLoadReadyRef.current) {
      if (houseInventoryJson !== initialHouseInventoryRef.current) houseChangedDuringLoadRef.current = true;
      return;
    }
    if (!houseOutboxStartupReadyRef.current) return;
    if (pendingCloudHouseInventoryRef.current !== null) return;
    if (!cloudChestLoadedRef.current || lobbyChestStatus !== 'ready') {
      console.warn('[Baú] Sincronização ignorada: inventário da nuvem ainda não foi confirmado.');
      return;
    }
    if (houseMatchClosedRef.current) return;

    const guardDecision = evaluateHouseSyncGuard(
      houseInventoryJson,
      houseServerSnapshotGuardRef.current,
      Date.now(),
    );
    houseServerSnapshotGuardRef.current = guardDecision.nextGuard;
    if (!guardDecision.shouldSync) return;

    const baseline = JSON.parse(houseSyncBaselineRef.current || '[]') as HouseStorageStack[];
    const currentInventory = JSON.parse(houseInventoryJson) as HouseStorageStack[];
    const fullDelta = computeHouseDelta(baseline, currentInventory);
    let delta = fullDelta;
    let hadBlockedDelta = false;
    if (houseMatchActiveRef.current && engineRef.current) {
      const { allowed, blocked } = filterUnauthorizedHouseDelta(
        fullDelta,
        engineRef.current.getAuthorizedHouseWithdrawals(),
      );
      delta = allowed;
      if (blocked.length > 0) {
        hadBlockedDelta = true;
        houseNeedsAuthoritativeRealignRef.current = true;
        const signature = JSON.stringify(blocked);
        if (signature !== houseBlockedSignatureRef.current) {
          houseBlockedSignatureRef.current = signature;
          console.warn('[Baú] Subtração automática bloqueada', blocked);
        }
        if (!houseBlockedFeedbackShownRef.current) {
          houseBlockedFeedbackShownRef.current = true;
          setCookingFeedback('Baú protegido: uma diferença suspeita foi ignorada. Os itens serão conferidos no servidor.');
        }
      }
    }
    // No lobby, mantém a proteção original contra snapshot local totalmente vazio.
    // Durante a partida, retiradas autorizadas podem esvaziar o Baú normalmente.
    if (!houseMatchActiveRef.current && baseline.length > 0 && currentInventory.length === 0) {
      console.warn('[Baú] Sincronização bloqueada: tentativa de esvaziar o Baú por diferença automática.');
      setCookingFeedback('O Baú foi protegido contra uma sincronização vazia. Reabra o Baú para confirmar o conteúdo do servidor.');
      return;
    }
    if (delta.length > 0) {
      const queuedDelta: HouseDeltaEntry[] = [];
      for (let index = 0; index < delta.length; index += 100) {
        const batch = delta.slice(index, index + 100);
        if (!addHouseOutboxOperation(batch, matchSessionIdRef.current)) {
          if (queuedDelta.length > 0) {
            engineRef.current?.acknowledgeHouseWithdrawals(queuedDelta);
            houseSyncBaselineRef.current = JSON.stringify(applyHouseDeltaLocally(baseline, queuedDelta));
          }
          setCookingFeedback('Não foi possível guardar a operação do Baú neste dispositivo. A alteração ainda não foi sincronizada.');
          return;
        }
        queuedDelta.push(...batch);
      }
      engineRef.current?.acknowledgeHouseWithdrawals(queuedDelta);
      // Itens bloqueados permanecem na baseline até o realinhamento autoritativo.
      houseSyncBaselineRef.current = hadBlockedDelta
        ? JSON.stringify(applyHouseDeltaLocally(baseline, queuedDelta))
        : houseInventoryJson;
    } else if (!hadBlockedDelta) {
      houseBlockedSignatureRef.current = '';
    }

    if (houseMatchActiveRef.current) return;
    const syncLatestHouseInventory = async (): Promise<void> => {
      if (houseMatchActiveRef.current || houseMatchClosedRef.current) return;
      await houseOutboxDrainRef.current();
    };
    void syncLatestHouseInventory();
    window.addEventListener('online', syncLatestHouseInventory);
    return () => window.removeEventListener('online', syncLatestHouseInventory);
  }, [houseInventoryJson, houseInventoryGenerationAtRender, session.user.sub, houseLoadReady, lobbyChestStatus]);

  const drainSoloMatchResults = async (): Promise<number> => {
    if (!fibulaSupabase || !session.user.sub) return 0;
    if (matchResultDrainRef.current) {
      matchResultDrainRequestedRef.current = true;
      return matchResultDrainRef.current;
    }
    const pendingDrain = (async () => {
      let rejected = 0;
      do {
        matchResultDrainRequestedRef.current = false;
        const summary = await flushSoloMatchResultOutbox(fibulaSupabase, session.user.sub);
        rejected += summary.rejected;
      } while (matchResultDrainRequestedRef.current);
      return rejected;
    })();
    matchResultDrainRef.current = pendingDrain;
    try {
      return await pendingDrain;
    } finally {
      if (matchResultDrainRef.current === pendingDrain) matchResultDrainRef.current = null;
    }
  };

  const captureSoloMatchStats = (snapshot: GameSnapshot, endedBy: 'death' | 'exit') => {
    try {
      const nativePlatform = Capacitor.getPlatform();
      return buildMatchStatsPayload({
        classId: snapshot.classId,
        endedBy,
        nights: Math.max(0, snapshot.nightNumber - (snapshot.dayNight === 'night' ? 1 : 0)),
        kills: snapshot.kills,
        platform: nativePlatform === 'android' ? 'android' : nativePlatform === 'web' ? 'web' : 'other',
        matchLevel: snapshot.player.level,
        armor: engineRef.current?.getFinalArmor() ?? 0,
        maxHp: snapshot.player.maxHp,
      });
    } catch {
      // Captura de telemetria é best-effort e nunca pode bloquear o encerramento.
      return null;
    }
  };

  const submitSoloMatchResult = async (
    snapshot: GameSnapshot,
    endedBy: 'death' | 'exit' = 'death',
  ): Promise<boolean> => {
    const sessionId = matchSessionIdRef.current;
    if (!sessionId) return true;
    if (!session.user.sub) return false;
    const survivalNights = Math.max(0, snapshot.nightNumber - (snapshot.dayNight === 'night' ? 1 : 0));
    // Morte e abandono confirmado são derrotas: ambos guardam o resultado antes de depender da rede.
    if (!enqueueSoloMatchResult(session.user.sub, sessionId, {
      kills: snapshot.kills,
      survivalNights,
    }, true)) {
      window.alert('Não foi possível guardar o resultado desta partida neste dispositivo. Mantenha esta tela aberta e tente novamente.');
      return false;
    }
    const statsPayload = captureSoloMatchStats(snapshot, endedBy);
    if (statsPayload) enqueueSoloMatchStats(session.user.sub, sessionId, statsPayload, false);
    matchSessionIdRef.current = null;
    const rejected = await drainSoloMatchResults();
    if (rejected > 0) {
      window.alert('O servidor recusou um resultado por não passar na validação. Esse resultado não atualizou o perfil.');
    }
    return true;
  };

  // The database clock and scheduled cleanup remain authoritative if the app is suspended.
  const beginSoloMatchHeartbeat = (sessionId: string) => {
    soloMatchHeartbeatStopRef.current?.();
    soloMatchHeartbeatStopRef.current = startSoloMatchHeartbeat(
      fibulaSupabase!,
      sessionId,
      () => {
        if (matchSessionIdRef.current === sessionId) matchSessionIdRef.current = null;
        soloMatchHeartbeatStopRef.current = null;
        window.alert('Sua partida foi abandonada automaticamente por inatividade. O resultado não será contabilizado.');
        void confirmExitToLobby();
      },
    );
  };

  const abandonPendingSoloSessionAfterStartFailure = async () => {
    const pendingSessionId = matchSessionIdRef.current;
    if (!pendingSessionId) return;
    matchSessionIdRef.current = null;
    soloMatchHeartbeatStopRef.current?.();
    soloMatchHeartbeatStopRef.current = null;
    if (!fibulaSupabase) return;
    try {
      await abandonSoloMatchSession(fibulaSupabase, pendingSessionId);
    } catch {
      // Sem confirmação, o heartbeat já foi interrompido e o cron fará a limpeza.
    }
  };

  useEffect(() => () => {
    soloMatchHeartbeatStopRef.current?.();
    soloMatchHeartbeatStopRef.current = null;
  }, []);

  useEffect(() => {
    const retryPendingResults = () => {
      void drainSoloMatchResults().then(rejected => {
        if (rejected > 0) {
          window.alert('O servidor recusou um resultado por não passar na validação. Esse resultado não atualizou o perfil.');
        }
      });
    };
    retryPendingResults();
    window.addEventListener('online', retryPendingResults);
    return () => window.removeEventListener('online', retryPendingResults);
  }, [session.user.sub]);

  useEffect(() => {
    if (!state.dead) {
      matchSummaryHandledRef.current = false;
      return;
    }
    setPauseOpen(false);
    if (matchSummaryHandledRef.current) return;
    matchSummaryHandledRef.current = true;

    houseMatchActiveRef.current = false;
    houseMatchClosedRef.current = true;
    houseDeathFinalizeRef.current = finalizeHouseAtMatchEnd(15_000);
    void houseDeathFinalizeRef.current;

    if (duoStartedMatchIdRef.current) {
      void duoTransportRef.current?.reportDeath().catch(cause => {
        setDuoNotice(cause instanceof Error ? cause.message : 'Não foi possível registrar sua morte no servidor Duo.');
      });
      return;
    }

    const survivalNights = Math.max(0, state.nightNumber - (state.dayNight === 'night' ? 1 : 0));
    setStatusHistory(recordMatch(session.user.sub, {
      days: survivalNights,
      kills: state.kills,
      at: new Date().toISOString(),
    }));
    const matchUsage = engineRef.current?.getClassUsage();
    if (matchUsage) setStatusUsage(recordClassUsage(session.user.sub, matchUsage));

    void submitSoloMatchResult(state);
  }, [state.dead, state.kills, state.nightNumber, state.dayNight]);
  const [avatarCharacter, setAvatarCharacter] = useState<ClassId>('guerreiro');
  const [accountLevel, setAccountLevel] = useState(0);
  const [jabuticabaBusy, setJabuticabaBusy] = useState(false);
  const [jabuticabaFeedback, setJabuticabaFeedback] = useState('');
  const [characterPreferences, setCharacterPreferences] = useState<[ClassId | null, ClassId | null]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(window.localStorage.getItem(activeProfileKey('fibula-character-preferences', session.user.sub)) ?? 'null');
        if (Array.isArray(saved) && saved.length === 2 &&
          (saved[0] === null || isProfileClassId(saved[0])) &&
          (saved[1] === null || isProfileClassId(saved[1])) &&
          saved[0] !== saved[1]) {
          return [saved[0], saved[1]];
        }
      } catch { /* Preferências inválidas são substituídas pelos padrões. */ }
    }
    return ['guerreiro', 'druida'];
  });
  const [classChoice, setClassChoice] = useState<'loading' | 'needs-choice' | 'chosen' | 'unknown'>('loading');
  const [classChoiceUserId, setClassChoiceUserId] = useState<string | null>(null);
  const [classChoiceRetry, setClassChoiceRetry] = useState(0);
  const profileProvisionedUsersRef = useRef(new Set<string>());

  useEffect(() => {
    const userId = session.user.sub;
    let active = true;
    setClassChoice('loading');
    setClassChoiceUserId(null);

    const loadChoice = async () => {
      const choice = fibulaSupabase ? await fetchClassChoice(fibulaSupabase) : undefined;
      if (!active || session.user.sub !== userId) return;

      if (choice === undefined) {
        let cached: { primary: ClassId; secondary: ClassId } | null = null;
        try {
          const raw = window.localStorage.getItem(activeProfileKey('fibula-class-choice', userId));
          const parsed: unknown = raw ? JSON.parse(raw) : null;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const value = parsed as Record<string, unknown>;
            if (isProfileClassId(value.primary) && isProfileClassId(value.secondary)
              && value.primary !== value.secondary) {
              cached = { primary: value.primary, secondary: value.secondary };
            }
          }
        } catch { /* Cache ausente ou inválido: exige verificação online. */ }

        if (cached) {
          setCharacterPreferences([cached.primary, cached.secondary]);
          setClassChoice('chosen');
        } else {
          setClassChoice('unknown');
        }
        setClassChoiceUserId(userId);
        return;
      }

      if (choice === null) {
        if (fibulaSupabase && !profileProvisionedUsersRef.current.has(userId)) {
          profileProvisionedUsersRef.current.add(userId);
          void fibulaSupabase.from('fibula_profiles')
            .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
            .then(() => undefined, () => undefined);
        }
        setCharacterPreferences([null, null]);
        setClassChoice('needs-choice');
        setClassChoiceUserId(userId);
        return;
      }

      setCharacterPreferences([choice.primary, choice.secondary]);
      try {
        window.localStorage.setItem(activeProfileKey('fibula-class-choice', userId), JSON.stringify({
          primary: choice.primary,
          secondary: choice.secondary,
        }));
      } catch { /* A resposta do servidor continua sendo a fonte de verdade. */ }
      setClassChoice('chosen');
      setClassChoiceUserId(userId);
    };

    void loadChoice();
    return () => { active = false; };
  }, [session.user.sub, classChoiceRetry]);
  useEffect(() => {
    if (classChoice !== 'needs-choice' || classChoiceUserId !== session.user.sub) return;
    const forceClassesPage = () => {
      if (window.location.pathname !== '/classes') {
        window.history.replaceState({ page: 'classes' }, '', '/classes');
      }
      setActiveGameRoute({ page: 'classes' });
      setProfileOpen(true);
      setArsenalOpen(false);
      setFriendsOpen(false);
      setChestOpen(false);
      setStatusOpen(false);
      setRankingOpen(false);
      setPlayerProfileOpen(false);
    };
    forceClassesPage();
    window.addEventListener('popstate', forceClassesPage);
    return () => window.removeEventListener('popstate', forceClassesPage);
  }, [classChoice, classChoiceUserId, session.user.sub]);


  const [arsenalOpen, setArsenalOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [duoPeer, setDuoPeer] = useState<LobbyDuoPeer | null>(null);
  const [lobbyTutorialState, setLobbyTutorialState] = useState(initialLobbyTutorialState);
  const lobbyTutorialStateRef = useRef(initialLobbyTutorialState);
  const lobbyTutorialDismissedRef = useRef(false);
  const tutorialDoNotShowAgainKey = 'fibula-lobby-tutorial-dismissed';
  const readTutorialDismissed = () => {
    try { return window.localStorage.getItem(tutorialDoNotShowAgainKey) === '1'; }
    catch { return false; }
  };
  const saveTutorialDismissed = (dismissed: boolean) => {
    try { window.localStorage.setItem(tutorialDoNotShowAgainKey, dismissed ? '1' : '0'); }
    catch { /* A preferência continua valendo durante esta sessão. */ }
    lobbyTutorialDismissedRef.current = dismissed;
  };
  const transitionTutorial = (event: Parameters<typeof transitionLobbyTutorial>[1]) => {
    const result = transitionLobbyTutorial(lobbyTutorialStateRef.current, event);
    lobbyTutorialStateRef.current = result.state;
    setLobbyTutorialState(result.state);
    return result.effect;
  };
  const openLobbyTutorial = (role: 'solo' | 'guest' | 'leader') => {
    const dismissed = lobbyTutorialDismissedRef.current || readTutorialDismissed();
    lobbyTutorialDismissedRef.current = dismissed;
    transitionTutorial({ type: 'OPEN', role, guideEnabled: adventurerGuideEnabled && !adventurerGuideFinishedHidden, doNotShowAgain: dismissed });
  };
  const closeLobbyTutorialWithoutStart = () => {
    lobbyTutorialStateRef.current = initialLobbyTutorialState;
    setLobbyTutorialState(initialLobbyTutorialState);
  };

  const [duoTradeOpen, setDuoTradeOpen] = useState(false);
  const [duoNotices, setDuoNotices] = useState<DuoNotice[]>([]);
  const duoNoticeSequenceRef = useRef(0);
  const seenTradeRequestNoticesRef = useRef(new Set<string>());
  const duoTradePollInFlightRef = useRef(false);
  const seenTradeTerminalNoticesRef = useRef(new Set<string>());
  const pushDuoNotice = (message: string, id?: string) => {
    const noticeId = id ?? 'duo-notice-' + (++duoNoticeSequenceRef.current);
    setDuoNotices(current => {
      if (current.some(notice => notice.id === noticeId || (notice.kind === 'info' && notice.message === message))) return current;
      return [...current, { id: noticeId, message, kind: 'info', durationMs: message === 'O Duo foi encerrado.' ? 3000 : 6000 }];
    });
  };
  const pushDuoActionNotice = (notice: DuoNotice) => {
    setDuoNotices(current => current.some(item => item.id === notice.id) ? current : [...current, notice]);
  };
  const setDuoNotice = (message: string) => {
    if (!message) { setDuoNotices([]); return; }
    pushDuoNotice(message);
  };
  const answerTradeRequestFromNotice = async (tradeId: string, accept: boolean) => {
    if (!fibulaSupabase) return;
    try {
      await answerDuoTradeRequest(fibulaSupabase, tradeId, accept);
      if (accept) setDuoTradeOpen(true);
    } catch (cause) {
      pushDuoNotice(cause instanceof Error ? cause.message : 'Não foi possível responder à solicitação de troca.');
    }
  };
  const notifyIncomingDuoTradeRequest = (tradeId: string, requesterId: string, friendName: string) => {
    if (requesterId === session.user.sub || seenTradeRequestNoticesRef.current.has(tradeId)) return;
    seenTradeRequestNoticesRef.current.add(tradeId);
    pushDuoActionNotice({
      id: 'duo-trade-request-' + tradeId,
      kind: 'action',
      message: friendName + ' quer trocar itens com você.',
      actions: [
        { label: 'Aceitar', onClick: () => answerTradeRequestFromNotice(tradeId, true) },
        { label: 'Recusar', variant: 'secondary', onClick: () => answerTradeRequestFromNotice(tradeId, false) },
      ],
    });
  };

  const duoLeaveActionRef = useRef<(() => void | Promise<boolean>) | null>(null);
  const duoReadyActionRef = useRef<(() => void) | null>(null);
  const duoStartActionRef = useRef<(() => void) | null>(null);
  const duoHouseNotifyActionRef = useRef<(() => Promise<void>) | null>(null);
  const duoKickActionRef = useRef<(() => Promise<boolean>) | null>(null);
  const duoStartedMatchIdRef = useRef<string | null>(null);
  const duoMatchStartingRef = useRef(false);
  const duoTransportRef = useRef<DuoCycleTransport | null>(null);
  const duoSoloFromNightRef = useRef(Number.MAX_SAFE_INTEGER);
  const [chestOpen, setChestOpen] = useState(false);
  const [chestTab, setChestTab] = useState<'resources' | 'meals'>('resources');
  const houseSortMode: 'rarity' | 'alphabetical' = 'alphabetical';
  const [houseStorageTab, setHouseStorageTab] = useState<'resources' | 'meals'>('resources');
  const [lobbyChestItems, setLobbyChestItems] = useState<HouseStorageStack[]>(readSavedHouseStorage);
  const [chestCloudReady, setChestCloudReady] = useState(false);
  const [bauAction, setBauAction] = useState<
    | { kind:'item'; item:HouseStorageStack; view:'actions'|'details'|'confirm'; productionCore?: boolean; onUse?: () => void; useDisabled?: boolean; coreArmorTypes?: ('couro'|'bronze')[]; christmasMessage?: string }
    | { kind:'meal'; meal:CookingMeal; view:'actions'|'details'|'confirm' }
    | null
  >(null);
  const [bauDeleteQuantity,setBauDeleteQuantity] = useState('1');
  const [bauDeleteBusy,setBauDeleteBusy] = useState(false);
  const [christmasGiftOpeningBusy,setChristmasGiftOpeningBusy] = useState(false);
  const christmasGiftOpeningLockRef = useRef(false);
  const [christmasGiftResult,setChristmasGiftResult] = useState<ChristmasGiftOpenResult | null>(null);

  useEffect(() => {
    if (!christmasGiftResult) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setChristmasGiftResult(null);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [christmasGiftResult]);
  const [selectedJewelryCoreId, setSelectedJewelryCoreId] = useState<string | null>(null);
  const [jewelryCottonSelection, setJewelryCottonSelection] = useState(0);
  const [jewelryAccessoryLining, setJewelryAccessoryLining] = useState<'linho' | 'couro_refinado'>('linho');
  const [jewelryAccessoryBronzeSelection, setJewelryAccessoryBronzeSelection] = useState(0);
  const [jewelryAccessoryLiningSelection, setJewelryAccessoryLiningSelection] = useState(0);
  const [jewelryResultCoreId, setJewelryResultCoreId] = useState<string | null>(null);
  const [jewelryRevealAnimating, setJewelryRevealAnimating] = useState(false);
  const [jewelryActionBusy, setJewelryActionBusy] = useState(false);
  const [jewelryFeedback, setJewelryFeedback] = useState('');
  const [bauReveal, setBauReveal] = useState<{ sourceItemId: string; rarity: CoreRevealRarity } | null>(null);
  const [bauRevealBusy, setBauRevealBusy] = useState(false);
  const [bauCraft, setBauCraft] = useState<{ sourceItemId: string; selection: WeaponCraftSelection; pickerSlot: WeaponSlot | null } | null>(null);
  const [bauCraftBusy, setBauCraftBusy] = useState(false);
  const [bauCraftMessage, setBauCraftMessage] = useState('');
  const [bauCraftResult, setBauCraftResult] = useState<{ weapon: CraftedWeapon; materials: string[] } | null>(null);
  const bauCraftBusyRef = useRef(false);
  const [bauArmor, setBauArmor] = useState<{ sourceItemId: string; selection: ArmorCraftSelection; pickerSlot: ArmorSlot | null } | null>(null);
  const [bauArmorBusy, setBauArmorBusy] = useState(false);
  const [bauArmorMessage, setBauArmorMessage] = useState('');
  const [bauArmorResult, setBauArmorResult] = useState<CraftedArmor | null>(null);
  const bauArmorBusyRef = useRef(false);
  const [bauAccessory, setBauAccessory] = useState<{ sourceItemId: string; selection: AccessoryCraftSelection; pickerSlot: AccessorySlot | null } | null>(null);
  const [bauAccessoryBusy, setBauAccessoryBusy] = useState(false);
  const [bauAccessoryMessage, setBauAccessoryMessage] = useState('');
  const [bauAccessoryResult, setBauAccessoryResult] = useState<CraftedAccessory | null>(null);
  const bauAccessoryBusyRef = useRef(false);
  const [bauRevealMessage, setBauRevealMessage] = useState('');
  const [bauRevealResultId, setBauRevealResultId] = useState<string | null>(null);
  const bauRevealBusyRef = useRef(false);
  const [jewelryProductionPreview, setJewelryProductionPreview] = useState<ForgeProductionPreviewState | null>(null);
  const jewelryPreviewSessionRef = useRef(0);
  const jewelrySlotCoreId = selectedJewelryCoreId ?? jewelryResultCoreId;
  const jewelrySlotCore = jewelrySlotCoreId ? parseCoreItemId(jewelrySlotCoreId) : null;
  const jewelryAccessoryCore = jewelrySlotCore?.kind === 'revealed' && jewelrySlotCore.core.category === 'accessory'
    ? jewelrySlotCore.core : null;
  useEffect(() => {
    if (!jewelryResultCoreId) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setJewelryRevealAnimating(false);
      return;
    }
    setJewelryRevealAnimating(true);
    const timeout = window.setTimeout(() => setJewelryRevealAnimating(false), 1500);
    return () => window.clearTimeout(timeout);
  }, [jewelryResultCoreId]);
  const [arsenalCharacterTab, setArsenalCharacterTab] = useState<'principal' | 'secundario'>('principal');
  const [arsenalItems, setArsenalItems] = useState<ArsenalEquipment[]>(readSavedArsenal);
  const [equipmentLoadouts, setEquipmentLoadouts] = useState<ClassEquipmentLoadouts>(() => readSavedLoadouts(session.user.sub));
  const [selectedArsenalItemId, setSelectedArsenalItemId] = useState<string | null>(null);
  const [arsenalActionItem, setArsenalActionItem] = useState<
    | { kind: 'weapon'; weapon: CraftedWeapon; equipped: boolean }
    | { kind: 'equipment'; item: ArsenalEquipment; equipped: boolean }
    | { kind: 'accessory'; accessory: CraftedAccessory; equipped: boolean }
    | null
  >(null);
  const [arsenalDeleteConfirmation, setArsenalDeleteConfirmation] = useState<
    | { kind: 'weapon'; weapon: CraftedWeapon }
    | { kind: 'equipment'; item: ArsenalEquipment }
    | { kind: 'accessory'; accessory: CraftedAccessory }
    | null
  >(null);
  const [arsenalDeleteBusy, setArsenalDeleteBusy] = useState(false);
  const [weaponInfoModal, setWeaponInfoModal] = useState<
    | { kind: 'weapon'; weapon: CraftedWeapon }
    | { kind: 'equipment'; item: ArsenalEquipment }
    | null
  >(null);
  const [weaponInfoComparison, setWeaponInfoComparison] = useState<CraftedWeapon | null>(null);
  const activeArsenalClassId = characterPreferences[arsenalCharacterTab === 'principal' ? 0 : 1];
  const equipmentLoadout = activeArsenalClassId ? equipmentLoadouts[activeArsenalClassId] ?? {} : {};
  const [profileOpen, setProfileOpen] = useState(false);
  const [playerProfileOpen, setPlayerProfileOpen] = useState(false);
  const [lobbyMenuOpen, setLobbyMenuOpen] = useState(false);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [patchNotesCurrent, setPatchNotesCurrent] = useState<PatchNote | null>(null);
  const [installedPatchVersion, setInstalledPatchVersion] = useState<string | null>(null);
  const [pendingAutomaticPatchNotes, setPendingAutomaticPatchNotes] = useState(false);
  const patchNotesTriggerRef = useRef<HTMLButtonElement>(null);
  const [profileSwitcherOpen, setProfileSwitcherOpen] = useState(false);
  const [profileSwitcherSlots, setProfileSwitcherSlots] = useState<ProfileSlot[]>([]);
  const [profileSwitcherLoading, setProfileSwitcherLoading] = useState(false);
  const [profileSwitcherBusy, setProfileSwitcherBusy] = useState(false);
  const [profileSwitcherError, setProfileSwitcherError] = useState('');
  const [creatingProfileSlot, setCreatingProfileSlot] = useState<ProfileSlotId | null>(null);
  const [newProfileDraft, setNewProfileDraft] = useState<[ClassId | null, ClassId | null]>([null, null]);
  const profileAutoOpenedUserRef = useRef<string | null>(null);
  const [viewedProfileUserId, setViewedProfileUserId] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [rankingMode, setRankingMode] = useState<'solo' | 'duo'>('solo');
  const [rankingCategory, setRankingCategory] = useState<'power' | 'survival' | 'kills'>('survival');
  const [rankingRows, setRankingRows] = useState<RankingEntry[]>([]);
  const [rankingOwnProfile, setRankingOwnProfile] = useState<RankingEntry | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [rankingError, setRankingError] = useState('');
  const [statusHistory, setStatusHistory] = useState<MatchHistoryEntry[]>(() => readMatchHistory(session.user.sub));
  const [statusUsage, setStatusUsage] = useState<ClassUsageRecord>(() => readClassUsage(session.user.sub));
  const [statusRanks, setStatusRanks] = useState({
    power: { position: null as number | null, total: 0, previous: null as number | null, error: false },
    days: { position: null as number | null, total: 0, previous: null as number | null, error: false },
  });
  const lastReportedPdRef = useRef<{ userId: string; loadout: string } | null>(null);
  const lastPersistedPdLoadoutRef = useRef<PdLoadout | null>(null);
  const pdLoadoutSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastReportedMainCharacterRef = useRef<{ userId: string; character: ClassId } | null>(null);
  useEffect(() => {
    if (!rankingOpen) return;
    const supabase = fibulaSupabase;
    if (!supabase || rankingMode !== 'solo') {
      setRankingRows([]);
      setRankingOwnProfile(null);
      setRankingError('');
      setRankingLoading(false);
      return;
    }
    let active = true;
    let requestInFlight = false;
    let hasLoaded = false;
    const loadRanking = async () => {
      if (!active || requestInFlight) return;
      requestInFlight = true;
      if (!hasLoaded) setRankingLoading(true);
      setRankingError('');
      const valueField = rankingCategory === 'power'
        ? 'highest_pd'
        : rankingCategory === 'survival' ? 'highest_survival_level' : 'kills';
      try {
        const [boardResult, ownResult] = await Promise.all([
          supabase.from('fibula_profiles')
            .select('user_id,display_name,avatar_character,highest_pd,highest_survival_level,kills,created_at')
            .gt(valueField, 0)
            .order(valueField, { ascending: false })
            .order('created_at', { ascending: true })
            .limit(100),
          supabase.from('fibula_profiles')
            .select('user_id,display_name,avatar_character,highest_pd,highest_survival_level,kills,created_at')
            .eq('user_id', session.user.sub)
            .maybeSingle(),
        ]);
        if (boardResult.error) throw boardResult.error;
        if (ownResult.error) throw ownResult.error;
        if (!active) return;
        setRankingRows((boardResult.data ?? []) as RankingEntry[]);
        setRankingOwnProfile(ownResult.data as RankingEntry | null);
        hasLoaded = true;
      } catch (cause) {
        if (active) setRankingError(cause instanceof Error ? cause.message : 'Não foi possível carregar o ranking.');
      } finally {
        requestInFlight = false;
        if (active) setRankingLoading(false);
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void loadRanking();
    };
    void loadRanking();
    const refreshTimer = window.setInterval(() => { void loadRanking(); }, 30_000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [rankingOpen, rankingMode, rankingCategory, session.user.sub]);

  const [activeGameRoute, setActiveGameRoute] = useState<GameRoute>(() => readGameRoute() ?? { page: 'lobby' });
  useEffect(() => {
    if (activeGameRoute.page !== 'joalheria') {
      jewelryPreviewSessionRef.current += 1;
      setJewelryProductionPreview(null);
    }
  }, [activeGameRoute.page]);
  const [preparedCookingMeals, setPreparedCookingMeals] = useState<CookingMeal[]>([]);
  const [readyCookingMeals, setReadyCookingMeals] = useState<CookingMeal[]>([]);
  const [pendingCookingMeals, setPendingCookingMeals] = useState<CookingMeal[]>([]);
  const [cookingClockOffset, setCookingClockOffset] = useState(0);
  const [cookingOnline, setCookingOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [panCookingSelections, setPanCookingSelections] = useState<Array<{ itemId: string; quantity: number }>>([]);
  const [cookingFeedback, setCookingFeedback] = useState('');
  const [cookingClock, setCookingClock] = useState(() => Date.now());
  const [selectedWeaponCoreId, setSelectedWeaponCoreId] = useState<string | null>(null);
  const [selectedTailorCoreId, setSelectedTailorCoreId] = useState<string | null>(null);
  const [coreDetailOpen, setCoreDetailOpen] = useState(false);
  const [tailorHideSelection, setTailorHideSelection] = useState<{ itemId: string; quantity: number } | null>(null);
  const [tailorLiningSelection, setTailorLiningSelection] = useState<{ itemId: string; quantity: number; lining: ArmorLining } | null>(null);
  const [anvilArmorBaseSelection, setAnvilArmorBaseSelection] = useState<{ itemId: string; quantity: number } | null>(null);
  const [anvilArmorLiningSelection, setAnvilArmorLiningSelection] = useState<{ itemId: string; quantity: number; lining: ArmorLining } | null>(null);
  const [anvilArmorFeedback, setAnvilArmorFeedback] = useState('');
  const anvilArmorCraftLockRef = useRef(false);
  const [tailorCraftBusy, setTailorCraftBusy] = useState(false);
  const [tailorFeedback, setTailorFeedback] = useState('');
  const tailorCraftLockRef = useRef(false);
  const [selectedWeaponMaterials, setSelectedWeaponMaterials] = useState<Array<{ slot: string; itemId: string; quantity: number }>>([]);
  const [forgeHammering, setForgeHammering] = useState(false);
  const [forgeCraftResult, setForgeCraftResult] = useState('');
  const [forgeProductionPreview, setForgeProductionPreview] = useState<ForgeProductionPreviewState | null>(null);
  const forgePreviewSessionRef = useRef(0);
  const [tailorProductionPreview, setTailorProductionPreview] = useState<ForgeProductionPreviewState | null>(null);
  const tailorPreviewSessionRef = useRef(0);
  useEffect(() => {
    if (activeGameRoute.page !== 'costura') {
      tailorPreviewSessionRef.current += 1;
      setTailorProductionPreview(null);
    }
  }, [activeGameRoute.page]);
  useEffect(() => {
    if (activeGameRoute.page !== 'bigorna') {
      forgePreviewSessionRef.current += 1;
      setForgeProductionPreview(null);
    }
  }, [activeGameRoute.page]);
  const [craftedWeapons, setCraftedWeapons] = useState<CraftedWeapon[]>([]);
  const [equipmentHydratedUserId, setEquipmentHydratedUserId] = useState<string | null>(null);
  const [equipmentHydrationRetry, setEquipmentHydrationRetry] = useState(0);
  const equipmentHydrationDoneRef = useRef<string | null>(null);
  const equipmentHydrationAttemptRef = useRef<{ userId: string; at: number } | null>(null);
  const [equippedWeaponIds, setEquippedWeaponIds] = useState<EquippedWeaponSelections>({});
  const [weaponsLoading, setWeaponsLoading] = useState(false);
  const [weaponsLoaded, setWeaponsLoaded] = useState(false);
  const [weaponCraftBusy, setWeaponCraftBusy] = useState(false);
  const [armorCraftBusy, setArmorCraftBusy] = useState(false);
  const weaponCraftLockRef = useRef(false);
  const [weaponFeedback, setWeaponFeedback] = useState('');
  const [craftedArmors, setCraftedArmors] = useState<CraftedArmor[]>([]);
  const [equippedArmorIds, setEquippedArmorIds] = useState<EquippedArmorSelections>(() => CONFIG.rulesV2.armorCraftingEnabled ? readEquippedArmorSelections(session.user.sub, characterPreferences[0] ?? 'guerreiro') : {});
  const [armorsLoaded, setArmorsLoaded] = useState(false);
  const [armorsSettled, setArmorsSettled] = useState(false);
  const [armorsLoadedForUserId, setArmorsLoadedForUserId] = useState<string | null>(null);
  const [armorActionArmor, setArmorActionArmor] = useState<CraftedArmor | null>(null);
  const [armorDeleteConfirmation, setArmorDeleteConfirmation] = useState(false);
  const [armorDeleteBusy, setArmorDeleteBusy] = useState(false);
  const [craftedAccessories, setCraftedAccessories] = useState<CraftedAccessory[]>([]);
  const [accessoriesLoaded, setAccessoriesLoaded] = useState(false);
  const [accessoriesLoadedForUserId, setAccessoriesLoadedForUserId] = useState<string | null>(null);
  const [accessoryDetails, setAccessoryDetails] = useState<CraftedAccessory | null>(null);
  const [equippedAccessoryIds, setEquippedAccessoryIds] = useState<EquippedAccessorySelections>(() => readEquippedAccessorySelections(session.user.sub));
  useEffect(() => {
    setEquippedAccessoryIds(readEquippedAccessorySelections(session.user.sub));
  }, [session.user.sub]);
  useEffect(() => {
    if (!CONFIG.rulesV2.armorCraftingEnabled) return;
    setEquippedArmorIds(readEquippedArmorSelections(session.user.sub, characterPreferences[0] ?? 'guerreiro'));
  }, [session.user.sub]);
  useEffect(() => {
    if (!CONFIG.rulesV2.armorCraftingEnabled) return;
    if (!fibulaSupabase || !session.user.sub || !cookingOnline) {
      setArmorsLoaded(false);
      setArmorsLoadedForUserId(null);
      setArmorsSettled(true);
      return;
    }
    let active = true;
    setArmorsLoaded(false);
    setArmorsLoadedForUserId(null);
    setArmorsSettled(false);
    void listMyArmors(fibulaSupabase)
      .then(armors => { if (active) { setCraftedArmors(armors); setArmorsLoaded(true); setArmorsLoadedForUserId(session.user.sub); } })
      .catch(() => { if (active) { setArmorsLoaded(false); setArmorsLoadedForUserId(null); } })
      .finally(() => { if (active) setArmorsSettled(true); });
    return () => { active = false; };
  }, [session.user.sub, cookingOnline]);
  const armorListReady = armorsLoaded && armorsLoadedForUserId === session.user.sub;
  useEffect(() => {
    setAccessoryDetails(null);
    setSelectedArsenalItemId(null);
    if (!fibulaSupabase || !session.user.sub || !cookingOnline) {
      setCraftedAccessories([]); setAccessoriesLoaded(false); setAccessoriesLoadedForUserId(null); return;
    }
    let active = true;
    setCraftedAccessories([]); setAccessoriesLoaded(false); setAccessoriesLoadedForUserId(null);
    void listMyAccessories(fibulaSupabase).then(items => {
      if (active) { setCraftedAccessories(items); setAccessoriesLoaded(true); setAccessoriesLoadedForUserId(session.user.sub); }
    }).catch(() => { if (active) { setAccessoriesLoaded(false); setAccessoriesLoadedForUserId(null); } });
    return () => { active = false; };
  }, [session.user.sub, cookingOnline]);
  const accessoryListReady = accessoriesLoaded && accessoriesLoadedForUserId === session.user.sub;

  useEffect(() => {
    equipmentHydrationDoneRef.current = null;
    equipmentHydrationAttemptRef.current = null;
    lastReportedPdRef.current = null;
    lastPersistedPdLoadoutRef.current = null;
    setEquipmentHydratedUserId(null);
    setEquipmentHydrationRetry(0);
  }, [session.user.sub]);

  useEffect(() => {
    const userId = session.user.sub;
    const supabase = fibulaSupabase;
    const listsReady = classChoice === 'chosen' && !!userId && !!supabase && weaponsLoaded && !weaponsLoading
      && (!CONFIG.rulesV2.armorCraftingEnabled || armorListReady)
      && accessoryListReady;
    if (!listsReady || !supabase || equipmentHydrationDoneRef.current === userId) return;

    const previousAttempt = equipmentHydrationAttemptRef.current;
    const delay = previousAttempt?.userId === userId
      ? Math.max(0, 30_000 - (Date.now() - previousAttempt.at))
      : 0;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active || equipmentHydrationDoneRef.current === userId) return;
      equipmentHydrationAttemptRef.current = { userId, at: Date.now() };
      void fetchPdLoadout(supabase).then(loadout => {
        if (!active || session.user.sub !== userId) return;
        if (loadout === undefined) {
          setEquipmentHydrationRetry(value => value + 1);
          return;
        }
        if (loadout !== null) {
          const serverWeapons = loadout.weapons as EquippedWeaponSelections;
          const validWeapons: EquippedWeaponSelections = {};
          for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida'] as const) {
            const selected = selectedWeaponForClass(craftedWeapons, serverWeapons, classId);
            if (selected) validWeapons[classId] = selected.id;
          }
          const validArmors = CONFIG.rulesV2.armorCraftingEnabled
            ? sanitizeEquippedArmorSelections(craftedArmors, loadout.armors as EquippedArmorSelections)
            : {};
          const validAccessories = sanitizeEquippedAccessorySelections(
            craftedAccessories,
            loadout.accessories as EquippedAccessorySelections,
          );
          setEquippedWeaponIds(validWeapons);
          setEquippedArmorIds(validArmors);
          setEquippedAccessoryIds(validAccessories);
          writeEquippedWeaponSelections(userId, validWeapons);
          if (CONFIG.rulesV2.armorCraftingEnabled) writeEquippedArmorSelections(userId, validArmors);
          writeEquippedAccessorySelections(userId, validAccessories);
          lastPersistedPdLoadoutRef.current = {
            primaryClass: loadout.primaryClass,
            secondaryClass: loadout.secondaryClass,
            weapons: validWeapons,
            armors: validArmors,
            accessories: validAccessories,
          };
        } else {
          // Sem registro remoto: preserva o estado local existente como ponto de retorno.
          lastPersistedPdLoadoutRef.current = {
            primaryClass: characterPreferences[0] ?? null,
            secondaryClass: characterPreferences[1] ?? null,
            weapons: equippedWeaponIds,
            armors: equippedArmorIds,
            accessories: equippedAccessoryIds,
          };
        }
        equipmentHydrationDoneRef.current = userId;
        setEquipmentHydratedUserId(userId);
      }).catch(() => {
        if (active && session.user.sub === userId) setEquipmentHydrationRetry(value => value + 1);
      });
    }, delay);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    session.user.sub,
    classChoice,
    weaponsLoaded,
    weaponsLoading,
    armorListReady,
    accessoryListReady,
    craftedWeapons,
    craftedArmors,
    craftedAccessories,
    equipmentHydrationRetry,
  ]);
  useEffect(() => {
    if (!accessoryListReady) return;
    const validSelections = sanitizeEquippedAccessorySelections(craftedAccessories, equippedAccessoryIds);
    writeEquippedAccessorySelections(session.user.sub, validSelections);
    if (JSON.stringify(validSelections) !== JSON.stringify(equippedAccessoryIds)) setEquippedAccessoryIds(validSelections);
  }, [accessoryListReady, craftedAccessories, equippedAccessoryIds, session.user.sub]);
  const effectiveEquippedAccessoryIds = accessoryListReady
    ? sanitizeEquippedAccessorySelections(craftedAccessories, equippedAccessoryIds)
    : equippedAccessoryIds;
  const equippedAccessorySets: Partial<Record<ClassId, Partial<Record<AccessoryType, CraftedAccessory>>>> = {};
  if (accessoryListReady) {
    for (const classId of PROFILE_CLASS_IDS) equippedAccessorySets[classId] = resolveEquippedAccessories(craftedAccessories, effectiveEquippedAccessoryIds, classId);
  }
  const equippedAccessories: Partial<Record<AccessoryType, CraftedAccessory>> = activeArsenalClassId ? equippedAccessorySets[activeArsenalClassId] ?? {} : {};
  equippedAccessoriesRef.current = equippedAccessorySets;
  const accessoryAttributeBonuses = computeAccessoryAttributeBonuses(equippedAccessories);
  useEffect(() => {
    if (!CONFIG.rulesV2.armorCraftingEnabled || !armorListReady) return;
    const validSelections = sanitizeEquippedArmorSelections(craftedArmors, equippedArmorIds);
    writeEquippedArmorSelections(session.user.sub, validSelections);
    if (JSON.stringify(validSelections) !== JSON.stringify(equippedArmorIds)) setEquippedArmorIds(validSelections);
  }, [armorListReady, craftedArmors, equippedArmorIds, session.user.sub]);
  const effectiveEquippedArmorIds = armorListReady
    ? sanitizeEquippedArmorSelections(craftedArmors, equippedArmorIds)
    : equippedArmorIds;
  const equippedArmorSets: Partial<Record<ClassId, Partial<Record<ArmorPiece, CraftedArmor>>>> = {};
  if (CONFIG.rulesV2.armorCraftingEnabled && armorListReady) {
    for (const classId of PROFILE_CLASS_IDS) {
      equippedArmorSets[classId] = resolveEquippedArmors(craftedArmors, effectiveEquippedArmorIds, classId);
    }
  }
  const equippedArmors: Partial<Record<ArmorPiece, CraftedArmor>> = activeArsenalClassId
    ? equippedArmorSets[activeArsenalClassId] ?? {}
    : {};
  equippedArmorsRef.current = equippedArmorSets;
  const equippedArsenalWeapon = activeArsenalClassId ? selectedWeaponForClass(craftedWeapons, equippedWeaponIds, activeArsenalClassId) : null;
  const arsenalArmedPower = activeArsenalClassId && accessoryListReady && (!CONFIG.rulesV2.armorCraftingEnabled || armorsSettled)
    ? getArmedClassPower(activeArsenalClassId, 0, getAccountPointsPerLevel(accountLevel), {
      weapon: equippedArsenalWeapon ? {
        model: equippedArsenalWeapon.model,
        damage: equippedArsenalWeapon.damage,
        attributes: equippedArsenalWeapon.attributes,
      } : null,
      ...(CONFIG.rulesV2.armorCraftingEnabled ? { armorBonuses: computeArmorBonuses(equippedArmors, activeArsenalClassId) } : {}),
       accessoryBonuses: accessoryAttributeBonuses,
    })
    : null;
  const arsenalPowerValue = arsenalArmedPower ? Math.round(arsenalArmedPower.total) : null;
  const statusPowerReady = weaponsLoaded && !weaponsLoading && (!CONFIG.rulesV2.armorCraftingEnabled || armorsSettled) && accessoryListReady;
  const statusPowers: Partial<Record<ClassId, number>> = {};
  if (statusPowerReady) {
    for (const classId of characterPreferences) {
      if (!classId) continue;
      const weapon = selectedWeaponForClass(craftedWeapons, equippedWeaponIds, classId);
      statusPowers[classId] = Math.round(getArmedClassPower(classId, 0, getAccountPointsPerLevel(accountLevel), {
        weapon: weapon ? { model: weapon.model, damage: weapon.damage, attributes: weapon.attributes } : null,
        ...(CONFIG.rulesV2.armorCraftingEnabled ? { armorBonuses: computeArmorBonuses(equippedArmorSets[classId] ?? {}, classId) } : {}),
         accessoryBonuses: computeAccessoryAttributeBonuses(equippedAccessorySets[classId] ?? {}),
      }).total);
    }
  }
  const statusDuoPower = statusPowerReady
    ? characterPreferences.reduce((sum, classId) => sum + (classId ? statusPowers[classId] ?? 0 : 0), 0)
    : 0;

  useEffect(() => {
    const primaryClass = characterPreferences[0];
    const secondaryClass = characterPreferences[1];
    const supabase = fibulaSupabase;
    if (classChoice !== 'chosen' || !supabase || !session.user.sub || equipmentHydratedUserId !== session.user.sub
      || !weaponsLoaded || weaponsLoading || !accessoryListReady || !statusPowerReady
      || (!primaryClass && !secondaryClass)
      || (CONFIG.rulesV2.armorCraftingEnabled && !armorListReady)) return;

    const loadoutSignature = JSON.stringify({
      classes: characterPreferences,
      weapons: equippedWeaponIds,
      armors: effectiveEquippedArmorIds,
      accessories: effectiveEquippedAccessoryIds,
    });
    if (lastReportedPdRef.current?.userId === session.user.sub
      && lastReportedPdRef.current.loadout === loadoutSignature) return;

    lastReportedPdRef.current = { userId: session.user.sub, loadout: loadoutSignature };
    const reportUserId = session.user.sub;
    pdLoadoutSaveQueueRef.current = pdLoadoutSaveQueueRef.current.then(async () => {
      const attemptedLoadout: PdLoadout = {
        primaryClass,
        secondaryClass,
        weapons: equippedWeaponIds,
        armors: effectiveEquippedArmorIds,
        accessories: effectiveEquippedAccessoryIds,
      };
      const result = await savePdLoadout(supabase, attemptedLoadout);
      if (result.saved && lastReportedPdRef.current?.userId === reportUserId
        && lastReportedPdRef.current.loadout === loadoutSignature) {
        lastPersistedPdLoadoutRef.current = attemptedLoadout;
        void reportHighestPd(supabase);
      } else if (!result.saved && lastReportedPdRef.current?.userId === reportUserId
        && lastReportedPdRef.current.loadout === loadoutSignature) {
        const previous = lastPersistedPdLoadoutRef.current;
        if (previous) {
          const restoredWeapons = previous.weapons as EquippedWeaponSelections;
          const restoredArmors = previous.armors as EquippedArmorSelections;
          const restoredAccessories = previous.accessories as EquippedAccessorySelections;
          setEquippedWeaponIds(restoredWeapons);
          setEquippedArmorIds(restoredArmors);
          setEquippedAccessoryIds(restoredAccessories);
          writeEquippedWeaponSelections(reportUserId, restoredWeapons);
          if (CONFIG.rulesV2.armorCraftingEnabled) writeEquippedArmorSelections(reportUserId, restoredArmors);
          writeEquippedAccessorySelections(reportUserId, restoredAccessories);
          lastReportedPdRef.current = {
            userId: reportUserId,
            loadout: JSON.stringify({
              classes: characterPreferences,
              weapons: restoredWeapons,
              armors: restoredArmors,
              accessories: restoredAccessories,
            }),
          };
        } else {
          lastReportedPdRef.current = null;
        }
        setWeaponFeedback(result.message);
      }
    }).catch(() => undefined);
  }, [
    classChoice,
    statusPowerReady,
    equipmentHydratedUserId,
    weaponsLoaded,
    weaponsLoading,
    accessoryListReady,
    armorListReady,
    characterPreferences,
    equippedWeaponIds,
    effectiveEquippedArmorIds,
    effectiveEquippedAccessoryIds,
    session.user.sub,
  ]);
  const equipmentReservedByOtherProfiles = getEquipmentIdsEquippedInOtherProfiles(session.user.sub, getActiveProfileSlot(session.user.sub));
  const arsenalInventoryEntries: Array<
    | { kind: 'equipment'; item: ArsenalEquipment }
    | { kind: 'weapon'; weapon: CraftedWeapon }
    | { kind: 'armor'; armor: CraftedArmor }
    | { kind: 'accessory'; accessory: CraftedAccessory }
  > = [
    ...arsenalItems.filter(item => !equipmentReservedByOtherProfiles.has(item.id)
      && !Object.values(equipmentLoadouts).some(loadout => Object.values(loadout ?? {}).includes(item.id)))
      .map(item => ({ kind: 'equipment' as const, item })),
    ...craftedWeapons.filter(weapon => !equipmentReservedByOtherProfiles.has(weapon.id)
      && equippedWeaponIds[WEAPON_CLASS_BY_MODEL[weapon.model]] !== weapon.id)
      .map(weapon => ({ kind: 'weapon' as const, weapon })),
    ...(CONFIG.rulesV2.armorCraftingEnabled && armorListReady
      ? craftedArmors.filter(armor => !equipmentReservedByOtherProfiles.has(armor.id)
        && !Object.values(equippedArmorIds).some(classSelections => Object.values(classSelections ?? {}).includes(armor.id)))
        .map(armor => ({ kind: 'armor' as const, armor })) : []),
    ...(accessoryListReady
      ? craftedAccessories.filter(accessory => !equipmentReservedByOtherProfiles.has(accessory.id)
        && !Object.values(effectiveEquippedAccessoryIds).some(slots => Object.values(slots ?? {}).includes(accessory.id)))
        .map(accessory => ({ kind: 'accessory' as const, accessory })) : []),
  ];
  const arsenalInventoryCapacity = Math.max(ARSENAL_CAPACITY, arsenalInventoryEntries.length);
  const activeCraftingStation = LOBBY_CRAFTING_STATIONS.find(station => station.id === activeGameRoute.page) ?? null;
  const openStation = (id: StationRouteId) => {
    if (bauAction && !bauDeleteBusy) setBauAction(null);
    if (activeGameRoute.page === 'bigorna' && id !== 'bigorna') {
      forgePreviewSessionRef.current += 1;
      setForgeProductionPreview(null);
    }
    if (activeGameRoute.page === 'costura' && id !== 'costura') {
      tailorPreviewSessionRef.current += 1;
      setTailorProductionPreview(null);
    }
    if (activeGameRoute.page === 'joalheria' && id !== 'joalheria') {
      jewelryPreviewSessionRef.current += 1; setJewelryProductionPreview(null);
    }
    if (id === 'fogao' || id === 'bigorna' || id === 'joalheria' || id === 'costura') {
      void refreshLobbyChestFromCloud();
    }
    navigateToStation(id);
    setActiveGameRoute({ page: id });
    if (id === 'costura') tailorPreviewSessionRef.current += 1;
    if (id === 'joalheria') jewelryPreviewSessionRef.current += 1;
    setSelectedWeaponCoreId(null);
    setSelectedTailorCoreId(null);
    setTailorHideSelection(null);
    setTailorLiningSelection(null);
    setTailorCraftBusy(tailorCraftLockRef.current);
    setTailorFeedback('');
    setTailorProductionPreview(null);
    setWeaponFeedback('');
    setForgeCraftResult('');
    setSelectedJewelryCoreId(null);
    setJewelryCottonSelection(0);
    setJewelryResultCoreId(null);
    setJewelryRevealAnimating(false);
    setJewelryFeedback('');
    setCookingFeedback(!cookingOnline && id === 'fogao' ? 'Sem conexão: cozinhar exige internet.' : '');
  };
  const openOwnProfile = () => {
    setLobbyMenuOpen(false);
    navigateToPlayerProfile(session.user.sub);
    setActiveGameRoute({ page: 'jogador', playerId: session.user.sub });
    setViewedProfileUserId(session.user.sub);
    setPlayerProfileOpen(true);
  };
  const closeGamePage = async () => {
    // O retorno ao lobby também respeita a última versão confirmada pelo UpdateGate.
    if (!(await ensureAllowed())) return;
    if (creatingProfileSlot !== null) {
      setCreatingProfileSlot(null);
      setNewProfileDraft([null, null]);
      setClassChoiceConfirmOpen(false);
      setClassChoiceFeedback('');
      setProfileSwitcherOpen(true);
    }
    if (bauAction && !bauDeleteBusy) setBauAction(null);
    forgePreviewSessionRef.current += 1;
    setForgeProductionPreview(null);
    tailorPreviewSessionRef.current += 1;
    setTailorProductionPreview(null);
    setSelectedTailorCoreId(null);
    setTailorHideSelection(null);
    setTailorLiningSelection(null);
    setTailorCraftBusy(tailorCraftLockRef.current);
    setTailorFeedback('');
    setSelectedJewelryCoreId(null);
    setJewelryCottonSelection(0);
    setJewelryResultCoreId(null);
    setJewelryRevealAnimating(false);
    setJewelryFeedback('');
    navigateToLobby();
    setActiveGameRoute({ page: 'lobby' });
    setArsenalOpen(false); setFriendsOpen(false); setChestOpen(false);
    setStatusOpen(false); setProfileOpen(false); setRankingOpen(false);
    setPlayerProfileOpen(false); setViewedProfileUserId(null);
  };
  useEffect(() => {
    const syncGameRoute = async () => {
      if (gameStartedRef.current) {
        window.history.pushState({ fibulaGameBackGuard: true }, '', window.location.href);
        setExitConfirmationError('');
        setExitConfirmationOpen(true);
        return;
      }
      const route = readGameRoute(window.location.pathname) ?? { page: 'lobby' as const };
      if (!(await ensureAllowed())) return;
      // O botão Voltar do navegador/dispositivo sempre encerra a navegação interna
      // e retorna ao Lobby, em vez de restaurar a página anterior.
      if (route.page !== 'lobby') {
        setSelectedJewelryCoreId(null);
        setJewelryCottonSelection(0);
        setJewelryResultCoreId(null);
        setJewelryRevealAnimating(false);
        setJewelryFeedback('');
        navigateToLobby();
        setActiveGameRoute({ page: 'lobby' });
        setArsenalOpen(false);
        setFriendsOpen(false);
        setChestOpen(false);
        setStatusOpen(false);
        setProfileOpen(false);
        setRankingOpen(false);
        setPlayerProfileOpen(false);
        setViewedProfileUserId(null);
        return;
      }
      setActiveGameRoute({ page: 'lobby' });
      setArsenalOpen(false);
      setFriendsOpen(false);
      setChestOpen(false);
      setStatusOpen(false);
      setProfileOpen(false);
      setRankingOpen(false);
      setPlayerProfileOpen(false);
      setViewedProfileUserId(null);
    };
    window.addEventListener('popstate', syncGameRoute);
    if (!isKnownGamePath(window.location.pathname)) window.history.replaceState(null, '', '/');
    syncGameRoute();
    return () => window.removeEventListener('popstate', syncGameRoute);
  }, [ensureAllowed]);
  const cookingIngredientStacks = sortHouseStorageStacks(getCookingIngredientStacks(lobbyChestItems), 'alphabetical');
  const sortedLobbyChestItems = sortHouseStorageStacks(normalizeHouseInventory(lobbyChestItems), 'alphabetical');
  const visibleMatchHouseItems = normalizeHouseInventory(state.house.inventory.filter(item => isMatchChestItem(item.itemId)));
  const sortedMatchHouseItems = sortHouseStorageStacks(visibleMatchHouseItems, houseSortMode);
  const hiddenMatchHouseItemTypes = new Set(state.house.inventory.filter(item => !isMatchChestItem(item.itemId)).map(item => item.itemId)).size;
  const cookingSelectedTotal = panCookingSelections.reduce((sum, item) => sum + item.quantity, 0);
  const cookingCapacity = getCookingCapacity(panCookingSelections.length);
  const stationChestInventory = normalizeHouseInventory(lobbyChestItems);
  const jewelryChestStacks = stationChestInventory.reduce<HouseStorageStack[]>((stacks, item) => {
    if (item.quantity <= 0) return stacks;
    const existing = stacks.find(stack => stack.itemId === item.itemId);
    if (existing) existing.quantity += item.quantity;
    else stacks.push({ itemId: item.itemId, quantity: item.quantity });
    return stacks;
  }, []);
  const sortedJewelryChestStacks = sortStationStorageStacks(jewelryChestStacks, itemId => {
    const kind = parseCoreItemId(itemId)?.kind;
    return kind === 'closed' ? 0 : kind === 'revealed' ? 1 : 2;
  });
  const selectedJewelryCoreParsed = selectedJewelryCoreId ? parseCoreItemId(selectedJewelryCoreId) : null;
  const selectedJewelryCoreStack = selectedJewelryCoreParsed?.kind === 'closed'
    ? jewelryChestStacks.find(item => item.itemId === selectedJewelryCoreId) ?? null
    : null;
  const selectedJewelryRarity = selectedJewelryCoreParsed?.kind === 'closed' ? selectedJewelryCoreParsed.rarity : null;
  const jewelryCottonItemId = selectedJewelryRarity ? weaponMaterialItemId('cotton', selectedJewelryRarity) : null;
  const jewelryCottonAvailable = jewelryCottonItemId
    ? lobbyChestItems.reduce((total, item) => item.itemId === jewelryCottonItemId ? total + item.quantity : total, 0)
    : 0;
  const jewelryCottonSelected = Math.min(jewelryCottonSelection, JEWELRY_POLISH_COTTON_COST, jewelryCottonAvailable);
  const jewelryAccessoryStep = jewelryAccessoryCore ? JEWELRY_ACCESSORY_RARITY_STEPS[jewelryAccessoryCore.rarity] : null;
  const jewelryAccessoryBronzeRequired = jewelryAccessoryStep === null ? 0 : 3 + jewelryAccessoryStep;
  const jewelryAccessoryLiningRequired = jewelryAccessoryStep === null ? 0 : 8 + jewelryAccessoryStep;
  const jewelryAccessoryBronzeItemId = jewelryAccessoryCore ? weaponMaterialItemId('bronze', jewelryAccessoryCore.rarity) : null;
  const jewelryAccessoryLiningItemId = jewelryAccessoryCore
    ? weaponMaterialItemId(jewelryAccessoryLining === 'linho' ? 'linen' : 'refined_leather', jewelryAccessoryCore.rarity)
    : null;
  const jewelryAccessoryBronzeAvailable = jewelryAccessoryBronzeItemId
    ? lobbyChestItems.reduce((total, item) => item.itemId === jewelryAccessoryBronzeItemId ? total + item.quantity : total, 0)
    : 0;
  const jewelryAccessoryLiningAvailable = jewelryAccessoryLiningItemId
    ? lobbyChestItems.reduce((total, item) => item.itemId === jewelryAccessoryLiningItemId ? total + item.quantity : total, 0)
    : 0;
  const jewelryAccessoryBronzeSelected = Math.min(jewelryAccessoryBronzeSelection, jewelryAccessoryBronzeRequired, jewelryAccessoryBronzeAvailable);
  const jewelryAccessoryLiningSelected = Math.min(jewelryAccessoryLiningSelection, jewelryAccessoryLiningRequired, jewelryAccessoryLiningAvailable);
  const jewelryAccessoryTypeLabel = jewelryAccessoryCore
    ? JEWELRY_ACCESSORY_TYPE_LABELS[jewelryAccessoryCore.equipmentType ?? ''] ?? null
    : null;
  const jewelryAccessoryStack = jewelryAccessoryCore && jewelrySlotCoreId
    ? stationChestInventory.find(item => item.itemId === jewelrySlotCoreId) ?? null
    : null;
  const jewelryActionIsClosed = jewelrySlotCore?.kind === 'closed' && !!selectedJewelryCoreStack;
  const jewelryCanReveal = jewelryActionIsClosed && jewelryCottonSelected >= JEWELRY_POLISH_COTTON_COST;
  const jewelryCanCraft = !!jewelryAccessoryCore && !!jewelryAccessoryStack && !!jewelryAccessoryTypeLabel
    && jewelryAccessoryBronzeSelected >= jewelryAccessoryBronzeRequired
    && jewelryAccessoryLiningSelected >= jewelryAccessoryLiningRequired;
  const jewelryChestVisibleStacks = sortedJewelryChestStacks.filter(item => {
    const kind = parseCoreItemId(item.itemId)?.kind;
    if (kind === 'closed' || kind === 'revealed') return true;
    if (jewelryAccessoryCore) return item.itemId === jewelryAccessoryBronzeItemId || item.itemId === jewelryAccessoryLiningItemId;
    return getBaseItemId(item.itemId) === 'cotton';
  });
  const anvilChestStacks = stationChestInventory.reduce<HouseStorageStack[]>((stacks, item) => {
    if (item.quantity <= 0) return stacks;
    const parsedCore = parseCoreItemId(item.itemId);
    const base = getBaseItemId(item.itemId);
    const isCore = parsedCore?.kind === 'revealed' || parsedCore?.kind === 'closed';
    const isEquipmentMaterial = !parsedCore && ['wood', 'stone', 'bronze', 'linen', 'cotton', 'refined_leather'].includes(base);
    if (!isCore && !isEquipmentMaterial) return stacks;
    const existing = stacks.find(stack => stack.itemId === item.itemId);
    if (existing) existing.quantity += item.quantity;
    else stacks.push({ itemId: item.itemId, quantity: item.quantity });
    return stacks;
  }, []);
  const sortedAnvilChestStacks = sortStationStorageStacks(anvilChestStacks, itemId => {
    const kind = parseCoreItemId(itemId)?.kind;
    return kind === 'revealed' || kind === 'closed' ? 0 : 1;
  });
  const tailorFabricStacks = sortHouseStorageStacks(lobbyChestItems.reduce<HouseStorageStack[]>((stacks, item) => {
    const base = getBaseItemId(item.itemId);
    if (!['cotton', 'linen', 'refined_leather'].includes(base) || item.quantity <= 0) return stacks;
    const existing = stacks.find(stack => stack.itemId === item.itemId);
    if (existing) existing.quantity += item.quantity;
    else stacks.push({ itemId: item.itemId, quantity: item.quantity });
    return stacks;
  }, []), 'alphabetical');
  const tailorChestStacks = stationChestInventory.reduce<HouseStorageStack[]>((stacks, item) => {
    if (item.quantity <= 0) return stacks;
    const parsed = parseCoreItemId(item.itemId);
    const base = getBaseItemId(item.itemId);
    const isCore = parsed?.kind === 'revealed' || parsed?.kind === 'closed';
    if (!isCore && !['wolf_hide', 'cotton', 'linen', 'refined_leather'].includes(base)) return stacks;
    const existing = stacks.find(stack => stack.itemId === item.itemId);
    if (existing) existing.quantity += item.quantity;
    else stacks.push({ itemId: item.itemId, quantity: item.quantity });
    return stacks;
  }, []);
  const sortedTailorChestStacks = sortStationStorageStacks(tailorChestStacks, itemId => {
    const kind = parseCoreItemId(itemId)?.kind;
    return kind === 'revealed' || kind === 'closed' ? 0 : 1;
  });
  const selectedTailorCoreParsed = selectedTailorCoreId ? parseCoreItemId(selectedTailorCoreId) : null;
  const selectedTailorCore = CONFIG.rulesV2.armorCraftingEnabled && selectedTailorCoreParsed?.kind === 'revealed'
    && selectedTailorCoreParsed.core.category === 'armor' && !!selectedTailorCoreParsed.core.equipmentType
    ? selectedTailorCoreParsed.core : null;
  const selectedTailorPiece = selectedTailorCore?.equipmentType
    && Object.prototype.hasOwnProperty.call(ARMOR_CORE_EQUIPMENT_TO_PIECE, selectedTailorCore.equipmentType)
    ? ARMOR_CORE_EQUIPMENT_TO_PIECE[selectedTailorCore.equipmentType as keyof typeof ARMOR_CORE_EQUIPMENT_TO_PIECE]
    : null;
  const tailorBaseRecipe = selectedTailorCore && selectedTailorPiece
    ? armorMaterialItemIds('couro', selectedTailorPiece, 'algodao', selectedTailorCore.rarity) : null;
  const tailorHideRequired = tailorBaseRecipe?.base.quantity ?? 0;
  const tailorLiningRequired = tailorBaseRecipe?.lining.quantity ?? 5;
  const tailorHideReady = !!tailorHideSelection && tailorHideSelection.quantity === tailorHideRequired;
  const tailorLiningReady = !!tailorLiningSelection && tailorLiningSelection.quantity === tailorLiningRequired;
  const tailorMaterialsReady = !!selectedTailorCore && tailorHideReady && tailorLiningReady;
  const selectedForgeCoreParsed = selectedWeaponCoreId ? parseCoreItemId(selectedWeaponCoreId) : null;
  const selectedWeaponCore = selectedForgeCoreParsed?.kind === 'revealed'
    && selectedForgeCoreParsed.core.category === 'weapon' ? selectedForgeCoreParsed.core : null;
  const selectedArmorCore = CONFIG.rulesV2.armorCraftingEnabled && selectedForgeCoreParsed?.kind === 'revealed'
    && selectedForgeCoreParsed.core.category === 'armor' && !!selectedForgeCoreParsed.core.equipmentType
    ? selectedForgeCoreParsed.core : null;
  const coreDetailSelectionKey = activeCraftingStation?.id === 'costura'
    ? selectedTailorCoreId
    : activeCraftingStation?.id === 'bigorna'
      ? (selectedArmorCore || selectedWeaponCore ? selectedWeaponCoreId : null)
      : activeCraftingStation?.id === 'joalheria'
        ? (jewelrySlotCore?.kind === 'revealed' ? jewelrySlotCoreId : null)
        : null;
  useEffect(() => { setCoreDetailOpen(false); }, [activeCraftingStation?.id, coreDetailSelectionKey]);
  const selectedArmorPiece = selectedArmorCore?.equipmentType
    && Object.prototype.hasOwnProperty.call(ARMOR_CORE_EQUIPMENT_TO_PIECE, selectedArmorCore.equipmentType)
    ? ARMOR_CORE_EQUIPMENT_TO_PIECE[selectedArmorCore.equipmentType as keyof typeof ARMOR_CORE_EQUIPMENT_TO_PIECE]
    : null;
  const anvilArmorRecipe = selectedArmorCore && selectedArmorPiece
    ? armorMaterialItemIds('bronze', selectedArmorPiece, anvilArmorLiningSelection?.lining ?? 'algodao', selectedArmorCore.rarity) : null;
  const anvilArmorBaseRequired = anvilArmorRecipe?.base.quantity ?? 0;
  const anvilArmorLiningRequired = anvilArmorRecipe?.lining.quantity ?? 0;
  const anvilArmorBaseReady = !!anvilArmorBaseSelection && anvilArmorBaseSelection.quantity === anvilArmorBaseRequired;
  const anvilArmorLiningReady = !!anvilArmorLiningSelection && anvilArmorLiningSelection.quantity === anvilArmorLiningRequired;
  const anvilArmorMaterialsReady = !!selectedArmorCore && anvilArmorBaseReady && anvilArmorLiningReady;
  const selectedWeaponModel: WeaponModel | null = selectedWeaponCore
    ? selectedWeaponCore.weaponModel === 'espada' ? 'espada'
      : selectedWeaponCore.weaponModel === 'arco' ? 'arco'
        : selectedWeaponCore.affinity === 'natureza' ? 'bastao' : 'cajado'
    : null;
  const weaponRecipeRows = selectedWeaponCore && selectedWeaponModel
    ? WEAPON_RECIPES[selectedWeaponModel].materials.map(material => {
      const slot = material.base;
      const selection = selectedWeaponMaterials.find(item => item.slot === slot) ?? null;
      const candidateBases = material.base === 'mineral' ? ['stone', 'bronze'] : [material.base];
      const candidates = candidateBases.map(base => {
        const itemId = weaponMaterialItemId(base, selectedWeaponCore.rarity);
        const available = lobbyChestItems.reduce((total, stack) => stack.itemId === itemId ? total + stack.quantity : total, 0);
        return { itemId, available };
      }).filter(item => item.available > 0);
      return { slot, material, selection, candidates };
    })
    : [];
  const weaponCompatibilityError = selectedWeaponCore && selectedWeaponModel ? weaponCoreCompatibility(selectedWeaponModel, selectedWeaponCore) : null;
  const selectedMineral = selectedWeaponMaterials.find(item => item.slot === 'mineral');
  const selectedWeaponTier: 1 | 2 = selectedMineral && getBaseItemId(selectedMineral.itemId) === 'bronze' ? 2 : 1;
  const weaponMaterialsReady = weaponRecipeRows.length > 0 && weaponRecipeRows.every(row => row.selection?.quantity === row.material.quantity);
  const selectedForgeRarity = selectedWeaponCore?.rarity ?? selectedArmorCore?.rarity ?? null;
  const forgeIntensity = !selectedForgeRarity ? 0 : selectedForgeRarity === 'legendary' ? 3
    : selectedForgeRarity === 'uncommon' || selectedForgeRarity === 'rare' ? 2 : 1;
  useEffect(() => {
    window.localStorage.removeItem('fibula-prepared-meals');
    window.localStorage.removeItem('fibula-ready-meals');
    window.localStorage.removeItem('fibula-pending-meals');
  }, []);
  useEffect(() => {
    const updateOnline = () => setCookingOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => { window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);
  useEffect(() => {
    if (activeGameRoute.page !== 'fogao') return;
    setCookingClock(Date.now() + cookingClockOffset);
    const timer = window.setInterval(() => setCookingClock(Date.now() + cookingClockOffset), 1000);
    return () => window.clearInterval(timer);
  }, [activeGameRoute.page, cookingClockOffset]);
  const [profileClassTab, setProfileClassTab] = useState<ClassId>('guerreiro');
  const [classChoiceConfirmOpen, setClassChoiceConfirmOpen] = useState(false);
  const [classChoiceSubmitting, setClassChoiceSubmitting] = useState(false);
  const [classChoiceFeedback, setClassChoiceFeedback] = useState('');
  const [interfaceScale, setInterfaceScale] = useState<70 | 100 | 130>(() => {
    if (typeof window === 'undefined') return 100;
    const saved = window.localStorage.getItem('fibula-interface-scale');
    return saved === '70' ? 70 : saved === '130' ? 130 : 100;
  });
  const [landscapeMode, setLandscapeMode] = useState(readLandscapeMode);
  const landscapeModeRef = useRef(landscapeMode);
  landscapeModeRef.current = landscapeMode;
  const aimIndicatorRef = useRef<{ x: number; y: number; expiresAt: number } | null>(null);
  const [orientationCheckComplete, setOrientationCheckComplete] = useState(false);
  const [orientationLockFailed, setOrientationLockFailed] = useState(false);
  const [orientationDeviceLandscape, setOrientationDeviceLandscape] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const nightLayerEnabledRef = useRef(true);
  const [adventurerGuideEnabled, setAdventurerGuideEnabled] = useState(readAdventurerGuideEnabled);
  const [adventurerGuideFinishedHidden, setAdventurerGuideFinishedHidden] = useState(false);

  const adventurerGuideComplete = [
    adventurerGuideObjectives.chickensKilled >= 3,
    adventurerGuideObjectives.leatherRefined,
    adventurerGuideObjectives.survivedNights >= 5,
  ].every(Boolean);
  useEffect(() => {
    if (!adventurerGuideEnabled || !adventurerGuideComplete || adventurerGuideFinishedHidden) return;
    const timeout = window.setTimeout(() => {
      setAdventurerGuideFinishedHidden(true);
    }, 10_000);
    return () => window.clearTimeout(timeout);
  }, [adventurerGuideEnabled, adventurerGuideComplete, adventurerGuideFinishedHidden]);
  const [audioMuted, setAudioMuted] = useState(() => audioManager.isMuted());
  const [audioVolume, setAudioVolume] = useState(() => audioManager.getVolume());
  const [audioDiagnosticsEnabled, setAudioDiagnosticsEnabled] = useState(() => audioDiagnostics.enabled);
  const [audioDiagnosticEvents, setAudioDiagnosticEvents] = useState(() => audioDiagnostics.getRecent(12));
  useEffect(() => { if (!audioDiagnosticsEnabled) return; return audioDiagnostics.subscribe(() => setAudioDiagnosticEvents(audioDiagnostics.getRecent(12))); }, [audioDiagnosticsEnabled]);
  useEffect(() => { audioDiagnostics.setEnabled(audioDiagnosticsEnabled); audioManager.setDiagnosticsEnabled(audioDiagnosticsEnabled); }, [audioDiagnosticsEnabled]);
  const [showStart, setShowStart] = useState(true);
  const [lobbyScale, setLobbyScale] = useState(1);
  useEffect(() => {
    const pointerQuery = window.matchMedia('(pointer: coarse)');
    const updateLobbyScale = () => {
      const cssW = window.innerWidth;
      const cssH = window.innerHeight;
      const scale = computeLobbyScale({
        cssW,
        cssH,
        dpr: window.devicePixelRatio,
        pointerCoarse: pointerQuery.matches,
      });
      setLobbyScale(scale);
    };
    updateLobbyScale();
    window.addEventListener('resize', updateLobbyScale);
    window.addEventListener('orientationchange', updateLobbyScale);
    pointerQuery.addEventListener('change', updateLobbyScale);
    return () => {
      window.removeEventListener('resize', updateLobbyScale);
      window.removeEventListener('orientationchange', updateLobbyScale);
      pointerQuery.removeEventListener('change', updateLobbyScale);
    };
  }, []);
  const lobbyScaleStyle = {
    '--lobby-scale': String(lobbyScale),
  } as CSSProperties;
  useEffect(() => {
    const client = fibulaSupabase;
    if (!client || !duoPeer || duoPeer.status !== 'connected' || duoPeer.matchId !== null
      || duoTradeOpen || !showStart || activeGameRoute.page !== 'lobby') return;
    let active = true;
    let running = false;
    let timeout: number | null = null;
    const clearScheduledPoll = () => {
      if (timeout !== null) window.clearTimeout(timeout);
      timeout = null;
    };
    const scheduleNextPoll = () => {
      if (!active || document.visibilityState !== 'visible') return;
      clearScheduledPoll();
      timeout = window.setTimeout(() => { void pollTradeSnapshot(); }, 3000);
    };
    const pollTradeSnapshot = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      if (running || duoTradePollInFlightRef.current) { scheduleNextPoll(); return; }
      running = true;
      duoTradePollInFlightRef.current = true;
      try {
        const snapshot = await getDuoTradeSnapshot(client, duoPeer.roomId);
        if (!active || !snapshot) return;
        if (snapshot.status === 'requested') {
          notifyIncomingDuoTradeRequest(snapshot.id, snapshot.requesterId, duoPeer.friendName);
        }
        if ((snapshot.status === 'cancelled' || snapshot.status === 'completed')
          && !seenTradeTerminalNoticesRef.current.has(snapshot.id)) {
          seenTradeTerminalNoticesRef.current.add(snapshot.id);
          pushDuoNotice(
            snapshot.status === 'completed'
              ? 'A troca com ' + duoPeer.friendName + ' foi concluída.'
              : 'A troca com ' + duoPeer.friendName + ' foi encerrada (recusada, cancelada ou expirada).',
            'duo-trade-terminal-' + snapshot.id,
          );
        }
      } catch {
        // A próxima consulta tenta novamente; falhas transitórias não interrompem o lobby.
      } finally {
        running = false;
        duoTradePollInFlightRef.current = false;
        scheduleNextPoll();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') clearScheduledPoll();
      else { clearScheduledPoll(); void pollTradeSnapshot(); }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    void pollTradeSnapshot();
    return () => {
      active = false;
      clearScheduledPoll();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [duoPeer?.roomId, duoPeer?.friendName, duoPeer?.status, duoPeer?.matchId, duoTradeOpen, showStart, activeGameRoute.page, session.user.sub]);
  const [showLobbyTransition, setShowLobbyTransition] = useState(false);
  const [entryOpeningComplete, setEntryOpeningComplete] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    void CapacitorApp.getInfo().then(info => {
      if (!active || !info.version) return;
      const version = info.version;
      setInstalledPatchVersion(version);
      const note = checkPatchNotesOnInstall(version, window.localStorage);
      if (note) {
        setPatchNotesCurrent(note);
        setPendingAutomaticPatchNotes(true);
      }
    }).catch(() => {
      // Sem plugin nativo disponível, não há aviso automático.
    });
    return () => { active = false; };
  }, []);

  // A nota da versão instalada precisa aparecer antes da abertura PUSH.
  // O UpdateGate já libera o App somente depois que a atualização obrigatória termina.
  useEffect(() => {
    if (!pendingAutomaticPatchNotes || !installedPatchVersion || patchNotesOpen || updateGateBlocked) return;
    const note = getPatchNote(installedPatchVersion);
    if (!note) {
      setPendingAutomaticPatchNotes(false);
      return;
    }
    setPatchNotesCurrent(note);
    setPatchNotesOpen(true);
    setPendingAutomaticPatchNotes(false);
  }, [pendingAutomaticPatchNotes, installedPatchVersion, patchNotesOpen, updateGateBlocked]);

  const openPatchNotesManually = () => {
    const note = installedPatchVersion
      ? getPatchNote(installedPatchVersion) ?? getPatchNotesUpTo(installedPatchVersion)[0] ?? null
      : PATCH_NOTES[0] ?? null;
    if (!note) return;
    setPatchNotesCurrent(note);
    setLobbyMenuOpen(false);
    setPatchNotesOpen(true);
  };

  const closePatchNotes = () => {
    setPatchNotesOpen(false);
    if (installedPatchVersion) {
      markPatchNotesSeen(installedPatchVersion, window.localStorage)
    }
  };
  useEffect(() => {
    if (!entryOpeningComplete || !showStart || classChoice !== 'chosen' || classChoiceUserId !== session.user.sub
      || activeGameRoute.page !== 'lobby' || profileAutoOpenedUserRef.current === session.user.sub || !fibulaSupabase) return;
    let active = true;
    void fibulaSupabase.from('fibula_profiles').select('display_name,age,sex').eq('user_id', session.user.sub).maybeSingle()
      .then(({ data, error }) => {
        if (!active || error) return;
        profileAutoOpenedUserRef.current = session.user.sub;
        if (!data || data.display_name === null || data.age === null || data.sex === null) {
          navigateToPlayerProfile(session.user.sub);
          setActiveGameRoute({ page: 'jogador', playerId: session.user.sub });
          setViewedProfileUserId(session.user.sub);
          setPlayerProfileOpen(true);
        }
      });
    return () => { active = false; };
  }, [entryOpeningComplete, showStart, classChoice, classChoiceUserId, activeGameRoute.page, session.user.sub]);
  const [exitConfirmationOpen, setExitConfirmationOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseSelection, setPauseSelection] = useState<'continue' | 'abandon'>('continue');
  const [exitConfirmationSelection, setExitConfirmationSelection] = useState<'abandon' | 'continue'>('continue');
  const [exitConfirmationError, setExitConfirmationError] = useState('');
  const [exitConfirmationBusy, setExitConfirmationBusy] = useState(false);
  const exitConfirmationBusyRef = useRef(false);
  const pauseMatch = () => {
    const engine = engineRef.current;
    if (!engine || engine.state.dead || engine.isCooperative || engine.isPaused || exitConfirmationBusyRef.current) return;
    engine.pause();
    setPauseSelection('continue');
    setPauseOpen(true);
    ambience.pause();
    audioManager.pause();
  };
  const continueMatch = () => {
    const engine = engineRef.current;
    if (!pauseOpen || !engine || engine.state.dead) return;
    setPauseOpen(false);
    engine.resume();
    void audioManager.resume().then(() => ambience.resume());
  };
  const navigatePause = (direction: 'left' | 'right') => {
    setPauseSelection(direction === 'left' ? 'continue' : 'abandon');
  };
  const confirmPauseSelection = () => {
    if (pauseSelection === 'continue') continueMatch();
    else {
      setExitConfirmationError('');
      setExitConfirmationSelection('abandon');
      setExitConfirmationOpen(true);
    }
  };
  const navigateExitConfirmation = (direction: 'left' | 'right') => {
    if (exitConfirmationBusyRef.current) return;
    setExitConfirmationSelection(direction === 'left' ? 'abandon' : 'continue');
  };
  const confirmExitConfirmationSelection = () => {
    if (exitConfirmationBusyRef.current) return;
    if (exitConfirmationSelection === 'abandon') void confirmExitToLobby();
    else {
      setExitConfirmationOpen(false);
      setPauseOpen(engineRef.current?.isPaused ?? false);
      setExitConfirmationError('');
    }
  };
  const [, setMobileLobbyLandscape] = useState(false);
  const gameStartedRef = useRef(false);
  const gameBackGuardRef = useRef(false);
  const installGameBackGuard = () => {
    if (gameBackGuardRef.current) return;
    window.history.pushState({ fibulaGameBackGuard: true }, '', window.location.href);
    gameBackGuardRef.current = true;
  };
  const [initialZoom] = useState(readGameZoom);
  const [gameZoom, setGameZoom] = useState(initialZoom);
  const zoomRef = useRef(initialZoom);
  const cameraTransformRef = useRef({ scale: 1, left: 0, top: 0 });
  const flagsRef = useRef<Array<{ colorId: string; color: string; x: number; y: number; attachedToCart?: boolean; cartStatusMarker?: boolean }>>([]);
  const createInitialCartFlag = () => {
    const cart = engineRef.current?.state.cart;
    return cart ? createInitialCartFlagData(cart, CONFIG.flags.colors) : null;
  };
  const flagHoldRef = useRef<{ pointerId: number; clientX: number; clientY: number; timer: number | null } | null>(null);
  const [, setFlags] = useState<Array<{ colorId: string; color: string; x: number; y: number; attachedToCart?: boolean; cartStatusMarker?: boolean }>>([]);
  const [flagWheel, setFlagWheel] = useState<{ pointerId: number; screenX: number; screenY: number; originX: number; originY: number; selected: string | null } | null>(null);
  const flagWheelRef = useRef<{ pointerId: number; screenX: number; screenY: number; originX: number; originY: number; selected: string | null } | null>(null);
  const flagHotkeyOpenRef = useRef(false);
  const [flagHotkeyOpen, setFlagHotkeyOpen] = useState(false);
  const inventoryPanelOpenRef = useRef(false);
  const [inventoryPanelOpen, setInventoryPanelOpen] = useState(false);
  const [gamepadUiSelection, setGamepadUiSelection] = useState<string | null>(null);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const gamepadConnectedRef = useRef(false);
  const inventoryPanelRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!inventoryPanelOpen) return;
    const panel = inventoryPanelRef.current;
    const overlay = panel?.parentElement;
    if (!panel || !overlay) return;

    const updateFit = () => {
      const styles = window.getComputedStyle(overlay);
      const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const verticalPadding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const availableWidth = Math.max(1, overlay.clientWidth - horizontalPadding);
      const availableHeight = Math.max(1, overlay.clientHeight - verticalPadding);
      const naturalWidth = Math.max(panel.scrollWidth, panel.offsetWidth);
      const naturalHeight = Math.max(panel.scrollHeight, panel.offsetHeight);
      const scale = Math.min(1, availableWidth / naturalWidth, availableHeight / naturalHeight);
      panel.style.setProperty('--inventory-fit-scale', String(Math.max(0.01, scale)));
    };

    updateFit();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateFit) : null;
    observer?.observe(panel);
    const content = panel.querySelector('.inventory-quick-content');
    if (content) observer?.observe(content);
    window.addEventListener('resize', updateFit);
    window.visualViewport?.addEventListener('resize', updateFit);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateFit);
      window.visualViewport?.removeEventListener('resize', updateFit);
      panel.style.removeProperty('--inventory-fit-scale');
    };
  }, [inventoryPanelOpen]);
  const [refineryFeedback, setRefineryFeedback] = useState('');
  const [tecelariaFeedback, setTecelariaFeedback] = useState('');
  const [houseFeedback, setHouseFeedback] = useState('');
  const [campMenuOpen, setCampMenuOpen] = useState(false);
  const campMenuOpenRef = useRef(false);
  campMenuOpenRef.current = campMenuOpen;
  const lastTouchInventoryCloseAt = useRef(0);
  // Exibe apenas dias completos: a noite em andamento ainda não conta.
  const survivalDay = Math.max(0, state.nightNumber - (state.dayNight === 'night' ? 1 : 0));
  const feet = playerFeet(state.player);
  const cartDistance = Math.hypot(feet.x - state.cart.x, feet.y - state.cart.y);
  const cartAccessible = cartDistance <= CONFIG.cart.interactRadius;
  const cartLimits = getCartLimits(CART_LEVEL);
  const cartUnitsUsed = state.cart.inventory.reduce((total, stack) => total + stack.quantity, 0);
  const cartCanStore = state.cart.stage === 'built' && cartAccessible;
  const houseDistance = Math.hypot(feet.x - state.house.x, feet.y - state.house.y);
  const houseAccessible = state.house.built && houseDistance <= CONFIG.house.interactRadius;
  const refineryDistance = Math.hypot(feet.x - state.refinery.x, feet.y - state.refinery.y);
  const refineryAccessible = state.refinery.built && refineryDistance <= CONFIG.refinery.interactRadius;
  const tecelariaDistance = Math.hypot(feet.x - state.tecelaria.x, feet.y - state.tecelaria.y);
  const tecelariaAccessible = state.tecelaria.built && tecelariaDistance <= CONFIG.tecelaria.interactRadius;
  const campfireDistance = state.campfire ? Math.hypot(feet.x - state.campfire.x, feet.y - state.campfire.y) : Infinity;
  const campHasBuildableStructure = !state.house.built || !state.refinery.built || !state.tecelaria.built;
  const campfireWoodInBag = state.inventory.reduce((total, stack) => total + (getBaseItemId(stack.itemId) === 'wood' ? stack.quantity : 0), 0);
  const campfireReadyForProduction = !campHasBuildableStructure && !state.campfireProduction && campfireWoodInBag > 0;
  const campMenuVisible = !!state.campfire && campfireDistance <= CONFIG.house.interactRadius
    && (campHasBuildableStructure || campfireReadyForProduction);
  useEffect(() => {
    if (!campHasBuildableStructure) setCampMenuOpen(false);
  }, [campHasBuildableStructure]);
  useEffect(() => {
    if (!refineryAccessible) setRefineryFeedback('');
  }, [refineryAccessible]);
  useEffect(() => {
    if (!tecelariaAccessible) setTecelariaFeedback('');
  }, [tecelariaAccessible]);
  useEffect(() => {
    setHouseFeedback('');
  }, [houseAccessible]);
  const chestBuildStatus = engineRef.current?.getChestBuildStatus() ?? { ok: false as const, reason: 'nofire' as const };
  const chestBuildStatusLabel = chestBuildStatus.ok ? 'Construir'
    : chestBuildStatus.reason === 'already' ? 'Já construído'
    : chestBuildStatus.reason === 'resources' ? 'Sem madeira'
    : chestBuildStatus.reason === 'outside' ? 'Fora do raio'
    : chestBuildStatus.reason === 'blocked' ? 'Acampamento precisa de espaço livre ao redor' : 'Sem fogueira';
  const refineryBuildStatus = engineRef.current?.getRefineryCampStatus() ?? { ok: false as const, reason: 'nofire' as const };
  const tecelariaBuildStatus = engineRef.current?.getTecelariaCampStatus() ?? { ok: false as const, reason: 'nofire' as const };
  const campMachineStatusLabel = (status: typeof refineryBuildStatus) => status.ok ? 'Construir'
    : status.reason === 'already' ? 'Já construída'
    : status.reason === 'resources' ? 'Sem material'
    : status.reason === 'outside' ? 'Fora do raio'
    : status.reason === 'blocked' ? 'Acampamento precisa de espaço livre ao redor' : 'Sem fogueira';
  const refineryBuildStatusLabel = campMachineStatusLabel(refineryBuildStatus);
  const tecelariaBuildStatusLabel = campMachineStatusLabel(tecelariaBuildStatus);
  const cartBuildAccessible = state.cart.stage === 'broken' && cartDistance <= CONFIG.cart.interactRadius;
  const donkeyX = state.cart.x + Math.cos(state.cart.angle) * CONFIG.donkey.cartDistance;
  const donkeyY = state.cart.y + Math.sin(state.cart.angle) * CONFIG.donkey.cartDistance;
  const donkeyDistance = Math.hypot(feet.x - donkeyX, feet.y - donkeyY);
  const cartActionVisible = state.cart.stage === 'built' && !state.cart.carried;
  const cartNeedsCall = donkeyDistance > CONFIG.cart.interactRadius;
  useEffect(() => {
    window.localStorage.setItem('fibula-interface-scale', String(interfaceScale));
  }, [interfaceScale]);

  useEffect(() => {
    if (classChoice !== 'chosen') return;
    window.localStorage.setItem(activeProfileKey('fibula-character-preferences', session.user.sub), JSON.stringify(characterPreferences));
  }, [characterPreferences, classChoice]);

  const primaryCharacter = characterPreferences[0];
  useEffect(() => {
    if (classChoice !== 'chosen' || !fibulaSupabase || !session.user.sub || !primaryCharacter) return;
    if (lastReportedMainCharacterRef.current?.userId === session.user.sub
      && lastReportedMainCharacterRef.current.character === primaryCharacter) return;
    lastReportedMainCharacterRef.current = { userId: session.user.sub, character: primaryCharacter };
    void fibulaSupabase.from('fibula_profiles')
      .update({ main_character: primaryCharacter, updated_at: new Date().toISOString() })
      .eq('user_id', session.user.sub)
      .then(() => undefined, () => undefined);
  }, [primaryCharacter, session.user.sub, classChoice]);

  useEffect(() => {
    window.localStorage.setItem('fibula-arsenal-items', JSON.stringify(arsenalItems));
  }, [arsenalItems]);

  useEffect(() => {
    window.localStorage.setItem(activeProfileKey('fibula-arsenal-equipped-by-class', session.user.sub), JSON.stringify(equipmentLoadouts));
  }, [equipmentLoadouts]);

  useEffect(() => {
    if (!weaponInfoModal) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setWeaponInfoModal(null); setWeaponInfoComparison(null); }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [weaponInfoModal]);

  useEffect(() => {
    if (!bauAction) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !bauDeleteBusy) setBauAction(null); };
    window.addEventListener('keydown',closeOnEscape);
    return () => window.removeEventListener('keydown',closeOnEscape);
  },[bauAction,bauDeleteBusy]);

  useEffect(() => {
    if (!bauAccessory) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !bauAccessoryBusy) setBauAccessory(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [bauAccessory, bauAccessoryBusy]);

  useEffect(() => {
    if (!bauArmor) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !bauArmorBusy) setBauArmor(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [bauArmor, bauArmorBusy]);

  useEffect(() => {
    if (!bauCraft) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !bauCraftBusy) setBauCraft(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [bauCraft, bauCraftBusy]);

  useEffect(() => {
    if (!bauReveal && !bauRevealResultId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || bauRevealBusy) return;
      setBauReveal(null);
      setBauRevealResultId(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [bauReveal, bauRevealResultId, bauRevealBusy]);

  useEffect(() => {
    if (!arsenalActionItem) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setArsenalActionItem(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [arsenalActionItem]);

  useEffect(() => {
    if (!arsenalDeleteConfirmation) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !arsenalDeleteBusy) setArsenalDeleteConfirmation(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [arsenalDeleteConfirmation, arsenalDeleteBusy]);

  useEffect(() => {
    if (!friendsOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFriendsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [friendsOpen]);

  useEffect(() => {
    if (!chestOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setChestOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [chestOpen]);

  useEffect(() => {
    if (!playerProfileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setPlayerProfileOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [playerProfileOpen]);

  useEffect(() => {
    if (!fibulaSupabase || !session.user.sub) return;
    let active = true;
    void fibulaSupabase.from('fibula_profiles').select('avatar_character').eq('user_id', session.user.sub).maybeSingle()
      .then(({ data, error }) => {
        if (active && !error && data && isProfileClassId(data.avatar_character)) setAvatarCharacter(data.avatar_character);
      });
    return () => { active = false; };
  }, [session.user.sub]);

  useEffect(() => {
    if (!fibulaSupabase || !session.user.sub) return;
    let active = true;
    void (async () => {
      const data = await loadAccountProgress();
      if (!active) return;
      const level = Math.max(0, Number(data.level) || 0);
      setAccountLevel(level);
      engineRef.current?.setAccountLevel(level);
    })().catch(() => undefined);
    return () => { active = false; };
  }, [session.user.sub]);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [profileOpen]);


  useEffect(() => {
    setStatusHistory(readMatchHistory(session.user.sub));
    setStatusUsage(readClassUsage(session.user.sub));
  }, [session.user.sub]);

  useEffect(() => {
    if (!statusOpen) return;
    if (!fibulaSupabase || typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatusRanks({
        power: { position: null, total: 0, previous: null, error: true },
        days: { position: null, total: 0, previous: null, error: true },
      });
      return;
    }
    const supabase = fibulaSupabase;
    let active = true;
    void (async () => {
      try {
        const { data: profile, error: profileError } = await supabase
          .from('fibula_profiles').select('highest_pd,highest_survival_level')
          .eq('user_id', session.user.sub).maybeSingle();
        if (profileError) throw profileError;
        const highestPd = profile?.highest_pd;
        const highestDays = profile?.highest_survival_level;
        const powerValue = typeof highestPd === 'number' && Number.isSafeInteger(highestPd) ? highestPd : 0;
        const daysValue = typeof highestDays === 'number' && Number.isSafeInteger(highestDays) ? highestDays : 0;
        const fields = [
          { key: 'power' as const, field: 'highest_pd', value: powerValue },
          { key: 'days' as const, field: 'highest_survival_level', value: daysValue },
        ];
        const next = await Promise.all(fields.map(async item => {
          if (item.value <= 0) return { key: item.key, position: null, total: 0, previous: null };
          const [ahead, total] = await Promise.all([
            supabase.from('fibula_profiles').select('user_id', { count: 'exact', head: true }).gt(item.field, item.value),
            supabase.from('fibula_profiles').select('user_id', { count: 'exact', head: true }).gt(item.field, 0),
          ]);
          if (ahead.error) throw ahead.error;
          if (total.error) throw total.error;
          return { key: item.key, position: (ahead.count ?? 0) + 1, total: total.count ?? 0, previous: null as number | null };
        }));
        if (!active) return;
        let saved: Record<string, { current: number | null; previous: number | null }> = {};
        const storageKey = activeProfileKey('fibula-status-rank-v1', session.user.sub);
        try {
          const raw = window.localStorage.getItem(storageKey);
          const parsed = raw ? JSON.parse(raw) : null;
          if (parsed && typeof parsed === 'object') saved = parsed;
        } catch { saved = {}; }
        const updated: Record<string, { current: number | null; previous: number | null }> = { ...saved };
        const rankState = { power: { position: null as number | null, total: 0, previous: null as number | null, error: false }, days: { position: null as number | null, total: 0, previous: null as number | null, error: false } };
        for (const item of next) {
          const old = saved[item.key];
          const changed = !!old && old.current !== item.position;
          const previous = changed ? old.current : item.position === null ? null : item.position;
          updated[item.key] = { current: item.position, previous };
          rankState[item.key] = { position: item.position, total: item.total, previous: changed ? previous : item.position, error: false };
        }
        try { window.localStorage.setItem(storageKey, JSON.stringify(updated)); } catch { /* Histórico de posição opcional. */ }
        setStatusRanks(rankState);
      } catch {
        if (active) setStatusRanks({
          power: { position: null, total: 0, previous: null, error: true },
          days: { position: null, total: 0, previous: null, error: true },
        });
      }
    })();
    return () => { active = false; };
  }, [statusOpen, statusPowerReady, statusDuoPower, session.user.sub]);

  useEffect(() => {
    if (!statusOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStatusOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [statusOpen]);

  useEffect(() => {
    if (!arsenalOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setArsenalOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [arsenalOpen]);

  useEffect(() => {
    if (!arsenalOpen) return;
    const canvas = arsenalCharacterCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const classId = characterPreferences[arsenalCharacterTab === 'principal' ? 0 : 1];
    if (!canvas || !ctx || !classId) return;
    let frame = 0;
    const renderArsenalCharacter = (now: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width <= 0 || height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scale = Math.min(width / 65, height / 260);
      ctx.save();
      ctx.translate(width / 2, height * 0.78);
      ctx.scale(scale, scale);
      const weapon = PROFILE_CLASS_WEAPONS[classId];
      drawPlayer(ctx, 0, 0, weapon, classId, now / 1000, 0, 0, false, 0, false, 1, 0, -Math.PI / 2, false, true, false);
      ctx.restore();
      frame = window.requestAnimationFrame(renderArsenalCharacter);
    };
    frame = window.requestAnimationFrame(renderArsenalCharacter);
    return () => window.cancelAnimationFrame(frame);
  }, [arsenalOpen, arsenalCharacterTab, characterPreferences]);

  useEffect(() => {
    if (!showStart || (activeGameRoute.page !== 'lobby' && !['classes', 'status', 'arsenal', 'amigos', 'bau', 'jogador', 'ranking'].includes(activeGameRoute.page) && !activeCraftingStation)) return;
    const canvas = lobbyGrassCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const grassTile = createGrassTile();
    const drawGrass = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      // O lobby pode montar antes de o canvas receber seu tamanho final.
      // Aguarda dimensões válidas para não deixar o chão permanentemente vazio.
      if (width <= 0 || height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const pattern = ctx.createPattern(grassTile, 'repeat');
      ctx.fillStyle = pattern ?? '#557a43';
      ctx.fillRect(0, 0, width, height);
    };
    drawGrass();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(drawGrass)
      : null;
    observer?.observe(canvas);
    window.addEventListener('resize', drawGrass);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', drawGrass);
    };
  }, [showStart, activeGameRoute.page, activeCraftingStation, classChoice, classChoiceUserId]);

  useEffect(() => {
    const showLobbyBackdrop = showStart && (activeGameRoute.page === 'lobby' || ['classes', 'status', 'arsenal', 'amigos', 'bau', 'jogador', 'ranking'].includes(activeGameRoute.page) || Boolean(activeCraftingStation));
    if (!showLobbyBackdrop) return;
    const canvas = lobbyCharacterCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0;
    const renderCharacter = (now: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scale = Math.min(width / 220, height / 310);
      ctx.save();
      ctx.translate(width / 2, height * 0.82);
      ctx.scale(scale, scale);
      const lobbyClass = characterPreferences[0] ?? characterPreferences[1] ?? 'guerreiro';
      const lobbyWeapon = PROFILE_CLASS_WEAPONS[lobbyClass];
      drawPlayer(ctx, 0, 0, lobbyWeapon, lobbyClass, now / 1000, 0, 0, false, 0, false, 0, 1, -Math.PI / 2, false, false);
      drawFloatingWeapon(ctx, lobbyWeapon, CONFIG.player.radius, { time: now / 1000, facingX: 1, moving: false, hasEnemies: false, hasTarget: false, aimAngle: -Math.PI / 2, carried: false, swingTimer: 0, swingAngle: 0, forceVisible: true, preferredSide: -1 });
      ctx.restore();
      frame = window.requestAnimationFrame(renderCharacter);
    };
    frame = window.requestAnimationFrame(renderCharacter);
    return () => window.cancelAnimationFrame(frame);
  }, [showStart, characterPreferences, activeGameRoute.page]);

  useEffect(() => {
    if (!showStart || !duoPeer || activeGameRoute.page !== 'lobby') return;
    const canvas = duoPeerCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const lobbyScreen = canvas?.closest<HTMLElement>('.lobby-screen');
    if (!canvas || !ctx || !lobbyScreen) return;
    let frame = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const syncPeerControls = () => {
      const rect = canvas.getBoundingClientRect();
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(width / 220, height / 310);
      const peerScale = scale * 0.88;
      const halfPeerWidth = 30 * peerScale;
      const offsetX = width * 0.31;
      const dy = ladinoFeetY(CONFIG.player.radius) * (scale - peerScale);
      const peerX = rect.left + width / 2 + offsetX;
      const peerFeetY = rect.top + height * 0.82 + dy + ladinoFeetY(CONFIG.player.radius) * peerScale;
      const actions = lobbyScreen.querySelector('.lobby-duo-peer-actions-positioned');
      if (actions instanceof HTMLElement) {
        const sidePlacement = window.matchMedia('(orientation: landscape) and (max-height: 520px), (min-width: 701px)').matches;
        actions.classList.toggle('is-side', sidePlacement);
        const actionsRect = actions.getBoundingClientRect();
        if (sidePlacement) {
          const left = Math.max(8, Math.min(window.innerWidth - actionsRect.width - 8, peerX + halfPeerWidth + 12));
          const top = Math.max(8, Math.min(window.innerHeight - actionsRect.height - 8, peerFeetY - 96));
          lobbyScreen.style.setProperty('--duo-peer-actions-x', `${left}px`);
          lobbyScreen.style.setProperty('--duo-peer-actions-y', `${top}px`);
        }
      }
      lobbyScreen.style.setProperty('--duo-peer-x', `${peerX}px`);
      lobbyScreen.style.setProperty('--duo-peer-feet-y', `${peerFeetY}px`);
      lobbyScreen.style.setProperty('--duo-peer-half-w', `${halfPeerWidth}px`);
      lobbyScreen.style.setProperty('--duo-peer-actions-visibility', 'visible');
    };
    const renderPeer = (now: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const weapon = PROFILE_CLASS_WEAPONS[duoPeer.classId];
      const time = reducedMotion ? 0 : now / 1000;
      const scale = Math.min(width / 220, height / 310);
      const peerScale = scale * 0.88;
      const offsetX = width * 0.31;
      const dy = ladinoFeetY(CONFIG.player.radius) * (scale - peerScale);
      const originY = height * 0.82 + dy;
      ctx.save();
      ctx.translate(width / 2 + offsetX, originY);
      ctx.scale(peerScale, peerScale);
      drawPlayer(ctx, 0, 0, weapon, duoPeer.classId, time, 0, 0, false, 0, false, 0, 1, -Math.PI / 2, false, false);
      drawFloatingWeapon(ctx, weapon, CONFIG.player.radius, { time, facingX: 1, moving: false, hasEnemies: false, hasTarget: false, aimAngle: -Math.PI / 2, carried: false, swingTimer: 0, swingAngle: 0, forceVisible: true, preferredSide: -1 });
      ctx.restore();
      const headTopY = originY + ladinoTopY(CONFIG.player.radius) * peerScale;
      const labelX = Math.max(8, Math.min(width - 8, width / 2 + offsetX));
      const nameY = Math.max(16, headTopY - 12);
      const powerY = nameY - 15;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.fillStyle = '#f5b82e';
      ctx.strokeText(duoPeer.friendName, labelX, nameY, Math.max(0, width - 16));
      ctx.fillText(duoPeer.friendName, labelX, nameY, Math.max(0, width - 16));
      if (powerY >= 16) {
        ctx.font = 'bold 11px Arial, sans-serif';
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(0,0,0,.8)';
        ctx.fillStyle = '#e8f0ff';
        const powerText = `PD ${duoPeer.duoPower.toLocaleString('pt-BR')}`;
        ctx.strokeText(powerText, labelX, powerY, Math.max(0, width - 16));
        ctx.fillText(powerText, labelX, powerY, Math.max(0, width - 16));
      }
      ctx.restore();
      syncPeerControls();
      if (!reducedMotion) frame = window.requestAnimationFrame(renderPeer);
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPeerControls) : null;
    observer?.observe(canvas);
    window.addEventListener('resize', syncPeerControls);
    window.addEventListener('orientationchange', syncPeerControls);
    renderPeer(performance.now());
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', syncPeerControls);
      window.removeEventListener('orientationchange', syncPeerControls);
      lobbyScreen.style.removeProperty('--duo-peer-actions-visibility');
    };
  }, [showStart, duoPeer?.classId, duoPeer?.status, duoPeer?.friendName, duoPeer?.duoPower, activeGameRoute.page]);

  useEffect(() => {
    ambience.setActive(!showStart && !state.dead);
    return () => ambience.setActive(false);
  }, [showStart, state.dead]);

  useEffect(() => {
    const mobileLandscapeQuery = window.matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px) and (max-width: 950px)');
    const syncMobileLobbyOrientation = () => setMobileLobbyLandscape(mobileLandscapeQuery.matches);
    syncMobileLobbyOrientation();
    mobileLandscapeQuery.addEventListener('change', syncMobileLobbyOrientation);
    window.addEventListener('resize', syncMobileLobbyOrientation);
    window.addEventListener('orientationchange', syncMobileLobbyOrientation);
    return () => {
      mobileLandscapeQuery.removeEventListener('change', syncMobileLobbyOrientation);
      window.removeEventListener('resize', syncMobileLobbyOrientation);
      window.removeEventListener('orientationchange', syncMobileLobbyOrientation);
    };
  }, []);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'web' || !showStart || !document.fullscreenElement) return;
    void document.exitFullscreen().catch(error => {
      console.warn('[Fíbula] Não foi possível sair da tela cheia ao voltar ao lobby.', error);
    });
  }, [showStart]);

  useLayoutEffect(() => {
    let active = true;
    if (showStart) setOrientationCheckComplete(false);
    const lock = !showStart && landscapeMode ? lockLandscape() : lockPortrait();
    void lock.then(success => {
      if (!active) return;
      setOrientationLockFailed(!success);
      setOrientationDeviceLandscape(typeof window !== 'undefined' && window.screen.orientation.type.startsWith('landscape'));
      if (showStart) setOrientationCheckComplete(true);
    });
    return () => { active = false; };
  }, [showStart, landscapeMode]);

  useEffect(() => {
    const orientation = window.screen.orientation;
    const syncOrientation = () => setOrientationDeviceLandscape(orientation.type.startsWith('landscape'));
    orientation.addEventListener('change', syncOrientation);
    return () => orientation.removeEventListener('change', syncOrientation);
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      void audioManager.unlock().then((unlocked) => {
        if (!unlocked) return;
        ambience.resume();
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
        window.removeEventListener('touchstart', unlockAudio);
      });
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    window.addEventListener('touchstart', unlockAudio, { passive: true });

    const debugEnabled = new URLSearchParams(window.location.search).get('audiodebug') === '1';
    const debugWindow = window as Window & { __fibulaAudio?: typeof audioManager };
    if (debugEnabled) debugWindow.__fibulaAudio = audioManager;
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      if (debugEnabled && debugWindow.__fibulaAudio === audioManager) delete debugWindow.__fibulaAudio;
    };
  }, []);

  useEffect(() => {
    const userId = session.user.sub;
    if (!fibulaSupabase || !userId) return;

    let active = true;
    let syncing = false;
    let consecutiveFailures = 0;
    let retryAt = 0;
    let onlineResetUsed = false;
    let retryAfterRepair = false;
    const blockedKeys = new Set<import('./game/engine').ProficiencyKey>();
    profileSwitchBlockedKeysRef.current = blockedKeys;
    const loggedErrorKinds = new Set<string>();

    const logErrorKindOnce = (kind: string, error: unknown) => {
      if (loggedErrorKinds.has(kind)) return;
      loggedErrorKinds.add(kind);
      console.warn(
        `[Proficiências] Falha de sincronização (${kind}); os dados continuam salvos localmente.`,
        error,
      );
    };

    const flushProficiencies = async (): Promise<boolean> => {
      if (!active || syncing || !navigator.onLine || Date.now() < retryAt) return false;
      syncing = true;
      retryAfterRepair = false;
      let attemptedBatchId: string | null = null;
      let succeeded = false;
      try {
        const batch = await prepareProficiencyBatch(userId, { excludeKeys: blockedKeys });
        if (!active) return false;
        if (!batch) { succeeded = true; return true; }
        attemptedBatchId = batch.batchId;

        // A sessão e o token são capturados juntos. O cliente desta requisição
        // fica preso ao token dessa conta, mesmo se a sessão mudar durante o envio.
        const { getValidArenaSession } = await import('./auth/arenaOAuth');
        const arenaSession = await getValidArenaSession();
        if (!active || !arenaSession || arenaSession.user.sub !== userId) return false;

        const supabaseUrl = import.meta.env.VITE_FIBULA_SUPABASE_URL?.trim() ?? '';
        const publishableKey = import.meta.env.VITE_FIBULA_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !publishableKey) {
          throw new Error('A configuração pública do Supabase do Fíbula não está disponível.');
        }

        const { createClient } = await import('@supabase/supabase-js');
        const requestSupabase = createClient(supabaseUrl, publishableKey, {
          accessToken: async () => arenaSession.access_token,
          auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
          },
        });
        const { data, error } = await requestSupabase.rpc('fibula_apply_proficiency_batch', {
          p_batch_id: batch.batchId,
          p_deltas: batch.deltas,
        });

        const currentSession = await getValidArenaSession();
        if (!active || !currentSession || currentSession.user.sub !== userId) return false;
        if (error) throw error;

        const result = data as {
          batch_id?: unknown;
          applied?: unknown;
          duplicate?: unknown;
          rate_limited?: unknown;
          retry_after_seconds?: unknown;
          applied_deltas?: unknown;
        } | null;
        if (!result || result.batch_id !== batch.batchId) {
          throw new Error('A confirmação do lote de proficiências retornou um resultado inesperado.');
        }

        const appliedDeltas = result.applied_deltas;
        if (!appliedDeltas || typeof appliedDeltas !== 'object' || Array.isArray(appliedDeltas)) {
          throw new Error('O servidor não informou as quantidades de proficiência efetivamente aceitas.');
        }
        const acceptedEntries = Object.entries(appliedDeltas as Record<string, unknown>);
        if (acceptedEntries.length === 0 && result.rate_limited === true) {
          const retrySeconds = typeof result.retry_after_seconds === 'number'
            && Number.isFinite(result.retry_after_seconds)
            ? Math.max(1, Math.ceil(result.retry_after_seconds))
            : 60;
          retryAt = Date.now() + retrySeconds * 1000;
          consecutiveFailures = 0;
          onlineResetUsed = false;
          return false;
        }
        if (result.applied !== true && result.duplicate !== true) {
          throw new Error('A confirmação do lote de proficiências retornou um resultado inesperado.');
        }

        if (!active || session.user.sub !== userId) return false;
        const fullyAcknowledged = await acknowledgeProficiencyBatch(
          userId,
          batch.batchId,
          appliedDeltas as Partial<Record<import('./game/engine').ProficiencyKey, number>>,
        );
        succeeded = fullyAcknowledged;
        consecutiveFailures = 0;
        if (fullyAcknowledged) {
          retryAt = 0;
        } else {
          const retrySeconds = typeof result.retry_after_seconds === 'number'
            && Number.isFinite(result.retry_after_seconds)
            ? Math.max(30, Math.ceil(result.retry_after_seconds))
            : 60;
          retryAt = Date.now() + retrySeconds * 1000;
        }
        onlineResetUsed = false;
      } catch (error) {
        if (!active) return false;
        const { classifyProficiencySyncError, nextProficiencyBackoffMs } =
          await import('./game/proficiencySync');
        const classification = classifyProficiencySyncError(error);
        logErrorKindOnce(classification.kind, error);

        if (classification.kind === 'unknown_key' && classification.keys?.length) {
          for (const key of classification.keys) {
            blockedKeys.add(key as import('./game/engine').ProficiencyKey);
          }
          try {
            const { repairPendingProficiencyBatch } = await import('./game/proficiencyStorage');
            await repairPendingProficiencyBatch(
              userId,
              attemptedBatchId ?? '',
              classification.keys as import('./game/engine').ProficiencyKey[],
            );
            retryAfterRepair = true;
          } catch (repairError) {
            consecutiveFailures += 1;
            retryAt = Date.now() + nextProficiencyBackoffMs(consecutiveFailures);
            logErrorKindOnce('transient', repairError);
          }
        } else {
          consecutiveFailures += 1;
          const backoff = nextProficiencyBackoffMs(consecutiveFailures);
          retryAt = Date.now() + (classification.kind === 'fk_profile'
            ? Math.max(5 * 60 * 1000, backoff)
            : backoff);
        }
      } finally {
        syncing = false;
        if (active && retryAfterRepair) void flushProficiencies();
      }
      return succeeded;
    };

    profileSwitchProficiencyFlushRef.current = flushProficiencies;
    profileSwitchBlockedKeysRef.current = blockedKeys;

    let reconciled = false;
    let refreshing = false;
    const refreshServerProficiencies = async (force = false) => {
      if (!active || refreshing || (!force && reconciled) || !navigator.onLine) return;
      refreshing = true;
      try {
        // Primeiro resolve qualquer recibo pendente. Só depois lê o acumulado
        // remoto, evitando somar novamente um lote já aplicado pelo servidor.
        if (!await flushProficiencies()) return;

        const { getValidArenaSession } = await import('./auth/arenaOAuth');
        const arenaSession = await getValidArenaSession();
        if (!active || !arenaSession || arenaSession.user.sub !== userId) return;

        const supabaseUrl = import.meta.env.VITE_FIBULA_SUPABASE_URL?.trim() ?? '';
        const publishableKey = import.meta.env.VITE_FIBULA_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
        if (!supabaseUrl || !publishableKey) {
          throw new Error('A configuração pública do Supabase do Fíbula não está disponível.');
        }

        const { createClient } = await import('@supabase/supabase-js');
        const requestSupabase = createClient(supabaseUrl, publishableKey, {
          accessToken: async () => arenaSession.access_token,
          auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
          },
        });
        const { data, error } = await requestSupabase
          .from('fibula_proficiencies')
          .select('proficiency_key,counter')
          .eq('user_id', userId);

        const currentSession = await getValidArenaSession();
        if (!active || !currentSession || currentSession.user.sub !== userId) return;
        if (error) throw error;

        const serverTotals: Partial<Record<import('./game/engine').ProficiencyKey, number>> = {};
        for (const row of data ?? []) {
          const candidate = row as { proficiency_key?: unknown; counter?: unknown };
          if (!isProficiencyKey(candidate.proficiency_key)) continue;
          const total = typeof candidate.counter === 'number'
            ? candidate.counter
            : typeof candidate.counter === 'string' ? Number(candidate.counter) : NaN;
          if (!Number.isSafeInteger(total) || total < 0
            || Object.prototype.hasOwnProperty.call(serverTotals, candidate.proficiency_key)) {
            throw new Error('O servidor retornou contadores de proficiência inválidos.');
          }
          serverTotals[candidate.proficiency_key] = total;
        }

        await reconcileProficiencyCounters(userId, serverTotals);
        reconciled = true;
      } catch (error) {
        if (active) logErrorKindOnce('server_read', error);
      } finally {
        refreshing = false;
      }
    };

    const handleFocus = () => { void refreshServerProficiencies(true); };

    const handleOnline = () => {
      if (retryAt > Date.now() && !onlineResetUsed) {
        retryAt = 0;
        onlineResetUsed = true;
      }
      void refreshServerProficiencies(true);
    };

    void refreshServerProficiencies();
    const interval = window.setInterval(() => {
      if (!reconciled) void refreshServerProficiencies();
      else void flushProficiencies();
    }, 30000);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    return () => {
      active = false;
      if (profileSwitchProficiencyFlushRef.current === flushProficiencies) {
        profileSwitchProficiencyFlushRef.current = null;
        profileSwitchBlockedKeysRef.current = new Set();
      }
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
    };
  }, [session.user.sub]);

  useEffect(() => {
    if (classChoice !== 'chosen' || activeGameRoute.page !== 'lobby' || !campProgressReady || campProgressLoadedUserId !== session.user.sub) return;
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const topCanvas = topCanvasRef.current;
    const topCtx = topCanvas?.getContext('2d') ?? null;
    let hadFlagIndicators = false;
    let stableCartIndicatorState: CartIndicatorState = 'stopped';
    let pendingCartIndicatorState: CartIndicatorState | null = null;
    let pendingCartIndicatorSince = 0;
    const flagEdgeProjection = { screenX: 0, screenY: 0, angle: 0 };
    const userId = session.user.sub;
    const proficiencyBuffer = createProficiencyBuffer((error: unknown) => {
      if (proficiencyStorageWarningShown) return;
      proficiencyStorageWarningShown = true;
      console.warn('[Proficiências] Não foi possível persistir os contadores locais.', error);
    });
    proficiencyBufferRef.current = proficiencyBuffer;
    const initialGuideObjectives = createNewMatchGuideObjectives(campProgressRef.current.objectives, campProgressRef.current.completedMissions);
    adventurerGuideObjectivesRef.current = initialGuideObjectives;
    setAdventurerGuideObjectives(initialGuideObjectives);
    setAdventurerGuideFinishedHidden(false);
    let guideCurrent = initialGuideObjectives;
    let lastPersistedCampProgress = JSON.stringify(campProgressRef.current);
    let progressWriteQueue: Promise<unknown> = Promise.resolve();
    let previousCarried = { wood: 0, stone: 0, cotton: 0 };
    let previousGuideSnapshot: GameSnapshot | null = null;
    const collected = {
      mission1Wood: 0,
      mission2Wood: 0, mission2Stone: 0, mission2Cotton: 0,
      mission4Wood: Math.max(0, CAMP_CHEST_WOOD - guideCurrent.mission4WoodRemaining),
      mission5Wood: Math.max(0, 20 - guideCurrent.refineryWoodRemaining),
      mission5Stone: Math.max(0, 15 - guideCurrent.refineryStoneRemaining),
      mission7Wood: Math.max(0, 15 - guideCurrent.mission7WoodRemaining),
      mission7Cotton: Math.max(0, 8 - guideCurrent.mission7CottonRemaining),
      mission7Stone: Math.max(0, 8 - guideCurrent.mission7StoneRemaining),
    };
    let engineActive = true;
    let telemetryStepMs = 0;
    // Inicia o download e a decodificação em paralelo à preparação do mundo.
    void preloadEssentialAssets();
    const engine = new GameEngine((next) => {
      setState(next);
      const playerFeetPosition = playerFeet(next.player);
      const matchRestarted = !!previousGuideSnapshot && next.elapsed < previousGuideSnapshot.elapsed;
      if (matchRestarted) previousGuideSnapshot = null;
      const previousGuide = previousGuideSnapshot;
      const cartFound = Math.hypot(playerFeetPosition.x - next.cart.x, playerFeetPosition.y - next.cart.y) <= CONFIG.cart.interactRadius;
      const countItem = (itemId: string) => [...next.inventory, ...next.cart.inventory].reduce((total, item) => total + (getBaseItemId(item.itemId) === itemId ? item.quantity : 0), 0);
      const carriedWood = countItem('wood');
      const carriedStone = countItem('stone');
      const carriedCotton = countItem('cotton');
      const gained = {
        wood: matchRestarted ? 0 : Math.max(0, carriedWood - previousCarried.wood),
        stone: matchRestarted ? 0 : Math.max(0, carriedStone - previousCarried.stone),
        cotton: matchRestarted ? 0 : Math.max(0, carriedCotton - previousCarried.cotton),
      };
      previousCarried = { wood: carriedWood, stone: carriedStone, cotton: carriedCotton };
      const cartRepaired = next.cart.stage === 'built';
      const campfireBuilt = !!next.campfire;
      const campfireWithinGuideRadius = !!next.campfire && Math.hypot(playerFeetPosition.x - next.campfire.x, playerFeetPosition.y - next.campfire.y) <= 50;
      const lakeNormalizedDistance = Math.hypot((playerFeetPosition.x - next.lake.x) / Math.max(1, next.lake.rx), (playerFeetPosition.y - next.lake.y) / Math.max(1, next.lake.ry));
      const lakeEdgeDistance = Math.abs(lakeNormalizedDistance - 1) * Math.min(next.lake.rx, next.lake.ry);
      const fishingRodAvailable = next.lake.rx > 0 && next.lake.ry > 0 && lakeEdgeDistance <= CONFIG.lake.fishingRange;
      const lakeFound = next.lake.rx > 0 && next.lake.ry > 0 && lakeNormalizedDistance <= 1.2;
      const chestBuilt = next.house.built;
      if (matchRestarted) {
        guideCurrent = adventurerGuideObjectivesRef.current;
        collected.mission1Wood = 0;
        collected.mission2Wood = 0;
        collected.mission2Stone = 0;
        collected.mission2Cotton = 0;
        collected.mission4Wood = Math.max(0, CAMP_CHEST_WOOD - guideCurrent.mission4WoodRemaining);
        collected.mission5Wood = Math.max(0, 20 - guideCurrent.refineryWoodRemaining);
        collected.mission5Stone = Math.max(0, 15 - guideCurrent.refineryStoneRemaining);
        collected.mission7Wood = Math.max(0, 15 - guideCurrent.mission7WoodRemaining);
        collected.mission7Cotton = Math.max(0, 8 - guideCurrent.mission7CottonRemaining);
        collected.mission7Stone = Math.max(0, 8 - guideCurrent.mission7StoneRemaining);
        previousCarried = { wood: carriedWood, stone: carriedStone, cotton: carriedCotton };
      }
      guideCurrent = adventurerGuideObjectivesRef.current;
      const mission = getAdventurerGuideMission(guideCurrent);
      if (mission === 1) collected.mission1Wood += gained.wood;
      if (mission === 2) { collected.mission2Wood += gained.wood; collected.mission2Stone += gained.stone; collected.mission2Cotton += gained.cotton; }
      if (mission === 4) collected.mission4Wood += gained.wood;
      if (mission === 5) { collected.mission5Wood += gained.wood; collected.mission5Stone += gained.stone; }
      if (mission === 7) { collected.mission7Wood += gained.wood; collected.mission7Cotton += gained.cotton; collected.mission7Stone += gained.stone; }
      const woodCollected = guideCurrent.woodCollected || collected.mission1Wood >= CART_REPAIR_WOOD;
      const mission2WoodCollected = guideCurrent.mission2WoodCollected || collected.mission2Wood >= 5;
      const mission2StoneCollected = guideCurrent.mission2StoneCollected || collected.mission2Stone >= 5;
      const mission2CottonCollected = guideCurrent.mission2CottonCollected || collected.mission2Cotton >= 5;
      const mission4WoodCollected = guideCurrent.mission4WoodCollected || collected.mission4Wood >= CAMP_CHEST_WOOD;
      const mission7WoodCollected = guideCurrent.mission7WoodCollected || collected.mission7Wood >= 15;
      const mission7CottonCollected = guideCurrent.mission7CottonCollected || collected.mission7Cotton >= 8;
      const mission7StoneCollected = guideCurrent.mission7StoneCollected || collected.mission7Stone >= 8;
      const wasAlreadyAtLake = !!previousGuide && Math.hypot(
        (playerFeet(previousGuide.player).x - previousGuide.lake.x) / Math.max(1, previousGuide.lake.rx),
        (playerFeet(previousGuide.player).y - previousGuide.lake.y) / Math.max(1, previousGuide.lake.ry),
      ) <= 1.2;
      const wasAlreadyFishing = !!previousGuide
        && previousGuide.lake.rx > 0
        && previousGuide.lake.ry > 0
        && Math.abs(Math.hypot(
          (playerFeet(previousGuide.player).x - previousGuide.lake.x) / previousGuide.lake.rx,
          (playerFeet(previousGuide.player).y - previousGuide.lake.y) / previousGuide.lake.ry,
        ) - 1) * Math.min(previousGuide.lake.rx, previousGuide.lake.ry) <= CONFIG.lake.fishingRange;
      const nextObjectives = {
        cartFound: guideCurrent.cartFound || (mission === 1 && (cartFound || cartRepaired)),

        woodCollected, woodRemaining: Math.max(0, CART_REPAIR_WOOD - Math.min(CART_REPAIR_WOOD, collected.mission1Wood)),
        cartRepaired: guideCurrent.cartRepaired || (mission === 1 && cartRepaired),
        mission2WoodCollected, mission2WoodRemaining: Math.max(0, 5 - Math.min(5, collected.mission2Wood)),
        mission2StoneCollected, mission2StoneRemaining: Math.max(0, 5 - Math.min(5, collected.mission2Stone)),
        mission2CottonCollected, mission2CottonRemaining: Math.max(0, 5 - Math.min(5, collected.mission2Cotton)),
        campfireBuilt: guideCurrent.campfireBuilt || (mission === 3 && campfireBuilt && !previousGuide?.campfire),
        lakeFound: guideCurrent.lakeFound || (mission === 3 && lakeFound && !wasAlreadyAtLake),
        fishingRodAvailable: guideCurrent.fishingRodAvailable || (mission === 3 && fishingRodAvailable && !wasAlreadyFishing),
        mission4WoodCollected, mission4WoodRemaining: Math.max(0, CAMP_CHEST_WOOD - Math.min(CAMP_CHEST_WOOD, collected.mission4Wood)),
        campfireReached: guideCurrent.campfireReached || (mission === 4 && campfireWithinGuideRadius && !(previousGuide?.campfire && Math.hypot(playerFeet(previousGuide.player).x - previousGuide.campfire.x, playerFeet(previousGuide.player).y - previousGuide.campfire.y) <= 50)), 
        chestBuilt: guideCurrent.chestBuilt || (chestBuilt && !previousGuide?.house.built),
        permanentChestBuilt: guideCurrent.permanentChestBuilt || engineRef.current?.permanentCamp.bau === true || (chestBuilt && !previousGuide?.house.built),
        itemStored: guideCurrent.itemStored,
        refineryWoodRemaining: Math.max(0, 20 - Math.min(20, collected.mission5Wood)),
        refineryStoneRemaining: Math.max(0, 15 - Math.min(15, collected.mission5Stone)),
        refineryBuilt: guideCurrent.refineryBuilt || (next.refinery.built && !previousGuide?.refinery.built),
        permanentRefineryBuilt: guideCurrent.permanentRefineryBuilt || engineRef.current?.permanentCamp.refinery === true || (next.refinery.built && !previousGuide?.refinery.built),
        stoneRefined: guideCurrent.stoneRefined || (mission === 6 && next.refinery.stonesProcessed > (previousGuide?.refinery.stonesProcessed ?? 0)),
        refineryStoneMilestoneProgress: engineRef.current?.getProductionMilestoneProgress().refineryStones ?? guideCurrent.refineryStoneMilestoneProgress,
        tecelariaCottonMilestoneProgress: engineRef.current?.getProductionMilestoneProgress().tecelariaCotton ?? guideCurrent.tecelariaCottonMilestoneProgress,
        tecelariaHideMilestoneProgress: engineRef.current?.getProductionMilestoneProgress().tecelariaHide ?? guideCurrent.tecelariaHideMilestoneProgress, 
        nightStarted: guideCurrent.nightStarted || (mission === 6 && next.dayNight === 'night' && previousGuide?.dayNight !== 'night'),
        nightSurvived: guideCurrent.nightSurvived || (mission === 6 && guideCurrent.nightStarted && next.dayNight === 'dawn' && !next.dead),
        mission7WoodCollected, mission7WoodRemaining: Math.max(0, 15 - Math.min(15, collected.mission7Wood)),
        mission7CottonCollected, mission7CottonRemaining: Math.max(0, 8 - Math.min(8, collected.mission7Cotton)),
        mission7StoneCollected, mission7StoneRemaining: Math.max(0, 8 - Math.min(8, collected.mission7Stone)),
        tecelariaBuilt: guideCurrent.tecelariaBuilt || (next.tecelaria.built && !previousGuide?.tecelaria.built),
        permanentTecelariaBuilt: guideCurrent.permanentTecelariaBuilt || engineRef.current?.permanentCamp.tecelaria === true || (next.tecelaria.built && !previousGuide?.tecelaria.built),
        cottonRefined: guideCurrent.cottonRefined || (mission === 8 && next.tecelaria.cottonProcessed > (previousGuide?.tecelaria.cottonProcessed ?? 0)), 
        wolvesKilled: mission === 8 ? Math.min(2, guideCurrent.wolvesKilled + Math.max(0, (next.wolvesKilled ?? 0) - (previousGuide?.wolvesKilled ?? 0))) : guideCurrent.wolvesKilled,
        chickensKilled: mission === 9 ? Math.min(3, guideCurrent.chickensKilled + Math.max(0, (next.chickensKilled ?? 0) - (previousGuide?.chickensKilled ?? 0))) : guideCurrent.chickensKilled,
        leatherRefined: guideCurrent.leatherRefined || (mission === 9 && next.tecelaria.hideProcessed > (previousGuide?.tecelaria.hideProcessed ?? 0)), 
        survivedNights: mission === 9 && previousGuide?.dayNight === 'night' && next.dayNight === 'dawn' && !next.dead ? Math.min(5, guideCurrent.survivedNights + 1) : guideCurrent.survivedNights,
      };
      guideCurrent = nextObjectives;
      adventurerGuideObjectivesRef.current = nextObjectives;
      setAdventurerGuideObjectives(nextObjectives);
      const nextMission = getAdventurerGuideMission(nextObjectives);
      const completed = new Set(campProgressRef.current.completedMissions);
      if (mission >= 4 && (nextMission > mission || (mission === 9 && nextObjectives.chickensKilled >= 3 && nextObjectives.leatherRefined && nextObjectives.survivedNights >= 5))) completed.add(mission);
      const nextCampProgress: SavedCampProgress = {
        ...campProgressRef.current,
        completedMissions: [...new Set([...campProgressRef.current.completedMissions, ...completed])].sort((a, b) => a - b),
        objectives: nextObjectives,
      };
      const serializedCampProgress = JSON.stringify(nextCampProgress);
      if (serializedCampProgress !== lastPersistedCampProgress) {
        campProgressRef.current = nextCampProgress;
        lastPersistedCampProgress = serializedCampProgress;
        setCompletedMissions(current => [...new Set([...current, ...nextCampProgress.completedMissions])].sort((a, b) => a - b));
        engineRef.current?.setPermanentCamp({
          bau: nextObjectives.permanentChestBuilt || nextCampProgress.completedMissions.includes(4),
          refinery: nextObjectives.permanentRefineryBuilt || nextCampProgress.completedMissions.includes(6),
          tecelaria: nextObjectives.permanentTecelariaBuilt || nextCampProgress.completedMissions.includes(8),
        });
        const supabase = fibulaSupabase;
        if (supabase) {
          progressWriteQueue = progressWriteQueue.then(async () => {
            const { error } = await supabase.from('fibula_adventurer_progress').upsert({
              user_id: userId,
              completed_missions: nextCampProgress.completedMissions,
              objectives: nextCampProgress.objectives,
            }, { onConflict: 'user_id' });
            if (error) throw error;
          }).catch(error => {
            console.warn('[Guia do Aventureiro] Não foi possível salvar o progresso permanente.', error);
          });
        }
      }
      previousGuideSnapshot = next;
    }, { accountLevel });
    engine.setPermanentCamp({
      bau: campProgressRef.current.objectives.permanentChestBuilt === true || campProgressRef.current.completedMissions.includes(4),
      refinery: campProgressRef.current.objectives.permanentRefineryBuilt === true || campProgressRef.current.completedMissions.includes(6),
      tecelaria: campProgressRef.current.objectives.permanentTecelariaBuilt === true || campProgressRef.current.completedMissions.includes(8),
    });
    const originalEngineStep = engine.step.bind(engine);
    engine.step = (dt: number) => {
      const telemetry = perfTelemetryRef.current;
      if (!telemetry?.recorder || telemetry.stopped) {
        originalEngineStep(dt);
        return;
      }
      const stepStartedAt = performance.now();
      originalEngineStep(dt);
      telemetryStepMs = performance.now() - stepStartedAt;
    };
    engine.onSound = (event) => audioManager.play(event);
    engine.onDiagnostic = (type, seconds) => audioDiagnostics.record('engine', type, 0, seconds);
    engine.onProficiencyEvent = (event) => {
      try {
        proficiencyBuffer.add(userId, event);
      } catch (error) {
        if (proficiencyStorageWarningShown) return;
        proficiencyStorageWarningShown = true;
        console.warn('[Proficiências] Não foi possível persistir os contadores locais.', error);
      }
    };
    engineRef.current = engine;
    engine.setProductionMilestoneProgress({
      refineryStones: campProgressRef.current.objectives.refineryStoneMilestoneProgress,
      tecelariaCotton: campProgressRef.current.objectives.tecelariaCottonMilestoneProgress,
      tecelariaHide: campProgressRef.current.objectives.tecelariaHideMilestoneProgress,
    });
    // Carrega o total da carroça sem atrasar a partida; falhas remotas usam o total local.
    void (async () => {
      const serverTotals: Partial<Record<import('./game/engine').ProficiencyKey, number>> = {};
      const serverBaselines: Partial<Record<import('./game/engine').ProficiencyKey, ProficiencyProgressionBaseline>> = {};
      try {
        if (fibulaSupabase) {
          const { data, error } = await fibulaSupabase
            .from('fibula_proficiencies')
            .select('proficiency_key,counter,progression_preserved_level,progression_baseline_counter')
            .eq('user_id', userId);
          if (error) throw error;
          for (const row of data ?? []) {
            const candidate = row as {
              proficiency_key?: unknown;
              counter?: unknown;
              progression_preserved_level?: unknown;
              progression_baseline_counter?: unknown;
            };
            const total = typeof candidate.counter === 'number'
              ? candidate.counter
              : typeof candidate.counter === 'string' ? Number(candidate.counter) : NaN;
            const preservedLevel = typeof candidate.progression_preserved_level === 'number'
              ? candidate.progression_preserved_level
              : typeof candidate.progression_preserved_level === 'string'
                ? Number(candidate.progression_preserved_level) : NaN;
            const baselineCounter = typeof candidate.progression_baseline_counter === 'number'
              ? candidate.progression_baseline_counter
              : typeof candidate.progression_baseline_counter === 'string'
                ? Number(candidate.progression_baseline_counter) : NaN;
            if (!isProficiencyKey(candidate.proficiency_key) || !Number.isSafeInteger(total) || total < 0) continue;
            serverTotals[candidate.proficiency_key] = total;
            if (Number.isSafeInteger(preservedLevel) && preservedLevel >= 0
              && Number.isSafeInteger(baselineCounter) && baselineCounter >= 0) {
              serverBaselines[candidate.proficiency_key] = { preservedLevel, baselineCounter };
            }
          }
        }
      } catch {
        // Leitura remota é best-effort; os contadores locais ainda podem inicializar o nível.
      }
      try {
        const progress = await readProficiencyProgress(userId, serverTotals);
        const localBaselines = await readLocalProficiencyProgressionBaselines(userId);
        for (const [key, localBaseline] of Object.entries(localBaselines) as [
          import('./game/engine').ProficiencyKey,
          ProficiencyProgressionBaseline,
        ][]) {
          const serverBaseline = serverBaselines[key];
          if (!serverBaseline || localBaseline.preservedLevel > serverBaseline.preservedLevel) {
            serverBaselines[key] = localBaseline;
          }
        }
        if (!engineActive || engineRef.current !== engine || engine.state.dead) return;
        for (const key of [
          'espada', 'arco', 'cajado', 'bastao_natureza', 'golpes_recebidos',
          'machado_madeira', 'picareta', 'faca_esfolar', 'vara_pesca', 'foice_mao', 'carroca_distancia',
        ] as const) {
          engine.setProficiencyTotal(key, progress[key] ?? 0, serverBaselines[key]);
        }
      } catch {
        // Falha local também é best-effort: o motor permanece no nível 0.
      }
    })();
    const pendingCloudInventory = pendingCloudHouseInventoryRef.current;
    if (pendingCloudInventory !== null) {
      guardHouseServerSnapshot(JSON.stringify(pendingCloudInventory));
      engine.setHouseInventory(pendingCloudInventory);
      pendingCloudHouseInventoryRef.current = null;
    }
    let frame = 0;
    let previousRenderRafTimestamp = 0;
    const adaptiveRenderScale = createAdaptiveRenderScaleController();
    // Reutiliza a fila de profundidade entre quadros para evitar alocar um array por frame.
    const worldDrawables: Array<{ depth: number; draw: () => void }> = [];
    // O terreno estático é preparado uma vez antes de liberar o início da partida.
    const terrainScale = 0.5;
    const terrainCanvas = document.createElement('canvas');
    terrainCanvas.width = Math.ceil(engine.world * terrainScale);
    terrainCanvas.height = Math.ceil(engine.world * terrainScale);
    const terrainCtx = terrainCanvas.getContext('2d');
    const grassTile = createGrassTile();
    if (terrainCtx) {
      terrainCtx.scale(terrainScale, terrainScale);
      try {
        const grassPattern = terrainCtx.createPattern(grassTile, 'repeat');
        terrainCtx.fillStyle = grassPattern ?? '#557a43';
        terrainCtx.fillRect(0, 0, engine.world, engine.world);
        drawGrassTerrainDetails(terrainCtx, engine.world, engine.state.lake);
      } catch {
        terrainCtx.setTransform(terrainScale, 0, 0, terrainScale, 0, 0);
        terrainCtx.fillStyle = '#557a43';
        terrainCtx.fillRect(0, 0, engine.world, engine.world);
      }
    }
    const overlay = document.createElement('canvas');
    const octx = overlay.getContext('2d');
    const fogTexture = document.createElement('canvas');
    const fogTextureCtx = fogTexture.getContext('2d');
    let fogTextureKey = '';
    const vignetteTexture = document.createElement('canvas');
    const vignetteTextureCtx = vignetteTexture.getContext('2d');
    let vignetteTextureKey = '';
    const overlayScale = 0.0625;
    const render = (rafNow: number) => {
      if (engine.isPaused) { frame = requestAnimationFrame(render); return; }
      const frameDeltaMs = previousRenderRafTimestamp > 0 ? rafNow - previousRenderRafTimestamp : 0;
      previousRenderRafTimestamp = rafNow;
      const adaptiveScale = adaptiveRenderScale.update(frameDeltaMs);
      const s = engine.state;
      if (audioDiagnostics.enabled) audioDiagnostics.recordFrame(rafNow, s.elapsed);
      const telemetry = perfTelemetryRef.current;
      let telemetryRecorder: ReturnType<typeof createPerfRecorder> | null = null;
      let telemetryFrameStart = 0;
      let telemetryFrameMs = 0;
      let telemetryDrawablesMs = 0;
      let telemetryOverlayMs = 0;
      if (gameStartedRef.current && telemetry?.enabled && !telemetry.stopped) {
        try {
          const events = telemetry.scheduler.update(s.elapsed, s.dayNight, s.nightNumber, s.phaseElapsed);
          processPerfTelemetryEvents(telemetry, events);
          if (telemetry.recorder && performance.now() - telemetry.windowStartedAt >= 60_000) {
            processPerfTelemetryEvents(telemetry, telemetry.scheduler.close());
          }
          if (s.dead) finishPerfTelemetry(engine);
          if (telemetry.recorder && !telemetry.stopped) {
            telemetryRecorder = telemetry.recorder;
            telemetryFrameStart = performance.now();
            telemetryFrameMs = telemetry.lastRafTimestamp > 0 ? Math.max(0, rafNow - telemetry.lastRafTimestamp) : 0;
            telemetry.lastRafTimestamp = rafNow;
          }
        } catch {
          stopPerfTelemetry(telemetry);
        }
      }
      const w = canvas.clientWidth, h = canvas.clientHeight;
      // Limita o buffer interno sem alterar o tamanho visual nem a câmera.
      const { bufferDpr: baseDpr } = computeRenderBudget({ cssW: w, cssH: h, dpr: window.devicePixelRatio || 1 });
      const dpr = baseDpr * adaptiveScale;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      if (topCanvas && (topCanvas.width !== canvas.width || topCanvas.height !== canvas.height)) {
        topCanvas.width = canvas.width;
        topCanvas.height = canvas.height;
      }
      topCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#121b21'; ctx.fillRect(0, 0, w, h);
      // O Canvas lê o estado mutável do motor a cada frame, sem render React por quadro.
      const scale = (s.cameraFull ? Math.min(w, h) / (engine.world + 80) : Math.min(w / 950, h / 680, 1.45)) * zoomRef.current;
      const viewW = w / scale, viewH = h / scale;
      const left = s.cameraFull
        ? engine.world / 2 - viewW / 2
        : viewW >= engine.world
          ? (engine.world - viewW) / 2
          : Math.max(0, Math.min(s.player.x - viewW / 2, engine.world - viewW));
      const top = s.cameraFull
        ? engine.world / 2 - viewH / 2
        : viewH >= engine.world
          ? (engine.world - viewH) / 2
          : Math.max(0, Math.min(s.player.y - viewH / 2, engine.world - viewH));
      cameraTransformRef.current = { scale, left, top };
      ctx.save(); ctx.scale(scale, scale); ctx.translate(-left, -top);
      ctx.drawImage(terrainCanvas, 0, 0, engine.world, engine.world);
      drawLake(ctx, s.lake, s.elapsed, left, top, viewW, viewH);
      ctx.strokeStyle = '#91a99a'; ctx.lineWidth = CONFIG.map.wall; ctx.strokeRect(CONFIG.map.wall / 2, CONFIG.map.wall / 2, engine.world - CONFIG.map.wall, engine.world - CONFIG.map.wall);
      if (s.showRange && !s.cameraFull) {
        ctx.save();
        ctx.beginPath(); ctx.arc(s.player.x, s.player.y, CONFIG.weapons[s.weapon].range, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(135,205,179,0.045)'; ctx.fill(); ctx.strokeStyle = 'rgba(135,205,179,0.24)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      }
      // Mesma fonte de escuridão usada pelo NightLayer: noite plena ou transição do amanhecer.
      const transition = CONFIG.dayNight.transitionDuration;
      const darkness = s.dayNight === 'night'
        ? 1
        : Math.max(0, Math.min(1, (s.phaseElapsed - (CONFIG.dayNight.dayDuration - transition)) / transition));
      const orbRadius = CONFIG.xp.radius * CONFIG.orbs.orbVisualScale;
      // Recalcula os 40 orbes próximos em intervalos curtos; a animação do halo continua por frame.
      if (darkness > 0) {
        const playerDx = s.player.x - lastOrbGlowCandidatePlayerX;
        const playerDy = s.player.y - lastOrbGlowCandidatePlayerY;
        const playerMoved = playerDx * playerDx + playerDy * playerDy >= ORB_GLOW_PLAYER_REFRESH_DISTANCE_SQUARED;
        const elapsedReset = s.elapsed < lastOrbGlowCandidateRefresh;
        const shouldRefreshCandidates = elapsedReset
          || s.elapsed - lastOrbGlowCandidateRefresh >= ORB_GLOW_CANDIDATE_REFRESH_SECONDS
          || playerMoved
          || s.xpOrbs.length !== lastOrbGlowCandidateCount;
        if (shouldRefreshCandidates) {
          for (const candidate of nearestOrbGlowCandidates) {
            candidate.orb = null;
            candidate.distanceSquared = Infinity;
          }
          for (const orb of s.xpOrbs) {
            const dx = orb.x - s.player.x;
            const dy = orb.y - s.player.y;
            const distanceSquared = dx * dx + dy * dy;
            let insertAt = -1;
            for (let index = 0; index < nearestOrbGlowCandidates.length; index++) {
              if (distanceSquared < nearestOrbGlowCandidates[index].distanceSquared) { insertAt = index; break; }
            }
            if (insertAt >= 0) {
              for (let index = nearestOrbGlowCandidates.length - 1; index > insertAt; index--) {
                nearestOrbGlowCandidates[index].orb = nearestOrbGlowCandidates[index - 1].orb;
                nearestOrbGlowCandidates[index].distanceSquared = nearestOrbGlowCandidates[index - 1].distanceSquared;
              }
              nearestOrbGlowCandidates[insertAt].orb = orb;
              nearestOrbGlowCandidates[insertAt].distanceSquared = distanceSquared;
            }
          }
          lastOrbGlowCandidateRefresh = s.elapsed;
          lastOrbGlowCandidatePlayerX = s.player.x;
          lastOrbGlowCandidatePlayerY = s.player.y;
          lastOrbGlowCandidateCount = s.xpOrbs.length;
        }
        for (const candidate of nearestOrbGlowCandidates) {
          const orb = candidate.orb;
          if (orb) drawOrbNightGlow(ctx, orb.kind, orb.x, orb.y, orbRadius, darkness);
        }
      }
      // Efeitos de chão/voo ficam em camada própria; entidades sólidas usam ordenação por profundidade Y.
      for (const orb of s.xpOrbs) {
        const frame = Math.floor(((s.elapsed * 1000 + orb.id * 137) % 900) / 300);
        drawOrbTrail(ctx, orb, orbRadius);
        drawOrbSprite(ctx, orb.kind, orb.x, orb.y, orbRadius, frame);
      }
      for (const effect of s.explosions) {
        const progress = effect.age / effect.duration;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.strokeStyle = effect.color ?? '#c8a8ff'; ctx.lineWidth = 3;
        const effectRadius = (effect.radius ?? CONFIG.mageExplosion.radius) * (0.75 + progress * 0.25);
        ctx.beginPath();
        if (effect.arc !== undefined) {
          ctx.arc(effect.x, effect.y, effectRadius, (effect.angle ?? 0) - effect.arc / 2, (effect.angle ?? 0) + effect.arc / 2);
        } else {
          ctx.arc(effect.x, effect.y, effectRadius, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.restore();
      }
      for (const shot of s.shots) {
        ctx.save(); ctx.translate(shot.x, shot.y); ctx.rotate(Math.atan2(shot.vy, shot.vx));
        if (shot.kind === 'arrow') drawArrowShot(ctx, CONFIG.player.radius);
        else { ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fillStyle = s.classId === 'druida' ? '#65e65d' : '#a98cff'; ctx.fill(); if (s.classId === 'druida') { ctx.strokeStyle = '#c6ffad'; ctx.lineWidth = 2; ctx.stroke(); } }
        ctx.restore();
      }
      const manualAim = landscapeModeRef.current && s.dayNight === 'night' ? engine.getAimInput() : null;
      const range = CONFIG.weapons[s.weapon].range;
      const rangeSquared = range * range;
      let aimTarget: typeof s.enemies[number] | undefined;
      let closestDistanceSquared = rangeSquared;
      for (const enemy of s.enemies) {
        const dx = enemy.x - s.player.x;
        const dy = enemy.y - s.player.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared <= rangeSquared && (!aimTarget || distanceSquared < closestDistanceSquared)) {
          aimTarget = enemy;
          closestDistanceSquared = distanceSquared;
        }
      }
      if (s.player.facingX < -0.35) floatingWeaponSide = 1;
      else if (s.player.facingX > 0.35) floatingWeaponSide = -1;
      const bowGripX = s.player.x + floatingWeaponSide * CONFIG.player.auraRadius;
      const bowGripY = s.player.y - CONFIG.player.radius * 0.1;
      const aimAngle = manualAim
        ? Math.atan2(manualAim.y, manualAim.x)
        : aimTarget
          ? s.weapon === 'arco'
            ? Math.atan2(aimTarget.y - bowGripY, aimTarget.x - bowGripX)
            : Math.atan2(aimTarget.y - s.player.y, aimTarget.x - s.player.x)
          : s.player.facingX < -0.35 ? Math.PI : 0;
      const playerScreenX = (s.player.x - left) * scale;
      const playerScreenY = (s.player.y - top) * scale;
      nightLayerRef.current?.update({
        playerScreenX,
        playerScreenY,
        width: w,
        height: h,
        scale,
        fogPresetId: nightFogPresetIdRef.current,
        darkness: nightLayerCanvasModeRef.current || !nightLayerEnabledRef.current ? 0 : darkness,
      });
      const dialInput = engine.getDayNightDialInput();
      const dialState = computeDayNightDial(dialInput, {
        dayDuration: CONFIG.dayNight.dayDuration,
        nightSpawnDuration: CONFIG.dayNight.nightSpawnDuration,
        transitionDuration: CONFIG.dayNight.transitionDuration,
        holdProgress: 0.5,
      });
      dayNightDialRef.current?.update({
        ...dialState,
        dayNumber: Math.max(0, s.nightNumber - (dialInput.phase === 'night' ? 1 : 0)),
      });
      // Mantém 25% do brilho durante o dia e sobe suavemente até 100% com a escuridão.
      const fireGlowFactor = 0.25 + 0.75 * darkness;
      worldDrawables.length = 0;
      if (s.classId === 'druida') {
        s.healingOrbs.forEach((_, index) => {
          const angle = s.elapsed * 1.4 + index * (Math.PI * 2 / Math.max(1, s.healingOrbs.length));
          const orbitRadius = CONFIG.player.radius * (30 / 18);
          const ox = s.player.x + Math.cos(angle) * orbitRadius;
          const oy = s.player.y + Math.sin(angle) * orbitRadius;
          const playerDepth = s.player.y + ladinoFeetY(CONFIG.player.radius) - CONFIG.player.radius * 0.1;
          const orbDepth = Math.sin(angle) >= 0 ? playerDepth + 1 : s.player.y - CONFIG.player.radius;
          worldDrawables.push({ depth: orbDepth, draw: () => {
            ctx.save(); ctx.shadowColor = '#8dff9c'; ctx.shadowBlur = 12;
            ctx.beginPath(); ctx.arc(ox, oy, 5, 0, Math.PI * 2); ctx.fillStyle = '#9bff9b'; ctx.fill();
            ctx.strokeStyle = '#e3ffe0'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
          }});
        });
      }
      for (const flag of flagsRef.current) {
        if (!flag.attachedToCart) worldDrawables.push({ depth: flag.y + 15, draw: () => drawFlag(ctx, flag.x, flag.y, flag.color, s.elapsed) });
        else worldDrawables.push({ depth: s.cart.y + 15, draw: () => {
          const flagY = s.cart.y - 34;
          drawFlag(ctx, s.cart.x, flagY, flag.color, s.elapsed);
        } });
      }
      if (s.campfire && isWorldRectVisible(s.campfire.x, s.campfire.y, CONFIG.campfire.buildRadius + 40, left, top, viewW, viewH)) {
        if (campMenuOpenRef.current && (!s.house.built || !s.refinery.built || !s.tecelaria.built) && !s.tecelaria.built) {
          const slot = CONFIG.campLayout.tecelaria;
          worldDrawables.push({ depth: s.campfire.y + slot.dy + 12, draw: () => drawCampSlotGhost(ctx, s.campfire!.x + slot.dx, s.campfire!.y + slot.dy, 'Tecelaria', 42) });
        }
        if (campMenuOpenRef.current && (!s.house.built || !s.refinery.built || !s.tecelaria.built) && !s.refinery.built) {
          const slot = CONFIG.campLayout.refinery;
          worldDrawables.push({ depth: s.campfire.y + slot.dy + 12, draw: () => drawCampSlotGhost(ctx, s.campfire!.x + slot.dx, s.campfire!.y + slot.dy, 'Refinaria', 38) });
        }
        if (campMenuOpenRef.current && (!s.house.built || !s.refinery.built || !s.tecelaria.built) && !s.house.built) {
          const slot = CONFIG.campLayout.bau;
          worldDrawables.push({ depth: s.campfire.y + slot.dy + 12, draw: () => drawCampSlotGhost(ctx, s.campfire!.x + slot.dx, s.campfire!.y + slot.dy, 'Baú', 38) });
        }
        if (campMenuOpenRef.current && (!s.house.built || !s.refinery.built || !s.tecelaria.built)) worldDrawables.push({ depth: s.campfire.y + 10, draw: () => drawCampfireRange(ctx, s.campfire!) });
        worldDrawables.push({ depth: s.campfire.y + 12, draw: () => drawCampfire(ctx, s.campfire!, s.elapsed, s.campfireProduction ? Math.min(1, fireGlowFactor + 0.25) : fireGlowFactor) });
      }
      if (s.house.built && isWorldRectVisible(s.house.x, s.house.y, 300, left, top, viewW, viewH)) worldDrawables.push({ depth: s.house.y + 28, draw: () => drawCampChest(ctx, s.house) });
      if (s.refinery.built && isWorldRectVisible(s.refinery.x, s.refinery.y, 300, left, top, viewW, viewH)) worldDrawables.push({ depth: s.refinery.y + 28, draw: () => drawRefinery(ctx, s.refinery, s.elapsed, fireGlowFactor) });
      if (s.tecelaria.built && isWorldRectVisible(s.tecelaria.x, s.tecelaria.y, 300, left, top, viewW, viewH)) worldDrawables.push({ depth: s.tecelaria.y + 28, draw: () => drawTecelaria(ctx, s.tecelaria) });
      if (isWorldRectVisible(s.cart.x, s.cart.y, 300, left, top, viewW, viewH)) worldDrawables.push({ depth: s.cart.y + 14, draw: () => {
        const playerGround = playerFeet(s.player);
        drawCart(ctx, s.cart, Math.hypot(playerGround.x - s.cart.x, playerGround.y - s.cart.y) <= CONFIG.cart.interactRadius, s.elapsed, false, s.cart.wheelPhase);
      }});
      for (const plant of s.cottonPlants) {
        if (!isWorldRectVisible(plant.x, plant.y, 90, left, top, viewW, viewH)) continue;
        const scale = 1.2;
        worldDrawables.push({ depth: plant.y + 13 * scale, draw: () => {
          drawResourceRarityAura(ctx, plant.x, plant.y + 12, plant.size === 'large' ? 42 : plant.size === 'medium' ? 34 : 26, plant.rarity);
          drawResourceSprite(ctx, `cotton:${plant.size}`, plant.x, plant.y, COTTON_SPRITE_BOUNDS, (spriteCtx) => {
            const ctx = spriteCtx;
            ctx.save(); ctx.scale(scale * 0.9, scale * 1.15);
          ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0, 12, 18, 7, 0, 0, Math.PI * 2); ctx.fill();

          // Algodoeiro baixo: galhos lenhosos e secos, não uma planta verde.
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.strokeStyle = '#765038'; ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 12); ctx.lineTo(0, 2); ctx.lineTo(-2, -6); ctx.lineTo(-7, -13);
          ctx.moveTo(-2, -5); ctx.lineTo(6, -11); ctx.lineTo(9, -17);
          ctx.moveTo(-1, 1); ctx.lineTo(-10, -5); ctx.lineTo(-13, -11);
          ctx.moveTo(0, 3); ctx.lineTo(10, 0); ctx.lineTo(14, -6);
          ctx.stroke();

          // Folhas pequenas e queimadas, em tons de palha, ocre e marrom.
          const dryLeaf = (x: number, y: number, angle: number, color: string) => {
            ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
            ctx.fillStyle = color; ctx.strokeStyle = '#76543a'; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(-1, 0); ctx.quadraticCurveTo(-5, -5, -1, -9);
            ctx.lineTo(1, -4); ctx.lineTo(2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.restore();
          };
          dryLeaf(-5, -10, -0.65, '#9b7549');
          dryLeaf(-10, -5, -1.1, '#b18a58');
          dryLeaf(5, -10, 0.7, '#a27a4d');
          dryLeaf(10, -1, 0.9, '#8d6945');
          dryLeaf(-2, -3, -0.35, '#b08a5c');

          // Capulhos brancos e macios nas pontas dos galhos.
          const boll = (x: number, y: number, size: number) => {
            ctx.save(); ctx.translate(x, y);
            ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#d8d0c1'; ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(-size * 0.42, 0, size * 0.48, 0, Math.PI * 2);
            ctx.arc(0, -size * 0.28, size * 0.55, 0, Math.PI * 2);
            ctx.arc(size * 0.42, 0, size * 0.46, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.beginPath(); ctx.arc(-size * 0.1, -size * 0.42, size * 0.2, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          };
          const bollCount = plant.size === 'small' ? 2 : plant.size === 'medium' ? 4 : 6;
          const bolls = [[-7, -14], [9, -18], [-13, -12], [14, -7], [0, -7], [-3, -21]] as const;
          for (let i = 0; i < bollCount; i++) {
            const [bx, by] = bolls[i];
            boll(bx, by, plant.size === 'small' ? 4.5 : plant.size === 'medium' ? 4.6 : 4.8);
          }
          ctx.restore();
          });
        }});
      }
      for (const plant of s.vegetablePlants) {
        if (!isWorldRectVisible(plant.x, plant.y, 90, left, top, viewW, viewH)) continue;
        // O crescimento aumenta um pouco o porte, mas principalmente a quantidade de partes da planta.
        const sizeScale = plant.kind === 'tomato'
          ? (plant.size === 'small' ? 0.78 : plant.size === 'medium' ? 1 : 1.22)
          : plant.kind === 'herbs'
            ? 1
            : (plant.size === 'small' ? 0.9 : plant.size === 'medium' ? 1 : 1.1);
        const cabbageScale = plant.kind === 'cabbage' ? 0.7 : 1;
        const scaleX = (plant.kind === 'herbs'
          ? 1.2 * 0.9 * (plant.size === 'small' ? 0.92 : plant.size === 'medium' ? 1.18 : 1.48)
          : 1.2 * 0.9 * sizeScale) * cabbageScale;
        const scaleY = (plant.kind === 'herbs'
          ? 1.2 * 1.15 * (plant.size === 'small' ? 0.82 : plant.size === 'medium' ? 0.9 : 0.98)
          : 1.2 * 1.15 * sizeScale) * cabbageScale;
        const isSmall = plant.size === 'small';
        const isLarge = plant.size === 'large';
        worldDrawables.push({ depth: plant.y + 13 * 1.2 * sizeScale, draw: () => {
          drawResourceRarityAura(ctx, plant.x, plant.y + 12, plant.size === 'large' ? 42 : plant.size === 'medium' ? 34 : 26, plant.rarity);
          drawResourceSprite(ctx, `vegetable:${plant.kind}:${plant.size}`, plant.x, plant.y, VEGETABLE_SPRITE_BOUNDS, (spriteCtx) => {
            const ctx = spriteCtx;
            ctx.save(); ctx.scale(scaleX, scaleY);
          ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0, 12, 17 * sizeScale * cabbageScale, 6 * sizeScale * cabbageScale, 0, 0, Math.PI * 2); ctx.fill();
          // Pequeno montinho de terra integrado à base, sobre a sombra de contato existente.
          ctx.fillStyle = 'rgba(92, 69, 39, 0.22)';
          ctx.beginPath(); ctx.ellipse(0, 11.5, plant.kind === 'cabbage' ? 14 : 10, 2.2, 0, 0, Math.PI * 2); ctx.fill();
          if (plant.kind === 'tomato') {
            // Tomateiro em camadas: folhagem posterior fria, hastes e folhas frontais iluminadas.
            const leaf = (x: number, y: number, angle: number, scale: number, front: boolean) => {
              ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
              const dark = front ? '#397d3d' : '#285d35';
              const mid = front ? '#579b48' : '#356f3b';
              const lit = front ? '#a8ce68' : '#729d4c';
              ctx.beginPath();
              ctx.moveTo(0, 0); ctx.lineTo(-3.2, -3.2); ctx.lineTo(-5.2, -7.2);
              ctx.lineTo(-3.3, -10.1); ctx.lineTo(-1.1, -8.7); ctx.lineTo(0.8, -13.2);
              ctx.lineTo(2.3, -9.1); ctx.lineTo(5.1, -8.1); ctx.lineTo(4.1, -4.1);
              ctx.lineTo(1.2, -1.2); ctx.closePath();
              ctx.fillStyle = dark; ctx.fill();
              ctx.strokeStyle = '#285b32'; ctx.lineWidth = 0.55; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0, -1); ctx.quadraticCurveTo(-0.8, -6, 0.8, -12);
              ctx.strokeStyle = mid; ctx.lineWidth = 0.85; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(-0.3, -3); ctx.lineTo(-3.4, -6.8); ctx.moveTo(0.2, -5); ctx.lineTo(3.5, -7.2);
              ctx.strokeStyle = lit; ctx.lineWidth = 0.48; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(-1.5, -8.8); ctx.lineTo(-0.5, -11.2); ctx.strokeStyle = 'rgba(208,235,145,.48)'; ctx.lineWidth = 0.7; ctx.stroke();
              ctx.restore();
            };
            // Estaca discreta atrás da planta e caule curvo com nós.
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#765333'; ctx.lineWidth = 1.45;
            ctx.beginPath(); ctx.moveTo(5, 12); ctx.lineTo(4, -24); ctx.stroke();
            ctx.strokeStyle = '#b58a55'; ctx.lineWidth = 0.45;
            ctx.beginPath(); ctx.moveTo(3.7, 8); ctx.lineTo(2.9, -20); ctx.stroke();
            ctx.strokeStyle = '#285f35'; ctx.lineWidth = 4.2;
            ctx.beginPath(); ctx.moveTo(-1, 12); ctx.quadraticCurveTo(1.4, 1, -0.7, -10); ctx.quadraticCurveTo(-1.2, -18, 1, -26); ctx.stroke();
            ctx.strokeStyle = '#78a94b'; ctx.lineWidth = 1.25;
            ctx.beginPath(); ctx.moveTo(-1.8, 9); ctx.quadraticCurveTo(0.4, 0, -0.2, -10); ctx.quadraticCurveTo(-0.4, -18, 1.2, -24); ctx.stroke();
            for (const [x,y] of [[-0.2,-4],[0.2,-13],[0.7,-21]] as const) {
              ctx.fillStyle = '#9bc45b'; ctx.beginPath(); ctx.ellipse(x,y,1.15,0.75,-0.25,0,Math.PI*2); ctx.fill();
            }
            const leafSpecs = [
              [-7,-8,-1.18,0.92,false],[7,-12,1.12,0.94,false],[-12,-3,-1.48,0.92,false],[12,-7,1.42,0.9,false],
              [-5,-18,-0.82,1.02,false],[6,-21,0.78,0.98,false],[-15,2,-1.55,0.78,true],[14,-1,1.5,0.8,true],
              [-4,-25,-0.25,0.82,true],[4,-4,0.28,0.82,true],[-9,-15,-1.1,0.86,true],[10,-17,1.05,0.86,true],
            ] as const;
            const leafCount = isSmall ? 5 : isLarge ? 9 : 7;
            for (let i = 0; i < leafCount; i++) {
              const [x,y,angle,scale,front] = leafSpecs[i];
              if (!front) leaf(x,y,angle,scale,false);
            }
            for (let i = 0; i < leafCount; i++) {
              const [x,y,angle,scale,front] = leafSpecs[i];
              if (front) leaf(x,y,angle,scale,true);
            }
            // Frutos mantêm a contagem por porte; volume por gradiente, cálice e brilho.
            const fruits = isSmall
              ? [[-7,-7],[8,-12]] as const
              : isLarge
                ? [[-12,-5],[9,-11],[-1,-21],[14,-1],[-8,-17]] as const
                : [[-9,-6],[8,-12],[0,-20],[13,-1]] as const;
            for (let i = 0; i < fruits.length; i++) {
              const [x,y] = fruits[i]; const r = isSmall ? 4.7 : 5;
              const green = isSmall && i === 1;
              const orange = !isLarge && i === fruits.length - 1;
              const grad = ctx.createRadialGradient(x-r*0.38,y-r*0.48,0.5,x,y,r*1.25);
              grad.addColorStop((0), green ? '#b8c95b' : orange ? '#f28b3b' : '#ff7650');
              grad.addColorStop(0.42, green ? '#729b3b' : orange ? '#dc552c' : '#df382e');
              grad.addColorStop(1, green ? '#3e682e' : '#84231f');
              ctx.fillStyle = grad; ctx.strokeStyle = '#762b25'; ctx.lineWidth = 0.65;
              ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
              ctx.fillStyle = 'rgba(255,245,210,.9)'; ctx.beginPath(); ctx.arc(x-r*0.34,y-r*0.38,0.95,0,Math.PI*2); ctx.fill();
              ctx.fillStyle = '#477f36'; ctx.strokeStyle = '#2d5c30'; ctx.lineWidth = 0.5;
              ctx.beginPath(); ctx.moveTo(x,y-r+1); ctx.lineTo(x-2.4,y-r-1.5); ctx.lineTo(x-1.1,y-r+0.2);
              ctx.lineTo(x+1.2,y-r-2); ctx.lineTo(x+1.1,y-r+0.2); ctx.lineTo(x+3,y-r-1);
              ctx.lineTo(x+1.8,y-r+1); ctx.closePath(); ctx.fill(); ctx.stroke();
            }
          } else if (plant.kind === 'cabbage') {
            // Folhas externas abertas formam a saia; as camadas internas fecham a cabeça.
            const headScale = isSmall ? 0.82 : isLarge ? 1.2 : 1;
            const drawLeaf = (x:number,y:number,angle:number,sx:number,sy:number,fill:string,edge:string,vein:string,front:boolean) => {
              ctx.save(); ctx.translate(x*headScale,y*headScale); ctx.rotate(angle);
              ctx.scale(sx*headScale,sy*headScale);
              ctx.beginPath(); ctx.moveTo(0,8);
              ctx.bezierCurveTo(-13,7,-21,-3,-16,-13);
              ctx.bezierCurveTo(-13,-20,-6,-23,-1,-18);
              ctx.bezierCurveTo(7,-25,18,-16,17,-7);
              ctx.bezierCurveTo(17,1,9,7,0,8); ctx.closePath();
              const g=ctx.createLinearGradient(-12,-17,12,7);
              g.addColorStop(0,fill); g.addColorStop(0.58,front ? '#559346' : '#356d38'); g.addColorStop(1,edge);
              ctx.fillStyle=g; ctx.fill(); ctx.strokeStyle='#2d6335'; ctx.lineWidth=0.75; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0,7); ctx.bezierCurveTo(-1,-1,-4,-10,-8,-18);
              ctx.strokeStyle=vein; ctx.lineWidth=1.35; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(-2,-4); ctx.lineTo(-10,-8); ctx.moveTo(-3,-9); ctx.lineTo(-9,-14);
              ctx.moveTo(1,-5); ctx.lineTo(9,-10); ctx.moveTo(0,-10); ctx.lineTo(7,-16);
              ctx.strokeStyle=front ? 'rgba(174,211,119,.7)' : 'rgba(119,164,87,.5)'; ctx.lineWidth=0.55; ctx.stroke();
              ctx.restore();
            };
            const outer = [
              [-13,7,-1.08,1.08,.82,'#427f3b','#244f30','#6c9d4c',false],
              [13,7,1.08,1.08,.84,'#3d7938','#224d2e','#67984a',false],
              [-18,3,-1.48,.9,.76,'#508b40','#285d32','#7bab51',false],
              [18,4,1.45,.92,.78,'#397438','#204a2c','#659548',false],
              [-8,4,-.62,.96,.8,'#579447','#2c6335','#8db95b',true],
              [9,4,.66,.98,.8,'#4d8b40','#285d31','#8ab65a',true],
            ] as const;
            const count = isSmall ? 4 : isLarge ? 6 : 5;
            for(let i=0;i<count;i++){const q=outer[i];drawLeaf(q[0],q[1],q[2],q[3],q[4],q[5],q[6],q[7],q[8]);}
            // Casca concêntrica: folhas parcialmente sobrepostas, progressivamente mais claras.
            drawLeaf(-6,-5,-.58,.82,.83,'#639e48','#356d37','#8fbd61',false);
            drawLeaf(6,-5,.58,.84,.84,'#6ba64c','#39743a','#9bc96b',false);
            drawLeaf(-3,-10,-.25,.72,.76,'#80b956','#4b853e','#b2d77a',true);
            drawLeaf(4,-11,.3,.72,.78,'#8ac15d','#528d42','#c2df8b',true);
            drawLeaf(0,-15,0,.67,.72,'#a0ce70','#609a49','#d1e89a',true);
            // Reflexo alto-esquerdo delicado no miolo.
            const shine=ctx.createRadialGradient(-5*headScale,-18*headScale,0,0,-12*headScale,12*headScale);
            shine.addColorStop(0,'rgba(232,249,184,.48)'); shine.addColorStop(1,'rgba(232,249,184,0)');
            ctx.fillStyle=shine;ctx.beginPath();ctx.ellipse(-2*headScale,-13*headScale,8*headScale,5*headScale,-.35,0,Math.PI*2);ctx.fill();
          } else {
            // Touceira compacta: hastes partem do mesmo colo, em leque e em duas profundidades.
            const stemCount = isSmall ? 6 : isLarge ? 9 : 7;
            const greens = [
              ['#356b37','#77a84d','#a9cf6c'],['#407c3c','#8ab955','#c0dc7d'],
              ['#2d6033','#6f9f47','#9ec464'],['#477f3d','#94bd5b','#c8df87'],
            ] as const;
            const stem = (i:number,front:boolean) => {
              const angle = -1.28 + (i/(stemCount-1))*2.56 + Math.sin(i*2.4)*0.09;
              const reach = (isSmall?8.5:isLarge?14:11) * (0.84 + (i%3)*0.08);
              const dx=Math.sin(angle)*reach;
              const tipY=-(isSmall?13:isLarge?21:17) * (0.82 + (i%4)*0.07);
              const ox=(i%3-1)*0.65;
              const palette=greens[(i*3+1)%greens.length];
              const dark=front?palette[0]:'#244f2e';
              const mid=front?palette[1]:'#477b3b';
              const light=front?palette[2]:'#82aa50';
              ctx.strokeStyle=dark;ctx.lineWidth=front?1.35:1.15;ctx.lineCap='round';
              ctx.beginPath();ctx.moveTo(ox,11);ctx.quadraticCurveTo(ox+dx*.5,tipY*.52,ox+dx,tipY);ctx.stroke();
              ctx.strokeStyle=light;ctx.lineWidth=.45;ctx.beginPath();ctx.moveTo(ox-.35,9);ctx.quadraticCurveTo(ox+dx*.48-.4,tipY*.5,ox+dx-.35,tipY+1);ctx.stroke();
              // Folíolos pareados ao longo da haste.
              for(let j=0;j<3;j++){
                const t=.32+j*.23;const px=ox+dx*t;const py=11+(tipY-11)*t;
                for(const side of [-1,1]){
                  const len=(isSmall?4.1:isLarge?5.3:4.7)*(1-j*.12);
                  const lx=px+side*(2.1+j*.35);const ly=py-1.1;
                  ctx.save();ctx.translate(lx,ly);ctx.rotate(side*(.45+j*.12)+angle*.16);
                  ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(side*2.2,-len*.5,side*1.2,-len);
                  ctx.quadraticCurveTo(-side*2.1,-len*.76,0,0);ctx.closePath();
                  ctx.fillStyle=mid;ctx.fill();ctx.strokeStyle='#2d6033';ctx.lineWidth=.42;ctx.stroke();
                  ctx.beginPath();ctx.moveTo(0,-.4);ctx.lineTo(side*.9,-len*.82);ctx.strokeStyle=light;ctx.lineWidth=.48;ctx.stroke();
                  ctx.restore();
                }
              }
            };
            // Fundo primeiro, depois as hastes frontais mais claras.
            for(let i=0;i<stemCount;i++) if(i%2===0) stem(i,false);
            for(let i=0;i<stemCount;i++) if(i%2===1) stem(i,true);
            if(!isSmall){
              const flowers=isLarge?[[ -5,-17],[7,-19],[1,-23]] as const:[[4,-17]] as const;
              for(const [x,y] of flowers){
                ctx.fillStyle='#e9df9b';ctx.strokeStyle='#a99b61';ctx.lineWidth=.35;
                for(let p=0;p<5;p++){const a=p*Math.PI*2/5;ctx.beginPath();ctx.ellipse(x+Math.cos(a)*1.35,y+Math.sin(a)*1.35,1.1,.7,a,0,Math.PI*2);ctx.fill();ctx.stroke();}
                ctx.fillStyle='#d5a94e';ctx.beginPath();ctx.arc(x,y,.7,0,Math.PI*2);ctx.fill();
              }
            }
            // Colo verde-escuro une visualmente a touceira à terra.
            ctx.fillStyle='rgba(39,83,37,.72)';ctx.beginPath();ctx.ellipse(0,9.5,4.4,1.65,0,0,Math.PI*2);ctx.fill();
          }
          ctx.restore();
          });
        }});
      }
      for (const tree of s.trees) {
        if (!isWorldRectVisible(tree.x, tree.y, 260, left, top, viewW, viewH)) continue;
        const scale = tree.size === 'small' ? 1.75 : tree.size === 'medium' ? 2.45 : 3.25;
        worldDrawables.push({ depth: tree.y + 30 * scale, draw: () => { drawResourceRarityAura(ctx, tree.x, tree.y + 29 * scale, tree.size === 'large' ? 64 : tree.size === 'medium' ? 50 : 38, tree.rarity); drawTree(ctx, tree.x, tree.y, tree.size); } });
      }
      if (s.christmasTree && isWorldRectVisible(s.christmasTree.x, s.christmasTree.y + CHRISTMAS_TREE_GEOMETRY.cullingCenterYOffset, CHRISTMAS_TREE_GEOMETRY.cullingMargin, left, top, viewW, viewH)) {
        const tree = s.christmasTree;
        worldDrawables.push({ depth: tree.y + 120, draw: () => drawChristmasTree(ctx, tree.x, tree.y, performance.now() / 1000, tree.swing) });
      }
      if (s.jabuticabaTree && isWorldRectVisible(s.jabuticabaTree.x, s.jabuticabaTree.y, 300, left, top, viewW, viewH)) {
        const tree = s.jabuticabaTree;
        worldDrawables.push({ depth: tree.y + 98, draw: () => {
          drawTree(ctx, tree.x, tree.y, 'large');
          drawResourceSprite(ctx, 'jabuticaba-tree-fruit', tree.x, tree.y, JABUTICABA_FRUIT_BOUNDS, (spriteCtx) => {
            spriteCtx.save(); spriteCtx.scale(3.25, 3.25);
            for (const [x, y] of [[-12,-18],[-3,-27],[9,-22],[15,-9],[-16,-5],[1,-12],[5,0]] as const) {
              spriteCtx.fillStyle = '#342044'; spriteCtx.strokeStyle = '#1e1729'; spriteCtx.lineWidth = 0.8;
              spriteCtx.beginPath(); spriteCtx.arc(x, y, 2.7, 0, Math.PI * 2); spriteCtx.fill(); spriteCtx.stroke();
              spriteCtx.fillStyle = 'rgba(224,197,239,.75)'; spriteCtx.beginPath(); spriteCtx.arc(x - 0.8, y - 0.9, 0.8, 0, Math.PI * 2); spriteCtx.fill();
            }
            spriteCtx.restore();
          });
        } });
      }
      for (const rock of s.rocks) {
        if (!isWorldRectVisible(rock.x, rock.y, 160, left, top, viewW, viewH)) continue;
        const scale = rock.size === 'small' ? 1.22 : rock.size === 'medium' ? 1.5 : 1.85;
        worldDrawables.push({ depth: rock.y + 12 * scale, draw: () => { drawResourceRarityAura(ctx, rock.x, rock.y + 12 * scale, rock.size === 'large' ? 46 : rock.size === 'medium' ? 36 : 28, rock.rarity); drawRock(ctx, rock.x, rock.y, rock.size); } });
      }
      for (const drop of s.jabuticabaDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 6, draw: () => {
          if (drawItemSprite(ctx, 'jabuticaba', drop.x, drop.y, 24)) return;
          ctx.fillStyle = '#342044'; ctx.beginPath(); ctx.arc(drop.x, drop.y, 5, 0, Math.PI * 2); ctx.fill();
        } });
      }
      for (const drop of s.vegetableDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 5, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 3, 17, drop.rarity);
          if (drawItemSprite(ctx, drop.kind, drop.x, drop.y, 24)) return;
          ctx.save(); ctx.translate(drop.x, drop.y);
          // O item no chão representa uma unidade colhida, não o tamanho da planta de origem.
          if (drop.kind === 'tomato') { ctx.fillStyle = '#df392e'; ctx.strokeStyle = '#85251e'; ctx.beginPath(); ctx.arc(0,0,4,0,Math.PI*2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#4c8a36'; ctx.beginPath(); ctx.moveTo(0,-3); ctx.lineTo(-2,-5); ctx.lineTo(0,-4); ctx.lineTo(2,-5); ctx.fill(); }
          else if (drop.kind === 'cabbage') { ctx.fillStyle = '#8fbd59'; ctx.strokeStyle = '#426d35'; ctx.beginPath(); ctx.ellipse(0,0,5,3.8,0,0,Math.PI*2); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#c2df8a'; ctx.beginPath(); ctx.moveTo(0,3); ctx.lineTo(0,-3); ctx.stroke(); }
          else { ctx.strokeStyle = '#4f963e'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0,4); ctx.lineTo(-2,-3); ctx.moveTo(0,4); ctx.lineTo(2,-4); ctx.moveTo(0,2); ctx.lineTo(-4,-1); ctx.moveTo(0,2); ctx.lineTo(4,-1); ctx.stroke(); }
          ctx.restore();
        }});
      }
      for (const drop of s.cottonDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 6, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 4, 18, drop.rarity);
          if (drawItemSprite(ctx, 'cotton', drop.x, drop.y, 26)) return;
          ctx.save(); ctx.translate(drop.x, drop.y); ctx.scale(1.12, 1.12);
          // Capulho de algodão em lóbulos facetados, mantendo o aspecto macio.
          ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#c8c3b6'; ctx.lineWidth = 1;
          const lobe = (points: Array<[number, number]>) => {
            ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
            ctx.closePath(); ctx.fill(); ctx.stroke();
          };
          lobe([[-7, 0], [-5, -4], [-2, -5], [1, -2], [0, 3], [-4, 4]]);
          lobe([[-2, -2], [-1, -6], [3, -7], [6, -4], [5, 1], [1, 3]]);
          lobe([[2, 1], [5, -1], [8, 1], [7, 5], [3, 5], [1, 3]]);
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(-2, -4); ctx.moveTo(2, -4); ctx.lineTo(4, -5); ctx.stroke();
          ctx.restore();
        }});
      }
      for (const drop of s.linenDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 5, draw: () => {
          if (drawItemSprite(ctx, 'linen', drop.x, drop.y, 24)) return;
          ctx.save(); ctx.translate(drop.x, drop.y);
          ctx.fillStyle = '#e5d6b5'; ctx.strokeStyle = '#8b7857'; ctx.lineWidth = 1.3;
          ctx.fillRect(-6, -4, 12, 8); ctx.strokeRect(-6, -4, 12, 8);
          ctx.strokeStyle = '#b39a70'; ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(-3, 4); ctx.moveTo(1, -4); ctx.lineTo(1, 4); ctx.stroke();
          ctx.restore();
        }});
      }
      for (const drop of s.refinedLeatherDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 5, draw: () => {
          if (drawItemSprite(ctx, 'refined_leather', drop.x, drop.y, 24)) return;
          ctx.save(); ctx.translate(drop.x, drop.y);
          ctx.fillStyle = '#986b49'; ctx.strokeStyle = '#3f2b20'; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-2, -6); ctx.lineTo(5, -4); ctx.lineTo(7, 2); ctx.lineTo(3, 6); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = '#c49a70'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-3, -3); ctx.lineTo(3, 3); ctx.moveTo(1, -4); ctx.lineTo(5, 0); ctx.stroke();
          ctx.restore();
        }});
      }
      for (const drop of s.stoneDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 6, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 6, 20, drop.rarity);
          if (drawItemSprite(ctx, 'stone', drop.x, drop.y, 26)) return;
          ctx.save(); ctx.translate(drop.x, drop.y); ctx.scale(0.84, 0.84);
          // Pedra low-poly com a mesma paleta cinza da rocha minerável e dos slots.
          const facet = (points: Array<[number, number]>, fill: string) => {
            ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
            ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
          };
          ctx.beginPath();
          ctx.moveTo(-10, 1); ctx.lineTo(-9, -4); ctx.lineTo(-5, -8); ctx.lineTo(-2, -11);
          ctx.lineTo(2, -10); ctx.lineTo(5, -11); ctx.lineTo(9, -6); ctx.lineTo(11, -2);
          ctx.lineTo(9, 3); ctx.lineTo(5, 6); ctx.lineTo(0, 7); ctx.lineTo(-5, 6); ctx.closePath();
          ctx.fillStyle = '#788188'; ctx.fill(); ctx.strokeStyle = '#454d53'; ctx.lineWidth = 1.2; ctx.stroke();
          facet([[-10, 1], [-9, -4], [-5, -8], [-4, -2], [-6, 2], [-5, 6]], '#929ba1');
          facet([[-9, -4], [-5, -8], [-2, -11], [0, -5], [-4, -2]], '#aab2b7');
          facet([[-2, -11], [2, -10], [4, -6], [0, -5]], '#c0c6ca');
          facet([[2, -10], [5, -11], [9, -6], [5, -4], [4, -6]], '#aeb7bd');
          facet([[9, -6], [11, -2], [7, 0], [5, -4]], '#89939a');
          facet([[-4, -2], [0, -5], [4, -6], [2, -1], [-2, 2]], '#9ca6ac');
          facet([[4, -6], [5, -4], [7, 0], [3, 2], [2, -1]], '#737e85');
          facet([[-6, 2], [-4, -2], [-2, 2], [-3, 5], [-5, 6]], '#7e898f');
          facet([[-2, 2], [2, -1], [3, 2], [1, 5], [-3, 5]], '#a2abb0');
          facet([[3, 2], [7, 0], [9, 3], [5, 6], [1, 5]], '#68737a');
          facet([[-5, 6], [-3, 5], [1, 5], [5, 6], [0, 7]], '#657078');
          ctx.strokeStyle = 'rgba(48,56,61,0.58)'; ctx.lineWidth = 0.65;
          ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(-6, -3); ctx.moveTo(6, 2); ctx.lineTo(5, 4); ctx.stroke();
          ctx.restore();
        }});
      }
      for (const drop of s.bronzeDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 5, draw: () => {
          if (drawItemSprite(ctx, 'bronze', drop.x, drop.y, 24)) return;
          ctx.save(); ctx.translate(drop.x, drop.y);
          ctx.fillStyle = '#b87333'; ctx.strokeStyle = '#70451f'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-4, -3); ctx.lineTo(0, -5); ctx.lineTo(5, -2); ctx.lineTo(6, 2); ctx.lineTo(1, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = '#e0a15e'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(2, -1); ctx.stroke();
          ctx.restore();
        }});
      }
      for (const drop of s.wildlifeDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 6, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 3, 17, drop.rarity);
          if (drawItemSprite(ctx, drop.kind, drop.x, drop.y, 24)) { if (drop.amount > 1) { ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(String(drop.amount), drop.x, drop.y - 12); } return; }
          ctx.save(); ctx.translate(drop.x, drop.y);
          ctx.font = '21px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (!drawItemSprite(ctx, drop.kind, 0, 0, 24)) ctx.fillText(itemIcon(drop.kind), 0, 0);
          if (drop.amount > 1) { ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif'; ctx.textBaseline = 'bottom'; ctx.fillText(String(drop.amount), 0, -12); }
          ctx.restore();
        }});
      }
      for (const drop of s.coreDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 7, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 3, 20, drop.core.rarity === 'normal' ? undefined : drop.core.rarity);
          ctx.save(); ctx.translate(drop.x, drop.y);
          if (!drawCoreSprite(ctx, CORE_SPRITE_FILES.closed, 0, 0, 24)) {
            ctx.font = '24px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('💎', 0, 0);
          }
          ctx.restore();
        }});
      }
      for (const drop of s.discardedDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 8, draw: () => {
          const baseItemId = getBaseItemId(drop.itemId);
          const parsedCore = parseCoreItemId(drop.itemId);
          const resolvedRarity = parsedCore
            ? parsedCore.kind === 'closed' ? parsedCore.rarity : parsedCore.core.rarity
            : getItemRarity(drop.itemId);
          const rarity = resolvedRarity === 'normal' ? undefined : resolvedRarity;
          drawResourceRarityAura(ctx, drop.x, drop.y + 3, 19, rarity);
          ctx.save(); ctx.translate(drop.x, drop.y);
          const coreSpriteFile = parsedCore
            ? parsedCore.kind === 'closed' ? CORE_SPRITE_FILES.closed : CORE_SPRITE_FILES[parsedCore.core.category]
            : null;
          if (baseItemId === 'presente_natal') {
            drawChristmasGift(ctx, 0, 0, 24);
          } else if (coreSpriteFile) {
            if (!drawCoreSprite(ctx, coreSpriteFile, 0, 0, 24)) {
              ctx.font = '21px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(itemIcon(drop.itemId), 0, 0);
            }
          } else if (!drawItemSprite(ctx, baseItemId, 0, 0, 24)) {
            ctx.font = '21px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(itemIcon(drop.itemId), 0, 0);
          }
          if (drop.quantity > 1) { ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(String(drop.quantity), 0, -12); }
          ctx.restore();
        }});
      }
      for (const drop of s.woodDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 6, draw: () => {
          drawResourceRarityAura(ctx, drop.x, drop.y + 3, 22, drop.rarity);
          ctx.save(); ctx.translate(drop.x, drop.y);
          if (drawItemSprite(ctx, 'wood', 0, 0, 24)) { ctx.restore(); ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(String(drop.amount), drop.x, drop.y - 13); return; }
          // Usa o mesmo ícone da mochila, agora como um único tronco.
          ctx.font = '22px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(itemIcon('wood'), 0, 0);
          ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif'; ctx.textBaseline = 'bottom';
          ctx.fillText(String(drop.amount), 0, -13); ctx.restore();
        }});
      }
      for (const drop of s.charcoalDrops) {
        if (!isWorldRectVisible(drop.x, drop.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: drop.y + 7, draw: () => {
          ctx.save();
          ctx.translate(drop.x, drop.y);
          ctx.fillStyle = 'rgba(0,0,0,.28)';
          ctx.beginPath(); ctx.ellipse(0, 7, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#242321'; ctx.strokeStyle = '#090909'; ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-10, 2); ctx.lineTo(-8, -7); ctx.lineTo(-2, -11);
          ctx.lineTo(5, -9); ctx.lineTo(10, -2); ctx.lineTo(8, 5);
          ctx.lineTo(-4, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#625b50';
          ctx.beginPath(); ctx.ellipse(-2, -6, 3.5, 1.6, -0.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#f3dfb5'; ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(String(drop.quantity), 0, -13);
          ctx.restore();
        }});
      }
      for (const enemy of s.enemies) {
        if (!isWorldRectVisible(enemy.x, enemy.y, 90, left, top, viewW, viewH)) continue;
        worldDrawables.push({ depth: enemy.y + CONFIG.enemy.radius * 0.7, draw: () => {
          if (enemy.animalKind) { drawResourceRarityAura(ctx, enemy.x, enemy.y + 4, enemy.animalKind === 'wolf' ? 26 : 22, enemy.rarity); drawWildlifeSprite(ctx, enemy, s.elapsed); }
          else drawSlime(ctx, enemy.x, enemy.y, CONFIG.enemy.radius, '#70d78d', '#397e58', enemy.wobble);
        }});
      }
      for (const enemy of s.dyingEnemies) {
        if (!isWorldRectVisible(enemy.x, enemy.y, 120, left, top, viewW, viewH)) continue;
        const progress = Math.min(1, enemy.deathAge / 0.48);
        worldDrawables.push({ depth: enemy.y + CONFIG.enemy.radius * 0.7 + progress * CONFIG.enemy.radius * 0.65, draw: () => {
          ctx.save(); ctx.globalAlpha = 1 - progress;
          ctx.translate(enemy.x, enemy.y + progress * CONFIG.enemy.radius * 0.65);
          ctx.scale(1 + progress * 0.38, Math.max(0.06, 1 - progress * 0.92));
          if (enemy.animalKind) drawWildlifeSprite(ctx, { ...enemy, x: 0, y: 0 }, s.elapsed);
          else drawSlime(ctx, 0, 0, CONFIG.enemy.radius, '#70d78d', '#397e58', enemy.wobble);
          ctx.restore();
        }});
      }
      const playerDepth = s.player.y + ladinoFeetY(CONFIG.player.radius) - CONFIG.player.radius * 0.1;
      let healingHaloAlpha = 0;
      for (const effect of s.floatingDamage) {
        if (effect.color === '#4dff82' && effect.label?.startsWith('+') && effect.age < HEALING_HALO_DURATION) {
          healingHaloAlpha = Math.max(healingHaloAlpha, 0.35 * (1 - effect.age / HEALING_HALO_DURATION));
        }
      }
      worldDrawables.push({ depth: playerDepth, draw: () => {
        if (healingHaloAlpha > 0) drawHealingHalo(ctx, s.player.x, s.player.y, healingHaloAlpha);
        drawPlayer(ctx, s.player.x, s.player.y, s.weapon, s.classId, s.elapsed, s.swordSwingAngle, s.swordSwingTimer, s.player.moving, s.walkPhase, s.cart.carried, s.player.facingX, s.player.facingY, aimAngle, aimTarget != null, s.dayNight === 'night', true, s.fishing, s.fishingProgress);
      } });
      const aimIndicator = aimIndicatorRef.current;
      if (manualAim && aimIndicator && aimIndicator.expiresAt > performance.now()
        && isWorldRectVisible(s.player.x, s.player.y, 132, left, top, viewW, viewH)) {
        const alpha = Math.max(0, Math.min(1, (aimIndicator.expiresAt - performance.now()) / 700));
        const arrowX = s.player.x + aimIndicator.x * 120;
        const arrowY = s.player.y + aimIndicator.y * 120;
        const arrowColor = s.classId === 'guerreiro' ? '#ff5b5b'
          : s.classId === 'arqueiro' ? '#f5c542'
            : s.classId === 'mago' ? '#bd83ff' : '#65e65d';
        const arrowAngle = Math.atan2(aimIndicator.y, aimIndicator.x);
        worldDrawables.push({ depth: playerDepth + 0.01, draw: () => {
          ctx.save();
          ctx.translate(arrowX, arrowY);
          ctx.rotate(arrowAngle);
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = arrowColor;
          ctx.fillStyle = arrowColor;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-8, 0);
          ctx.lineTo(0, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-5.5, 3);
          ctx.lineTo(-5.5, -3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }});
      }
      // Ferramentas de coleta ficam ancoradas no recurso (não no jogador) e em camada própria, à frente do recurso.
      const gatherTool = s.knifeSwingTimer > 0 ? { tool: 'faca' as const, timer: s.knifeSwingTimer, angle: s.knifeSwingAngle }
        : s.treeChopTimer > 0 ? { tool: 'machadinho' as const, timer: s.treeChopTimer, angle: s.treeChopAngle }
        : s.rockMineTimer > 0 ? { tool: 'picareta' as const, timer: s.rockMineTimer, angle: s.rockMineAngle }
        : s.cottonHarvestTimer > 0 ? { tool: 'foice' as const, timer: s.cottonHarvestTimer, angle: s.cottonHarvestAngle } : null;
      if (gatherTool) {
        worldDrawables.push({ depth: s.gatherDepth, draw: () => {
          ctx.save(); ctx.translate(s.gatherX, s.gatherY);
          drawFloatingTool(ctx, gatherTool.tool, CONFIG.player.radius, { angle: gatherTool.angle, timer: gatherTool.timer, duration: CONFIG.gathering.toolAnimationDuration, reach: 0, minGrip: -9999 });
          ctx.restore();
        } });
      }
      const drawablesStartedAt = telemetryRecorder ? performance.now() : 0;
      worldDrawables.sort((a, b) => a.depth - b.depth);
      for (const drawable of worldDrawables) drawable.draw();
      for (const damage of s.floatingDamage) {
        const progress = Math.min(1, damage.age / damage.duration);
        const pop = progress < 0.18
          ? 0.82 + (progress / 0.18) * 0.3
          : 1.12 - Math.min(1, (progress - 0.18) / 0.82) * 0.12;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress);
        const floatingX = damage.playerTextKind ? s.player.x + (damage.offsetX ?? 0) : damage.x;
        const floatingY = damage.playerTextKind
          ? s.player.y + (damage.offsetY ?? 0) + damage.slot * CONFIG.floatingText.slotSpacing
          : damage.y;
        const pulseProgress = damage.pulseRemaining && damage.pulseRemaining > 0
          ? (0.12 - damage.pulseRemaining) / 0.12 : 1;
        const pulseScale = damage.pulseRemaining && damage.pulseRemaining > 0
          ? 1 + 0.15 * (pulseProgress < 0.5 ? pulseProgress * 2 : (1 - pulseProgress) * 2) : 1;
        const floatingValue = damage.label ?? (damage.playerTextKind ? String(Math.round(damage.amount))
          : Number.isInteger(damage.amount) ? String(damage.amount) : damage.amount.toFixed(1));
        ctx.translate(floatingX, floatingY - progress * 46);
        ctx.scale(pop * damage.scale * pulseScale, pop * damage.scale * pulseScale);
        ctx.font = '900 25px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(8, 12, 14, 0.92)';
        ctx.strokeText(floatingValue, 0, 0);
        ctx.fillStyle = damage.color;
        ctx.fillText(floatingValue, 0, 0);
        ctx.restore();
      }
      ctx.restore();
      if (telemetryRecorder) telemetryDrawablesMs = performance.now() - drawablesStartedAt;
      const overlayStartedAt = telemetryRecorder ? performance.now() : 0;
      // Neblina e vinheta são renderizadas em um overlay reutilizado a 6,25% da resolução para reduzir o custo de renderização.
      if (nightLayerCanvasModeRef.current && octx && shouldDrawNightLayer(nightLayerEnabledRef.current, darkness, !!octx)) {
        const overlayWidth = Math.ceil(w * overlayScale);
        const overlayHeight = Math.ceil(h * overlayScale);
        if (overlay.width !== overlayWidth || overlay.height !== overlayHeight) {
          overlay.width = overlayWidth;
          overlay.height = overlayHeight;
        }
        octx.setTransform(1, 0, 0, 1, 0, 0);

        // Reutiliza a textura da neblina; só a recria se tamanho, escala ou configuração mudarem.
        const fogRadius = CONFIG.dayNight.nightSight.radius * 1.5;
        const fogProfile = getNightFogProfile(nightFogPresetIdRef.current);
        const fogTextureWidth = overlay.width * 2;
        const fogTextureHeight = overlay.height * 2;
        const nextFogTextureKey = `${fogTextureWidth}x${fogTextureHeight}:${scale}:${fogRadius}:${nightFogPresetIdRef.current}`;
        if (fogTextureCtx && fogTextureKey !== nextFogTextureKey) {
          fogTexture.width = fogTextureWidth;
          fogTexture.height = fogTextureHeight;
          const fogCenterX = fogTextureWidth / 2;
          const fogCenterY = fogTextureHeight / 2;
          const fog = fogTextureCtx.createRadialGradient(
            fogCenterX, fogCenterY, 0,
            fogCenterX, fogCenterY, fogRadius * scale * overlayScale,
          );
          for (const [distanceRatio, alpha] of fogProfile) {
            fog.addColorStop(distanceRatio / 1.5, `rgba(5, 8, 18, ${alpha})`);
          }
          fogTextureCtx.fillStyle = fog;
          fogTextureCtx.fillRect(0, 0, fogTextureWidth, fogTextureHeight);
          fogTextureKey = nextFogTextureKey;
        }
        if (fogTextureCtx) {
          const playerScreenX = (s.player.x - left) * scale * overlayScale;
          const playerScreenY = (s.player.y - top) * scale * overlayScale;
          octx.globalCompositeOperation = 'copy';
          octx.globalAlpha = darkness;
          octx.drawImage(
            fogTexture,
            fogTexture.width / 2 - playerScreenX,
            fogTexture.height / 2 - playerScreenY,
            overlay.width,
            overlay.height,
            0, 0, overlay.width, overlay.height,
          );
          octx.globalAlpha = 1;
          octx.globalCompositeOperation = 'source-over';
        }

        // A vinheta também usa uma textura reutilizável; o recorte acompanha a posição do jogador.
        const playerScreenX = (s.player.x - left) * scale;
        const playerScreenY = (s.player.y - top) * scale;
        const vignetteWidth = overlay.width * 3;
        const vignetteHeight = overlay.height * 3;
        const nextVignetteTextureKey = `${vignetteWidth}x${vignetteHeight}:${w}x${h}`;
        if (vignetteTextureCtx && vignetteTextureKey !== nextVignetteTextureKey) {
          vignetteTexture.width = vignetteWidth;
          vignetteTexture.height = vignetteHeight;
          const vignetteCenterX = vignetteWidth / 2;
          const vignetteCenterY = vignetteHeight / 2;
          const vignette = vignetteTextureCtx.createRadialGradient(
            vignetteCenterX, vignetteCenterY, Math.min(w, h) * 0.08 * overlayScale,
            vignetteCenterX, vignetteCenterY, Math.hypot(w / 2, h / 2) * overlayScale,
          );
          vignette.addColorStop(0, 'rgba(3, 5, 13, 0.02)');
          vignette.addColorStop(0.35, 'rgba(3, 5, 13, 0.05)');
          vignette.addColorStop(0.6, 'rgba(3, 5, 13, 0.18)');
          vignette.addColorStop(0.82, 'rgba(3, 5, 13, 0.38)');
          vignette.addColorStop(1, 'rgba(3, 5, 13, 0.55)');
          vignetteTextureCtx.fillStyle = vignette;
          vignetteTextureCtx.fillRect(0, 0, vignetteWidth, vignetteHeight);
          vignetteTextureKey = nextVignetteTextureKey;
        }
        if (vignetteTextureCtx) {
          const sourceX = vignetteTexture.width / 2 - overlay.width / 2 + (w / 2 - playerScreenX) * overlayScale;
          const sourceY = vignetteTexture.height / 2 - overlay.height / 2 + (h / 2 - playerScreenY) * overlayScale;
          octx.globalAlpha = darkness;
          octx.drawImage(
            vignetteTexture,
            sourceX, sourceY, overlay.width, overlay.height,
            0, 0, overlay.width, overlay.height,
          );
          octx.globalAlpha = 1;
        }

        // ctx já voltou ao transform de DPR, como no desenho original da vinheta.
        ctx.drawImage(overlay, 0, 0, w, h);
      }
      if (telemetryRecorder) telemetryOverlayMs = performance.now() - overlayStartedAt;
      // Indicadores discretos na borda para bandeiras fora da área visível.
      // A mudança de estado só é aceita após 240 ms contínuos, evitando oscilação visual.
      const requestedCartIndicatorState: CartIndicatorState = getCartIndicatorState(
        s.cart.stage === 'built' && s.cart.everBuilt,
        s.cart.carried,
        engineRef.current?.isCartAutomationWorking() ?? false,
        s.cart.moving,
      ) ?? 'stopped';
      const cartIndicatorNow = performance.now();
      if (requestedCartIndicatorState === stableCartIndicatorState) {
        pendingCartIndicatorState = null;
      } else if (pendingCartIndicatorState !== requestedCartIndicatorState) {
        pendingCartIndicatorState = requestedCartIndicatorState;
        pendingCartIndicatorSince = cartIndicatorNow;
      } else {
        stableCartIndicatorState = resolveCartIndicatorState(
          stableCartIndicatorState, requestedCartIndicatorState,
          cartIndicatorNow - pendingCartIndicatorSince,
        );
        if (stableCartIndicatorState === requestedCartIndicatorState) pendingCartIndicatorState = null;
      }
      const canvasNightMode = nightLayerCanvasModeRef.current;
      const indicatorCtx = canvasNightMode ? ctx : topCtx;
      let hasOffscreenFlags = false;
      let topCanvasCleared = false;
      if (!canvasNightMode && topCtx && hadFlagIndicators) {
        topCtx.clearRect(0, 0, w, h);
        topCanvasCleared = true;
      }
      if (indicatorCtx) for (const flag of flagsRef.current) {
        if (flag.attachedToCart && !shouldDrawCartFlagEdgeIndicator(true, s.cart.everBuilt, s.cart.carried)) continue;
        const flagX = flag.attachedToCart ? s.cart.x : flag.x;
        const flagY = flag.attachedToCart ? s.cart.y - 34 : flag.y;
        const targetX = (flagX - left) * scale;
        const targetY = (flagY - top) * scale;
        if (targetX >= 0 && targetX <= w && targetY >= 0 && targetY <= h) continue;
        hasOffscreenFlags = true;
        if (!canvasNightMode && topCtx && !topCanvasCleared) {
          topCtx.clearRect(0, 0, w, h);
          topCanvasCleared = true;
        }
        projectIndicatorToEdge(targetX, targetY, w, h, 20, 20, 20, 20, flagEdgeProjection);
        const x = flagEdgeProjection.screenX;
        const y = flagEdgeProjection.screenY;
        const angle = flagEdgeProjection.angle;
        const flagIndicatorDpr = window.devicePixelRatio || 1;
        const flagIndicatorSprite = getFlagEdgeIndicatorSprite(flag.color, flagIndicatorDpr);
        if (!flagIndicatorSprite) continue;
        indicatorCtx.save();
        indicatorCtx.translate(x, y);
        indicatorCtx.rotate(angle);
        // Alpha e sombra já estão incorporadas no sprite; evita aplicar efeitos duas vezes.
        indicatorCtx.globalAlpha = 1;
        indicatorCtx.shadowBlur = 0;
        indicatorCtx.shadowColor = 'transparent';
        indicatorCtx.drawImage(flagIndicatorSprite, -EDGE_INDICATOR_WIDTH / 2, -EDGE_INDICATOR_HEIGHT / 2, EDGE_INDICATOR_WIDTH, EDGE_INDICATOR_HEIGHT);
        indicatorCtx.restore();
        if (shouldDrawCartStatusAtEdge(Boolean(flag.attachedToCart && flag.cartStatusMarker), s.cart.everBuilt, s.cart.carried, true)) {
          const towardCenterX = w / 2 - x;
          const towardCenterY = h / 2 - y;
          const towardCenterLength = Math.hypot(towardCenterX, towardCenterY) || 1;
          const dotX = Math.max(7, Math.min(w - 7, x + towardCenterX / towardCenterLength * 18));
          const dotY = Math.max(7, Math.min(h - 7, y + towardCenterY / towardCenterLength * 18));
          drawCartStatusDot(indicatorCtx, dotX, dotY, stableCartIndicatorState);
        }
      }
      hadFlagIndicators = !canvasNightMode && hasOffscreenFlags;
      if (telemetryRecorder && telemetry && telemetry.recorder === telemetryRecorder && !telemetry.stopped) {
        try {
          let liveSlimes = 0;
          for (let i = 0; i < s.enemies.length; i += 1) if (!s.enemies[i].animalKind) liveSlimes += 1;
          telemetryRecorder.record(
            telemetryFrameMs, telemetryStepMs, performance.now() - telemetryFrameStart,
            telemetryDrawablesMs, telemetryOverlayMs, liveSlimes, 0, 0, 0,
            s.xpOrbs.length, s.floatingDamage.length, s.dyingEnemies.length, s.shots.length,
            worldDrawables.length,
          );
        } catch {
          stopPerfTelemetry(telemetry);
        }
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    const resize = () => { canvas.style.width = '100%'; };
    window.addEventListener('resize', resize);
    return () => { engineActive = false; finishPerfTelemetry(engine); cancelAnimationFrame(frame); engine.stop(); void proficiencyBuffer.dispose(); if (proficiencyBufferRef.current === proficiencyBuffer) proficiencyBufferRef.current = null; window.removeEventListener('resize', resize); engineRef.current = null; };
  }, [activeGameRoute.page, session.user.sub, classChoice, campProgressReady, campProgressLoadedUserId]);

  useEffect(() => {
    if (!CONFIG.rulesV2.armorCraftingEnabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.setEquippedArmors(armorListReady ? equippedArmorsRef.current[engine.state.classId] ?? {} : {});
  }, [activeGameRoute.page, armorListReady, craftedArmors, equippedArmorIds]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || activeGameRoute.page !== 'lobby') return;
    engine.setEquippedAccessories(accessoryListReady ? equippedAccessoriesRef.current[engine.state.classId] ?? {} : {});
  }, [activeGameRoute.page, accessoryListReady, craftedAccessories, equippedAccessoryIds]);

  useEffect(() => {
    const engine = engineRef.current; if (!engine || activeGameRoute.page !== 'lobby') return;
    const down = (e: KeyboardEvent) => {
      if (!gameStartedRef.current) return;
      const k = e.key.toLowerCase();
      if (engine.isPaused) { if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault(); return; }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { closeFlagMenu(); closeCampMenu(); }
      if (k === 'escape') {
        closeFlagMenu();
        closeInventoryPanel();
        setCampMenuOpen(false);
        return;
      }
      if (k === 'b' && !e.repeat) {
        toggleInventoryPanel();
        return;
      }
      if ((e.target instanceof HTMLElement) && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))) return;
      if (k === 'y' && !e.repeat) {
        engine.toggleCart();
        return;
      }
      if (k === 'q' && !e.repeat) {
        const current = engine.state;
        const currentFeet = playerFeet(current.player);
        const cartDistanceNow = Math.hypot(currentFeet.x - current.cart.x, currentFeet.y - current.cart.y);
        const houseDistanceNow = Math.hypot(currentFeet.x - current.house.x, currentFeet.y - current.house.y);
        const canUseCart = current.cart.stage === 'built' && (current.cart.carried || cartDistanceNow <= CONFIG.cart.interactRadius);
        const canUseHouse = current.house.built && houseDistanceNow <= CONFIG.house.interactRadius;
        if (canUseCart || canUseHouse) {
          if (canUseCart && (!canUseHouse || cartDistanceNow <= houseDistanceNow)) engine.storeAllBagToCart();
          else if (cloudChestLoadedRef.current && lobbyChestStatus === 'ready') engine.storeAllBagToHouse();
          else console.warn('[Baú] Depósito na casa bloqueado: inventário da nuvem ainda não foi confirmado.');
        }
        return;
      }
      if (k === 'e' && !e.repeat) {
        const current = engine.state;
        const currentFeet = playerFeet(current.player);
        const options: Array<{ distance: number; radius: number; available: boolean; build: () => void }> = [
          { distance: Math.hypot(currentFeet.x - current.cart.x, currentFeet.y - current.cart.y), radius: CONFIG.cart.interactRadius, available: current.cart.stage === 'broken', build: () => engine.buildCart() },
        ];
        const nearest = options.filter(option => option.available && option.distance <= option.radius).sort((a, b) => a.distance - b.distance)[0];
        nearest?.build();
        return;
      }
      if (k === 't' && !e.repeat) {
        if (removeFlagAtPlayer()) {
          closeFlagMenu();
          closeInventoryPanel();
          return;
        }
        if (flagHotkeyOpenRef.current) closeFlagMenu();
        else {
          closeInventoryPanel();
          flagHotkeyOpenRef.current = true;
          setFlagHotkeyOpen(true);
          closeFlagWheel();
        }
        return;
      }
      if (flagHotkeyOpenRef.current && ['1', '2', '3', '4'].includes(k)) {
        placeFlagByIndex(Number(k) - 1);
        closeFlagMenu();
        return;
      }
      engine.setKey(k, true);
      
      if (k === '1') applyClassAndEquippedWeaponRef.current('guerreiro');
      if (k === '2') applyClassAndEquippedWeaponRef.current('mago');
      if (k === '3') applyClassAndEquippedWeaponRef.current('arqueiro');
      if (k === '4') applyClassAndEquippedWeaponRef.current('druida');
      if (k === 'r') engine.toggleRange();
      if (k === ' ' && !e.repeat) engine.toggleCart();
    };
    const up = (e: KeyboardEvent) => { if (gameStartedRef.current) engine.setKey(e.key, false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [activeGameRoute.page]);

  const refreshLobbyChestFromCloud = async (): Promise<boolean> => {
    if (houseMatchActiveRef.current) return false;
    const userId = session.user.sub;
    const requestId = ++lobbyChestRefreshRequestRef.current;
    const generationAtRequestStart = houseInventoryGenerationRef.current;
    cloudChestLoadedRef.current = false;
    setLobbyChestStatus('loading');
    setChestCloudReady(false);
    if (!fibulaSupabase || !userId) {
      setLobbyChestStatus('error');
      return false;
    }
    try {
      const inventory = await loadCloudHouseInventory(fibulaSupabase, userId);
      if (requestId !== lobbyChestRefreshRequestRef.current || session.user.sub !== userId
        || houseMatchActiveRef.current) return false;
      if (generationAtRequestStart !== houseInventoryGenerationRef.current) {
        const latestInventory = JSON.parse(lastSyncedHouseInventoryRef.current || '[]') as HouseStorageStack[];
        applyCookingInventory(latestInventory, { advanceGeneration: false });
        cloudChestLoadedRef.current = true;
        setLobbyChestStatus('ready');
        setChestCloudReady(true);
        return true;
      }
      applyCookingInventory(inventory);
      cloudChestLoadedRef.current = true;
      setLobbyChestStatus('ready');
      setChestCloudReady(true);
      return true;
    } catch {
      if (requestId === lobbyChestRefreshRequestRef.current && session.user.sub === userId) {
        cloudChestLoadedRef.current = false;
        setLobbyChestStatus('error');
        setChestCloudReady(false);
      }
      return false;
    }
  };

  const confirmHouseSnapshotBeforeMatch = async (engine: GameEngine): Promise<void> => {
    houseBlockedSignatureRef.current = '';
    houseBlockedFeedbackShownRef.current = false;
    if (houseSyncInFlightRef.current) await houseSyncInFlightRef.current;
    const refreshed = await refreshLobbyChestFromCloud();
    if (!refreshed) {
      throw new Error('Não foi possível confirmar o Baú no servidor. A partida não foi iniciada para proteger seus itens.');
    }
    houseOutboxStartupReadyRef.current = true;
    const drainResult = await houseOutboxDrainRef.current();
    if (drainResult !== 'done' || readHouseOutbox().length > 0) {
      throw new Error('Há alterações do Baú que ainda não foram confirmadas. A partida não foi iniciada.');
    }
    // Se houve bloqueio na partida anterior, confirma novamente após esvaziar o outbox.
    if (houseNeedsAuthoritativeRealignRef.current) {
      const realigned = await refreshLobbyChestFromCloud();
      if (!realigned || readHouseOutbox().length > 0) {
        throw new Error('Não foi possível realinhar o Baú com o servidor. A partida não foi iniciada.');
      }
      houseNeedsAuthoritativeRealignRef.current = false;
      houseBlockedSignatureRef.current = '';
      houseBlockedFeedbackShownRef.current = false;
    }
    const serverSnapshot = lastSyncedHouseInventoryRef.current;
    if (!serverSnapshot || JSON.stringify(engine.state.house.inventory) !== serverSnapshot) {
      throw new Error('O Baú ainda não corresponde ao inventário confirmado no servidor. Reabra o Lobby e tente novamente.');
    }
  };

  useEffect(() => {
    cloudChestLoadedRef.current = false;
    houseOutboxStartupReadyRef.current = false;
    lobbyChestRefreshRequestRef.current += 1;
    setLobbyChestStatus('loading');
    setChestCloudReady(false);
    if (!fibulaSupabase || !session.user.sub) return;
    let active = true;
    const retryOutboxWhenOnline = () => {
      if (houseMatchActiveRef.current || houseMatchClosedRef.current) return;
      if (houseOutboxStartupReadyRef.current) {
        void houseOutboxDrainRef.current();
        return;
      }
      // Se a confirmação inicial falhou offline, tenta confirmar o snapshot
      // novamente antes de liberar a drenagem da fila local.
      void refreshLobbyChestFromCloud().then(success => {
        if (!success || houseMatchActiveRef.current || houseMatchClosedRef.current) return;
        houseOutboxStartupReadyRef.current = true;
        void houseOutboxDrainRef.current();
      });
    };
    const retryOutboxWhenVisible = () => {
      if (document.visibilityState === 'visible') retryOutboxWhenOnline();
    };
    window.addEventListener('online', retryOutboxWhenOnline);
    document.addEventListener('visibilitychange', retryOutboxWhenVisible);
    void (async () => {
      // Primeiro confirma o estado atual do servidor; só depois reaplica operações
      // que ficaram pendentes no dispositivo. Nunca drenar a fila contra baseline vazio.
      const success = await refreshLobbyChestFromCloud();
      if (!active) return;
      if (houseMatchActiveRef.current) {
        if (success) houseOutboxStartupReadyRef.current = true;
        return;
      }
      if (!success) {
        setCookingFeedback('Não foi possível confirmar o Baú no servidor. As alterações pendentes foram preservadas.');
        return;
      }
      houseOutboxStartupReadyRef.current = true;
      if (!coalesceHouseOutboxPendingOperations()) {
        setCookingFeedback('Não foi possível reorganizar as operações pendentes do Baú neste dispositivo.');
        return;
      }
      await houseOutboxDrainRef.current();
    })();
    return () => {
      active = false;
      window.removeEventListener('online', retryOutboxWhenOnline);
      document.removeEventListener('visibilitychange', retryOutboxWhenVisible);
      houseOutboxStartupReadyRef.current = false;
      cloudChestLoadedRef.current = false;
      lobbyChestRefreshRequestRef.current += 1;
    };
  }, [session.user.sub]);

  const loadAccountProgress = async () => {
    if (!fibulaSupabase || !session.user.sub) throw new Error('Entre na sua conta para carregar o progresso.');
    const current = await fibulaSupabase.from('fibula_profiles').select('level,jabuticaba_progress')
      .eq('user_id', session.user.sub).single();
    if (!current.error && current.data) return current.data;
    const fallback = await fibulaSupabase.from('fibula_profiles').select('level')
      .eq('user_id', session.user.sub).single();
    if (fallback.error || !fallback.data) throw fallback.error ?? new Error('Perfil não encontrado.');
    return { level: fallback.data.level, jabuticaba_progress: 0 };
  };

  const consumeJabuticaba = async () => {
    if (jabuticabaBusy || !fibulaSupabase) return;
    setJabuticabaBusy(true);
    setJabuticabaFeedback('');
    try {
      const { data, error } = await fibulaSupabase.rpc('fibula_consume_jabuticaba');
      if (error) throw error;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Resposta inválida do servidor.');
      const result = data as Record<string, unknown>;
      const level = Number(result.level);
      const progress = Number(result.progress);
      if (!Number.isSafeInteger(level) || level < 0 || !Number.isSafeInteger(progress) || progress < 0) {
        throw new Error('O servidor retornou um progresso inválido.');
      }
      setAccountLevel(level);
      engineRef.current?.setAccountLevel(level);
      if (!await refreshLobbyChestFromCloud()) throw new Error('Não foi possível atualizar o Baú após consumir a jabuticaba.');
      setJabuticabaFeedback(result.leveled_up === true
        ? `Nível geral aumentado para ${level}! O progresso da próxima etapa começou do zero.`
        : `Jabuticaba consumida: ${progress}/${Number(result.next_cost) || jabuticabaLevelCost(level)} para o próximo nível.`);
    } catch (cause) {
      setJabuticabaFeedback(cause instanceof Error ? cause.message : 'Não foi possível consumir a jabuticaba.');
    } finally {
      setJabuticabaBusy(false);
    }
  };

  const openLobbyChest = () => {
    navigateToPage('bau');
    setActiveGameRoute({ page: 'bau' });
    setChestTab('resources');
    setChestOpen(true);
    setCookingFeedback('');
    if (!cookingOnline) setCookingFeedback('Sem conexão: cozinhar exige internet.');
    void refreshLobbyChestFromCloud().then(success => {
      if (!success) setCookingFeedback('Não foi possível atualizar o Baú.');
    });
  };

  const openSidePage = (id: SideNavId): void => {
    if (id === 'classes' && classChoice === 'chosen') return;
    if (id === 'bau') {
      openLobbyChest();
    } else {
      navigateToPage(id);
      setActiveGameRoute({ page: id });
    }
    setArsenalOpen(id === 'arsenal');
    setFriendsOpen(id === 'amigos');
    setChestOpen(id === 'bau');
    setStatusOpen(id === 'status');
    setProfileOpen(id === 'classes');
    setRankingOpen(false);
    setPlayerProfileOpen(false);
    setViewedProfileUserId(null);
  };

  const applyCookingInventory = (
    nextInventory: HouseStorageStack[],
    options: { advanceGeneration?: boolean } = {},
  ) => {
    const inventory = normalizeHouseInventory(nextInventory);
    const serverSnapshot = JSON.stringify(inventory);
    if (options.advanceGeneration !== false) houseInventoryGenerationRef.current += 1;
    guardHouseServerSnapshot(serverSnapshot);
    houseSyncBaselineRef.current = serverSnapshot;
    lastSyncedHouseInventoryRef.current = serverSnapshot;
    pendingHouseInventoryRef.current = null;
    setLobbyChestItems(inventory);
    // O motor não existe nas páginas de estação/Arsenal/Baú; atualize também o fallback React.
    setState(current => applyHouseInventoryToSnapshot(current, inventory));
    if (engineRef.current) {
      pendingCloudHouseInventoryRef.current = null;
      engineRef.current.setHouseInventory(inventory);
    } else {
      // Se havia uma leitura de nuvem pendente, substitua-a pelo snapshot mais novo.
      pendingCloudHouseInventoryRef.current = inventory;
    }
    try { window.localStorage.setItem(HOUSE_STORAGE_KEY, serverSnapshot); } catch { /* Armazenamento local indisponível. */ }
  };

  const drainHouseOutbox = async (allowClosed = false): Promise<'done' | 'network' | 'closed'> => {
    if (!fibulaSupabase || !session.user.sub) return 'network';
    if (houseMatchActiveRef.current && !allowClosed) return 'closed';
    if (houseMatchClosedRef.current && !allowClosed) return 'closed';
    if (houseSyncInFlightRef.current) return houseSyncInFlightRef.current;

    const syncPromise = (async (): Promise<'done' | 'network' | 'closed'> => {
      let lastServerInventory: HouseStorageStack[] | null = null;
      while (true) {
        if (houseMatchActiveRef.current && !allowClosed) return 'closed';
        if (houseMatchClosedRef.current && !allowClosed) return 'closed';
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network';
        const operation = readHouseOutbox()[0];
        if (!operation) {
          if (houseNeedsReconcileRef.current && lastServerInventory) {
            applyCookingInventory(lastServerInventory);
            setCookingFeedback('Baú salvo e sincronizado.');
            houseSyncBaselineRef.current = JSON.stringify(lastServerInventory);
            houseNeedsReconcileRef.current = false;
          }
          return 'done';
        }

        let beforeInventory: HouseStorageStack[] = [];
        try {
          beforeInventory = JSON.parse(lastSyncedHouseInventoryRef.current || '[]') as HouseStorageStack[];
        } catch { /* O inventário confirmado será reconciliado pela resposta do servidor. */ }
        const expectedInventory = applyHouseDeltaLocally(beforeInventory, operation.delta);
        if (!markHouseOutboxOperationAttempted(operation.opId)) return 'network';
        const result = await applyHouseDelta(fibulaSupabase, operation.opId, operation.delta, operation.sessionId);

        if (result.kind === 'network') {
          if (result.warning && !housePendingWarningShownRef.current) {
            housePendingWarningShownRef.current = true;
            setCookingFeedback('O salvamento do Baú está pendente. Seus itens estão guardados neste aparelho e serão enviados quando o servidor responder.');
          }
          if (houseOutboxRetryTimerRef.current === null) {
            const delay = nextHouseOutboxRetryDelay(houseOutboxRetryAttemptRef.current);
            houseOutboxRetryAttemptRef.current += 1;
            houseOutboxRetryTimerRef.current = setTimeout(() => {
              houseOutboxRetryTimerRef.current = null;
              void houseOutboxDrainRef.current();
            }, delay);
          }
          return 'network';
        }
        if (result.kind === 'rejected') {
          removeHouseOutboxOperation(operation.opId);
          setCookingFeedback(result.message);
          if (readHouseOutbox()[0]?.opId === operation.opId) return 'network';
          houseNeedsReconcileRef.current = true;
          const refreshed = await refreshLobbyChestFromCloud();
          if (!refreshed) return 'network';
          try {
            lastServerInventory = JSON.parse(lastSyncedHouseInventoryRef.current || '[]') as HouseStorageStack[];
          } catch { lastServerInventory = []; }
          continue;
        }

        removeHouseOutboxOperation(operation.opId);
        if (readHouseOutbox()[0]?.opId === operation.opId) return 'network';
        houseOutboxRetryAttemptRef.current = 0;
        lastServerInventory = result.inventory;
        const serverSnapshot = JSON.stringify(result.inventory);
        const expectedSnapshot = JSON.stringify(expectedInventory);
        const hasOverflow = result.overflow.length > 0;
        const hasShortfall = result.shortfall.length > 0;
        const inventoryMismatch = serverSnapshot !== expectedSnapshot;
        lastSyncedHouseInventoryRef.current = serverSnapshot;
        if (readHouseOutbox().length === 0
          && JSON.stringify(engineRef.current?.state.house.inventory ?? []) !== serverSnapshot) {
          houseNeedsReconcileRef.current = true;
        }

        if (hasOverflow || hasShortfall || inventoryMismatch) {
          houseNeedsReconcileRef.current = true;
          houseSyncBaselineRef.current = serverSnapshot;
          applyCookingInventory(result.inventory);
          const messages: string[] = [];
          if (hasOverflow) {
            messages.push('Alguns itens não couberam no Baú: ' + result.overflow
              .map(item => Math.abs(item.quantity) + ' × ' + itemLabel(item.itemId)).join(', ') + '.');
          }
          if (hasShortfall) {
            messages.push('Não havia quantidade suficiente no Baú para retirar: ' + result.shortfall
              .map(item => Math.abs(item.quantity) + ' × ' + itemLabel(item.itemId)).join(', ') + '.');
          }
          if (messages.length === 0) messages.push('O servidor ajustou o inventário do Baú. O conteúdo foi atualizado.');
          setCookingFeedback(messages.join(' '));
        }
      }
    })();

    houseSyncInFlightRef.current = syncPromise;
    let outcome: 'done' | 'network' | 'closed' = 'network';
    try {
      outcome = await syncPromise;
    } finally {
      if (houseSyncInFlightRef.current === syncPromise) houseSyncInFlightRef.current = null;
    }
    if (outcome === 'done' && (!houseMatchClosedRef.current || allowClosed)
      && (!houseMatchActiveRef.current || allowClosed) && readHouseOutbox().length > 0) {
      return drainHouseOutbox(allowClosed);
    }
    return outcome;
  };
  houseOutboxDrainRef.current = drainHouseOutbox;

  const prepareHouseBeforeCraft = async (): Promise<void> => {
    const synchronized = await drainHouseOutboxBeforeCraft(
      () => drainHouseOutbox(),
      () => readHouseOutbox().length > 0,
    );
    if (!synchronized) {
      throw new Error('Não foi possível sincronizar todas as alterações do Baú. A fabricação foi cancelada para proteger seus materiais. Tente novamente.');
    }
  };

  const finalizeHouseAtMatchEnd = (timeoutMs: number): Promise<boolean> => {
    if (houseMatchFinalizeInFlightRef.current) return houseMatchFinalizeInFlightRef.current;
    const finalizePromise = (async () => {
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      let drainCompleted = false;
      let drainPromise: Promise<'done' | 'network' | 'closed'> | null = null;
      try {
        // O prazo cobre tanto a RPC já em andamento quanto os lotes restantes.
        const drainAfterInFlight = async () => {
          const inFlightSync = houseSyncInFlightRef.current;
          if (inFlightSync) await inFlightSync;
          if (!coalesceHouseOutboxPendingOperations()) return 'network';
          return houseOutboxDrainRef.current(true);
        };
        drainPromise = drainAfterInFlight();
        const result = await Promise.race([
          drainPromise.then(outcome => ({ kind: 'result' as const, outcome })),
          new Promise<{ kind: 'timeout' }>(resolve => {
            timeoutHandle = setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs);
          }),
        ]);
        drainCompleted = result.kind === 'result' && result.outcome === 'done' && readHouseOutbox().length === 0;
      } catch {
        drainCompleted = false;
      } finally {
        if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      }

      if (!drainCompleted || readHouseOutbox().length > 0) {
        houseNeedsReconcileRef.current = true;
        setCookingFeedback('Sincronizando o Baú...');
        // Cobre a corrida em que o drain termina imediatamente após o timeout,
        // antes de a flag de reconciliação ter sido marcada.
        if (drainPromise) {
          void drainPromise.then(outcome => {
            if (outcome !== 'done' || readHouseOutbox().length > 0) return;
            const latestSnapshot = lastSyncedHouseInventoryRef.current || JSON.stringify(readConfirmedHouseInventory());
            applyCookingInventory(JSON.parse(latestSnapshot) as HouseStorageStack[]);
            houseNeedsReconcileRef.current = false;
            setCookingFeedback('Baú salvo e sincronizado.');
          }).catch(() => undefined);
        }
      } else {
        const confirmedSnapshot = lastSyncedHouseInventoryRef.current || JSON.stringify(readConfirmedHouseInventory());
        const confirmedInventory = JSON.parse(confirmedSnapshot) as HouseStorageStack[];
        applyCookingInventory(confirmedInventory);
        if (houseOutboxRetryTimerRef.current !== null) {
          clearTimeout(houseOutboxRetryTimerRef.current);
          houseOutboxRetryTimerRef.current = null;
        }
        houseOutboxRetryAttemptRef.current = 0;
      }
      houseMatchClosedRef.current = false;
      if (houseNeedsAuthoritativeRealignRef.current && drainCompleted && readHouseOutbox().length === 0) {
        const realigned = await refreshLobbyChestFromCloud();
        if (realigned && readHouseOutbox().length === 0) {
          houseNeedsAuthoritativeRealignRef.current = false;
          houseBlockedSignatureRef.current = '';
          houseBlockedFeedbackShownRef.current = false;
        }
      }
      return drainCompleted;
    })();
    houseMatchFinalizeInFlightRef.current = finalizePromise;
    void finalizePromise.then(() => {
      if (houseMatchFinalizeInFlightRef.current === finalizePromise) houseMatchFinalizeInFlightRef.current = null;
    }, () => {
      if (houseMatchFinalizeInFlightRef.current === finalizePromise) houseMatchFinalizeInFlightRef.current = null;
    });
    return finalizePromise;
  };

  const openBauItemActions = (item:HouseStorageStack) => {setBauDeleteQuantity('1');setBauAction({kind:'item',item,view:'actions'});};
  const openBauCoreActions = (item: HouseStorageStack, onUse: (() => void) | undefined, armorTypes: ('couro'|'bronze')[], useDisabled = false) => {
    setBauDeleteQuantity('1');
    setBauAction({ kind: 'item', item, view: 'actions', productionCore: true, onUse, useDisabled, coreArmorTypes: armorTypes });
  };
  const openBauMealActions = (meal:CookingMeal) => setBauAction({kind:'meal',meal,view:'actions'});
  const showBauActionDetails = () => setBauAction(current=>current?{...current,view:'details'}:null);
  const requestBauActionDeletion = () => setBauAction(current=>current?{...current,view:'confirm'}:null);
  const discardBauMeal = async (meal:CookingMeal) => {
    if(!cookingOnline||!fibulaSupabase){setCookingFeedback('Sem conexão: excluir refeições exige internet.');return;}
    setBauDeleteBusy(true);setCookingFeedback('');
    try {const result=await discardCookingMeal(fibulaSupabase,meal.id);applyCookingServerState(result);setBauAction(null);setCookingFeedback(meal.name+' foi excluída do Baú.');}
    catch(cause){setCookingFeedback(cause instanceof Error?cause.message:'Não foi possível excluir a refeição.');}
    finally{setBauDeleteBusy(false);}
  };
  const discardBauItem = async (deleteAll=false) => {
    if(bauAction?.kind!=='item'||bauDeleteBusy)return;
    const parsedClosedCore = parseCoreItemId(bauAction.item.itemId);
    const virtualClosedRarity = bauAction.item.itemId.startsWith('jewelry-closed:')
      ? bauAction.item.itemId.slice('jewelry-closed:'.length)
      : parsedClosedCore?.kind === 'closed' ? parsedClosedCore.rarity : null;
    const sourceItems = virtualClosedRarity
      ? lobbyChestItems.filter(entry => {
        const parsed = parseCoreItemId(entry.itemId);
        return parsed?.kind === 'closed' && parsed.rarity === virtualClosedRarity;
      })
      : lobbyChestItems.filter(entry => entry.itemId === bauAction.item.itemId);
    const availableQuantity = sourceItems.reduce((total, entry) => total + entry.quantity, 0);
    if(availableQuantity < 1){setCookingFeedback('Este item não está mais no Baú. Atualize a página.');setBauAction(null);return;}
    const quantity=deleteAll?availableQuantity:Number(bauDeleteQuantity);
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>availableQuantity){setCookingFeedback('Informe uma quantidade válida para excluir.');return;}
    if(!fibulaSupabase||!session.user.sub){setCookingFeedback('O serviço de armazenamento não está disponível.');return;}
    setBauDeleteBusy(true);setCookingFeedback('');
    try {
      let remaining = quantity;
      let nextInventory: HouseStorageStack[] = lobbyChestItems;
      for (const sourceItem of sourceItems) {
        if (remaining <= 0) break;
        const removeQuantity = Math.min(sourceItem.quantity, remaining);
        const { data, error } = await fibulaSupabase.rpc('fibula_house_discard', {
          p_item_id: sourceItem.itemId,
          p_quantity: removeQuantity,
        });
        if (error) throw new Error(error.message);
        if (!data || !Array.isArray(data.inventory)) throw new Error('O servidor retornou um Baú inválido.');
        nextInventory = data.inventory as HouseStorageStack[];
        remaining -= removeQuantity;
      }
      if (remaining > 0) throw new Error('Não foi possível excluir toda a quantidade selecionada. O Baú será atualizado.');
      applyCookingInventory(nextInventory);
      setBauAction(null);
      setCookingFeedback('Excluído: '+quantity+' × '+(virtualClosedRarity || parsedClosedCore?.kind === 'closed' ? 'Núcleo fechado' : itemLabel(bauAction.item.itemId))+'.');
    } catch(cause){
      const message = cause instanceof Error ? cause.message : 'Não foi possível excluir o item.';
      await refreshLobbyChestFromCloud();
      setCookingFeedback(message);
    } finally {
      setBauDeleteBusy(false);
    }
  };
  const selectTailorCore = (itemId: string) => {
    if (tailorCraftLockRef.current || tailorCraftBusy) return;
    setSelectedTailorCoreId(current => current === itemId ? null : itemId);
    setTailorHideSelection(null);
    setTailorLiningSelection(null);
    setTailorFeedback('');
    setTailorProductionPreview(null);
  };
  const selectTailorMaterial = (item: HouseStorageStack) => {
    if (!selectedTailorCore || !selectedTailorPiece || tailorCraftLockRef.current || tailorCraftBusy) return;
    const rarity = getItemRarity(item.itemId) ?? 'normal';
    if (rarity !== selectedTailorCore.rarity) return;
    const base = getBaseItemId(item.itemId);
    if (base === 'wolf_hide') {
      if (tailorHideSelection?.itemId === item.itemId) setTailorHideSelection(null);
      else if (!tailorHideSelection) {
        const required = armorMaterialItemIds('couro', selectedTailorPiece, 'algodao', selectedTailorCore.rarity).base.quantity;
        setTailorHideSelection({ itemId: item.itemId, quantity: Math.min(required, item.quantity) });
      }
    } else if (['cotton', 'linen', 'refined_leather'].includes(base)) {
      if (tailorLiningSelection?.itemId === item.itemId) setTailorLiningSelection(null);
      else if (!tailorLiningSelection) {
        const lining: ArmorLining = base === 'cotton' ? 'algodao' : base === 'linen' ? 'linho' : 'couro_refinado';
        const required = armorMaterialItemIds('couro', selectedTailorPiece, lining, selectedTailorCore.rarity).lining.quantity;
        setTailorLiningSelection({ itemId: item.itemId, quantity: Math.min(required, item.quantity), lining });
      }
    }
    setTailorFeedback('');
  };
  const craftTailorArmor = async () => {
    if (!cookingOnline || !fibulaSupabase) {
      setTailorFeedback('Sem conexão: fabricar exige internet.');
      return;
    }
    if (tailorCraftLockRef.current || tailorCraftBusy) return;
    if (lobbyChestStatus !== 'ready') {
      setTailorFeedback('Aguarde o Baú terminar de carregar.');
      return;
    }
    if (!selectedTailorCoreId || !selectedTailorCore || !selectedTailorPiece || !tailorLiningSelection || !tailorMaterialsReady) {
      setTailorFeedback('Preencha o núcleo, o couro de lobo e o forro da receita.');
      return;
    }
    const previewSession = tailorPreviewSessionRef.current;
    tailorCraftLockRef.current = true;
    setTailorCraftBusy(true);
    setTailorFeedback('');
    setTailorProductionPreview(null);
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftArmor(fibulaSupabase, selectedTailorPiece, 'couro', tailorLiningSelection.lining, selectedTailorCoreId);
      applyCookingInventory(result.inventory.map(stack => ({ itemId: stack.itemId, quantity: stack.quantity })));
      setCraftedArmors(current => [result.armor, ...current.filter(item => item.id !== result.armor.id)].slice(0, 50));
      if (tailorPreviewSessionRef.current === previewSession) setTailorProductionPreview({ kind: 'armor', armor: result.armor });
      setSelectedTailorCoreId(null);
      setTailorHideSelection(null);
      setTailorLiningSelection(null);
    } catch (cause) {
      setTailorFeedback(cause instanceof Error ? cause.message : 'Não foi possível fabricar a armadura.');
      if (serverCallMade && !await refreshLobbyChestFromCloud()) {
        setTailorFeedback(current => current + ' Não foi possível recarregar o Baú da nuvem.');
      }
    } finally {
      tailorCraftLockRef.current = false;
      setTailorCraftBusy(false);
    }
  };
  const selectForgeCore = (itemId: string) => {
    if (weaponCraftBusy || armorCraftBusy) return;
    setSelectedWeaponCoreId(current => current === itemId ? null : itemId);
    setSelectedWeaponMaterials([]);
    setAnvilArmorBaseSelection(null);
    setAnvilArmorLiningSelection(null);
    setAnvilArmorFeedback('');
    setForgeCraftResult('');
    setWeaponFeedback('');
  };
  const selectAnvilArmorMaterial = (item: HouseStorageStack) => {
    if (!selectedArmorCore || !selectedArmorPiece || anvilArmorCraftLockRef.current || armorCraftBusy) return;
    const rarity = getItemRarity(item.itemId) ?? 'normal';
    if (rarity !== selectedArmorCore.rarity) return;
    const base = getBaseItemId(item.itemId);
    if (base === 'bronze') {
      if (anvilArmorBaseSelection?.itemId === item.itemId) setAnvilArmorBaseSelection(null);
      else if (!anvilArmorBaseSelection) {
        const required = armorMaterialItemIds('bronze', selectedArmorPiece, 'algodao', selectedArmorCore.rarity).base.quantity;
        setAnvilArmorBaseSelection({ itemId: item.itemId, quantity: Math.min(required, item.quantity) });
      }
    } else if (['cotton', 'linen', 'refined_leather'].includes(base)) {
      if (anvilArmorLiningSelection?.itemId === item.itemId) setAnvilArmorLiningSelection(null);
      else if (!anvilArmorLiningSelection) {
        const lining: ArmorLining = base === 'cotton' ? 'algodao' : base === 'linen' ? 'linho' : 'couro_refinado';
        const required = armorMaterialItemIds('bronze', selectedArmorPiece, lining, selectedArmorCore.rarity).lining.quantity;
        setAnvilArmorLiningSelection({ itemId: item.itemId, quantity: Math.min(required, item.quantity), lining });
      }
    }
    setAnvilArmorFeedback('');
  };
  const craftAnvilArmor = async () => {
    if (!cookingOnline || !fibulaSupabase) {
      setAnvilArmorFeedback('Sem conexão: fabricar exige internet.');
      return;
    }
    if (anvilArmorCraftLockRef.current || armorCraftBusy) return;
    if (lobbyChestStatus !== 'ready') {
      setAnvilArmorFeedback('Aguarde o Baú terminar de carregar.');
      return;
    }
    if (!selectedWeaponCoreId || !selectedArmorCore || !selectedArmorPiece || !anvilArmorLiningSelection || !anvilArmorMaterialsReady) {
      setAnvilArmorFeedback('Preencha o núcleo, a barra de bronze e o forro da receita.');
      return;
    }
    const previewSession = forgePreviewSessionRef.current;
    anvilArmorCraftLockRef.current = true;
    setArmorCraftBusy(true);
    setAnvilArmorFeedback('');
    setForgeProductionPreview(null);
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftArmor(fibulaSupabase, selectedArmorPiece, 'bronze', anvilArmorLiningSelection.lining, selectedWeaponCoreId);
      applyCookingInventory(result.inventory.map(stack => ({ itemId: stack.itemId, quantity: stack.quantity })));
      setCraftedArmors(current => [result.armor, ...current.filter(item => item.id !== result.armor.id)].slice(0, 50));
      if (forgePreviewSessionRef.current === previewSession) setForgeProductionPreview({ kind: 'armor', armor: result.armor });
      setSelectedWeaponCoreId(null);
      setAnvilArmorBaseSelection(null);
      setAnvilArmorLiningSelection(null);
    } catch (cause) {
      setAnvilArmorFeedback(cause instanceof Error ? cause.message : 'Não foi possível fabricar a armadura.');
      if (serverCallMade && !await refreshLobbyChestFromCloud()) setAnvilArmorFeedback(current => current + ' Não foi possível recarregar o Baú da nuvem.');
    } finally {
      anvilArmorCraftLockRef.current = false;
      setArmorCraftBusy(false);
    }
  };
  const selectForgeMaterial = (slot: string, itemId: string, required: number, available: number) => {
    if (!selectedWeaponCore || available < 1 || weaponCraftBusy) return;
    setSelectedWeaponMaterials(current => [
      ...current.filter(item => item.slot !== slot),
      { slot, itemId, quantity: Math.min(required, available) },
    ]);
    setForgeCraftResult('');
    setWeaponFeedback('');
  };
  const clearForgeMaterial = (slot: string) => {
    setSelectedWeaponMaterials(current => current.filter(item => item.slot !== slot));
  };
  const craftAnvilWeapon = async () => {
    if (!cookingOnline || !fibulaSupabase) {
      setWeaponFeedback('Sem conexão: fabricar exige internet.');
      return;
    }
    if (weaponCraftLockRef.current || weaponCraftBusy) return;
    if (lobbyChestStatus !== 'ready') {
      setWeaponFeedback('Aguarde o Baú terminar de carregar.');
      return;
    }
    if (!selectedWeaponCoreId || !selectedWeaponCore || !selectedWeaponModel) {
      setWeaponFeedback('Selecione um núcleo revelado de arma.');
      return;
    }
    if (weaponCompatibilityError || !weaponMaterialsReady) {
      setWeaponFeedback(weaponCompatibilityError ?? 'Preencha todos os materiais da receita.');
      return;
    }
    const previewSession = forgePreviewSessionRef.current;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animationStartedAt = Date.now();
    weaponCraftLockRef.current = true;
    setWeaponCraftBusy(true);
    setForgeHammering(!reducedMotion);
    setForgeCraftResult('');
    setForgeProductionPreview(null);
    setWeaponFeedback('');
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftWeapon(fibulaSupabase, selectedWeaponModel, selectedWeaponTier, selectedWeaponCoreId);
      applyCookingInventory(result.inventory.map(stack => ({ itemId: stack.itemId, quantity: stack.quantity })));
      if (!reducedMotion) {
        await new Promise(resolve => window.setTimeout(resolve, Math.max(0, 1500 - (Date.now() - animationStartedAt))));
      }
      setForgeHammering(false);
      setForgeCraftResult(arsenalWeaponLabels[result.weapon.model] + ' fabricada!');
      if (forgePreviewSessionRef.current === previewSession) {
        setForgeProductionPreview({ kind: 'weapon', weapon: result.weapon, materials: selectedWeaponMaterials.map(item => itemLabel(item.itemId)) });
      }
      setSelectedWeaponCoreId(null);
      setSelectedWeaponMaterials([]);
      try {
        const refreshedWeapons = await listMyWeapons(fibulaSupabase);
        if (!refreshedWeapons.some(weapon => weapon.id === result.weapon.id)) {
          throw new Error('A fabricação foi confirmada, mas a arma recém-criada não apareceu na lista do servidor. Não tente fabricá-la novamente; atualize o Arsenal e confira o inventário.');
        }
        setCraftedWeapons(refreshedWeapons);
      } catch (cause) {
        setWeaponFeedback(cause instanceof Error
          ? cause.message
          : 'Não foi possível atualizar a lista de armas.');
      }
    } catch (cause) {
      setForgeHammering(false);
      setForgeCraftResult('');
      setWeaponFeedback(cause instanceof Error ? cause.message : 'Não foi possível fabricar a arma.');
      if (serverCallMade) {
        if (!await refreshLobbyChestFromCloud()) {
          setWeaponFeedback(current => current + ' Não foi possível recarregar o Baú da nuvem.');
        }
      }
    } finally {
      weaponCraftLockRef.current = false;
      setWeaponCraftBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    const savedSelections = readEquippedWeaponSelections(session.user.sub);
    setCraftedWeapons([]);
    setWeaponsLoaded(false);
    setEquippedWeaponIds(savedSelections);
    engineRef.current?.setEquippedWeapon(null);
    if (!fibulaSupabase || !cookingOnline) {
      setWeaponsLoading(false);
      return () => { active = false; };
    }
    setWeaponsLoading(true);
    void listMyWeapons(fibulaSupabase).then(items => {
      if (!active) return;
      const validSelections: EquippedWeaponSelections = {};
      for (const classId of ['guerreiro', 'mago', 'arqueiro', 'druida'] as const) {
        const selected = selectedWeaponForClass(items, savedSelections, classId);
        if (selected) validSelections[classId] = selected.id;
      }
      setCraftedWeapons(items);
      setWeaponsLoaded(true);
      setEquippedWeaponIds(validSelections);
      writeEquippedWeaponSelections(session.user.sub, validSelections);
      const activeClass = engineRef.current?.state.classId ?? characterPreferences[0] ?? characterPreferences[1] ?? 'guerreiro';
      const equipped = selectedWeaponForClass(items, validSelections, activeClass);
      engineRef.current?.setEquippedWeapon(equipped ? { model: equipped.model, damage: equipped.damage, attributes: equipped.attributes } : null);
      setWeaponFeedback('');
    }).catch(cause => {
      if (active) {
        engineRef.current?.setEquippedWeapon(null);
        setWeaponFeedback(cause instanceof Error ? cause.message : 'Não foi possível carregar as armas fabricadas.');
      }
    }).finally(() => { if (active) setWeaponsLoading(false); });
    return () => { active = false; };
  }, [session.user.sub, cookingOnline, statusOpen, characterPreferences[0], characterPreferences[1]]);

  // Único ponto que chama o RPC de revelação; usado pela Joalheria e pelo Baú.
  const revealClosedCoreOnServer = async (sourceItemId: string): Promise<string> => {
    if (!fibulaSupabase) throw new Error('Entre na sua conta e conecte-se para salvar a revelação.');
    const { data, error } = await fibulaSupabase.rpc('fibula_core_reveal', {
      p_item_id: sourceItemId,
    });
    if (error) throw new Error(error.message);
    if (!data || !Array.isArray(data.inventory) || typeof data.itemId !== 'string' || !data.itemId) {
      throw new Error('O servidor retornou uma revelação inválida.');
    }
    applyCookingInventory(data.inventory as HouseStorageStack[]);
    return data.itemId as string;
  };

  const openBauCraft = (item: HouseStorageStack) => {
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'weapon') return;
    setBauCraft({ sourceItemId: item.itemId, selection: {}, pickerSlot: null });
    setBauCraftMessage('');
    setBauAction(null);
  };

  const submitBauCraft = async () => {
    if (!bauCraft || bauCraftBusyRef.current || !fibulaSupabase) return;
    const parsed = parseCoreItemId(bauCraft.sourceItemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'weapon') return;
    const plan = planWeaponCraft({ core: parsed.core, selection: bauCraft.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready' });
    if (plan.blocked) {
      setBauCraftMessage(plan.message);
      return;
    }
    if (!lobbyChestItems.some(item => item.itemId === bauCraft.sourceItemId && item.quantity > 0)) {
      setBauCraftMessage('Este núcleo não está mais no Baú.');
      return;
    }
    bauCraftBusyRef.current = true;
    setBauCraftBusy(true);
    setBauCraftMessage('Fabricando…');
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftWeapon(fibulaSupabase, plan.model, plan.tier, bauCraft.sourceItemId);
      applyCookingInventory(result.inventory.map(stack => ({ itemId: stack.itemId, quantity: stack.quantity })));
      const materials = plan.rows.map(row => itemLabel(row.selectedItemId ?? ''));
      setBauCraft(null);
      setBauCraftMessage('');
      setBauCraftResult({ weapon: result.weapon, materials });
      try {
        const refreshedWeapons = await listMyWeapons(fibulaSupabase);
        if (!refreshedWeapons.some(weapon => weapon.id === result.weapon.id)) {
          throw new Error('A fabricação foi confirmada, mas a arma recém-criada não apareceu na lista do servidor. Não tente fabricá-la novamente; atualize o Arsenal e confira o inventário.');
        }
        setCraftedWeapons(refreshedWeapons);
      } catch (cause) {
        setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível atualizar a lista de armas.');
      }
    } catch (cause) {
      setBauCraftMessage(cause instanceof Error ? cause.message : 'Não foi possível fabricar a arma.');
      if (serverCallMade) await refreshLobbyChestFromCloud();
    } finally {
      bauCraftBusyRef.current = false;
      setBauCraftBusy(false);
    }
  };

  const openBauArmorCraft = (item: HouseStorageStack) => {
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'armor' || !armorPieceFromCore(parsed.core)) return;
    setBauArmor({ sourceItemId: item.itemId, selection: {}, pickerSlot: null });
    setBauArmorMessage('');
    setBauAction(null);
  };

  const submitBauArmorCraft = async () => {
    if (!bauArmor || bauArmorBusyRef.current || !fibulaSupabase) return;
    const parsed = parseCoreItemId(bauArmor.sourceItemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'armor') return;
    const plan = planArmorCraft({ core: parsed.core, selection: bauArmor.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready' });
    if (plan.blocked || !plan.piece || !plan.type || !plan.lining) {
      setBauArmorMessage(plan.message || 'Escolha os materiais nos espaços da receita.');
      return;
    }
    if (!lobbyChestItems.some(item => item.itemId === bauArmor.sourceItemId && item.quantity > 0)) {
      setBauArmorMessage('Este núcleo não está mais no Baú.');
      return;
    }
    bauArmorBusyRef.current = true;
    setBauArmorBusy(true);
    setBauArmorMessage('Fabricando…');
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftArmor(fibulaSupabase, plan.piece, plan.type, plan.lining, bauArmor.sourceItemId);
      applyCookingInventory(result.inventory.map(stack => ({ itemId: stack.itemId, quantity: stack.quantity })));
      setCraftedArmors(current => [result.armor, ...current.filter(item => item.id !== result.armor.id)].slice(0, 50));
      setBauArmor(null);
      setBauArmorMessage('');
      setBauArmorResult(result.armor);
    } catch (cause) {
      setBauArmorMessage(cause instanceof Error ? cause.message : 'Não foi possível fabricar a armadura.');
      if (serverCallMade) await refreshLobbyChestFromCloud();
    } finally {
      bauArmorBusyRef.current = false;
      setBauArmorBusy(false);
    }
  };

  const openBauAccessoryCraft = (item: HouseStorageStack) => {
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'accessory' || !JEWELRY_ACCESSORY_TYPE_LABELS[parsed.core.equipmentType ?? '']) return;
    setBauAccessory({ sourceItemId: item.itemId, selection: {}, pickerSlot: null });
    setBauAccessoryMessage('');
    setBauAction(null);
  };

  const submitBauAccessoryCraft = async () => {
    if (!bauAccessory || bauAccessoryBusyRef.current || !fibulaSupabase || !session.user.sub) return;
    const parsed = parseCoreItemId(bauAccessory.sourceItemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'accessory') return;
    const plan = planAccessoryCraft({ core: parsed.core, selection: bauAccessory.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready' });
    if (plan.blocked || !plan.type || !plan.lining) {
      setBauAccessoryMessage(plan.message || 'Escolha os materiais nos espaços da receita.');
      return;
    }
    if (!lobbyChestItems.some(item => item.itemId === bauAccessory.sourceItemId && item.quantity > 0)) {
      setBauAccessoryMessage('Este núcleo não está mais no Baú.');
      return;
    }
    bauAccessoryBusyRef.current = true;
    setBauAccessoryBusy(true);
    setBauAccessoryMessage('Fabricando…');
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftAccessory(fibulaSupabase, plan.lining, bauAccessory.sourceItemId);
      if (result.accessory.type !== plan.type) throw new Error('O tipo do acessório retornado não corresponde ao núcleo selecionado.');
      applyCookingInventory(result.inventory as HouseStorageStack[]);
      setCraftedAccessories(current => [result.accessory, ...current.filter(item => item.id !== result.accessory.id)].slice(0, 50));
      setBauAccessory(null);
      setBauAccessoryMessage('');
      setBauAccessoryResult(result.accessory);
      void listMyAccessories(fibulaSupabase).then(items => {
        setCraftedAccessories(items);
        setAccessoriesLoaded(true);
        setAccessoriesLoadedForUserId(session.user.sub);
      }).catch(() => {
        setCookingFeedback('Acessório salvo no servidor, mas não foi possível atualizar a lista do Arsenal agora.');
      });
    } catch (cause) {
      setBauAccessoryMessage(cause instanceof Error ? cause.message : 'Não foi possível fabricar o acessório.');
      if (serverCallMade) await refreshLobbyChestFromCloud();
    } finally {
      bauAccessoryBusyRef.current = false;
      setBauAccessoryBusy(false);
    }
  };

  const openBauReveal = (item: HouseStorageStack) => {
    const parsed = parseCoreItemId(item.itemId);
    if (parsed?.kind !== 'closed') return;
    setBauReveal({ sourceItemId: item.itemId, rarity: parsed.rarity });
    setBauRevealMessage('');
    setBauAction(null);
  };

  const submitBauReveal = async () => {
    if (!bauReveal || bauRevealBusyRef.current) return;
    const plan = planCoreReveal({ rarity: bauReveal.rarity, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready' });
    if (plan.blocked) {
      setBauRevealMessage(plan.message);
      return;
    }
    const stillThere = lobbyChestItems.some(item => item.itemId === bauReveal.sourceItemId && item.quantity > 0);
    if (!stillThere) {
      setBauRevealMessage('Este núcleo não está mais no Baú.');
      return;
    }
    bauRevealBusyRef.current = true;
    setBauRevealBusy(true);
    setBauRevealMessage('Salvando a revelação…');
    try {
      const revealedItemId = await revealClosedCoreOnServer(bauReveal.sourceItemId);
      setBauReveal(null);
      setBauRevealMessage('');
      setBauRevealResultId(revealedItemId);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível salvar a revelação.';
      await refreshLobbyChestFromCloud();
      setBauRevealMessage(message);
    } finally {
      bauRevealBusyRef.current = false;
      setBauRevealBusy(false);
    }
  };

  const revealCoreFromChest = async (itemId: string) => {
    if (jewelryActionBusy || lobbyChestStatus !== 'ready') return;
    if (!cookingOnline) {
      setJewelryFeedback('Sem internet: revelar núcleos exige conexão.');
      return;
    }
    const parsed = parseCoreItemId(itemId);
    if (parsed?.kind !== 'closed') return;
    if (jewelryCottonSelection < JEWELRY_POLISH_COTTON_COST) {
      setJewelryFeedback('Selecione 5 algodões da mesma raridade para revelar.');
      return;
    }
    const source = lobbyChestItems.find(item => {
      const candidate = parseCoreItemId(item.itemId);
      return candidate?.kind === 'closed' && candidate.rarity === parsed.rarity && item.quantity > 0;
    });
    if (!source) return;
    const cottonItemId = weaponMaterialItemId('cotton', parsed.rarity);
    const cottonAvailable = lobbyChestItems.reduce((total, item) => item.itemId === cottonItemId ? total + item.quantity : total, 0);
    if (cottonAvailable < JEWELRY_POLISH_COTTON_COST) {
      const rarityLabel = JEWELRY_RARITY_LABELS[parsed.rarity] ?? parsed.rarity;
      setJewelryFeedback(`Faltam ${JEWELRY_POLISH_COTTON_COST - cottonAvailable} algodões ${rarityLabel} para revelar.`);
      return;
    }
    if (!fibulaSupabase || !session.user.sub) {
      setJewelryFeedback('Entre na sua conta e conecte-se para salvar a revelação.');
      return;
    }
    setJewelryActionBusy(true);
    setJewelryFeedback('Salvando a revelação…');
    try {
      const revealedItemId = await revealClosedCoreOnServer(source.itemId);
      setSelectedJewelryCoreId(revealedItemId);
      setJewelryCottonSelection(0);
      setJewelryAccessoryBronzeSelection(0);
      setJewelryAccessoryLiningSelection(0);
      setJewelryAccessoryLining('linho');
      setJewelryResultCoreId(revealedItemId);
      setJewelryFeedback('Núcleo revelado e salvo no Baú.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível salvar a revelação.';
      await refreshLobbyChestFromCloud();
      setJewelryFeedback(message);
    } finally {
      setJewelryActionBusy(false);
    }
  };
  const craftAccessoryFromChest = async (itemId: string) => {
    if (jewelryActionBusy || lobbyChestStatus !== 'ready') return;
    if (!cookingOnline) {
      setJewelryFeedback('Sem internet: fabricar acessórios exige conexão.');
      return;
    }
    const parsed = parseCoreItemId(itemId);
    if (parsed?.kind !== 'revealed' || parsed.core.category !== 'accessory') return;
    const source = lobbyChestItems.find(item => item.itemId === itemId);
    if (!source) {
      setJewelryFeedback('Este núcleo não está mais no Baú. Atualize a lista.');
      return;
    }
    const typeLabel = JEWELRY_ACCESSORY_TYPE_LABELS[parsed.core.equipmentType ?? ''];
    if (!typeLabel) {
      setJewelryFeedback('O núcleo não possui um tipo válido de acessório.');
      return;
    }
    const step = JEWELRY_ACCESSORY_RARITY_STEPS[parsed.core.rarity];
    const bronzeRequired = 3 + step;
    const liningRequired = 8 + step;
    const bronzeItemId = weaponMaterialItemId('bronze', parsed.core.rarity);
    const liningItemId = weaponMaterialItemId(jewelryAccessoryLining === 'linho' ? 'linen' : 'refined_leather', parsed.core.rarity);
    const bronzeAvailable = lobbyChestItems.reduce((total, item) => item.itemId === bronzeItemId ? total + item.quantity : total, 0);
    const liningAvailable = lobbyChestItems.reduce((total, item) => item.itemId === liningItemId ? total + item.quantity : total, 0);
    if (bronzeAvailable < bronzeRequired) {
      setJewelryFeedback(`Faltam ${bronzeRequired - bronzeAvailable} barras de bronze ${JEWELRY_RARITY_LABELS[parsed.core.rarity]}.`);
      return;
    }
    if (liningAvailable < liningRequired) {
      const liningName = jewelryAccessoryLining === 'linho' ? 'linho' : 'couro refinado';
      setJewelryFeedback(`Faltam ${liningRequired - liningAvailable} unidades de ${liningName} ${JEWELRY_RARITY_LABELS[parsed.core.rarity]}.`);
      return;
    }
    if (jewelryAccessoryBronzeSelected < bronzeRequired || jewelryAccessoryLiningSelected < liningRequired) {
      setJewelryFeedback('Selecione no Baú as quantidades de bronze e da alça indicadas nos slots.');
      return;
    }
    if (!fibulaSupabase || !session.user.sub) {
      setJewelryFeedback('Entre na sua conta e conecte-se para fabricar o acessório.');
      return;
    }
    const previewSession = jewelryPreviewSessionRef.current;
    setJewelryActionBusy(true); setJewelryFeedback(''); setJewelryProductionPreview(null);
    let serverCallMade = false;
    try {
      await prepareHouseBeforeCraft();
      serverCallMade = true;
      const result = await craftAccessory(fibulaSupabase, jewelryAccessoryLining, itemId);
      if (result.accessory.type !== parsed.core.equipmentType) throw new Error('O tipo do acessório retornado não corresponde ao núcleo selecionado.');
      const nextInventory = result.inventory as HouseStorageStack[];
      applyCookingInventory(nextInventory);
      setCraftedAccessories(current => [result.accessory, ...current.filter(item => item.id !== result.accessory.id)].slice(0, 50));
      if (jewelryPreviewSessionRef.current === previewSession) setJewelryProductionPreview({ kind: 'accessory', accessory: result.accessory });
      setSelectedJewelryCoreId(null); setJewelryResultCoreId(null);
      setJewelryCottonSelection(0); setJewelryAccessoryBronzeSelection(0);
      setJewelryAccessoryLiningSelection(0); setJewelryAccessoryLining('linho');
      setJewelryFeedback(`${typeLabel} fabricado e salvo no Arsenal.`);
      void listMyAccessories(fibulaSupabase).then(items => {
        setCraftedAccessories(items);
        setAccessoriesLoaded(true);
        setAccessoriesLoadedForUserId(session.user.sub);
      }).catch(() => {
        setJewelryFeedback('Acessório salvo no servidor, mas não foi possível atualizar a lista do Arsenal agora.');
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível fabricar o acessório.';
      if (serverCallMade && !await refreshLobbyChestFromCloud()) setJewelryFeedback(message + ' Não foi possível recarregar o Baú da nuvem.');
      else setJewelryFeedback(message);
    } finally { setJewelryActionBusy(false); }
  };
  const addCookingIngredientUnit = (itemId: string) => {
    const stack = cookingIngredientStacks.find(item => item.itemId === itemId);
    if (!stack) return;
    const existing = panCookingSelections.find(item => item.itemId === itemId);
    const nextVarieties = panCookingSelections.length + (existing ? 0 : 1);
    if ((!existing && panCookingSelections.length >= 4)
      || cookingSelectedTotal >= getCookingCapacity(nextVarieties)
      || (existing?.quantity ?? 0) >= stack.quantity) return;
    setPanCookingSelections(current => {
      const selected = current.find(item => item.itemId === itemId);
      return selected ? current.map(item => item.itemId === itemId ? { ...item, quantity: item.quantity + 1 } : item)
        : [...current, { itemId, quantity: 1 }];
    });
    setCookingFeedback('');
  };
  const removeCookingIngredientUnit = (itemId: string) => {
    const selected = panCookingSelections.find(item => item.itemId === itemId);
    if (!selected) return;
    const nextTotal = cookingSelectedTotal - 1;
    const nextVarieties = panCookingSelections.length - (selected.quantity === 1 ? 1 : 0);
    if (nextTotal > getCookingCapacity(nextVarieties)) return;
    setPanCookingSelections(current => current.flatMap(item => item.itemId !== itemId ? [item]
      : item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : []));
    setCookingFeedback('');
  };
  const applyCookingServerState = (result: CookingServerState) => {
    setPreparedCookingMeals(result.prepared);
    setReadyCookingMeals(result.ready);
    setPendingCookingMeals(result.pending);
    const receivedAt = Date.now();
    const offset = result.now_ms - receivedAt;
    setCookingClockOffset(offset);
    setCookingClock(receivedAt + offset);
  };
  const requireCookingConnection = () => {
    if (!cookingOnline || !fibulaSupabase) {
      setCookingFeedback('Sem conexão: cozinhar exige internet.');
      return false;
    }
    return true;
  };
  const refreshCookingState = async () => {
    if (!cookingOnline || !fibulaSupabase) {
      setCookingFeedback('Sem conexão: cozinhar exige internet.');
      throw new Error('Sem conexão: cozinhar exige internet.');
    }
    const result = await getCookingServerState(fibulaSupabase);
    applyCookingServerState(result);
    return result;
  };

  const openChristmasGift = async () => {
    if (christmasGiftOpeningLockRef.current) return;
    if (!isChristmasOpeningOpen(new Date())) {
      setBauAction(current => current?.kind === 'item'
        ? { ...current, christmasMessage: 'Aguarde o Natal' } : current);
      return;
    }
    if (!cookingOnline || !fibulaSupabase) {
      setBauAction(current => current?.kind === 'item'
        ? { ...current, christmasMessage: 'Sem internet: abrir presentes exige conexão.' } : current);
      return;
    }
    if (lobbyChestStatus !== 'ready') {
      setBauAction(current => current?.kind === 'item'
        ? { ...current, christmasMessage: 'Aguarde a sincronização do Baú.' } : current);
      return;
    }
    christmasGiftOpeningLockRef.current = true;
    setChristmasGiftOpeningBusy(true);
    setBauAction(current => current?.kind === 'item' ? { ...current, christmasMessage: '' } : current);
    try {
      // Primeiro confirma todas as operações locais pendentes e, em seguida,
      // substitui o snapshot pelo inventário autoritativo da nuvem.
      await prepareHouseBeforeCraft();
      if (!await refreshLobbyChestFromCloud()) {
        throw new Error('Não foi possível sincronizar o Baú com o servidor. Tente novamente quando a conexão estiver estável.');
      }
      const { data, error } = await fibulaSupabase.rpc('fibula_christmas_open_gift');
      if (error) throw new Error(error.message || 'Não foi possível abrir o presente.');
      const result = parseChristmasGiftOpenResult(data);
      applyCookingInventory(result.inventory);
      applyCookingServerState(result.cooking);
      if (result.kind === 'equipment') {
        if ('weapon' in result.reward) {
          const giftedWeaponId = (result.reward as { weapon: CraftedWeapon }).weapon.id;
          try {
            const weapons = await listMyWeapons(fibulaSupabase);
            setCraftedWeapons(weapons);
            if (!weapons.some(item => item.id === giftedWeaponId)) {
              setWeaponFeedback('O presente foi aberto, mas a arma ainda não apareceu na lista do Arsenal. Atualize o Arsenal para conferir.');
            }
          } catch {
            setWeaponFeedback('O presente foi aberto, mas não foi possível atualizar a lista de armas do Arsenal.');
          }
        } else {
          const giftedArmorId = (result.reward as { armor: CraftedArmor }).armor.id;
          try {
            const armors = await listMyArmors(fibulaSupabase);
            setCraftedArmors(armors);
            if (!armors.some(item => item.id === giftedArmorId)) {
              setAnvilArmorFeedback('O presente foi aberto, mas a armadura ainda não apareceu na lista do Arsenal. Atualize o Arsenal para conferir.');
            }
          } catch {
            setAnvilArmorFeedback('O presente foi aberto, mas não foi possível atualizar a lista de armaduras do Arsenal.');
          }
        }
      }
      setChristmasGiftResult(result);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Não foi possível abrir o presente.';
      if (message.includes('Nenhum presente no Baú')) {
        await refreshLobbyChestFromCloud();
      }
      setBauAction(current => current?.kind === 'item'
        ? { ...current, christmasMessage: message } : current);
    } finally {
      christmasGiftOpeningLockRef.current = false;
      setChristmasGiftOpeningBusy(false);
    }
  };
  useEffect(() => {
    if (!showStart && activeGameRoute.page !== 'fogao' && !chestOpen) return;
    let active = true;
    void refreshCookingState().catch(cause => {
      if (active) setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível sincronizar a cozinha.');
    });
    return () => { active = false; };
  }, [showStart, activeGameRoute.page, chestOpen, cookingOnline, session.user.sub]);

  const prepareCookingMeal = async () => {
    if (!requireCookingConnection()) return;
    if (preparedCookingMeals.length >= 3) {
      setCookingFeedback('Os três espaços de produção estão ocupados.');
      return;
    }
    if (!panCookingSelections.length) { setCookingFeedback('Escolha os ingredientes para a receita.'); return; }
    const ingredients = panCookingSelections.map(item => ({ itemId: item.itemId, quantity: item.quantity }));
    const recipeError = getPanMealError(ingredients);
    if (recipeError) {
      setCookingFeedback(recipeError);
      return;
    }
    const meal = getPanMeal(ingredients);
    if (!meal) {
      setCookingFeedback('Não foi possível preparar esta receita.');
      return;
    }
    try {
      const result = await startCookingProduction(fibulaSupabase!, meal);
      applyCookingInventory(result.inventory);
      applyCookingServerState(result);
      setPanCookingSelections([]);
      setCookingFeedback('Produção iniciada: ' + meal.name + '.');
    } catch (cause) {
      setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível iniciar a produção.');
    }
  };
  const collectPreparedCookingMeal = async (meal: CookingMeal) => {
    if (!requireCookingConnection()) return;
    if ((meal.productionReadyAt ?? 0) > Date.now() + cookingClockOffset) return;
    try {
      applyCookingServerState(await collectCookingMeal(fibulaSupabase!, meal.id));
      setCookingFeedback(meal.name + ' foi para a aba Refeições do Baú.');
    } catch (cause) {
      setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível coletar a refeição.');
    }
  };
  const queueReadyCookingMeal = async (meal: CookingMeal) => {
    if (!requireCookingConnection()) return;
    try {
      applyCookingServerState(await queueCookingMeal(fibulaSupabase!, meal.id));
    } catch (cause) {
      setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível reservar a refeição.');
    }
  };
  const returnPendingCookingMeal = async (meal: CookingMeal) => {
    if (!requireCookingConnection()) return;
    try {
      applyCookingServerState(await returnCookingMeal(fibulaSupabase!, meal.id));
    } catch (cause) {
      setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível devolver a refeição.');
    }
  };
  const consumeReadyCookingMeal = async (meal: CookingMeal) => {
    if (!requireCookingConnection()) return;
    const engine = engineRef.current;
    if (!houseAccessible || !engine) return;
    if (engine.state.activeMeals.some(active => active.slot === meal.slot)) {
      window.alert('Você já tem uma refeição deste tipo ativa.');
      return;
    }
    try {
      const result = await consumeReadyCookingMealOnServer(fibulaSupabase!, meal.id);
      if (!engine.activateCookingMeal(result.meal)) {
        window.alert('Não foi possível ativar a refeição. O espaço pode já estar ocupado.');
      }
      applyCookingServerState(result);
    } catch (cause) {
      setCookingFeedback(cause instanceof Error ? cause.message : 'Não foi possível consumir a refeição.');
    }
  };
  const loadPendingCookingMeals = async (): Promise<CookingMeal[]> => {
    if (!cookingOnline || !fibulaSupabase) {
      throw new Error('Sem conexão: não é possível confirmar as refeições pendentes. A partida não foi iniciada.');
    }
    try {
      const result = await takePendingCookingMeals(fibulaSupabase);
      const receivedAt = Date.now();
      const offset = result.now_ms - receivedAt;
      setCookingClockOffset(offset);
      setCookingClock(receivedAt + offset);
      setPendingCookingMeals([]);
      return result.meals;
    } catch (cause) {
      throw new Error((cause instanceof Error ? cause.message : 'Não foi possível carregar as refeições pendentes.')
        + ' A partida não foi iniciada; as refeições permanecem no servidor.');
    }
  };

  const prepareEquippedWeaponForClass = async (engine: GameEngine, classId: ClassId) => {
    engine.setEquippedWeapon(null);
    if (!fibulaSupabase || !cookingOnline) return;
    try {
      const items = await listMyWeapons(fibulaSupabase);
      const saved = readEquippedWeaponSelections(session.user.sub);
      const valid: EquippedWeaponSelections = {};
      for (const candidateClass of ['guerreiro', 'mago', 'arqueiro', 'druida'] as const) {
        const selected = selectedWeaponForClass(items, saved, candidateClass);
        if (selected) valid[candidateClass] = selected.id;
      }
      setCraftedWeapons(items);
      setEquippedWeaponIds(valid);
      writeEquippedWeaponSelections(session.user.sub, valid);
      const selected = selectedWeaponForClass(items, valid, classId);
      engine.setEquippedWeapon(selected ? { model: selected.model, damage: selected.damage, attributes: selected.attributes } : null);
    } catch {
      // Sem uma lista validada nesta sessão, a partida segue sem arma fabricada equipada.
      engine.setEquippedWeapon(null);
    }
  };

  const beginLobbyPlay = async () => {
    if (!(await ensureAllowed())) return;
    if (landscapeMode && Capacitor.getPlatform() === 'web') {
      const stage = canvasRef.current?.parentElement;
      if (stage?.requestFullscreen && !document.fullscreenElement) {
        void stage.requestFullscreen().catch(error => {
          console.warn('[Fíbula] Não foi possível abrir a partida em tela cheia.', error);
        });
      }
    }
    if (duoPeer) {
      if (duoPeer.role === 'host' && duoPeer.status === 'connected' && duoPeer.peerReady) {
        duoStartActionRef.current?.();
      }
      return;
    }
    void startGame();
  };

  const handleLobbyPlay = async () => {
    if (!(await ensureAllowed())) return;
    if (duoPeer && (duoPeer.role !== 'host' || duoPeer.status !== 'connected' || !duoPeer.peerReady)) return;
    const role = duoPeer ? 'leader' : 'solo';
    if (adventurerGuideEnabled && !adventurerGuideFinishedHidden && !lobbyTutorialDismissedRef.current && !readTutorialDismissed()) {
      openLobbyTutorial(role);
      return;
    }
    beginLobbyPlay();
  };

  const handleLobbyReady = async () => {
    if (!(await ensureAllowed()) || duoPeer?.role !== 'guest' || duoPeer.status !== 'connected' || duoPeer.matchId) return;
    if (!duoPeer.selfReady && adventurerGuideEnabled && !adventurerGuideFinishedHidden
      && !lobbyTutorialDismissedRef.current && !readTutorialDismissed()) {
      duoReadyActionRef.current?.();
      openLobbyTutorial('guest');
      return;
    }
    duoReadyActionRef.current?.();
  };

  const confirmLobbyTutorial = (doNotShowAgain: boolean) => {
    if (doNotShowAgain) saveTutorialDismissed(true);
    const role = lobbyTutorialStateRef.current.role;
    const effect = transitionTutorial({
      type: 'CONFIRM',
      // The FriendsModal performs the authoritative server revalidation before Duo start.
      partnerReady: role === 'leader' ? duoPeer?.peerReady === true : true,
    });
    if (effect === 'start') beginLobbyPlay();
  };

  useEffect(() => {
    if (duoPeer?.matchId && lobbyTutorialStateRef.current.status === 'open'
      && lobbyTutorialStateRef.current.role === 'guest') {
      transitionTutorial({ type: 'LEADER_STARTED' });
    }
  }, [duoPeer?.matchId]);

  useEffect(() => {
    if (lobbyTutorialStateRef.current.status !== 'open'
      || lobbyTutorialStateRef.current.role !== 'leader') return;
    if (!duoPeer || duoPeer.status !== 'connected' || duoPeer.matchId) {
      closeLobbyTutorialWithoutStart();
    }
  }, [duoPeer?.roomId, duoPeer?.status, duoPeer?.matchId]);

  const stopPerfTelemetry = (runtime: ActivePerfTelemetry) => {
    runtime.stopped = true;
    runtime.enabled = false;
    try { runtime.observer?.disconnect(); } catch { /* Telemetria nunca interfere na partida. */ }
    runtime.observer = null;
    runtime.recorder = null;
    if (perfTelemetryRef.current === runtime) perfTelemetryRef.current = null;
  };

  const readPerfHeapMb = (): number => {
    try {
      const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory;
      return memory && typeof memory.usedJSHeapSize === 'number' && Number.isFinite(memory.usedJSHeapSize)
        ? memory.usedJSHeapSize / (1024 * 1024) : 0;
    } catch {
      return 0;
    }
  };

  const discardPerfWindow = (runtime: ActivePerfTelemetry) => {
    try { runtime.observer?.disconnect(); } catch { /* Ignora indisponibilidade do observador. */ }
    runtime.observer = null;
    runtime.recorder = null;
    runtime.windowPhase = null;
    runtime.windowNightNumber = 0;
  };

  const closePerfWindow = (runtime: ActivePerfTelemetry) => {
    const recorder = runtime.recorder;
    const phase = runtime.windowPhase;
    if (!recorder || !phase || recorder.count === 0) {
      discardPerfWindow(runtime);
      return;
    }
    try { runtime.observer?.disconnect(); } catch { /* Ignora indisponibilidade do observador. */ }
    runtime.observer = null;
    const canvas = canvasRef.current;
    const client = fibulaSupabase;
    const reportWindow = {
      phase,
      nightNumber: runtime.windowNightNumber,
      seconds: Math.min(60, Math.max(0, (performance.now() - runtime.windowStartedAt) / 1000)),
    };
    const runtimeMetrics = {
      longTasks: runtime.longTasks,
      heapStartMb: runtime.heapStartMb,
      heapEndMb: readPerfHeapMb(),
      reactRenders: Math.max(0, reactRenderCountRef.current - runtime.renderStart),
    };
    const device = {
      platform: Capacitor.getPlatform(),
      app_version: import.meta.env.VITE_APP_VERSION || '0.1.0',
      version_code: Number(import.meta.env.VITE_ANDROID_VERSION_CODE || 0) || 0,
      user_agent: navigator.userAgent.slice(0, 200),
      hardware_concurrency: navigator.hardwareConcurrency || 0,
      device_memory_gb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0,
      dpr: window.devicePixelRatio || 1,
      window_w: window.innerWidth,
      window_h: window.innerHeight,
      canvas_css_w: canvas?.clientWidth || 0,
      canvas_css_h: canvas?.clientHeight || 0,
      buffer_w: canvas?.width || 0,
      buffer_h: canvas?.height || 0,
      zoom: zoomRef.current,
      night_layer: nightLayerCanvasModeRef.current ? 'canvas' as const : 'css' as const,
    };
    const mode = runtime.mode;
    runtime.recorder = null;
    runtime.windowPhase = null;
    runtime.windowNightNumber = 0;
    const sendReport = () => {
      try {
        const payload = buildPerfTelemetryPayload(recorder, reportWindow, mode, runtimeMetrics, device);
        void callPerfTelemetrySafely(async () => {
          if (!client) return null;
          const { data, error } = await client.rpc('fibula_record_perf_report', { p_report: payload });
          return error ? null : data;
        }).then(status => {
          if (status === 'disabled' || status === 'rate_limited') stopPerfTelemetry(runtime);
        });
      } catch {
        stopPerfTelemetry(runtime);
      }
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    };
    try {
      if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(sendReport, { timeout: 1500 });
      else window.setTimeout(sendReport, 0);
    } catch {
      window.setTimeout(sendReport, 0);
    }
  };

  const openPerfWindow = (runtime: ActivePerfTelemetry) => {
    runtime.recorder = createPerfRecorder(18000);
    runtime.windowPhase = runtime.scheduler.activePhase;
    runtime.windowNightNumber = runtime.scheduler.nightNumber;
    runtime.windowStartedAt = performance.now();
    runtime.lastRafTimestamp = 0;
    runtime.longTasks = 0;
    runtime.heapStartMb = readPerfHeapMb();
    runtime.renderStart = reactRenderCountRef.current;
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        runtime.observer = new PerformanceObserver(list => {
          runtime.longTasks += list.getEntries().length;
        });
        runtime.observer.observe({ entryTypes: ['longtask'] });
      } catch {
        runtime.observer = null;
      }
    }
  };

  const processPerfTelemetryEvents = (runtime: ActivePerfTelemetry, events: number) => {
    try {
      if (events & PERF_WINDOW_CLOSE) closePerfWindow(runtime);
      else if (events & PERF_WINDOW_DISCARD) discardPerfWindow(runtime);
      if ((events & PERF_WINDOW_OPEN) && !runtime.stopped) openPerfWindow(runtime);
    } catch {
      stopPerfTelemetry(runtime);
    }
  };

  const finishPerfTelemetry = (engine: GameEngine) => {
    const runtime = perfTelemetryRef.current;
    if (!runtime) {
      perfTelemetryCheckStartedRef.current = false;
      return;
    }
    try {
      if (runtime.enabled && !runtime.stopped) {
        processPerfTelemetryEvents(runtime, runtime.scheduler.finish(engine.state.elapsed));
      }
    } catch {
      // A telemetria é opcional e não pode afetar a finalização da partida.
    } finally {
      stopPerfTelemetry(runtime);
      perfTelemetryCheckStartedRef.current = false;
    }
  };

  const startPerfTelemetry = (mode: 'solo' | 'duo') => {
    try {
      const engine = engineRef.current;
      const client = fibulaSupabase;
      if (!engine || !client || perfTelemetryCheckStartedRef.current) return;
      perfTelemetryCheckStartedRef.current = true;
      const runtime: ActivePerfTelemetry = {
        mode,
        scheduler: createPerfWindowScheduler(engine.state.dayNight === 'day' && !engine.state.startedAtNight),
        enabled: false,
        stopped: false,
        recorder: null,
        windowPhase: null,
        windowNightNumber: 0,
        windowStartedAt: 0,
        lastRafTimestamp: 0,
        longTasks: 0,
        heapStartMb: 0,
        renderStart: reactRenderCountRef.current,
        observer: null,
      };
      perfTelemetryRef.current = runtime;
      void (async () => {
        const checkStartedAt = performance.now();
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const result = await Promise.race([
          callPerfTelemetrySafely(() => client.rpc('fibula_perf_should_record')),
          new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 3000); }),
        ]);
        if (timeout !== undefined) clearTimeout(timeout);
        if (perfTelemetryRef.current !== runtime) return;
        if (!result || result.error || result.data !== true || performance.now() - checkStartedAt > 3000) {
          stopPerfTelemetry(runtime);
          return;
        }
        runtime.enabled = true;
      })();
    } catch {
      const runtime = perfTelemetryRef.current;
      if (runtime) stopPerfTelemetry(runtime);
    }
  };

  const startGame = async () => {
    const engine = engineRef.current;
    if (!engine || gameStartedRef.current || gameStartPendingRef.current) return;
    gameStartPendingRef.current = true;
    try {
      if (!fibulaSupabase || !session.user.sub) {
        throw new Error('Entre na sua conta e conecte-se à internet para iniciar uma partida com progresso validado.');
      }
      if (houseDeathFinalizeRef.current) await houseDeathFinalizeRef.current;
      await confirmHouseSnapshotBeforeMatch(engine);
      const sessionId = await startSoloMatchSession(fibulaSupabase);
      matchSessionIdRef.current = sessionId;
      beginSoloMatchHeartbeat(sessionId);
      const accountProfile = await loadAccountProgress();
      const currentAccountLevel = Math.max(0, Number(accountProfile.level) || 0);
      setAccountLevel(currentAccountLevel);
      engine.setAccountLevel(currentAccountLevel);
      engine.configureSoloMatch();
      matchSummaryHandledRef.current = false;
      houseMatchClosedRef.current = false;
      const selectedClass = characterPreferences[0] ?? characterPreferences[1] ?? 'guerreiro';
      engine.setClass(selectedClass);
      await prepareEquippedWeaponForClass(engine, selectedClass);
      if (CONFIG.rulesV2.armorCraftingEnabled) engine.setEquippedArmors(equippedArmorsRef.current[selectedClass] ?? {});
       engine.setEquippedAccessories(accessoryListReady ? equippedAccessoriesRef.current[selectedClass] ?? {} : {});
      if (houseSyncInFlightRef.current && (await houseSyncInFlightRef.current) !== 'done') {
        throw new Error('Não foi possível confirmar todas as alterações do Baú. A partida não foi iniciada.');
      }
      const startingMeals = await loadPendingCookingMeals();
      houseMatchActiveRef.current = true;
      houseMatchClosedRef.current = false;
      engine.activateStartingMeals(startingMeals);
      await preloadEssentialAssets();
      engine.start();
      void startChristmasTreeForMatch(engine);
      startPerfTelemetry('solo');
      const initialCartFlag = createInitialCartFlag();
      flagsRef.current = initialCartFlag ? [initialCartFlag] : [];
      setFlags(flagsRef.current);
      gameStartedRef.current = true;
      installGameBackGuard();
      setShowStart(false);
    } catch (error) {
      await abandonPendingSoloSessionAfterStartFailure();
      window.alert(error instanceof Error ? error.message : 'Não foi possível registrar o início da partida. Tente novamente.');
    } finally {
      gameStartPendingRef.current = false;
    }
  };
  useEffect(() => {
    const peer = duoPeer;
    if (!peer?.matchId || !fibulaSupabase || !session.user.sub
      || gameStartedRef.current || duoMatchStartingRef.current
      || duoStartedMatchIdRef.current === peer.matchId) return;
    let cancelled = false;
    let transport: DuoCycleTransport | null = null;
    duoMatchStartingRef.current = true;
    void (async () => {
      try {
        const engine = engineRef.current;
        if (!engine) throw new Error('O motor local ainda não está pronto.');
        if (houseDeathFinalizeRef.current) await houseDeathFinalizeRef.current;
        await confirmHouseSnapshotBeforeMatch(engine);
        const { data, error } = await fibulaSupabase.rpc('fibula_start_duo_session', { p_room_id: peer.roomId });
        if (error) throw error;
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('O servidor retornou dados inválidos para iniciar o Duo.');
        const payload = data as Record<string, unknown>;
        const matchId = payload.match_id;
        const playerSeed = payload.player_seed;
        const playerRole = payload.player_role;
        const nightNumber = payload.night_number;
        const initialTarget = payload.horde_target;
        if (matchId !== peer.matchId || !Number.isSafeInteger(playerSeed) || (playerSeed as number) < 1
          || (playerRole !== 'host' && playerRole !== 'guest')
          || !Number.isSafeInteger(nightNumber) || (nightNumber as number) < 1
          || !Number.isSafeInteger(initialTarget) || (initialTarget as number) < 0) {
          throw new Error('O servidor retornou uma configuração inválida para sua partida Duo.');
        }
        const role = playerRole as 'host' | 'guest';
        const firstNight = nightNumber as number;
        const firstTarget = initialTarget as number;
        if (firstTarget === 0) {
          duoStartedMatchIdRef.current = peer.matchId;
          setDuoNotice('Esta partida Duo já foi encerrada para você. Você voltou ao lobby e não pode retomar a mesma partida.');
          return;
        }
        const expectedFirstTarget = role === 'host'
          ? Math.ceil(duoHordeTotalForNight(firstNight) / 2)
          : Math.floor(duoHordeTotalForNight(firstNight) / 2);
        if (firstTarget !== expectedFirstTarget) throw new Error('O alvo inicial da horda recebido do servidor não corresponde às regras desta versão.');
        if (cancelled) return;

        let playerTimedOut = false;
        duoSoloFromNightRef.current = Number.MAX_SAFE_INTEGER;
        transport = new DuoCycleTransport(fibulaSupabase, matchId as string, session.user.sub, peer.friendId, serverState => {
          if (serverState.player_status === 'disconnected') {
            playerTimedOut = true;
            setDuoNotice('Sua conexão ficou ausente por mais de 15 segundos. Esta partida foi encerrada para você; voltou ao lobby.');
            houseMatchActiveRef.current = false;
            houseMatchClosedRef.current = true;
            houseDeathFinalizeRef.current = finalizeHouseAtMatchEnd(15_000);
            void (async () => {
              const chestSynced = await houseDeathFinalizeRef.current;
              if (!chestSynced) setCookingFeedback('Baú pendente: será enviado quando houver conexão.');
              setShowStart(true);
              setShowLobbyTransition(true);
              gameStartedRef.current = false;
              engine.configureSoloMatch();
              duoStartedMatchIdRef.current = peer.matchId;
              if (duoTransportRef.current === transport) duoTransportRef.current = null;
              await transport?.disconnect();
            })();
            return;
          }
          if (serverState.status === 'playing' && serverState.player_status === 'alive' && serverState.horde_target > 0) {
            const splitTarget = role === 'host'
              ? Math.ceil(duoHordeTotalForNight(serverState.current_night) / 2)
              : Math.floor(duoHordeTotalForNight(serverState.current_night) / 2);
            if (serverState.horde_target > splitTarget) {
              const localNight = engine.state.nightNumber;
              duoSoloFromNightRef.current = localNight < serverState.current_night
                ? serverState.current_night
                : serverState.current_night + 1;
            }
          }
          if (serverState.current_night > engine.state.nightNumber && engine.isWaitingForCooperativeNight) {
            engine.releaseCooperativeNight();
          }
          if (serverState.status === 'finished') setDuoNotice('A partida Duo foi encerrada.');
        }, cause => setDuoNotice(cause instanceof Error ? cause.message : 'Falha na comunicação da partida Duo.'));
        await transport.connect();
        if (playerTimedOut) {
          await transport.disconnect();
          return;
        }
        if (cancelled) {
          await transport.disconnect();
          return;
        }

        const duoAccountProfile = await loadAccountProgress();
        const duoAccountLevel = Math.max(0, Number(duoAccountProfile.level) || 0);
        setAccountLevel(duoAccountLevel);
        engine.setAccountLevel(duoAccountLevel);
        const duoSelectedClass = characterPreferences[0] ?? characterPreferences[1] ?? 'guerreiro';
        engine.setClass(duoSelectedClass);
        await prepareEquippedWeaponForClass(engine, duoSelectedClass);
        if (CONFIG.rulesV2.armorCraftingEnabled) engine.setEquippedArmors(equippedArmorsRef.current[duoSelectedClass] ?? {});
        engine.setEquippedAccessories(accessoryListReady ? equippedAccessoriesRef.current[duoSelectedClass] ?? {} : {});
        engine.configureCooperativeMatch(playerSeed as number, {
          waitForNightRelease: true,
          enemyAttributeMultiplierForNight: night => night >= duoSoloFromNightRef.current
            ? DUO_ENEMY_ATTRIBUTE_MULTIPLIER_ONE_ALIVE
            : DUO_ENEMY_ATTRIBUTE_MULTIPLIER_TWO_ALIVE,
          hordeTargetForNight: night => night >= duoSoloFromNightRef.current
            ? duoHordeTotalForNight(night)
            : role === 'host'
              ? Math.ceil(duoHordeTotalForNight(night) / 2)
              : Math.floor(duoHordeTotalForNight(night) / 2),
          onNightComplete: night => {
            void transport?.reportNightComplete(night).catch(cause => {
              setDuoNotice(cause instanceof Error ? cause.message : 'Não foi possível registrar a conclusão da noite Duo.');
            });
          },
        });
        duoTransportRef.current?.disconnect();
        duoTransportRef.current = transport;
        duoStartedMatchIdRef.current = peer.matchId;
        matchSessionIdRef.current = null;
        matchSummaryHandledRef.current = false;
        houseMatchClosedRef.current = false;
        adventurerGuideObjectivesRef.current = createNewMatchGuideObjectives(campProgressRef.current.objectives, campProgressRef.current.completedMissions);
    setAdventurerGuideObjectives(adventurerGuideObjectivesRef.current);
    setAdventurerGuideFinishedHidden(false);
        if (houseSyncInFlightRef.current && (await houseSyncInFlightRef.current) !== 'done') {
          throw new Error('Não foi possível confirmar todas as alterações do Baú. A partida não foi iniciada.');
        }
        const startingMeals = await loadPendingCookingMeals();
        houseMatchActiveRef.current = true;
        houseMatchClosedRef.current = false;
        await preloadEssentialAssets();
        engine.restart(startingMeals);
        void startChristmasTreeForMatch(engine);
        startPerfTelemetry('duo');
        const initialCartFlag = createInitialCartFlag();
        flagsRef.current = initialCartFlag ? [initialCartFlag] : [];
        setFlags(flagsRef.current);
        gameStartedRef.current = true;
        installGameBackGuard();
        setShowStart(false);
        setDuoNotice('Duo conectado. O avanço das noites agora depende da confirmação do servidor.');
      } catch (cause) {
        if (transport) await transport.disconnect();
        if (!cancelled) setDuoNotice(cause instanceof Error ? cause.message : 'Não foi possível iniciar seu mundo Duo.');
      } finally {
        duoMatchStartingRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
      if (transport && duoTransportRef.current !== transport) void transport.disconnect();
    };
  }, [duoPeer?.matchId, duoPeer?.roomId, duoPeer?.friendId, session.user.sub, characterPreferences]);

  const applyClassAndEquippedWeapon = (id: ClassId) => {
    if (!characterPreferences.includes(id)) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.setClass(id);
    const weapon = selectedWeaponForClass(craftedWeapons, equippedWeaponIds, id);
    engine.setEquippedWeapon(weapon ? { model: weapon.model, damage: weapon.damage, attributes: weapon.attributes } : null);
    if (CONFIG.rulesV2.armorCraftingEnabled) engine.setEquippedArmors(equippedArmorsRef.current[id] ?? {});
    engine.setEquippedAccessories(accessoryListReady ? equippedAccessoriesRef.current[id] ?? {} : {});
  };
  applyClassAndEquippedWeaponRef.current = applyClassAndEquippedWeapon;
  const equipCraftedWeapon = (weapon: CraftedWeapon) => {
    const ownerProfile = findEquipmentOwnerInOtherProfile(session.user.sub, weapon.id, getActiveProfileSlot(session.user.sub));
    if (ownerProfile !== null) {
      setWeaponFeedback('Este equipamento já está equipado no Perfil ' + ownerProfile + '.');
      return;
    }
    const classId = WEAPON_CLASS_BY_MODEL[weapon.model];
    const next = { ...equippedWeaponIds, [classId]: weapon.id };
    setEquippedWeaponIds(next);
    writeEquippedWeaponSelections(session.user.sub, next);
    if (engineRef.current?.state.classId === classId) {
      engineRef.current.setEquippedWeapon({ model: weapon.model, damage: weapon.damage, attributes: weapon.attributes });
    }
    setWeaponFeedback(arsenalWeaponLabels[weapon.model] + ' equipada.');
  };
  const unequipCraftedWeapon = (weapon: CraftedWeapon) => {
    const classId = WEAPON_CLASS_BY_MODEL[weapon.model];
    const next = { ...equippedWeaponIds };
    delete next[classId];
    setEquippedWeaponIds(next);
    writeEquippedWeaponSelections(session.user.sub, next);
    if (engineRef.current?.state.classId === classId) engineRef.current.setEquippedWeapon(null);
    setWeaponFeedback(arsenalWeaponLabels[weapon.model] + ' desequipada.');
  };
  const openArsenalArmorActions = (armor: CraftedArmor) => { setSelectedArsenalItemId(armor.id); setArmorActionArmor(armor); };
  const equipArsenalArmor = () => {
    if (!armorActionArmor) return;
    if (!activeArsenalClassId) return;
    const ownerProfile = findEquipmentOwnerInOtherProfile(session.user.sub, armorActionArmor.id, getActiveProfileSlot(session.user.sub));
    if (ownerProfile !== null) {
      setWeaponFeedback('Este equipamento já está equipado no Perfil ' + ownerProfile + '.');
      return;
    }
    const equippedElsewhere = PROFILE_CLASS_IDS.some(classId => classId !== activeArsenalClassId
      && Object.values(equippedArmorIds[classId] ?? {}).includes(armorActionArmor.id));
    if (equippedElsewhere) {
      setWeaponFeedback('Desequipe esta peça da outra classe antes de transferi-la.');
      return;
    }
    const next = equipArmorForClass(equippedArmorIds, activeArsenalClassId, armorActionArmor);
    setEquippedArmorIds(next);
    writeEquippedArmorSelections(session.user.sub, next);
    setWeaponFeedback(ARSENAL_ARMOR_PIECE_LABELS[armorActionArmor.piece] + ' equipada.');
    setSelectedArsenalItemId(null);
    setArmorActionArmor(null);
  };
  const unequipArsenalArmor = () => {
    if (!armorActionArmor) return;
    if (!activeArsenalClassId) return;
    const next = unequipArmorForClass(equippedArmorIds, activeArsenalClassId, armorActionArmor);
    setEquippedArmorIds(next);
    writeEquippedArmorSelections(session.user.sub, next);
    setWeaponFeedback(ARSENAL_ARMOR_PIECE_LABELS[armorActionArmor.piece] + ' desequipada.');
    setSelectedArsenalItemId(null);
    setArmorActionArmor(null);
  };
  const confirmArsenalArmorDeletion = async () => {
    const armor = armorActionArmor;
    if (!armor || armorDeleteBusy) return;
    if (!fibulaSupabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setWeaponFeedback('Não foi possível excluir agora. Tente de novo.');
      setArmorDeleteConfirmation(false);
      return;
    }
    setArmorDeleteBusy(true);
    try {
      const deleted = await deleteArmor(fibulaSupabase, armor.id);
      if (!deleted) throw new Error('A armadura não foi excluída.');
      const next = removeArmorFromSelections(equippedArmorIds, armor.id);
      if (JSON.stringify(next) !== JSON.stringify(equippedArmorIds)) {
        setEquippedArmorIds(next);
        writeEquippedArmorSelections(session.user.sub, next);
      }
      setCraftedArmors(current => current.filter(item => item.id !== armor.id));
      setWeaponFeedback('Armadura excluída.');
      setSelectedArsenalItemId(null);
      setArmorActionArmor(null);
      setArmorDeleteConfirmation(false);
    } catch {
      setWeaponFeedback('Não foi possível excluir agora. Tente de novo.');
      setArmorDeleteConfirmation(false);
    } finally {
      setArmorDeleteBusy(false);
    }
  };
  const openArsenalWeaponActions = (weapon: CraftedWeapon, equipped: boolean) => {
    setSelectedArsenalItemId(weapon.id);
    setArsenalActionItem({ kind: 'weapon', weapon, equipped });
  };
  const openArsenalEquipmentActions = (item: ArsenalEquipment, equipped: boolean) => {
    setSelectedArsenalItemId(item.id);
    setArsenalActionItem({ kind: 'equipment', item, equipped });
  };
  const openArsenalAccessoryActions = (accessory: CraftedAccessory, equipped = false) => {
    setSelectedArsenalItemId(accessory.id);
    setArsenalActionItem({ kind: 'accessory', accessory, equipped });
  };
  const showArsenalItemDetails = () => {
    const action = arsenalActionItem;
    if (!action) return;
    if (action.kind === 'accessory') {
      setAccessoryDetails(action.accessory);
    } else if (action.kind === 'weapon') {
      const comparison = selectedWeaponForClass(craftedWeapons, equippedWeaponIds, WEAPON_CLASS_BY_MODEL[action.weapon.model]);
      setWeaponInfoComparison(comparison);
      setWeaponInfoModal({ kind: 'weapon', weapon: action.weapon });
    } else {
      setWeaponInfoComparison(null);
      setWeaponInfoModal({ kind: 'equipment', item: action.item });
    }
    setArsenalActionItem(null);
  };
  const equipSelectedArsenalItem = () => {
    const action = arsenalActionItem;
    if (!action || !activeArsenalClassId) return;
    if (action.kind === 'accessory') {
      const ownerProfile = findEquipmentOwnerInOtherProfile(session.user.sub, action.accessory.id, getActiveProfileSlot(session.user.sub));
      if (ownerProfile !== null) { setWeaponFeedback('Este equipamento já está equipado no Perfil ' + ownerProfile + '.'); return; }
      const equippedElsewhere = PROFILE_CLASS_IDS.some(classId => classId !== activeArsenalClassId && Object.values(equippedAccessoryIds[classId] ?? {}).includes(action.accessory.id));
      if (equippedElsewhere) { setWeaponFeedback('Desequipe este acessório da outra classe antes de transferi-lo.'); return; }
      const next = equipAccessoryForClass(equippedAccessoryIds, activeArsenalClassId, action.accessory);
      setEquippedAccessoryIds(next); writeEquippedAccessorySelections(session.user.sub, next);
      setWeaponFeedback(JEWELRY_ACCESSORY_TYPE_LABELS[action.accessory.type] + ' equipado.'); setSelectedArsenalItemId(null); setArsenalActionItem(null); return;
    }
    if (action.kind === 'weapon') {
      if (activeArsenalClassId !== WEAPON_CLASS_BY_MODEL[action.weapon.model]) return;
      const ownerProfile = findEquipmentOwnerInOtherProfile(session.user.sub, action.weapon.id, getActiveProfileSlot(session.user.sub));
      if (ownerProfile !== null) { setWeaponFeedback('Este equipamento já está equipado no Perfil ' + ownerProfile + '.'); return; }
      equipCraftedWeapon(action.weapon);
    } else {
      const ownerProfile = findEquipmentOwnerInOtherProfile(session.user.sub, action.item.id, getActiveProfileSlot(session.user.sub));
      if (ownerProfile !== null) { setWeaponFeedback('Este equipamento já está equipado no Perfil ' + ownerProfile + '.'); return; }
      setEquipmentLoadouts(current => ({
        ...current,
        [activeArsenalClassId]: equipArsenalItem(current[activeArsenalClassId] ?? {}, action.item),
      }));
      setWeaponFeedback(cleanItemName(action.item.name) + ' equipada.');
    }
    setArsenalActionItem(null);
  };
  const unequipSelectedArsenalItem = () => {
    const action = arsenalActionItem;
    if (!action || !activeArsenalClassId) return;
    if (action.kind === 'accessory') {
      const next = unequipAccessoryForClass(equippedAccessoryIds, activeArsenalClassId, action.accessory);
      setEquippedAccessoryIds(next); writeEquippedAccessorySelections(session.user.sub, next);
      setWeaponFeedback(JEWELRY_ACCESSORY_TYPE_LABELS[action.accessory.type] + ' desequipado.');
      setSelectedArsenalItemId(null); setArsenalActionItem(null); return;
    }
    if (action.kind === 'weapon') {
      unequipCraftedWeapon(action.weapon);
    } else {
      setEquipmentLoadouts(current => ({
        ...current,
        [activeArsenalClassId]: unequipArsenalSlot(current[activeArsenalClassId] ?? {}, action.item.slot),
      }));
      setWeaponFeedback(cleanItemName(action.item.name) + ' desequipado.');
    }
    setSelectedArsenalItemId(null);
    setArsenalActionItem(null);
  };
  const requestArsenalItemDeletion = () => {
    const action = arsenalActionItem;
    if (!action) return;
    setArsenalDeleteConfirmation(action.kind === 'weapon'
      ? { kind: 'weapon', weapon: action.weapon }
      : action.kind === 'accessory'
        ? { kind: 'accessory', accessory: action.accessory }
        : { kind: 'equipment', item: action.item });
    setArsenalActionItem(null);
  };
  const confirmArsenalItemDeletion = async () => {
    const pending = arsenalDeleteConfirmation;
    if (!pending || arsenalDeleteBusy) return;
    setArsenalDeleteBusy(true);
    if (pending.kind === 'weapon') {
      const supabase = fibulaSupabase;
      if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setArsenalDeleteConfirmation(null);
        setWeaponFeedback('Não foi possível excluir agora. Tente de novo.');
        setArsenalDeleteBusy(false);
        return;
      }
      try {
        await deleteWeapon(supabase, pending.weapon.id);
        const weaponId = pending.weapon.id;
        const weaponClass = WEAPON_CLASS_BY_MODEL[pending.weapon.model];
        if (equippedWeaponIds[weaponClass] === weaponId) {
          const next = { ...equippedWeaponIds };
          delete next[weaponClass];
          setEquippedWeaponIds(next);
          writeEquippedWeaponSelections(session.user.sub, next);
          if (engineRef.current?.state.classId === weaponClass) engineRef.current.setEquippedWeapon(null);
        }
        setCraftedWeapons(current => current.filter(weapon => weapon.id !== weaponId));
        setSelectedArsenalItemId(null);
        setWeaponFeedback('Arma excluída.');
        setArsenalDeleteConfirmation(null);
      } catch {
        setArsenalDeleteConfirmation(null);
        setWeaponFeedback('Não foi possível excluir agora. Tente de novo.');
      } finally {
        setArsenalDeleteBusy(false);
      }
      return;
    }
    if (pending.kind === 'accessory') {
      const supabase = fibulaSupabase;
      if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setArsenalDeleteConfirmation(null);
        setWeaponFeedback('Não foi possível excluir o acessório agora. Tente de novo.');
        setArsenalDeleteBusy(false);
        return;
      }
      try {
        await deleteAccessory(supabase, pending.accessory.id);
        const next = removeAccessoryFromSelections(equippedAccessoryIds, pending.accessory.id);
        if (JSON.stringify(next) !== JSON.stringify(equippedAccessoryIds)) { setEquippedAccessoryIds(next); writeEquippedAccessorySelections(session.user.sub, next); }
        setCraftedAccessories(current => current.filter(item => item.id !== pending.accessory.id));
        setSelectedArsenalItemId(null);
        setWeaponFeedback('Acessório excluído.');
        setArsenalDeleteConfirmation(null);
      } catch {
        setArsenalDeleteConfirmation(null);
        setWeaponFeedback('Não foi possível excluir o acessório agora. Tente de novo.');
      } finally {
        setArsenalDeleteBusy(false);
      }
      return;
    }
    const item = pending.item;
    setArsenalItems(current => current.filter(existing => existing.id !== item.id));
    setEquipmentLoadouts(current => {
      const next: ClassEquipmentLoadouts = {};
      for (const [rawClassId, loadout] of Object.entries(current)) {
        if (!isProfileClassId(rawClassId)) continue;
        const filtered = Object.fromEntries(Object.entries(loadout ?? {}).filter(([, itemId]) => itemId !== item.id)) as EquipmentLoadout;
        next[rawClassId] = filtered;
      }
      return next;
    });
    setSelectedArsenalItemId(null);
    setWeaponFeedback(cleanItemName(item.name) + ' excluído.');
    setArsenalDeleteConfirmation(null);
    setArsenalDeleteBusy(false);
  };
  const pickClass = (id: ClassId) => {
    if (!characterPreferences.includes(id)) return;
    applyClassAndEquippedWeapon(id);
  };
  const toggleRange = () => engineRef.current?.toggleRange();
  const toggleCart = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!engine.toggleCartConstructionAutomation()) engine.toggleCart();
  };
  const discardBagItem = (index: number) => engineRef.current?.discardBagItem(index);
  const getGamepadInventoryTargets = () => Array.from(
    inventoryPanelRef.current?.querySelectorAll<HTMLElement>('[data-gamepad-selectable="true"]') ?? [],
  ).filter(element => element.dataset.gamepadKey);

  const handleGamepadConnectionChange = (connected: boolean) => {
    gamepadConnectedRef.current = connected;
    setGamepadConnected(connected);
    if (!connected) setGamepadUiSelection(null);
    else if (inventoryPanelOpenRef.current) {
      setGamepadUiSelection(getGamepadInventoryTargets()[0]?.dataset.gamepadKey ?? null);
    }
  };

  const moveGamepadInventorySelection = (direction: GamepadNavigationDirection) => {
    if (!gamepadConnectedRef.current || !inventoryPanelOpenRef.current) return;
    const targets = getGamepadInventoryTargets();
    if (targets.length === 0) { setGamepadUiSelection(null); return; }
    const current = targets.find(element => element.dataset.gamepadKey === gamepadUiSelection);
    if (!current) { setGamepadUiSelection(targets[0].dataset.gamepadKey ?? null); return; }
    const next = findDirectionalGamepadTarget(
      current.getBoundingClientRect(),
      targets.filter(element => element !== current).map(element => ({
        key: element.dataset.gamepadKey!,
        rect: element.getBoundingClientRect(),
      })),
      direction,
    );
    if (next) setGamepadUiSelection(next.key);
  };

  const confirmGamepadInventorySelection = () => {
    if (!gamepadConnectedRef.current) return true;
    if (!inventoryPanelOpenRef.current) return false;
    const selected = getGamepadInventoryTargets().find(element => element.dataset.gamepadKey === gamepadUiSelection);
    if (!selected) return true;
    if (selected.dataset.gamepadActivate === 'self') selected.click();
    else selected.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click();
    return true;
  };

  const discardGamepadSelectedBagItem = () => {
    if (!gamepadConnectedRef.current || !inventoryPanelOpenRef.current) return;
    const match = /^bag-(\d+)$/.exec(gamepadUiSelection ?? '');
    if (!match) return;
    const index = Number(match[1]);
    if (state.inventory[index]) discardBagItem(index);
  };
  const transferCartToBag = (index: number) => engineRef.current?.transferCartToBag(index);
  const transferBagToCart = (index: number) => engineRef.current?.transferBagToCart(index);
  const getBagSlotDestination = (index: number): 'refinery' | 'tecelaria' | 'cart' | 'house' | null => {
    const item = state.inventory[index];
    if (!item) return null;
    const base = getBaseItemId(item.itemId);
    if (refineryAccessible && (base === 'stone' || base === 'wood' || base === 'charcoal')) return 'refinery';
    if (tecelariaAccessible && (base === 'cotton' || base === 'wolf_hide')) return 'tecelaria';
    const cartAvailable = state.cart.stage === 'built' && cartAccessible;
    if (cartAvailable && (!houseAccessible || cartDistance < houseDistance)) return 'cart';
    if (houseAccessible) return 'house';
    if (cartAvailable) return 'cart';
    return null;
  };
  const handleBagSlotClick = (index: number) => {
    const destination = getBagSlotDestination(index);
    if (destination === 'refinery') { handleRefineryBagClick(index); return; }
    if (destination === 'tecelaria') { handleTecelariaBagClick(index); return; }
    if (destination === 'cart') { transferBagToCart(index); return; }
    handleHouseBagClick(index);
  };
  const handleRefineryBagClick = (index: number): boolean => {
    if (!refineryAccessible) return false;
    const engine = engineRef.current;
    const item = engine?.state.inventory[index];
    if (!item) return false;
    const base = getBaseItemId(item.itemId);
    if (base !== 'stone' && base !== 'wood' && base !== 'charcoal') return false;
    if (!engine) return true;
    const result = base === 'stone' ? engine.loadRefineryStoneFromBag(index)
      : base === 'wood' ? engine.loadRefineryWoodFromBag(index) : engine.loadRefineryCharcoalFromBag(index);
    if (!result.ok) {
      setRefineryFeedback(result.reason === 'far' ? 'Aproxime-se da refinaria'
        : result.reason === 'full' ? 'Refinaria cheia'
          : result.reason === 'mixed' ? 'Esvazie o combustível atual antes de trocar' : '');
      return true;
    }
    const remaining = engine.state.inventory[index];
    const fuelKind = engine.getRefineryFuelKind();
    const fuelFull = fuelKind === 'wood'
      ? engine.state.refinery.woodStock >= CONFIG.refinery.woodCapacity
      : fuelKind === 'charcoal'
        ? engine.state.refinery.charcoalStock >= CONFIG.refinery.charcoalCapacity : false;
    const full = base === 'stone'
      ? engine.state.refinery.stoneStock >= CONFIG.refinery.stoneCapacity
      : fuelFull;
    setRefineryFeedback(remaining && full ? 'Refinaria cheia' : '');
    return true;
  };
  const handleTecelariaBagClick = (index: number): boolean => {
    if (!tecelariaAccessible) return false;
    const engine = engineRef.current;
    const item = engine?.state.inventory[index];
    if (!item) return false;
    const base = getBaseItemId(item.itemId);
    if (base !== 'cotton' && base !== 'wolf_hide') return false;
    if (!engine) return true;
    const result = base === 'cotton' ? engine.loadTecelariaCottonFromBag(index) : engine.loadTecelariaHideFromBag(index);
    if (!result.ok) {
      setTecelariaFeedback(result.reason === 'far' ? 'Aproxime-se da tecelaria'
        : result.reason === 'full' ? 'Tecelaria cheia' : '');
      return true;
    }
    const remaining = engine.state.inventory[index];
    const buffer = base === 'cotton' ? engine.state.tecelaria.cottonBuffer : engine.state.tecelaria.hideBuffer;
    const slots = base === 'cotton' ? CONFIG.tecelaria.cottonSlots : CONFIG.tecelaria.hideSlots;
    const slotCapacity = base === 'cotton' ? CONFIG.tecelaria.cottonSlotCapacity : CONFIG.tecelaria.hideSlotCapacity;
    const full = buffer.reduce((total, stack) => total + stack.quantity, 0) >= slots * slotCapacity;
    setTecelariaFeedback(remaining && full ? 'Tecelaria cheia' : '');
    return true;
  };
  const handleHouseBagClick = (index: number) => {
    if (!cloudChestLoadedRef.current || lobbyChestStatus !== 'ready' || !houseAccessible) {
      setHouseFeedback('Baú indisponível');
      return;
    }
    const engine = engineRef.current;
    const item = engine?.state.inventory[index];
    if (!engine || !item) return;
    const result = engine.depositBagStackToHouse(index);
    if (!result.ok) {
      setHouseFeedback(result.reason === 'far' ? 'Aproxime-se do Baú'
        : result.reason === 'full' ? 'Baú cheio' : 'Baú indisponível');
      return;
    }
    setHouseFeedback(result.moved < item.quantity ? 'Baú cheio' : '');
  };
  const handleHouseWithdrawClick = (itemId: string) => {
    if (!cloudChestLoadedRef.current || lobbyChestStatus !== 'ready' || !houseAccessible) {
      setHouseFeedback('Baú indisponível');
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;
    const result = engine.transferHouseToBag(itemId);
    if (!result.ok) {
      setHouseFeedback(result.reason === 'far' ? 'Aproxime-se do Baú'
        : result.reason === 'full' ? (engine.isCartAccessible() ? 'Carroça e mochila cheias' : 'Mochila cheia') : 'Baú indisponível');
      return;
    }
    setHouseFeedback('');
  };
  const handleTecelariaOutputClick = (itemId: string) => {
    const engine = engineRef.current;
    const result = engine?.takeTecelariaOutputStack(itemId);
    if (!engine || !result) return;
    if (!result.ok) {
      setTecelariaFeedback(result.reason === 'far' ? 'Aproxime-se da tecelaria'
        : result.reason === 'full' ? 'Mochila cheia' : '');
      return;
    }
    setTecelariaFeedback(engine.state.tecelaria.outputInventory.some(item => item.itemId === itemId)
      ? 'Mochila cheia' : '');
  };
  const handleRefineryOutputClick = (itemId: string) => {
    const engine = engineRef.current;
    const result = engine?.takeRefineryOutputStack(itemId);
    if (!engine || !result) return;
    if (!result.ok) {
      setRefineryFeedback(result.reason === 'far' ? 'Aproxime-se da refinaria'
        : result.reason === 'full' ? 'Mochila cheia' : '');
      return;
    }
    setRefineryFeedback(engine.state.refinery.outputInventory.some(item => item.itemId === itemId)
      ? 'Mochila cheia' : '');
  };
  useEffect(() => {
    if (!gamepadConnected || !inventoryPanelOpen) {
      setGamepadUiSelection(null);
      return;
    }
    const targets = getGamepadInventoryTargets();
    setGamepadUiSelection(current => targets.some(element => element.dataset.gamepadKey === current)
      ? current : targets[0]?.dataset.gamepadKey ?? null);
  }, [inventoryPanelOpen, state.inventory, state.cart.inventory, state.house.inventory,
    state.refinery.outputInventory, state.tecelaria.outputInventory, readyCookingMeals,
    houseStorageTab, cartAccessible, houseAccessible, refineryAccessible, tecelariaAccessible, gamepadConnected]);

  const storeAllBagToHouse = () => {
    if (!cloudChestLoadedRef.current || lobbyChestStatus !== 'ready' || !houseAccessible) {
      setHouseFeedback('Baú indisponível');
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;
    const before = JSON.stringify(engine.state.house.inventory);
    engine.storeAllBagToHouse();
    setHouseFeedback(engine.state.inventory.length > 0 ? 'Baú cheio' : '');
    if (JSON.stringify(engine.state.house.inventory) !== before && getAdventurerGuideMission(adventurerGuideObjectivesRef.current) === 5) {
      setAdventurerGuideObjectives(current => {
        if (getAdventurerGuideMission(current) !== 5 || current.itemStored) return current;
        const next = { ...current, itemStored: true };
        adventurerGuideObjectivesRef.current = next;
        return next;
      });
    }
  };
  const storeAllBagToCart = () => engineRef.current?.storeAllBagToCart();
  const buildCart = () => engineRef.current?.buildCart();
  const setWheel = (next: { pointerId: number; screenX: number; screenY: number; originX: number; originY: number; selected: string | null } | null) => {
    flagWheelRef.current = next;
    setFlagWheel(next);
  };
  const closeFlagWheel = () => { if (flagWheelRef.current) setWheel(null); };
  const closeFlagMenu = () => {
    closeFlagWheel();
    if (flagHotkeyOpenRef.current) {
      flagHotkeyOpenRef.current = false;
      setFlagHotkeyOpen(false);
    }
  };
  const closeInventoryPanel = () => {
    inventoryPanelOpenRef.current = false;
    setInventoryPanelOpen(false);
  };
  const closeCampMenu = () => setCampMenuOpen(false);
  const openCampMenu = () => {
    if (!campMenuVisible || showStart || state.dead) return;
    closeFlagMenu();
    closeInventoryPanel();
    const engine = engineRef.current;
    if (engine?.state.house.built && engine.state.refinery.built && engine.state.tecelaria.built) {
      engine.startCampfireCharcoalProduction();
      return;
    }
    setCampMenuOpen(true);
  };
  const buildCampChest = () => {
    const result = engineRef.current?.buildChest();
    if (result?.ok) closeCampMenu();
  };
  const buildCampRefinery = () => {
    const result = engineRef.current?.buildRefineryAtCamp();
    if (result?.ok) closeCampMenu();
  };
  const buildCampTecelaria = () => {
    const result = engineRef.current?.buildTecelariaAtCamp();
    if (result?.ok) closeCampMenu();
  };
  const handleInventoryClosePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    event.stopPropagation();
    lastTouchInventoryCloseAt.current = Date.now();
    closeInventoryPanel();
  };
  const handleInventoryCloseClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 && Date.now() - lastTouchInventoryCloseAt.current < 800) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    closeInventoryPanel();
  };
  const toggleInventoryPanel = () => {
    closeFlagMenu();
    closeCampMenu();
    const nextOpen = !inventoryPanelOpenRef.current;
    inventoryPanelOpenRef.current = nextOpen;
    setInventoryPanelOpen(nextOpen);
    if (nextOpen) setGamepadUiSelection(null);
  };
  const removeFlagAtPlayer = () => {
    const player = engineRef.current?.state.player;
    const cart = engineRef.current?.state.cart;
    if (!player) return false;
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    flagsRef.current.forEach((flag, index) => {
      const x = flag.attachedToCart && cart ? cart.x : flag.x;
      const y = flag.attachedToCart && cart ? cart.y - 34 : flag.y;
      const distance = Math.hypot(player.x - x, player.y - y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    if (nearestIndex < 0 || nearestDistance > 34) return false;
    const next = flagsRef.current.filter((_, index) => index !== nearestIndex);
    flagsRef.current = next;
    setFlags(next);
    return true;
  };
  const placeFlagByIndex = (index: number) => {
    const color = CONFIG.flags.colors[index];
    const player = engineRef.current?.state.player;
    const cart = engineRef.current?.state.cart;
    if (!color || !player) return;
    const attachToCart = !!cart && Math.hypot(playerFeet(player).x - cart.x, playerFeet(player).y - cart.y) <= CONFIG.cart.interactRadius;
    const next = [...flagsRef.current.filter(flag => flag.colorId !== color.id), {
      colorId: color.id,
      color: color.color,
      x: attachToCart && cart ? cart.x : player.x,
      y: attachToCart && cart ? cart.y - 34 : player.y,
      ...(attachToCart ? { attachedToCart: true, cartStatusMarker: true } : {}),
    }];
    flagsRef.current = next;
    setFlags(next);
  };
  const returnToLobby = async () => {
    const engine = engineRef.current;
    if (!engine || gameStartPendingRef.current) return;
    if (matchSessionIdRef.current) {
      const queued = await submitSoloMatchResult(engine.state);
      if (!queued) return;
    }
    if (state.dead) {
      // A tela de morte inicia a sincronização em segundo plano; aguarde sua confirmação
      // antes de reiniciar o motor e desmontar a partida.
      const chestSynced = await waitForHouseDeathSync(
        () => houseDeathFinalizeRef.current ?? finalizeHouseAtMatchEnd(15_000),
        () => readHouseOutbox().length > 0,
      );
      setCookingFeedback(chestSynced
        ? 'Baú salvo e sincronizado.'
        : 'Baú pendente: as alterações continuam guardadas neste dispositivo e serão reenviadas quando houver conexão.');
      if (!chestSynced) houseNeedsReconcileRef.current = true;
    }
    finishPerfTelemetry(engine);
    gameStartedRef.current = false;
    houseMatchActiveRef.current = false;
    // Persiste os eventos pendentes antes que o perfil do lobby leia os contadores.
    await proficiencyBufferRef.current?.flush();
    setExitConfirmationOpen(false);
    setPauseOpen(false);
    setExitConfirmationError('');
    adventurerGuideObjectivesRef.current = createNewMatchGuideObjectives(campProgressRef.current.objectives, campProgressRef.current.completedMissions);
    setAdventurerGuideObjectives(adventurerGuideObjectivesRef.current);
    setAdventurerGuideFinishedHidden(false);
    engine.restart();
    engine.stop();
    flagsRef.current = [];
    setFlags([]);
    setWheel(null);
    closeFlagMenu();
    closeInventoryPanel();
    setShowHelp(false);
    setShowStart(true);
              setShowLobbyTransition(true);
    if (gameBackGuardRef.current) {
      gameBackGuardRef.current = false;
      window.history.back();
    }
  };
  const confirmExitToLobby = async () => {
    if (exitConfirmationBusyRef.current) return;
    exitConfirmationBusyRef.current = true;
    setExitConfirmationBusy(true);
    setExitConfirmationError('');

    // Snapshot pontual antes de qualquer espera; Duo permanece fora desta telemetria.
    const exitSnapshot = duoStartedMatchIdRef.current ? undefined : engineRef.current?.state;
    const engineAtExit = engineRef.current;
    engineAtExit?.freezeForExit();

    // Fecha novas alterações locais do Baú enquanto o servidor confirma o encerramento.
    // A fila permanece intacta até cada operação ser confirmada ou explicitamente rejeitada.
    houseMatchClosedRef.current = true;
    try {
      const inFlightSync = houseSyncInFlightRef.current;
      if (inFlightSync) await inFlightSync;

      const activeDuoMatchId = duoStartedMatchIdRef.current;
      if (activeDuoMatchId) {
        if (!duoLeaveActionRef.current) {
          throw new Error('Não foi possível confirmar sua saída da partida Duo. Tente novamente.');
        }
        const left = await duoLeaveActionRef.current();
        if (left !== true) {
          throw new Error('O servidor não confirmou sua saída da partida Duo. Você continua na partida.');
        }
      } else {
        if (matchSessionIdRef.current) {
          if (!exitSnapshot || !(await submitSoloMatchResult(exitSnapshot, 'exit'))) {
            throw new Error('Não foi possível guardar a derrota desta partida neste dispositivo. Mantenha esta tela aberta e tente novamente.');
          }
          soloMatchHeartbeatStopRef.current?.();
          soloMatchHeartbeatStopRef.current = null;
        }
      }

      houseMatchActiveRef.current = false;
      const chestSynced = await finalizeHouseAtMatchEnd(10_000);
      if (!chestSynced) setCookingFeedback('Baú pendente: será enviado quando houver conexão.');
      const confirmedSnapshot = lastSyncedHouseInventoryRef.current
        || JSON.stringify(readConfirmedHouseInventory());
      const confirmedInventory = JSON.parse(confirmedSnapshot) as HouseStorageStack[];
      houseSyncBaselineRef.current = confirmedSnapshot;
      applyCookingInventory(confirmedInventory);

      setExitConfirmationOpen(false);
      await returnToLobby();
    } catch (cause) {
      // O abandono é terminal no cliente: uma falha de rede não reabre a partida.
      // A fila do Baú permanece local e será reenviada quando houver conexão.
      const errorMessage = cause instanceof Error
        ? cause.message
        : cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string'
          ? cause.message
          : 'A partida foi encerrada neste dispositivo; a confirmação do servidor ficou pendente.';

      // Se a falha ocorreu antes de guardar o resultado, tente gravar a derrota localmente
      // antes de desmontar a partida. Falha de rede é segura: o outbox permite reenviar.
      if (duoStartedMatchIdRef.current) {
        setExitConfirmationError(errorMessage);
        return;
      }
      if (matchSessionIdRef.current) {
        const resultSaved = !!exitSnapshot && await submitSoloMatchResult(exitSnapshot, 'exit');
        if (!resultSaved) {
          setExitConfirmationError('Não foi possível guardar a derrota neste dispositivo. A partida continua congelada; tente novamente.');
          return;
        }
      }
      soloMatchHeartbeatStopRef.current?.();
      soloMatchHeartbeatStopRef.current = null;
      setExitConfirmationError(errorMessage);

      houseMatchActiveRef.current = false;
      const chestSynced = await finalizeHouseAtMatchEnd(10_000);
      if (!chestSynced) {
        setCookingFeedback('Baú pendente: as alterações continuam guardadas neste dispositivo e serão reenviadas quando houver conexão.');
      }
      const confirmedSnapshot = lastSyncedHouseInventoryRef.current
        || JSON.stringify(readConfirmedHouseInventory());
      const confirmedInventory = JSON.parse(confirmedSnapshot) as HouseStorageStack[];
      houseSyncBaselineRef.current = confirmedSnapshot;
      applyCookingInventory(confirmedInventory);
      setExitConfirmationOpen(false);
      await returnToLobby();
    } finally {
      exitConfirmationBusyRef.current = false;
      setExitConfirmationBusy(false);
    }
  };
  const restart = async () => {
    const engine = engineRef.current;
    if (!engine || gameStartPendingRef.current) return;
    gameStartPendingRef.current = true;
    try {
      if (!fibulaSupabase || !session.user.sub) {
        throw new Error('Conecte-se à internet para iniciar outra partida com progresso validado.');
      }
      if (houseDeathFinalizeRef.current) await houseDeathFinalizeRef.current;
      if (matchSessionIdRef.current && !(await submitSoloMatchResult(engine.state))) {
        throw new Error('O resultado da partida anterior ainda não foi guardado neste dispositivo.');
      }
      await confirmHouseSnapshotBeforeMatch(engine);
      const sessionId = await startSoloMatchSession(fibulaSupabase);
      matchSessionIdRef.current = sessionId;
      beginSoloMatchHeartbeat(sessionId);
      engine.configureSoloMatch();
      matchSummaryHandledRef.current = false;
      houseMatchClosedRef.current = false;
      flagsRef.current = [];
      setFlags([]);
      setWheel(null);
      closeFlagMenu();
      closeInventoryPanel();
      adventurerGuideObjectivesRef.current = createNewMatchGuideObjectives(campProgressRef.current.objectives, campProgressRef.current.completedMissions);
    setAdventurerGuideObjectives(adventurerGuideObjectivesRef.current);
    setAdventurerGuideFinishedHidden(false);
      if (houseSyncInFlightRef.current && (await houseSyncInFlightRef.current) !== 'done') {
        throw new Error('Não foi possível confirmar todas as alterações do Baú. A partida não foi iniciada.');
      }
      const startingMeals = await loadPendingCookingMeals();
      houseMatchActiveRef.current = true;
      houseMatchClosedRef.current = false;
      engine.restart(startingMeals);
      startPerfTelemetry('solo');
      const initialCartFlag = createInitialCartFlag();
      flagsRef.current = initialCartFlag ? [initialCartFlag] : [];
      setFlags(flagsRef.current);
    } catch (error) {
      await abandonPendingSoloSessionAfterStartFailure();
      window.alert(error instanceof Error ? error.message : 'Não foi possível registrar o início da nova partida.');
    } finally {
      gameStartPendingRef.current = false;
    }
  };
  const worldPointAt = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const transform = cameraTransformRef.current;
    return { x: (clientX - rect.left) / transform.scale + transform.left, y: (clientY - rect.top) / transform.scale + transform.top };
  };
  const openFlagWheelAt = (clientX: number, clientY: number, pointerId: number) => {
    const stage = canvasRef.current?.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const marginX = Math.min(90, rect.width / 2);
    const marginY = Math.min(90, rect.height / 2);
    const screenX = Math.max(marginX, Math.min(clientX - rect.left, rect.width - marginX));
    const screenY = Math.max(marginY, Math.min(clientY - rect.top, rect.height - marginY));
    setWheel({ pointerId, screenX, screenY, originX: clientX, originY: clientY, selected: null });
  };
  const onFlagTap = (clientX: number, clientY: number) => {
    const point = worldPointAt(clientX, clientY);
    const player = engineRef.current?.state.player;
    if (!point || !player || Math.hypot(point.x - player.x, point.y - player.y) < 40) return false;
    const cart = engineRef.current?.state.cart;
    const existing = flagsRef.current.find(flag => {
      const flagX = flag.attachedToCart && cart ? cart.x : flag.x;
      const flagY = flag.attachedToCart && cart ? cart.y - 34 : flag.y;
      return Math.hypot(flagX - point.x, flagY - point.y) <= 22;
    });
    if (!existing) return false;
    const next = flagsRef.current.filter(flag => flag.colorId !== existing.colorId);
    flagsRef.current = next; setFlags(next);
    return true;
  };
  const updateWheelSelection = (clientX: number, clientY: number, pointerId: number) => {
    const wheel = flagWheelRef.current;
    const stage = canvasRef.current?.parentElement;
    if (!wheel || wheel.pointerId !== pointerId || !stage) return;
    const rect = stage.getBoundingClientRect();
    const dx = clientX - (rect.left + wheel.screenX);
    const dy = clientY - (rect.top + wheel.screenY);
    let selected: string | null = null;
    const dragged = Math.hypot(clientX - wheel.originX, clientY - wheel.originY) >= 30;
    if (dragged && Math.hypot(dx, dy) >= 30) {
      const angle = Math.atan2(dy, dx);
      const sector = Math.PI / 8;
      if (Math.abs(angle + Math.PI / 4) <= sector) selected = 'camp';
      else if (Math.abs(angle) <= sector) selected = 'green';
      else if (Math.abs(Math.abs(angle) - Math.PI) <= sector) selected = 'blue';
      else if (Math.abs(angle - Math.PI / 2) <= sector) selected = 'red';
      else if (Math.abs(angle + Math.PI / 2) <= sector) selected = 'yellow';
    }
    if (wheel.selected !== selected) setWheel({ ...wheel, selected });
  };
  const onWheelMove = (clientX: number, clientY: number, pointerId: number) => updateWheelSelection(clientX, clientY, pointerId);
  const onWheelEnd = (clientX: number, clientY: number, pointerId: number) => {
    if (flagWheelRef.current?.pointerId !== pointerId) return;
    updateWheelSelection(clientX, clientY, pointerId);
    const wheel = flagWheelRef.current;
    const color = wheel?.selected && wheel.selected !== 'camp' ? CONFIG.flags.colors.find(item => item.id === wheel.selected) : null;
    if (wheel?.selected === 'camp') engineRef.current?.placeCampfire();
    const player = engineRef.current?.state.player;
    const cart = engineRef.current?.state.cart;
    if (color && player) {
      const attachToCart = !!cart && Math.hypot(playerFeet(player).x - cart.x, playerFeet(player).y - cart.y) <= CONFIG.cart.interactRadius;
      const next = [...flagsRef.current.filter(flag => flag.colorId !== color.id), {
        colorId: color.id, color: color.color,
        x: attachToCart && cart ? cart.x : player.x,
        y: attachToCart && cart ? cart.y - 34 : player.y,
        ...(attachToCart ? { attachedToCart: true, cartStatusMarker: true } : {}),
      }];
      flagsRef.current = next; setFlags(next);
    }
    setWheel(null);
  };
  const gamepadWheelPointerId = -2;
  const onGamepadWheelAimStart = () => {
    const stage = canvasRef.current?.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    openFlagWheelAt(rect.left + rect.width / 2, rect.top + rect.height / 2, gamepadWheelPointerId);
  };
  const onGamepadWheelAimChange = (x: number, y: number) => {
    const wheel = flagWheelRef.current;
    const stage = canvasRef.current?.parentElement;
    if (!wheel || wheel.pointerId !== gamepadWheelPointerId || !stage) return;
    const rect = stage.getBoundingClientRect();
    updateWheelSelection(rect.left + wheel.screenX + x * 64, rect.top + wheel.screenY + y * 64, gamepadWheelPointerId);
  };
  const onGamepadWheelAimEnd = (x: number, y: number) => {
    if (flagWheelRef.current?.pointerId !== gamepadWheelPointerId) return;
    if (Math.hypot(x, y) > 0) onGamepadWheelAimChange(x, y);
    const wheel = flagWheelRef.current;
    if (!wheel) return;
    const stage = canvasRef.current?.parentElement;
    if (!stage) { closeFlagWheel(); return; }
    const rect = stage.getBoundingClientRect();
    onWheelEnd(rect.left + wheel.screenX + x * 64, rect.top + wheel.screenY + y * 64, gamepadWheelPointerId);
  };
  const onGamepadWheelAimCancel = () => {
    if (flagWheelRef.current?.pointerId === gamepadWheelPointerId) closeFlagWheel();
  };
  const onJoystickLongPress = (clientX: number, clientY: number, pointerId: number) => openFlagWheelAt(clientX, clientY, pointerId);
  const onFlagPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (flagWheelRef.current) return;
    if (event.button === 2) {
      event.preventDefault();
      openFlagWheelAt(event.clientX, event.clientY, event.pointerId);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (onFlagTap(event.clientX, event.clientY)) { event.preventDefault(); return; }
    const pending = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, timer: null as number | null };
    pending.timer = window.setTimeout(() => {
      if (flagHoldRef.current !== pending) return;
      openFlagWheelAt(pending.clientX, pending.clientY, pending.pointerId);
      flagHoldRef.current = null;
    }, 400);
    flagHoldRef.current = pending;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onFlagPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (flagWheelRef.current?.pointerId === event.pointerId) { updateWheelSelection(event.clientX, event.clientY, event.pointerId); return; }
    const pending = flagHoldRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - pending.clientX, event.clientY - pending.clientY) > 10) {
      if (pending.timer !== null) window.clearTimeout(pending.timer);
      flagHoldRef.current = null;
    }
  };
  const onFlagPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (flagWheelRef.current?.pointerId === event.pointerId) { onWheelEnd(event.clientX, event.clientY, event.pointerId); return; }
    const pending = flagHoldRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return;
    if (pending.timer !== null) window.clearTimeout(pending.timer);
    flagHoldRef.current = null;
  };
  const onFlagContextMenu = (event: MouseEvent<HTMLCanvasElement>) => { event.preventDefault(); };
  const toggleLandscapeMode = () => {
    const next = !landscapeMode;
    writeLandscapeMode(next);
    setLandscapeMode(next);
  };

  const confirmClassChoice = async (primary: ClassId, secondary: ClassId): Promise<{ success: boolean; message?: string }> => {
    if (!fibulaSupabase) return { success: false, message: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.' };
    const result = await chooseClasses(fibulaSupabase, primary, secondary);
    if (!result.choice) return { success: false, message: result.error || 'Não foi possível confirmar suas classes.' };

    const serverChoice = result.choice;
    setCharacterPreferences([serverChoice.primary, serverChoice.secondary]);
    try {
      window.localStorage.setItem(activeProfileKey('fibula-class-choice', session.user.sub), JSON.stringify({
        primary: serverChoice.primary,
        secondary: serverChoice.secondary,
      }));
    } catch { /* A confirmação do servidor não depende do cache local. */ }
    setClassChoiceUserId(session.user.sub);
    setClassChoice('chosen');
    if (!(await ensureAllowed())) return { success: false, message: 'Atualização obrigatória disponível. Instale a nova versão para continuar.' };
    setProfileOpen(false);
    navigateToLobby();
    setActiveGameRoute({ page: 'lobby' });
    return { success: true };
  };

  const submitFirstClassChoice = async () => {
    const [primary, secondary] = characterPreferences;
    if (!primary || !secondary || primary === secondary || classChoiceSubmitting) return;
    setClassChoiceSubmitting(true);
    setClassChoiceFeedback('');
    try {
      const result = await confirmClassChoice(primary, secondary);
      if (result.success) setClassChoiceConfirmOpen(false);
      else setClassChoiceFeedback(result.message || 'Não foi possível confirmar suas classes. Tente novamente.');
    } catch (error) {
      setClassChoiceFeedback(error instanceof Error ? error.message : 'Não foi possível confirmar suas classes. Tente novamente.');
    } finally {
      setClassChoiceSubmitting(false);
    }
  };

  const retryClassChoiceCheck = () => {
    setClassChoice('loading');
    setClassChoiceUserId(null);
    setClassChoiceRetry(value => value + 1);
  };

  const onProfileChanged = (userId: string, activeSlot: ProfileSlotId): boolean => {
    const slotChanged = getActiveProfileSlot(userId) !== activeSlot;
    try {
      setActiveProfileSlot(userId, activeSlot);
    } catch {
      // O ProfileBootGate consulta o slot autoritativo no próximo boot.
    }
    if (slotChanged) {
      window.location.reload();
      return true;
    }
    return false;
  };

  const openProfileSwitcher = async () => {
    // Fecha o menu de origem antes de montar o seletor em portal no document.body.
    setLobbyMenuOpen(false);
    setProfileSwitcherOpen(true);
    setProfileSwitcherLoading(true);
    setProfileSwitcherError('');
    try {
      if (!fibulaSupabase) throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
      const result = await listProfiles(fibulaSupabase);
      setProfileSwitcherSlots(result.profiles);
    } catch (cause) {
      setProfileSwitcherError(cause instanceof Error ? cause.message : 'Não foi possível carregar os perfis.');
      setProfileSwitcherSlots([]);
    } finally {
      setProfileSwitcherLoading(false);
    }
  };

  const refreshProfileSwitcherSlots = async () => {
    if (!fibulaSupabase) throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
    const result = await listProfiles(fibulaSupabase);
    setProfileSwitcherSlots(result.profiles);
  };

  const runProfileSwitcherAction = async (
    action: () => Promise<{ activeSlot: ProfileSlotId }>,
    requiresSafeSwitch = true,
  ) => {
    if (profileSwitcherBusy || profileSwitcherLoading) return;
    setProfileSwitcherBusy(true);
    setProfileSwitcherError('');
    let reloadStarted = false;
    try {
      if (requiresSafeSwitch) {
        if (!fibulaSupabase) throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
        const guard = await waitForProfileSwitchSafe(fibulaSupabase, session.user.sub, {
          flushProficiencies: async () => profileSwitchProficiencyFlushRef.current?.() ?? false,
          blockedKeys: profileSwitchBlockedKeysRef.current,
        });
        if (!guard.ok) {
          setProfileSwitcherError(guard.reason);
          return;
        }
      }
      const result = await action();
      if (requiresSafeSwitch) {
        reloadStarted = onProfileChanged(session.user.sub, result.activeSlot);
        return;
      }
      await refreshProfileSwitcherSlots();
    } catch (cause) {
      setProfileSwitcherError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação de perfil.');
    } finally {
      if (!reloadStarted) setProfileSwitcherBusy(false);
    }
  };

  const selectProfileSlot = (slot: ProfileSlotId) => {
    if (!fibulaSupabase) {
      setProfileSwitcherError('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
      return;
    }
    void runProfileSwitcherAction(() => switchProfile(fibulaSupabase!, slot));
  };

  const deleteProfileSlot = (slot: ProfileSlotId) => {
    if (!fibulaSupabase) {
      setProfileSwitcherError('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
      return;
    }
    void runProfileSwitcherAction(async () => {
      const result = await deleteProfile(fibulaSupabase!, slot);
      clearProfileEquipmentSelections(session.user.sub, slot);
      return result;
    }, false);
  };

  const profileSwitcherBlockedReason = getProfileSwitcherBlockedReason({
    duoRoomActive: !!duoPeer,
    // houseMatchActiveRef also protects house synchronization and can outlive the
    // visible match; it must not be used as proof that the player is in a match.
    matchActive: gameStartedRef.current || gameStartPendingRef.current
      || duoMatchStartingRef.current || !!duoPeer?.matchId,
    operationBusy: profileSwitcherBusy,
  });

  const requestProfileCreation = (slot: ProfileSlotId) => {
    if (profileSwitcherBlockedReason !== null) {
      setProfileSwitcherError(profileSwitcherBlockedReason);
      return;
    }
    setProfileSwitcherError('');
    setProfileSwitcherOpen(false);
    setCreatingProfileSlot(slot);
    setNewProfileDraft([null, null]);
    setProfileClassTab('guerreiro');
    setClassChoiceConfirmOpen(false);
    setClassChoiceFeedback('');
  };

  const submitProfileCreation = async () => {
    const slot = creatingProfileSlot;
    const [primary, secondary] = newProfileDraft;
    if (slot === null || !primary || !secondary || primary === secondary || classChoiceSubmitting) return;
    if (profileSwitcherBlockedReason !== null) {
      setClassChoiceFeedback(profileSwitcherBlockedReason);
      return;
    }
    if (!fibulaSupabase) {
      setClassChoiceFeedback('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
      return;
    }
    setClassChoiceSubmitting(true);
    setProfileSwitcherBusy(true);
    setClassChoiceFeedback('');
    let reloadStarted = false;
    try {
      const guard = await waitForProfileSwitchSafe(fibulaSupabase, session.user.sub, {
        flushProficiencies: async () => profileSwitchProficiencyFlushRef.current?.() ?? false,
        blockedKeys: profileSwitchBlockedKeysRef.current,
      });
      if (!guard.ok) {
        setClassChoiceFeedback(guard.reason);
        return;
      }
      const result = await createProfile(fibulaSupabase, slot, primary, secondary);
      setCreatingProfileSlot(null);
      setNewProfileDraft([null, null]);
      setClassChoiceConfirmOpen(false);
      setProfileSwitcherOpen(false);
      if (!(await ensureAllowed())) return;
      setProfileOpen(false);
      navigateToLobby();
      setActiveGameRoute({ page: 'lobby' });
      reloadStarted = onProfileChanged(session.user.sub, result.activeSlot);
    } catch (cause) {
      setClassChoiceFeedback(cause instanceof Error ? cause.message : 'Não foi possível criar o perfil.');
    } finally {
      if (!reloadStarted) {
        setProfileSwitcherBusy(false);
        setClassChoiceSubmitting(false);
      }
    }
  };

  const stationPresentation = activeCraftingStation as { icon: string; description: string; products: string };

  const choosing = classChoice === 'needs-choice' || creatingProfileSlot !== null;
  const creationChoiceText = creatingProfileSlot !== null
    ? profileCreationChoiceText(creatingProfileSlot, newProfileDraft[0], newProfileDraft[1])
    : null;
  const selectedClassPrimary = creatingProfileSlot !== null ? newProfileDraft[0] : characterPreferences[0];
  const selectedClassSecondary = creatingProfileSlot !== null ? newProfileDraft[1] : characterPreferences[1];
  const hasValidClassPair = !!selectedClassPrimary && !!selectedClassSecondary
    && selectedClassPrimary !== selectedClassSecondary;
  const classesPage = (profileOpen || choosing) && <PageFrame eyebrow="" title="" onBack={closeGamePage} hideHeader stateClassName="side-page classes-page">
    <div className="station-page-content side-page-content"><section className="lobby-profile-modal lobby-classes-page side-page-panel">
      <div className="lobby-profile-tabs classes-tabs" role="tablist" aria-label="Classes disponíveis">
        {PROFILE_CLASS_IDS.map(classId => <button
          type="button"
          role="tab"
          aria-selected={profileClassTab === classId}
          tabIndex={profileClassTab === classId ? 0 : -1}
          className={`profile-class-tab class-${classId} ${profileClassTab === classId ? 'active' : ''}`}
          key={classId}
          onClick={() => setProfileClassTab(classId)}
        >
          <ClassFace classId={classId} size={36} />
          <strong>{CLASSES[classId].label}</strong>
        </button>)}
      </div>
      <div className="lobby-profile-content classes-content">
        <section className={`profile-class-details class-${profileClassTab}`} aria-label={`Comparação de atributos: ${CLASSES[profileClassTab].label}`}>
          <ClassStatBars classId={profileClassTab} preferences={creatingProfileSlot !== null ? newProfileDraft : characterPreferences} onPreferencesChange={next => { if (creatingProfileSlot !== null) setNewProfileDraft(next); else if (classChoice !== 'chosen') setCharacterPreferences(next); }} />
        </section>
      </div>
    </section></div>
    {choosing && <section className="classes-choice-footer">
      <p>{creationChoiceText?.footer ?? 'Escolha uma classe principal e uma secundária. As duas estrelas precisam estar preenchidas.'}</p>
      {hasValidClassPair && <div className="classes-choice-actions">
        {creatingProfileSlot !== null && <button type="button" disabled={classChoiceSubmitting} onClick={closeGamePage}>Cancelar</button>}
        <button type="button" className="classes-choice-confirm" disabled={classChoiceSubmitting} onClick={() => { setClassChoiceFeedback(''); setClassChoiceConfirmOpen(true); }}>Confirmar minhas classes</button>
      </div>}
    </section>}
    {choosing && classChoiceConfirmOpen && <div className="classes-choice-dialog-backdrop" role="presentation">
      <section className="classes-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="classes-choice-confirm-title">
        <h2 id="classes-choice-confirm-title">Confirmar escolha</h2>
        <p>{creationChoiceText?.confirmation ?? `Esta escolha é definitiva para sua conta. Principal: ${selectedClassPrimary ? CLASSES[selectedClassPrimary].label : '—'}. Secundária: ${selectedClassSecondary ? CLASSES[selectedClassSecondary].label : '—'}. Não será possível trocar depois.`}</p>
        {classChoiceFeedback && <p className="classes-choice-feedback" role="alert">{classChoiceFeedback}</p>}
        <div className="classes-choice-actions">
          <button type="button" disabled={classChoiceSubmitting} onClick={() => setClassChoiceConfirmOpen(false)}>Voltar</button>
          <button type="button" disabled={classChoiceSubmitting || !(creatingProfileSlot !== null ? newProfileDraft[0] && newProfileDraft[1] && newProfileDraft[0] !== newProfileDraft[1] : characterPreferences[0] && characterPreferences[1] && characterPreferences[0] !== characterPreferences[1])} onClick={() => { if (creatingProfileSlot !== null) void submitProfileCreation(); else void submitFirstClassChoice(); }}>{classChoiceSubmitting ? <LoadingSpinner size={18} label="Confirmando classes" /> : 'Confirmar definitivamente'}</button>
        </div>
      </section>
    </div>}
    {!choosing && <SideNav current="classes" onLobby={closeGamePage} onOpenPage={openSidePage} />}
  </PageFrame>;



  if (classChoiceUserId !== session.user.sub || classChoice === 'loading') {
    return <main className="fibula-loading-screen" aria-live="polite"><LoadingSpinner /></main>;
  }
  if (classChoice === 'needs-choice' || creatingProfileSlot !== null) {
    return <main className="first-class-entry">
      <div className="lobby-screen is-page-backdrop" aria-hidden="true">
        <div className="lobby-sky"><i className="lobby-moon"/><i className="lobby-star star-one"/><i className="lobby-star star-two"/><i className="lobby-star star-three"/><i className="lobby-star star-four"/><i className="lobby-star star-five"/><i className="lobby-star star-six"/><i className="lobby-star star-seven"/><i className="lobby-comet"/></div>
        <canvas ref={lobbyGrassCanvasRef} className="lobby-grass-floor"/>
        <i className="lobby-ground-light"/>
        <div className="lobby-character-wrap"><canvas ref={lobbyCharacterCanvasRef} className="lobby-character-canvas"/></div>
      </div>
      {classesPage}
    </main>;
  }
  if (classChoice === 'unknown') {
    return <main className="class-choice-gate" aria-live="polite">
      <div className="class-choice-gate-card">
        <h1>Não foi possível verificar suas classes</h1>
        <p>Conecte-se à internet e tente novamente. Não entraremos no jogo até confirmar suas classes.</p>
        <button type="button" className="class-choice-retry" onClick={retryClassChoiceCheck}>Tentar novamente</button>
      </div>
    </main>;
  }

  return <>{activeCraftingStation ? <><div className="lobby-screen is-page-backdrop" aria-hidden="true">
      <div className="lobby-sky"><i className="lobby-moon"/><i className="lobby-star star-one"/><i className="lobby-star star-two"/><i className="lobby-star star-three"/><i className="lobby-star star-four"/><i className="lobby-star star-five"/><i className="lobby-star star-six"/><i className="lobby-star star-seven"/><i className="lobby-comet"/></div>
      <canvas ref={lobbyGrassCanvasRef} className="lobby-grass-floor"/>
      <i className="lobby-ground-light"/>
      <div className="lobby-character-wrap"><canvas ref={lobbyCharacterCanvasRef} className="lobby-character-canvas"/></div>
    </div><PageFrame eyebrow="ESTAÇÃO DE CRIAÇÃO" title={activeCraftingStation.title} onBack={closeGamePage} hideHeader={activeCraftingStation.id === 'fogao' || activeCraftingStation.id === 'bigorna' || activeCraftingStation.id === 'joalheria' || activeCraftingStation.id === 'costura'} stateClassName={activeCraftingStation.id === 'bigorna' ? 'forge-page' : activeCraftingStation.id === 'joalheria' ? 'jewelry-page' : activeCraftingStation.id === 'costura' ? 'tailor-page' : activeCraftingStation.id === 'fogao' ? (preparedCookingMeals.filter(meal => (meal.productionReadyAt ?? 0) > cookingClock).length > 0 ? 'is-burning is-burning-' + Math.min(3, preparedCookingMeals.filter(meal => (meal.productionReadyAt ?? 0) > cookingClock).length) : 'is-idle') : undefined}>
      <div className="station-page-content">
        <div className="lobby-crafting-content">

              {activeCraftingStation.id !== 'fogao' && activeCraftingStation.id !== 'bigorna' && activeCraftingStation.id !== 'joalheria' && activeCraftingStation.id !== 'costura' && <div className="lobby-crafting-emblem" aria-hidden="true">{stationPresentation.icon}</div>}
              {activeCraftingStation.id !== 'fogao' && activeCraftingStation.id !== 'bigorna' && activeCraftingStation.id !== 'joalheria' && activeCraftingStation.id !== 'costura' && <p>{stationPresentation.description}</p>}
              {activeCraftingStation.id === 'costura' && CONFIG.rulesV2.armorCraftingEnabled ? <div className="tailor-workspace tailor-forge-workspace" data-crafted-count={craftedArmors.length}>
                    <div className="station-scene-frame tailor-scene-frame">
                      <TailorScene>
                        {tailorProductionPreview?.kind === 'armor' && <ForgeProductionPreview {...tailorProductionPreview} onClose={() => setTailorProductionPreview(null)} />}
                      </TailorScene>
                      {selectedTailorCoreId && <CoreDetailOverlay open={coreDetailOpen} onClose={() => setCoreDetailOpen(false)}>
                        <CoreDetail itemId={selectedTailorCoreId} armorTypes={['couro']}/>
                      </CoreDetailOverlay>}
                    </div>
                    <div className="forge-lower-panel tailor-forge-lower">
                      <TailorCraftSlots
                        type="couro"
                        stationName="Alfaiataria"
                        coreItemId={selectedTailorCoreId}
                        showCoreDetail={!!selectedTailorCoreId}
                        coreDetailOpen={coreDetailOpen}
                        onShowCoreDetail={() => setCoreDetailOpen(true)}
                        baseItemId={tailorHideSelection?.itemId ?? null}
                        expectedBaseItemIds={selectedTailorCore && selectedTailorPiece ? [armorMaterialItemIds('couro', selectedTailorPiece, 'algodao', selectedTailorCore.rarity).base.itemId] : []}
                        expectedLiningItemIds={selectedTailorCore && selectedTailorPiece ? (['algodao', 'linho', 'couro_refinado'] as const).map(lining => armorMaterialItemIds('couro', selectedTailorPiece, lining, selectedTailorCore.rarity).lining.itemId) : []}
                        baseQuantity={tailorHideSelection?.quantity ?? 0}
                        baseRequired={tailorHideRequired}
                        liningItemId={tailorLiningSelection?.itemId ?? null}
                        liningQuantity={tailorLiningSelection?.quantity ?? 0}
                        liningRequired={tailorLiningRequired}
                        busy={tailorCraftBusy}
                        disabled={lobbyChestStatus !== 'ready' || !cookingOnline || !fibulaSupabase || !tailorMaterialsReady}
                        disabledReason={lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline || !fibulaSupabase ? 'Conecte-se para fabricar a armadura.' : 'Selecione o núcleo e todos os materiais indicados nos slots.'}
                        feedback={tailorFeedback}
                        renderIcon={inventoryItemIcon}
                        glowStyle={itemRarityGlow}
                        label={itemLabel}
                        onClearCore={() => { if (!tailorCraftLockRef.current) { setSelectedTailorCoreId(null); setTailorHideSelection(null); setTailorLiningSelection(null); setTailorFeedback(''); } }}
                        onClearBase={() => setTailorHideSelection(null)}
                        onClearLining={() => setTailorLiningSelection(null)}
                        onCraft={() => void craftTailorArmor()}
                      />
                      <section className="forge-zone forge-chest-zone tailor-chest-zone" aria-label="Baú da Alfaiataria">
                        <div className="forge-panel-heading"><strong>BAÚ</strong><span>Núcleos revelados · Couro e forros</span></div>
                        <div className="forge-material-grid forge-chest-grid tailor-chest-grid" aria-label="Núcleos e materiais no Baú">
                          {sortedTailorChestStacks.map(item => {
                            const parsed = parseCoreItemId(item.itemId);
                            if (parsed?.kind === 'closed') return <button type="button" key={item.itemId}
                              className="forge-material-item forge-core-item"
                              data-rarity={itemRarityKey(item.itemId)}
                              onClick={() => openBauCoreActions(item, undefined, ['couro'], true)}>
                              <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                              <small>×{item.quantity}</small>
                            </button>;
                            if (parsed?.kind === 'revealed') {
                              const selectable = parsed.core.category === 'armor' && !!parsed.core.equipmentType;
                              return <button type="button" key={item.itemId}
                                className={'forge-material-item forge-core-item' + (selectedTailorCoreId === item.itemId ? ' selected' : '')}
                                aria-pressed={selectedTailorCoreId === item.itemId}
                                data-rarity={itemRarityKey(item.itemId)}
                                onClick={() => openBauCoreActions(item, selectable ? () => selectTailorCore(item.itemId) : undefined, ['couro'], !selectable || tailorCraftBusy || tailorCraftLockRef.current)}>
                                <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                                <strong>{itemLabel(item.itemId)}</strong><small>×{item.quantity}</small>
                              </button>;
                            }
                            const base = getBaseItemId(item.itemId);
                            const rarity = getItemRarity(item.itemId) ?? 'normal';
                            const selected = tailorHideSelection?.itemId === item.itemId || tailorLiningSelection?.itemId === item.itemId;
                            const isHide = base === 'wolf_hide';
                            const isLining = base === 'cotton' || base === 'linen' || base === 'refined_leather';
                            const slotFree = isHide ? (!tailorHideSelection || selected) : isLining && (!tailorLiningSelection || selected);
                            const compatible = !!selectedTailorCore && rarity === selectedTailorCore.rarity && slotFree && (isHide || isLining);
                            return <button type="button" key={item.itemId}
                              className={'forge-material-item forge-chest-item' + (selected ? ' selected' : '') + (!compatible ? ' incompatible' : '')}
                              data-rarity={itemRarityKey(item.itemId)}
                              disabled={!compatible || tailorCraftBusy || tailorCraftLockRef.current}
                              onClick={() => selectTailorMaterial(item)}>
                              <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                              <strong>{itemLabel(item.itemId)}</strong>
                              <small>×{item.quantity}{selected ? ' · selecionado' : ''}</small>
                            </button>;
                          })}
                          {tailorChestStacks.length === 0 && <p className="forge-empty">O Baú está vazio.</p>}
                        </div>
                      </section>
                    </div>
                  </div>
                : lobbyChestStatus === 'loading' ? <div className="fibula-loading-inline"><LoadingSpinner size={24} /></div>
                : lobbyChestStatus === 'error' ? <div role="alert"><p>Não foi possível carregar o Baú.</p><button type="button" onClick={() => void refreshLobbyChestFromCloud()}>Tentar de novo</button></div>
                : activeCraftingStation.id === 'costura' ? <div className="tailor-workspace">
                <TailorScene>
                  <div className="tailor-preview-slots" aria-label="Prévia dos espaços de armadura">
                    {['Peça', 'Forro', 'Costura'].map(label => <div className="tailor-preview-slot" key={label} aria-disabled="true"><strong>{label}</strong><small>Em breve</small></div>)}
                  </div>
                </TailorScene>
                <section className="forge-zone tailor-fabrics-zone" aria-label="Tecidos no Baú">
                  <div className="forge-panel-heading"><strong>TECIDOS</strong><span>Materiais disponíveis no Baú</span></div>
                  <div className="forge-material-grid tailor-fabric-grid" aria-label="Tecidos disponíveis no Baú">
                    {tailorFabricStacks.map(item => <div className="forge-material-item tailor-fabric-item" key={item.itemId} data-rarity={itemRarityKey(item.itemId)}>
                      <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><strong>{itemLabel(item.itemId)}</strong><small>×{item.quantity}</small>
                    </div>)}
                    {tailorFabricStacks.length === 0 && <p className="forge-empty tailor-empty">Nenhum tecido no Baú.</p>}
                  </div>
                  <p className="tailor-fabric-note">Aqui serão feitas as armaduras: couro (tipo 1) e bronze (tipo 2), com forro e costura.</p>
                </section>
                <div className="tailor-action-area"><button type="button" className="tailor-sew-button" disabled>Costurar · Em breve</button></div>
              </div> : activeCraftingStation.id === 'joalheria' ? <div className="jewelry-workspace">
                <div className="jewelry-stage">
                  <JewelryScene revealAnimating={jewelryRevealAnimating} />
                  {jewelrySlotCore?.kind === 'revealed' && jewelrySlotCoreId && <CoreDetailOverlay open={coreDetailOpen} onClose={() => setCoreDetailOpen(false)}>
                    <CoreDetail itemId={jewelrySlotCoreId} armorTypes={['couro','bronze']}/>
                  </CoreDetailOverlay>}
                  <div className="jewelry-ui-layer">
                    <div className="jewelry-scene-header"><h2>JOALHERIA</h2></div>
                    {jewelryProductionPreview && <ForgeProductionPreview {...jewelryProductionPreview} onClose={() => setJewelryProductionPreview(null)} />}
                  </div>
                </div>
                <div className="forge-lower-panel jewelry-forge-lower">
                  <section className="forge-zone forge-selection-zone jewelry-selection-zone" aria-label="Materiais selecionados">
                    <div className="forge-panel-heading">
                      <strong>MATERIAIS SELECIONADOS</strong>
                      {jewelryAccessoryCore
                        ? <span className="jewelry-recipe-pill"
                            title="O tipo da peça vem definido pelo núcleo."
                            aria-label={'Receita do acessório: ' + (jewelryAccessoryTypeLabel ?? 'Tipo inválido') + ' · ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + '. O tipo da peça vem definido pelo núcleo.'}>
                            {(jewelryAccessoryTypeLabel ?? 'Tipo inválido') + ' · ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity)}
                          </span>
                        : <span>Núcleo e material para revelação</span>}
                      {jewelrySlotCore?.kind === 'revealed' && jewelrySlotCoreId && <button type="button" className="core-detail-open-button" aria-label="Ver detalhes do núcleo" aria-expanded={coreDetailOpen} onClick={() => setCoreDetailOpen(true)}><span aria-hidden="true">i</span></button>}
                    </div>
                    <div className="forge-recipe-slots" aria-label="Slots da Joalheria">
                      <button type="button"
                        className={jewelrySlotCoreId ? 'forge-recipe-slot forge-core-recipe-slot filled' : 'forge-recipe-slot forge-core-recipe-slot'}
                        data-rarity={jewelrySlotCoreId ? itemRarityKey(jewelrySlotCoreId) : 'normal'}
                        onClick={() => {
                          if (jewelryActionBusy) return;
                          setSelectedJewelryCoreId(null);
                          setJewelryCottonSelection(0);
                          setJewelryAccessoryBronzeSelection(0);
                          setJewelryAccessoryLiningSelection(0);
                          setJewelryAccessoryLining('linho');
                          setJewelryResultCoreId(null);
                          setJewelryFeedback('');
                        }}
                        aria-label={jewelrySlotCoreId
                          ? 'Núcleo ' + itemLabel(jewelrySlotCoreId) + ' ' + (jewelrySlotCore?.kind === 'closed' ? (JEWELRY_RARITY_LABELS[jewelrySlotCore.rarity] ?? jewelrySlotCore.rarity) : jewelrySlotCore?.kind === 'revealed' ? (JEWELRY_RARITY_LABELS[jewelrySlotCore.core.rarity] ?? jewelrySlotCore.core.rarity) : '') + ', 1 de 1'
                          : 'Núcleo, 0 de 1'}
                        title={jewelrySlotCoreId ? 'Núcleo ' + itemLabel(jewelrySlotCoreId) : 'Núcleo vazio'}>
                        <span style={jewelrySlotCoreId ? itemRarityGlow(jewelrySlotCoreId) : undefined}>
                          {jewelrySlotCoreId ? inventoryItemIcon(jewelrySlotCoreId) : '＋'}
                        </span>
                        {!jewelrySlotCoreId && <strong>Núcleo</strong>}
                        <small>{jewelrySlotCoreId ? '1/1' : '0/1'}</small>
                      </button>
                      {jewelrySlotCore?.kind === 'closed' && jewelryCottonItemId && <button type="button"
                        className={jewelryCottonSelected > 0 ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
                        data-rarity={itemRarityKey(jewelryCottonItemId)}
                        onClick={() => { if (!jewelryActionBusy) { setJewelryCottonSelection(0); setJewelryFeedback(''); } }}
                        aria-label={'Algodão ' + (JEWELRY_RARITY_LABELS[selectedJewelryRarity ?? 'normal'] ?? 'Normal') + ', ' + jewelryCottonSelected + ' de ' + JEWELRY_POLISH_COTTON_COST}
                        title={'Algodão ' + (JEWELRY_RARITY_LABELS[selectedJewelryRarity ?? 'normal'] ?? 'Normal') + ', ' + jewelryCottonSelected + ' de ' + JEWELRY_POLISH_COTTON_COST}>
                        <span className={jewelryCottonSelected > 0 ? undefined : 'recipe-expected-single'} style={{ ...itemRarityGlow(jewelryCottonItemId), opacity: jewelryCottonSelected > 0 ? 1 : 0.55 }}>{inventoryItemIcon(jewelryCottonItemId)}</span>
                        <small>{jewelryCottonSelected}/{JEWELRY_POLISH_COTTON_COST}</small>
                      </button>}
                      {jewelryAccessoryCore && jewelryAccessoryBronzeItemId && <button type="button"
                        className={jewelryAccessoryBronzeSelected > 0 ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
                        data-rarity={itemRarityKey(jewelryAccessoryBronzeItemId)}
                        onClick={() => { if (!jewelryActionBusy) { setJewelryAccessoryBronzeSelection(0); setJewelryFeedback(''); } }}
                        aria-label={'Bronze ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + ', ' + jewelryAccessoryBronzeSelected + ' de ' + jewelryAccessoryBronzeRequired}
                        title={'Bronze ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + ', ' + jewelryAccessoryBronzeSelected + ' de ' + jewelryAccessoryBronzeRequired}>
                        <span className={jewelryAccessoryBronzeSelected > 0 ? undefined : 'recipe-expected-single'} style={{ ...itemRarityGlow(jewelryAccessoryBronzeItemId), opacity: jewelryAccessoryBronzeSelected > 0 ? 1 : 0.55 }}>{inventoryItemIcon(jewelryAccessoryBronzeItemId)}</span>
                        <small>{jewelryAccessoryBronzeSelected}/{jewelryAccessoryBronzeRequired}</small>
                      </button>}
                      {jewelryAccessoryCore && jewelryAccessoryLiningItemId && <button type="button"
                        className={jewelryAccessoryLiningSelected > 0 ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
                        data-rarity={itemRarityKey(jewelryAccessoryLiningItemId)}
                        onClick={() => { if (!jewelryActionBusy) { setJewelryAccessoryLiningSelection(0); setJewelryFeedback(''); } }}
                        aria-label={jewelryAccessoryLiningSelected > 0
                          ? (jewelryAccessoryLining === 'linho' ? 'Linho' : 'Couro refinado') + ' ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + ', ' + jewelryAccessoryLiningSelected + ' de ' + jewelryAccessoryLiningRequired
                          : 'Alça: Linho ou Couro refinado ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + ', 0 de ' + jewelryAccessoryLiningRequired}
                        title={jewelryAccessoryLiningSelected > 0
                          ? (jewelryAccessoryLining === 'linho' ? 'Linho' : 'Couro refinado') + ' ' + (JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity] ?? jewelryAccessoryCore.rarity) + ', ' + jewelryAccessoryLiningSelected + ' de ' + jewelryAccessoryLiningRequired
                          : 'Alça: Linho ou Couro refinado'}>
                        {jewelryAccessoryLiningSelected > 0
                          ? <span style={itemRarityGlow(jewelryAccessoryLiningItemId)}>{inventoryItemIcon(jewelryAccessoryLiningItemId)}</span>
                          : <span className="recipe-expected-icons" aria-hidden="true">
                              {[weaponMaterialItemId('linen', jewelryAccessoryCore.rarity), weaponMaterialItemId('refined_leather', jewelryAccessoryCore.rarity)].map(itemId => <span key={itemId} style={{ ...itemRarityGlow(itemId), opacity: 0.55 }}>{inventoryItemIcon(itemId)}</span>)}
                            </span>}
                        <small>{jewelryAccessoryLiningSelected}/{jewelryAccessoryLiningRequired}</small>
                      </button>}
                    </div>
                    {jewelryAccessoryCore && <div className="jewelry-accessory-recipe" title="O tipo da peça vem definido pelo núcleo.">
                      <div className="jewelry-lining-options" aria-label="Material da alça">
                        <button type="button" className={jewelryAccessoryLining === 'linho' ? 'jewelry-lining-choice selected' : 'jewelry-lining-choice'}
                          aria-pressed={jewelryAccessoryLining === 'linho'} disabled={jewelryActionBusy}
                          onClick={() => { setJewelryAccessoryLining('linho'); setJewelryAccessoryLiningSelection(0); setJewelryFeedback(''); }}>Linho</button>
                        <button type="button" className={jewelryAccessoryLining === 'couro_refinado' ? 'jewelry-lining-choice selected' : 'jewelry-lining-choice'}
                          aria-pressed={jewelryAccessoryLining === 'couro_refinado'} disabled={jewelryActionBusy}
                          onClick={() => { setJewelryAccessoryLining('couro_refinado'); setJewelryAccessoryLiningSelection(0); setJewelryFeedback(''); }}>Couro refinado</button>
                      </div>
                    </div>}
                    <div className="forge-action-area forge-selection-action">
                      <button type="button" className="forge-craft-button"
                        disabled={lobbyChestStatus !== 'ready' || jewelryActionBusy || !cookingOnline || !(jewelryAccessoryCore ? jewelryCanCraft : jewelryCanReveal)}
                        aria-describedby={lobbyChestStatus !== 'ready' || jewelryActionBusy || !cookingOnline || !(jewelryAccessoryCore ? jewelryCanCraft : jewelryCanReveal) ? 'jewelry-craft-disabled-reason' : undefined}
                        title={lobbyChestStatus !== 'ready' || jewelryActionBusy || !cookingOnline || !(jewelryAccessoryCore ? jewelryCanCraft : jewelryCanReveal)
                          ? (lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline ? 'Conecte-se para revelar ou fabricar.' : jewelryAccessoryCore ? 'Selecione as quantidades de bronze e alça indicadas nos slots.' : 'Selecione um núcleo fechado e algodão suficiente para revelar.')
                          : undefined}
                        onClick={() => {
                          if (jewelryAccessoryCore && jewelrySlotCoreId) void craftAccessoryFromChest(jewelrySlotCoreId);
                          else if (jewelryActionIsClosed && jewelrySlotCoreId) void revealCoreFromChest(jewelrySlotCoreId);
                        }}>
                        {jewelryActionBusy ? <LoadingSpinner size={18} label={jewelryAccessoryCore ? 'Fabricando acessório' : 'Salvando revelação'} /> : jewelryAccessoryCore ? 'Fabricar' : jewelryActionIsClosed ? 'Revelar' : 'Selecione um núcleo'}
                      </button>
                      {(lobbyChestStatus !== 'ready' || jewelryActionBusy || !cookingOnline || !(jewelryAccessoryCore ? jewelryCanCraft : jewelryCanReveal)) && <span id="jewelry-craft-disabled-reason" className="sr-only">
                        {lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline ? 'Conecte-se para revelar ou fabricar.' : jewelryAccessoryCore ? 'Selecione as quantidades de bronze e alça indicadas nos slots.' : 'Selecione um núcleo fechado e algodão suficiente para revelar.'}
                      </span>}
                      {jewelryFeedback && <p className={'forge-feedback' + (jewelryFeedback.startsWith('Faltam') ? ' sr-only' : '')} role="status">{jewelryFeedback}</p>}
                      {jewelryActionIsClosed && jewelryCottonAvailable < JEWELRY_POLISH_COTTON_COST && <p className="forge-feedback sr-only" role="status">
                        Faltam {JEWELRY_POLISH_COTTON_COST - jewelryCottonAvailable} algodões {JEWELRY_RARITY_LABELS[selectedJewelryRarity ?? ''] ?? selectedJewelryRarity}.
                      </p>}
                      {jewelryAccessoryCore && jewelryAccessoryBronzeSelected < jewelryAccessoryBronzeRequired && <p className={'forge-feedback' + (jewelryAccessoryBronzeAvailable < jewelryAccessoryBronzeRequired ? ' sr-only' : '')} role="status">
                        {jewelryAccessoryBronzeAvailable < jewelryAccessoryBronzeRequired
                          ? `Faltam ${jewelryAccessoryBronzeRequired - jewelryAccessoryBronzeAvailable} barras de bronze ${JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity]}.`
                          : `Selecione ${jewelryAccessoryBronzeRequired} barras de bronze ${JEWELRY_RARITY_LABELS[jewelryAccessoryCore.rarity]}.`}
                      </p>}
                      {jewelryAccessoryCore && jewelryAccessoryLiningSelected < jewelryAccessoryLiningRequired && <p className={'forge-feedback' + (jewelryAccessoryLiningAvailable < jewelryAccessoryLiningRequired ? ' sr-only' : '')} role="status">
                        {jewelryAccessoryLiningAvailable < jewelryAccessoryLiningRequired
                          ? `Faltam ${jewelryAccessoryLiningRequired - jewelryAccessoryLiningAvailable} unidades de ${jewelryAccessoryLining === 'linho' ? 'linho' : 'couro refinado'}.`
                          : `Selecione ${jewelryAccessoryLiningRequired} unidades de ${jewelryAccessoryLining === 'linho' ? 'linho' : 'couro refinado'}.`}
                      </p>}
                      {!cookingOnline && <small className="forge-offline">Sem internet: revelar e fabricar exigem conexão.</small>}
                    </div>
                  </section>
                  <section className="forge-zone forge-chest-zone jewelry-chest-zone" aria-label="Baú da Joalheria">
                    <div className="forge-panel-heading">
                      <strong>BAÚ</strong>
                      <span>Núcleos e materiais disponíveis</span>
                    </div>
                    <div className="forge-material-grid forge-chest-grid jewelry-chest-grid" aria-label="Itens do Baú">
                      {jewelryChestVisibleStacks.map(item => {
                        const parsed = parseCoreItemId(item.itemId);
                        if (parsed?.kind === 'closed') {
                          const selected = selectedJewelryCoreId === item.itemId;
                          return <button type="button" key={item.itemId}
                            className={'forge-material-item forge-chest-item forge-core-item' + (selected ? ' selected' : '')}
                            data-rarity={itemRarityKey(item.itemId)}
                            aria-pressed={selected}
                            onClick={() => openBauCoreActions(item, () => {
                              if (jewelryActionBusy) return;
                              setSelectedJewelryCoreId(current => current === item.itemId ? null : item.itemId);
                              setJewelryCottonSelection(0);
                              setJewelryAccessoryBronzeSelection(0);
                              setJewelryAccessoryLiningSelection(0);
                              setJewelryAccessoryLining('linho');
                              setJewelryResultCoreId(null);
                              setJewelryFeedback('');
                            }, ['couro','bronze'], jewelryActionBusy)}>
                            <span style={itemRarityGlow(item.itemId)}><img src="/assets/cores/nucleo-fechado.png" alt="" aria-hidden="true" /></span>
                            <small>×{item.quantity}</small>
                          </button>;
                        }
                        if (parsed?.kind === 'revealed') {
                          const accessory = parsed.core.category === 'accessory';
                          const selected = selectedJewelryCoreId === item.itemId;
                          const content = <>
                            <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                            <strong>{itemLabel(item.itemId)}</strong>
                            <small>{accessory ? `×${item.quantity}` : parsed.core.category === 'weapon' ? 'Bigorna' : 'Alfaiataria'}</small>
                            {!accessory && <small>×{item.quantity}</small>}
                          </>;
                          return <button type="button" key={item.itemId}
                            className={'forge-material-item forge-chest-item forge-core-item' + (selected ? ' selected' : '')}
                            data-rarity={itemRarityKey(item.itemId)}
                            aria-pressed={selected}
                            onClick={() => openBauCoreActions(item, accessory ? () => {
                              if (jewelryActionBusy) return;
                              setSelectedJewelryCoreId(current => current === item.itemId ? null : item.itemId);
                              setJewelryCottonSelection(0);
                              setJewelryAccessoryBronzeSelection(0);
                              setJewelryAccessoryLiningSelection(0);
                              setJewelryAccessoryLining('linho');
                              setJewelryResultCoreId(null);
                              setJewelryFeedback('');
                            } : undefined, ['couro','bronze'], !accessory || jewelryActionBusy)}>{content}</button>;
                        }
                        const compatibleCotton = !jewelryAccessoryCore && selectedJewelryCoreParsed?.kind === 'closed'
                          && item.itemId === jewelryCottonItemId;
                        const compatibleAccessoryBronze = !!jewelryAccessoryCore && item.itemId === jewelryAccessoryBronzeItemId;
                        const compatibleAccessoryLining = !!jewelryAccessoryCore && item.itemId === jewelryAccessoryLiningItemId;
                        const selectedCotton = compatibleCotton && jewelryCottonSelected > 0;
                        const selectedAccessoryBronze = compatibleAccessoryBronze && jewelryAccessoryBronzeSelected > 0;
                        const selectedAccessoryLining = compatibleAccessoryLining && jewelryAccessoryLiningSelected > 0;
                        const selectedQuantity = selectedCotton ? jewelryCottonSelected
                          : selectedAccessoryBronze ? jewelryAccessoryBronzeSelected
                            : selectedAccessoryLining ? jewelryAccessoryLiningSelected : 0;
                        const requiredQuantity = compatibleCotton ? JEWELRY_POLISH_COTTON_COST
                          : compatibleAccessoryBronze ? jewelryAccessoryBronzeRequired
                            : compatibleAccessoryLining ? jewelryAccessoryLiningRequired : 0;
                        const content = <>
                          <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                          <strong>{itemLabel(item.itemId)}</strong>
                          <small>×{item.quantity}{selectedQuantity > 0 ? ` · ${selectedQuantity}/${requiredQuantity}` : ''}</small>
                        </>;
                        return compatibleCotton || compatibleAccessoryBronze || compatibleAccessoryLining
                          ? <button type="button" key={item.itemId}
                            className={'forge-material-item forge-chest-item' + (selectedQuantity > 0 ? ' selected' : '')}
                            data-rarity={itemRarityKey(item.itemId)}
                            disabled={jewelryActionBusy}
                            onClick={() => {
                              if (jewelryActionBusy) return;
                              const quantity = Math.min(requiredQuantity, item.quantity);
                              if (compatibleCotton) {
                                setJewelryCottonSelection(quantity);
                                const missing = JEWELRY_POLISH_COTTON_COST - quantity;
                                setJewelryFeedback(missing > 0 ? `Faltam ${missing} algodões ${JEWELRY_RARITY_LABELS[selectedJewelryRarity ?? ''] ?? selectedJewelryRarity} para revelar.` : '');
                              } else if (compatibleAccessoryBronze) {
                                setJewelryAccessoryBronzeSelection(quantity);
                                const missing = jewelryAccessoryBronzeRequired - quantity;
                                setJewelryFeedback(missing > 0 ? `Faltam ${missing} barras de bronze ${JEWELRY_RARITY_LABELS[jewelryAccessoryCore?.rarity ?? 'normal']}.` : '');
                              } else {
                                setJewelryAccessoryLiningSelection(quantity);
                                const missing = jewelryAccessoryLiningRequired - quantity;
                                const liningName = jewelryAccessoryLining === 'linho' ? 'linho' : 'couro refinado';
                                setJewelryFeedback(missing > 0 ? `Faltam ${missing} unidades de ${liningName} ${JEWELRY_RARITY_LABELS[jewelryAccessoryCore?.rarity ?? 'normal']}.` : '');
                              }
                            }}>{content}</button>
                          : <div className="forge-material-item forge-chest-item is-inert" key={item.itemId} data-rarity={itemRarityKey(item.itemId)}>{content}</div>;
                      })}
                      {jewelryChestVisibleStacks.length === 0 && <p className="forge-empty">O Baú está vazio.</p>}
                    </div>
                  </section>
                </div>
              </div>: activeCraftingStation.id === 'bigorna' ? <>
                <div className="forge-workspace">
                  <div className="station-scene-frame forge-scene-frame">
                    <ForgeScene intensity={forgeIntensity} hammering={forgeHammering}>
                      {forgeProductionPreview && <ForgeProductionPreview {...forgeProductionPreview} onClose={() => setForgeProductionPreview(null)} />}
                    </ForgeScene>
                    {(selectedArmorCore || selectedWeaponCore) && selectedWeaponCoreId && <CoreDetailOverlay open={coreDetailOpen} onClose={() => setCoreDetailOpen(false)}>
                      <CoreDetail itemId={selectedWeaponCoreId} armorTypes={['bronze']}/>
                    </CoreDetailOverlay>}
                  </div>
                  <div className="forge-lower-panel">
                    {selectedArmorCore ? <TailorCraftSlots
                      type="bronze"
                      stationName="Bigorna"
                      coreItemId={selectedWeaponCoreId}
                      showCoreDetail={!!selectedWeaponCoreId && !!(selectedArmorCore || selectedWeaponCore)}
                      coreDetailOpen={coreDetailOpen}
                      onShowCoreDetail={() => setCoreDetailOpen(true)}
                      baseItemId={anvilArmorBaseSelection?.itemId ?? null}
                      expectedBaseItemIds={selectedArmorCore && selectedArmorPiece ? [armorMaterialItemIds('bronze', selectedArmorPiece, 'algodao', selectedArmorCore.rarity).base.itemId] : []}
                      expectedLiningItemIds={selectedArmorCore && selectedArmorPiece ? (['algodao', 'linho', 'couro_refinado'] as const).map(lining => armorMaterialItemIds('bronze', selectedArmorPiece, lining, selectedArmorCore.rarity).lining.itemId) : []}
                      baseQuantity={anvilArmorBaseSelection?.quantity ?? 0}
                      baseRequired={anvilArmorBaseRequired}
                      liningItemId={anvilArmorLiningSelection?.itemId ?? null}
                      liningQuantity={anvilArmorLiningSelection?.quantity ?? 0}
                      liningRequired={anvilArmorLiningRequired}
                      busy={armorCraftBusy}
                      disabled={lobbyChestStatus !== 'ready' || !cookingOnline || !fibulaSupabase || !anvilArmorMaterialsReady}
                      disabledReason={lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline || !fibulaSupabase ? 'Conecte-se para fabricar a armadura.' : 'Selecione o núcleo e todos os materiais indicados nos slots.'}
                      feedback={anvilArmorFeedback}
                      renderIcon={inventoryItemIcon}
                      glowStyle={itemRarityGlow}
                      label={itemLabel}
                      rarityKey={itemRarityKey}
                      onClearCore={() => {
                        if (!anvilArmorCraftLockRef.current) {
                          setSelectedWeaponCoreId(null);
                          setAnvilArmorBaseSelection(null);
                          setAnvilArmorLiningSelection(null);
                          setAnvilArmorFeedback('');
                        }
                      }}
                      onClearBase={() => setAnvilArmorBaseSelection(null)}
                      onClearLining={() => setAnvilArmorLiningSelection(null)}
                      onCraft={() => void craftAnvilArmor()}
                    /> : <section className="forge-zone forge-selection-zone" aria-label="Materiais selecionados para fabricação">
                      <div className="forge-panel-heading">
                        <strong>MATERIAIS SELECIONADOS</strong>
                        <span>Núcleo e componentes da receita</span>
                        {selectedWeaponCoreId && selectedWeaponCore && <button type="button" className="core-detail-open-button" aria-label="Ver detalhes do núcleo" aria-expanded={coreDetailOpen} onClick={() => setCoreDetailOpen(true)}><span aria-hidden="true">i</span></button>}
                      </div>
                      <div className="forge-recipe-slots" aria-label="Slots da receita">
                        {selectedWeaponCore && weaponRecipeRows.map(row => {
                          const partLabel = row.slot === 'mineral'
                            ? selectedWeaponModel === 'espada' ? 'Lâmina' : 'Ponta'
                            : row.slot === 'linen' ? 'Corda'
                              : row.slot === 'wood' ? selectedWeaponModel === 'arco' ? 'Haste' : 'Cabo' : row.slot;
                          const expectedItemIds = (row.slot === 'mineral' ? ['stone', 'bronze'] : [row.material.base])
                            .map(base => weaponMaterialItemId(base, selectedWeaponCore.rarity));
                          const rarityLabel = JEWELRY_RARITY_LABELS[selectedWeaponCore.rarity] ?? selectedWeaponCore.rarity;
                          const expectedDescription = expectedItemIds.map(itemId => itemLabel(itemId) + ' ' + rarityLabel).join(' ou ');
                          const slotDescription = row.selection
                            ? itemLabel(row.selection.itemId) + ' ' + rarityLabel + ', ' + row.selection.quantity + ' de ' + row.material.quantity
                            : partLabel + ': ' + expectedDescription + ', 0 de ' + row.material.quantity;
                          const order = row.slot === 'linen' ? -2 : row.slot === 'wood' ? -1 : 1;
                          return <button type="button" key={row.slot}
                            className={row.selection ? 'forge-recipe-slot forge-material-recipe-slot filled' : 'forge-recipe-slot forge-material-recipe-slot'}
                            data-rarity={row.selection ? itemRarityKey(row.selection.itemId) : itemRarityKey(expectedItemIds[0])}
                            style={{ order }}
                            onClick={() => clearForgeMaterial(row.slot)}
                            aria-label={slotDescription} title={slotDescription}>
                            {row.selection
                              ? <span style={itemRarityGlow(row.selection.itemId)}>{inventoryItemIcon(row.selection.itemId)}</span>
                              : expectedItemIds.length > 1
                                ? <span className="recipe-expected-icons" aria-hidden="true">{expectedItemIds.map(itemId => <span key={itemId} style={{ ...itemRarityGlow(itemId), opacity: 0.55 }}>{inventoryItemIcon(itemId)}</span>)}</span>
                                : <span className="recipe-expected-single" style={{ ...itemRarityGlow(expectedItemIds[0]), opacity: 0.55 }} aria-hidden="true">{inventoryItemIcon(expectedItemIds[0])}</span>}
                            <small>{row.selection?.quantity ?? 0}/{row.material.quantity}</small>
                          </button>;
                        })}
                        <button type="button" className={selectedWeaponCore ? 'forge-recipe-slot forge-core-recipe-slot filled' : 'forge-recipe-slot forge-core-recipe-slot'}
                          data-rarity={selectedWeaponCoreId ? itemRarityKey(selectedWeaponCoreId) : 'normal'}
                          style={{ order: 0 }}
                          onClick={() => { if (weaponCraftBusy) return; setSelectedWeaponCoreId(null); setSelectedWeaponMaterials([]); setForgeCraftResult(''); setWeaponFeedback(''); }}
                          aria-label={selectedWeaponCore
                            ? 'Núcleo ' + itemLabel(selectedWeaponCoreId!) + ' ' + (JEWELRY_RARITY_LABELS[selectedWeaponCore.rarity] ?? selectedWeaponCore.rarity) + ', 1 de 1'
                            : 'Núcleo, 0 de 1'}
                          title={selectedWeaponCoreId ? 'Núcleo ' + itemLabel(selectedWeaponCoreId) : 'Núcleo vazio'}>
                          <span style={selectedWeaponCoreId ? itemRarityGlow(selectedWeaponCoreId) : undefined}>{selectedWeaponCoreId ? inventoryItemIcon(selectedWeaponCoreId) : '＋'}</span>
                          {!selectedWeaponCore && <strong>Núcleo</strong>}
                          <small>{selectedWeaponCore ? '1/1' : '0/1'}</small>
                        </button>
                      </div>
                      <div className="forge-action-area forge-selection-action">
                        {forgeCraftResult && <div className="forge-result" role="status"><strong>{forgeCraftResult}</strong></div>}
                        <button type="button" className="forge-craft-button" onClick={() => void craftAnvilWeapon()}
                          disabled={lobbyChestStatus !== 'ready' || !selectedWeaponCore || !weaponMaterialsReady || !!weaponCompatibilityError || !cookingOnline || weaponCraftBusy}
                          aria-describedby={lobbyChestStatus !== 'ready' || !selectedWeaponCore || !weaponMaterialsReady || !!weaponCompatibilityError || !cookingOnline ? 'forge-weapon-craft-disabled-reason' : undefined}
                          title={lobbyChestStatus !== 'ready' || !selectedWeaponCore || !weaponMaterialsReady || !!weaponCompatibilityError || !cookingOnline || weaponCraftBusy
                            ? (lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline ? 'Conecte-se para fabricar.' : weaponCompatibilityError ?? (!selectedWeaponCore ? 'Selecione um núcleo de arma.' : 'Preencha os materiais indicados nos slots.'))
                            : undefined}>
                          {weaponCraftBusy ? <LoadingSpinner size={18} label="Fabricando arma" /> : 'Fabricar'}
                        </button>
                        {(lobbyChestStatus !== 'ready' || !selectedWeaponCore || !weaponMaterialsReady || !!weaponCompatibilityError || !cookingOnline) && <span id="forge-weapon-craft-disabled-reason" className="sr-only">
                          {lobbyChestStatus !== 'ready' ? 'Aguarde o Baú terminar de carregar.' : !cookingOnline ? 'Conecte-se para fabricar.' : weaponCompatibilityError ?? (!selectedWeaponCore ? 'Selecione um núcleo de arma.' : 'Preencha os materiais indicados nos slots.')}
                        </span>}
                        {weaponFeedback && !forgeCraftResult && <p className="forge-feedback" role="alert">{weaponFeedback}</p>}
                        {!cookingOnline && <small className="forge-offline">Sem conexão: fabricar exige internet.</small>}
                      </div>
                    </section>}
                  <section className="forge-zone forge-chest-zone" aria-label="Baú da Bigorna">
                    <div className="forge-panel-heading">
                      <strong>BAÚ</strong>
                      <span>Núcleos revelados · Materiais para equipamentos</span>
                    </div>
                    <div className="forge-material-grid forge-chest-grid" aria-label="Núcleos revelados e materiais para equipamentos no Baú">
                      {sortedAnvilChestStacks.map(item => {
                        const parsedCore = parseCoreItemId(item.itemId);
                        if (parsedCore) {
                          const isCraftableCore = parsedCore.kind === 'revealed'
                            && (parsedCore.core.category === 'weapon'
                              || (CONFIG.rulesV2.armorCraftingEnabled && parsedCore.core.category === 'armor' && !!parsedCore.core.equipmentType));
                          if (parsedCore.kind === 'closed') return <button type="button" className="forge-material-item forge-chest-item" key={item.itemId}
                            data-rarity={itemRarityKey(item.itemId)}
                            onClick={() => openBauCoreActions(item, undefined, ['bronze'], true)}>
                            <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                            <small>×{item.quantity}</small>
                          </button>;
                          return <button type="button" key={item.itemId}
                            className={'forge-material-item forge-core-item' + (selectedWeaponCoreId === item.itemId ? ' selected' : '')}
                            data-rarity={itemRarityKey(item.itemId)}
                            aria-pressed={selectedWeaponCoreId === item.itemId}
                            onClick={() => openBauCoreActions(item, isCraftableCore ? () => selectForgeCore(item.itemId) : undefined, ['bronze'], !isCraftableCore || weaponCraftBusy || armorCraftBusy)}>
                            <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                            <strong>{forgeChestItemLabel(item.itemId)}</strong>
                            <small>×{item.quantity}</small>
                          </button>;
                        }
                        const base = getBaseItemId(item.itemId);
                        const rarity = getItemRarity(item.itemId) ?? 'normal';
                        if (selectedArmorCore) {
                          const isBase = base === 'bronze';
                          const isLining = base === 'cotton' || base === 'linen' || base === 'refined_leather';
                          const selected = anvilArmorBaseSelection?.itemId === item.itemId || anvilArmorLiningSelection?.itemId === item.itemId;
                          const slotFree = isBase ? (!anvilArmorBaseSelection || selected) : isLining && (!anvilArmorLiningSelection || selected);
                          const compatible = rarity === selectedArmorCore.rarity && slotFree && (isBase || isLining);
                          return <button type="button" key={item.itemId}
                            className={'forge-material-item forge-chest-item' + (selected ? ' selected' : '') + (!compatible ? ' incompatible' : '')}
                            data-rarity={itemRarityKey(item.itemId)}
                            disabled={armorCraftBusy || !compatible}
                            onClick={() => selectAnvilArmorMaterial(item)}>
                            <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                            <strong>{forgeChestItemLabel(item.itemId)}</strong>
                            <small>×{item.quantity}{selected ? ' · selecionado' : ''}</small>
                          </button>;
                        }
                        const slot = base === 'stone' || base === 'bronze' ? 'mineral' : base;
                        const recipeRow = weaponRecipeRows.find(row => row.slot === slot);
                        const canSelect = ['wood', 'stone', 'bronze', 'linen'].includes(base)
                          && !!selectedWeaponCore && !!recipeRow && rarity === selectedWeaponCore.rarity;
                        const selected = selectedWeaponMaterials.find(selection => selection.slot === slot && selection.itemId === item.itemId);
                        return <button type="button" key={item.itemId}
                          className={'forge-material-item forge-chest-item' + (selected ? ' selected' : '') + (!canSelect ? ' incompatible' : '')}
                          data-rarity={itemRarityKey(item.itemId)}
                          disabled={weaponCraftBusy || !canSelect}
                          onClick={() => recipeRow && selectForgeMaterial(slot, item.itemId, recipeRow.material.quantity, item.quantity)}>
                          <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                          <strong>{forgeChestItemLabel(item.itemId)}</strong>
                          <small>×{item.quantity}{selected ? ' · ' + selected.quantity + '/' + recipeRow?.material.quantity : ''}</small>
                        </button>;
                      })}
                      {anvilChestStacks.length === 0 && <p className="forge-empty">O Baú está vazio.</p>}
                    </div>
                    </section>
                  </div>
                </div>
              </> : activeCraftingStation.id === 'fogao' ? <>
                <div className="cooking-station-form cooking-kitchen">
                  <div className={`cooking-production-panel cooking-oven-panel ${preparedCookingMeals.filter(meal => (meal.productionReadyAt ?? 0) > cookingClock).length > 0 ? 'is-burning is-burning-' + Math.min(3, preparedCookingMeals.filter(meal => (meal.productionReadyAt ?? 0) > cookingClock).length) : ''}`}>
                    <div className="cooking-pot-heading">
                      <div className="cooking-oven-heading-title">
                        <strong>FORNO DE PEDRA</strong>
                        
                      </div>
                      <span>{preparedCookingMeals.length}/3</span>
                    </div>
                    <div className="cooking-oven-mouth">
                      <div className="cooking-oven-fire" aria-hidden="true"><i /><i /><i /></div>
                      <div className="cooking-production-slots">
                      {Array.from({ length: 3 }, (_, index) => {
                        const meal = preparedCookingMeals[index];
                        const remaining = meal ? Math.max(0, Math.ceil(((meal.productionReadyAt ?? 0) - cookingClock) / 1000)) : 0;
                        return <div className={meal ? remaining > 0 ? 'cooking-production-slot cooking-in-progress' : 'cooking-production-slot cooking-ready' : 'cooking-production-slot'} key={meal?.id ?? 'production-' + index} data-rarity={meal?.rarity ?? 'normal'}>
                          <strong>Produção {index + 1}</strong>
                          {meal ? <>
                            <span className="cooking-production-icon" style={rarityGlowStyle(meal.rarity)}>{cookingMealArtwork(meal)}</span>
                            <b>{meal.name}</b>
                            {remaining > 0 ? <small>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</small>
                              : <button type="button" disabled={!cookingOnline || lobbyChestStatus !== 'ready'} onClick={() => void collectPreparedCookingMeal(meal)}>Pronto</button>}
                          </> : <small>Livre</small>}
                        </div>;
                      })}
                      </div>
                    </div>
                  </div>
                  <div className="cooking-pot-panel cooking-ingredient-workbench">
                    <div className="cooking-pot-heading"><strong>Ingredientes · 4 espaços</strong></div>
                    <div className="cooking-pot-slots" aria-label="Quatro espaços de ingredientes">
                      {Array.from({ length: 4 }, (_, index) => {
                        const item = panCookingSelections[index];
                        if (!item) return <div className="cooking-pot-slot" key={'empty-' + index}>
                          <span>＋</span><small>Espaço {index + 1}</small>
                        </div>;
                        const nextTotal = cookingSelectedTotal - 1;
                        const nextVarieties = panCookingSelections.length - (item.quantity === 1 ? 1 : 0);
                        const cannotRemove = nextTotal > getCookingCapacity(nextVarieties);
                        return <button type="button" className="cooking-pot-slot filled" key={item.itemId}
                          data-rarity={itemRarityKey(item.itemId)}
                          aria-label={'Retirar uma unidade de ' + itemLabel(item.itemId)}
                          onClick={() => removeCookingIngredientUnit(item.itemId)} disabled={cannotRemove}>
                          <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><strong>{itemLabel(item.itemId)}</strong><b>×{item.quantity}</b>
                        </button>;
                      })}
                    </div>
                    <button type="button" className="cooking-prepare-button" onClick={() => void prepareCookingMeal()}
                      disabled={!cookingOnline || lobbyChestStatus !== 'ready' || preparedCookingMeals.length >= 3 || !panCookingSelections.length || cookingSelectedTotal < 10 || cookingSelectedTotal > cookingCapacity}>Iniciar produção · 30 min</button>
                    <div className="lobby-chest-grid cooking-ingredient-grid" aria-label="Ingredientes disponíveis no Baú">
                      {cookingIngredientStacks.map(item => {
                        const selected = panCookingSelections.find(selection => selection.itemId === item.itemId)?.quantity ?? 0;
                        const nextCapacity = getCookingCapacity(panCookingSelections.length + (selected === 0 ? 1 : 0));
                        return <button type="button" className={selected > 0 ? 'quick-slot filled lobby-chest-slot cooking-ingredient selected' : 'quick-slot filled lobby-chest-slot cooking-ingredient'} key={item.itemId}
                          data-rarity={itemRarityKey(item.itemId)}
                          onClick={() => addCookingIngredientUnit(item.itemId)}
                          disabled={selected >= item.quantity || (selected === 0 && panCookingSelections.length >= 4)
                            || cookingSelectedTotal >= nextCapacity}>
                          <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                          <small>{itemLabel(item.itemId)}</small><b>×{item.quantity}</b>
                        </button>;
                      })}
                    </div>

                  </div>
                  {!cookingOnline && <small className="cooking-feedback" role="status">Sem conexão: cozinhar exige internet.</small>}
                  {cookingFeedback && <small className="cooking-feedback" role="status">{cookingFeedback}</small>}
                </div>
              </> : <>
                <div className="lobby-crafting-products"><span>PRODUÇÃO PREVISTA</span><strong>{stationPresentation.products}</strong></div>
                <small>Os recursos disponíveis no Baú são usados diretamente na fabricação.</small>
              </>}
            
        </div>
      </div>
    {(activeCraftingStation.id === 'bigorna' || activeCraftingStation.id === 'fogao' || activeCraftingStation.id === 'joalheria' || activeCraftingStation.id === 'costura') && <StationNav current={activeCraftingStation.id} onLobby={closeGamePage} onOpenStation={openStation} />}
      </PageFrame></> : <main className="game-shell" style={{ '--interface-scale': 1, '--controller-scale-setting': interfaceScale / 100 } as CSSProperties}>
    <header className="topbar">
      <div className="brand-mark">F<span>Í</span>BULA</div>
      <div className="subtitle">ONLINE <i /> SOBREVIVÊNCIA</div>
      <button className="help-button" onClick={() => { const nextMuted = !audioMuted; setAudioMuted(nextMuted); audioManager.setMuted(nextMuted); }} aria-label={audioMuted ? "Ligar efeitos sonoros" : "Desligar efeitos sonoros"} aria-pressed={!audioMuted} title={audioMuted ? "Ligar efeitos sonoros" : "Desligar efeitos sonoros"}>{audioMuted ? "🔇" : "🔊"}</button>
      <button className="help-button" onClick={() => setShowHelp(v => !v)} aria-label="Ajuda">?</button>
    </header>
    <section className="game-stage">
      <canvas ref={canvasRef} className="game-canvas" aria-label="Campo de jogo 2D" onPointerDown={onFlagPointerDown} onPointerMove={onFlagPointerMove} onPointerUp={onFlagPointerUp} onPointerCancel={onFlagPointerUp} onContextMenu={onFlagContextMenu} />
      {!showStart && <NightLayer ref={nightLayerRef} />}
      <canvas ref={topCanvasRef} className="game-canvas-top" aria-hidden="true" />
      {audioDiagnosticsEnabled && !showStart && <aside className="audio-diagnostics-overlay" aria-label="Diagnóstico de áudio">
        <strong>Diagnóstico de áudio</strong>
        <div className="audio-diagnostics-events">{audioDiagnosticEvents.map((event, index) => <div key={index} className={event.type === 'frame' ? 'audio-diagnostics-frame' : ''}><span>{event.seconds.toFixed(1)}s</span> {event.type}: {event.detail}{event.durationMs ? ' (' + event.durationMs.toFixed(1) + ' ms)' : ''}</div>)}</div>
        <div className="audio-diagnostics-slowest">{audioDiagnostics.getRecent(60).filter(event => event.type === 'frame' && event.seconds >= Math.max(0, audioDiagnostics.currentSeconds - 30)).sort((left, right) => right.durationMs - left.durationMs).slice(0, 3).map((event, index) => <div key={index}>#{index + 1} {event.durationMs.toFixed(1)} ms</div>)}</div>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(audioDiagnostics.getReport()); }}>Copiar relatório</button>
      </aside>}
      <div className="hud-top" aria-label="Status da partida">
        <div className="hud-layout-row">
          <div className="hud-left-stack">
            <div className="hud-vitals-panel">
              <div className="hud-level">NÍVEL <strong>{state.player.level}</strong></div>
              <div className="hud-meter health-meter"><span>HP</span><div className="bar"><i style={{ width: Math.max(0, state.player.hp / state.player.maxHp * 100) + '%' }} /></div><b>{Math.floor(state.player.hp)}/{Math.floor(state.player.maxHp)}</b></div>
              <div className="hud-meter xp-meter"><span>XP</span><div className="bar xp-bar"><i style={{ width: state.player.xp / state.player.nextXp * 100 + '%' }} /></div><b>{Math.floor(state.player.xp)}/{Math.floor(state.player.nextXp)}</b></div>
            </div>
          </div>
          <div className="hud-center-group">
            <div className="hud-center-stack">
              <DayNightDial ref={dayNightDialRef} />
            </div>
            <HudMealBuffs items={state.activeMeals.map(meal => {
              const remainingSeconds = Math.ceil(meal.remainingSeconds);
              const minutes = Math.floor(remainingSeconds / 60);
              const seconds = remainingSeconds % 60;
              const remainingLabel = `${minutes} minutos e ${seconds} segundos restantes`;
              const healingPerSecond = meal.effects.healingPerSecond ?? 0;
              const healingTooltip = healingPerSecond > 0
                ? `; regeneração efetiva +${Number(healingPerSecond.toFixed(2))} vida/s (até ${Number((meal.effects.healingCapPerDay ?? 0).toFixed(1))} HP no dia)`
                : '';
              const mealTooltip = `${meal.name}, ${remainingLabel}${healingTooltip}`;
              return <div className="cooking-active-meal" key={meal.id} title={mealTooltip} aria-label={mealTooltip}>
                <span>{cookingMealArtwork(meal)}{meal.herbExtended && <i className="cooking-herb-sparkle" aria-label="Ervas potencializam os efeitos, o teto diário de cura e a duração">✦</i>}</span>
                <small>{minutes}:{String(seconds).padStart(2, '0')}</small>
              </div>;
            })} />
          </div>
        </div>
      </div>
      {showStart && (activeGameRoute.page === 'lobby' || ['classes', 'status', 'arsenal', 'amigos', 'bau', 'jogador', 'ranking'].includes(activeGameRoute.page) || Boolean(activeCraftingStation)) && <div className={`lobby-screen${activeGameRoute.page === 'lobby' ? '' : ' is-page-backdrop'}`} data-lobby-scaled={activeGameRoute.page === 'lobby' && lobbyScale > 1 ? 'true' : undefined} style={activeGameRoute.page === 'lobby' && lobbyScale > 1 ? lobbyScaleStyle : undefined} role="dialog" aria-label="Lobby do Fíbula Online">
        <div className="lobby-sky" aria-hidden="true">
          <i className="lobby-moon"/>
          <i className="lobby-star star-one"/><i className="lobby-star star-two"/><i className="lobby-star star-three"/>
          <i className="lobby-star star-four"/><i className="lobby-star star-five"/><i className="lobby-star star-six"/><i className="lobby-star star-seven"/>
          <i className="lobby-comet" aria-hidden="true"/>
        </div>
        <AndroidReleaseButton />
        {activeGameRoute.page === 'lobby' && <button type="button" ref={patchNotesTriggerRef} className="lobby-menu-trigger" aria-label="Abrir menu do jogador" title="Menu" aria-expanded={lobbyMenuOpen} onClick={() => setLobbyMenuOpen(true)}><span aria-hidden="true">☰</span><b>MENU</b></button>}
        <canvas ref={lobbyGrassCanvasRef} className="lobby-grass-floor" aria-hidden="true"/>
        <i className="lobby-ground-light" aria-hidden="true"/>
        <div className="lobby-character-wrap"><canvas ref={lobbyCharacterCanvasRef} className="lobby-character-canvas" aria-hidden="true"/><button type="button" className="lobby-character-profile-trigger" aria-label="Abrir meu perfil de jogador" title="Meu perfil" onClick={openOwnProfile}/>{duoPeer ? <div className={`lobby-duo-peer ${duoPeer.status === 'connecting' ? 'connecting' : ''}`} role="img" aria-label={`Parceiro: ${duoPeer.friendName}, PD ${duoPeer.duoPower.toLocaleString('pt-BR')}`}><canvas ref={duoPeerCanvasRef} className="lobby-character-canvas lobby-duo-peer-avatar" aria-hidden="true"/></div> : <button className="lobby-duo-invite" type="button" aria-label="Convidar amigo para jogar em duo" title="Convidar amigo" onClick={() => { navigateToPage('amigos'); setActiveGameRoute({ page: 'amigos' }); setFriendsOpen(true); }}>+</button>}</div>
        
          {duoPeer?.status === 'connected' && duoPeer.matchId === null && <div className="lobby-duo-peer-actions lobby-duo-peer-actions-positioned">
          <button type="button" className="lobby-duo-trade-trigger" onClick={() => setDuoTradeOpen(true)}>Trocar</button>
          {duoPeer.role === 'host' ? <button type="button" className="lobby-duo-peer-kick" onClick={() => { if (window.confirm(`Expulsar ${duoPeer.friendName} do lobby Duo?`)) void duoKickActionRef.current?.(); }}>Expulsar</button> : <button type="button" className="lobby-duo-peer-leave" onClick={() => void duoLeaveActionRef.current?.()}>Sair</button>}
        </div>}
        {duoPeer?.status === 'connecting' && duoPeer.role === 'host' && <div className="lobby-duo-peer-actions lobby-duo-peer-actions-positioned lobby-duo-invite-pending">
          <span className="lobby-duo-invite-countdown">Aguardando {duoPeer.friendName}… {duoPeer.inviteSecondsRemaining ?? 30} s</span>
          <button type="button" className="lobby-duo-peer-leave" onClick={() => { void duoLeaveActionRef.current?.(); }}>Cancelar convite</button>
        </div>}
        <button className="lobby-ranking-trigger" type="button" aria-label="Abrir Ranking" title="Ranking" onClick={() => { navigateToPage('ranking'); setActiveGameRoute({ page: 'ranking' }); setRankingOpen(true); }}>
            <span className="lobby-ranking-trophy" aria-hidden="true">🏆</span>
            <span>RANKING</span>
          </button>
          <button className="lobby-arsenal-trigger" type="button" aria-label="Abrir Arsenal" title="Arsenal" onClick={() => { navigateToPage('arsenal'); setActiveGameRoute({ page: 'arsenal' }); setArsenalOpen(true); }}>
            <span className="lobby-top-emoji" aria-hidden="true">⚔️</span>
            <span>ARSENAL</span>
          </button>
          <div className="lobby-social">
            <button className="lobby-friends-trigger lobby-social-trigger" type="button" aria-label="Abrir Social" title="Social" onClick={() => { navigateToPage('amigos'); setActiveGameRoute({ page: 'amigos' }); setFriendsOpen(true); }}>
              <span className="lobby-top-emoji" aria-hidden="true">👥</span>
              <span>SOCIAL</span>
            </button>
          </div>
          <button className="lobby-chest-trigger" type="button" aria-label="Abrir Baú de recursos" title="Baú" onClick={openLobbyChest}>
            <span className="lobby-top-emoji" aria-hidden="true">🧰</span>
            <span>BAÚ</span>
          </button>
        {duoPeer?.role === 'guest' ? <button className="lobby-play-trigger duo-ready-trigger" type="button" disabled={updateGateBlocked || duoPeer.status !== 'connected'} aria-pressed={duoPeer.selfReady} onClick={handleLobbyReady} title={updateGateBlocked ? 'Atualize o aplicativo para jogar' : duoPeer.status === 'connected' ? 'Confirmar sua prontidão' : 'Aguardando conexão'}>
          {duoPeer.status !== 'connected' ? 'Conectando…' : duoPeer.selfReady ? 'CANCELAR PRONTO' : 'PRONTO'}
        </button> : <button className="lobby-play-trigger" type="button" onClick={handleLobbyPlay} disabled={updateGateBlocked || Boolean(duoPeer && (duoPeer.status !== 'connected' || !duoPeer.peerReady))} aria-disabled={updateGateBlocked || Boolean(duoPeer && (duoPeer.status !== 'connected' || !duoPeer.peerReady))} aria-label="Jogar" title={updateGateBlocked ? 'Atualize o aplicativo para entrar em uma partida' : duoPeer ? duoPeer.status !== 'connected' || !duoPeer.peerReady ? `Aguardando ${duoPeer.friendName} ficar pronto` : 'Modo cooperativo em preparação' : 'Entrar no mundo'}>
          Jogar
        </button>}


        <div className="lobby-workshop">
          <button className="lobby-workshop-trigger" type="button" aria-label="Abrir Oficina: Bigorna" title="Oficina — Bigorna" onClick={() => openStation('bigorna')}>
            <span className="lobby-workshop-icon" aria-hidden="true">🔨</span>
            <span>OFICINA</span>
          </button>
        </div>
      </div>}
                {arsenalOpen && <PageFrame eyebrow="" title="" onBack={closeGamePage} hideHeader stateClassName="side-page arsenal-side">
          <div className="station-page-content side-page-content arsenal-side-content"><section className="side-page-panel arsenal-side-panel">
            <section className="arsenal-equipment-section" aria-label="Equipamentos equipados">
              <div className="arsenal-character-tabs" role="tablist" aria-label="Personagem do Arsenal">
                <button type="button" role="tab" aria-selected={arsenalCharacterTab === 'principal'} className={arsenalCharacterTab === 'principal' ? 'active' : ''} onClick={() => setArsenalCharacterTab('principal')}>Principal</button>
                <button type="button" role="tab" aria-selected={arsenalCharacterTab === 'secundario'} className={arsenalCharacterTab === 'secundario' ? 'active' : ''} onClick={() => setArsenalCharacterTab('secundario')}>Secundário</button>
              </div>
              <div className="arsenal-equipment-stage">
                <span className="arsenal-power-label" aria-label={arsenalPowerValue === null ? "Poder do personagem" : `Poder do personagem: ${arsenalPowerValue}`}>PD{arsenalPowerValue === null ? "" : ` ${arsenalPowerValue}`}</span>
                {characterPreferences[arsenalCharacterTab === 'principal' ? 0 : 1] ? <canvas ref={arsenalCharacterCanvasRef} className="arsenal-character-canvas" aria-label={`Personagem ${CLASSES[characterPreferences[arsenalCharacterTab === 'principal' ? 0 : 1]!].label} com sua arma flutuante`} /> : <div className="arsenal-no-character">Nenhum personagem selecionado nesta posição.</div>}
                <div className="arsenal-equipment-grid">
                  {ARSENAL_SLOT_LAYOUT.map(({ slot, row, column }) => {
                    const armorPiece: ArmorPiece | undefined = CONFIG.rulesV2.armorCraftingEnabled ? ARSENAL_ARMOR_SLOT_PIECES[slot] : undefined;
                    const equippedArmor = armorPiece ? equippedArmors[armorPiece] : null;
                    const weaponEquipped = slot === 'arma' ? equippedArsenalWeapon : null;
                    const accessoryType: AccessoryType | null = slot === 'colar' || slot === 'pulseira' || slot === 'cinto' ? slot : null;
                    const equippedAccessory = accessoryType ? equippedAccessories[accessoryType] : null;
                    const legacyEquipped = armorPiece || weaponEquipped || equippedAccessory ? null : arsenalItems.find(item => item.id === equipmentLoadout[slot]);
                    const equippedName = equippedArmor ? ARSENAL_ARMOR_PIECE_LABELS[equippedArmor.piece] : weaponEquipped ? arsenalWeaponLabels[weaponEquipped.model] : equippedAccessory ? JEWELRY_ACCESSORY_TYPE_LABELS[equippedAccessory.type] : legacyEquipped ? cleanItemName(legacyEquipped.name) : undefined;
                    const rarity = equippedArmor?.rarity ?? weaponEquipped?.rarity ?? equippedAccessory?.rarity ?? legacyEquipped?.rarity;
                    const info = ARSENAL_SLOT_INFO[slot];
                    return <button type="button" key={slot} className={`arsenal-equipment-slot ${equippedName ? 'equipped' : ''} ${weaponEquipped ? 'arsenal-weapon-equipped-slot' : ''} ${armorPiece ? 'arsenal-armor-equipment-slot' : ''}`} data-rarity={rarity === 'common' || rarity === 'uncommon' || rarity === 'rare' || rarity === 'legendary' ? rarity : 'normal'} style={{ gridRow: row, gridColumn: column }} disabled={!equippedName} onClick={() => {
                      if (equippedArmor) openArsenalArmorActions(equippedArmor);
                      else if (weaponEquipped) openArsenalWeaponActions(weaponEquipped, true);
                      else if (equippedAccessory) openArsenalAccessoryActions(equippedAccessory, true);
                      else if (legacyEquipped) openArsenalEquipmentActions(legacyEquipped, true);
                    }} aria-label={`${info.label}: ${equippedName ? equippedName + ', equipado. Abrir ações.' : 'vazio'}`}>
                      {!equippedName && <span className="arsenal-empty-slot-label">{info.label}</span>}
                      {equippedArmor && <><ArmorPieceIcon armor={equippedArmor} className="arsenal-equipped-weapon-icon" /><span className="arsenal-armor-stars">{'★'.repeat(equippedArmor.stars)}</span></>}
                      {weaponEquipped && <span className="arsenal-equipped-weapon-icon" style={rarityGlowStyle(rarity)} aria-hidden="true"><img src={`/assets/weapons/${ARSENAL_WEAPON_SPRITES[weaponEquipped.model]}`} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain', imageRendering: 'pixelated' }} /></span>}
                      {equippedAccessory && <><span className="arsenal-equipped-weapon-icon" style={rarityGlowStyle(rarity)} aria-hidden="true">{JEWELRY_ACCESSORY_TYPE_ICONS[equippedAccessory.type]}</span><span className="arsenal-armor-stars">{'★'.repeat(equippedAccessory.stars)}</span></>}
                      {legacyEquipped && <span className="arsenal-equipped-weapon-icon" style={rarityGlowStyle(rarity)} aria-hidden="true">{legacyEquipped.icon}</span>}
                    </button>;
                  })}
                </div>
              </div>
              {CONFIG.rulesV2.armorCraftingEnabled && armorListReady && <ArmorBonusSummary classDodge={CONFIG.player.classDodge} rulesV2Enabled={CONFIG.rulesV2.enabled} classId={activeArsenalClassId} bonuses={activeArsenalClassId ? computeArmorBonuses(equippedArmors, activeArsenalClassId) : null} equippedCount={ARMOR_PIECE_ORDER.filter(piece => Boolean(equippedArmors[piece])).length} />}
            </section>
            <section className="arsenal-inventory-section" aria-label="Inventário de equipamentos">
              <div className="arsenal-section-heading"><strong>INVENTÁRIO</strong><span>{arsenalInventoryEntries.length}/{arsenalInventoryCapacity}</span></div>
              {weaponsLoading && <div className="arsenal-weapon-feedback fibula-loading-inline"><LoadingSpinner size={24} /></div>}
              {CONFIG.rulesV2.armorCraftingEnabled && !armorsSettled && <div className="arsenal-weapon-feedback fibula-loading-inline"><LoadingSpinner size={24} /></div>}
              {CONFIG.rulesV2.armorCraftingEnabled && armorsSettled && !armorListReady && <p className="arsenal-weapon-feedback" role="status">Não foi possível carregar as armaduras.</p>}
              {!weaponsLoading && arsenalInventoryEntries.length === 0
                ? <p className="arsenal-inventory-empty">Nenhum equipamento no inventário.</p>
                : <div className="arsenal-inventory-grid">
                  {arsenalInventoryEntries.map(entry => {
                    if (entry.kind === 'armor') {
                      return <ArmorInventoryCard key={entry.armor.id} armor={entry.armor} selected={entry.armor.id === selectedArsenalItemId} onClick={() => openArsenalArmorActions(entry.armor)} />;
                    }
                    if (entry.kind === 'accessory') {
                      return <AccessoryInventoryCard key={entry.accessory.id} accessory={entry.accessory} selected={entry.accessory.id === selectedArsenalItemId} onClick={() => openArsenalAccessoryActions(entry.accessory)} />;
                    }
                    if (entry.kind === 'weapon') {
                      const weapon = entry.weapon;
                      const weaponName = arsenalWeaponLabels[weapon.model];
                      return <button type="button" key={weapon.id} className={`arsenal-inventory-slot filled arsenal-weapon-item ${weapon.id === selectedArsenalItemId ? 'selected' : ''}`} data-rarity={weapon.rarity === 'common' || weapon.rarity === 'uncommon' || weapon.rarity === 'rare' || weapon.rarity === 'legendary' ? weapon.rarity : 'normal'} onClick={() => openArsenalWeaponActions(weapon, false)} aria-label={`${weaponName}. Abrir ações.`}>
                        <span style={rarityGlowStyle(weapon.rarity)}><img src={`/assets/weapons/${ARSENAL_WEAPON_SPRITES[weapon.model]}`} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain', imageRendering: 'pixelated' }} /></span><small>{weaponName}</small>
                      </button>;
                    }
                    const item = entry.item;
                    const isEquipped = Object.values(equipmentLoadout).includes(item.id);
                    return <button type="button" key={item.id} className={`arsenal-inventory-slot filled ${item.id === selectedArsenalItemId ? 'selected' : ''} ${isEquipped ? 'is-equipped' : ''}`} data-rarity={item.rarity === 'common' || item.rarity === 'uncommon' || item.rarity === 'rare' || item.rarity === 'legendary' ? item.rarity : 'normal'} onClick={() => openArsenalEquipmentActions(item, isEquipped)} aria-label={`${cleanItemName(item.name)}${isEquipped ? ', equipado' : ''}. Abrir ações.`}>
                      <span style={rarityGlowStyle(item.rarity)}>{item.icon}</span><small>{cleanItemName(item.name)}</small>{isEquipped && <em>EQUIPADO</em>}
                    </button>;
                  })}
                </div>}
              {weaponFeedback && <p className="arsenal-weapon-feedback" role="status">{weaponFeedback}</p>}
            </section>
          </section></div>
          <SideNav current="arsenal" onLobby={closeGamePage} onOpenPage={openSidePage} />
        </PageFrame>}
        <AccessoryDetailsDialog accessory={accessoryDetails} onClose={() => { setAccessoryDetails(null); setSelectedArsenalItemId(null); }} />
        {CONFIG.rulesV2.armorCraftingEnabled && <ArmorActionDialogs armor={armorActionArmor} equipped={Boolean(armorActionArmor && activeArsenalClassId && equippedArmorIds[activeArsenalClassId]?.[armorActionArmor.piece] === armorActionArmor.id)} deleteConfirmation={armorDeleteConfirmation} busy={armorDeleteBusy} onClose={() => { setSelectedArsenalItemId(null); setArmorActionArmor(null); }} onEquip={equipArsenalArmor} onUnequip={unequipArsenalArmor} onRequestDelete={() => setArmorDeleteConfirmation(true)} onCancelDelete={() => setArmorDeleteConfirmation(false)} onConfirmDelete={() => { void confirmArsenalArmorDeletion(); }} />}
        {arsenalActionItem && <div className="arsenal-action-backdrop" role="presentation" onClick={() => setArsenalActionItem(null)}>
          <section className="arsenal-action-dialog" role="dialog" aria-modal="true" aria-label={arsenalActionItem.kind === 'weapon' ? arsenalWeaponLabels[arsenalActionItem.weapon.model] : arsenalActionItem.kind === 'accessory' ? ({ colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto' } as const)[arsenalActionItem.accessory.type] : cleanItemName(arsenalActionItem.item.name)} onClick={event => event.stopPropagation()}>
            <header><strong>{arsenalActionItem.kind === 'weapon' ? arsenalWeaponLabels[arsenalActionItem.weapon.model] : arsenalActionItem.kind === 'accessory' ? ({ colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto' } as const)[arsenalActionItem.accessory.type] : cleanItemName(arsenalActionItem.item.name)}</strong>
              <button type="button" aria-label="Fechar" onClick={() => setArsenalActionItem(null)}>×</button></header>
            {arsenalActionItem.kind === 'weapon' && activeArsenalClassId !== WEAPON_CLASS_BY_MODEL[arsenalActionItem.weapon.model] && <p className="arsenal-action-hint">Esta arma é do {CLASSES[WEAPON_CLASS_BY_MODEL[arsenalActionItem.weapon.model]].label}. Troque a aba.</p>}
            {arsenalActionItem.kind === 'accessory' && <p className="arsenal-action-hint">Espaço: {JEWELRY_ACCESSORY_TYPE_LABELS[arsenalActionItem.accessory.type]}.</p>}
            {arsenalActionItem.equipped
              ? <button type="button" className="arsenal-action-button" autoFocus onClick={unequipSelectedArsenalItem}>Desequipar</button>
              : <button type="button" className="arsenal-action-button" autoFocus={Boolean(activeArsenalClassId) && (arsenalActionItem.kind !== 'weapon' || activeArsenalClassId === WEAPON_CLASS_BY_MODEL[arsenalActionItem.weapon.model])} disabled={!activeArsenalClassId || (arsenalActionItem.kind === 'weapon' && activeArsenalClassId !== WEAPON_CLASS_BY_MODEL[arsenalActionItem.weapon.model])} onClick={equipSelectedArsenalItem}>Equipar</button>}
            <button type="button" className="arsenal-action-button" autoFocus={!activeArsenalClassId || (arsenalActionItem.kind === 'weapon' && activeArsenalClassId !== WEAPON_CLASS_BY_MODEL[arsenalActionItem.weapon.model])} onClick={showArsenalItemDetails}>Detalhes</button>
            <button type="button" className="arsenal-action-button danger" onClick={requestArsenalItemDeletion}>Excluir</button>
          </section>
        </div>}
        {arsenalDeleteConfirmation && <div className="arsenal-action-backdrop arsenal-confirm-backdrop" role="presentation" onClick={() => { if (!arsenalDeleteBusy) setArsenalDeleteConfirmation(null); }}>
          <section className="arsenal-action-dialog arsenal-confirm-dialog" role="dialog" aria-modal="true" aria-label="Confirmar exclusão" onClick={event => event.stopPropagation()}>
            <header><strong>Excluir {arsenalDeleteConfirmation.kind === 'weapon'
              ? arsenalWeaponLabels[arsenalDeleteConfirmation.weapon.model]
              : arsenalDeleteConfirmation.kind === 'accessory'
                ? ({ colar: 'Colar', pulseira: 'Pulseira', cinto: 'Cinto' } as const)[arsenalDeleteConfirmation.accessory.type]
                : cleanItemName(arsenalDeleteConfirmation.item.name)}?</strong></header>
            <p>Esta ação não pode ser desfeita.</p>
            <div className="arsenal-confirm-actions">
              <button type="button" className="arsenal-action-button" autoFocus disabled={arsenalDeleteBusy} onClick={() => setArsenalDeleteConfirmation(null)}>Cancelar</button>
              <button type="button" className="arsenal-action-button danger" disabled={arsenalDeleteBusy} onClick={() => { void confirmArsenalItemDeletion(); }}>{arsenalDeleteBusy ? <LoadingSpinner size={18} label="Excluindo equipamento" /> : 'Excluir'}</button>
            </div>
          </section>
        </div>}
        {weaponInfoModal?.kind === 'weapon' && <WeaponInfoDialog
          weapon={weaponInfoModal.weapon}
          comparison={weaponInfoComparison}
          activeClassId={activeArsenalClassId}
          playerLevel={state.player.level}
          pointsPerLevel={getAccountPointsPerLevel(accountLevel)}
          accessoryBonuses={computeAccessoryAttributeBonuses(
            equippedAccessorySets[WEAPON_CLASS_BY_MODEL[weaponInfoModal.weapon.model]] ?? {},
          )}
          onClose={() => { setWeaponInfoModal(null); setWeaponInfoComparison(null); }}
        />}
        {weaponInfoModal?.kind === 'equipment' && <div className="arsenal-weapon-info-backdrop" role="presentation" onClick={() => { setWeaponInfoModal(null); setWeaponInfoComparison(null); }}>
          <section className="arsenal-weapon-info-card" role="dialog" aria-modal="true" aria-label={cleanItemName(weaponInfoModal.item.name)} onClick={event => event.stopPropagation()}>
            <header><strong>{cleanItemName(weaponInfoModal.item.name)}</strong><button type="button" onClick={() => { setWeaponInfoModal(null); setWeaponInfoComparison(null); }}>Fechar</button></header>
            <div className="arsenal-item-info-details">
              <div><span>Slot</span><b>{ARSENAL_SLOT_INFO[weaponInfoModal.item.slot].label}</b></div>
              <div><span>Raridade</span><b>{(({ normal: 'Normal', common: 'Comum', uncommon: 'Incomum', rare: 'Rara', legendary: 'Lendária' } as Record<string, string>)[weaponInfoModal.item.rarity ?? 'normal'] ?? weaponInfoModal.item.rarity ?? 'Normal')}</b></div>
            </div>
          </section>
        </div>}
        {chestOpen && <PageFrame eyebrow="" title="" onBack={closeGamePage} hideHeader stateClassName="side-page bau-side">
          <div className="station-page-content side-page-content bau-side-content"><section className="side-page-panel bau-side-panel lobby-chest-modal lobby-chest-page">
            <header className="bau-scene-header" aria-label="Baú de armazenamento">
              <img
                src="/assets/bau/Bau.png?v=2"
                alt=""
                aria-hidden="true"
                width={64}
                height={64}
                loading="eager"
                decoding="sync"
                fetchPriority="high"
                onLoad={(event) => { event.currentTarget.dataset.imageLoaded = "true"; }}
                onError={(event) => {
                  event.currentTarget.dataset.imageError = "true";
                  console.error("[Baú] Não foi possível carregar /assets/bau/Bau.png", event.currentTarget.src);
                }}
              />
              <div><strong>BAÚ</strong><span>Seu armazenamento</span></div>
            </header>
            {chestTab === 'resources' ? <div className="lobby-chest-grid bau-side-grid" aria-label="Itens guardados no Baú">
              {sortedLobbyChestItems.map(item => {
                const isJabuticaba = item.itemId === 'jabuticaba';
                return <div key={item.itemId} className="bau-resource-slot">
                  <button type="button" className={`quick-slot filled lobby-chest-slot${isJabuticaba ? ' lobby-chest-slot-consumable' : ''}`}
                    data-rarity={itemRarityKey(item.itemId)} aria-label={`${itemLabel(item.itemId)}: abrir ações`} onClick={() => openBauItemActions(item)}>
                    <span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>{parseCoreItemId(item.itemId)?.kind !== 'closed' && <small>{itemLabel(item.itemId)}</small>}<b>×{item.quantity}</b>
                  </button>
                </div>;
              })}
            </div> : <>
              <div className="lobby-chest-grid lobby-chest-meals bau-side-grid" aria-label="Refeições prontas">
                {readyCookingMeals.length ? readyCookingMeals.map(meal => <button type="button" key={meal.id} className="quick-slot filled lobby-chest-slot lobby-chest-meal-card"
                  aria-label={meal.name + ': abrir ações'} onClick={() => openBauMealActions(meal)}>
                  <span style={rarityGlowStyle(meal.rarity)}>{cookingMealArtwork(meal)}</span><small>{meal.name}</small>
                  <b>{meal.slot === 'quick' ? 'Simples' : 'Elaborada'}</b>
                </button>) : <p className="house-storage-empty bau-side-empty">Nenhuma refeição pronta. Retire as refeições concluídas no Fogão.</p>}
              </div>
              <section className="cooking-pending-panel" aria-label="Refeições para a próxima partida">
                <strong>Para a próxima partida</strong>
                <div className="cooking-pending-slots">
                  {(['quick', 'pan'] as const).map(slot => {
                    const meal = pendingCookingMeals.find(item => item.slot === slot);
                    return <div key={slot} className="cooking-pending-slot">
                      <b>{slot === 'quick' ? 'Simples' : 'Elaborada'}</b>
                      {meal ? <>
                        <span style={rarityGlowStyle(meal.rarity)}>{cookingMealArtwork(meal)}</span><small>{meal.name}</small>
                        <button type="button" className="cooking-meal-action secondary" disabled={!cookingOnline || lobbyChestStatus !== 'ready'} onClick={() => void returnPendingCookingMeal(meal)}>Devolver ao Baú</button>
                      </> : <small className="cooking-pending-empty">Vazio</small>}
                    </div>;
                  })}
                </div>
              </section>
            </>}
            {jabuticabaFeedback && <p className="lobby-chest-feedback" role="status">{jabuticabaFeedback}</p>}
            {!cookingOnline && <p className="lobby-chest-feedback" role="status">Sem conexão: cozinhar exige internet.</p>}
            {cookingFeedback && <p className="lobby-chest-feedback" role="status">{cookingFeedback}</p>}
            <nav className="lobby-chest-tabs" role="tablist" aria-label="Conteúdo do Baú">
              <button type="button" role="tab" aria-selected={chestTab === 'resources'} className={chestTab === 'resources' ? 'active' : ''} onClick={() => setChestTab('resources')}>Recursos</button>
              <button type="button" role="tab" aria-selected={chestTab === 'meals'} className={chestTab === 'meals' ? 'active' : ''} onClick={() => setChestTab('meals')}>Refeições</button>
            </nav>
          </section></div>
          <SideNav current="bau" onLobby={closeGamePage} onOpenPage={openSidePage} />
        </PageFrame>}

        {statusOpen && <PageFrame eyebrow="" title="" onBack={closeGamePage} hideHeader stateClassName="side-page status-page">
          <div className="station-page-content side-page-content"><section className="side-page-panel">
            <StatusDuo preferences={characterPreferences} powers={statusPowers} powerReady={statusPowerReady} weaponsLoading={weaponsLoading} rankings={statusRanks} lastMatch={statusHistory[0] ?? null} history={statusHistory} usage={statusUsage} onGoClasses={() => openSidePage('classes')} />
          </section></div>
          <SideNav current="status" onLobby={closeGamePage} onOpenPage={openSidePage} />
        </PageFrame>}
        {classesPage}
        {rankingOpen && <PageFrame eyebrow="" title="" onBack={closeGamePage} hideHeader stateClassName="side-page ranking-page">
          <div className="station-page-content side-page-content ranking-page-content"><section className="side-page-panel ranking-panel">
            <nav className="ranking-mode-tabs" role="tablist" aria-label="Modalidade do ranking">
              <button type="button" role="tab" aria-selected={rankingMode === 'solo'} className={rankingMode === 'solo' ? 'active' : ''} onClick={() => setRankingMode('solo')}>SOLO</button>
              <button type="button" role="tab" aria-selected={rankingMode === 'duo'} className={rankingMode === 'duo' ? 'active' : ''} onClick={() => setRankingMode('duo')}>DUO</button>
            </nav>
            <nav className="ranking-category-tabs" aria-label="Categoria do ranking">
              <button type="button" aria-pressed={rankingCategory === 'survival'} className={rankingCategory === 'survival' ? 'active' : ''} onClick={() => setRankingCategory('survival')}>
                <span aria-hidden="true">🌄</span><span>DIAS</span>
              </button>
              <button type="button" aria-pressed={rankingCategory === 'power'} className={rankingCategory === 'power' ? 'active' : ''} onClick={() => setRankingCategory('power')}>
                <span aria-hidden="true">⚔️</span><span>PD</span>
              </button>
              <button type="button" aria-pressed={rankingCategory === 'kills'} className={rankingCategory === 'kills' ? 'active' : ''} onClick={() => setRankingCategory('kills')}>
                <span aria-hidden="true">💀</span><span>ABATES</span>
              </button>
            </nav>
            <section className="ranking-board" aria-live="polite">
              <header className="ranking-board-heading">
                <div><span>TOP 100</span><h3>{rankingMode === 'solo' ? 'Lendas individuais' : 'Duplas lendárias'}</h3></div>
                <strong>{rankingCategory === 'power' ? '⚔️ PD' : rankingCategory === 'survival' ? '🌄 DIAS' : '💀 ABATES'}</strong>
              </header>
              {rankingMode === 'duo' ? <div className="ranking-empty">
                <span aria-hidden="true">🤝</span><strong>Ranking Duo em preparação</strong>
                <p>As classificações Solo são individuais. O modo Duo terá uma tabela própria quando as partidas em equipe forem ativadas.</p>
              </div> : rankingLoading ? <div className="ranking-empty fibula-loading-inline"><LoadingSpinner /></div>
                : rankingError ? <div className="ranking-empty"><span aria-hidden="true">⚠️</span><strong>Não foi possível carregar o ranking</strong><p>{rankingError}</p></div>
                : rankingRows.length === 0 ? <div className="ranking-empty">
                  <span aria-hidden="true">{rankingCategory === 'power' ? '⚔️' : rankingCategory === 'survival' ? '🌄' : '💀'}</span>
                  <strong>{rankingCategory === 'power' ? 'Ainda não há PD registrado' : rankingCategory === 'survival' ? 'Ainda não há dias registrados' : 'Ainda não há abates registrados'}</strong>
                  <p>Os melhores resultados dos jogadores aparecerão aqui assim que forem validados e salvos.</p>
                  {rankingCategory === 'power' && <small>Abra o Status para registrar o PD da sua dupla.</small>}
                </div> : <div className="ranking-list">
                  {rankingRows.map((entry, index) => {
                    const value = rankingCategory === 'power' ? entry.highest_pd
                      : rankingCategory === 'survival' ? entry.highest_survival_level : entry.kills;
                    const avatarClass = isProfileClassId(entry.avatar_character) ? entry.avatar_character : 'guerreiro';
                    const isOwnEntry = entry.user_id === session.user.sub;
                    return <article className={`ranking-entry class-${avatarClass}${isOwnEntry ? ' is-own' : ''}`} key={entry.user_id}>
                      <span className={`ranking-entry-position${index < 3 ? ` medal-${index + 1}` : ''}`}>{index + 1}</span>
                      <span className="ranking-entry-avatar"><ClassFace classId={avatarClass} size={28} /></span>
                      <strong title={entry.display_name || 'Jogador sem nome'}>{entry.display_name || 'Jogador sem nome'}</strong>
                      <b>{new Intl.NumberFormat('pt-BR').format(value)}</b>
                    </article>;
                  })}
                </div>}
            </section>
            <footer className="ranking-player-position">
              <div><span>SUA POSIÇÃO</span><strong>{rankingRows.findIndex(entry => entry.user_id === session.user.sub) >= 0
                ? `#${rankingRows.findIndex(entry => entry.user_id === session.user.sub) + 1}`
                : (rankingOwnProfile && (rankingCategory === 'power' ? rankingOwnProfile.highest_pd
                  : rankingCategory === 'survival' ? rankingOwnProfile.highest_survival_level : rankingOwnProfile.kills) > 0) ? 'FORA DO TOP 100' : '—'}</strong></div>
              <div><span>{rankingCategory === 'power' ? 'SEU PD' : rankingCategory === 'survival' ? 'SEUS DIAS' : 'SEUS ABATES'}</span><strong>{rankingOwnProfile
                ? new Intl.NumberFormat('pt-BR').format(rankingCategory === 'power' ? rankingOwnProfile.highest_pd
                  : rankingCategory === 'survival' ? rankingOwnProfile.highest_survival_level : rankingOwnProfile.kills) : '—'}</strong></div>
            </footer>
          </section></div>
          <BackToLobbyButton onClick={closeGamePage} />
        </PageFrame>}
        {playerProfileOpen && <PlayerProfileModal
          pageMode={activeGameRoute.page === 'jogador'}
          userId={viewedProfileUserId ?? session.user.sub}
          isOwner={(viewedProfileUserId ?? session.user.sub) === session.user.sub}
          currentCharacter={characterPreferences[0] ?? state.classId}
          avatarCharacter={avatarCharacter}
          onAvatarChange={setAvatarCharacter}
          autoEditIncomplete={viewedProfileUserId === session.user.sub}
          onClose={closeGamePage}
        />}
      {showHelp && <div className="help-card"><button className="close-help" onClick={() => setShowHelp(false)}>×</button><h3>Como sobreviver</h3><p><b>WASD / setas</b> movem o personagem. <b>1 Guerreiro, 2 Mago, 3 Arqueiro e 4 Druida</b> selecionam a classe, sua aparência, habilidades e arma correspondente. <b>A câmera mantém a visão limitada ao redor do personagem.</b> <b>R</b> liga/desliga o alcance e, no celular, <b>Zoom + / Zoom −</b> aproximam ou afastam a visão. O Druida regenera vida ao acertar ataques e guarda até 7 orbes, que são consumidos automaticamente quando a vida cai abaixo de 40%. <b>Espaço</b> pega/solta a carroça construída quando estiver perto. <b>Botão direito do mouse</b> ou <b>RB + analógico direito</b> no controle abre a roda de bandeiras; mova para destacar e solte para confirmar. <b>T</b> abre os atalhos de bandeira; 1–4 colocam a bandeira na direção correspondente, e T sobre uma bandeira a remove. <b>B</b> abre a mochila e o conteúdo do carrinho. Com a mochila aberta, o direcional do controle percorre os espaços (destaque laranja) e <b>RT</b> descarta o item selecionado no chão. Ao puxar o carrinho, o ataque automático fica desativado.</p></div>}
      {state.dead && <div className="game-over"><div className="skull">✦</div><p className="eyebrow">FIM DE JOGO</p><h2>A névoa venceu.</h2><p>Você resistiu até a onda <b>{state.wave}</b>.</p><div className="summary"><div><span>DIAS</span><b>{survivalDay}</b></div><div><span>NÍVEL</span><b>{state.player.level}</b></div><div><span>SLIMES</span><b>{state.kills}</b></div></div><div className="game-over-actions"><button className="restart-button" onClick={restart}>↻ Tentar novamente</button><button className="lobby-return-button" onClick={returnToLobby}>⌂ Voltar ao lobby</button></div></div>}
      {showHelp && <div className="help-backdrop" onClick={() => setShowHelp(false)} />}
      {(flagWheel || flagHotkeyOpen) && <div className="flag-wheel" role="dialog" aria-label="Roda de bandeiras" style={flagWheel ? { left: flagWheel.screenX, top: flagWheel.screenY } : { left: '50%', top: '50%' }}>
        {CONFIG.flags.colors.map(item => <div key={item.id} className={`flag-wheel-option ${item.id} ${flagWheel?.selected === item.id ? 'selected' : ''}`} aria-label={item.label} title={item.label}><span style={{ background: item.color }} /></div>)}
        <div className={`flag-wheel-option camp ${flagWheel?.selected === 'camp' ? 'selected' : ''} ${state.campfire ? 'disabled' : ''}`} style={flagWheel ? undefined : { display: 'none' }} aria-label="Fogueira" title="Fogueira">⛺<small>Acampar</small></div>
        <div className={`flag-wheel-center${flagWheel?.selected ? ' has-selection' : ''}`} aria-hidden="true">{flagWheel?.selected === 'camp' ? 'ACAMPAR' : flagWheel?.selected ? CONFIG.flags.colors.find(item => item.id === flagWheel.selected)?.label.toUpperCase() : '×'}</div>
      </div>}
      {campMenuOpen && campHasBuildableStructure && !showStart && !state.dead && state.campfire && <div className="camp-menu-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); closeCampMenu(); } }} onClick={event => { if (event.target === event.currentTarget) closeCampMenu(); }}>
        <section className="camp-menu-panel" role="dialog" aria-modal="true" aria-label="Menu do acampamento" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
          <header><strong>ACAMPAMENTO</strong><button type="button" className="camp-menu-close" aria-label="Fechar menu do acampamento" onClick={closeCampMenu}>×</button></header>
          <button type="button" className="camp-menu-row camp-menu-chest" disabled={!chestBuildStatus.ok} onClick={buildCampChest} aria-label={`Baú: ${chestBuildStatusLabel}`}>
            <span className="camp-menu-icon">{inventoryItemIcon('wood')}</span><strong>Baú</strong><b>20</b><small>{chestBuildStatusLabel}</small>
          </button>
          <button type="button" className="camp-menu-row camp-menu-machine" disabled={!refineryBuildStatus.ok} onClick={buildCampRefinery} aria-label={`Refinaria: ${refineryBuildStatusLabel}`}>
            <span className="camp-menu-icon">{inventoryItemIcon('stone')}</span><strong>Refinaria</strong>
            <span className="camp-menu-cost"><span>{inventoryItemIcon('wood')}<b>5</b></span><span>{inventoryItemIcon('stone')}<b>15</b></span><span>{inventoryItemIcon('cotton')}<b>5</b></span></span>
            <small>{refineryBuildStatusLabel}</small>
          </button>
          <button type="button" className="camp-menu-row camp-menu-machine" disabled={!tecelariaBuildStatus.ok} onClick={buildCampTecelaria} aria-label={`Tecelaria: ${tecelariaBuildStatusLabel}`}>
            <span className="camp-menu-icon">🧵</span><strong>Tecelaria</strong>
            <span className="camp-menu-cost"><span>{inventoryItemIcon('wood')}<b>10</b></span><span>{inventoryItemIcon('stone')}<b>5</b></span><span>{inventoryItemIcon('cotton')}<b>10</b></span></span>
            <small>{tecelariaBuildStatusLabel}</small>
          </button>
        </section>
      </div>}
      {inventoryPanelOpen && !showStart && !state.dead && <div className="inventory-quick-overlay"><div ref={inventoryPanelRef} className={`inventory-quick-panel ${houseAccessible && state.house.built ? 'has-house' : ''} ${refineryAccessible ? 'has-refinery' : ''}`} role="dialog" aria-label="Baú, mochila e carrinho">
<header><strong>INVENTÁRIO</strong><button type="button" className="inventory-close-button" onPointerDown={handleInventoryClosePointerDown} onClick={handleInventoryCloseClick} aria-label="Fechar mochila" title="Fechar">×</button></header>
<div className="inventory-quick-content">
<div className="inventory-quick-column inventory-quick-left">
<section><h3>Mochila <small>{state.inventory.length}/{CONFIG.inventory.maxSlots}</small></h3><div className="quick-slot-grid bag">
{Array.from({ length: CONFIG.inventory.maxSlots }, (_, index) => {const item=state.inventory[index];const destination=getBagSlotDestination(index);const destinationTitle=destination==='cart'?'Enviar para o carrinho':destination==='house'?'Enviar para o Baú':destination==='refinery'?'Enviar para a refinaria':destination==='tecelaria'?'Enviar para a tecelaria':undefined;return <div key={index} className={`${item?'quick-slot filled':'quick-slot'}${gamepadConnected && gamepadUiSelection===`bag-${index}`?' gamepad-selected':''}`} data-gamepad-selectable={Boolean(item)} data-gamepad-key={`bag-${index}`} data-gamepad-activate="self" style={{position:'relative',cursor:item&&destination?'pointer':undefined}} onClick={()=>handleBagSlotClick(index)} aria-label={item?`${item.itemId} x${item.quantity}${destinationTitle?' — '+destinationTitle:''}`:`Espaço ${index+1} vazio`} title={destinationTitle}>
{item?<><span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><small>{itemLabel(item.itemId)}</small><b>×{item.quantity}</b><button type="button" className="bag-discard-button" style={{position:'absolute',top:2,right:2,width:18,height:18,padding:0,lineHeight:'16px',borderRadius:999,background:'#632f35',color:'#fff',border:'1px solid #d98b8b',fontSize:14}} onPointerDown={event=>{event.preventDefault();event.stopPropagation();discardBagItem(index);}} onClick={event=>{event.stopPropagation();if(event.detail===0)discardBagItem(index);}} aria-label={`Descartar ${item.itemId} x${item.quantity} da mochila`} title="Descartar item">×</button></>:<span className="quick-slot-empty">{index+1}</span>}</div>;})}
</div></section>
{state.cart.stage==='built'&&cartAccessible&&<section><h3>Carrinho <small>{state.cart.inventory.length}/{cartLimits.slots} · {cartUnitsUsed}/{cartLimits.capacity}</small></h3><div className="quick-slot-grid cart">
{Array.from({length:cartLimits.slots},(_,index)=>{const item=state.cart.inventory[index];return <div key={index} className={`${item?'quick-slot filled':'quick-slot'}${gamepadConnected && gamepadUiSelection===`cart-${index}`?' gamepad-selected':''}`} data-gamepad-selectable={Boolean(item && cartAccessible)} data-gamepad-key={`cart-${index}`} aria-label={item?`${item.itemId} x${item.quantity}`:`Espaço ${index+1} vazio`}>
{item?<button type="button" className="inventory-transfer-slot" disabled={!cartAccessible} onClick={event=>{event.stopPropagation();transferCartToBag(index);}} aria-label={`Retirar ${item.itemId} x${item.quantity} do carrinho para a mochila`} title="Retirar para a mochila"><span style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><small>{itemLabel(item.itemId)}</small><b>×{item.quantity}</b></button>:<span className="quick-slot-empty">{index+1}</span>}</div>;})}
</div></section>}
{refineryAccessible&&<section
  className={`refinery-panel-section is-${refineryVisualState}`}
  style={{ '--refine-cycle': `${CONFIG.refinery.batchInterval}s` } as CSSProperties}
>
  <header className="refinery-panel-heading">
    <h3>Refinaria</h3>
    <span className={`refinery-panel-status is-${refineryVisualState}`} role="status">
      {refineryVisualState === 'empty' ? 'Vazia' : refineryVisualState === 'waiting-stones' ? 'Aguardando 5 pedras' : refineryVisualState === 'waiting-wood' ? 'Sem combustível' : refineryVisualState === 'blocked' ? 'Saída cheia' : 'Refinando'}
    </span>
  </header>
  <div className="refinery-flow">
    <div className="refinery-panel-group refinery-stone-group">
      <strong>Pedra</strong>
      <div className="quick-slot-grid refinery-stone-slots">
        {Array.from({ length: Math.floor(CONFIG.refinery.stoneCapacity / CONFIG.refinery.stoneSlotCapacity) }, (_, index) => {
          const item = state.refinery.stoneBuffer[index];
          return <div
            key={index}
            className={item ? 'quick-slot filled refinery-mini-slot' : 'quick-slot refinery-mini-slot'}
            aria-label={item ? itemLabel(item.itemId) + ' ×' + item.quantity + ' de ' + CONFIG.refinery.stoneSlotCapacity + ' (lote de ' + CONFIG.refinery.stonesPerBatch + ')' : 'Espaço de pedra ' + (index + 1) + ' vazio'}
          >
            {item
              ? <><span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><b>×{item.quantity}/{CONFIG.refinery.stoneSlotCapacity}</b></>
              : <span className="quick-slot-empty" aria-hidden="true">·</span>}
          </div>;
        })}
      </div>
    </div>
    <div className="refinery-furnace-group">
      <div className="refinery-furnace" aria-label={refineryVisualState === 'empty' ? 'Forno parado' : refineryVisualState === 'waiting-stones' ? 'Forno aguardando cinco pedras' : refineryVisualState === 'waiting-wood' ? 'Forno aguardando combustível' : refineryVisualState === 'blocked' ? 'Saída cheia' : 'Forno refinando'}>
        <span className="refinery-furnace-chimney" />
        <span className="refinery-furnace-body">
          <span className="refinery-furnace-mouth">
            <i className="refinery-furnace-flame" />
            <i className="refinery-furnace-spark refinery-furnace-spark-one" />
            <i className="refinery-furnace-spark refinery-furnace-spark-two" />
            <i className="refinery-furnace-spark refinery-furnace-spark-three" />
          </span>
        </span>
        <span className="refinery-furnace-progress"><i /></span>
      </div>
      <div className="refinery-panel-group refinery-wood-group">
        <strong>Combustível</strong>
        <div className="quick-slot-grid refinery-wood-slots">
          <div
            className={`quick-slot refinery-mini-slot refinery-wood-slot ${refineryFuelKind ? 'filled' : ''}`}
            aria-label={refineryFuelKind === 'wood'
              ? 'Combustível: Lenha ×' + state.refinery.woodStock + ' de ' + CONFIG.refinery.woodCapacity
              : refineryFuelKind === 'charcoal'
                ? 'Combustível: Carvão ×' + state.refinery.charcoalStock + ' de ' + CONFIG.refinery.charcoalCapacity
                  + ', ' + state.refinery.charcoalCharges + ' cargas abertas restantes'
                : 'Combustível vazio'}
          >
            {refineryFuelKind === 'wood'
              ? <><span className="refinery-slot-icon" style={itemRarityGlow('wood')}>{inventoryItemIcon('wood')}</span><b>×{state.refinery.woodStock}/{CONFIG.refinery.woodCapacity}</b></>
              : refineryFuelKind === 'charcoal'
                ? <><span className="refinery-slot-icon">{inventoryItemIcon('charcoal')}</span><b>×{state.refinery.charcoalStock}/{CONFIG.refinery.charcoalCapacity}</b>{state.refinery.charcoalCharges > 0 && <small>{state.refinery.charcoalCharges} cargas</small>}</>
                : <span className="quick-slot-empty" aria-hidden="true">·</span>}
          </div>
        </div>
      </div>
    </div>
    <div className="refinery-panel-group refinery-output-group">
      <strong>Armazenamento</strong>
      <div className="quick-slot-grid cart refinery-output-slots">
        {Array.from({ length: CONFIG.refinery.outputCapacity }, (_, index) => {
          const item = state.refinery.outputInventory[index];
          const shouldPop = refineryOutputPopIndexes.has(index);
          return <div
            key={index}
            className={`${item ? 'quick-slot filled refinery-mini-slot' : 'quick-slot refinery-mini-slot'}${gamepadConnected && gamepadUiSelection===`refinery-output-${index}`?' gamepad-selected':''}`}
            data-gamepad-selectable={Boolean(item)} data-gamepad-key={`refinery-output-${index}`}
            aria-label={item ? itemLabel(item.itemId) + ' ×' + item.quantity : 'Espaço ' + (index + 1) + ' vazio'}
          >
            {item
              ? <button
                  key={item.itemId + ':' + item.quantity}
                  type="button"
                  className={`inventory-transfer-slot refinery-output-transfer ${shouldPop ? 'refinery-output-slot-pop' : ''}`}
                  onClick={event => { event.stopPropagation(); handleRefineryOutputClick(item.itemId); }}
                  aria-label={'Retirar ' + itemLabel(item.itemId) + ' ×' + item.quantity + ' para a mochila'}
                  title="Retirar para a mochila"
                >
                  <span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span>
                  <b>×{item.quantity}</b>
                </button>
              : <span className="quick-slot-empty" aria-hidden="true">·</span>}
          </div>;
        })}
      </div>
    </div>
    <span className="refinery-feed-stone" aria-hidden="true" />
  </div>
  {refineryFeedback && <p className="refinery-panel-feedback" role="status">{refineryFeedback}</p>}
</section>}
{tecelariaAccessible&&<section
  className={`tecelaria-panel-section is-${tecelariaVisualState}`}
  style={{ '--weave-cycle': `${CONFIG.tecelaria.cottonProcessInterval}s` } as CSSProperties}
>
  <header className="refinery-panel-heading">
    <h3>Tecelaria</h3>
    <span className={`refinery-panel-status is-${tecelariaVisualState}`} role="status">
      {tecelariaVisualState === 'empty' ? 'Vazia' : tecelariaVisualState === 'waiting' ? 'Aguardando 3' : tecelariaVisualState === 'blocked' ? 'Saída cheia' : 'Tecendo'}
    </span>
  </header>
  <div className="tecelaria-flows">
    <div className="tecelaria-flow">
      <div className="refinery-panel-group">
        <strong>Algodão</strong>
        <div className="quick-slot-grid tecelaria-input-slots">
          {Array.from({ length: CONFIG.tecelaria.cottonSlots }, (_, index) => {
            const item = state.tecelaria.cottonBuffer[index];
            return <div key={index} className={item ? 'quick-slot filled refinery-mini-slot' : 'quick-slot refinery-mini-slot'}
              aria-label={item ? itemLabel(item.itemId) + ' ×' + item.quantity + ' de ' + CONFIG.tecelaria.cottonSlotCapacity : 'Espaço de algodão ' + (index + 1) + ' vazio'}>
              {item ? <><span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><b>{item.quantity}/{CONFIG.tecelaria.cottonSlotCapacity}</b></>
                : <span className="quick-slot-empty" aria-hidden="true">·</span>}
            </div>;
          })}
        </div>
      </div>
      <div className="tecelaria-loom" aria-label="Tear de algodão"><span>🧵</span><i /></div>
      <div className="refinery-panel-group tecelaria-flow-output">
        <strong>Linho</strong>
        <span className="tecelaria-output-hint">↓ Reservatório</span>
      </div>
    </div>
    <div className="tecelaria-flow">
      <div className="refinery-panel-group">
        <strong>Couro</strong>
        <div className="quick-slot-grid tecelaria-input-slots">
          {Array.from({ length: CONFIG.tecelaria.hideSlots }, (_, index) => {
            const item = state.tecelaria.hideBuffer[index];
            return <div key={index} className={item ? 'quick-slot filled refinery-mini-slot' : 'quick-slot refinery-mini-slot'}
              aria-label={item ? itemLabel(item.itemId) + ' ×' + item.quantity + ' de ' + CONFIG.tecelaria.hideSlotCapacity : 'Espaço de couro ' + (index + 1) + ' vazio'}>
              {item ? <><span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><b>{item.quantity}/{CONFIG.tecelaria.hideSlotCapacity}</b></>
                : <span className="quick-slot-empty" aria-hidden="true">·</span>}
            </div>;
          })}
        </div>
      </div>
      <div className="tecelaria-loom" aria-label="Tear de couro"><span>🪡</span><i /></div>
      <div className="refinery-panel-group tecelaria-flow-output">
        <strong>Couro refinado</strong>
        <span className="tecelaria-output-hint">↓ Reservatório</span>
      </div>
    </div>
  </div>
  <div className="refinery-panel-group tecelaria-storage">
    <strong>Reservatório de saída</strong>
    <div className="quick-slot-grid tecelaria-output-slots">
      {Array.from({ length: CONFIG.tecelaria.outputCapacity }, (_, index) => {
        const item = state.tecelaria.outputInventory[index];
        return <div key={index} className={`${item ? 'quick-slot filled refinery-mini-slot' : 'quick-slot refinery-mini-slot'}${gamepadConnected && gamepadUiSelection===`tecelaria-output-${index}`?' gamepad-selected':''}`}
          data-gamepad-selectable={Boolean(item)} data-gamepad-key={`tecelaria-output-${index}`}
          aria-label={item ? itemLabel(item.itemId) + ' ×' + item.quantity : 'Espaço de saída ' + (index + 1) + ' vazio'}>
          {item ? <button type="button" className="inventory-transfer-slot refinery-output-transfer"
              onClick={event => { event.stopPropagation(); handleTecelariaOutputClick(item.itemId); }}
              aria-label={'Retirar ' + itemLabel(item.itemId) + ' ×' + item.quantity + ' para a mochila'} title="Retirar para a mochila">
              <span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><b>×{item.quantity}</b>
            </button>
            : <span className="quick-slot-empty" aria-hidden="true">·</span>}
        </div>;
      })}
    </div>
  </div>
  <span className="tecelaria-shuttle" aria-hidden="true" />
  {tecelariaFeedback && <p className="refinery-panel-feedback" role="status">{tecelariaFeedback}</p>}
</section>}
</div>
{houseAccessible&&state.house.built&&<div className="inventory-quick-column inventory-quick-house"><section className="house-storage-section">
<h3>Baú</h3><nav className="house-storage-tabs" role="tablist" aria-label="Itens do Baú">
<button type="button" role="tab" aria-selected={houseStorageTab==='resources'} className={houseStorageTab==='resources'?'active':''} onClick={()=>setHouseStorageTab('resources')}>Itens</button>
<button type="button" role="tab" aria-selected={houseStorageTab==='meals'} className={houseStorageTab==='meals'?'active':''} onClick={()=>setHouseStorageTab('meals')}>Refeições · {readyCookingMeals.length}</button>
</nav>
{houseStorageTab==='resources'?<>
{sortedMatchHouseItems.length>0?<div className="quick-slot-grid house-storage">
{sortedMatchHouseItems.map(item=>{const itemName=itemLabel(item.itemId);const gamepadKey=`house-${item.itemId}`;return <div key={item.itemId} className={`quick-slot filled refinery-mini-slot${gamepadConnected && gamepadUiSelection===gamepadKey?' gamepad-selected':''}`} data-gamepad-selectable="true" data-gamepad-key={gamepadKey}><button type="button" className="inventory-transfer-slot refinery-output-transfer" onClick={event=>{event.stopPropagation();handleHouseWithdrawClick(item.itemId);}} aria-label={`Retirar ${itemName} ×${item.quantity} para a carroça ou mochila`} title="Priorizar carroça; usar mochila se necessário"><span className="refinery-slot-icon" style={itemRarityGlow(item.itemId)}>{inventoryItemIcon(item.itemId)}</span><b>×{item.quantity}</b></button></div>;})}
</div>:<p className="house-storage-empty">Nenhum material guardado.</p>}
{hiddenMatchHouseItemTypes>0&&<p className="house-storage-hidden">+{hiddenMatchHouseItemTypes} tipos só no lobby</p>}
<p className="house-storage-warning">Itens na mochila se perdem se você morrer. Guarde no Baú.</p>
{houseFeedback&&<p className="refinery-panel-feedback" role="status">{houseFeedback}</p>}
</>:<div className="house-meals-grid">
{!cookingOnline&&<p className="house-storage-empty" role="status">Sem conexão: cozinhar exige internet.</p>}
{readyCookingMeals.length?readyCookingMeals.map(meal=>{const slotOccupied=state.activeMeals.some(active=>active.slot===meal.slot);return <button key={meal.id} type="button" className={`quick-slot filled house-meal-slot${gamepadConnected && gamepadUiSelection===`house-meal-${meal.id}`?' gamepad-selected':''}`} data-gamepad-selectable={houseAccessible && cookingOnline && lobbyChestStatus === 'ready' && !slotOccupied} data-gamepad-key={`house-meal-${meal.id}`} data-gamepad-activate="self" disabled={!houseAccessible||!cookingOnline||lobbyChestStatus !== 'ready'||slotOccupied} onClick={event=>{event.stopPropagation();void consumeReadyCookingMeal(meal);}} title={!houseAccessible?'Aproxime-se do Baú para consumir':!cookingOnline?'Sem conexão: cozinhar exige internet.':slotOccupied?'Você já tem uma refeição deste tipo ativa':'Consumir refeição'}>
<span style={rarityGlowStyle(meal.rarity)}>{cookingMealArtwork(meal)}</span><small>{meal.name}</small><b>{meal.slot==='quick'?'Simples':'Elaborada'}</b><b>Consumir</b></button>;}) : <p className="house-storage-empty">Nenhuma refeição pronta no Baú.</p>}
</div>}
</section></div>}
</div></div></div>}
{!showStart && !state.dead && cartBuildAccessible && (() => {
  const recipe = [{ itemId: 'wood', quantity: CART_REPAIR_WOOD }];
  const description = recipe.map(({ itemId, quantity }) => {
    const material = itemId === 'wood' ? (quantity === 1 ? 'madeira' : 'madeiras') : (quantity === 1 ? 'algodão' : 'algodões');
    return `${quantity} ${material}`;
  }).join(' + ');
  return <div className="game-construction-recipe" aria-label={`Carroça: ${description}`} title={`Carroça: ${description}`}>
    {recipe.map(item => <span className="game-construction-recipe-item" key={item.itemId}>
      <span className="game-construction-recipe-icon">{inventoryItemIcon(item.itemId)}</span><b>{item.quantity}</b>
    </span>)}
  </div>;
})()}
{!showStart && !state.dead && <Controls onGamepadConnectionChange={handleGamepadConnectionChange} pauseOpen={pauseOpen} pauseAvailable={!engineRef.current?.isCooperative} onPauseRequest={pauseMatch} onPauseNavigate={navigatePause} onPauseConfirm={confirmPauseSelection} onInventoryToggle={toggleInventoryPanel} onInventoryNavigate={moveGamepadInventorySelection} onInventoryConfirm={confirmGamepadInventorySelection} onInventoryDiscard={discardGamepadSelectedBagItem} onExitRequest={() => { if (!exitConfirmationBusyRef.current && !exitConfirmationOpen) { setExitConfirmationError(''); setExitConfirmationSelection('continue'); setExitConfirmationOpen(true); } }} exitConfirmationOpen={exitConfirmationOpen} onExitNavigate={navigateExitConfirmation} onExitConfirm={confirmExitConfirmationSelection} onWheelAimStart={onGamepadWheelAimStart} onWheelAimChange={onGamepadWheelAimChange} onWheelAimEnd={onGamepadWheelAimEnd} onWheelAimCancel={onGamepadWheelAimCancel} onCartToggle={toggleCart} cartActionVisible={cartActionVisible && !state.dead && !showStart} cartAutomationBuilding={engineRef.current?.getCartAutomationBuilding() ?? null} cartAutomationRunning={engineRef.current?.isCartAutomationRunning() ?? false} cartNeedsCall={cartNeedsCall} cartFollowing={state.cart.following} cartMoving={state.cart.moving} storeToCartVisible={cartCanStore && !state.dead && !showStart} storeToCartDisabled={state.inventory.length === 0} onStoreToCart={storeAllBagToCart} storeToHouseVisible={houseAccessible && !state.dead && !showStart} storeToHouseDisabled={lobbyChestStatus !== 'ready' || (state.inventory.length === 0 && !((state.cart.carried || Math.hypot(state.cart.x - state.house.x, state.cart.y - state.house.y) <= CONFIG.house.cartDeliveryRadius) && state.cart.inventory.length > 0))} onStoreToHouse={storeAllBagToHouse} buildCartVisible={cartBuildAccessible && !state.dead && !showStart} onBuildCart={buildCart} campMenuVisible={campMenuVisible && !state.dead && !showStart} onOpenCampMenu={openCampMenu} campMenuActionLabel={campHasBuildableStructure ? 'Abrir menu do acampamento' : campfireWoodInBag < 4 ? 'Queimar madeira' : 'Produzir carvão na fogueira'} flagWheelOpen={flagWheel !== null} flagWheelPointerId={flagWheel?.pointerId ?? null} onLongPress={onJoystickLongPress} onFlagTap={onFlagTap} onWheelMove={onWheelMove} onWheelEnd={onWheelEnd} onMovementStart={() => { closeFlagMenu(); closeCampMenu(); }} onMove={(x, y) => { if (gameStartedRef.current) engineRef.current?.setMove(x, y); }} onAimChange={(x, y) => { if (state.dayNight === 'night' && gameStartedRef.current && Math.hypot(x, y) >= CONFIG.aimAssist.deadzone) { engineRef.current?.setAimInput(x, y); aimIndicatorRef.current = { x, y, expiresAt: performance.now() + 700 }; } }} onAimClear={() => { engineRef.current?.clearAim(); aimIndicatorRef.current = null; }} onRange={toggleRange} adventurerGuideEnabled={adventurerGuideEnabled && !adventurerGuideFinishedHidden} adventurerGuideObjectives={adventurerGuideObjectives} onGuideToggle={() => setAdventurerGuideEnabled(current => { const next = !current; if (next) setAdventurerGuideFinishedHidden(false); writeAdventurerGuideEnabled(next); return next; })} gameZoom={gameZoom} onZoom={(delta) => { zoomRef.current = stepGameZoom(zoomRef.current, delta > 0 ? 1 : -1); setGameZoom(zoomRef.current); writeGameZoom(zoomRef.current); }} onClass={pickClass} classId={state.classId} availableClassIds={characterPreferences.filter(isProfileClassId)} showRange={state.showRange} weaponLabel={CONFIG.weapons[state.weapon].label} inventoryPanelOpen={inventoryPanelOpen} audioVolume={audioVolume} onAudioVolumeChange={(volume) => { setAudioVolume(volume); audioManager.setVolume(volume); }} interfaceScale={interfaceScale} onInterfaceScaleChange={setInterfaceScale} landscapeMode={landscapeMode} aimEnabled={landscapeMode && state.dayNight === 'night' && !showStart && !state.dead} onToggleLandscape={() => { void toggleLandscapeMode(); }} nightLayerEnabledRef={nightLayerEnabledRef} />}
    </section>

  </main>}
    {isNativeLockAvailable() && showStart && orientationCheckComplete && (orientationLockFailed || orientationDeviceLandscape) && <div className="lobby-orientation-guard" role="alert" aria-live="polite">
      <div className="lobby-orientation-guard-icon" aria-hidden="true"><span>▯</span><i>↻</i></div>
      {orientationLockFailed
        ? <><strong>Não foi possível travar a orientação</strong><p>Verifique o suporte de orientação do aparelho e reabra o Fíbula. O aviso permanece visível para evitar o uso da tela na posição incorreta.</p></>
        : <><strong>Gire o celular para a posição vertical</strong><p>O Lobby foi desenvolvido para jogar e organizar seus itens com o celular em pé.</p></>}
    </div>}
    {pauseOpen && !showStart && !state.dead && createPortal(
      <div className="match-exit-backdrop match-pause-backdrop">
        <section className="match-exit-dialog match-pause-dialog" role="dialog" aria-modal="true" aria-labelledby="match-pause-title" aria-describedby="match-pause-description">
          <h2 id="match-pause-title">Partida pausada</h2>
          <p id="match-pause-description">O tempo e todas as atividades do jogo estão congelados.</p>
          <div className="match-exit-actions">
            <button type="button" autoFocus className={`match-exit-cancel${gamepadConnected && pauseSelection === 'continue' ? ' gamepad-choice-selected' : ''}`} onClick={continueMatch}>CONTINUAR</button>
            <button type="button" className={`match-exit-confirm${gamepadConnected && pauseSelection === 'abandon' ? ' gamepad-choice-selected' : ''}`} onClick={() => { setExitConfirmationError(''); setExitConfirmationSelection('abandon'); setExitConfirmationOpen(true); }}>ABANDONAR PARTIDA</button>
          </div>
          {gamepadConnected && <p className="match-exit-gamepad-hint">← → selecionar · B confirmar</p>}
        </section>
      </div>,
      document.fullscreenElement ?? document.body,
    )}
    {exitConfirmationOpen && !showStart && createPortal(
<div className="match-exit-backdrop">
      <section className="match-exit-dialog" role="dialog" aria-modal="true" aria-labelledby="match-exit-title" aria-describedby="match-exit-description">
        <h2 id="match-exit-title">Encerrar partida?</h2>
        <p id="match-exit-description">Deseja abandonar a partida ou continuar jogando?</p>
        {exitConfirmationError && <p className="match-exit-error" role="alert">{exitConfirmationError}</p>}
        <div className="match-exit-actions">
          <button type="button" className={`match-exit-confirm${gamepadConnected && exitConfirmationSelection === 'abandon' ? ' gamepad-choice-selected' : ''}`} aria-pressed={exitConfirmationSelection === 'abandon'} disabled={exitConfirmationBusy} onClick={() => { setExitConfirmationSelection('abandon'); void confirmExitToLobby(); }}>{exitConfirmationBusy ? <LoadingSpinner size={18} label="Finalizando partida" /> : 'ABANDONAR'}</button>
          <button type="button" className={`match-exit-cancel${gamepadConnected && exitConfirmationSelection === 'continue' ? ' gamepad-choice-selected' : ''}`} aria-pressed={exitConfirmationSelection === 'continue'} disabled={exitConfirmationBusy} onClick={() => { setExitConfirmationSelection('continue'); setExitConfirmationOpen(false); setPauseOpen(engineRef.current?.isPaused ?? false); setExitConfirmationError(''); }}>CONTINUAR</button>
        </div>
        {gamepadConnected && <p className="match-exit-gamepad-hint">← → selecionar · B confirmar</p>}
      </section>
    </div>,
      document.fullscreenElement ?? document.body,
    )}
    {duoTradeOpen && duoPeer?.status === 'connected' && duoPeer.matchId === null && fibulaSupabase && <DuoTradeModal client={fibulaSupabase} userId={session.user.sub} roomId={duoPeer.roomId} friendName={duoPeer.friendName} equippedWeaponIds={equippedWeaponIds} equipmentHydrated={equipmentHydratedUserId === session.user.sub} onClose={() => setDuoTradeOpen(false)} onStatusSeen={(tradeId, status, requesterId) => { if (status === 'requested') notifyIncomingDuoTradeRequest(tradeId, requesterId, duoPeer.friendName); if (status === 'cancelled' || status === 'completed') seenTradeTerminalNoticesRef.current.add(tradeId); }} onCompleted={() => { void (async () => { try { const ownedWeapons = await listMyWeapons(fibulaSupabase); setCraftedWeapons(ownedWeapons); const ownedIds = new Set(ownedWeapons.map(weapon => weapon.id)); setEquippedWeaponIds(current => { const next = { ...current }; (Object.keys(next) as ClassId[]).forEach(classId => { if (!ownedIds.has(next[classId]!)) delete next[classId]; }); return next; }); } catch { /* A próxima abertura do Arsenal fará nova leitura. */ } try { await refreshLobbyChestFromCloud(); } catch { /* A próxima abertura do Baú fará nova leitura. */ } try { await refreshCookingState(); } catch { /* A próxima abertura do Fogão fará nova leitura. */ } })(); }} />}
    <FriendsModal open={friendsOpen} canReceiveLobbyInvites={showStart && activeGameRoute.page === 'lobby' && entryOpeningComplete && !showLobbyTransition && !duoPeer} pageMode={activeGameRoute.page === 'amigos'} userId={session.user.sub} myClassId={characterPreferences[0] ?? characterPreferences[1] ?? 'guerreiro'} myDisplayName={session.user.name || 'Jogador'} myDuoPower={statusDuoPower} onClose={closeGamePage} onOpenSidePage={openSidePage} onLobby={closeGamePage} onOpenProfile={userId => { navigateToPlayerProfile(userId); setActiveGameRoute({ page: 'jogador', playerId: userId }); setViewedProfileUserId(userId); setFriendsOpen(false); setPlayerProfileOpen(true); }} onLobbyChange={(peer, leave, toggleReady, startMatch, notifyHouseInventoryChanged, kickGuest) => { setDuoPeer(peer); duoLeaveActionRef.current = leave ?? null; duoReadyActionRef.current = toggleReady ?? null; duoStartActionRef.current = startMatch ?? null; duoHouseNotifyActionRef.current = notifyHouseInventoryChanged ?? null; duoKickActionRef.current = kickGuest ?? null; if (!peer) { setDuoTradeOpen(false); duoStartActionRef.current = null; duoHouseNotifyActionRef.current = null; duoKickActionRef.current = null; duoStartedMatchIdRef.current = null; duoTransportRef.current?.disconnect(); duoTransportRef.current = null; duoSoloFromNightRef.current = Number.MAX_SAFE_INTEGER; setDuoNotice(''); } }} onLobbyConnected={closeGamePage} onLobbyNotice={setDuoNotice} onLobbyInviteNotice={notice => pushDuoActionNotice({ id: notice.id, kind: 'action', message: notice.message, actions: [{ label: 'Aceitar', onClick: notice.onAccept }, { label: 'Recusar', variant: 'secondary', onClick: notice.onReject }] })} onLobbyInviteDismiss={id => setDuoNotices(current => current.filter(notice => notice.id !== id))} onHouseInventoryChanged={() => { void refreshLobbyChestFromCloud().then(success => { if (!success) setCookingFeedback('Não foi possível atualizar o Baú.'); }); }} />
    {showStart && activeGameRoute.page === 'lobby' && (lobbyTutorialState.status === 'open' || lobbyTutorialState.status === 'warning') && <LobbyTutorialModal key={lobbyTutorialState.role ?? 'closed'} role={lobbyTutorialState.role ?? 'solo'} warning={lobbyTutorialState.status === 'warning'} onConfirm={confirmLobbyTutorial} onCloseWarning={() => transitionTutorial({ type: 'DISMISS_WARNING' })} onPreferenceChange={saveTutorialDismissed} />}
    {showStart && activeGameRoute.page === 'lobby' && <DuoNoticeCenter notices={duoNotices} onDismiss={id => setDuoNotices(current => current.filter(notice => notice.id !== id))} />}
    {showStart && activeGameRoute.page === 'lobby' && duoPeer?.status === 'connected' && duoPeer.matchId === null && <DuoChat roomId={duoPeer.roomId} userId={session.user.sub} peerId={duoPeer.friendId} peerName={duoPeer.friendName} />}
        {showStart && activeGameRoute.page === 'lobby' && <LobbyMenu open={lobbyMenuOpen} onOpenPatchNotes={openPatchNotesManually} onClose={() => setLobbyMenuOpen(false)} onOpenProfile={openOwnProfile} onOpenProfileSwitcher={() => { void openProfileSwitcher(); }} classId={avatarCharacter} audioVolume={audioVolume} onAudioVolumeChange={volume => { setAudioVolume(volume); audioManager.setVolume(volume); }} audioDiagnosticsEnabled={audioDiagnosticsEnabled} onAudioDiagnosticsToggle={() => setAudioDiagnosticsEnabled(value => !value)} adventurerGuideEnabled={adventurerGuideEnabled} onGuideToggle={() => setAdventurerGuideEnabled(current => { const next = !current; if (next) setAdventurerGuideFinishedHidden(false); writeAdventurerGuideEnabled(next); return next; })} zoom={zoomRef.current} onZoomChange={zoom => { const maxZoom = window.matchMedia('(pointer: coarse)').matches ? 1.75 : 1.45; const safeZoom = Math.max(0.8, Math.min(maxZoom, zoom)); zoomRef.current = safeZoom; writeGameZoom(safeZoom); }} interfaceScale={interfaceScale} onInterfaceScaleChange={setInterfaceScale} landscapeMode={landscapeMode} onToggleLandscape={() => { void toggleLandscapeMode(); }} />}
        {patchNotesOpen && patchNotesCurrent && <PatchNotesModal note={patchNotesCurrent} previousNotes={getPatchNotesUpTo(patchNotesCurrent.version).filter(item => item.version !== patchNotesCurrent.version)} onClose={closePatchNotes} triggerRef={patchNotesTriggerRef} />}
        <ProfileSwitcherModal
          open={profileSwitcherOpen}
          onClose={() => setProfileSwitcherOpen(false)}
          slots={profileSwitcherSlots}
          busy={profileSwitcherLoading || profileSwitcherBusy}
          blockedReason={profileSwitcherBlockedReason}
          onSelect={selectProfileSlot}
          onRequestCreate={requestProfileCreation}
          onDelete={deleteProfileSlot}
          errorMessage={profileSwitcherError}
        />
        {bauAction && createPortal(<div className="bau-action-backdrop" role="presentation" onClick={()=>{if(!bauDeleteBusy)setBauAction(null);}}>
          <section className={`bau-action-dialog${bauAction.view==='details'?' bau-action-details':''}${bauAction.view==='details' && bauAction.kind==='item' && (parseCoreItemId(bauAction.item.itemId) || bauAction.item.itemId.startsWith('jewelry-closed:')) ? ' bau-action-core-details' : ''}`} role="dialog" aria-modal="true"
            aria-label={bauAction.view==='confirm'?'Confirmar exclusão':bauAction.kind==='meal'?bauAction.meal.name:itemLabel(bauAction.item.itemId)}
            onClick={event=>event.stopPropagation()}>
            {bauAction.view==='actions'?<>
              <header><strong>{bauAction.kind==='meal'?bauAction.meal.name:itemLabel(bauAction.item.itemId)}</strong><button type="button" aria-label="Fechar" onClick={()=>setBauAction(null)}>×</button></header>
              {bauAction.kind==='meal'?<>
                <button type="button" className="bau-action-button" autoFocus={cookingOnline} disabled={!cookingOnline || lobbyChestStatus !== 'ready'} onClick={()=>{void queueReadyCookingMeal(bauAction.meal);setBauAction(null);}}>Consumir</button>
                <button type="button" className="bau-action-button" autoFocus={!cookingOnline} onClick={showBauActionDetails}>Detalhes</button>
                <button type="button" className="bau-action-button danger" disabled={!cookingOnline || lobbyChestStatus !== 'ready'} onClick={requestBauActionDeletion}>Excluir</button>
                {!cookingOnline&&<p className="bau-action-hint">Sem conexão: excluir refeições exige internet.</p>}
              </>:bauAction.productionCore?<>
                <button type="button" className="bau-action-button" autoFocus disabled={bauAction.useDisabled || !bauAction.onUse} onClick={()=>{if(bauAction.kind==='item'){bauAction.onUse?.();setBauAction(null);}}}>Usar</button>
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Propriedades</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:parseCoreItemId(bauAction.item.itemId)?.kind==='closed'?<>
                <button type="button" className="bau-action-button" autoFocus onClick={()=>{if(bauAction.kind==='item')openBauReveal(bauAction.item);}}>Revelar</button>
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Propriedades</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:(()=>{const parsedCore=parseCoreItemId(bauAction.item.itemId);return parsedCore?.kind==='revealed'&&parsedCore.core.category==='weapon';})()?<>
                <button type="button" className="bau-action-button" autoFocus onClick={()=>{if(bauAction.kind==='item')openBauCraft(bauAction.item);}}>Criar</button>
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Propriedades</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:(()=>{const parsedCore=parseCoreItemId(bauAction.item.itemId);return CONFIG.rulesV2.armorCraftingEnabled&&parsedCore?.kind==='revealed'&&parsedCore.core.category==='armor'&&!!armorPieceFromCore(parsedCore.core);})()?<>
                <button type="button" className="bau-action-button" autoFocus onClick={()=>{if(bauAction.kind==='item')openBauArmorCraft(bauAction.item);}}>Criar</button>
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Propriedades</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:(()=>{const parsedCore=parseCoreItemId(bauAction.item.itemId);return parsedCore?.kind==='revealed'&&parsedCore.core.category==='accessory'&&!!JEWELRY_ACCESSORY_TYPE_LABELS[parsedCore.core.equipmentType??''];})()?<>
                <button type="button" className="bau-action-button" autoFocus onClick={()=>{if(bauAction.kind==='item')openBauAccessoryCraft(bauAction.item);}}>Criar</button>
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Propriedades</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:bauAction.item.itemId==='presente_natal'?<>
                <button type="button" className="bau-action-button" autoFocus disabled={christmasGiftOpeningBusy || (isChristmasOpeningOpen(new Date()) && (!cookingOnline || lobbyChestStatus !== 'ready'))} onClick={()=>{void openChristmasGift();}}>{christmasGiftOpeningBusy?<LoadingSpinner size={18} label="Abrindo presente"/>:'Abrir'}</button>
                {bauAction.christmasMessage&&<p role="status" className="bau-action-hint">{bauAction.christmasMessage}</p>}
                {isChristmasOpeningOpen(new Date())&&!cookingOnline&&!bauAction.christmasMessage&&<p role="status" className="bau-action-hint">Sem internet: abrir presentes exige conexão.</p>}
                {isChristmasOpeningOpen(new Date())&&lobbyChestStatus!=='ready'&&!bauAction.christmasMessage&&<p role="status" className="bau-action-hint">Aguarde a sincronização do Baú.</p>}
                <button type="button" className="bau-action-button" onClick={showBauActionDetails}>Detalhes</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>:bauAction.item.itemId==='jabuticaba'?<>
                <button type="button" className="bau-action-button" autoFocus={chestCloudReady&&!jabuticabaBusy} disabled={!chestCloudReady||jabuticabaBusy} onClick={()=>{void consumeJabuticaba();setBauAction(null);}}>Consumir</button>
                <button type="button" className="bau-action-button" autoFocus={!chestCloudReady||jabuticabaBusy} onClick={showBauActionDetails}>Detalhes</button>
              </>:<>
                <button type="button" className="bau-action-button" autoFocus onClick={showBauActionDetails}>Detalhes</button>
                <button type="button" className="bau-action-button danger" onClick={requestBauActionDeletion}>Excluir</button>
              </>}
            </>:bauAction.view==='details'?<>
              <header><strong>{bauAction.kind==='meal'?bauAction.meal.name:itemLabel(bauAction.item.itemId)}</strong><button type="button" aria-label="Fechar" onClick={()=>setBauAction(null)}>×</button></header>
              {bauAction.kind==='meal'?<>
                <p><b>Tipo:</b> {bauAction.meal.slot==='quick'?'Simples':'Elaborada'}</p>
                <div className="bau-action-detail-section"><strong>Ingredientes</strong><ul>{bauAction.meal.ingredients.map((ingredient,index)=><li key={ingredient.itemId+'-'+index}>{bauIngredientName(ingredient.itemId)}</li>)}</ul></div>
                <div className="bau-action-detail-section"><strong>Efeito</strong><ul>{bauMealEffects(bauAction.meal).map((effect,index)=><li key={effect+'-'+index}>{effect}</li>)}</ul>
                  {bauAction.meal.durationSeconds&&<p>Duração: {Math.floor(bauAction.meal.durationSeconds/60)} min{bauAction.meal.durationSeconds%60?` ${bauAction.meal.durationSeconds%60} s`:''}</p>}
                  {bauAction.meal.ingredients.some(ingredient=>/^herbs(?::|$)/.test(ingredient.itemId))&&<p>Ervas: potencializam os efeitos, aumentam o teto diário de cura e a duração.</p>}</div>
              </>:bauAction.item.itemId==='jabuticaba'?<>
                <p><b>Propriedade:</b> experiência</p><p><b>Uso:</b> consumida para subir o nível geral.</p>
              </>:(parseCoreItemId(bauAction.item.itemId) || bauAction.item.itemId.startsWith('jewelry-closed:'))?<>
                <CoreDetail itemId={bauAction.item.itemId} armorTypes={bauAction.coreArmorTypes ?? ['couro','bronze']}/>
              </>:<>
                {bauItemDetails(bauAction.item.itemId).property&&<p>{bauItemDetails(bauAction.item.itemId).property}</p>}
                <p>{bauItemDetails(bauAction.item.itemId).usage}</p>
              </>}
              <button type="button" className="bau-action-button" autoFocus onClick={()=>setBauAction(current=>current?{...current,view:'actions'}:null)}>Voltar</button>
            </>:<>
              <header><strong>Excluir {bauAction.kind==='meal'?bauAction.meal.name:itemLabel(bauAction.item.itemId)}?</strong><button type="button" aria-label="Fechar" disabled={bauDeleteBusy} onClick={()=>setBauAction(null)}>×</button></header>
              <p>Esta ação não pode ser desfeita.</p>
              {bauAction.kind==='item'&&bauAction.item.quantity>1&&<>
                <label className="bau-action-quantity">Quantidade a excluir<input type="number" min="1" max={lobbyChestItems.find(item=>item.itemId===bauAction.item.itemId)?.quantity??bauAction.item.quantity} step="1" value={bauDeleteQuantity} onChange={event=>setBauDeleteQuantity(event.target.value)}/></label>
                <button type="button" className="bau-action-button danger" disabled={bauDeleteBusy || lobbyChestStatus !== 'ready'} onClick={()=>{void discardBauItem(true);}}>Excluir tudo</button>
              </>}
              <div className="bau-action-confirm-actions">
                <button type="button" className="bau-action-button" autoFocus disabled={bauDeleteBusy} onClick={()=>setBauAction(null)}>Cancelar</button>
                <button type="button" className="bau-action-button danger" disabled={bauDeleteBusy || lobbyChestStatus !== 'ready' || (bauAction.kind==='meal'&&!cookingOnline)} onClick={()=>{if(bauAction.kind==='meal')void discardBauMeal(bauAction.meal);else void discardBauItem();}}>{bauDeleteBusy?<LoadingSpinner size={18} label="Excluindo item"/>:'Excluir'}</button>
              </div>
              {bauAction.kind==='meal'&&!cookingOnline&&<p className="bau-action-hint">Sem conexão: excluir refeições exige internet.</p>}
              {bauAction.kind==='meal'&&cookingFeedback&&<p role="status">{cookingFeedback}</p>}
            </>}
          </section>
        </div>, document.body)}
    {bauReveal && (() => {
      const plan = planCoreReveal({ rarity: bauReveal.rarity, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready', busy: bauRevealBusy });
      const rarityLabel = JEWELRY_RARITY_LABELS[bauReveal.rarity] ?? bauReveal.rarity;
      return createPortal(<div className="bau-action-backdrop" role="presentation" onClick={()=>{if(!bauRevealBusy)setBauReveal(null);}}>
        <section className="bau-action-dialog bau-reveal-dialog" role="dialog" aria-modal="true" aria-label="Revelar núcleo" onClick={event=>event.stopPropagation()}>
          <header><strong>Revelar núcleo</strong><button type="button" aria-label="Fechar" disabled={bauRevealBusy} onClick={()=>setBauReveal(null)}>×</button></header>
          <div className="bau-reveal-core" data-rarity={itemRarityKey(bauReveal.sourceItemId)}>
            <span style={itemRarityGlow(bauReveal.sourceItemId)}><img src="/assets/cores/nucleo-fechado.png" alt="" aria-hidden="true" /></span>
            <small>Núcleo fechado · {rarityLabel}</small>
          </div>
          <div className="bau-reveal-materials" aria-label="Materiais necessários">
            <strong>Materiais</strong>
            <div className="bau-reveal-material" data-rarity={itemRarityKey(plan.cottonItemId)}>
              <span style={itemRarityGlow(plan.cottonItemId)}>{inventoryItemIcon(plan.cottonItemId)}</span>
              <div><b>{itemLabel(plan.cottonItemId)}</b><small>{rarityLabel}</small></div>
              <em>{Math.min(plan.available, plan.required)}/{plan.required}</em>
            </div>
            <small>Você tem {plan.available}</small>
          </div>
          {(plan.message || bauRevealMessage) && <p role="status" className="bau-action-hint">{bauRevealBusy ? bauRevealMessage : (bauRevealMessage || plan.message)}</p>}
          <button type="button" className="bau-action-button" autoFocus disabled={!!plan.blocked} onClick={()=>{void submitBauReveal();}}>{bauRevealBusy ? 'Produzindo…' : 'Produzir'}</button>
          <button type="button" className="bau-action-button" disabled={bauRevealBusy} onClick={()=>setBauReveal(null)}>Cancelar</button>
        </section>
      </div>, document.body);
    })()}
    {bauCraft && (() => {
      const parsed = parseCoreItemId(bauCraft.sourceItemId);
      if (parsed?.kind !== 'revealed' || parsed.core.category !== 'weapon') return null;
      const plan = planWeaponCraft({ core: parsed.core, selection: bauCraft.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready', busy: bauCraftBusy });
      const pickerRow = plan.rows.find(row => row.slot === bauCraft.pickerSlot) ?? null;
      const rarityLabel = JEWELRY_RARITY_LABELS[plan.rarity] ?? plan.rarity;
      return createPortal(<div className="bau-action-backdrop" role="presentation" onClick={()=>{if(!bauCraftBusy)setBauCraft(null);}}>
        <section className="bau-action-dialog bau-reveal-dialog" role="dialog" aria-modal="true" aria-label="Criar arma" onClick={event=>event.stopPropagation()}>
          <header><strong>Criar {arsenalWeaponLabels[plan.model]}</strong><button type="button" aria-label="Fechar" disabled={bauCraftBusy} onClick={()=>setBauCraft(null)}>×</button></header>
          <div className="bau-reveal-core" data-rarity={itemRarityKey(bauCraft.sourceItemId)}>
            <span style={itemRarityGlow(bauCraft.sourceItemId)}>{inventoryItemIcon(bauCraft.sourceItemId)}</span>
            <small>Núcleo revelado · {rarityLabel}</small>
          </div>
          <div className="bau-craft-slots" role="group" aria-label="Espaços da receita">
            {plan.rows.map(row => <button type="button" key={row.slot}
              className={'bau-craft-slot' + (row.filled ? ' filled' : '') + (bauCraft.pickerSlot === row.slot ? ' open' : '')}
              data-rarity={row.selectedItemId ? itemRarityKey(row.selectedItemId) : undefined}
              aria-expanded={bauCraft.pickerSlot === row.slot} disabled={bauCraftBusy}
              onClick={()=>setBauCraft(current=>current?{...current,pickerSlot:current.pickerSlot===row.slot?null:row.slot}:current)}>
              <span style={row.selectedItemId ? itemRarityGlow(row.selectedItemId) : undefined}>{row.selectedItemId ? inventoryItemIcon(row.selectedItemId) : '+'}</span>
              <b>{row.label}</b>
              <small>{row.selectedItemId ? itemLabel(row.selectedItemId) + ' · ' + Math.min(row.selectedAvailable, row.required) + '/' + row.required : 'Escolher · ' + row.required}</small>
            </button>)}
          </div>
          {pickerRow && <div className="bau-craft-picker" aria-label={'Materiais para ' + pickerRow.label}>
            {pickerRow.options.length
              ? <div className="forge-material-grid forge-chest-grid">{pickerRow.options.map(option => <button type="button" key={option.itemId}
                className={'forge-material-item forge-chest-item' + (pickerRow.selectedItemId === option.itemId ? ' selected' : '') + (!option.enough ? ' incompatible' : '')}
                data-rarity={itemRarityKey(option.itemId)} disabled={!option.enough || bauCraftBusy}
                onClick={()=>setBauCraft(current=>current?{...current,selection:{...current.selection,[pickerRow.slot]:option.itemId},pickerSlot:null}:current)}>
                <span style={itemRarityGlow(option.itemId)}>{inventoryItemIcon(option.itemId)}</span>
                <strong>{itemLabel(option.itemId)}</strong>
                <small>×{option.available}{!option.enough ? ' · faltam ' + (pickerRow.required - option.available) : ''}</small>
              </button>)}</div>
              : <p className="bau-action-hint">Você não tem material para este espaço.</p>}
          </div>}
          {(plan.message || bauCraftMessage) && <p role="status" className="bau-action-hint">{bauCraftBusy ? bauCraftMessage : (bauCraftMessage || plan.message)}</p>}
          <button type="button" className="bau-action-button" autoFocus disabled={!!plan.blocked} onClick={()=>{void submitBauCraft();}}>{bauCraftBusy ? 'Produzindo…' : 'Produzir'}</button>
          <button type="button" className="bau-action-button" disabled={bauCraftBusy} onClick={()=>setBauCraft(null)}>Cancelar</button>
        </section>
      </div>, document.body);
    })()}
    {bauAccessory && (() => {
      const parsed = parseCoreItemId(bauAccessory.sourceItemId);
      if (parsed?.kind !== 'revealed' || parsed.core.category !== 'accessory') return null;
      const plan = planAccessoryCraft({ core: parsed.core, selection: bauAccessory.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready', busy: bauAccessoryBusy });
      const pickerRow = plan.rows.find(row => row.slot === bauAccessory.pickerSlot) ?? null;
      const rarityLabel = JEWELRY_RARITY_LABELS[plan.rarity] ?? plan.rarity;
      return createPortal(<div className="bau-action-backdrop" role="presentation" onClick={()=>{if(!bauAccessoryBusy)setBauAccessory(null);}}>
        <section className="bau-action-dialog bau-reveal-dialog" role="dialog" aria-modal="true" aria-label="Criar acessório" onClick={event=>event.stopPropagation()}>
          <header><strong>Criar {plan.type ? JEWELRY_ACCESSORY_TYPE_LABELS[plan.type] : 'acessório'}</strong><button type="button" aria-label="Fechar" disabled={bauAccessoryBusy} onClick={()=>setBauAccessory(null)}>×</button></header>
          <div className="bau-reveal-core" data-rarity={itemRarityKey(bauAccessory.sourceItemId)}>
            <span style={itemRarityGlow(bauAccessory.sourceItemId)}>{inventoryItemIcon(bauAccessory.sourceItemId)}</span>
            <small>Núcleo revelado · {rarityLabel}</small>
          </div>
          <div className="bau-craft-slots" role="group" aria-label="Espaços da receita">
            {plan.rows.map(row => <button type="button" key={row.slot}
              className={'bau-craft-slot' + (row.filled ? ' filled' : '') + (bauAccessory.pickerSlot === row.slot ? ' open' : '')}
              data-rarity={row.selectedItemId ? itemRarityKey(row.selectedItemId) : undefined}
              aria-expanded={bauAccessory.pickerSlot === row.slot} disabled={bauAccessoryBusy}
              onClick={()=>setBauAccessory(current=>current?{...current,pickerSlot:current.pickerSlot===row.slot?null:row.slot}:current)}>
              <span style={row.selectedItemId ? itemRarityGlow(row.selectedItemId) : undefined}>{row.selectedItemId ? inventoryItemIcon(row.selectedItemId) : '+'}</span>
              <b>{row.label}</b>
              <small>{row.selectedItemId ? itemLabel(row.selectedItemId) + ' · ' + Math.min(row.selectedAvailable, row.required) + '/' + row.required : 'Escolher · ' + row.required}</small>
            </button>)}
          </div>
          {pickerRow && <div className="bau-craft-picker" aria-label={'Materiais para ' + pickerRow.label}>
            {pickerRow.options.length
              ? <div className="forge-material-grid forge-chest-grid">{pickerRow.options.map(option => <button type="button" key={option.itemId}
                className={'forge-material-item forge-chest-item' + (pickerRow.selectedItemId === option.itemId ? ' selected' : '') + (!option.enough ? ' incompatible' : '')}
                data-rarity={itemRarityKey(option.itemId)} disabled={!option.enough || bauAccessoryBusy}
                onClick={()=>setBauAccessory(current=>current?{...current,selection:{...current.selection,[pickerRow.slot]:option.itemId},pickerSlot:null}:current)}>
                <span style={itemRarityGlow(option.itemId)}>{inventoryItemIcon(option.itemId)}</span>
                <strong>{itemLabel(option.itemId)}</strong>
                <small>×{option.available}{!option.enough ? ' · faltam ' + (option.required - option.available) : ''}</small>
              </button>)}</div>
              : <p className="bau-action-hint">Você não tem material para este espaço.</p>}
          </div>}
          {(plan.message || bauAccessoryMessage) && <p role="status" className="bau-action-hint">{bauAccessoryBusy ? bauAccessoryMessage : (bauAccessoryMessage || plan.message)}</p>}
          <button type="button" className="bau-action-button" autoFocus disabled={!!plan.blocked} onClick={()=>{void submitBauAccessoryCraft();}}>{bauAccessoryBusy ? 'Produzindo…' : 'Produzir'}</button>
          <button type="button" className="bau-action-button" disabled={bauAccessoryBusy} onClick={()=>setBauAccessory(null)}>Cancelar</button>
        </section>
      </div>, document.body);
    })()}
    {bauAccessoryResult && <ForgeProductionPreview kind="accessory" accessory={bauAccessoryResult}
      heading="Acessório fabricado" onClose={()=>setBauAccessoryResult(null)}
      footer={<button type="button" className="bau-action-button" autoFocus onClick={()=>setBauAccessoryResult(null)}>OK</button>} />}
    {bauArmor && (() => {
      const parsed = parseCoreItemId(bauArmor.sourceItemId);
      if (parsed?.kind !== 'revealed' || parsed.core.category !== 'armor') return null;
      const plan = planArmorCraft({ core: parsed.core, selection: bauArmor.selection, inventory: lobbyChestItems, online: cookingOnline, chestReady: lobbyChestStatus === 'ready', busy: bauArmorBusy });
      const pickerRow = plan.rows.find(row => row.slot === bauArmor.pickerSlot) ?? null;
      const rarityLabel = JEWELRY_RARITY_LABELS[plan.rarity] ?? plan.rarity;
      return createPortal(<div className="bau-action-backdrop" role="presentation" onClick={()=>{if(!bauArmorBusy)setBauArmor(null);}}>
        <section className="bau-action-dialog bau-reveal-dialog" role="dialog" aria-modal="true" aria-label="Criar armadura" onClick={event=>event.stopPropagation()}>
          <header><strong>Criar {plan.piece ? ARSENAL_ARMOR_PIECE_LABELS[plan.piece] : 'armadura'}</strong><button type="button" aria-label="Fechar" disabled={bauArmorBusy} onClick={()=>setBauArmor(null)}>×</button></header>
          <div className="bau-reveal-core" data-rarity={itemRarityKey(bauArmor.sourceItemId)}>
            <span style={itemRarityGlow(bauArmor.sourceItemId)}>{inventoryItemIcon(bauArmor.sourceItemId)}</span>
            <small>Núcleo revelado · {rarityLabel}</small>
          </div>
          <div className="bau-craft-slots" role="group" aria-label="Espaços da receita">
            {plan.rows.map(row => <button type="button" key={row.slot}
              className={'bau-craft-slot' + (row.filled ? ' filled' : '') + (bauArmor.pickerSlot === row.slot ? ' open' : '')}
              data-rarity={row.selectedItemId ? itemRarityKey(row.selectedItemId) : undefined}
              aria-expanded={bauArmor.pickerSlot === row.slot} disabled={bauArmorBusy}
              onClick={()=>setBauArmor(current=>current?{...current,pickerSlot:current.pickerSlot===row.slot?null:row.slot}:current)}>
              <span style={row.selectedItemId ? itemRarityGlow(row.selectedItemId) : undefined}>{row.selectedItemId ? inventoryItemIcon(row.selectedItemId) : '+'}</span>
              <b>{row.label}</b>
              <small>{row.selectedItemId ? itemLabel(row.selectedItemId) + ' · ' + Math.min(row.selectedAvailable, row.required) + '/' + row.required : 'Escolher · ' + row.required}</small>
            </button>)}
          </div>
          {pickerRow && <div className="bau-craft-picker" aria-label={'Materiais para ' + pickerRow.label}>
            {pickerRow.options.length
              ? <div className="forge-material-grid forge-chest-grid">{pickerRow.options.map(option => <button type="button" key={option.itemId}
                className={'forge-material-item forge-chest-item' + (pickerRow.selectedItemId === option.itemId ? ' selected' : '') + (!option.enough ? ' incompatible' : '')}
                data-rarity={itemRarityKey(option.itemId)} disabled={!option.enough || bauArmorBusy}
                onClick={()=>setBauArmor(current=>current?{...current,selection:{...current.selection,[pickerRow.slot]:option.itemId},pickerSlot:null}:current)}>
                <span style={itemRarityGlow(option.itemId)}>{inventoryItemIcon(option.itemId)}</span>
                <strong>{itemLabel(option.itemId)}</strong>
                <small>×{option.available}{!option.enough ? ' · faltam ' + (option.required - option.available) : ''}</small>
              </button>)}</div>
              : <p className="bau-action-hint">Você não tem material para este espaço.</p>}
          </div>}
          {(plan.message || bauArmorMessage) && <p role="status" className="bau-action-hint">{bauArmorBusy ? bauArmorMessage : (bauArmorMessage || plan.message)}</p>}
          <button type="button" className="bau-action-button" autoFocus disabled={!!plan.blocked} onClick={()=>{void submitBauArmorCraft();}}>{bauArmorBusy ? 'Produzindo…' : 'Produzir'}</button>
          <button type="button" className="bau-action-button" disabled={bauArmorBusy} onClick={()=>setBauArmor(null)}>Cancelar</button>
        </section>
      </div>, document.body);
    })()}
    {bauArmorResult && <ForgeProductionPreview kind="armor" armor={bauArmorResult}
      heading="Armadura fabricada" onClose={()=>setBauArmorResult(null)}
      footer={<button type="button" className="bau-action-button" autoFocus onClick={()=>setBauArmorResult(null)}>OK</button>} />}
    {bauCraftResult && <ForgeProductionPreview kind="weapon" weapon={bauCraftResult.weapon} materials={bauCraftResult.materials}
      heading="Arma fabricada" onClose={()=>setBauCraftResult(null)}
      footer={<button type="button" className="bau-action-button" autoFocus onClick={()=>setBauCraftResult(null)}>OK</button>} />}
    {bauRevealResultId && createPortal(<div className="bau-action-backdrop" role="presentation">
      <section className="bau-action-dialog bau-action-details bau-action-core-details" role="dialog" aria-modal="true" aria-label="Núcleo revelado" onClick={event=>event.stopPropagation()}>
        <header><strong>Núcleo revelado</strong></header>
        <CoreDetail itemId={bauRevealResultId} armorTypes={['couro','bronze']}/>
        <button type="button" className="bau-action-button" autoFocus onClick={()=>setBauRevealResultId(null)}>OK</button>
      </section>
    </div>, document.body)}
    {christmasGiftResult && (() => {
      const result = christmasGiftResult;
      const canOpenAnother = result.available > 0
        && lobbyChestItems.some(item => item.itemId === 'presente_natal' && item.quantity > 0);
      const closeGiftResult = () => setChristmasGiftResult(null);
      const openAnotherGift = () => { setChristmasGiftResult(null); void openChristmasGift(); };
      const rarityStyle = { color: CHRISTMAS_GIFT_RARITY_COLORS[result.rarity], fontWeight: 700 };
      const giftActions = <div className="forge-production-actions">
        <button type="button" className="bau-action-button" autoFocus={!canOpenAnother} onClick={closeGiftResult}>Fechar</button>
        {canOpenAnother && <button type="button" className="bau-action-button" autoFocus={canOpenAnother} disabled={christmasGiftOpeningBusy} onClick={openAnotherGift}>Abrir outro</button>}
      </div>;
      if (result.kind === 'equipment') {
        return 'weapon' in result.reward
          ? <ForgeProductionPreview kind="weapon" weapon={result.reward.weapon} materials={[]} onClose={closeGiftResult}
              heading="Presente aberto!" description="Equipamento salvo no seu Arsenal." footer={giftActions}/>
          : <ForgeProductionPreview kind="armor" armor={result.reward.armor} onClose={closeGiftResult}
              heading="Presente aberto!" description="Equipamento salvo no seu Arsenal." footer={giftActions}/>;
      }
      return createPortal(<div className="forge-production-backdrop" role="presentation" onClick={closeGiftResult}>
        <section className="forge-production-result" role="dialog" aria-modal="true" aria-label="Presente aberto!" aria-live="polite" onClick={event=>event.stopPropagation()}>
          <button type="button" className="forge-production-close" aria-label="Fechar presente" onClick={closeGiftResult}>×</button>
          <h2 className="forge-production-modal-title">Presente aberto!</h2>
          <div className="forge-production-result-main">
            <div className="forge-production-result-art"><span aria-hidden="true">{christmasGiftIcon(result)}</span></div>
            <div className="forge-production-result-copy">
              <strong>{christmasGiftTitle(result)}</strong>
              <span style={rarityStyle}>{CHRISTMAS_GIFT_RARITY_LABELS[result.rarity]}</span>
              {result.kind === 'material' && <small>Quantidade: {result.reward.quantity}</small>}
            </div>
          </div>
          {result.kind === 'meal' && <>
            <h3>Efeitos</h3>
            <ul>{bauMealEffects(result.reward.meal).map((effect,index)=><li key={effect+'-'+index}>{effect}</li>)}</ul>
            <p>A refeição foi para o seu Baú.</p>
          </>}
          {result.kind === 'core' && <CoreDetail itemId={coreToItemId(result.reward.core)} armorTypes={['couro','bronze']}/>}
          {result.kind === 'material' && <p>{christmasGiftMaterialName(result.reward.itemId)} × {result.reward.quantity}</p>}
          {giftActions}
        </section>
      </div>, document.body);
    })()}
    {classChoice === 'chosen' && !entryOpeningComplete && <SwordOpening mode="entry" onComplete={() => setEntryOpeningComplete(true)} />}
    {showLobbyTransition && <SwordOpening mode="transition" onComplete={() => setShowLobbyTransition(false)} />}
  </>;
}

function drawCampSlotGhost(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, radius: number) {
  ctx.save();
  ctx.globalAlpha = 0.58;
  ctx.fillStyle = 'rgba(238,232,216,.12)';
  ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(32,27,22,.82)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,229,.98)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#f0eadc'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
  ctx.restore();
}

function drawCampfireRange(ctx: CanvasRenderingContext2D, campfire: { x: number; y: number }) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,241,201,.06)';
  ctx.strokeStyle = 'rgba(255,241,201,.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([9, 7]);
  ctx.beginPath(); ctx.arc(campfire.x, campfire.y, CONFIG.campfire.buildRadius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Brilho do fogo: canvas auxiliar criado uma única vez, fora do desenho por frame.
const CAMPFIRE_GLOW_OFFSET_Y = -8; // Centro da chama em relação ao centro do sprite.
const CAMPFIRE_GLOW_RADIUS = 66;
const CAMPFIRE_GLOW_BASE_INTENSITY = 0.62;
const CAMPFIRE_FLAME_BASE_X = 0;
const CAMPFIRE_FLAME_BASE_Y = CAMPFIRE_GLOW_OFFSET_Y;
const CAMPFIRE_FLAME_WIDTH = 30;
const CAMPFIRE_FLAME_MAX_HEIGHT = 25;
const REFINERY_GLOW_OFFSET_X = 14; // Boca do forno, à direita do centro do sprite.
const REFINERY_GLOW_OFFSET_Y = 14; // Boca do forno, abaixo do centro do sprite.
const REFINERY_GLOW_RADIUS = 40;
const REFINERY_GLOW_BASE_INTENSITY = 0.48;
let fireGlowCanvas: HTMLCanvasElement | null = null;
let fireGlowCanvasAttempted = false;

function getFireGlowCanvas(): HTMLCanvasElement | null {
  if (fireGlowCanvasAttempted) return fireGlowCanvas;
  fireGlowCanvasAttempted = true;
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const glowContext = canvas.getContext('2d');
    if (!glowContext) return null;
    const gradient = glowContext.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,170,60,0.9)');
    gradient.addColorStop(1, 'rgba(255,120,30,0)');
    glowContext.fillStyle = gradient;
    glowContext.fillRect(0, 0, 64, 64);
    fireGlowCanvas = canvas;
    return fireGlowCanvas;
  } catch {
    return null;
  }
}

function drawFireGlow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, intensity: number) {
  const glow = getFireGlowCanvas();
  if (!glow || intensity <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, intensity));
  ctx.drawImage(glow, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

let campfireFlameSprites: HTMLCanvasElement[] | null = null;
let campfireReducedMotion: boolean | null = null;

function getCampfireFlameSprites(): HTMLCanvasElement[] | null {
  if (campfireFlameSprites) return campfireFlameSprites;
  if (typeof document === 'undefined') return null;
  try {
    const colors = ['#ffd34e', '#ff852b', '#d94324'];
    campfireFlameSprites = colors.flatMap(color => {
      const sprite = document.createElement('canvas');
      sprite.width = 24;
      sprite.height = 32;
      const flame = sprite.getContext('2d');
      if (!flame) return [];
      flame.fillStyle = color;
      flame.beginPath();
      flame.moveTo(12, 31);
      flame.bezierCurveTo(2, 27, 3, 18, 9, 10);
      flame.bezierCurveTo(9, 16, 14, 16, 15, 5);
      flame.bezierCurveTo(24, 17, 24, 27, 12, 31);
      flame.closePath();
      flame.fill();
      return [sprite];
    });
    return campfireFlameSprites.length === 3 ? campfireFlameSprites : null;
  } catch {
    return null;
  }
}

function prefersCampfireReducedMotion(): boolean {
  if (campfireReducedMotion !== null) return campfireReducedMotion;
  try {
    campfireReducedMotion = typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    campfireReducedMotion = false;
  }
  return campfireReducedMotion;
}

function drawCampfireFlames(ctx: CanvasRenderingContext2D, campfire: { x: number; y: number }, elapsed: number, glowFactor: number) {
  if (typeof Image === 'undefined') return;
  const transform = ctx.getTransform();
  const screenX = transform.a * campfire.x + transform.c * campfire.y + transform.e;
  const screenY = transform.b * campfire.x + transform.d * campfire.y + transform.f;
  if (screenX < -55 || screenY < -55 || screenX > ctx.canvas.width + 55 || screenY > ctx.canvas.height + 55) return;
  const sprites = getCampfireFlameSprites();
  if (!sprites) return;
  const reducedMotion = prefersCampfireReducedMotion();
  const baseX = campfire.x + CAMPFIRE_FLAME_BASE_X;
  const baseY = campfire.y + CAMPFIRE_FLAME_BASE_Y;
  const intensity = 0.85 + 0.15 * glowFactor;
  const phases = [0, 1.7, 3.2, 4.6];
  const spread = CAMPFIRE_FLAME_WIDTH / 2;
  ctx.save();
  for (let i = 0; i < 4; i += 1) {
    const phase = phases[i];
    const sway = reducedMotion ? 0 : Math.sin(elapsed * 5.2 + phase) * 2.2;
    const heightWave = reducedMotion ? 0 : Math.sin(elapsed * 6.1 + phase * 1.3);
    const height = CAMPFIRE_FLAME_MAX_HEIGHT * (reducedMotion ? 0.72 : 0.68 + (heightWave + 1) * 0.16);
    const width = 7 + (i % 2) * 2;
    const x = baseX + (i - 1.5) * (spread / 2) + sway - width / 2;
    const y = baseY - height;
    const colorIndex = reducedMotion ? 0 : (Math.floor((elapsed * 2.1 + phase) % 3 + 3) % 3);
    ctx.globalAlpha = intensity * (0.78 + (i % 2) * 0.12);
    ctx.drawImage(sprites[colorIndex], x, y, width, height);
  }
  if (!reducedMotion) {
    for (let i = 0; i < 2; i += 1) {
      const phase = elapsed * (2.8 + i * 0.35) + i * 2.4;
      const cycle = (phase % 4.8) / 4.8;
      if (cycle < 0.18) {
        const sparkX = baseX + Math.sin(phase * 1.7 + i) * 8;
        const sparkY = baseY - 7 - cycle * 48;
        ctx.globalAlpha = intensity * (1 - cycle / 0.18) * 0.9;
        ctx.drawImage(sprites[0], sparkX, sparkY, 2.5, 4);
      }
    }
  }
  ctx.restore();
}

function drawCampfire(ctx: CanvasRenderingContext2D, campfire: { x: number; y: number }, elapsed: number, glowFactor: number) {
  if (typeof Image === 'undefined') return;
  let campfireSprite = campSpriteImages.campfire;
  if (!campfireSprite) {
    campfireSprite = new Image();
    campfireSprite.src = CAMP_SPRITE_URLS.campfire;
    campSpriteImages.campfire = campfireSprite;
  }
  if (!campfireSprite.complete || campfireSprite.naturalWidth === 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(campfireSprite, campfire.x - 45, campfire.y - 45, 90, 90);
  ctx.restore();
  const pulse = 0.9 + 0.1 * Math.sin(elapsed * 2.4);
  drawFireGlow(ctx, campfire.x, campfire.y + CAMPFIRE_GLOW_OFFSET_Y, CAMPFIRE_GLOW_RADIUS, CAMPFIRE_GLOW_BASE_INTENSITY * pulse * glowFactor);
  drawCampfireFlames(ctx, campfire, elapsed, glowFactor);
}

function drawCampChest(ctx: CanvasRenderingContext2D, house: GameSnapshot['house']) {
  if (typeof Image === 'undefined') return;
  let campChestSprite = campSpriteImages.chest;
  if (!campChestSprite) {
    campChestSprite = new Image();
    campChestSprite.src = CAMP_SPRITE_URLS.chest;
    campSpriteImages.chest = campChestSprite;
  }
  if (!campChestSprite.complete || campChestSprite.naturalWidth === 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(campChestSprite, house.x - 32, house.y - 32, 64, 64);
  ctx.restore();
}

function drawRefinery(ctx: CanvasRenderingContext2D, refinery: GameSnapshot['refinery'], elapsed: number, glowFactor: number) {
  if (!refinery.built || typeof Image === 'undefined') return;
  let campRefinerySprite = campSpriteImages.refinery;
  if (!campRefinerySprite) {
    campRefinerySprite = new Image();
    campRefinerySprite.src = CAMP_SPRITE_URLS.refinery;
    campSpriteImages.refinery = campRefinerySprite;
  }
  if (!campRefinerySprite.complete || campRefinerySprite.naturalWidth === 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(campRefinerySprite, refinery.x - 48, refinery.y - 47, 96, 94);
  ctx.restore();
  const pulse = 0.9 + 0.1 * Math.sin(elapsed * 2.4);
  drawFireGlow(ctx, refinery.x + REFINERY_GLOW_OFFSET_X, refinery.y + REFINERY_GLOW_OFFSET_Y, REFINERY_GLOW_RADIUS, REFINERY_GLOW_BASE_INTENSITY * pulse * glowFactor);
}

function drawTecelaria(ctx: CanvasRenderingContext2D, building: GameSnapshot['tecelaria']) {
  if (!building.built || typeof Image === 'undefined') return;
  let campTecelariaSprite = campSpriteImages.tecelaria;
  if (!campTecelariaSprite) {
    campTecelariaSprite = new Image();
    campTecelariaSprite.src = CAMP_SPRITE_URLS.tecelaria;
    campSpriteImages.tecelaria = campTecelariaSprite;
  }
  if (!campTecelariaSprite.complete || campTecelariaSprite.naturalWidth === 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(campTecelariaSprite, building.x - 48, building.y - 47, 96, 94);
  ctx.restore();
}

function drawCartStatusDot(ctx: CanvasRenderingContext2D, x: number, y: number, state: CartIndicatorState) {
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.shadowColor = getCartStatusColor(state);
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fillStyle = getCartStatusColor(state);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(12, 20, 18, 0.95)';
  ctx.stroke();
  ctx.restore();
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, time: number) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(0, -18); ctx.stroke();
  ctx.strokeStyle = '#d7d7d7'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-1, 15); ctx.lineTo(-1, -18); ctx.stroke();

  // O tecido ondula suavemente com o vento, mantendo a ponta presa à haste.
  const wave = Math.sin(time * 4.2) * 2.2;
  const waveBack = Math.sin(time * 4.2 - 0.9) * 1.6;
  ctx.beginPath();
  ctx.moveTo(1, -17);
  ctx.quadraticCurveTo(8, -18 + waveBack * 0.25, 18 + wave, -12);
  ctx.quadraticCurveTo(12 + wave * 0.65, -9 + waveBack * 0.25, 1, -5);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,20,.7)'; ctx.lineWidth = 1; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(3, -15);
  ctx.quadraticCurveTo(8, -14 + waveBack * 0.2, 14 + wave * 0.55, -12);
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.restore();
}

function drawSlime(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, shade: string, phase = 0) {
  const pulse = Math.sin(performance.now() / 115 + phase);
  const squash = Math.max(0, pulse);
  const stretch = Math.max(0, -pulse);
  const bob = stretch * -1.5 + squash * 0.7;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0, r * 0.7, r * (1.05 + squash * 0.08), r * (0.42 - stretch * 0.04), 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(0, bob);
  ctx.scale(1 + squash * 0.13 - stretch * 0.035, 1 - squash * 0.16 + stretch * 0.09);
  ctx.strokeStyle = shade; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r * .45, r * .45); ctx.lineTo(-r * .62, r * .9); ctx.moveTo(r * .45, r * .45); ctx.lineTo(r * .62, r * .9); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-r, r * .25); ctx.quadraticCurveTo(-r * 1.15, -r * .8, 0, -r); ctx.quadraticCurveTo(r * 1.15, -r * .8, r, r * .25); ctx.quadraticCurveTo(r * .8, r * .85, 0, r * .72); ctx.quadraticCurveTo(-r * .8, r * .85, -r, r * .25); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = shade; ctx.stroke();
  ctx.fillStyle = '#102c26'; ctx.beginPath(); ctx.ellipse(-r * .32, 0, r * .1, r * .16, 0, 0, Math.PI * 2); ctx.ellipse(r * .32, 0, r * .1, r * .16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: WeaponId, classId: ClassId, time: number, swordSwingAngle: number, swordSwingTimer: number, moving: boolean, walkPhase: number, carried: boolean, facingX: number, facingY: number, aimAngle: number, hasTarget: boolean, isNight: boolean, showWeapon = true, fishing = false, fishingProgress = 0) {
  const r = CONFIG.player.radius;
  const breath = Math.sin(time * 2.6);
  // Seleciona a vista pela direção; o desenho-base não é girado.
  const absX = Math.abs(facingX);
  const absY = Math.abs(facingY);
  const direction = absX > absY * 1.15
    ? (facingX < 0 ? 'left' : 'right')
    : facingY < 0
      ? (absX > absY * 0.45 ? (facingX < 0 ? 'up-left' : 'up-right') : 'back')
      : absX > absY * 0.45
        ? (facingX < 0 ? 'down-left' : 'down-right')
        : 'front';
  const facingScaleX = direction === 'left' || direction === 'up-left' || direction === 'down-left' ? -1 : 1;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, ladinoFeetY(r) - r * 0.1, r * 1.2, r * .46, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.scale(facingScaleX, 1);
  drawLadino(ctx, classId, r, { walking: moving, phase: walkPhase, breath, carry: carried && moving, direction });
  ctx.restore();
  if (fishing) {
    // Preserva as posições e o ciclo de puxada já usados pela pesca.
    const pullCycle = Math.max(0, Math.min(1, fishingProgress));
    const pullWindow = Math.min(1, CONFIG.gathering.toolAnimationDuration / CONFIG.lake.fishingVisibleDuration);
    const pullProgress = pullCycle >= 1 - pullWindow ? (pullCycle - (1 - pullWindow)) / pullWindow : 0;
    const pull = pullProgress > 0 ? Math.sin(Math.min(1, pullProgress) * Math.PI) : 0;
    const tipX = facingX * (43 - pull * 8);
    const tipY = -r * 0.25 + facingY * 28 - 18 - pull * 7;
    const hookX = facingX * (48 - pull * 10);
    const hookY = facingY * 38 + 5 - pull * 10;
    drawFishingRod(ctx, r, {
      startX: facingX * 7,
      startY: -r * 0.25,
      tipX,
      tipY,
      hookX,
      hookY,
      pull,
    });
  }
  if (showWeapon && (isNight || (swordSwingTimer > 0 && (weapon === 'cajado' || weapon === 'bastao')))) {
    if (weapon === 'espada') {
      const duration = 0.24;
      const progress = swordSwingTimer > 0 ? 1 - swordSwingTimer / duration : 0;
      drawFloatingWeapon(ctx, 'espada', r, {
        time, facingX, moving, hasEnemies: true, hasTarget, aimAngle,
        carried, swingTimer: swordSwingTimer, swingAngle: swordSwingAngle,
      });
      if (swordSwingTimer > 0 && isFloatingWeaponVisible()) {
        ctx.save();
        ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.9;
        ctx.strokeStyle = '#d8f5ff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, CONFIG.weapons.espada.range, swordSwingAngle - Math.PI * 0.31, swordSwingAngle + Math.PI * 0.31); ctx.stroke();
        ctx.restore();
      }
    } else {
      drawFloatingWeapon(ctx, weapon, r, { time, facingX, moving, hasEnemies: true, hasTarget, aimAngle, carried, swingTimer: swordSwingTimer, swingAngle: swordSwingAngle });
    }
  }
  ctx.restore();
}
