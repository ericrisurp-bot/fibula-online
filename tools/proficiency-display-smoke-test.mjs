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
      `${progression.progressInLevel.toLocaleString('pt-BR')} / ${progression.requiredForNextLevel.toLocaleString('pt-BR')}`,
      `${item.key}: deve exibir progresso localizado dentro do nível`,
    );
    assert.match(displayed, /^\d[\d.]* \/ \d[\d.]*$/);
  }

  const zero = getProficiencyProgression('espada', 0);
  assert.equal(zero.level, 0);
  assert.equal(formatProficiencyLevel(zero.level), 'Nível 00');
  assert.equal(formatProficiencyProgress(zero), `0 / ${zero.requiredForNextLevel.toLocaleString('pt-BR')}`);

  const maximum = getProficiencyProgression('espada', 2_700_000);
  assert.equal(maximum.isMaxLevel, true);
  assert.equal(formatProficiencyProgress(maximum), 'Nível máximo');
  assert.equal(
    formatProficiencyProgress({ progressInLevel: 123, requiredForNextLevel: null, isMaxLevel: false }),
    'Nível máximo',
    'requisito nulo também deve ser tratado como nível máximo',
  );

  console.log('Player profile proficiency display: OK');
} finally {
  await server.close();
}
