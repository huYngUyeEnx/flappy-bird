const MUTE_KEY = "chess_sound_muted";

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function readMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors in private browsing
  }
}

/**
 * Synthesized Web Audio API sound effects for a wooden tabletop chessboard.
 * Zero external audio assets required.
 */
export class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;

  constructor() {
    this.muted = readMuted();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (!this.muted) this.unlock();
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
        const len = Math.floor(this.ctx.sampleRate * 0.25);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
  }

  private getReady(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  private playWoodTap(
    ctx: AudioContext,
    atTime: number,
    pitchStart: number,
    pitchEnd: number,
    volume: number,
    noiseFreq = 1100
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitchStart, atTime);
    osc.frequency.exponentialRampToValueAtTime(pitchEnd, atTime + 0.055);

    gain.gain.setValueAtTime(volume, atTime);
    gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.068);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + 0.075);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(noiseFreq, atTime);
      filter.Q.setValueAtTime(1.5, atTime);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(volume * 0.58, atTime);
      nGain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.036);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(atTime);
      src.stop(atTime + 0.045);
    }
  }

  /** Crisp wooden knock for standard piece placement */
  public move(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    this.playWoodTap(ctx, ctx.currentTime, 235, 102, 0.25, 1050);
  }

  /** Sharper, heavier strike when capturing a piece */
  public capture(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playWoodTap(ctx, now, 180, 58, 0.36, 1550);
    this.playWoodTap(ctx, now + 0.022, 340, 140, 0.18, 1900);
  }

  /** Two consecutive wooden taps for castling (King + Rook) */
  public castle(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playWoodTap(ctx, now, 245, 108, 0.23, 1050);
    this.playWoodTap(ctx, now + 0.095, 295, 132, 0.23, 1250);
  }

  /** Short tense alert chime over move knock when King is in check */
  public check(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playWoodTap(ctx, now, 220, 95, 0.24, 1200);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(760, now + 0.018);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.2);

    gain.gain.setValueAtTime(0.16, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.018);
    osc.stop(now + 0.24);
  }

  /** Bright ascending 3-note chime on pawn promotion */
  public promote(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.058);

      gain.gain.setValueAtTime(0.16, now + idx * 0.058);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.058 + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.058);
      osc.stop(now + idx * 0.058 + 0.24);
    });
  }

  /** Subtle mechanical clock tick when remaining time drops below 10s */
  public lowTime(isEvenSecond = false): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isEvenSecond ? 1020 : 840, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.028);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  }

  /** Clean cadence on checkmate / draw / timeout / resign */
  public gameEnd(): void {
    const ctx = this.getReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 392, 329.63];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.18, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }
}
