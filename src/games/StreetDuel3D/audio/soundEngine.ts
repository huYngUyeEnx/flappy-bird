import { CombatEvent } from "../types";

const MUTE_STORAGE_KEY = "street_duel_3d_muted";

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function readStoredMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveStoredMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

/**
 * Synthesizes crisp fighting-game sound effects using Web Audio API.
 * Zero external audio files required (zero CORS/404 risk).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;

  constructor() {
    this.muted = readStoredMuted();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    saveStoredMuted(muted);
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
    }
    return this.muted;
  }

  /** Safely initializes and unlocks AudioContext on the first user gesture */
  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {
        // Browser may still require direct gesture
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.8);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(freqStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      startTime + duration
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  public whoosh(heavy = false): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playFilteredNoise(
      ctx,
      now,
      heavy ? 0.16 : 0.1,
      "bandpass",
      heavy ? 620 : 1200,
      heavy ? 180 : 380,
      heavy ? 1.8 : 2.2,
      heavy ? 0.24 : 0.15
    );
  }

  public dash(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, now, 0.12, "bandpass", 420, 1500, 1.5, 0.18);
  }

  public lightHit(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    this.playFilteredNoise(ctx, now, 0.075, "highpass", 1100, 500, 1.0, 0.22);
  }

  public heavyHit(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep sub punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.2);

    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.23);

    // Mid crunch body
    const crunch = ctx.createOscillator();
    const crunchGain = ctx.createGain();
    crunch.type = "sawtooth";
    crunch.frequency.setValueAtTime(220, now);
    crunch.frequency.exponentialRampToValueAtTime(65, now + 0.11);

    crunchGain.gain.setValueAtTime(0.18, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    crunch.connect(crunchGain);
    crunchGain.connect(ctx.destination);
    crunch.start(now);
    crunch.stop(now + 0.13);

    this.playFilteredNoise(ctx, now, 0.14, "bandpass", 950, 220, 0.8, 0.3);
  }

  public block(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(650, now);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    this.playFilteredNoise(ctx, now, 0.06, "lowpass", 800, 300, 1.0, 0.16);
  }

  public parry(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Bright resonant metallic clang (3 harmonic partials)
    const freqs = [1280, 1980, 2940];
    const gains = [0.24, 0.16, 0.1];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.98, now + 0.42);

      g.gain.setValueAtTime(gains[idx], now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.44);
    });

    // Crisp transient ping
    this.playFilteredNoise(ctx, now, 0.045, "highpass", 2800, 1800, 1.5, 0.24);
  }

  public guardBreak(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Shattering shield drop
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.34);

    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    // Glassy crackle bursts
    this.playFilteredNoise(ctx, now, 0.14, "highpass", 2200, 900, 1.2, 0.3);
    this.playFilteredNoise(
      ctx,
      now + 0.06,
      0.18,
      "bandpass",
      3200,
      1400,
      2.2,
      0.22
    );
  }

  public counter(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sharp counter accent chime layered with impact
    this.heavyHit();

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);

    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public special(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rising energy surge
    const surge = ctx.createOscillator();
    const surgeGain = ctx.createGain();
    surge.type = "sawtooth";
    surge.frequency.setValueAtTime(160, now);
    surge.frequency.exponentialRampToValueAtTime(720, now + 0.24);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1600, now);

    surgeGain.gain.setValueAtTime(0.24, now);
    surgeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    surge.connect(filter);
    filter.connect(surgeGain);
    surgeGain.connect(ctx.destination);
    surge.start(now);
    surge.stop(now + 0.32);

    // Sub boom detonation
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(120, now + 0.05);
    boom.frequency.exponentialRampToValueAtTime(28, now + 0.45);

    boomGain.gain.setValueAtTime(0.45, now + 0.05);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(now + 0.05);
    boom.stop(now + 0.5);

    this.playFilteredNoise(ctx, now, 0.32, "bandpass", 1400, 260, 0.9, 0.28);
  }

  public roundBell(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const strikeBell = (offset: number) => {
      const partials = [784, 1595, 2380];
      const amps = [0.22, 0.12, 0.07];
      partials.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + offset);

        g.gain.setValueAtTime(amps[i], now + offset);
        g.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.55);

        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.58);
      });
    };

    strikeBell(0);
    strikeBell(0.22);
  }

  public ko(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const boom = ctx.createOscillator();
    const gain = ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(105, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.65);

    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    boom.connect(gain);
    gain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.7);

    this.playFilteredNoise(ctx, now, 0.45, "lowpass", 900, 120, 0.7, 0.34);
  }

  public playEvents(events: CombatEvent[]): void {
    const hasCounter = events.some((e) => e.type === "COUNTER_HIT");
    let playedImpact = false;

    for (const ev of events) {
      switch (ev.type) {
        case "SWING":
          this.whoosh(ev.move !== "LIGHT_PUNCH");
          break;
        case "DASH_START":
          this.dash();
          break;
        case "HIT":
          if (!hasCounter && !playedImpact) {
            if (ev.heavy) this.heavyHit();
            else this.lightHit();
            playedImpact = true;
          }
          break;
        case "COMBO_HIT":
          if (!hasCounter && !playedImpact) {
            if (ev.heavy) this.heavyHit();
            else this.lightHit();
            playedImpact = true;
          }
          break;
        case "COUNTER_HIT":
          if (!playedImpact) {
            this.counter();
            playedImpact = true;
          }
          break;
        case "BLOCKED":
          this.block();
          break;
        case "PARRY":
          this.parry();
          break;
        case "GUARD_BREAK":
          this.guardBreak();
          break;
        case "SPECIAL_ACTIVATE":
          this.special();
          break;
        case "ROUND_START":
          this.roundBell();
          break;
        case "KO":
          this.ko();
          break;
        default:
          break;
      }
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore already-closed context errors
      });
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }
}
