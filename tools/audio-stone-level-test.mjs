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
  await page.goto('http://127.0.0.1:' + address.port + '/tools/audio-stone-level-test.mjs', {
    waitUntil: 'domcontentloaded',
  });
  const report = await page.evaluate(async () => {
    const { audioManager } = await import('/src/audio/audioManager.ts');
    const { playStoneGather, playStoneDone, stoneChips } = await import('/src/audio/gatherSounds.ts');

    const sampleRate = 48000;
    const renderLength = sampleRate * 1.25;
    const setSeed = seed => {
      let state = seed >>> 0;
      Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    };
    const makeBuses = context => {
      const sfxBus = context.createGain();
      const ambienceBus = context.createGain();
      sfxBus.connect(context.destination);
      ambienceBus.connect(context.destination);
      const noiseBuffer = context.createBuffer(1, sampleRate * 2, sampleRate);
      const noise = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
      return { sfxBus, ambienceBus, noiseBuffer };
    };

    // Mantém o grafo Web Audio real e conta cada fonte criada por cada efeito.
    let voiceCount = 0;
    audioManager.createVoice = source => {
      voiceCount++;
      return true;
    };

    const cases = [
      { id: 'pedra-golpe', targetDb: -5.8, play: playStoneGather, maxVoices: 3 },
      { id: 'pedra-quebrando', targetDb: -4.2, play: playStoneDone, maxVoices: 7 },
    ];
    const results = {};
    for (let caseIndex = 0; caseIndex < cases.length; caseIndex++) {
      const sound = cases[caseIndex];
      const energies = [];
      const peaks = [];
      let observedVoices = 0;
      for (let iteration = 0; iteration < 12; iteration++) {
        await new Promise(resolve => setTimeout(resolve, 50));
        setSeed(0x570e + caseIndex * 1009 + iteration * 7919);
        const context = new OfflineAudioContext(1, renderLength, sampleRate);
        voiceCount = 0;
        sound.play(context, makeBuses(context));
        observedVoices = Math.max(observedVoices, voiceCount);
        assert.ok(voiceCount <= sound.maxVoices,
          sound.id + ' criou ' + voiceCount + ' vozes; limite ' + sound.maxVoices + '.');
        const rendered = await context.startRendering();
        const samples = rendered.getChannelData(0);
        let energy = 0;
        let peak = 0;
        for (let i = 0; i < samples.length; i++) {
          const value = samples[i];
          energy += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        energies.push(energy);
        peaks.push(peak);
      }
      const meanEnergy = energies.reduce((sum, value) => sum + value, 0) / energies.length;
      const measuredDb = 10 * Math.log10(meanEnergy);
      results[sound.id] = {
        targetDb: sound.targetDb,
        measuredDb: Number(measuredDb.toFixed(3)),
        peak: Number(Math.max(...peaks).toFixed(5)),
        voices: observedVoices,
        renders: energies.length,
      };
      if (Math.abs(measuredDb - sound.targetDb) > 1.5) {
        throw new Error(sound.id + ' fora da tolerância: alvo ' + sound.targetDb
          + ' dB, medido ' + measuredDb.toFixed(2) + ' dB.');
      }
    }

    if (results['pedra-quebrando'].peak >= 0.09) {
      throw new Error('Pico da pedra quebrando deve ser < 0,09; medido '
        + results['pedra-quebrando'].peak + '.');
    }

    // Renderiza apenas as lascas para verificar o trecho anterior ao primeiro
    // impacto: o tink principal de playStoneDone é intencional e não entra aqui.
    setSeed(0x51a5ca1);
    const silenceContext = new OfflineAudioContext(1, renderLength, sampleRate);
    const silenceBuses = makeBuses(silenceContext);
    const chipStart = 0.05;
    stoneChips(silenceContext, silenceBuses, chipStart, 1800, 1, 1, 1);
    const silenceRender = await silenceContext.startRendering();
    const silenceSamples = silenceRender.getChannelData(0);
    const firstSample = Math.floor(chipStart * sampleRate);
    const beforeImpactEnd = firstSample + Math.floor(0.03 * sampleRate);
    let preImpactPeak = 0;
    for (let i = firstSample; i < beforeImpactEnd; i++) {
      preImpactPeak = Math.max(preImpactPeak, Math.abs(silenceSamples[i]));
    }
    if (preImpactPeak > 0.02) {
      throw new Error('Lascas produziram estalo antes do primeiro impacto: pico '
        + preImpactPeak.toFixed(5) + ' nos primeiros 30 ms.');
    }
    return { results, preImpactPeak: Number(preImpactPeak.toFixed(6)) };
  });

  for (const [name, measured] of Object.entries(report.results)) {
    console.log(name + ': ' + measured.measuredDb + ' dB (alvo ' + measured.targetDb
      + '), pico ' + measured.peak + ', vozes ' + measured.voices
      + ', renders ' + measured.renders);
  }
  console.log('pedra antes do primeiro impacto: pico ' + report.preImpactPeak + ' (limite 0,02)');
  console.log('audio-stone-level-test: PASS — níveis, pico, orçamento de vozes e silêncio inicial.');
} finally {
  await browser.close();
  await server.close();
}
