export class Soundtrack {
  constructor() {
    this.context = null;
    this.muted = false;
    this.started = false;
    this.take = 0;
    this.nodes = [];
  }

  async start() {
    if (!this.context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      this.context = new Audio();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.23;
      this.master.connect(this.context.destination);
      this.ambient = this.context.createGain();
      this.ambient.gain.value = 0.17;
      this.ambient.connect(this.master);
      this.createAmbience();
      this.started = true;
    }
    try { await this.context.resume(); } catch {}
  }

  createAmbience() {
    const c = this.context;
    [65.406, 98, 130.813, 196].forEach((frequency, i) => {
      const oscillator = c.createOscillator();
      const gain = c.createGain();
      oscillator.type = i === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;
      oscillator.detune.value = i % 2 ? 4 : -3;
      gain.gain.value = i === 0 ? 0.25 : 0.035;
      oscillator.connect(gain).connect(this.ambient);
      oscillator.start();
      this.nodes.push({oscillator, gain, frequency});
    });
    const buffer = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const channel = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < channel.length; i++) {
      previous = (previous + (Math.random() * 2 - 1) * 0.025) / 1.025;
      channel[i] = previous * 3;
    }
    this.noise = c.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    this.filter = c.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 290;
    this.noiseGain = c.createGain();
    this.noiseGain.gain.value = 0.025;
    this.noise.connect(this.filter).connect(this.noiseGain).connect(this.master);
    this.noise.start();
  }

  setMuted(value) {
    this.muted = value;
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(value ? 0 : 0.23, this.context.currentTime, 0.08);
    }
  }

  setTake(take) {
    this.take = take;
    if (!this.context) return;
    const now = this.context.currentTime;
    const ratio = [1, 1.122462, 1.189207][take];
    this.nodes.forEach(node => node.oscillator.frequency.setTargetAtTime(node.frequency * ratio, now, 0.65));
    this.filter.frequency.setTargetAtTime([290, 780, 190][take], now, 0.3);
    this.noiseGain.gain.setTargetAtTime([0.025, 0.075, 0.012][take], now, 0.4);
  }

  tone(frequency, duration = 0.18, volume = 0.15, type = "sine", delay = 0) {
    if (!this.context) return;
    const c = this.context;
    const oscillator = c.createOscillator();
    const gain = c.createGain();
    const t = c.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(t);
    oscillator.stop(t + duration + 0.03);
    oscillator.onended = () => {oscillator.disconnect(); gain.disconnect();};
  }

  keep() {
    [392, 523.251, 783.991].forEach((f, i) => this.tone(f, 0.38, 0.15, "sine", i * 0.045));
  }

  cut() {
    this.tone(160, 0.045, 0.35, "square");
    this.tone(90, 0.07, 0.26, "triangle", 0.075);
    this.tone(659.255, 0.25, 0.07, "sine", 0.14);
  }

  step() {
    this.tone(this.take === 1 ? 95 : 125, 0.04, 0.028, "triangle");
  }

  deny() {
    this.tone(196, 0.15, 0.07);
    this.tone(174.614, 0.12, 0.05, "sine", 0.065);
  }

  complete(final = false) {
    const notes = final ? [261.626, 329.628, 392, 523.251, 659.255] : [261.626, 392, 523.251];
    notes.forEach((f, i) => this.tone(f, final ? 2.3 : 1.2, 0.18, "sine", i * 0.12));
  }
}
