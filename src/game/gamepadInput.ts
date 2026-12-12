export const GAMEPAD_AXIS_DEADZONE = 0.18;
export const GAMEPAD_MOVE_DEADZONE = 0.18;
export const GAMEPAD_MOVE_FULL_SPEED = 0.60;
export const GAMEPAD_BUTTON_BACK = 8;
export const GAMEPAD_BUTTON_RIGHT_BUMPER = 5;
export const GAMEPAD_BUTTON_RIGHT_TRIGGER = 7;
export const GAMEPAD_BUTTON_DPAD_UP = 12;
export const GAMEPAD_BUTTON_DPAD_DOWN = 13;
export const GAMEPAD_BUTTON_DPAD_LEFT = 14;
export const GAMEPAD_BUTTON_DPAD_RIGHT = 15;

export function normalizeGamepadMovement(x: number | undefined, y: number | undefined): { x: number; y: number } {
  const rawX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x as number)) : 0;
  const rawY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y as number)) : 0;
  const magnitude = Math.hypot(rawX, rawY);
  if (magnitude <= GAMEPAD_MOVE_DEADZONE) return { x: 0, y: 0 };

  const strength = Math.min(1, (magnitude - GAMEPAD_MOVE_DEADZONE) / (GAMEPAD_MOVE_FULL_SPEED - GAMEPAD_MOVE_DEADZONE));
  return {
    x: (rawX / magnitude) * strength,
    y: (rawY / magnitude) * strength,
  };
}

export function normalizeGamepadAxis(value: number | undefined, deadzone = GAMEPAD_AXIS_DEADZONE): number {
  if (!Number.isFinite(value)) return 0;
  const axis = Math.max(-1, Math.min(1, value as number));
  const magnitude = Math.abs(axis);
  if (magnitude <= deadzone) return 0;
  return Math.sign(axis) * ((magnitude - deadzone) / (1 - deadzone));
}

export function isGamepadButtonPressed(button: Pick<GamepadButton, 'pressed' | 'value'> | null | undefined): boolean {
  return !!button && (button.pressed || button.value >= 0.5);
}

export type GamepadNavigationDirection = 'up' | 'down' | 'left' | 'right';

export type GamepadNavigationRect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

export function findDirectionalGamepadTarget<T extends { key: string; rect: GamepadNavigationRect }>(
  current: GamepadNavigationRect,
  candidates: readonly T[],
  direction: GamepadNavigationDirection,
): T | null {
  const currentX = (current.left + current.right) / 2;
  const currentY = (current.top + current.bottom) / 2;
  let best: T | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const candidateX = (candidate.rect.left + candidate.rect.right) / 2;
    const candidateY = (candidate.rect.top + candidate.rect.bottom) / 2;
    const deltaX = candidateX - currentX;
    const deltaY = candidateY - currentY;
    const primary = direction === 'right' ? deltaX
      : direction === 'left' ? -deltaX
      : direction === 'down' ? deltaY : -deltaY;
    if (primary <= 1) continue;

    const cross = direction === 'left' || direction === 'right' ? Math.abs(deltaY) : Math.abs(deltaX);
    const score = primary + cross * 1.75 + (cross * cross) / (primary + 1) * 0.15;
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  return best;
}
