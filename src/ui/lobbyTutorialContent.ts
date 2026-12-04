export const LOBBY_TUTORIAL_STEPS = [
  {
    title: 'Movimente seu personagem',
    description: 'Arraste o controle circular no canto inferior esquerdo. O personagem se move na direção do seu dedo.',
    focus: 'movement',
  },
  {
    title: 'Conheça os botões',
    description: 'Y chama ou para o burrinho quando ele está por perto. X abre mochila, baú e carrinho. B é contextual: pode abrir o menu do acampamento, construir a carroça ou guardar itens. A troca para a próxima classe escolhida.',
    focus: 'actions',
  },
  {
    title: 'Acompanhe sua vida e XP',
    description: 'No alto à esquerda ficam sua vida (HP), o nível e a barra de experiência (XP). Acompanhe esses indicadores durante a aventura.',
    focus: 'vitals',
  },
  {
    title: 'Siga as missões do Guia',
    description: 'Com o Guia de Aventura ativo, o painel no alto à direita mostra a missão atual e seus objetivos. Complete os três objetivos para avançar.',
    focus: 'missions',
  },
  {
    title: 'Monte sua fogueira',
    description: 'Segure o toque no controle de movimento ou no campo de jogo para abrir a roda de marcações e escolha a fogueira. Você precisa ter os materiais necessários e um espaço livre, longe de árvores, pedras, água, carroça e estruturas. A fogueira permite montar seu acampamento e construir outras estruturas.',
    focus: 'campfire',
  },
  {
    title: 'Use a carroça e o baú',
    description: 'Aproxime-se da carroça quebrada e use B para consertá-la. Depois, Y chama ou para o burrinho quando ele estiver perto. Construa o baú pelo menu da fogueira; perto dele, X abre seus itens e B guarda tudo no baú. Os materiais necessários podem mudar.',
    focus: 'storage',
  },
] as const;

export const LOBBY_TUTORIAL_BUTTONS = {
  close: 'Fechar tutorial',
  previous: 'Voltar',
  next: 'Próximo',
  done: 'Entendi',
  warningClose: 'Fechar aviso',
  doNotShowAgain: 'Não mostrar de novo',
  step: (current: number, total: number) => `${current}/${total}`,
} as const;
