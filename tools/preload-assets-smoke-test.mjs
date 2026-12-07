import assert from 'node:assert/strict';

class FakeImage {
  complete = false;
  naturalWidth = 0;
  listeners = new Map();
  _src = '';
  static failMatch = '';
  static neverResolve = false;

  set src(value) {
    this._src = value;
    if (FakeImage.neverResolve) return;
    const failed = FakeImage.failMatch !== '' && value.includes(FakeImage.failMatch);
    queueMicrotask(() => {
      this.complete = true;
      this.naturalWidth = failed ? 0 : 32;
      this.emit(failed ? 'error' : 'load');
    });
  }
  get src() { return this._src; }
  addEventListener(type, callback) {
    const callbacks = this.listeners.get(type) ?? [];
    callbacks.push(callback);
    this.listeners.set(type, callbacks);
  }
  emit(type) { for (const callback of this.listeners.get(type) ?? []) callback(); }
  decode() {
    if (FakeImage.neverResolve) return new Promise(() => {});
    return new Promise((resolve, reject) => queueMicrotask(() => this.naturalWidth > 0 ? resolve() : reject(new Error('decode failed'))));
  }
}

globalThis.Image = FakeImage;

const allModule = await import('../src/game/preloadAssets.ts?case=all');
let progress = 0;
await allModule.preloadEssentialAssets(() => { progress += 1; });
const allTargets = allModule.getEssentialAssetTargets();
assert.ok(allTargets.length > 0, 'the central manifest must contain assets');
assert.equal(progress, allTargets.length, 'progress must report every settled asset');
for (const target of allTargets) {
  const image = target.cache[target.key];
  assert.ok(image, 'missing shared cache entry: ' + target.src);
  assert.equal(image.complete, true, 'asset did not finish loading: ' + target.src);
  assert.ok(image.naturalWidth > 0, 'asset did not decode: ' + target.src);
}

FakeImage.failMatch = '/assets/items/wood.png';
const failureModule = await import('../src/game/preloadAssets.ts?case=failure');
await failureModule.preloadEssentialAssets();
const failedTarget = failureModule.getEssentialAssetTargets().find(target => target.src.includes('/assets/items/wood.png'));
assert.ok(failedTarget);
assert.equal(failedTarget.cache[failedTarget.key].naturalWidth, 0);
const successfulAfterFailure = failureModule.getEssentialAssetTargets().filter(target => !target.src.includes('/assets/items/wood.png'));
assert.ok(successfulAfterFailure.every(target => target.cache[target.key]?.naturalWidth > 0), 'one failed image must not block the others');

FakeImage.failMatch = '';
FakeImage.neverResolve = true;
const timeoutModule = await import('../src/game/preloadAssets.ts?case=timeout');
const startedAt = Date.now();
await timeoutModule.preloadEssentialAssets();
const elapsed = Date.now() - startedAt;
assert.ok(elapsed >= timeoutModule.ESSENTIAL_ASSET_TIMEOUT_MS - 100, 'timeout returned too early: ' + elapsed + 'ms');
assert.ok(elapsed < timeoutModule.ESSENTIAL_ASSET_TIMEOUT_MS + 500, 'timeout exceeded its 3s budget: ' + elapsed + 'ms');

console.log('Preload assets smoke test passed (' + allTargets.length + ' essential assets; failure isolation; ' + elapsed + 'ms timeout).');
