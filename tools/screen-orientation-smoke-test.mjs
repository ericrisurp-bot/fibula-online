import assert from 'node:assert/strict';
import { Capacitor } from '@capacitor/core';
import {
  lockLandscape,
  lockPortrait,
  isNativeLockAvailable,
  setScreenOrientationAdapterForTests,
} from '../src/game/screenOrientation.ts';

const originalGetPlatform = Capacitor.getPlatform;
const originalIsPluginAvailable = Capacitor.isPluginAvailable;
const nativeCalls = [];
const webCalls = [];

try {
  Capacitor.getPlatform = () => 'android';
  Capacitor.isPluginAvailable = name => name === 'ScreenOrientation';
  setScreenOrientationAdapterForTests({
    isNative: () => true,
    lock: async options => { nativeCalls.push(options); },
    unlock: async () => {},
  });

  assert.equal(isNativeLockAvailable(), true);
  assert.equal(await lockPortrait(), true, 'Android deve travar portrait no lobby');
  assert.equal(await lockLandscape(), true, 'Android deve travar landscape na partida');
  assert.equal(await lockPortrait(), true, 'Android deve voltar a portrait ao sair da partida');
  assert.deepEqual(nativeCalls, [{ orientation: 'portrait' }, { orientation: 'landscape' }, { orientation: 'portrait' }]);

  setScreenOrientationAdapterForTests(null);
  Capacitor.getPlatform = () => 'web';
  const orientation = {
    type: 'landscape-primary',
    lock: async value => {
      webCalls.push(value);
      orientation.type = value === 'portrait' ? 'portrait-primary' : 'landscape-primary';
    },
    unlock() {},
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { screen: { orientation } },
  });

  assert.equal(isNativeLockAvailable(), false);
  assert.equal(await lockPortrait(), true);
  assert.equal(await lockLandscape(), true);
  assert.deepEqual(webCalls, ['portrait', 'landscape']);
  assert.deepEqual(nativeCalls, [{ orientation: 'portrait' }, { orientation: 'landscape' }, { orientation: 'portrait' }], 'Web não deve chamar o adaptador nativo');

  console.log('screen-orientation-smoke-test: PASS — Android adapter: portrait → landscape → portrait; Web screen.orientation: portrait → landscape; sem chamada nativa na Web.');
} finally {
  setScreenOrientationAdapterForTests(null);
  Capacitor.getPlatform = originalGetPlatform;
  Capacitor.isPluginAvailable = originalIsPluginAvailable;
  delete globalThis.window;
}
