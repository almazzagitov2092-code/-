/**
 * Procedural Web Audio API Sound Engine.
 * Synthesizes heavy iron greatsword whooshes, metallic clangs, parry chimes,
 * hand cannon explosions, repeating crossbow clicks, demonic roars, and a dark synth drone.
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.droneGain = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);

      // Pre-generate 1.5s white noise buffer for clangs, blasts, and whooshes
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this._startAtmosphericDrone();
      this.unlocked = true;
    } catch {
      // Ignore if AudioContext blocked in headless browser
    }
  }

  _startAtmosphericDrone() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.08;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 160;
    filter.Q.value = 2.5;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(41.2, now); // Low E1 dark cathedral hum

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(61.74, now); // B1 dark fifth

    // Slow ominous LFO on filter frequency
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 55;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setPaused(paused) {
    if (this.droneGain && this.ctx) {
      this.droneGain.gain.setTargetAtTime(paused ? 0.02 : 0.08, this.ctx.currentTime, 0.08);
    }
  }

  _pitchJitter(base, spread = 0.08) {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  playSwordSwing(heavy = false) {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = heavy ? 0.34 : 0.22;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = heavy ? 2.4 : 3.2;
    const startFreq = this._pitchJitter(heavy ? 480 : 680);
    bp.frequency.setValueAtTime(startFreq, now);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 110 : 180, now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.55 : 0.36, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Heavy iron bass resonance for the Dragonslayer slab
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 115 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + dur);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(heavy ? 0.22 : 0.12, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playClangHit(heavy = false, blocked = false) {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Iconic raw iron "CLANG" harmonics
    const freqs = blocked ? [640, 1180, 1740] : heavy ? [220, 510, 920, 1480] : [310, 740, 1260];
    const dur = heavy ? 0.42 : 0.24;

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(this._pitchJitter(f, 0.06), now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + dur);

      const g = this.ctx.createGain();
      const amp = (heavy ? 0.16 : 0.1) / (idx + 1);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur * (1 - idx * 0.12));

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });

    // Sub-bass meaty impact thump
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(heavy ? 140 : 110, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(heavy ? 0.55 : 0.34, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.18);
  }

  playParryChime() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1320, 1760];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.015);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28 / (i + 1), now + i * 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.015);
      osc.stop(now + 0.55);
    });
  }

  playCannonBlast() {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Massive low-pass explosion burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.65);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.75);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.7, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.5);
  }

  playCrossbowShot() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(this._pitchJitter(820, 0.1), now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playKnifeThrow() {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  playDash() {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  playDemonicRoar(boss = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = boss ? 0.95 : 0.42;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(boss ? 95 : 155, now);
    osc.frequency.linearRampToValueAtTime(boss ? 62 : 95, now + dur * 0.5);
    osc.frequency.exponentialRampToValueAtTime(boss ? 34 : 52, now + dur);

    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    mod.frequency.value = boss ? 28 : 44;
    modGain.gain.value = boss ? 32 : 24;
    mod.connect(modGain);
    modGain.connect(osc.frequency);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = boss ? 460 : 620;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(boss ? 0.42 : 0.22, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    mod.start(now);
    osc.stop(now + dur + 0.02);
    mod.stop(now + dur + 0.02);
  }

  playBerserkActivate() {
    if (!this.ctx || this.muted) return;
    this.playDemonicRoar(true);
    this.playClangHit(true, false);
  }

  playPlayerHurt() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playPickup(isRage = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isRage ? 420 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(isRage ? 840 : 960, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }
}
