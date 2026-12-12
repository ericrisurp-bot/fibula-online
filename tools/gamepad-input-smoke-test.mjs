import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { normalizeGamepadAxis, isGamepadButtonPressed, GAMEPAD_AXIS_DEADZONE, GAMEPAD_BUTTON_SELECT, GAMEPAD_BUTTON_RIGHT_BUMPER, GAMEPAD_BUTTON_RIGHT_TRIGGER, GAMEPAD_BUTTON_DPAD_UP, GAMEPAD_BUTTON_DPAD_DOWN, GAMEPAD_BUTTON_DPAD_LEFT, GAMEPAD_BUTTON_DPAD_RIGHT } =
    await server.ssrLoadModule('/src/game/gamepadInput.ts');
  assert.equal(GAMEPAD_BUTTON_SELECT, 8);
  assert.equal(GAMEPAD_BUTTON_RIGHT_BUMPER, 5);
  assert.equal(GAMEPAD_BUTTON_RIGHT_TRIGGER, 7);
  assert.notEqual(GAMEPAD_BUTTON_RIGHT_BUMPER, GAMEPAD_BUTTON_RIGHT_TRIGGER, 'RB (marcação) e RT (descarte) devem ser comandos independentes');
  assert.deepEqual([GAMEPAD_BUTTON_DPAD_UP, GAMEPAD_BUTTON_DPAD_DOWN, GAMEPAD_BUTTON_DPAD_LEFT, GAMEPAD_BUTTON_DPAD_RIGHT], [12, 13, 14, 15]);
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
  console.log('Gamepad input smoke test: OK (deadzone, axis normalization and button state).');
} finally {
  await server.close();
}
