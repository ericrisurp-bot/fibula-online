import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { normalizeGamepadAxis, normalizeGamepadMovement, GAMEPAD_MOVE_DEADZONE, GAMEPAD_MOVE_FULL_SPEED, isGamepadButtonPressed, GAMEPAD_AXIS_DEADZONE, GAMEPAD_BUTTON_BACK, GAMEPAD_BUTTON_RIGHT_BUMPER, GAMEPAD_BUTTON_RIGHT_TRIGGER, GAMEPAD_BUTTON_DPAD_UP, GAMEPAD_BUTTON_DPAD_DOWN, GAMEPAD_BUTTON_DPAD_LEFT, GAMEPAD_BUTTON_DPAD_RIGHT } =
    await server.ssrLoadModule('/src/game/gamepadInput.ts');
  assert.equal(GAMEPAD_BUTTON_BACK, 8);
  assert.equal(GAMEPAD_BUTTON_RIGHT_BUMPER, 5);
  assert.equal(GAMEPAD_BUTTON_RIGHT_TRIGGER, 7);
  assert.notEqual(GAMEPAD_BUTTON_RIGHT_BUMPER, GAMEPAD_BUTTON_RIGHT_TRIGGER, 'RB (marcação) e RT (descarte) devem ser comandos independentes');
  assert.deepEqual([GAMEPAD_BUTTON_DPAD_UP, GAMEPAD_BUTTON_DPAD_DOWN, GAMEPAD_BUTTON_DPAD_LEFT, GAMEPAD_BUTTON_DPAD_RIGHT], [12, 13, 14, 15]);
  assert.equal(GAMEPAD_MOVE_DEADZONE, 0.18);
  assert.equal(GAMEPAD_MOVE_FULL_SPEED, 0.60);
  const movementMagnitude = (value) => Math.hypot(value.x, value.y);
  const pureStrength = (magnitude) => movementMagnitude(normalizeGamepadMovement(magnitude, 0));
  for (const [x, y] of [[0.55, 0.55], [0.5, 0.5], [-0.5, -0.5]]) {
    const rawMagnitude = Math.hypot(x, y);
    const output = normalizeGamepadMovement(x, y);
    assert.ok(Math.abs(movementMagnitude(output) - pureStrength(rawMagnitude)) < 1e-9, 'diagonal and pure-axis input with equal raw magnitude must have equal output strength');
    assert.ok(movementMagnitude(output) <= 1 + 1e-9);
  }
  for (let direction = 0; direction < 8; direction += 1) {
    const angle = direction * Math.PI / 4;
    const output = normalizeGamepadMovement(Math.cos(angle) * 0.7, Math.sin(angle) * 0.7);
    assert.ok(Math.abs(movementMagnitude(output) - 1) < 1e-9, 'all eight directions at raw magnitude 0.7 must reach full speed');
  }
  assert.deepEqual(normalizeGamepadMovement(0.15, 0), { x: 0, y: 0 });
  let previousStrength = 0;
  for (let magnitude = GAMEPAD_MOVE_DEADZONE; magnitude <= GAMEPAD_MOVE_FULL_SPEED; magnitude += 0.01) {
    const strength = pureStrength(magnitude);
    assert.ok(strength >= previousStrength - 1e-12, 'movement strength must grow monotonically');
    previousStrength = strength;
  }
  assert.equal(movementMagnitude(normalizeGamepadMovement(Number.NaN, 0.5)), pureStrength(0.5));
  assert.deepEqual(normalizeGamepadMovement(undefined, undefined), { x: 0, y: 0 });
  assert.deepEqual(normalizeGamepadMovement(10, 0), normalizeGamepadMovement(1, 0));
  assert.deepEqual(normalizeGamepadMovement(-10, 0), normalizeGamepadMovement(-1, 0));
  assert.equal(normalizeGamepadAxis(0), 0);
  assert.equal(normalizeGamepadAxis(GAMEPAD_AXIS_DEADZONE / 2), 0);
  assert.equal(normalizeGamepadAxis(1), 1);
  assert.equal(normalizeGamepadAxis(-1), -1);
  assert.ok(Math.abs(normalizeGamepadAxis(0.59) - 0.5) < 1e-9);
  assert.equal(normalizeGamepadAxis(Number.NaN), 0);
  assert.equal(isGamepadButtonPressed({ pressed: false, value: 0.49 }), false);
  assert.equal(isGamepadButtonPressed({ pressed: false, value: 0.5 }), true);
  assert.equal(isGamepadButtonPressed({ pressed: true, value: 0 }), true);
  assert.equal(isGamepadButtonPressed(undefined), false);
  const { findDirectionalGamepadTarget } = await server.ssrLoadModule('/src/game/gamepadInput.ts');
  const rect = (left, top, width = 40, height = 40) => ({ left, top, right: left + width, bottom: top + height });
  const current = rect(100, 100);
  const targets = [
    { key: 'left', rect: rect(40, 100) },
    { key: 'right', rect: rect(160, 100) },
    { key: 'up', rect: rect(100, 40) },
    { key: 'down', rect: rect(100, 160) },
    { key: 'diagonal', rect: rect(160, 155) },
  ];
  assert.equal(findDirectionalGamepadTarget(current, targets, 'left')?.key, 'left');
  assert.equal(findDirectionalGamepadTarget(current, targets, 'right')?.key, 'right');
  assert.equal(findDirectionalGamepadTarget(current, targets, 'up')?.key, 'up');
  assert.equal(findDirectionalGamepadTarget(current, targets, 'down')?.key, 'down');
  assert.equal(findDirectionalGamepadTarget(current, [{ key: 'behind', rect: rect(40, 100) }], 'right'), null);
  console.log('Gamepad input smoke test: OK (circular movement, axis normalization and button state).');
} finally {
  await server.close();
}
