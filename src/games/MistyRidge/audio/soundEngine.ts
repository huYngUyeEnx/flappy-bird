import type { SurvivalEvent } from "../types";

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Pure Web Audio API sound synthesizer for Misty Ridge.
 * Zero external mp3/wav files needed (immune to CORS/404).
 */
export class MistySoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private volume: number;
  private crackleCooldown = 0;
  private caveDripCooldown = 1.6;
  private caveWindCooldown = 3.2;

  constructor(muted = false, volume = 0.75) {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  public configure(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
        const length = Math.floor(this.ctx.sampleRate * 1.0);
        const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < length; i++) {
          ch[i] = Math.random() * 2 - 1;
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

  private ready(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  private playNoise(
    ctx: AudioContext,
    start: number,
    dur: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    peakGain: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      start + dur
    );

    const g = ctx.createGain();
    const scaled = peakGain * this.volume;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(scaled, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  }

  public swing(heavy = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.playNoise(
      ctx,
      ctx.currentTime,
      heavy ? 0.19 : 0.12,
      "bandpass",
      heavy ? 640 : 920,
      heavy ? 180 : 280,
      1.7,
      heavy ? 0.24 : 0.16
    );
  }

  public parry(hasShield: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Resonant metallic/wood clang + harmonic shimmer confirming Timed Parry!
    const baseFreqs = hasShield ? [620, 1180, 1740] : [420, 880, 1320];
    baseFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.34);
      g.gain.setValueAtTime((idx === 0 ? 0.32 : 0.15) * this.volume, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    });
    this.playNoise(ctx, now, 0.08, "highpass", 2400, 950, 1.4, 0.26);
  }

  public blockHit(hasShield: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(hasShield ? 175 : 230, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    g.gain.setValueAtTime(0.3 * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.playNoise(ctx, now, 0.07, "bandpass", 1100, 380, 1.5, 0.2);
  }

  public mine(effective: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = effective ? "triangle" : "sine";
    osc.frequency.setValueAtTime(effective ? 1020 : 310, now);
    osc.frequency.exponentialRampToValueAtTime(effective ? 520 : 180, now + 0.15);
    g.gain.setValueAtTime((effective ? 0.26 : 0.16) * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
    this.playNoise(ctx, now, 0.07, "highpass", 1800, 700, 1.6, 0.2);
  }

  public windupTelegraph(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.24);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18 * this.volume, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public chop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(215, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.1);
    g.gain.setValueAtTime(0.36 * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    this.playNoise(ctx, now, 0.08, "bandpass", 1450, 520, 1.3, 0.28);
  }

  public treeFall(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Initial trunk splinter crack
    this.playNoise(ctx, now, 0.22, "bandpass", 1800, 420, 2.1, 0.26);

    // Delayed heavy pine timber crash on ground (~0.95s)
    const crashAt = now + 0.92;
    const boom = ctx.createOscillator();
    const g = ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(92, crashAt);
    boom.frequency.exponentialRampToValueAtTime(28, crashAt + 0.38);
    g.gain.setValueAtTime(0.42 * this.volume, crashAt);
    g.gain.exponentialRampToValueAtTime(0.001, crashAt + 0.42);
    boom.connect(g);
    g.connect(ctx.destination);
    boom.start(crashAt);
    boom.stop(crashAt + 0.45);

    this.playNoise(ctx, crashAt, 0.34, "lowpass", 650, 140, 0.9, 0.3);
  }

  public footstep(sprint: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchJitter = 0.88 + Math.random() * 0.24;
    this.playNoise(
      ctx,
      now,
      sprint ? 0.075 : 0.06,
      "bandpass",
      540 * pitchJitter,
      210,
      1.2,
      sprint ? 0.13 : 0.08
    );
  }

  /** Periodic ambient fire crackle when player is near a lit Campfire */
  public tickFireCrackle(dt: number, nearestFireDist: number | null): void {
    if (nearestFireDist === null || nearestFireDist > 12) return;
    this.crackleCooldown -= dt;
    if (this.crackleCooldown > 0) return;

    this.crackleCooldown = 0.18 + Math.random() * 0.38;
    const ctx = this.ready();
    if (!ctx) return;

    const attenuation = Math.max(0.08, 1 - nearestFireDist / 12);
    this.playNoise(
      ctx,
      ctx.currentTime,
      0.035 + Math.random() * 0.03,
      "highpass",
      2400 + Math.random() * 1400,
      1400,
      1.8,
      0.11 * attenuation
    );
  }

  public monsterGrowl(dist: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const atten = Math.max(0.15, Math.min(1, 1 - dist / 34));

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(76 + Math.random() * 16, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.52);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(320, now);
    filter.Q.setValueAtTime(3.2, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * atten * this.volume, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public hit(isPlayerHurt = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isPlayerHurt ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isPlayerHurt ? 140 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime((isPlayerHurt ? 0.34 : 0.28) * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    this.playNoise(ctx, now, 0.1, "bandpass", 900, 240, 1.0, 0.24);
  }

  public build(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [180, 260];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + idx * 0.085);
      osc.frequency.exponentialRampToValueAtTime(85, now + idx * 0.085 + 0.09);
      g.gain.setValueAtTime(0.26 * this.volume, now + idx * 0.085);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.1);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.11);
    });
  }

  public pickup(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    g.gain.setValueAtTime(0.16 * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public torchToggle(lit: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.playNoise(
      ctx,
      ctx.currentTime,
      0.16,
      "bandpass",
      lit ? 520 : 1200,
      lit ? 1650 : 320,
      1.6,
      0.22
    );
  }

  public dawnChime(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 493.88, 587.33];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      g.gain.setValueAtTime(0.16 * this.volume, now + idx * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.58);
    });
  }

  public beaconIgnite(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [196, 293.66, 392, 587.33];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx < 2 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(freq * 0.85, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.45);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime((idx === 0 ? 0.18 : 0.11) * this.volume, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.45);
    });
    this.playNoise(ctx, now, 0.65, "bandpass", 420, 1900, 1.4, 0.24);
  }

  public victoryFanfare(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.2 * this.volume, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  /** Periodic subterranean water-drip plinks & gentle echo wind inside Deep Mine Cave */
  public tickCaveAmbience(dt: number): void {
    this.caveDripCooldown -= dt;
    this.caveWindCooldown -= dt;
    const ctx = this.ready();
    if (!ctx) return;

    if (this.caveDripCooldown <= 0) {
      this.caveDripCooldown = 1.4 + Math.random() * 2.8;
      const now = ctx.currentTime;
      const baseFreq = 980 + Math.random() * 520;
      const playDrip = (delay: number, gain: number) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq, now + delay);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.48, now + delay + 0.065);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.linearRampToValueAtTime(gain * this.volume, now + delay + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.14);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.16);
      };
      // Primary droplet + soft cavern wall echo!
      playDrip(0, 0.1);
      playDrip(0.24, 0.042);
    }

    if (this.caveWindCooldown <= 0) {
      this.caveWindCooldown = 4.5 + Math.random() * 4.5;
      this.playNoise(
        ctx,
        ctx.currentTime,
        1.65,
        "bandpass",
        240 + Math.random() * 110,
        130,
        2.6,
        0.055
      );
    }
  }

  public armorBreak(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [320, 640, 1280, 1860];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx < 2 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.52, now + 0.42);
      g.gain.setValueAtTime((idx === 0 ? 0.28 : 0.14) * this.volume, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
    });
    this.playNoise(ctx, now, 0.24, "bandpass", 1900, 320, 1.3, 0.34);
  }

  public zoneTransition(): void {
    const ctx = this.ready();
    if (!ctx) return;
    this.playNoise(ctx, ctx.currentTime, 0.32, "lowpass", 420, 120, 1.1, 0.18);
  }

  public bossRoar(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.85);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(480, now);
    filter.Q.setValueAtTime(4.0, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * this.volume, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.95);
    this.playNoise(ctx, now, 0.65, "bandpass", 520, 140, 1.4, 0.22);
  }

  public playEvents(events: SurvivalEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case "PLAYER_SWING":
          this.swing(ev.heavy);
          break;
        case "CHOP":
          this.chop();
          break;
        case "MINE":
          this.mine(ev.effective);
          break;
        case "PARRY":
          this.parry(ev.hasShield);
          break;
        case "BLOCK_HIT":
          this.blockHit(ev.hasShield);
          break;
        case "MONSTER_WINDUP":
          this.windupTelegraph();
          break;
        case "TREE_FALL":
          this.treeFall();
          break;
        case "PICKUP":
        case "EAT_BERRY":
          this.pickup();
          break;
        case "BUILD":
        case "CRAFT":
        case "REFUEL":
        case "REPAIR":
          this.build();
          break;
        case "RESTED_GAINED":
          this.dawnChime();
          break;
        case "BOSS_SPAWN":
        case "BOSS_PHASE_2":
          this.bossRoar();
          break;
        case "ALPHA_BOSS_DEAD":
          this.victoryFanfare();
          break;
        case "TOGGLE_TORCH":
          this.torchToggle(ev.lit);
          break;
        case "MONSTER_HIT":
        case "MONSTER_DEAD":
        case "FENCE_HIT":
        case "FENCE_BROKEN":
        case "TRAP_TRIGGER":
          this.hit(false);
          break;
        case "PLAYER_HURT":
          this.hit(true);
          break;
        case "MONSTER_GROWL":
          this.monsterGrowl(ev.dist);
          break;
        case "FOOTSTEP":
          this.footstep(ev.sprint);
          break;
        case "DAWN_SURVIVED":
        case "SLEEP_TO_DAWN":
          this.dawnChime();
          break;
        case "NIGHT_START":
          this.monsterGrowl(18);
          break;
        case "BEACON_DEPOSIT":
          this.build();
          break;
        case "BEACON_IGNITE":
          this.beaconIgnite();
          break;
        case "ARMOR_BREAK":
          this.armorBreak();
          break;
        case "CAVE_BRUTE_DEAD":
          this.victoryFanfare();
          break;
        case "ZONE_TRANSITION_REQUEST":
          this.zoneTransition();
          break;
        case "VICTORY":
          this.victoryFanfare();
          break;
        default:
          break;
      }
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }
}
