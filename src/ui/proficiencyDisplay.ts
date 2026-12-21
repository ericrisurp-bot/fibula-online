export type ProficiencyProgressDisplay = {
  progressRatio: number;
  isMaxLevel: boolean;
};

/** Mantém o identificador visual de nível com dois dígitos, inclusive no nível zero. */
export function formatProficiencyLevel(level: number): string {
  return `Nível ${String(level).padStart(2, '0')}`;
}

/** Exibe apenas a porcentagem concluída dentro do nível atual. */
export function formatProficiencyProgress(progress: ProficiencyProgressDisplay): string {
  if (progress.isMaxLevel) return 'Nível máximo';
  const ratio = Number.isFinite(progress.progressRatio)
    ? Math.min(1, Math.max(0, progress.progressRatio))
    : 0;
  // Não mostra 100% antes de a progressão realmente alcançar o próximo nível.
  const percentage = Math.min(99.99, Math.floor(ratio * 10_000) / 100);
  return `${percentage.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}
