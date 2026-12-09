export type DayNightDialPhase = 'day' | 'night' | 'dawn';

export type DayNightDialInput = {
  phase: DayNightDialPhase;
  phaseElapsedRaw: number;
  nightHolding: boolean;
};

export type DayNightDialConfig = {
  dayDuration: number;
  nightSpawnDuration: number;
  transitionDuration: number;
  holdProgress: number;
};

export type DayNightDialState = {
  body: 'sun' | 'moon' | 'none';
  progress: number;
  warmth: number;
  holding: boolean;
  opacity: number;
};

const clamp01 = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

const easeOut = (value: number): number => {
  const t = clamp01(value);
  return 1 - (1 - t) * (1 - t);
};

/** Calcula somente a apresentação do mostrador; não altera nem dirige a simulação. */
export function computeDayNightDial(
  input: DayNightDialInput,
  config: DayNightDialConfig,
): DayNightDialState {
  const elapsed = Math.max(0, Number.isFinite(input.phaseElapsedRaw) ? input.phaseElapsedRaw : 0);
  const holdProgress = clamp01(config.holdProgress);

  if (input.phase === 'day') {
    const progress = clamp01(config.dayDuration > 0 ? elapsed / config.dayDuration : 0);
    return {
      body: 'sun',
      progress,
      warmth: clamp01(progress / 0.15),
      holding: false,
      opacity: 1,
    };
  }

  if (input.phase === 'night') {
    const spawnProgress = clamp01(config.nightSpawnDuration > 0 ? elapsed / config.nightSpawnDuration : 0);
    return {
      body: 'moon',
      progress: input.nightHolding ? holdProgress : holdProgress * spawnProgress,
      warmth: 0,
      holding: input.nightHolding,
      opacity: 1,
    };
  }

  const transitionDuration = Math.max(0, Number.isFinite(config.transitionDuration) ? config.transitionDuration : 0);
  if (transitionDuration === 0) {
    return { body: 'sun', progress: 0, warmth: 0, holding: false, opacity: 1 };
  }

  const transitionProgress = clamp01(elapsed / transitionDuration);
  if (transitionProgress < 0.5) {
    const halfProgress = transitionProgress * 2;
    const eased = easeOut(halfProgress);
    return {
      body: 'moon',
      progress: holdProgress + (1 - holdProgress) * eased,
      warmth: 0,
      holding: false,
      opacity: 1 - eased,
    };
  }

  if (transitionProgress === 0.5) {
    return { body: 'none', progress: 1, warmth: 0, holding: false, opacity: 0 };
  }

  const sunProgress = clamp01((transitionProgress - 0.5) * 2);
  return {
    body: 'sun',
    progress: 0,
    warmth: 0,
    holding: false,
    opacity: sunProgress,
  };
}
