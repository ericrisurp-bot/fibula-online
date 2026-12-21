import assert from 'node:assert/strict';
import { createServer } from 'vite';

class FakeParam {
  value = 0;
  setValueAtTime(value) { this.value = value; }
  linearRampToValueAtTime(value) { this.value = value; }
  exponentialRampToValueAtTime(value) { this.value = value; }
  cancelScheduledValues() {}
}

class FakeNode {
  constructor(type = 'node') {
    this.type = type;
    this.gain = new FakeParam();
    this.frequency = new FakeParam();
    this.Q = new FakeParam();
    this.playbackRate = new FakeParam();
    this.detune = new FakeParam();
    this.pan = new FakeParam();
    this.listeners = new Map();
  }
  connect() { return this; }
  disconnect() {}
  addEventListener(type, callback) {
    const callbacks = this.listeners.get(type) ?? [];
    callbacks.push(callback);
    this.listeners.set(type, callbacks);
  }
  start() {}
  stop(when) { this.stopAt = when; }
}

class FakeGainNode extends FakeNode {
  constructor() { super('gain'); }
}

class FakeAudioContext {
  static last;
  static rejectResume = false;
  constructor() {
    FakeAudioContext.last = this;
    this.state = 'suspended';
    this.sampleRate = 8000;
    this.currentTime = 1;
    this.destination = new FakeNode('destination');
    this.createdSources = 0;
    this.lastBufferSource = null;
    this.createdOscillators = 0;
    this.oscillators = [];
    this.filters = [];
  }
  async resume() {
    if (FakeAudioContext.rejectResume) throw new Error('gesture required');
    this.state = 'running';
  }
  async suspend() { this.state = 'suspended'; }
  createGain() { return new FakeGainNode(); }
  createDynamicsCompressor() { return new FakeNode('compressor'); }
  createBuffer(_channels, length) {
    return { duration: length / this.sampleRate, getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    this.createdSources++;
    this.lastBufferSource = new FakeNode('buffer-source');
    return this.lastBufferSource;
  }
  createBiquadFilter() {
    const node = new FakeNode('filter');
    this.filters.push(node);
    return node;
  }
  createOscillator() {
    this.createdOscillators++;
    const oscillator = new FakeNode('oscillator');
    this.oscillators.push(oscillator);
    return oscillator;
  }
  // Simula o fim natural das notas do acorde, liberando o orçamento de vozes de ambiente.
  endOscillators() {
    for (const oscillator of this.oscillators.splice(0)) for (const callback of oscillator.listeners.get('ended') ?? []) callback();
  }
  createStereoPanner() { return new FakeNode('panner'); }
  createDelay() { return new FakeNode('delay'); }
  createPeriodicWave() { return {}; }
}

globalThis.window = { AudioContext: FakeAudioContext, setTimeout, clearTimeout };
globalThis.GainNode = FakeGainNode;
globalThis.document = {
  hidden: false,
  addEventListener() {},
};
globalThis.localStorage = {
  getItem() { return null; },
  setItem() {},
};

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { audioManager } = await server.ssrLoadModule('/src/audio/audioManager.ts');
  const { audioDiagnostics } = await server.ssrLoadModule('/src/audio/diagnostics.ts');
  const { ambience } = await server.ssrLoadModule('/src/audio/ambience.ts');
  const { playStep } = await server.ssrLoadModule('/src/audio/stepSounds.ts');

  assert.equal(audioDiagnostics.enabled, false, 'Diagnóstico deve iniciar desligado.');
  const originalRecord = audioDiagnostics.record;
  const originalEntries = Object.entries;
  let diagnosticRecordCalls = 0;
  let entriesCalls = 0;
  audioDiagnostics.record = (...args) => {
    diagnosticRecordCalls++;
    return originalRecord.apply(audioDiagnostics, args);
  };
  Object.entries = (...args) => {
    entriesCalls++;
    return originalEntries(...args);
  };
  try {
    audioManager.play({ type: 'orbHeal' });
    audioManager.play({ type: 'orbXp' });
    audioManager.play({ type: 'gather', kind: 'wood', done: false });
    assert.equal(diagnosticRecordCalls, 0, 'play não deve chamar record com diagnóstico desligado.');
    assert.equal(entriesCalls, 0, 'play não deve montar a lista de vozes com diagnóstico desligado.');
  } finally {
    audioDiagnostics.record = originalRecord;
    Object.entries = originalEntries;
  }
  assert.doesNotThrow(() => audioManager.play({ type: 'orbHeal' }), 'audioManager.play deve manter seu comportamento com diagnóstico desligado.');
  assert.equal(audioDiagnostics.getRecent().length, 0, 'Nenhum evento pode ser registrado com diagnóstico desligado.');
  assert.equal(await audioManager.unlock(), true, 'O áudio deve confirmar quando o contexto foi liberado.');
  const context = FakeAudioContext.last;
  context.state = 'suspended';
  FakeAudioContext.rejectResume = true;
  assert.equal(await audioManager.unlock(), false, 'Falha de resume não pode ser tratada como áudio liberado.');
  FakeAudioContext.rejectResume = false;
  assert.equal(await audioManager.unlock(), true, 'Uma nova interação deve conseguir liberar o contexto.');

