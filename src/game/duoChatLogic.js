export const DUO_CHAT_MAX_MESSAGES = 100;

export function mergeDuoChatMessages(current, incoming, limit = DUO_CHAT_MAX_MESSAGES) {
  const byId = new Map();
  for (const message of [...current, ...incoming]) {
    if (message && Number.isFinite(message.id)) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-limit);
}

export function classifyDuoChatBatch(existing, incoming, initialized) {
  const known = new Set(existing.map(message => message.id));
  const fresh = incoming.filter(message => !known.has(message.id));
  return { fresh, notifications: initialized ? fresh : [] };
}
