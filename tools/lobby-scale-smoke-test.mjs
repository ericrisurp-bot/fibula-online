import assert from 'node:assert/strict';
import { computeLobbyScale } from '../src/ui/lobbyScale.ts';

const touch = true;
const desktop = false;
const check = (name, input, expected) => {
  assert.equal(computeLobbyScale(input), expected, name);
};

check('celular normal 412x915 permanece idêntico', { cssW: 412, cssH: 915, dpr: 2, pointerCoarse: touch }, 1);
check('fronteira 480 permanece sem escala', { cssW: 480, cssH: 900, dpr: 2, pointerCoarse: touch }, 1);
check('481 inicia a escala', { cssW: 481, cssH: 915, dpr: 2, pointerCoarse: touch }, 1.17);
check('900 aplica o teto', { cssW: 900, cssH: 1600, dpr: 2, pointerCoarse: touch }, 1.5);
check('901 permanece sem escala', { cssW: 901, cssH: 1600, dpr: 2, pointerCoarse: touch }, 1);
check('DPI reduzido 540x1200 DPR 2', { cssW: 540, cssH: 1200, dpr: 2, pointerCoarse: touch }, 1.31);
check('DPI reduzido 600x1330 DPR 1.8', { cssW: 600, cssH: 1330, dpr: 1.8, pointerCoarse: touch }, 1.46);
check('DPI reduzido 720x1600 DPR 1.5 atinge o teto', { cssW: 720, cssH: 1600, dpr: 1.5, pointerCoarse: touch }, 1.5);
check('DPI reduzido 800x1780 DPR 1.35 atinge o teto', { cssW: 800, cssH: 1780, dpr: 1.35, pointerCoarse: touch }, 1.5);
// 1080x2400 DPR 1 é indistinguível de tablet grande em retrato; caso extremo aceito.
check('1080x2400 DPR 1 permanece sem escala', { cssW: 1080, cssH: 2400, dpr: 1, pointerCoarse: touch }, 1);
check('paisagem de celular normal permanece sem escala', { cssW: 915, cssH: 412, dpr: 2, pointerCoarse: touch }, 1);
check('paisagem com lado menor 540 recebe escala', { cssW: 1200, cssH: 540, dpr: 2, pointerCoarse: touch }, 1.31);
check('desktop com ponteiro fino permanece sem escala', { cssW: 540, cssH: 1200, dpr: 1, pointerCoarse: desktop }, 1);
check('largura zero é inválida', { cssW: 0, cssH: 915, dpr: 2, pointerCoarse: touch }, 1);
check('altura NaN é inválida', { cssW: 540, cssH: Number.NaN, dpr: 2, pointerCoarse: touch }, 1);
check('DPR zero é inválido', { cssW: 540, cssH: 1200, dpr: 0, pointerCoarse: touch }, 1);
check('DPR NaN é inválido', { cssW: 540, cssH: 1200, dpr: Number.NaN, pointerCoarse: touch }, 1);

console.log('lobby-scale-smoke-test: PASS — limites, DPR reduzido, paisagem, desktop e entradas inválidas.');
