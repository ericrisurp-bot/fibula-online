import assert from 'node:assert/strict';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { lockLandscape, lockPortrait, isNativeLockAvailable } from '../src/game/screenOrientation.ts';

const originalGetPlatform = Capacitor.getPlatform;
const originalIsPluginAvailable = Capacitor.isPluginAvailable;
const originalLock = ScreenOrientation.lock;
const originalUnlock = ScreenOrientation.unlock;
const nativeCalls = [];
const webCalls = [];

try {
  Capacitor.getPlatform = () => 'android';
  Capacitor.isPluginAvailable = name => name === 'ScreenOrientation';
  ScreenOrientation.lock = async options => { nativeCalls.push(options.orientation); };
  ScreenOrientation.unlock = async () => {};

  assert.equal(isNativeLockAvailable(), true);
  assert.equal(await lockPortrait(), true, 'Android deve travar portrait no lobby');
  assert.equal(await lockLandscape(), true, 'Android deve travar landscape na partida');
  assert.equal(await lockPortrait(), true, 'Android deve voltar a portrait ao sair da partida');
  assert.deepEqual(nativeCalls, ['portrait', 'landscape', 'portrait']);

  Capacitor.getPlatform = () => 'web';
  const orientation = {
    type: 'landscape-primary',
    lock: async value => {
      webCalls.push(value);
      orientation.type = value === 'portrait' ? 'portrait-primary' : 'landscape-primary';
    },
    unlock() {},
  };
  globalThis.window = { screen: { orientation } };
  globalThis.document = { fullscreenElement: {}, documentElement: {} };

  assert.equal(isNativeLockAvailable(), false);
  assert.equal(await lockPortrait(), true);
  assert.equal(await lockLandscape(), true);
  assert.deepEqual(webCalls, ['portrait', 'landscape']);
  assert.deepEqual(nativeCalls, ['portrait', 'landscape', 'portrait'], 'Web não deve chamar o plugin nativo');

  console.log('screen-orientation-smoke-test: Android portrait → landscape → portrait; Web usa screen.orientation e não chama o plugin.');
} finally {
  Capacitor.getPlatform = originalGetPlatform;
  Capacitor.isPluginAvailable = originalIsPluginAvailable;
  ScreenOrientation.lock = originalLock;
  ScreenOrientation.unlock = originalUnlock;
  delete globalThis.window;
  delete globalThis.document;
}
