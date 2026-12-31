import type { RaceEvent } from "../types";

// ============================================================================
// Pure Procedural Web Audio Synthesizer for BeastRush (Zero External MP3/WAV!)
//  - Continuous speed-reactive Wind Rush synth (pitch & volume scale with km/h)
//  - Crystalline Orb Chime, Golden Ring Harmonic Boost, Evolution Fanfare,
//    Jump Whoosh, Skill 1 Wind Dash, Ultimate Deep Sub-Bass Drop & Finish Fanfare!
// ============================================================================

export class BeastSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private muted: boolean;
  private volume: number;

  constructor(muted = false, volume = 0.72) {
    this.muted = muted;
    this.volume = volume;
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return;

    try {
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);

      // Synthesize looping filtered pink/white noise buffer for continuous speed wind rush
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + w * 0.04;
        b1 = 0.85 * b1 + w * 0.15;
        data[i] = (b0 + b1 + w * 0.25) * 0.55;
      }

      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuf;
      windSource.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.value = 340;
      windFilter.Q.value = 1.4;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.windFilter = windFilter;
      this.windGain = windGain;
      this.windSource = windSource;
    } catch {
      // Ignore Web Audio autoplay blocks until next gesture
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(
        this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  /** Smoothly modulates wind rush pitch & loudness according to current km/h! */
  public updateWind(speedKmh: number, activeRacing: boolean, ultActive: boolean): void {
    if (!this.ctx || !this.windFilter || !this.windGain) return;
    const now = this.ctx.currentTime;
    if (!activeRacing || this.muted) {
      this.windGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const norm = Math.max(0, Math.min(1, (speedKmh - 70) / 290));
    const targetFreq = 260 + norm * 1480 + (ultActive ? 420 : 0);
    const targetGain = 0.04 + norm * 0.16 + (ultActive ? 0.06 : 0);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playEvents(events: RaceEvent[]): void {
    if (!this.ctx || this.muted) return;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === "COUNTDOWN_TICK") {
        this.playTone(520, 500, 0.14, "triangle", 0.18);
      } else if (ev.type === "RACE_START") {
        this.playTone(784, 1046, 0.28, "triangle", 0.25);
        this.playTone(523, 784, 0.28, "sine", 0.16, 0.04);
      } else if (ev.type === "ORB_COLLECT" && ev.racerIndex === 0) {
        this.playTone(740, 1180, 0.12, "sine", 0.16);
        this.playTone(1110, 1480, 0.1, "triangle", 0.09, 0.03);
      } else if (ev.type === "RING_BOOST" && ev.racerIndex === 0) {
        this.playTone(587, 880, 0.16, "triangle", 0.22);
        this.playTone(880, 1318, 0.22, "sine", 0.2, 0.05);
        this.playTone(1174, 1760, 0.24, "sine", 0.14, 0.1);
      } else if (ev.type === "JUMP" && ev.racerIndex === 0) {
        this.playTone(ev.isRampBoost ? 240 : 210, ev.isRampBoost ? 680 : 520, 0.2, "sine", 0.18);
      } else if (ev.type === "SKILL_DASH" && ev.racerIndex === 0) {
        this.playTone(280, 920, 0.24, "sawtooth", 0.13);
        this.playTone(520, 1240, 0.2, "triangle", 0.14, 0.03);
      } else if (ev.type === "EVOLVE" && ev.racerIndex === 0) {
        // Ascending spirit evolution triad
        this.playTone(440, 660, 0.28, "triangle", 0.22, 0);
        this.playTone(554, 880, 0.32, "triangle", 0.2, 0.09);
        this.playTone(659, 1318, 0.45, "sine", 0.24, 0.18);
      } else if (ev.type === "ULT_WINDUP" && ev.racerIndex === 0) {
        // Rising energy coil tension
        this.playTone(140, 560, 0.42, "sawtooth", 0.16);
        this.playTone(280, 1120, 0.42, "sine", 0.15);
      } else if (ev.type === "ULT_BURST" && ev.racerIndex === 0) {
        // Deep bass shockwave boom + high electric shimmer!
        this.playTone(150, 38, 0.58, "sawtooth", 0.32);
        this.playTone(95, 32, 0.64, "sine", 0.36);
        this.playTone(880, 1760, 0.35, "triangle", 0.18, 0.04);
      } else if (ev.type === "OBSTACLE_SMASH" && ev.racerIndex === 0) {
        this.playTone(180, 52, 0.2, "square", 0.22);
      } else if (ev.type === "OBSTACLE_HIT" && ev.racerIndex === 0) {
        this.playTone(150, 62, 0.22, "sawtooth", 0.22);
      } else if (ev.type === "CHASM_RECOVER" && ev.racerIndex === 0) {
        this.playTone(320, 640, 0.22, "sine", 0.16);
      } else if (ev.type === "FINISH" && ev.racerIndex === 0) {
        const notes = [523, 659, 784, 1046];
        for (let n = 0; n < notes.length; n++) {
          this.playTone(notes[n], notes[n] * 1.02, 0.32, "triangle", 0.22, n * 0.1);
        }
      }
    }
  }

  public dispose(): void {
    try {
      this.windSource?.stop();
      this.windSource?.disconnect();
    } catch {
      // ignore
    }
    if (this.ctx) {
      void this.ctx.close();
    }
    this.ctx = null;
    this.masterGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.windSource = null;
  }
}
