import * as THREE from "three";
import { TREE_ARCHETYPES, TREE_KIND_ORDER } from "../constants";
import { createSeededRng } from "../engine/worldGen";
import type { GraphicsQuality, TreeKind } from "../types";
import {
  GLSL_NOISE_HELPERS,
  GLSL_PAINTERLY_LIGHTING,
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
} from "./shaders/painterly";

export interface TreePrototypeAsset {
  kind: TreeKind;
  trunkGeo: THREE.BufferGeometry;
  cardsGeo: THREE.BufferGeometry;
  cardsPerTree: number;
}

export interface PainterlyForestAssets {
  prototypes: Readonly<Record<TreeKind, TreePrototypeAsset>>;
  barkMat: THREE.ShaderMaterial;
  cardsMat: THREE.ShaderMaterial;
  cardsDepthMat: THREE.MeshDepthMaterial;
  atlasTex: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Pure mathematical canopy volume data (NO solid meshes rendered!).
 * Used exclusively to scatter 2-layer inner shadow + outer lush rosette foliage cards.
 */
interface CanopyEllipsoid {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  weight: number;
}

type AtlasStyle = "pine" | "broadleaf" | "mixed";

interface BranchSpec {
  y: number;
  ang: number;
  len: number;
  r: number;
  pitch: number;
}

interface TrunkBuildSpec {
  height: number;
  baseRadius: number;
  topRadius: number;
  rootFlare: number;
  rootFlareEndT: number;
  buttressCount: number;
  bendAmpX: number;
  bendAmpZ: number;
  rings: number;
  radialSegs: number;
  barkTone: number;
  mossHeight: number;
  branches: readonly BranchSpec[];
}

interface CanopyBuildSpec {
  atlasStyle: AtlasStyle;
  canopyCenterY: number;
  cardBaseSize: number;
  maxRadialSpan: number;
  ellipsoids: readonly CanopyEllipsoid[];
}

// ============================================================================
// 5 Distinct Procedural Archetype Definitions (Zero Solid Canopy Cores!)
// ============================================================================

const TRUNK_SPECS: Readonly<Record<TreeKind, TrunkBuildSpec>> = {
  sapling_short: {
    height: 3.1,
    baseRadius: 0.22,
    topRadius: 0.04,
    rootFlare: 0.09,
    rootFlareEndT: 0.22,
    buttressCount: 3,
    bendAmpX: 0.14,
    bendAmpZ: 0.1,
    rings: 8,
    radialSegs: 7,
    barkTone: 1.08,
    mossHeight: 0.75,
    branches: [
      { y: 1.55, ang: 0.6, len: 0.75, r: 0.055, pitch: -0.78 },
      { y: 2.05, ang: 2.7, len: 0.72, r: 0.048, pitch: -0.72 },
      { y: 2.45, ang: 4.8, len: 0.58, r: 0.042, pitch: -0.68 },
    ],
  },
  pine_tall: {
    height: 7.45,
    baseRadius: 0.34,
    topRadius: 0.045,
    rootFlare: 0.2,
    rootFlareEndT: 0.2,
    buttressCount: 4,
    bendAmpX: 0.15,
    bendAmpZ: 0.11,
    rings: 11,
    radialSegs: 9,
    barkTone: 1.0,
    mossHeight: 1.25,
    branches: [
      { y: 3.0, ang: 0.45, len: 1.35, r: 0.088, pitch: -1.14 },
      { y: 3.75, ang: 2.35, len: 1.22, r: 0.078, pitch: -1.1 },
      { y: 4.55, ang: 4.4, len: 1.08, r: 0.07, pitch: -1.06 },
      { y: 5.35, ang: 1.25, len: 0.9, r: 0.06, pitch: -1.0 },
      { y: 6.1, ang: 3.85, len: 0.72, r: 0.05, pitch: -0.94 },
      { y: 6.75, ang: 5.5, len: 0.52, r: 0.04, pitch: -0.88 },
    ],
  },
  broadleaf_round: {
    height: 5.1,
    baseRadius: 0.4,
    topRadius: 0.12,
    rootFlare: 0.25,
    rootFlareEndT: 0.24,
    buttressCount: 4,
    bendAmpX: 0.24,
    bendAmpZ: 0.18,
    rings: 10,
    radialSegs: 9,
    barkTone: 0.96,
    mossHeight: 1.35,
    branches: [
      { y: 3.15, ang: 0.55, len: 1.95, r: 0.145, pitch: -0.78 },
      { y: 3.45, ang: 2.65, len: 1.88, r: 0.138, pitch: -0.74 },
      { y: 3.85, ang: 4.65, len: 1.72, r: 0.126, pitch: -0.68 },
      { y: 4.45, ang: 1.65, len: 1.45, r: 0.105, pitch: -0.58 },
      { y: 4.65, ang: 3.85, len: 1.35, r: 0.095, pitch: -0.52 },
    ],
  },
  oak_wide: {
    height: 6.2,
    baseRadius: 0.66,
    topRadius: 0.24,
    rootFlare: 0.44,
    rootFlareEndT: 0.28,
    buttressCount: 5,
    bendAmpX: 0.22,
    bendAmpZ: 0.18,
    rings: 11,
    radialSegs: 11,
    barkTone: 0.88,
    mossHeight: 1.75,
    branches: [
      { y: 3.75, ang: 2.75, len: 3.1, r: 0.25, pitch: -1.04 },
      { y: 4.15, ang: 5.9, len: 3.2, r: 0.26, pitch: -1.02 },
      { y: 4.65, ang: 1.35, len: 2.75, r: 0.22, pitch: -0.92 },
      { y: 4.95, ang: 4.25, len: 2.65, r: 0.21, pitch: -0.88 },
      { y: 5.55, ang: 0.45, len: 2.25, r: 0.17, pitch: -0.66 },
      { y: 5.75, ang: 3.45, len: 2.15, r: 0.16, pitch: -0.62 },
    ],
  },
  ancient_giant: {
    height: 14.2,
    baseRadius: 0.92,
    topRadius: 0.26,
    rootFlare: 0.68,
    rootFlareEndT: 0.22,
    buttressCount: 6,
    bendAmpX: 0.28,
    bendAmpZ: 0.2,
    rings: 15,
    radialSegs: 12,
    barkTone: 0.76,
    mossHeight: 2.45,
    branches: [
      { y: 9.6, ang: 0.55, len: 3.35, r: 0.27, pitch: -1.08 },
      { y: 10.1, ang: 2.65, len: 3.45, r: 0.27, pitch: -1.06 },
      { y: 10.6, ang: 4.75, len: 3.15, r: 0.25, pitch: -1.04 },
      { y: 11.7, ang: 1.65, len: 2.85, r: 0.22, pitch: -0.96 },
      { y: 12.5, ang: 3.75, len: 2.65, r: 0.2, pitch: -0.92 },
      { y: 13.4, ang: 5.75, len: 2.25, r: 0.17, pitch: -0.84 },
    ],
  },
};

const CANOPY_SPECS: Readonly<Record<TreeKind, CanopyBuildSpec>> = {
  sapling_short: {
    atlasStyle: "broadleaf",
    canopyCenterY: 2.85,
    cardBaseSize: 0.82,
    maxRadialSpan: 1.35,
    ellipsoids: [
      { cx: 0.22, cy: 2.25, cz: -0.14, rx: 0.95, ry: 0.68, rz: 0.92, weight: 0.28 },
      { cx: -0.26, cy: 2.65, cz: 0.2, rx: 0.9, ry: 0.66, rz: 0.92, weight: 0.28 },
      { cx: 0.12, cy: 3.25, cz: 0.16, rx: 0.78, ry: 0.62, rz: 0.76, weight: 0.24 },
      { cx: -0.08, cy: 3.85, cz: -0.06, rx: 0.58, ry: 0.58, rz: 0.58, weight: 0.2 },
    ],
  },
  pine_tall: {
    atlasStyle: "pine",
    canopyCenterY: 5.4,
    cardBaseSize: 1.18,
    maxRadialSpan: 2.25,
    ellipsoids: [
      { cx: 0.24, cy: 3.35, cz: -0.18, rx: 1.98, ry: 0.88, rz: 1.86, weight: 0.24 },
      { cx: -0.28, cy: 4.35, cz: 0.24, rx: 1.78, ry: 0.9, rz: 1.86, weight: 0.22 },
      { cx: 0.2, cy: 5.45, cz: 0.18, rx: 1.54, ry: 0.88, rz: 1.5, weight: 0.2 },
      { cx: -0.18, cy: 6.5, cz: -0.18, rx: 1.26, ry: 0.82, rz: 1.22, weight: 0.16 },
      { cx: 0.1, cy: 7.5, cz: 0.08, rx: 0.92, ry: 0.78, rz: 0.9, weight: 0.11 },
      { cx: -0.04, cy: 8.48, cz: -0.03, rx: 0.58, ry: 0.8, rz: 0.58, weight: 0.07 },
    ],
  },
  broadleaf_round: {
    atlasStyle: "broadleaf",
    canopyCenterY: 5.75,
    cardBaseSize: 1.28,
    maxRadialSpan: 2.85,
    // 10 staggered overlapping rounded cloud ellipsoids inspired by painterly Ghibli foliage
    ellipsoids: [
      { cx: -1.25, cy: 4.45, cz: 0.88, rx: 1.42, ry: 1.08, rz: 1.35, weight: 0.12 },
      { cx: 1.32, cy: 4.75, cz: -0.78, rx: 1.48, ry: 1.12, rz: 1.4, weight: 0.12 },
      { cx: 0.28, cy: 4.6, cz: 1.38, rx: 1.32, ry: 1.02, rz: 1.28, weight: 0.1 },
      { cx: -0.62, cy: 4.95, cz: -1.25, rx: 1.38, ry: 1.08, rz: 1.32, weight: 0.1 },
      { cx: 0.88, cy: 5.85, cz: 0.92, rx: 1.44, ry: 1.14, rz: 1.38, weight: 0.11 },
      { cx: -1.05, cy: 5.95, cz: -0.45, rx: 1.42, ry: 1.12, rz: 1.38, weight: 0.11 },
      { cx: 0.05, cy: 6.2, cz: 0.05, rx: 1.62, ry: 1.18, rz: 1.58, weight: 0.12 },
      { cx: 0.58, cy: 6.95, cz: -0.58, rx: 1.24, ry: 1.0, rz: 1.2, weight: 0.08 },
      { cx: -0.55, cy: 7.1, cz: 0.48, rx: 1.2, ry: 0.98, rz: 1.16, weight: 0.08 },
      { cx: 0.06, cy: 7.65, cz: -0.05, rx: 0.98, ry: 0.82, rz: 0.95, weight: 0.06 },
    ],
  },
  oak_wide: {
    atlasStyle: "broadleaf",
    canopyCenterY: 7.35,
    cardBaseSize: 1.65,
    maxRadialSpan: 4.6,
    // 4 huge distinct asymmetric spreading crown lobes + central vault & twin upper crests
    ellipsoids: [
      { cx: -2.55, cy: 5.75, cz: 0.95, rx: 2.25, ry: 1.32, rz: 2.05, weight: 0.18 },
      { cx: 2.65, cy: 6.25, cz: -1.05, rx: 2.35, ry: 1.36, rz: 2.12, weight: 0.18 },
      { cx: 0.48, cy: 6.95, cz: 2.25, rx: 2.05, ry: 1.25, rz: 1.95, weight: 0.15 },
      { cx: -0.85, cy: 7.25, cz: -2.1, rx: 2.05, ry: 1.28, rz: 1.92, weight: 0.14 },
      { cx: 0.15, cy: 8.2, cz: 0.1, rx: 2.55, ry: 1.42, rz: 2.45, weight: 0.16 },
      { cx: -1.15, cy: 9.25, cz: 0.45, rx: 1.72, ry: 1.15, rz: 1.65, weight: 0.1 },
      { cx: 1.05, cy: 9.65, cz: -0.42, rx: 1.62, ry: 1.12, rz: 1.58, weight: 0.09 },
    ],
  },
  ancient_giant: {
    atlasStyle: "mixed",
    canopyCenterY: 13.1,
    cardBaseSize: 2.05,
    maxRadialSpan: 5.4,
    // Clear soaring trunk below 9.6m -> 3 monumental layered sky-crown tiers above
    ellipsoids: [
      { cx: -2.75, cy: 10.85, cz: 1.45, rx: 2.75, ry: 1.32, rz: 2.55, weight: 0.15 },
      { cx: 2.85, cy: 11.2, cz: -1.25, rx: 2.82, ry: 1.35, rz: 2.58, weight: 0.15 },
      { cx: 0.35, cy: 11.55, cz: -2.65, rx: 2.55, ry: 1.3, rz: 2.45, weight: 0.14 },
      { cx: -0.25, cy: 11.75, cz: 2.55, rx: 2.45, ry: 1.28, rz: 2.38, weight: 0.13 },
      { cx: -1.75, cy: 13.55, cz: -0.95, rx: 2.35, ry: 1.28, rz: 2.25, weight: 0.12 },
      { cx: 1.85, cy: 13.85, cz: 1.05, rx: 2.32, ry: 1.28, rz: 2.22, weight: 0.12 },
      { cx: 0.0, cy: 14.15, cz: 0.0, rx: 2.48, ry: 1.35, rz: 2.4, weight: 0.1 },
      { cx: 0.15, cy: 16.05, cz: -0.1, rx: 2.15, ry: 1.28, rz: 2.08, weight: 0.09 },
    ],
  },
};

// ============================================================================
// Dual 1024x512 Rosette Foliage Atlas (4 Pine Conifer + 4 Broadleaf Variants)
// ============================================================================

/**
 * Draws a shared 1024x512 (4x2 cells of 256x256) alpha-cutout Painterly Rosette Atlas:
 * - Left half (cols 0..1, u in 0.0..0.5): 4 feathery conifer/pine rosette clusters (~70-78% fill)
 * - Right half (cols 2..3, u in 0.5..1.0): 4 lush scalloped broadleaf rosette clusters (~74-82% fill)
 * Lets all 5 tree archetypes + berry bushes share ONE foliage texture & ONE ShaderMaterial!
 */
export function createDualFoliageAtlasTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const cellSize = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create 2D canvas context for dual foliage atlas");
  }

  ctx.clearRect(0, 0, width, height);
  const rng = createSeededRng(77419);

  // Pine needle fan painter (cols 0..1)
  const drawPineFan = (
    tx: number,
    ty: number,
    baseAngle: number,
    radius: number,
    layerBright: number
  ) => {
    const strokes = 9 + Math.floor(rng() * 4);
    for (let s = 0; s < strokes; s++) {
      const a =
        baseAngle +
        ((s / (strokes - 1)) - 0.5) * 1.48 +
        (rng() - 0.5) * 0.22;
      const len = radius * (0.68 + rng() * 0.44);
      const ex = tx + Math.cos(a) * len;
      const ey = ty + Math.sin(a) * len;
      const cx = tx + Math.cos(a + 0.14) * len * 0.56;
      const cy = ty + Math.sin(a + 0.14) * len * 0.56;

      const grad = ctx.createLinearGradient(tx, ty, ex, ey);
      if (layerBright < 0.35) {
        grad.addColorStop(0, "#173f30");
        grad.addColorStop(0.6, "#22583b");
        grad.addColorStop(1, "#307140");
      } else if (layerBright < 0.7) {
        grad.addColorStop(0, "#1f5338");
        grad.addColorStop(0.55, "#337b40");
        grad.addColorStop(1, "#55a049");
      } else {
        grad.addColorStop(0, "#2c6d3e");
        grad.addColorStop(0.5, "#4a9445");
        grad.addColorStop(1, "#7ec154");
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = 7.2 + rng() * 4.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }
  };

  // Broadleaf botanical rosette cluster painter (cols 2..3)
  const drawBroadLeafBunch = (
    tx: number,
    ty: number,
    baseAngle: number,
    radius: number,
    layerBright: number
  ) => {
    const leaves = 5 + Math.floor(rng() * 3);
    for (let s = 0; s < leaves; s++) {
      const a =
        baseAngle +
        ((s / Math.max(1, leaves - 1)) - 0.5) * 1.55 +
        (rng() - 0.5) * 0.28;
      const len = radius * (0.72 + rng() * 0.42);
      const wid = len * (0.42 + rng() * 0.14);

      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(a);

      const grad = ctx.createLinearGradient(0, 0, len, 0);
      if (layerBright < 0.35) {
        grad.addColorStop(0, "#1b4a2f");
        grad.addColorStop(0.65, "#286439");
        grad.addColorStop(1, "#377c40");
      } else if (layerBright < 0.7) {
        grad.addColorStop(0, "#245d36");
        grad.addColorStop(0.55, "#3d8840");
        grad.addColorStop(1, "#62ad4a");
      } else {
        grad.addColorStop(0, "#34783e");
        grad.addColorStop(0.5, "#59a448");
        grad.addColorStop(1, "#90cf58");
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.46, -wid, len, 0);
      ctx.quadraticCurveTo(len * 0.46, wid, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  };

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const ox = col * cellSize;
      const oy = row * cellSize;
      const centerX = ox + cellSize * 0.5;
      const centerY = oy + cellSize * 0.5;
      const isBroadleaf = col >= 2;
      const variantIdx = row * 2 + (col % 2);

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 4, oy + 4, cellSize - 8, cellSize - 8);
      ctx.clip();

      const paintFn = isBroadleaf ? drawBroadLeafBunch : drawPineFan;

      // Layer A: Deep cool inner rosette bed (~70-80% solid cluster fill)
      const innerFans = isBroadleaf ? 7 + (variantIdx % 2) : 6 + (variantIdx % 2);
      for (let i = 0; i < innerFans; i++) {
        const a = (i / innerFans) * Math.PI * 2 + rng() * 0.45;
        const dist = cellSize * (0.04 + rng() * 0.13);
        paintFn(
          centerX + Math.cos(a) * dist,
          centerY + Math.sin(a) * dist,
          a,
          cellSize * (isBroadleaf ? 0.31 + rng() * 0.08 : 0.28 + rng() * 0.08),
          0.2
        );
      }

      // Layer B: Mid overlapping scalloped lobes
      const midFans = isBroadleaf ? 9 + (variantIdx % 2) : 8 + (variantIdx % 3);
      for (let i = 0; i < midFans; i++) {
        const a = (i / midFans) * Math.PI * 2 + rng() * 0.35;
        const dist = cellSize * (0.14 + rng() * 0.14);
        paintFn(
          centerX + Math.cos(a) * dist,
          centerY + Math.sin(a) * dist,
          a + (rng() - 0.5) * 0.35,
          cellSize * (isBroadleaf ? 0.26 + rng() * 0.07 : 0.23 + rng() * 0.07),
          0.52
        );
      }

      // Layer C: Outer sunlit feathery/botanical highlights around scalloped rim
      const outerFans = 7;
      for (let i = 0; i < outerFans; i++) {
        const a = (i / outerFans) * Math.PI * 2 + variantIdx * 0.4 + rng() * 0.3;
        const dist = cellSize * (0.16 + rng() * 0.15);
        paintFn(
          centerX + Math.cos(a) * dist,
          centerY + Math.sin(a) * dist - 4,
          a - 0.12,
          cellSize * (isBroadleaf ? 0.2 + rng() * 0.06 : 0.18 + rng() * 0.06),
          0.86
        );
      }

      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Procedural Tapered Trunk + Fluted Root Buttress + Structural Branches
// ============================================================================

function createArchetypeTrunkGeometry(spec: TrunkBuildSpec): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const barkTones: number[] = [];
  const mossHeights: number[] = [];

  const ringPoints: THREE.Vector3[][] = [];
  const ringNormals: THREE.Vector3[][] = [];
  const ringCenters: THREE.Vector3[] = [];
  for (let r = 0; r <= spec.rings; r++) {
    const t = r / spec.rings;
    const y = t * spec.height;
    const bendX = Math.sin(t * 2.35) * spec.bendAmpX * t;
    const bendZ = Math.cos(t * 1.9 - 0.5) * spec.bendAmpZ * t;
    ringCenters.push(new THREE.Vector3(bendX, y, bendZ));

    const taperedR =
      spec.topRadius +
      (spec.baseRadius - spec.topRadius) * Math.pow(1 - t, 0.88);
    const rootFlare =
      t < spec.rootFlareEndT
        ? Math.pow(1 - t / spec.rootFlareEndT, 2.05) * spec.rootFlare
        : 0;

    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < spec.radialSegs; s++) {
      const theta = (s / spec.radialSegs) * Math.PI * 2;
      const buttress =
        rootFlare *
        (0.56 + 0.44 * Math.cos(theta * spec.buttressCount + 0.45));
      const rad = taperedR + buttress;
      pts.push(
        new THREE.Vector3(
          bendX + Math.cos(theta) * rad,
          y,
          bendZ + Math.sin(theta) * rad
        )
      );
    }
    ringPoints.push(pts);
  }

  // Compute smooth analytical vertex normals around curved trunk & flared buttress roots
  // (eliminates faceted triangle creases on oak_wide & ancient_giant flared bases!)
  const tangTheta = new THREE.Vector3();
  const tangY = new THREE.Vector3();
  for (let r = 0; r <= spec.rings; r++) {
    const rPrev = Math.max(0, r - 1);
    const rNext = Math.min(spec.rings, r + 1);
    const nRow: THREE.Vector3[] = [];
    for (let s = 0; s < spec.radialSegs; s++) {
      const sPrev = (s - 1 + spec.radialSegs) % spec.radialSegs;
      const sNext = (s + 1) % spec.radialSegs;
      tangTheta.subVectors(ringPoints[r][sNext], ringPoints[r][sPrev]);
      tangY.subVectors(ringPoints[rNext][s], ringPoints[rPrev][s]);
      const smoothN = new THREE.Vector3().crossVectors(tangY, tangTheta);
      if (smoothN.lengthSq() < 0.00001) {
        smoothN.subVectors(ringPoints[r][s], ringCenters[r]);
      }
      smoothN.normalize();
      // Gently blend with radial outward vector near flared roots for creamy painterly shading
      const radialOut = new THREE.Vector3()
        .subVectors(ringPoints[r][s], ringCenters[r])
        .normalize();
      smoothN.lerp(radialOut, 0.35).normalize();
      nRow.push(smoothN);
    }
    ringNormals.push(nRow);
  }

  const pushTriSmooth = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    na: THREE.Vector3,
    nb: THREE.Vector3,
    nc: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    normals.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    barkTones.push(spec.barkTone, spec.barkTone, spec.barkTone);
    mossHeights.push(spec.mossHeight, spec.mossHeight, spec.mossHeight);
  };

  for (let r = 0; r < spec.rings; r++) {
    const t0 = r / spec.rings;
    const t1 = (r + 1) / spec.rings;
    for (let s = 0; s < spec.radialSegs; s++) {
      const sn = (s + 1) % spec.radialSegs;
      const u0 = s / spec.radialSegs;
      const u1 = (s + 1) / spec.radialSegs;
      pushTriSmooth(
        ringPoints[r][s],
        ringPoints[r + 1][s],
        ringPoints[r + 1][sn],
        ringNormals[r][s],
        ringNormals[r + 1][s],
        ringNormals[r + 1][sn],
        [u0, t0],
        [u0, t1],
        [u1, t1]
      );
      pushTriSmooth(
        ringPoints[r][s],
        ringPoints[r + 1][sn],
        ringPoints[r][sn],
        ringNormals[r][s],
        ringNormals[r + 1][sn],
        ringNormals[r][sn],
        [u0, t0],
        [u1, t1],
        [u1, t0]
      );
    }
  }

  // Structural limbs emerging cleanly from curved spine into canopy lobes
  for (const br of spec.branches) {
    const tY = Math.min(1, br.y / spec.height);
    const spineX = Math.sin(tY * 2.35) * spec.bendAmpX * tY;
    const spineZ = Math.cos(tY * 1.9 - 0.5) * spec.bendAmpZ * tY;

    const cyl = new THREE.CylinderGeometry(br.r * 0.42, br.r, br.len, 6);
    cyl.translate(0, br.len * 0.5, 0);
    cyl.rotateZ(br.pitch);
    cyl.rotateY(br.ang);
    cyl.translate(spineX, br.y, spineZ);
    const nonIdx = cyl.toNonIndexed();
    nonIdx.computeVertexNormals();
    const pos = nonIdx.getAttribute("position");
    const norm = nonIdx.getAttribute("normal");
    const uv = nonIdx.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
      barkTones.push(spec.barkTone * 0.94);
      mossHeights.push(spec.mossHeight * 0.35);
    }
    cyl.dispose();
    nonIdx.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("aBarkTone", new THREE.Float32BufferAttribute(barkTones, 1));
  geo.setAttribute(
    "aMossHeight",
    new THREE.Float32BufferAttribute(mossHeights, 1)
  );
  return geo;
}

