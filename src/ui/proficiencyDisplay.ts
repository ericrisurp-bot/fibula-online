export type ProficiencyProgressDisplay = {
  progressInLevel: number;
  requiredForNextLevel: number | null;
  isMaxLevel: boolean;
};

/** Formato compacto e localizado usado pelo perfil e pela descrição acessível. */
export function formatProficiencyProgress(progress: ProficiencyProgressDisplay): string {
  if (progress.isMaxLevel || progress.requiredForNextLevel === null) return 'Nível máximo';
  return `${progress.progressInLevel.toLocaleString('pt-BR')} / ${progress.requiredForNextLevel.toLocaleString('pt-BR')}`;
}
