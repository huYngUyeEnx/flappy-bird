import * as THREE from "three";
import { GRAPHICS_PRESETS } from "../constants";
import type { GraphicsQuality, SurvivalEvent, WorldState } from "../types";

interface DebrisParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  baseScale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface EmberParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  life: number;
  maxLife: number;
}

export interface CameraShakeOffset {
  x: number;
  y: number;
  roll: number;
}

const DEBRIS_POOL_SIZE = 54;
const EMBER_POOL_SIZE = 44;
const MAX_DUST_MOTES = 136;
const DUST_VOLUME_XZ = 30;
const DUST_VOLUME_Y = 9;
const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Warm organic dual-harmonic firelight flicker (strictly non-shadow PointLights).
 */
export function computeFireFlicker(elapsed: number, seed: number): number {
  return (
    0.88 +
    Math.sin(elapsed * 13.5 + seed * 1.7) * 0.08 +
    Math.cos(elapsed * 22.8 - seed * 2.3) * 0.05
  );
}

/**
 * Spatial VFX & Game-Feel manager for Misty Ridge (pure Three.js, pooled instances):
 * - Wood chips / splinters / hit debris (InstancedMesh pool)
 * - Warm glowing fire embers rising around lit campfires & handheld torch (InstancedMesh pool)
 * - Soft drifting forest mist dust motes around the player (Points volume)
 * - Short, amplitude-capped camera shake respecting player preference
 */
export class MistyRidgeEffects {
  private readonly scene: THREE.Scene;
  private quality: GraphicsQuality;
  private cameraShakeEnabled: boolean;

  // 1. Pooled impact / wood-chip debris
  private readonly debrisGeo: THREE.BoxGeometry;
  private readonly debrisMat: THREE.MeshStandardMaterial;
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debrisPool: DebrisParticle[] = [];

  // 2. Pooled HDR glowing embers around Campfire & Torch
  private readonly emberGeo: THREE.OctahedronGeometry;
  private readonly emberMat: THREE.MeshStandardMaterial;
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly emberPool: EmberParticle[] = [];
  private emberSpawnAccum = 0;

  // 3. Drifting atmospheric mist dust motes around player
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustMat: THREE.PointsMaterial;
  private readonly dustPoints: THREE.Points;
  private readonly dustOffsets: Float32Array;
  private readonly dustPhases: Float32Array;

  // 4. Short, capped camera shake
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.14;
  private shakeSeed = 0;

