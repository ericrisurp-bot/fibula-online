// Notas exibidas no próprio aplicativo. Inclua somente informações confirmadas para a versão.
export type PatchNote = {
  version: string;
  date: string;
  sections: { title: string; items: string[] }[];
};

export const PATCH_NOTES: PatchNote[] = [
  {
    version: '0.2.10',
    date: '2027-01-01',
    sections: [
      {
        title: 'O que há de novo?',
        items: [
          'Invocar a noite: agora você pode adiantar a noite pela fogueira, no Solo e no Duo.',
          'Refeições prontas agora podem ser vendidas no Market, direto pelo Baú.',
        ],
      },
      {
        title: 'Invocação da noite',
        items: [
          'Solo: custa 5 carvões da mochila. Duo: só o líder invoca, e custa 10 madeiras da mochila dele.',
          'Só dá para invocar com a fogueira parada, nos primeiros 30 segundos do dia. Depois de invocar, a noite chega em 10 segundos, com o anoitecer gradual.',
          'É preciso ter a casa, a refinaria e a tecelaria construídas.',
          'Se você morrer durante a invocação, o custo não volta. Partidas com noite invocada contam normalmente no Ranking.',
        ],
      },
      {
        title: 'Market',
        items: [
          'A lista agora mostra primeiro os anúncios que terminam antes.',
          'O vendedor é anônimo: o Market não mostra quem está vendendo.',
          'Cards mais limpos: ícone, valor inicial, valor atual e tempo restante. Toque em Detalhes para ver os atributos do item.',
          'Dê ou cubra o lance direto na janela de detalhes, sem precisar fechar nada.',
          'Armas e armaduras agora aparecem com a imagem do item, e os atributos ficam arredondados.',
          'A raridade aparece por cor na borda do ícone, igual ao Baú.',
          'As janelas do Market abrem por cima da página, sem cobrir o fundo.',
        ],
      },
      {
        title: 'Interface',
        items: [
          'O título da tela de entrada aparece mais rápido.',
        ],
      },
    ],
  },
  {
    version: '0.2.9',
    date: '2026-12-27',
    sections: [
      {
        title: 'O que há de novo?',
        items: [
          'Novo Market: um leilão entre jogadores. Abra pelo botão 🪙 no lobby, logo abaixo do Ranking.',
          'Anuncie materiais, núcleos, ingredientes, armas, armaduras e acessórios direto pelo Baú e pelo Arsenal.',
          'Moeda 🪙: cai dos slimes (0,5% de chance) e fica no primeiro slot do Baú. Ela é usada para dar lances.',
        ],
      },
      {
        title: 'Como funciona o Market',
        items: [
          'Materiais, núcleos fechados e ingredientes são vendidos em pacotes de 5. Você escolhe de 1 a 10 pacotes por anúncio, e o comprador leva o lote inteiro.',
          'Armas, armaduras, acessórios e núcleos abertos são vendidos 1 peça por anúncio.',
          'Itens que voltaram ou foram arrematados, e moedas a receber, ficam na aba Resgate.',
        ],
      },
      {
        title: 'Baú',
        items: [
          'As refeições prontas agora aparecem em slots compactos, e refeições idênticas se empilham (×N).',
          'Consumir jabuticaba está desativado por enquanto, até o nível da conta ser ajustado. A jabuticaba continua guardada no seu Baú.',
        ],
      },
      {
        title: 'Interface',
        items: [
          'Nova capa na tela de entrada, com o título FÍBULA ONLINE.',
          'Os menus de ação do Arsenal e do Baú ficaram mais compactos.',
          'Market e Ranking têm só o botão Lobby para voltar, e as abas de filtro ficam na parte de baixo.',
        ],
      },
    ],
  },
  {
    version: '0.2.8',
    date: '2026-12-21',
    sections: [
      {
        title: 'O que há de novo?',
        items: [
          'Armas, armaduras e acessórios agora são revelados e criados direto pelo Baú, no lobby.',
          'As estações Bigorna, Alfaiataria e Joalheria foram removidas. A Cozinha continua no lobby, com um botão próprio.',
        ],
      },
      {
        title: 'Classes',
        items: [
          'Druida: a cura passou a depender do dano causado, o veneno pode se espalhar para até 10 inimigos e a bolinha de cura agora cura uma parte do dano da arma.',
          'Arqueiro: o dano do arco aumentou de 13 para 16 e as flechas passaram a curar um pouco a cada 6 acertos.',
        ],
      },
      {
        title: 'Proficiência',
        items: [
          'O perfil agora mostra o progresso de cada proficiência em porcentagem.',
          'Novo indicador de proficiência na tela durante o jogo: nível e porcentagem aparecem ao treinar, com até 3 ao mesmo tempo, e um combo "+N" ao lado do personagem.',
        ],
      },
    ],
  },
  {
    version: '0.2.7',
    date: '2026-12-18',
    sections: [
      {
        title: 'O que há de novo?',
        items: [
          'Os presentes de Natal poderão ser abertos no dia 25 de dezembro! 🎄',
          'O dia passou de 60 para 90 segundos, dando mais tempo para explorar e coletar recursos.',
        ],
      },
      {
        title: 'Combate',
        items: [
          'O terceiro golpe do Guerreiro agora atinge no máximo 7 inimigos.',
          'Abandonar uma partida enquanto estiver vivo agora conta como derrota no ranking.',
        ],
      },
      {
        title: 'Carroça e construções',
        items: [
          'Corrigidos problemas da carroça automática com recompensas duplicadas, reparos e indicação da bandeira.',
          'A Refinaria agora aceita madeira ou carvão em um único espaço de combustível.',
          'A Fogueira não usa mais a própria madeira superior como combustível.',
          'O Baú sincroniza os materiais de uma só vez ao final da partida. Durante o processo, aparece a mensagem “Sincronizando o Baú...”.',
        ],
      },
      {
        title: 'Mundo e recursos',
        items: [
          'Plantas e rochas receberam melhorias no crescimento entre estágios de raridade, incluindo uma correção na fila de crescimento das rochas.',
          'Corrigida a exibição do sprite e da raridade dos Núcleos.',
        ],
      },
      {
        title: 'Desempenho',
        items: [
          'Reduzido o processamento de efeitos visuais durante a noite.',
          'Melhorias na resolução adaptativa da tela e nos cálculos de inimigos e números de dano.',
          'As melhorias ajudam a reduzir a lentidão, mas ainda não eliminam completamente o lag durante a noite.',
        ],
      },
    ],
  },
  {
    version: '0.2.6',
    date: '2026-12-14',
    sections: [
      {
        title: 'O que mudou?',
        items: [
          'Machado, picareta e foice ficam 25% mais rápidos para coletar no nível máximo, sem diminuir a quantidade de golpes necessária para cada recurso.',
          'A faca de esfolar também recebeu novos bônus de recompensa no nível máximo, sem alterar a velocidade nem os golpes necessários contra os animais.',
        ],
      },
      {
        title: 'O que há de novo?',
        items: [
          'Machado, picareta e foice têm 15% de chance de conseguir um material extra da mesma raridade e 7% de chance de conseguir um material de raridade superior por golpe.',
          'A faca de esfolar tem 15% de chance de recompensa extra da mesma raridade e 14% de chance de recompensa de raridade superior no nível máximo.',
          'No Duo, as chances de recompensa recebem o multiplicador de sorte do modo cooperativo. Os bônus de mesma raridade e raridade superior não acontecem juntos no mesmo golpe.',
        ],
      },
      {
        title: 'Correções',
        items: ['Nenhuma correção específica foi destacada nas notas desta versão.'],
      },
      {
        title: 'Dicas e orientações',
        items: [
          'Como fazer a carroça trabalhar sozinha: coloque dentro dela os materiais que deseja transportar e mantenha esses materiais na carroça.',
          'Leve a carroça até perto da construção que precisa receber os materiais e aperte Y para iniciar o trabalho.',
          'Aguarde o burrinho responder ao comando. Quando você se afastar, o indicador roxo mostrará que a carroça está trabalhando automaticamente.',
        ],
      },
    ],
  },
  {
    version: '0.2.5',
    date: '2026-12-13',
    sections: [
      {
        title: 'O que mudou?',
        items: [
          'A seta da carroça aparece na borda da tela junto com a distância e some quando a carroça fica visível.',
          'Os números de dano e cura sobre o personagem agora são somados em um único indicador.',
        ],
      },
      {
        title: 'O que há de novo?',
        items: [
          'A janela de informações das armas no Arsenal mostra o dano estimado para todas as classes.',
          'O alvo do controle aparece somente quando há um controle conectado.',
          'O menu do lobby ganhou o botão Novidades, e as notas da versão são exibidas automaticamente uma vez após a atualização.',
        ],
      },
      {
        title: 'Correções',
        items: ['Nenhuma correção específica foi destacada nas notas desta versão.'],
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
