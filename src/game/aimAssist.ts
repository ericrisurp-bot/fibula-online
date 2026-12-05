export type AimVector = { x: number; y: number };

export function normalizeAimVector(x: number, y: number, deadzone = 0.25): AimVector | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const magnitude = Math.hypot(x, y);
  if (magnitude < deadzone) return null;
  const scale = magnitude > 1 ? 1 / magnitude : 1;
  return { x: x * scale, y: y * scale };
}

export function angularDifference(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

export function isWithinAimCone(dx: number, dy: number, aimAngle: number, halfConeRadians: number): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  if (dx === 0 && dy === 0) return true;
  return angularDifference(Math.atan2(dy, dx), aimAngle) <= halfConeRadians + 1e-9;
}

type AimPointerTarget = EventTarget | { closest?: (selector: string) => unknown } | null | undefined;

export function isAimControlTarget(target: AimPointerTarget): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null | undefined;
  return !!element?.closest?.('[data-aim-control="true"]');
}

export function shouldStartMovementPointer(target: AimPointerTarget): boolean {
  return !isAimControlTarget(target);
}

export function shouldStartClassSwipePointer(target: AimPointerTarget): boolean {
  return !isAimControlTarget(target);
}
