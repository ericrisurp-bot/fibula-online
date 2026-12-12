import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  appType: 'spa',
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Vite não iniciou.');
const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + address.port + '/tools/audio-level-test.mjs', { waitUntil: 'domcontentloaded' });
  const results = await page.evaluate(async () => {
    const { audioManager } = await import('/src/audio/audioManager.ts');
    const {
      playWarriorAttack, playArcherAttack, playDruidAttack,
      playMageAttack, playMageExplosiveAttack, playMageExplosion,
    } = await import('/src/audio/combatSounds.ts');
    const { SOUND_LEVELS } = await import('/src/audio/soundLevels.ts');
    const { playOrbHeal, playOrbXp, resetOrbXpSoundState } = await import('/src/audio/orbSounds.ts');

    const sampleRate = 48000;
    const renderSeconds = 1.25;
    const renderLength = Math.ceil(sampleRate * renderSeconds);
    const setSeed = seed => {
      let state = seed >>> 0;
      Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    };
    const fftLowRatio = (samples, cutoffHz) => {
      let size = 1;
      while (size < samples.length) size *= 2;
      const real = new Float64Array(size);
      const imag = new Float64Array(size);
      for (let i = 0; i < samples.length; i++) real[i] = samples[i];
      for (let i = 1, j = 0; i < size; i++) {
        let bit = size >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
          const temp = real[i]; real[i] = real[j]; real[j] = temp;
        }
      }
      for (let length = 2; length <= size; length <<= 1) {
        const angle = -2 * Math.PI / length;
        const stepReal = Math.cos(angle);
        const stepImag = Math.sin(angle);
        for (let offset = 0; offset < size; offset += length) {
          let wr = 1;
          let wi = 0;
          for (let j = 0; j < length / 2; j++) {
            const even = offset + j;
            const odd = even + length / 2;
            const tr = wr * real[odd] - wi * imag[odd];
            const ti = wr * imag[odd] + wi * real[odd];
            real[odd] = real[even] - tr;
            imag[odd] = imag[even] - ti;
            real[even] += tr;
            imag[even] += ti;
            const nextWr = wr * stepReal - wi * stepImag;
            wi = wr * stepImag + wi * stepReal;
            wr = nextWr;
          }
        }
      }
      let total = 0;
      let low = 0;
      const maxBin = size / 2;
      const cutoffBin = Math.floor(cutoffHz * size / sampleRate);
      for (let bin = 1; bin <= maxBin; bin++) {
        const energy = real[bin] * real[bin] + imag[bin] * imag[bin];
        total += energy;
        if (bin <= cutoffBin) low += energy;
      }
      return total > 0 ? low / total : 0;
    };

    // O agendador de vozes é substituído somente neste teste: os nós continuam
    // sendo criados e renderizados pelo OfflineAudioContext real do Chromium.
    audioManager.createVoice = () => true;
    const cases = [
      { id: 'warrior', target: -10.9, play: playWarriorAttack },
      { id: 'archer', target: -6.8, play: playArcherAttack },
      { id: 'druid', target: -3.3, play: playDruidAttack },
      { id: 'mage', target: -6.8, play: playMageAttack },
      { id: 'mageExplosive', target: -5.5, play: playMageExplosiveAttack },
      { id: 'mageExplosion', target: -4.0, play: playMageExplosion },
      { id: 'orbHeal', target: SOUND_LEVELS.orbHeal.targetDb, play: (context, buses) => playOrbHeal(context, buses) },
      { id: 'orbXp', target: SOUND_LEVELS.orbXp.targetDb, play: (context, buses) => { resetOrbXpSoundState(); playOrbXp(context, buses); } },
    ];
    const report = {};
    for (let caseIndex = 0; caseIndex < cases.length; caseIndex++) {
      const sound = cases[caseIndex];
      const energyValues = [];
      const peaks = [];
      const bassRatios = [];
      const rms50ms = [];
      for (let iteration = 0; iteration < 12; iteration++) {
        await new Promise(resolve => setTimeout(resolve, 50));
        setSeed(0x51f15e + caseIndex * 1009 + iteration * 7919);
        const context = new OfflineAudioContext(1, renderLength, sampleRate);
        const sfxBus = context.createGain();
        const ambienceBus = context.createGain();
        sfxBus.connect(context.destination);
        ambienceBus.connect(context.destination);
        const noiseBuffer = context.createBuffer(1, sampleRate * 2, sampleRate);
        const noise = noiseBuffer.getChannelData(0);
        for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
        sound.play(context, { sfxBus, ambienceBus, noiseBuffer });
        const rendered = await context.startRendering();
        const samples = rendered.getChannelData(0);
        let energy = 0;
        let peak = 0;
        const windowSize = Math.round(sampleRate * 0.05);
        let windowEnergy = 0;
        for (let i = 0; i < windowSize; i++) windowEnergy += samples[i] * samples[i];
        let maxWindowRms = Math.sqrt(windowEnergy / windowSize);
        for (let start = 1; start + windowSize <= samples.length; start++) {
          windowEnergy += samples[start + windowSize - 1] ** 2 - samples[start - 1] ** 2;
          maxWindowRms = Math.max(maxWindowRms, Math.sqrt(Math.max(0, windowEnergy) / windowSize));
        }
        rms50ms.push(maxWindowRms);
        for (let i = 0; i < samples.length; i++) {
          const value = samples[i];
          energy += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        energyValues.push(energy);
        peaks.push(peak);
        if (sound.id === 'mageExplosion' || sound.id === 'mageExplosive' || sound.id === 'orbHeal') {
          bassRatios.push(fftLowRatio(samples, 120));
        }
      }
      const meanEnergy = energyValues.reduce((sum, value) => sum + value, 0) / energyValues.length;
      const energyDb = 10 * Math.log10(meanEnergy);
      report[sound.id] = {
        targetDb: sound.target,
        measuredDb: Number(energyDb.toFixed(3)),
        peak: Number(Math.max(...peaks).toFixed(5)),
        maxRms50msDb: Number((20 * Math.log10(Math.max(...rms50ms))).toFixed(3)),
        bassPercent: bassRatios.length
          ? Number((bassRatios.reduce((sum, value) => sum + value, 0) / bassRatios.length * 100).toFixed(2))
          : null,
        renders: energyValues.length,
      };
      if (Math.abs(energyDb - sound.target) > 1.5) {
        throw new Error(sound.id + ' fora da tolerância: alvo ' + sound.target + ' dB, medido ' + energyDb.toFixed(2) + ' dB.');
      }
      const peakLimit = sound.id === 'orbHeal' || sound.id === 'orbXp' ? 0.15 : 0.25;
      if (Math.max(...peaks) >= peakLimit) {
        throw new Error(sound.id + ' excedeu o pico máximo de ' + peakLimit + ': ' + Math.max(...peaks).toFixed(4));
      }
    }
    if (report.mageExplosion.bassPercent > 20) {
      throw new Error('Graves da explosão do Mago acima de 20%: ' + report.mageExplosion.bassPercent + '%');
    }
    if (report.mageExplosive.bassPercent > 15) {
      throw new Error('Graves do ataque explosivo acima de 15%: ' + report.mageExplosive.bassPercent + '%');
    }
    if (report.orbHeal.bassPercent > 10) {
      throw new Error('Graves do suspiro de cura acima de 10%: ' + report.orbHeal.bassPercent + '%');
    }
    if (!(report.orbHeal.maxRms50msDb > report.orbXp.maxRms50msDb)) {
      throw new Error('Hierarquia RMS 50 ms inválida: orbHeal deve superar orbXp.');
    }
    const attackIds = ['warrior', 'archer', 'mage', 'mageExplosive', 'mageExplosion'];
    for (const id of attackIds) {
      if (report.orbXp.maxRms50msDb < report[id].maxRms50msDb) {
        throw new Error('Hierarquia RMS 50 ms inválida: orbXp deve ser maior ou igual a ' + id + '.');
      }
    }
    if (report.orbXp.maxRms50msDb < report.druid.maxRms50msDb - 1) {
      throw new Error('Hierarquia RMS 50 ms inválida: orbXp pode ficar até 1 dB abaixo do Druida.');
    }
    if (report.mage.measuredDb - report.warrior.measuredDb > 6) {
      throw new Error('Mago normal está mais de 6 dB acima do Guerreiro.');
    }
    return { report, table: SOUND_LEVELS };
  });

  for (const [name, measured] of Object.entries(results.report)) {
    console.log(name + ': ' + measured.measuredDb + ' dB (alvo ' + measured.targetDb
      + '), RMS máx. 50 ms ' + measured.maxRms50msDb + ' dBFS, pico ' + measured.peak + ', graves ' + (measured.bassPercent ?? 'n/a') + '%');
  }
  console.log('audio-level-test: PASS — 12 renders determinísticos por som, níveis, graves e pico dentro dos limites, incluindo cura e XP.');
} finally {
  await browser.close();
  await server.close();
}