  // Scratch math objects (0 per-frame GC churn)
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly duskDustColor = new THREE.Color(0xe6ccb0);
  private readonly nightDustColor = new THREE.Color(0x9ab8df);
  private readonly scratchColor = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    quality: GraphicsQuality,
    cameraShakeEnabled: boolean
  ) {
    this.scene = scene;
    this.quality = quality;
    this.cameraShakeEnabled = cameraShakeEnabled;

    // 1. Debris InstancedMesh Pool
    this.debrisGeo = new THREE.BoxGeometry(0.065, 0.045, 0.12);
    this.debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    this.debrisMesh = new THREE.InstancedMesh(
      this.debrisGeo,
      this.debrisMat,
      DEBRIS_POOL_SIZE
    );
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = false;
    this.debrisMesh.receiveShadow = false;

    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this.debrisPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        baseScale: 1,
        life: 0,
        maxLife: 0.4,
        color: new THREE.Color(0xc7955c),
      });
      this.debrisMesh.setMatrixAt(i, ZERO_MAT);
      this.debrisMesh.setColorAt(i, this.debrisPool[i].color);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.debrisMesh);

    // 2. HDR Glowing Fire Embers Pool (selective Bloom > 1.08)
    this.emberGeo = new THREE.OctahedronGeometry(0.036, 0);
    this.emberMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: new THREE.Color(0xff8c2b),
      emissiveIntensity: 2.35,
      roughness: 0.35,
    });
    this.emberMesh = new THREE.InstancedMesh(
      this.emberGeo,
      this.emberMat,
      EMBER_POOL_SIZE
    );
    this.emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.emberMesh.frustumCulled = false;
    this.emberMesh.castShadow = false;
    this.emberMesh.receiveShadow = false;

    for (let i = 0; i < EMBER_POOL_SIZE; i++) {
      this.emberPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        phase: i * 0.7,
        life: 0,
        maxLife: 1.2,
      });
      this.emberMesh.setMatrixAt(i, ZERO_MAT);
    }
    this.emberMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.emberMesh);

    // 3. Drifting Atmospheric Mist Motes (wrap-around around player)
    this.dustOffsets = new Float32Array(MAX_DUST_MOTES * 3);
    this.dustPhases = new Float32Array(MAX_DUST_MOTES);
    const initialPositions = new Float32Array(MAX_DUST_MOTES * 3);
    for (let i = 0; i < MAX_DUST_MOTES; i++) {
      const ox = (Math.random() - 0.5) * DUST_VOLUME_XZ;
      const oy = Math.random() * DUST_VOLUME_Y;
      const oz = (Math.random() - 0.5) * DUST_VOLUME_XZ;
      this.dustOffsets[i * 3] = ox;
      this.dustOffsets[i * 3 + 1] = oy;
      this.dustOffsets[i * 3 + 2] = oz;
      initialPositions[i * 3] = ox;
      initialPositions[i * 3 + 1] = oy;
      initialPositions[i * 3 + 2] = oz;
      this.dustPhases[i] = Math.random() * Math.PI * 2;
    }

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(initialPositions, 3)
    );
    this.dustMat = new THREE.PointsMaterial({
      color: 0xe6ccb0,
      size: 0.085,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    this.applyQualityToDust();
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.applyQualityToDust();
  }

  public setCameraShakeEnabled(enabled: boolean): void {
    this.cameraShakeEnabled = enabled;
    if (!enabled) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
    }
  }

  private applyQualityToDust(): void {
    const count = GRAPHICS_PRESETS[this.quality].dustCount;
    this.dustGeo.setDrawRange(0, Math.min(MAX_DUST_MOTES, count));
    this.dustPoints.visible = count > 0;
  }

  public handleEvents(events: SurvivalEvent[]): void {
    const scale = GRAPHICS_PRESETS[this.quality].particleScale;

    for (const ev of events) {
      if (ev.type === "CHOP") {
        const count = Math.max(3, Math.round(10 * scale));
        this.spawnDebris(ev.x, ev.y, ev.z, 0xc7955c, count, 1.0);
        this.triggerShake(0.032, 0.11);
      } else if (ev.type === "TREE_FALL") {
        const count = Math.max(4, Math.round(14 * scale));
        this.spawnDebris(ev.x, ev.y + 1.1, ev.z, 0x3b6340, count, 1.25);
        this.triggerShake(0.048, 0.22);
      } else if (ev.type === "FENCE_HIT") {
        const count = Math.max(3, Math.round(8 * scale));
        this.spawnDebris(ev.x, ev.y, ev.z, 0xb58652, count, 1.0);
      } else if (ev.type === "FENCE_BROKEN") {
        this.triggerShake(0.04, 0.15);
      } else if (ev.type === "MONSTER_HIT" || ev.type === "MONSTER_DEAD") {
        const base = ev.type === "MONSTER_DEAD" ? 14 : 7;
        const count = Math.max(3, Math.round(base * scale));
        this.spawnDebris(ev.x, ev.y, ev.z, 0xd94848, count, 0.9);
        this.triggerShake(ev.type === "MONSTER_DEAD" ? 0.068 : 0.048, 0.14);
      } else if (ev.type === "PLAYER_HURT" && ev.cause === "MONSTER") {
        this.triggerShake(0.095, 0.22);
      }
    }
  }

  public triggerShake(intensity: number, duration: number): void {
    if (!this.cameraShakeEnabled) return;
    const clamped = Math.min(0.11, Math.max(0, intensity));
    if (clamped >= this.shakeIntensity || this.shakeTimer <= 0.02) {
      this.shakeIntensity = clamped;
      this.shakeDuration = Math.max(0.06, duration);
      this.shakeTimer = this.shakeDuration;
      this.shakeSeed += 13.7;
    }
  }

  public sampleCameraShake(dt: number): CameraShakeOffset {
    if (!this.cameraShakeEnabled || this.shakeTimer <= 0) {
      return { x: 0, y: 0, roll: 0 };
    }
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const decay = this.shakeTimer / this.shakeDuration;
    const amp = this.shakeIntensity * decay * decay;
    const t = this.shakeSeed + (this.shakeDuration - this.shakeTimer) * 58;
    return {
      x: Math.sin(t * 1.3) * amp,
      y: Math.cos(t * 1.9) * amp * 0.78,
      roll: Math.sin(t * 1.1) * amp * 0.18,
    };
  }

  private spawnDebris(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    scaleMult: number
  ): void {
    let spawned = 0;
    let colorDirty = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE && spawned < count; i++) {
      const p = this.debrisPool[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.34 + Math.random() * 0.28;
      p.x = x + (Math.random() - 0.5) * 0.24;
      p.y = y + (Math.random() - 0.5) * 0.22;
      p.z = z + (Math.random() - 0.5) * 0.24;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.2;
      p.vx = Math.cos(a) * spd;
      p.vy = 1.7 + Math.random() * 2.6;
      p.vz = Math.sin(a) * spd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 14;
      p.vry = (Math.random() - 0.5) * 14;
      p.baseScale = (0.75 + Math.random() * 0.55) * scaleMult;
      p.color.setHex(colorHex);
      this.debrisMesh.setColorAt(i, p.color);
      colorDirty = true;
      spawned += 1;
    }
    if (colorDirty && this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnEmber(x: number, y: number, z: number, spread: number): void {
    for (let i = 0; i < EMBER_POOL_SIZE; i++) {
      const e = this.emberPool[i];
      if (e.active) continue;
      e.active = true;
      e.life = 0;
      e.maxLife = 0.9 + Math.random() * 0.95;
      e.x = x + (Math.random() - 0.5) * spread;
      e.y = y;
      e.z = z + (Math.random() - 0.5) * spread;
      e.vx = (Math.random() - 0.5) * 0.45;
      e.vy = 0.95 + Math.random() * 0.95;
      e.vz = (Math.random() - 0.5) * 0.45;
      e.phase = Math.random() * Math.PI * 2;
      return;
    }
  }

  public update(
    state: WorldState,
    torchWorldPos: THREE.Vector3,
    torchLit: boolean,
    nightBlend: number,
    elapsed: number,
    dt: number
  ): void {
    const preset = GRAPHICS_PRESETS[this.quality];

    // 1. Update pooled wood chips & hit debris
    let debrisDirty = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const p = this.debrisPool[i];
      if (!p.active) continue;
      debrisDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.debrisMesh.setMatrixAt(i, ZERO_MAT);
        continue;
      }
      p.vy -= 12.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      const s = p.baseScale * Math.max(0.01, 1 - p.life / p.maxLife);
      this.tmpPos.set(p.x, p.y, p.z);
      this.tmpEuler.set(p.rx, p.ry, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(s);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.debrisMesh.setMatrixAt(i, this.tmpMat);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Spawn & animate warm glowing fire embers from Campfires & Torch
    const spawnInterval = preset.particleScale <= 0.4 ? 0.24 : 0.085 / preset.particleScale;
    this.emberSpawnAccum += dt;
    if (this.emberSpawnAccum >= spawnInterval) {
      this.emberSpawnAccum = 0;
      for (let i = 0; i < state.structures.length; i++) {
        const s = state.structures[i];
        if (s.kind === "CAMPFIRE" && s.fuel > 0) {
          this.spawnEmber(s.x, s.y + 0.45, s.z, 0.46);
        }
      }
      if (torchLit) {
        this.spawnEmber(torchWorldPos.x, torchWorldPos.y + 0.08, torchWorldPos.z, 0.14);
      }
    }

    let emberDirty = false;
    for (let i = 0; i < EMBER_POOL_SIZE; i++) {
      const e = this.emberPool[i];
      if (!e.active) continue;
      emberDirty = true;
      e.life += dt;
      if (e.life >= e.maxLife) {
        e.active = false;
        this.emberMesh.setMatrixAt(i, ZERO_MAT);
        continue;
      }
      const norm = e.life / e.maxLife;
      const swirl = elapsed * 3.8 + e.phase;
      e.x += (e.vx + Math.sin(swirl) * 0.35) * dt;
      e.y += e.vy * dt;
      e.z += (e.vz + Math.cos(swirl) * 0.35) * dt;

      const s = Math.sin(Math.min(1, norm * 4) * (Math.PI / 2)) * (1 - norm);
      this.tmpPos.set(e.x, e.y, e.z);
      this.tmpEuler.set(swirl, swirl * 0.7, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(Math.max(0.01, s));
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.emberMesh.setMatrixAt(i, this.tmpMat);
    }
    if (emberDirty) {
      this.emberMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Drifting atmospheric mist motes around player (subtle, non-intrusive at night)
    if (preset.dustCount > 0) {
      const posAttr = this.dustGeo.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const px = state.player.x;
      const py = state.player.y;
      const pz = state.player.z;
      const halfXZ = DUST_VOLUME_XZ * 0.5;

      for (let i = 0; i < preset.dustCount; i++) {
        const idx = i * 3;
        const phase = this.dustPhases[i];
        this.dustOffsets[idx] += Math.sin(elapsed * 0.45 + phase) * 0.22 * dt;
        this.dustOffsets[idx + 1] += 0.08 * dt;
        this.dustOffsets[idx + 2] += Math.cos(elapsed * 0.38 + phase) * 0.22 * dt;

        // Keep dust volume smoothly wrapped around player position
        let dx = this.dustOffsets[idx] - px;
        let dz = this.dustOffsets[idx + 2] - pz;
        if (dx > halfXZ) this.dustOffsets[idx] -= DUST_VOLUME_XZ;
        else if (dx < -halfXZ) this.dustOffsets[idx] += DUST_VOLUME_XZ;
        if (dz > halfXZ) this.dustOffsets[idx + 2] -= DUST_VOLUME_XZ;
        else if (dz < -halfXZ) this.dustOffsets[idx + 2] += DUST_VOLUME_XZ;

        if (this.dustOffsets[idx + 1] > DUST_VOLUME_Y) {
          this.dustOffsets[idx + 1] -= DUST_VOLUME_Y;
        }

        arr[idx] = this.dustOffsets[idx];
        arr[idx + 1] = py + 0.4 + this.dustOffsets[idx + 1];
        arr[idx + 2] = this.dustOffsets[idx + 2];
      }
      posAttr.needsUpdate = true;

      this.scratchColor
        .copy(this.duskDustColor)
        .lerp(this.nightDustColor, nightBlend);
      this.dustMat.color.copy(this.scratchColor);
      this.dustMat.opacity = 0.27 - nightBlend * 0.07;
    }
  }

  public dispose(): void {
    this.scene.remove(this.debrisMesh);
    this.scene.remove(this.emberMesh);
    this.scene.remove(this.dustPoints);

    this.debrisMesh.dispose();
    this.debrisGeo.dispose();
    this.debrisMat.dispose();

    this.emberMesh.dispose();
    this.emberGeo.dispose();
    this.emberMat.dispose();

    this.dustGeo.dispose();
    this.dustMat.dispose();
  }
}
