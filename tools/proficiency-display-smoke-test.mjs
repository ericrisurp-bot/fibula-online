import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { getProficiencyProgression } = await server.ssrLoadModule('/src/game/proficiencyLevels.ts');
  const { formatProficiencyLevel, formatProficiencyProgress } = await server.ssrLoadModule('/src/ui/proficiencyDisplay.ts');

  const cases = [
    { key: 'espada', total: 15559, baseline: { preservedLevel: 5, baselineCounter: 111 }, expectedLevel: 12 },
    { key: 'bastao_natureza', total: 16034, baseline: { preservedLevel: 17, baselineCounter: 648 }, expectedLevel: 20 },
    { key: 'golpes_recebidos', total: 14423, baseline: { preservedLevel: 14, baselineCounter: 115 }, expectedLevel: 18 },
    { key: 'machado_madeira', total: 10351, baseline: { preservedLevel: 18, baselineCounter: 437 }, expectedLevel: 19 },
  ];

  for (const item of cases) {
    const progression = getProficiencyProgression(item.key, item.total, item.baseline);
    assert.equal(progression.level, item.expectedLevel, `${item.key}: o nível preservado não pode mudar`);
    assert.equal(formatProficiencyLevel(progression.level), `Nível ${String(item.expectedLevel).padStart(2, '0')}`);
    assert.notEqual(progression.requiredForNextLevel, null, `${item.key}: deveria ter próximo nível`);
    const displayed = formatProficiencyProgress(progression);
    assert.equal(
      displayed,
      `${Math.min(99.99, Math.floor(progression.progressRatio * 10_000) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`,
      `${item.key}: deve exibir somente a porcentagem dentro do nível`,
    );
    assert.match(displayed, /^(?:0|[1-9]\\d?),\\d{2}%$/);
  }

  const zero = getProficiencyProgression('espada', 0);
  assert.equal(zero.level, 0);
  assert.equal(formatProficiencyLevel(zero.level), 'Nível 00');
  assert.equal(formatProficiencyProgress(zero), '0,00%');
  assert.equal(formatProficiencyProgress({ progressRatio: 0.1, isMaxLevel: false }), '10,00%');
  assert.equal(formatProficiencyProgress({ progressRatio: 0.1099, isMaxLevel: false }), '10,99%');
  assert.equal(formatProficiencyProgress({ progressRatio: 0.11, isMaxLevel: false }), '11,00%');
  assert.equal(formatProficiencyProgress({ progressRatio: 0.999999, isMaxLevel: false }), '99,99%');

  const maximum = getProficiencyProgression('espada', 2_700_000);
  assert.equal(maximum.isMaxLevel, true);
  assert.equal(formatProficiencyProgress(maximum), 'Nível máximo');
  assert.equal(
    formatProficiencyProgress({ progressRatio: 0.5, isMaxLevel: true }),
    'Nível máximo',
    'requisito nulo também deve ser tratado como nível máximo',
  );

  console.log('Player profile proficiency display: OK');
} finally {
  await server.close();
}
