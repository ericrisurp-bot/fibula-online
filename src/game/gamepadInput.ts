export const GAMEPAD_AXIS_DEADZONE = 0.18;
export const GAMEPAD_BUTTON_SELECT = 8;
export const GAMEPAD_BUTTON_RIGHT_BUMPER = 5;
export const GAMEPAD_BUTTON_RIGHT_TRIGGER = 7;
export const GAMEPAD_BUTTON_DPAD_UP = 12;
export const GAMEPAD_BUTTON_DPAD_DOWN = 13;
export const GAMEPAD_BUTTON_DPAD_LEFT = 14;
export const GAMEPAD_BUTTON_DPAD_RIGHT = 15;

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
