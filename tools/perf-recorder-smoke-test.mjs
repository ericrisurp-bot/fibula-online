import assert from 'node:assert/strict';
import { createPerfRecorder } from '../src/game/perfRecorder.ts';

const empty = createPerfRecorder(4).summarize();
assert.equal(empty.sampleCount, 0);
assert.equal(empty.frameMs.p50, null);
assert.equal(empty.frameMs.p95, null);
assert.equal(empty.frameMs.p99, null);
assert.equal(empty.frameMs.over33Percent, 0);
assert.equal(empty.averages.canvasMs, 0);
assert.deepEqual(empty.worstFrames, []);

const one = createPerfRecorder(2);
one.record(40, 4, 20, 8, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13);
const oneSummary = one.summarize();
assert.equal(oneSummary.frameMs.p50, 40);
assert.equal(oneSummary.frameMs.p95, 40);
assert.equal(oneSummary.frameMs.p99, 40);
assert.equal(oneSummary.frameMs.over33Percent, 100);
assert.equal(oneSummary.frameMs.over50Percent, 0);
assert.equal(oneSummary.averages.baseMs, 9);
assert.equal(oneSummary.worstFrames[0].slimes, 5);
assert.equal(oneSummary.worstFrames[0].drawables, 13);

const known = createPerfRecorder(10);
for (const frameMs of [1, 2, 3, 4]) known.record(frameMs, 2, 10, 3, 1, 0, 1, 2, 3, 4, 5, 6, 7, 8);
const knownSummary = known.summarize();
assert.equal(knownSummary.frameMs.p50, 2.5);
assert.ok(Math.abs(knownSummary.frameMs.p95 - 3.85) < 1e-9);
assert.ok(Math.abs(knownSummary.frameMs.p99 - 3.97) < 1e-9);
assert.equal(knownSummary.frameMs.over33Percent, 0);
assert.equal(knownSummary.frameMs.over50Percent, 0);

const worst = createPerfRecorder(8);
for (const frameMs of [12, 80, 25, 65, 10, 51, 40]) worst.record(frameMs, 1, 5, 2, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9);
assert.deepEqual(worst.summarize().worstFrames.map(frame => frame.frameMs), [80, 65, 51, 40, 25]);
assert.equal(worst.summarize().frameMs.over33Percent, 4 * 100 / 7);
assert.equal(worst.summarize().frameMs.over50Percent, 3 * 100 / 7);

const bounded = createPerfRecorder(3);
for (let i = 0; i < 10; i += 1) bounded.record(i, 0, i, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
assert.equal(bounded.count, 3);
assert.equal(bounded.record(999, 0, 999, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), false);
assert.equal(bounded.arrays.frameMs[2], 2);
assert.equal(bounded.summarize().sampleCount, 3);
assert.equal(bounded.summarize().worstFrames[0].frameMs, 2);

const zeroAllocation = createPerfRecorder(10_000);
const arrayReferences = Object.values(zeroAllocation.arrays);
for (let i = 0; i < 10_000; i += 1) {
  zeroAllocation.record(i % 60, 1, 5, 2, 1, 10, 20, 30, 40, 50, 60, 70, 80, 90);
}
assert.equal(zeroAllocation.count, 10_000);
assert.ok(Object.values(zeroAllocation.arrays).every((array, index) => array === arrayReferences[index]));
assert.ok(Object.values(zeroAllocation.arrays).every(array => array instanceof Float32Array));
zeroAllocation.setRuntimeMetrics(3, 1000, 1400, 12);
const runtimeSummary = zeroAllocation.summarize();
assert.equal(runtimeSummary.longTaskCount, 3);
assert.equal(runtimeSummary.heapUsedStart, 1000);
assert.equal(runtimeSummary.heapUsedEnd, 1400);
assert.equal(runtimeSummary.reactRenders, 12);

console.log('Perf recorder smoke tests passed.');
