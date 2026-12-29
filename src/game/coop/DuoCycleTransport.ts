import type { SupabaseClient } from '@supabase/supabase-js';

export type DuoCycleServerState = {
  match_id: string;
  status: 'playing' | 'finished';
  current_night: number;
  cooperative_nights: number;
  player_status: 'alive' | 'dead' | 'disconnected';
  horde_target: number;
  invocation_night_number?: number | null;
  invocation_started_at?: string | null;
  invocation_starts_at?: string | null;
  invocation_day_elapsed_seconds?: number | null;
  server_now?: string | null;
  server_time_offset_ms?: number;
};

type ReportStatus = 'finished' | 'dead';
type StateHandler = (state: DuoCycleServerState) => void;
type ErrorHandler = (error: unknown) => void;

/**
 * Server-backed transport for the Duo night barrier.
 *
 * Realtime carries only a small invalidation signal. The authenticated RPC is
 * always the source of truth; no world, combat, inventory, or position data is
 * sent between clients.
 */
export class DuoCycleTransport {
  private channel: any = null;
  private ownsChannel = false;
  private disposed = false;
  private connecting: Promise<void> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatPending = false;

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly matchId: string,
    private readonly userId: string,
    private readonly peerId: string,
    private readonly onState: StateHandler,
    private readonly onError: ErrorHandler = () => undefined,
  ) {
    if (!matchId || !userId || !peerId || userId === peerId) {
      throw new Error('A comunicação Duo exige uma partida e dois jogadores distintos.');
    }
  }

  async connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = this.connectChannel();
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async connectChannel(): Promise<void> {
    await this.supabase.realtime.setAuth();
    const pairKey = [this.userId, this.peerId].sort().join(':');
    const topic = 'fibula:inbox:' + pairKey;
    const existing = this.supabase.getChannels().find(c => c.topic === 'realtime:' + topic);
    const handler = ({ payload }: { payload: unknown }) => {
      if (this.disposed) return;
      if (!payload || typeof payload !== 'object') return;
      const signal = payload as Record<string, unknown>;
      if (signal.from !== this.peerId || signal.to !== this.userId || signal.match_id !== this.matchId
        || !Number.isSafeInteger(signal.night_number)
        || (signal.report_status !== 'finished' && signal.report_status !== 'dead')) return;
      void this.refreshState().catch(this.onError);
    };
    const invocationHandler = ({ payload }: { payload: unknown }) => {
      if (this.disposed || !payload || typeof payload !== 'object') return;
      const signal = payload as Record<string, unknown>;
      if (signal.from !== this.peerId || signal.to !== this.userId || signal.match_id !== this.matchId
        || signal.type !== 'night_invocation') return;
      void this.refreshState().catch(this.onError);
    };

    if (existing) {
      this.channel = existing;
      this.ownsChannel = false;
      existing.on('broadcast', { event: 'duo_cycle_signal' }, handler);
      existing.on('broadcast', { event: 'duo_night_invocation' }, invocationHandler);
    } else {
      const channel = this.supabase.channel(topic, { config: { private: true } });
      this.channel = channel;
      this.ownsChannel = true;
      channel.on('broadcast', { event: 'duo_cycle_signal' }, handler);
      channel.on('broadcast', { event: 'duo_night_invocation' }, invocationHandler);
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = (warning?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (warning) this.onError(warning);
          resolve();
        };
        const timeout = setTimeout(() => {
          finish(new Error('Aviso imediato indisponível; a partida continua sincronizando pelo servidor.'));
        }, 10_000);
        try {
          channel.subscribe((status: string) => {
            if (status === 'SUBSCRIBED') finish();
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              finish(new Error('Aviso imediato indisponível; a partida continua sincronizando pelo servidor.'));
            }
          });
        } catch {
          finish(new Error('Aviso imediato indisponível; a partida continua sincronizando pelo servidor.'));
        }
      });
    }

    await this.sendHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.heartbeatPending) return;
      this.heartbeatPending = true;
      void this.sendHeartbeat()
        .catch(this.onError)
        .finally(() => { this.heartbeatPending = false; });
    }, 5_000);
  }

  private async sendHeartbeat(): Promise<void> {
    const { data, error } = await this.supabase.rpc('fibula_duo_match_heartbeat', {
      p_match_id: this.matchId,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('O servidor retornou um heartbeat Duo inválido.');
    }
    // Heartbeat mantém o timeout do parceiro; a leitura seguinte recupera
    // o estado completo e a invocação persistida em uma única notificação.
    await this.refreshState();
  }

  async reportNightComplete(nightNumber: number): Promise<void> {
    await this.report('finished', nightNumber);
  }

  async reportDeath(): Promise<void> {
    const state = await this.refreshState();
    if (state.status !== 'playing' || state.player_status !== 'alive') return;
    await this.report('dead', state.current_night);
  }

  async requestNightInvocation(dayElapsedSeconds: number): Promise<void> {
    if (!Number.isFinite(dayElapsedSeconds) || dayElapsedSeconds < 0 || dayElapsedSeconds > 30) {
      throw new Error('A invocação só pode começar nos primeiros 30 segundos do dia.');
    }
    const { data, error } = await this.supabase.rpc('fibula_duo_request_night_invocation', {
      p_match_id: this.matchId,
      p_day_elapsed_seconds: dayElapsedSeconds,
    });
    if (error) {
      // A resposta pode se perder depois de o banco confirmar a solicitação.
      // Consulte o estado persistido antes de informar falha ao líder.
      const recovered = await this.refreshState().catch(() => null);
      if (!recovered || recovered.invocation_night_number !== recovered.current_night
        || !recovered.invocation_starts_at) throw error;
    } else if (!data || typeof data !== 'object' || Array.isArray(data)
      || (data as Record<string, unknown>).accepted !== true) {
      throw new Error('O servidor não confirmou a invocação da noite Duo.');
    }
    await this.refreshState();
    const channel = this.channel;
    if (!channel) {
      this.onError(new Error('Invocação registrada; aviso imediato ao parceiro indisponível.'));
      return;
    }
    try {
      const result = await channel.send({
        type: 'broadcast',
        event: 'duo_night_invocation',
        payload: {
          type: 'night_invocation',
          from: this.userId,
          to: this.peerId,
          match_id: this.matchId,
        },
      });
      if (result !== 'ok') this.onError(new Error('Invocação registrada; aviso imediato ao parceiro indisponível.'));
    } catch {
      this.onError(new Error('Invocação registrada; aviso imediato ao parceiro indisponível.'));
    }
  }

  private async report(reportStatus: ReportStatus, nightNumber: number): Promise<void> {
    if (!Number.isSafeInteger(nightNumber) || nightNumber < 1) {
      throw new Error('O número da noite informado ao servidor Duo é inválido.');
    }
    const { data, error } = await this.supabase.rpc('fibula_duo_report_night', {
      p_match_id: this.matchId,
      p_night_number: nightNumber,
      p_report_status: reportStatus,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || (data as Record<string, unknown>).accepted !== true) {
      throw new Error('O servidor não confirmou o relato da noite Duo.');
    }
    await this.refreshState();
    const channel = this.channel;
    if (!channel) {
      this.onError(new Error('Relato salvo; aviso imediato indisponível.'));
      return;
    }
    try {
      const result = await channel.send({
        type: 'broadcast',
        event: 'duo_cycle_signal',
        payload: {
          from: this.userId,
          to: this.peerId,
          match_id: this.matchId,
          night_number: nightNumber,
          report_status: reportStatus,
        },
      });
      if (result !== 'ok') this.onError(new Error('Relato salvo; aviso imediato indisponível.'));
    } catch {
      this.onError(new Error('Relato salvo; aviso imediato indisponível.'));
    }
  }

  private async refreshState(): Promise<DuoCycleServerState> {
    const requestStartedAt = Date.now();
    const { data, error } = await this.supabase.rpc('fibula_duo_get_session_state', {
      p_match_id: this.matchId,
    });
    const responseReceivedAt = Date.now();
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('O servidor retornou um estado Duo inválido.');
    }
    const value = data as Record<string, unknown>;
    const serverNowMs = typeof value.server_now === 'string' ? Date.parse(value.server_now) : Number.NaN;
    const serverTimeOffsetMs = Number.isFinite(serverNowMs)
      ? serverNowMs - ((requestStartedAt + responseReceivedAt) / 2)
      : undefined;
    return this.applyServerState({ ...value, server_time_offset_ms: serverTimeOffsetMs });
  }

  private applyServerState(value: Record<string, unknown>): DuoCycleServerState {
    if (value.match_id !== this.matchId
      || (value.status !== 'playing' && value.status !== 'finished')
      || !Number.isSafeInteger(value.current_night) || (value.current_night as number) < 1
      || !Number.isSafeInteger(value.cooperative_nights) || (value.cooperative_nights as number) < 0
      || (value.player_status !== 'alive' && value.player_status !== 'dead' && value.player_status !== 'disconnected')
      || !Number.isSafeInteger(value.horde_target) || (value.horde_target as number) < 0) {
      throw new Error('O servidor retornou um estado Duo inconsistente.');
    }
    if (value.invocation_night_number !== undefined && value.invocation_night_number !== null
      && (!Number.isSafeInteger(value.invocation_night_number) || (value.invocation_night_number as number) < 1)) {
      throw new Error('O servidor retornou uma noite de invocação inválida.');
    }
    for (const field of ['invocation_started_at', 'invocation_starts_at', 'server_now'] as const) {
      const timestamp = value[field];
      if (timestamp !== undefined && timestamp !== null
        && (typeof timestamp !== 'string' || !Number.isFinite(Date.parse(timestamp)))) {
        throw new Error('O servidor retornou um horário de invocação inválido.');
      }
    }
    if (value.invocation_day_elapsed_seconds !== undefined && value.invocation_day_elapsed_seconds !== null
      && (typeof value.invocation_day_elapsed_seconds !== 'number'
        || !Number.isFinite(value.invocation_day_elapsed_seconds)
        || value.invocation_day_elapsed_seconds < 0 || value.invocation_day_elapsed_seconds > 30)) {
      throw new Error('O servidor retornou um horário de invocação inválido.');
    }
    const state: DuoCycleServerState = {
      match_id: value.match_id as string,
      status: value.status as DuoCycleServerState['status'],
      current_night: value.current_night as number,
      cooperative_nights: value.cooperative_nights as number,
      player_status: value.player_status as DuoCycleServerState['player_status'],
      horde_target: value.horde_target as number,
      invocation_night_number: (value.invocation_night_number as number | null | undefined) ?? null,
      invocation_started_at: (value.invocation_started_at as string | null | undefined) ?? null,
      invocation_starts_at: (value.invocation_starts_at as string | null | undefined) ?? null,
      invocation_day_elapsed_seconds: (value.invocation_day_elapsed_seconds as number | null | undefined) ?? null,
      server_now: typeof value.server_now === 'string' ? value.server_now : undefined,
      server_time_offset_ms: typeof value.server_time_offset_ms === 'number'
        && Number.isFinite(value.server_time_offset_ms) ? value.server_time_offset_ms : undefined,
    };
    this.onState(state);
    return state;
  }

  async disconnect(): Promise<void> {
    this.disposed = true;
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    const channel = this.channel;
    this.channel = null;
    if (channel && this.ownsChannel) await this.supabase.removeChannel(channel);
    this.ownsChannel = false;
  }
}
