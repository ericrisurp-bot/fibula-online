import { fibulaSupabase } from '../auth/supabase';

export type DuoChatMessage = {
  id: number;
  senderId: string;
  body: string;
  createdAt: string;
};

function getClient() {
  if (!fibulaSupabase) throw new Error('O chat não está disponível neste ambiente.');
  return fibulaSupabase;
}

function parseMessage(value: unknown): DuoChatMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('O servidor retornou uma mensagem inválida.');
  }
  const row = value as Record<string, unknown>;
  if (!Number.isSafeInteger(row.id) || typeof row.senderId !== 'string'
    || typeof row.body !== 'string' || typeof row.createdAt !== 'string') {
    throw new Error('O servidor retornou uma mensagem inválida.');
  }
  return { id: row.id as number, senderId: row.senderId, body: row.body, createdAt: row.createdAt };
}

export async function sendDuoChatMessage(roomId: string, body: string): Promise<DuoChatMessage> {
  const { data, error } = await getClient().rpc('fibula_duo_chat_send', {
    p_room_id: roomId,
    p_body: body,
  });
  if (error) throw new Error(error.message || 'Não foi possível enviar a mensagem.');
  return parseMessage(data);
}

export async function listDuoChatMessages(roomId: string, afterId = 0, limit = 50): Promise<DuoChatMessage[]> {
  const { data, error } = await getClient().rpc('fibula_duo_chat_list', {
    p_room_id: roomId,
    p_after_id: afterId,
    p_limit: limit,
  });
  if (error) throw new Error(error.message || 'Não foi possível carregar o chat.');
  if (!Array.isArray(data)) throw new Error('O servidor retornou um histórico inválido.');
  return data.map(parseMessage);
}
