import { normalizeCartInventory, type InventoryStack } from './inventory';
import { CART_REPAIR_COTTON, CART_REPAIR_WOOD } from './config';

/** O burrinho e a carroça formam uma única entidade do mundo. */
export type DonkeyCartStage = 'broken' | 'built';

export type DonkeyCartState = {
  x: number;
  y: number;
  angle: number;
  /** Fase acumulada das rodas, baseada na distância real percorrida. */
  wheelPhase: number;
  /** Quando falso, o conjunto fica parado até o jogador ordenar que siga. */
  following: boolean;
  /** Indica movimento físico do conjunto, independente do comando following. */
  moving: boolean;
  stage: DonkeyCartStage;
  /** Vida interna do conjunto; não representa uma barra visual. */
  health: number;
  maxHealth: number;
  /** Diferencia a primeira construção de uma reconstrução após quebrar. */
  everBuilt: boolean;
  carried: boolean;
  inventory: InventoryStack[];
};

export type DonkeyCartConstructionCost = {
  wood: number;
  cotton: number;
};

export type DonkeyCartConstructionResult = {
  built: boolean;
  state: DonkeyCartState;
  inventory: InventoryStack[];
  cost: DonkeyCartConstructionCost;
};

/** Cria o estado inicial: carroça quebrada e burrinho ao lado. */
export function createDonkeyCartState(
  x: number,
  y: number,
  maxHealth: number,
  inventory: InventoryStack[] = [],
): DonkeyCartState {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError('A posição do conjunto burrinho-carroça deve ser finita.');
  }
  if (!Number.isFinite(maxHealth) || maxHealth <= 0) {
    throw new RangeError('A vida máxima do conjunto deve ser positiva.');
  }
  return {
    x,
    y,
    angle: Math.PI,
    wheelPhase: 0,
    following: true,
    moving: false,
    stage: 'broken',
    health: 0,
    maxHealth,
    everBuilt: false,
    carried: false,
    inventory: normalizeCartInventory(inventory),
  };
}

/** Custo para construir ou consertar o conjunto burrinho-carroça. */
export function getDonkeyCartConstructionCost(_state: DonkeyCartState): DonkeyCartConstructionCost {
  return { wood: CART_REPAIR_WOOD, cotton: _state.everBuilt ? CART_REPAIR_COTTON : 0 };
}

function countExactItem(inventory: InventoryStack[], itemId: string): number {
  return inventory.reduce(
    (total, stack) => total + (stack.itemId === itemId ? stack.quantity : 0),
    0,
  );
}

function consumeExactItem(inventory: InventoryStack[], itemId: string, requested: number): InventoryStack[] {
  let remaining = requested;
  return inventory.flatMap(stack => {
    if (stack.itemId !== itemId || remaining <= 0) return [{ ...stack }];
    const used = Math.min(stack.quantity, remaining);
    remaining -= used;
    const left = stack.quantity - used;
    return left > 0 ? [{ ...stack, quantity: left }] : [];
  });
}

/**
 * Constrói ou reconstrói o conjunto de forma atômica.
 * A primeira construção usa madeira; reparos exigem madeira e algodão comuns.
 */
export function constructDonkeyCart(
  state: DonkeyCartState,
  inventory: InventoryStack[],
): DonkeyCartConstructionResult {
  const cost = getDonkeyCartConstructionCost(state);
  const unchanged = (): DonkeyCartConstructionResult => ({
    built: false,
    state: { ...state, inventory: state.inventory.map(stack => ({ ...stack })) },
    inventory: inventory.map(stack => ({ ...stack })),
    cost,
  });

  if (state.stage === 'built') return unchanged();
  if (countExactItem(inventory, 'wood') < cost.wood) return unchanged();
  if (countExactItem(inventory, 'cotton') < cost.cotton) return unchanged();

  let remaining = inventory.map(stack => ({ ...stack }));
  remaining = consumeExactItem(remaining, 'wood', cost.wood);
  if (cost.cotton > 0) remaining = consumeExactItem(remaining, 'cotton', cost.cotton);

  return {
    built: true,
    state: {
      ...state,
      stage: 'built',
      moving: false,
      health: state.maxHealth,
      following: true,
      everBuilt: true,
      carried: false,
      inventory: state.inventory.map(stack => ({ ...stack })),
    },
    inventory: remaining,
    cost,
  };
}

/** Cada impacto de slime remove exatamente 1 ponto de vida do conjunto. */
export function damageDonkeyCart(state: DonkeyCartState): DonkeyCartState {
  if (state.stage !== 'built') {
    return { ...state, inventory: state.inventory.map(stack => ({ ...stack })) };
  }

  const health = Math.max(0, state.health - 1);
  if (health > 0) return { ...state, health };

  return {
    ...state,
    stage: 'broken',
    moving: false,
    health: 0,
    following: false,
    carried: false,
  };
}
