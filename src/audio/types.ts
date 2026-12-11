export type SoundEvent =
  | { type: 'attack'; classId: 'guerreiro' | 'mago' | 'arqueiro' | 'druida'; explosive?: boolean }
  | { type: 'gather'; kind: 'wood' | 'stone' | 'cotton'; done?: boolean }
  | { type: 'step'; foot: 'left' | 'right'; carrying: boolean; night: number; interval: number }
  | { type: 'dayNight'; phase: 'day' | 'dusk' | 'night' }
  | { type: 'explosion'; kind: 'mage' }
  | { type: 'cartCall' }
  | { type: 'orbHeal' }
  | { type: 'orbXp' };

export type SoundType = SoundEvent['type'];
export type SoundEventOf<T extends SoundType> = Extract<SoundEvent, { type: T }>;