  audioManager.play({ type: 'dayNight', phase: 'night' });
  const sourcesBeforeNightActivation = context.createdSources;
  const oscillatorsBeforeNightActivation = context.createdOscillators;
  ambience.setActive(true);
  assert.equal(context.createdSources, sourcesBeforeNightActivation, 'A noite não deve iniciar fontes de coruja/ruído.');
  assert.equal(context.createdOscillators, oscillatorsBeforeNightActivation, 'A noite deve permanecer sem a antiga coruja sintetizada.');

  ambience.setActive(false);
  audioManager.play({ type: 'dayNight', phase: 'day' });
  ambience.setActive(true);
  const daytimeAmbienceSource = context.lastBufferSource;
  assert.ok(daytimeAmbienceSource, 'A ambiência diurna deve iniciar uma fonte de áudio.');
  const sourcesBeforeDusk = context.createdSources;
  const oscillatorsBeforeDusk = context.createdOscillators;
  audioManager.play({ type: 'dayNight', phase: 'dusk' });
  assert.equal(context.createdSources, sourcesBeforeDusk,
    'Dusk não pode iniciar novas fontes de vento.');
  assert.equal(context.createdOscillators, oscillatorsBeforeDusk,
    'Dusk não pode iniciar novas frases de pássaros.');
  assert.equal(daytimeAmbienceSource.stopAt, undefined,
    'Dusk deve deixar as notas e o vento já iniciados terminarem naturalmente.');
  context.endOscillators();
  audioManager.play({ type: 'dayNight', phase: 'day' });
  context.endOscillators();
  audioManager.play({ type: 'dayNight', phase: 'night' });
  context.endOscillators();
  audioManager.play({ type: 'dayNight', phase: 'day' });
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(daytimeAmbienceSource.stopAt, undefined,
    'A entrada em day deve cancelar o timer de parada de uma noite anterior.');
  audioManager.play({ type: 'dayNight', phase: 'night' });
  assert.equal(daytimeAmbienceSource.stopAt, undefined,
    'A noite não pode parar fontes antes de concluir a rampa de 0,4 s.');
  context.state = 'suspended';
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(daytimeAmbienceSource.stopAt, undefined,
    'Trocar de aba e suspender o contexto não pode disparar stop durante a rampa pausada.');
  context.state = 'running';
  ambience.resume();
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.ok(daytimeAmbienceSource.stopAt > context.currentTime + 0.04
    && daytimeAmbienceSource.stopAt <= context.currentTime + 0.11,
    'Após a rampa do master, as fontes devem receber apenas uma parada curta e suave.');

  const filtersBeforeStep = context.filters.length;
  playStep(context, {
    sfxBus: new FakeGainNode(),
    ambienceBus: new FakeGainNode(),
    noiseBuffer: context.createBuffer(1, 16000, context.sampleRate),
  }, 'left', false, 0, 0.35);

  const stepFilters = context.filters.slice(filtersBeforeStep);
  const lowpass = stepFilters.find((filter) => filter.type === 'lowpass');
  const peaking = stepFilters.find((filter) => filter.type === 'peaking');
  assert.ok(lowpass, 'A pisada deve manter o filtro passa-baixa.');
  assert.ok(peaking, 'A pisada deve manter o reforço de presença.');
  assert.ok(lowpass.frequency.value > peaking.frequency.value,
    'O passa-baixa não pode cortar a frequência reforçada pela equalização.');

  ambience.setActive(false);
  console.log('Áudio: desbloqueio, dusk sem corte, fade noturno e filtros das pisadas aprovados.');
} finally {
  await server.close();
}
