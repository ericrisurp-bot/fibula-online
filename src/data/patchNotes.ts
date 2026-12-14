// Formato: cada versão contém data AAAA-MM-DD e seções com itens de texto simples.
// Inclua somente mudanças que realmente estejam presentes no APK daquela versão.
// As notas são empacotadas no app; não são consultadas na main nem remotamente.
export type PatchNote = {
  version: string;
  date: string;
  sections: { title: string; items: string[] }[];
};

export const PATCH_NOTES: PatchNote[] = [
  {
    version: '0.2.6',
    date: '2026-12-14',
    sections: [
      {
        title: 'Proficiências de sobrevivência',
        items: [
          'Machado, picareta e foice: no nível máximo, os golpes de coleta acontecem 25% mais rápido, sem reduzir a quantidade de golpes necessária para cada recurso.',
          'Essas ferramentas também ganham 15% de chance de material extra da mesma raridade e 7% de chance de material de raridade superior por golpe.',
          'Faca de esfolar: 15% de chance de recompensa extra da mesma raridade e 14% de chance de recompensa de raridade superior no nível máximo. A velocidade e os golpes necessários contra os animais não mudam.',
          'No Duo, as chances de recompensa recebem o multiplicador de sorte já usado pelo modo cooperativo.',
          'Os bônus de material extra da mesma raridade e de raridade superior são exclusivos: não saem juntos no mesmo golpe.',
        ],
      },
    ],
  },
  {
    version: '0.2.5',
    date: '2026-12-13',
    sections: [
      {
        title: 'Novidades',
        items: [
          'Seta da carroça na borda da tela, igual à da bandeira, com a distância. Ela some quando a carroça está visível.',
          'Dano e cura sobre o personagem agora são somados em um número só, em vez de vários números empilhados.',
          'A janela de informações das armas no Arsenal mostra o dano estimado, para todas as classes.',
          'O alvo do controle só aparece quando há um controle conectado.',
          'Novo botão Novidades no menu do lobby. O aviso abre sozinho uma vez a cada versão.',
        ],
      },
    ],
  },
];

export function comparePatchVersions(left: string, right: string): number {
  const parse = (value: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
    return match ? match.slice(1).map(Number) : null;
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

export function getPatchNote(version: string): PatchNote | undefined {
  return PATCH_NOTES.find(note => note.version === version);
}

export function getPatchNotesUpTo(version: string): PatchNote[] {
  return PATCH_NOTES
    .filter(note => comparePatchVersions(note.version, version) <= 0)
    .sort((a, b) => comparePatchVersions(b.version, a.version));
}

export const PATCH_NOTES_LAST_SEEN_KEY = 'fibula.patchNotes.lastSeenVersion';

type PatchNotesStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** Primeira instalação é silenciosa; versões novas só abrem se houver nota embutida. */
export function checkPatchNotesOnInstall(version: string, storage: PatchNotesStorage): PatchNote | null {
  let lastSeen: string | null;
  try { lastSeen = storage.getItem(PATCH_NOTES_LAST_SEEN_KEY); }
  catch { return null; }
  if (lastSeen === null) {
    try { storage.setItem(PATCH_NOTES_LAST_SEEN_KEY, version); } catch { /* armazenamento opcional */ }
    return null;
  }
  return lastSeen !== version ? getPatchNote(version) ?? null : null;
}

/** A versão só é marcada como vista quando o jogador fecha o modal. */
export function markPatchNotesSeen(version: string, storage: PatchNotesStorage): void {
  try { storage.setItem(PATCH_NOTES_LAST_SEEN_KEY, version); }
  catch { /* armazenamento opcional */ }
}

export type PatchNotesLobbyAvailability = {
  lobbyVisible: boolean;
  matchActive: boolean;
  startVisible: boolean;
  openingComplete: boolean;
  transitioning: boolean;
  updateGateBlocked: boolean;
  menuOpen: boolean;
  tutorialOpen: boolean;
  otherModalOpen: boolean;
};

export function canOpenAutomaticPatchNotes(state: PatchNotesLobbyAvailability): boolean {
  return state.lobbyVisible
    && !state.matchActive
    && state.startVisible
    && state.openingComplete
    && !state.transitioning
    && !state.updateGateBlocked
    && !state.menuOpen
    && !state.tutorialOpen
    && !state.otherModalOpen;
}
