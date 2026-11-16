const clamp = (value, low, high) => Math.max(low, Math.min(high, Number.isFinite(value) ? value : low));
const MASTER_LEVEL = 0.68;
const SCENES = [
  // Projection house: projector motor, warm room resonance, intermittent film hiss.
  {root: 43.654, room: 330, roomGain: 0.052, air: 2200, airGain: 0.009, machine: 47.5, machineGain: 0.022, pulse: 9.6, depth: 0.003},
  // Sunken ward: pump hum and the broad, soft sound of water in a tiled space.
  {root: 36.708, room: 580, roomGain: 0.065, air: 1300, airGain: 0.027, machine: 49.8, machineGain: 0.031, pulse: 0.82, depth: 0.009},
  // Broadcast tower: wind and a wavering carrier behind the radio static.
  {root: 46.249, room: 440, roomGain: 0.082, air: 1700, airGain: 0.043, machine: 211, machineGain: 0.008, pulse: 0.19, depth: 0.002}
];

/** Original procedural audio. Gameplay owns event timing; this class has no timers. */
export class Soundtrack {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.started = false;
    this.scene = 0;
    this.take = 0;
    this.danger = 0;
    this.nodes = [];
    this.voices = new Set();
    this._persistent = [];
    this._lastDanger = -1;
    this._lastPan = 0;
    this._foot = 0;
  }

  async start() {
    try {
      if (!this.context || this.context.state === "closed") {
        if (this.context) this.dispose();
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        this.context = new Audio();
        const c = this.context;
        this.master = this._track(c.createGain());
        this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
        const compressor = this._track(c.createDynamicsCompressor());
        compressor.threshold.value = -18;
        compressor.knee.value = 16;
        compressor.ratio.value = 3.5;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.22;
        this.master.connect(compressor).connect(c.destination);
        this.ambient = this._track(c.createGain());
        this.ambient.gain.value = 0.46;
        this.ambient.connect(this.master);
        this.effects = this._track(c.createGain());
        this.effects.gain.value = 0.85;
        this.effects.connect(this.master);
        this.threat = this._track(c.createGain());
        this.threat.gain.value = 0;
        this.threatPan = this._panner();
        if (this.threatPan) {
          this._track(this.threatPan);
          this.threat.connect(this.threatPan).connect(this.master);
        } else this.threat.connect(this.master);
        this.buffers = {white: this._noiseBuffer(false), brown: this._noiseBuffer(true)};
        this.createAmbience();
        this.started = true;
        this._retune();
        this._lastDanger = -1;
        const pan = this._lastPan;
        this._lastPan = 2;
        this.setDanger(this.danger, pan);
      }
      if (this.context.state !== "running") await this.context.resume();
    } catch {
      // Missing/blocked audio must never prevent the game from starting.
      if (!this.started) this.dispose();
    }
  }

  _track(node) {
    this._persistent.push(node);
    return node;
  }

  _target(parameter, value, speed = 0.3) {
    if (!parameter || !this.context || this.context.state === "closed") return;
    parameter.setTargetAtTime(value, this.context.currentTime, speed);
  }

  _panner(pan = 0) {
    if (!this.context.createStereoPanner) return null;
    const panner = this.context.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    return panner;
  }

  _noiseBuffer(brown) {
    const c = this.context;
    const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * 4), c.sampleRate);
    const channel = buffer.getChannelData(0);
    const edge = Math.ceil(c.sampleRate * 0.02);
    let previous = 0;
    for (let i = 0; i < channel.length; i++) {
      const random = Math.random() * 2 - 1;
      previous = (previous + random * 0.025) / 1.025;
      const sample = brown ? previous * 3.2 : random;
      // A tapered seam keeps low-frequency looping noise from clicking.
      const taper = brown ? Math.min(1, i / edge, (channel.length - 1 - i) / edge) : 1;
      channel[i] = sample * taper;
    }
    return buffer;
  }

  _drone(frequency, volume, type, bus = this.ambient) {
    const c = this.context;
    const oscillator = this._track(c.createOscillator());
    const gain = this._track(c.createGain());
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = volume;
    oscillator.connect(gain).connect(bus);
    oscillator.start();
    return {oscillator, gain, frequency};
  }

  _loopNoise(kind, frequency, volume, type, bus = this.ambient) {
    const c = this.context;
    const source = this._track(c.createBufferSource());
    const filter = this._track(c.createBiquadFilter());
    const gain = this._track(c.createGain());
    source.buffer = this.buffers[kind];
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.5;
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(bus);
    source.start();
    return {source, filter, gain};
  }

  createAmbience() {
    this.nodes = [
      this._drone(43.654, 0.085, "sine"),
      this._drone(65.481, 0.019, "triangle"),
      this._drone(87.308, 0.016, "sine"),
      this._drone(130.962, 0.009, "sine")
    ];
    this.nodes[1].oscillator.detune.value = -5;
    this.nodes[3].oscillator.detune.value = 6;
    this.room = this._loopNoise("brown", 330, 0.052, "lowpass");
    this.air = this._loopNoise("white", 2200, 0.009, "bandpass");
    this.machine = this._drone(47.5, 0.022, "triangle");
    this.pulse = this._drone(9.6, 0.003, "sine", this.machine.gain.gain);
    // This slow drift gives wind/static movement without scheduling random events.
    this.wind = this._drone(0.13, 260, "sine", this.air.filter.frequency);
    this.tension = [
      this._drone(46.249, 0.2, "sine", this.threat),
      this._drone(57.1, 0.055, "triangle", this.threat),
      this._drone(173.6, 0.013, "sine", this.threat)
    ];
    this.tension[1].oscillator.detune.value = -8;
    this.threatNoise = this._loopNoise("brown", 1450, 0.14, "bandpass", this.threat);
  }

  _retune() {
    if (!this.context || !this.started) return;
    const profile = SCENES[this.scene];
    const ratio = [1, 1.059463, 0.943874][this.take];
    [1, 1.5, 2, 3].forEach((multiple, i) => {
      this._target(this.nodes[i].oscillator.frequency, profile.root * multiple * ratio, 0.6);
    });
    this._target(this.room.filter.frequency, profile.room * [1, 0.65, 1.3][this.take]);
    this._target(this.room.gain.gain, profile.roomGain);
    this._target(this.air.filter.frequency, profile.air * [1, 0.8, 1.18][this.take]);
    this._target(this.air.gain.gain, profile.airGain * [1, 0.76, 1.2][this.take]);
    this._target(this.machine.oscillator.frequency, profile.machine);
    this._target(this.machine.gain.gain, profile.machineGain);
    this._target(this.pulse.oscillator.frequency, profile.pulse);
    this._target(this.pulse.gain.gain, profile.depth);
    this._target(this.wind.oscillator.frequency, [0.13, 0.19, 0.09][this.scene]);
    this._target(this.wind.gain.gain, [150, 210, 480][this.scene]);
  }

  setMuted(value) {
    this.muted = Boolean(value);
    this._target(this.master?.gain, this.muted ? 0 : MASTER_LEVEL, 0.025);
    if (this.muted) this._clearVoices();
  }

  setScene(scene) {
    const index = typeof scene === "object" ? ["cinema", "ward", "tower"].indexOf(scene?.location) : Number(scene);
    this.scene = Math.round(clamp(index, 0, 2));
    this.setDanger(0, 0);
    this._retune();
  }

  setTake(take) {
    this.take = Math.round(clamp(Number(take), 0, 2));
    this._retune();
  }

  setDanger(danger, pan = 0) {
    this.danger = clamp(Number(danger), 0, 1);
    const direction = clamp(Number(pan), -1, 1);
    if (Math.abs(this.danger - this._lastDanger) > 0.015 || (this.danger === 0 && this._lastDanger !== 0)) {
      this._lastDanger = this.danger;
      this._target(this.threat?.gain, this.danger * 0.24, this.danger ? 0.18 : 0.055);
      // Duck the room slightly so approaching footsteps remain legible.
      this._target(this.ambient?.gain, 0.46 - this.danger * 0.13, 0.2);
      this._target(this.tension?.[2].oscillator.frequency, 173.6 + this.danger * 29, 0.2);
    }
    if (Math.abs(direction - this._lastPan) > 0.02 || direction === 0) {
      this._lastPan = direction;
      this._target(this.threatPan?.pan, direction * 0.55, 0.15);
    }
  }

  _ready() {
    return this.started && !this.muted && this.context?.state === "running" && this.voices.size < 48;
  }

  _voice(source, chain, time, duration, offset) {
    const voice = {source, chain};
    this.voices.add(voice);
    const clean = () => {
      this.voices.delete(voice);
      for (const node of [source, ...chain]) {
        try { node.disconnect(); } catch {}
      }
    };
    source.onended = clean;
    try {
      if (offset === undefined) source.start(time);
      else source.start(time, offset);
      source.stop(time + duration + 0.025);
    } catch { clean(); }
  }

  _tone(frequency, duration, volume, {type = "sine", delay = 0, pan = 0, end = frequency, attack = 0.006} = {}) {
    if (!this._ready() || volume <= 0) return;
    const c = this.context;
    const t = c.currentTime + clamp(delay, 0, 3);
    const length = clamp(duration, 0.025, 4);
    const oscillator = c.createOscillator();
    const gain = c.createGain();
    const panner = this._panner(pan);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(clamp(frequency, 20, 12000), t);
    oscillator.frequency.exponentialRampToValueAtTime(clamp(end, 20, 12000), t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(clamp(volume, 0.0001, 0.6), t + Math.min(attack, length * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    oscillator.connect(gain);
    if (panner) gain.connect(panner).connect(this.effects);
    else gain.connect(this.effects);
    this._voice(oscillator, panner ? [gain, panner] : [gain], t, length);
  }

  _noise(duration, volume, {kind = "white", frequency = 900, type = "lowpass", q = 0.5, delay = 0, pan = 0, attack = 0.005} = {}) {
    if (!this._ready() || volume <= 0) return;
    const c = this.context;
    const t = c.currentTime + clamp(delay, 0, 3);
    const length = clamp(duration, 0.025, 1.5);
    const source = c.createBufferSource();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    const panner = this._panner(pan);
    source.buffer = this.buffers[kind] || this.buffers.white;
    filter.type = type;
    filter.frequency.value = clamp(frequency, 40, 10000);
    filter.Q.value = clamp(q, 0.1, 8);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(clamp(volume, 0.0001, 0.6), t + Math.min(attack, length * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter).connect(gain);
    if (panner) gain.connect(panner).connect(this.effects);
    else gain.connect(this.effects);
    this._voice(source, panner ? [filter, gain, panner] : [filter, gain], t, length, Math.random() * 2);
  }

  tone(frequency, duration = 0.18, volume = 0.15, type = "sine", delay = 0) {
    this._tone(frequency, duration, volume, {type, delay});
  }

  keep() {
    this._noise(0.055, 0.08, {frequency: 1200, type: "bandpass"});
    [293.665, 440, 587.33].forEach((frequency, i) => this._tone(frequency, 0.45, 0.09, {delay: i * 0.055}));
  }

  cut() {
    this._noise(0.065, 0.17, {frequency: 1700, type: "bandpass"});
    this._tone(145, 0.08, 0.16, {type: "triangle", end: 48});
    this._noise(0.27, 0.038, {kind: "brown", frequency: 700, delay: 0.04});
    this._tone(659.255, 0.3, 0.025, {delay: 0.13, end: 622.254});
  }

  click() {
    this._noise(0.025, 0.04, {frequency: 2200, type: "highpass"});
    this._tone(160, 0.035, 0.04, {type: "triangle", end: 95});
  }

  solve() {
    this.click();
    [220, 329.628, 440].forEach((frequency, i) => this._tone(frequency, 0.6, 0.085, {delay: 0.1 + i * 0.11}));
    this._noise(0.5, 0.035, {kind: "brown", frequency: 420, delay: 0.12, attack: 0.1});
  }

  paper() {
    this._noise(0.17, 0.043, {frequency: 2600, type: "bandpass", attack: 0.018});
    this._noise(0.12, 0.032, {frequency: 3500, type: "bandpass", delay: 0.13, pan: 0.1});
  }

  hide() {
    this._noise(0.29, 0.044, {kind: "brown", frequency: 700, type: "bandpass", attack: 0.04});
    this._tone(310, 0.32, 0.026, {type: "triangle", end: 135, attack: 0.035});
    this._tone(105, 0.06, 0.07, {delay: 0.26, end: 60});
  }

  step(crouched = false) {
    const quiet = crouched ? 0.28 : 1;
    const variation = 0.94 + Math.random() * 0.12;
    const pan = (++this._foot % 2 ? -0.065 : 0.065);
    if (this.scene === 0) {
      this._tone(98 * variation, 0.1, 0.095 * quiet, {type: "triangle", end: 44, pan});
      this._noise(0.08, 0.1 * quiet, {kind: "brown", frequency: 650, type: "bandpass", pan});
    } else if (this.scene === 1) {
      this._tone(75 * variation, 0.12, 0.1 * quiet, {end: 39, pan});
      this._noise(0.14, 0.078 * quiet, {frequency: 1400, type: "bandpass", pan});
      this._noise(0.22, 0.027 * quiet, {frequency: 850, delay: 0.035, pan});
    } else {
      this._tone(133 * variation, 0.11, 0.095 * quiet, {type: "triangle", end: 78, pan});
      this._tone(320 * variation, 0.23, 0.022 * quiet, {pan});
      this._noise(0.07, 0.063 * quiet, {frequency: 1200, type: "highpass", pan});
    }
  }

  footstep(crouched = false) { this.step(crouched); }

  hunterStep(pan = 0, proximity = 0.5) {
    const volume = clamp(Number(proximity), 0, 1);
    this._tone(59, 0.2, 0.23 * volume, {end: 25, pan});
    this._noise(0.2, 0.18 * volume, {kind: "brown", frequency: 360, pan});
    this._noise(0.24, 0.055 * volume, {frequency: this.scene === 1 ? 900 : 650, type: "bandpass", delay: 0.035, pan});
  }

  heartbeat(danger = this.danger) {
    const strength = clamp(Number(danger), 0, 1);
    if (strength <= 0.3) return;
    const volume = 0.075 + strength * 0.09;
    this._tone(61, 0.13, volume, {end: 34});
    this._tone(52, 0.12, volume * 0.7, {end: 29, delay: 0.14});
  }

  jump() {
    this._noise(0.13, 0.042, {frequency: 1000, type: "bandpass", attack: 0.025});
    this._tone(67, 0.11, 0.045, {end: 88});
  }

  land(impact = 5) {
    const strength = 0.35 + clamp(Number(impact) / 10, 0, 1) * 0.65;
    this._tone(83, 0.16, 0.18 * strength, {end: 33});
    this._noise(0.17, 0.12 * strength, {kind: "brown", frequency: this.scene === 2 ? 1100 : 650, type: "bandpass"});
    if (this.scene === 1) this._noise(0.25, 0.045 * strength, {frequency: 1000, delay: 0.035});
  }

  deny() {
    this._tone(196, 0.18, 0.065);
    this._tone(174.614, 0.18, 0.05, {delay: 0.07});
  }

  caught() {
    this.setDanger(0, 0);
    this._noise(0.32, 0.16, {frequency: 1200, type: "bandpass", attack: 0.015});
    this._tone(92.499, 0.75, 0.17, {type: "triangle", end: 46.249});
    this._tone(98, 0.64, 0.11, {end: 51.913, delay: 0.04});
    this._tone(277.183, 0.43, 0.03, {delay: 0.025, end: 207.652});
  }

  complete(final = false) {
    this.setDanger(0, 0);
    const notes = final ? [261.626, 329.628, 392, 523.251, 659.255] : [261.626, 392, 523.251];
    notes.forEach((frequency, i) => this._tone(frequency, final ? 2.3 : 1.2, 0.11, {delay: i * 0.12, attack: 0.02}));
  }

  _clearVoices() {
    for (const voice of this.voices) {
      try { voice.source.stop(); } catch {}
      for (const node of [voice.source, ...voice.chain]) {
        try { node.disconnect(); } catch {}
      }
    }
    this.voices.clear();
  }

  dispose() {
    this._clearVoices();
    for (const node of this._persistent) {
      try { node.stop?.(); } catch {}
      try { node.disconnect(); } catch {}
    }
    this._persistent = [];
    this.nodes = [];
    this.buffers = null;
    const context = this.context;
    this.context = null;
    this.master = null;
    this.ambient = null;
    this.effects = null;
    this.threat = null;
    this.threatPan = null;
    this.tension = null;
    this.started = false;
    this.danger = 0;
    this._lastDanger = -1;
    if (context && context.state !== "closed") {
      try { Promise.resolve(context.close()).catch(() => {}); } catch {}
    }
  }
}
