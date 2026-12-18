import assert from 'node:assert/strict';
import { SpatialIndex } from '../src/game/spatialIndex.ts';

const index = new SpatialIndex(128);
const near = { id: 'near', x: 120, y: 120, radius: 24 };
const edge = { id: 'edge', x: 300, y: 120, radius: 20 };
const far = { id: 'far', x: 900, y: 900, radius: 30 };
index.insert(near, near.radius);
index.insert(edge, edge.radius);
index.insert(far, far.radius);

const local = index.queryRect(128, 100, 160, 140);
assert.deepEqual(local.map(item => item.id).sort(), ['near'],
  'A consulta local deve retornar somente obstáculos cujo limite cruza a região consultada.');

const touching = index.queryRect(280, 100, 281, 140);
assert.deepEqual(touching.map(item => item.id), ['edge'],
  'Obstáculos que encostam na região consultada não podem ser perdidos.');

const acrossCells = index.queryRect(90, 90, 310, 150);
assert.equal(acrossCells.length, 2,
  'Um obstáculo distribuído por várias células deve aparecer uma única vez.');

const reusedResults = [];
const reusedSeen = new Set();
const firstInto = index.queryRectInto(90, 90, 310, 150, reusedResults, reusedSeen);
assert.equal(firstInto, reusedResults, 'A consulta reutilizável deve devolver o próprio buffer recebido.');
assert.deepEqual(firstInto.map(item => item.id), acrossCells.map(item => item.id),
  'A consulta reutilizável deve preservar os mesmos resultados e a mesma ordem.');
const secondInto = index.queryRectInto(128, 100, 160, 140, reusedResults, reusedSeen);
assert.equal(secondInto, reusedResults, 'Consultas sucessivas devem reutilizar a mesma lista.');
assert.deepEqual(secondInto.map(item => item.id), ['near'],
  'A lista reutilizada deve ser limpa e não pode manter resultados da consulta anterior.');
assert.equal(reusedSeen.size, 1, 'O conjunto auxiliar reutilizado deve conter somente os resultados atuais.');

const rockIndex = new SpatialIndex(128);
const rock = { id: 'rock', x: 256, y: 256 };
rockIndex.insert(rock, 34, 34);
assert.deepEqual(rockIndex.queryRect(220, 250, 230, 260), [rock],
  'O índice deve aceitar limites retangulares para colisão de pedras.');

const updated = new SpatialIndex(128);
const moved = { id: 'near', x: 700, y: 700, radius: 24 };
updated.insert(moved, moved.radius);
assert.deepEqual(updated.queryRect(100, 100, 160, 160), [],
  'Reconstruir o índice após mudança de posição não pode manter a posição antiga.');
assert.deepEqual(updated.queryRect(670, 670, 730, 730), [moved]);

const orderedIndex = new SpatialIndex(100);
const insertedFirst = { id: 'inserted-first', x: 150, y: 25 };
const insertedSecond = { id: 'inserted-second', x: 25, y: 25 };
orderedIndex.insert(insertedFirst);
orderedIndex.insert(insertedSecond);
assert.deepEqual(
  orderedIndex.queryRect(0, 0, 200, 50).map(item => item.id),
  ['inserted-first', 'inserted-second'],
  'Consultas locais devem preservar a ordem original de obstáculos para manter a resolução de colisões determinística.',
);

console.log('Spatial index smoke test: OK');