// ============================================================================
// 2-Layer Rosette Card Scattering (ZERO Solid Ellipsoids!)
// ============================================================================

function createArchetypeCardsGeometry(
  kind: TreeKind,
  canopy: CanopyBuildSpec,
  cardsPerTree: number,
  mediumCardsRef: number
): THREE.BufferGeometry {
  const kindSeed = TREE_KIND_ORDER.indexOf(kind) * 7919;
  const rng = createSeededRng(58213 + kindSeed + cardsPerTree * 53);

  const positions: number[] = [];
  const canopyNormals: number[] = [];
  const uvs: number[] = [];
  const flutters: number[] = [];
  const cardShades: number[] = [];

  const canopyCenter = new THREE.Vector3(0, canopy.canopyCenterY, 0);
  const quadCorners: ReadonlyArray<[number, number, number, number]> = [
    [-0.5, -0.5, 0, 1],
    [0.5, -0.5, 1, 1],
    [0.5, 0.5, 1, 0],
    [-0.5, 0.5, 0, 0],
  ];
  const triOrder = [0, 1, 2, 0, 2, 3];

  const mat = new THREE.Matrix4();
  const posVec = new THREE.Vector3();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const scaleVec = new THREE.Vector3();
  const vtx = new THREE.Vector3();
  const cNorm = new THREE.Vector3();

  // Inverse-density scale keeps every archetype lush and gap-free even on Low
  const densitySizeScale = Math.max(
    0.84,
    Math.min(1.34, Math.sqrt(mediumCardsRef / Math.max(1, cardsPerTree)))
  );
  const innerCount = Math.round(cardsPerTree * 0.36);
  const els = canopy.ellipsoids;

  const pickEllipsoid = (): { el: CanopyEllipsoid; tierIndex: number } => {
    let r = rng();
    for (let i = 0; i < els.length; i++) {
      r -= els[i].weight;
      if (r <= 0) return { el: els[i], tierIndex: i };
    }
    const last = els.length - 1;
    return { el: els[last], tierIndex: last };
  };

  for (let i = 0; i < cardsPerTree; i++) {
    const isInner = i < innerCount;
    const { el, tierIndex } = pickEllipsoid();
    const tierNorm = els.length > 1 ? tierIndex / (els.length - 1) : 0;

    // Spherical scattering with deliberate underside & rim emphasis so looking up stays lush
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    let cosPhi = 2 * v - 1;
    if (!isInner && tierIndex <= Math.floor(els.length * 0.5) && rng() < 0.38) {
      cosPhi = -0.84 + rng() * 0.96;
    }
    const sinPhi = Math.sqrt(Math.max(0.001, 1 - cosPhi * cosPhi));
    const dirX = Math.cos(theta) * sinPhi;
    const dirY = cosPhi;
    const dirZ = Math.sin(theta) * sinPhi;

    const radialMult = isInner
      ? 0.34 + rng() * 0.31 // Inner dark shadow core layer: 0.34..0.65
      : 0.72 + rng() * 0.33; // Outer lush foliage layer: 0.72..1.05

    const px = el.cx + dirX * el.rx * radialMult;
    const py = el.cy + dirY * el.ry * radialMult;
    const pz = el.cz + dirZ * el.rz * radialMult;

    // Pine tapers card size toward top spire; broadleaf & wide oaks stay plump across all lobes
    const tierShrink = kind === "pine_tall" ? 1 - tierNorm * 0.34 : 1 - tierNorm * 0.12;
    const baseSize =
      canopy.cardBaseSize * (0.86 + rng() * 0.34) * tierShrink * densitySizeScale;
    const finalSize = isInner ? baseSize * 1.36 : baseSize;

    const yawOut = Math.atan2(dirX, dirZ) + (rng() - 0.5) * 1.28;
    const pitchTilt =
      dirY < -0.28
        ? Math.PI * 0.42 + (rng() - 0.5) * 0.55
        : (rng() - 0.5) * 1.18;
    const roll = rng() * Math.PI * 2;

    posVec.set(px, py, pz);
    euler.set(pitchTilt, yawOut, roll, "YXZ");
    quat.setFromEuler(euler);
    scaleVec.set(finalSize, finalSize * (0.9 + rng() * 0.2), 1);
    mat.compose(posVec, quat, scaleVec);

    // Select column in 4x2 dual atlas (cols 0..1 = pine, cols 2..3 = broadleaf)
    const useBroadleafCell =
      canopy.atlasStyle === "broadleaf" ||
      (canopy.atlasStyle === "mixed" && rng() < 0.42);
    const localVariant = (i + Math.floor(rng() * 4)) % 4;
    const col = (useBroadleafCell ? 2 : 0) + (localVariant % 2);
    const row = Math.floor(localVariant / 2);

    const uMin = col * 0.25 + 0.008;
    const vMin = row * 0.5 + 0.012;
    const uSpan = 0.234;
    const vSpan = 0.476;
    const flipU = rng() > 0.5;

    // Deep cool interior occlusion on inner cards vs sunlit outer crown
    const shadeFactor = isInner
      ? 0.62 + rng() * 0.14
      : 0.91 + rng() * 0.15 + Math.max(0, dirY) * 0.08;

    // Blend lobe-local radial normal with overall canopy normal so multi-lobe crowns sculpt cleanly!
    const lobeNx = (px - el.cx) / Math.max(0.2, el.rx);
    const lobeNy = (py - el.cy) / Math.max(0.2, el.ry);
    const lobeNz = (pz - el.cz) / Math.max(0.2, el.rz);
    cNorm
      .set(
        lobeNx * 0.55 + (px - canopyCenter.x) * 0.45,
        lobeNy * 0.52 + (py - canopyCenter.y) * 0.38 + 0.26,
        lobeNz * 0.55 + (pz - canopyCenter.z) * 0.45
      )
      .normalize();

    for (const idx of triOrder) {
      const [lx, ly, lu, lv] = quadCorners[idx];
      vtx.set(lx, ly, 0).applyMatrix4(mat);
      positions.push(vtx.x, vtx.y, vtx.z);

      canopyNormals.push(cNorm.x, cNorm.y, cNorm.z);

      const mappedU = uMin + (flipU ? 1 - lu : lu) * uSpan;
      const mappedV = 1.0 - (vMin + lv * vSpan);
      uvs.push(mappedU, mappedV);

      const radialNorm = Math.min(1, Math.hypot(vtx.x, vtx.z) / canopy.maxRadialSpan);
      const edgeWeight = Math.hypot(lx, ly);
      flutters.push((isInner ? 0.22 : 0.62) * edgeWeight * (0.4 + radialNorm * 0.6));
      cardShades.push(shadeFactor);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(canopyNormals, 3));
  geo.setAttribute(
    "aCanopyNormal",
    new THREE.Float32BufferAttribute(canopyNormals, 3)
  );
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("aFlutter", new THREE.Float32BufferAttribute(flutters, 1));
  geo.setAttribute("aCardShade", new THREE.Float32BufferAttribute(cardShades, 1));
  return geo;
}

// ============================================================================
// Shared Painterly Bark & Rosette Foliage Card Shaders
// ============================================================================

function createPainterlyBarkMaterial(
  env: PainterlyEnvUniforms
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: bindPainterlyUniforms(env, {}, true),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>

      attribute float aBarkTone;
      attribute float aMossHeight;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vLocalY;
      varying float vAngle;
      varying float vBarkTone;
      varying float vMossHeight;

      void main() {
        mat4 worldMat = modelMatrix;
        #ifdef USE_INSTANCING
          worldMat = modelMatrix * instanceMatrix;
        #endif

        vec4 worldPosition = worldMat * vec4(position, 1.0);
        vec3 worldN = normalize(mat3(worldMat) * normal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWorldNormal = worldN;
        vLocalY = position.y;
        vAngle = atan(position.z, position.x);
        vBarkTone = aBarkTone;
        vMossHeight = aMossHeight;

        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${GLSL_NOISE_HELPERS}
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vLocalY;
      varying float vAngle;
      varying float vBarkTone;
      varying float vMossHeight;

      void main() {
        vec3 n = normalize(vWorldNormal);
        float shadow = getShadowMask();

        // Crisp vertical fibrous bark mixing 2 warm woody browns (#6e503b -> #9a7c5e)
        float fiberBroad = fbm2(vec2(vAngle * 5.2, vLocalY * 1.15));
        float fiberRidge = noise2(vec2(vAngle * 14.5 + fiberBroad * 1.4, vLocalY * 2.2));
        float groove = smoothstep(0.24, 0.72, fiberRidge);

        vec3 barkDeep = vec3(0.30, 0.21, 0.15);
        vec3 barkMid = vec3(0.43, 0.31, 0.23);   // #6e503b
        vec3 barkWarm = vec3(0.60, 0.49, 0.37);  // #9a7c5e
        vec3 paint = mix(barkMid, barkWarm, smoothstep(0.3, 0.75, fiberBroad));
        paint = mix(barkDeep, paint, 0.45 + groove * 0.55) * vBarkTone;

        // Organic highland moss climbing flared roots (climbs higher on ancient giants & wide oaks)
        float mossNoise = fbm2(vec2(vAngle * 3.0 + vWorldPos.x * 0.4, vLocalY * 1.5));
        float rootMoss = smoothstep(vMossHeight, 0.12, vLocalY + (mossNoise - 0.5) * 0.62);
        vec3 mossCol = vec3(0.28, 0.55, 0.20);
        paint = mix(paint, mossCol, rootMoss * 0.78);

        float light = smoothstep(-0.15, 0.60, dot(n, uSunDir)) * mix(0.4, 1.0, shadow);
        vec3 col = sunlit(paint, light);
        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createRosetteFoliageMaterial(
  env: PainterlyEnvUniforms,
  atlasTex: THREE.CanvasTexture,
  options?: { windScale?: number; fallbackTintHex?: number }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    uniforms: bindPainterlyUniforms(
      env,
      {
        uAtlas: { value: atlasTex },
        uFallbackTint: {
          value: new THREE.Color(options?.fallbackTintHex ?? 0xffffff),
        },
        uWindScale: { value: options?.windScale ?? 1.0 },
      },
      true
    ),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      ${GLSL_PAINTERLY_UNIFORMS}

      attribute vec3 aCanopyNormal;
      attribute float aFlutter;
      attribute float aCardShade;
      uniform vec3 uFallbackTint;
      uniform float uWindScale;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCanopyNormal;
      varying vec3 vTint;
      varying float vFlutter;
      varying float vCardShade;

      void main() {
        mat4 worldMat = modelMatrix;
        vTint = uFallbackTint;
        #ifdef USE_INSTANCING
          worldMat = modelMatrix * instanceMatrix;
          #ifdef USE_INSTANCING_COLOR
            vTint = instanceColor;
          #endif
        #endif

        vec4 worldPosition = worldMat * vec4(position, 1.0);

        // Gentle hillside breeze rustling outer foliage rims
        float gust = sin(uTime * 1.9 + worldPosition.x * 0.36 + worldPosition.z * 0.28)
                   + cos(uTime * 3.2 - worldPosition.x * 0.58) * 0.32;
        float sway = gust * aFlutter * 0.12 * uWindStrength * uWindScale;
        worldPosition.x += sway;
        worldPosition.z += sway * 0.65;
        worldPosition.y += abs(sway) * 0.12;

        vec3 worldN = normalize(mat3(worldMat) * aCanopyNormal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vUv = uv;
        vWorldPos = worldPosition.xyz;
        vCanopyNormal = worldN;
        vFlutter = aFlutter;
        vCardShade = aCardShade;

        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      uniform sampler2D uAtlas;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCanopyNormal;
      varying vec3 vTint;
      varying float vFlutter;
      varying float vCardShade;

      void main() {
        vec4 tex = texture2D(uAtlas, vUv);
        if (tex.a < 0.42) discard;

        vec3 n = normalize(vCanopyNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float shadow = getShadowMask();

        // Inner cards carry natural darker cooler crown occlusion (replacing solid ellipsoids)
        vec3 innerCool = mix(vec3(0.76, 0.88, 0.92), vec3(1.0), smoothstep(0.68, 0.95, vCardShade));
        vec3 paint = tex.rgb * vTint * vCardShade * innerCool;

        // Alpine Snow Dusting on upper-facing canopy cards at Snow Peak elevation (shared InstancedMesh!)
        float snowDust = smoothstep(6.5, 11.8, vWorldPos.y) * smoothstep(0.16, 0.74, n.y);
        paint = mix(paint, vec3(0.90, 0.95, 1.0), snowDust * 0.78);

        // Smooth radial canopy lighting so rosette cards shade like one cohesive painted crown
        float ndl = dot(n, uSunDir);
        float light = smoothstep(-0.24, 0.56, ndl) * mix(0.44, 1.0, shadow);
        vec3 col = sunlit(paint, light);

        // Soft sky-bounce on top canopy crowns
        col += paint * uSkyHorizon * (max(n.y, 0.0) * 0.14);

        // Fake subsurface backlit warmth along sunlit outer foliage edges
        float backLight = pow(max(dot(viewDir, -uSunDir), 0.0), 3.0);
        float sssMask = backLight * (0.28 + vFlutter * 0.72) * smoothstep(0.72, 0.98, vCardShade) * (1.0 - uNightBlend * 0.85);
        col += vec3(0.54, 0.88, 0.34) * uSunTint * sssMask * 0.38;

        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// ============================================================================
// Factory for All 5 Painterly Tree Prototypes + Color & Falling Tree Helpers
// ============================================================================

export function createPainterlyForestAssets(
  env: PainterlyEnvUniforms,
  quality: GraphicsQuality
): PainterlyForestAssets {
  const atlasTex = createDualFoliageAtlasTexture();
  const barkMat = createPainterlyBarkMaterial(env);
  const cardsMat = createRosetteFoliageMaterial(env, atlasTex);

  const cardsDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: atlasTex,
    alphaTest: 0.42,
  });

  const prototypes = {} as Record<TreeKind, TreePrototypeAsset>;
  for (const kind of TREE_KIND_ORDER) {
    const spec = TREE_ARCHETYPES[kind];
    const cardsCount = spec.cardsByQuality[quality];
    prototypes[kind] = {
      kind,
      trunkGeo: createArchetypeTrunkGeometry(TRUNK_SPECS[kind]),
      cardsGeo: createArchetypeCardsGeometry(
        kind,
        CANOPY_SPECS[kind],
        cardsCount,
        spec.cardsByQuality.medium
      ),
      cardsPerTree: cardsCount,
    };
  }

  return {
    prototypes,
    barkMat,
    cardsMat,
    cardsDepthMat,
    atlasTex,
    dispose: () => {
      for (const kind of TREE_KIND_ORDER) {
        prototypes[kind].trunkGeo.dispose();
        prototypes[kind].cardsGeo.dispose();
      }
      barkMat.dispose();
      cardsMat.dispose();
      cardsDepthMat.dispose();
      atlasTex.dispose();
    },
  };
}

/**
 * Deterministic painterly foliage hue variation tailored by species + individual seed:
 * mixes sunlit spring-lime, highland pine-jade, rich forest emerald, and cool ancient moss.
 */
export function computeTreeInstanceColor(
  kind: TreeKind,
  seedOffset: number,
  worldSeed: number,
  out: THREE.Color,
  worldY = 0
): THREE.Color {
  const rng = createSeededRng((worldSeed ^ 0x50494e45) + seedOffset * 1973);
  const roll = rng();

  if (worldY >= 6.0) {
    // High-altitude alpine spruce & frost-dusted conifers (via setColorAt on shared InstancedMesh!)
    const frostT = Math.min(1, (worldY - 6.0) / 8.5);
    out.setRGB(
      0.74 + frostT * 0.2 + rng() * 0.08,
      0.92 + frostT * 0.1 + rng() * 0.08,
      1.04 + frostT * 0.14 + rng() * 0.08
    );
    return out;
  }

  if (kind === "sapling_short") {
    // Fresh bright sunlit spring-lime & lively meadow green
    if (roll < 0.55) {
      out.setRGB(1.06 + rng() * 0.14, 1.12 + rng() * 0.12, 0.78 + rng() * 0.1);
    } else {
      out.setRGB(0.96 + rng() * 0.12, 1.08 + rng() * 0.1, 0.84 + rng() * 0.1);
    }
    return out;
  }

  if (kind === "pine_tall") {
    // Highland jade-pine, cool spruce-teal & deep conifer emerald
    if (roll < 0.36) {
      out.setRGB(0.86 + rng() * 0.12, 0.98 + rng() * 0.1, 0.92 + rng() * 0.1);
    } else if (roll < 0.72) {
      out.setRGB(0.78 + rng() * 0.1, 0.93 + rng() * 0.1, 0.96 + rng() * 0.1);
    } else {
      out.setRGB(0.94 + rng() * 0.12, 1.02 + rng() * 0.1, 0.86 + rng() * 0.08);
    }
    return out;
  }

  if (kind === "broadleaf_round") {
    // Classic sunlit Ghibli palette: warm meadow lime, lush emerald, cool mossy jade
    if (roll < 0.38) {
      out.setRGB(1.02 + rng() * 0.14, 1.08 + rng() * 0.1, 0.78 + rng() * 0.1);
    } else if (roll < 0.74) {
      out.setRGB(0.9 + rng() * 0.12, 1.02 + rng() * 0.1, 0.84 + rng() * 0.1);
    } else {
      out.setRGB(0.82 + rng() * 0.1, 0.95 + rng() * 0.1, 0.9 + rng() * 0.1);
    }
    return out;
  }

  if (kind === "oak_wide") {
    // Deep warm forest green, golden-olive sun accents & rich woodland shade
    if (roll < 0.45) {
      out.setRGB(0.96 + rng() * 0.14, 1.0 + rng() * 0.1, 0.74 + rng() * 0.1);
    } else if (roll < 0.8) {
      out.setRGB(0.84 + rng() * 0.12, 0.96 + rng() * 0.1, 0.8 + rng() * 0.1);
    } else {
      out.setRGB(0.76 + rng() * 0.1, 0.89 + rng() * 0.1, 0.84 + rng() * 0.08);
    }
    return out;
  }

  // ancient_giant: deep dignified ancient emerald & cool antique cedar-moss
  if (roll < 0.5) {
    out.setRGB(0.72 + rng() * 0.12, 0.86 + rng() * 0.1, 0.84 + rng() * 0.1);
  } else {
    out.setRGB(0.68 + rng() * 0.1, 0.82 + rng() * 0.1, 0.78 + rng() * 0.1);
  }
  return out;
}

/**
 * Standalone falling 3D tree reusing the exact pre-built trunk & 2-layer rosette card
 * BufferGeometries of `kind` (0 geometry regeneration on chop, 0 solid cores!).
 */
export function createPainterlyFallingTree(
  forest: PainterlyForestAssets,
  env: PainterlyEnvUniforms,
  kind: TreeKind,
  tint: THREE.Color
): THREE.Group {
  const proto = forest.prototypes[kind];
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(proto.trunkGeo, forest.barkMat);
  trunk.castShadow = true;

  const cardsMat = createRosetteFoliageMaterial(env, forest.atlasTex);
  cardsMat.uniforms.uFallbackTint.value.copy(tint);
  const cards = new THREE.Mesh(proto.cardsGeo, cardsMat);
  cards.castShadow = true;
  cards.customDepthMaterial = forest.cardsDepthMat;

  group.add(trunk, cards);
  group.userData.ownedMaterials = [cardsMat];
  return group;
}

export function disposeFallingTreeGroup(group: THREE.Group): void {
  const owned = group.userData.ownedMaterials as THREE.Material[] | undefined;
  if (owned) {
    for (const m of owned) m.dispose();
  }
}
