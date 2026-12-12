import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { normalizeGamepadAxis, isGamepadButtonPressed, GAMEPAD_AXIS_DEADZONE, GAMEPAD_BUTTON_SELECT, GAMEPAD_BUTTON_RIGHT_BUMPER } =
    await server.ssrLoadModule('/src/game/gamepadInput.ts');
  assert.equal(GAMEPAD_BUTTON_SELECT, 8);
  assert.equal(GAMEPAD_BUTTON_RIGHT_BUMPER, 5);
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
  console.log('Gamepad input smoke test: OK (deadzone, axis normalization and button state).');
} finally {
  await server.close();
}
