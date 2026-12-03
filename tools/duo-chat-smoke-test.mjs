import assert from 'node:assert/strict';
import { classifyDuoChatBatch, mergeDuoChatMessages } from '../src/game/duoChatLogic.js';

const message = id => ({ id, senderId: id % 2 ? 'peer' : 'self', body: String(id), createdAt: '2026-12-03T00:00:00Z' });

const merged = mergeDuoChatMessages([message(1), message(2)], [message(2), message(3), message(4)]);
assert.deepEqual(merged.map(item => item.id), [1, 2, 3, 4], 'deduplica por id');

const capped = mergeDuoChatMessages([], Array.from({ length: 125 }, (_, index) => message(index + 1)));
assert.equal(capped.length, 100, 'mantém no máximo 100 mensagens');
assert.equal(capped[0].id, 26, 'preserva as 100 mais recentes');

const initial = classifyDuoChatBatch([], [message(1), message(2)], false);
assert.equal(initial.fresh.length, 2, 'carrega o histórico inicial');
assert.equal(initial.notifications.length, 0, 'histórico inicial não gera balão nem selo');

const later = classifyDuoChatBatch([message(1), message(2)], [message(2), message(3)], true);
assert.deepEqual(later.notifications.map(item => item.id), [3], 'somente mensagens novas notificam');
console.log('Duo chat smoke test: OK');
