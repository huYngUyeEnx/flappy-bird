import * as THREE from "three";
import {
  BIOME_SAKURA_END,
  ROAD_HALF_WIDTH,
  SLIDING_WINDOW_AHEAD,
  SLIDING_WINDOW_BACK,
  TRACK_LENGTH,
} from "../constants";
import { getSurfaceHeightAtS, sampleTrackAt } from "../engine/splineTrack";
import type { RaceState, SplineSample, TrackData } from "../types";

// ============================================================================
// Spline Road Ribbon (Wet-Reflective Asphalt CanvasTexture + Puddle Roughness),
// Chasm Launch Ramps, Ocean Bridge Pillars & Guardrails (InstancedMesh),
// Finish Archway, and Sliding-Window Culled Rings / Orbs / Obstacles!
// Zero per-frame allocations!
// ============================================================================

export interface TrackVisualSystem {
  root: THREE.Group;
  update: (state: RaceState, playerS: number, elapsed: number) => void;
  dispose: () => void;
}

function createWetAsphaltTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  // 1. Albedo: crisp blue-slate wet tarmac, white edge stripes, golden dashed center dividers
  const colCanvas = document.createElement("canvas");
  colCanvas.width = 512;
  colCanvas.height = 512;
  const ctx = colCanvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#2b3648";
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate tarmac speckle & lengthwise tire tracks
    for (let i = 0; i < 4200; i++) {
      const x = (i * 197) % 512;
      const y = (i * 353 + ((i * 17) % 31)) % 512;
      const shade = i % 3 === 0 ? "rgba(255,255,255,0.05)" : "rgba(10,16,28,0.09)";
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 3);
    }

    // Subtle darker damp sheen along lane center tracks
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, "rgba(15,23,42,0.28)");
    grad.addColorStop(0.12, "rgba(30,41,59,0.0)");
    grad.addColorStop(0.5, "rgba(15,23,42,0.12)");
    grad.addColorStop(0.88, "rgba(30,41,59,0.0)");
    grad.addColorStop(1, "rgba(15,23,42,0.28)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Crisp luminous white shoulder lines
    ctx.fillStyle = "#eef6ff";
    ctx.fillRect(24, 0, 12, 512);
    ctx.fillRect(476, 0, 12, 512);

    // Vibrant aqua-white dashed 3-lane guides
    ctx.fillStyle = "rgba(224, 242, 254, 0.85)";
    for (let y = 16; y < 512; y += 128) {
      ctx.fillRect(174, y, 8, 66);
      ctx.fillRect(330, y, 8, 66);
    }

    // Center subtle cyan speed guide line
    ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
    ctx.fillRect(253, 0, 6, 512);
  }
  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // 2. Roughness Map: organic wet rainwater puddles (roughness 0.08 - 0.16) reflecting bright PMREM sky!
  const rCanvas = document.createElement("canvas");
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext("2d");
  if (rCtx) {
    // Dry/damp base asphalt (~0.58 roughness -> rgb 148)
    rCtx.fillStyle = "rgb(148,148,148)";
    rCtx.fillRect(0, 0, 512, 512);

    // Organic glossy puddle streaks strictly inside road interior (roughness ~0.08 - 0.15, never on shoulders!)
    const puddles = [
      { x: 155, y: 110, rx: 54, ry: 112 },
      { x: 356, y: 225, rx: 56, ry: 125 },
      { x: 256, y: 380, rx: 76, ry: 98 },
      { x: 152, y: 410, rx: 48, ry: 88 },
      { x: 352, y: 74, rx: 48, ry: 80 },
      { x: 248, y: 145, rx: 58, ry: 88 },
    ];
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      rCtx.save();
      rCtx.translate(p.x, p.y);
      rCtx.scale(1, p.ry / p.rx);
      const pg = rCtx.createRadialGradient(0, 0, p.rx * 0.12, 0, 0, p.rx);
      pg.addColorStop(0, "rgba(22,22,22,0.95)"); // 0.086 glossy sky mirror puddle!
      pg.addColorStop(0.58, "rgba(38,38,38,0.88)"); // 0.15 damp mirror edge
      pg.addColorStop(1, "rgba(148,148,148,0)");
      rCtx.fillStyle = pg;
      rCtx.beginPath();
      rCtx.arc(0, 0, p.rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    }
  }
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

function buildRoadRibbonGeometry(track: TrackData): {
  roadGeo: THREE.BufferGeometry;
  rampGeo: THREE.BufferGeometry;
  curbGeo: THREE.BufferGeometry;
} {
  const step = 4; // 4m longitudinal ribbon resolution -> ~650 smooth quads!
  const roadPos: number[] = [];
  const roadNorm: number[] = [];
  const roadUv: number[] = [];
  const roadIdx: number[] = [];

  const rampPos: number[] = [];
  const rampNorm: number[] = [];
  const rampUv: number[] = [];
  const rampIdx: number[] = [];

  const curbPos: number[] = [];
  const curbNorm: number[] = [];
  const curbIdx: number[] = [];

  const sA: SplineSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, curvature: 0, biome: "FOREST_HILLS",
  };
  const sB: SplineSample = { ...sA };

  const pushQuad = (
    pos: number[],
    norm: number[],
    uv: number[] | null,
    idx: number[],
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    v0: number, v1: number
  ) => {
    const base = pos.length / 3;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (uv) {
      uv.push(0, v0, 1, v0, 0, v1, 1, v1);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  for (let s = 0; s < TRACK_LENGTH; s += step) {
    const sNext = Math.min(TRACK_LENGTH, s + step);
    const surfA = getSurfaceHeightAtS(track, s);
    const surfB = getSurfaceHeightAtS(track, sNext - 0.05);
    // Skip open chasm gaps cleanly!
    if (surfA.floorY === null || surfB.floorY === null) continue;

    sampleTrackAt(track, s, sA);
    sampleTrackAt(track, sNext, sB);

    const yA = sA.y + surfA.floorY;
    const yB = sB.y + surfB.floorY;
    const isRamp = surfA.rampSlope > 0.01 || surfB.rampSlope > 0.01;

    const hw = ROAD_HALF_WIDTH;
    const aLx = sA.x - sA.rx * hw;
    const aLz = sA.z - sA.rz * hw;
    const aRx = sA.x + sA.rx * hw;
    const aRz = sA.z + sA.rz * hw;

    const bLx = sB.x - sB.rx * hw;
    const bLz = sB.z - sB.rz * hw;
    const bRx = sB.x + sB.rx * hw;
    const bRz = sB.z + sB.rz * hw;

    const v0 = s / 16;
    const v1 = sNext / 16;

    if (isRamp) {
      pushQuad(
        rampPos, rampNorm, rampUv, rampIdx,
        aLx, yA, aLz, aRx, yA, aRz, bLx, yB, bLz, bRx, yB, bRz,
        sA.ux, sA.uy, sA.uz, v0, v1
      );
    } else {
      pushQuad(
        roadPos, roadNorm, roadUv, roadIdx,
        aLx, yA, aLz, aRx, yA, aRz, bLx, yB, bLz, bRx, yB, bRz,
        sA.ux, sA.uy, sA.uz, v0, v1
      );
    }

    // Thick side road shoulders / bridge deck thickness skirts (left & right)
    const skirtW = 0.72;
    const skirtDrop = 1.6;
    for (const side of [-1, 1]) {
      const iAx = sA.x + sA.rx * side * hw;
      const iAz = sA.z + sA.rz * side * hw;
      const oAx = sA.x + sA.rx * side * (hw + skirtW);
      const oAz = sA.z + sA.rz * side * (hw + skirtW);

      const iBx = sB.x + sB.rx * side * hw;
      const iBz = sB.z + sB.rz * side * hw;
      const oBx = sB.x + sB.rx * side * (hw + skirtW);
      const oBz = sB.z + sB.rz * side * (hw + skirtW);

      // Curb top strip
      if (side === 1) {
        pushQuad(
          curbPos, curbNorm, null, curbIdx,
          iAx, yA + 0.14, iAz, oAx, yA + 0.14, oAz, iBx, yB + 0.14, iBz, oBx, yB + 0.14, oBz,
          0, 1, 0, 0, 1
        );
        // Outer vertical drop face
        pushQuad(
          curbPos, curbNorm, null, curbIdx,
          oAx, yA + 0.14, oAz, oAx, yA - skirtDrop, oAz, oBx, yB + 0.14, oBz, oBx, yB - skirtDrop, oBz,
          sA.rx, 0, sA.rz, 0, 1
        );
      } else {
        pushQuad(
          curbPos, curbNorm, null, curbIdx,
          oAx, yA + 0.14, oAz, iAx, yA + 0.14, iAz, oBx, yB + 0.14, oBz, iBx, yB + 0.14, iBz,
          0, 1, 0, 0, 1
        );
        pushQuad(
          curbPos, curbNorm, null, curbIdx,
          oAx, yA - skirtDrop, oAz, oAx, yA + 0.14, oAz, oBx, yB - skirtDrop, oBz, oBx, yB + 0.14, oBz,
          -sA.rx, 0, -sA.rz, 0, 1
        );
      }
    }
  }

  const makeGeo = (
    pos: number[],
    norm: number[],
    uv: number[] | null,
    idx: number[]
  ) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
    if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  return {
    roadGeo: makeGeo(roadPos, roadNorm, roadUv, roadIdx),
    rampGeo: makeGeo(rampPos, rampNorm, rampUv, rampIdx),
    curbGeo: makeGeo(curbPos, curbNorm, null, curbIdx),
  };
}

function createRampChevronTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 22;
    for (let y = -40; y < 320; y += 84) {
      ctx.beginPath();
      ctx.moveTo(26, y + 65);
      ctx.lineTo(128, y);
      ctx.lineTo(230, y + 65);
      ctx.stroke();
    }
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(0, 0, 14, 256);
    ctx.fillRect(242, 0, 14, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFinishBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const sq = 32;
    for (let y = 0; y < 128; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) | 0) % 2 === 0 ? "#f8fafc" : "#0f172a";
        ctx.fillRect(x, y, sq, sq);
      }
    }
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(140, 24, 232, 80);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 4;
    ctx.strokeRect(140, 24, 232, 80);
    ctx.fillStyle = "#fef08a";
    ctx.font = "900 40px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("VẠCH ĐÍCH", 256, 66);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTrackVisualSystem(
  track: TrackData,
  envMap: THREE.Texture
): TrackVisualSystem {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1. Road Deck + Launch Ramps + Side Curbs
  const { map: asphaltMap, roughnessMap: asphaltRough } = createWetAsphaltTextures();
  const rampTex = createRampChevronTexture();
  const finishTex = createFinishBannerTexture();
  textures.push(asphaltMap, asphaltRough, rampTex, finishTex);

  const { roadGeo, rampGeo, curbGeo } = buildRoadRibbonGeometry(track);
  geos.push(roadGeo, rampGeo, curbGeo);

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltMap,
    roughnessMap: asphaltRough,
    roughness: 1.0, // roughnessMap supplies exact 0.08–0.16 wet puddles vs 0.58 dry tarmac!
    metalness: 0.12,
    envMap,
    envMapIntensity: 1.15,
  });
  const rampMat = new THREE.MeshStandardMaterial({
    map: rampTex,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.28,
    roughness: 0.45,
    metalness: 0.12,
  });
  // Strictly matte weathered roadside stone curb (roughness 0.92, no sky PMREM glare!)
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  mats.push(roadMat, rampMat, curbMat);

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  const rampMesh = new THREE.Mesh(rampGeo, rampMat);
  rampMesh.receiveShadow = true;
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  root.add(roadMesh, rampMesh, curbMesh);

  // 2. Ocean Bridge Architecture (Pillars + Guardrails + Decorative Arch Towers as InstancedMeshes!)
  const tmpSample: SplineSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, curvature: 0, biome: "OCEAN_BRIDGE",
  };
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();

  const pillarGeo = new THREE.CylinderGeometry(0.95, 1.35, 22, 10);
  const railGeo = new THREE.BoxGeometry(0.32, 1.05, 8.2);
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.48,
    metalness: 0.12,
  });
  const archAccentMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.38,
    metalness: 0.28,
  });
  geos.push(pillarGeo, railGeo);
  mats.push(bridgeMat, archAccentMat);

  const bridgeStart = BIOME_SAKURA_END;
  const pillarCount = Math.floor((TRACK_LENGTH - bridgeStart) / 28) * 2 + 4;
  const pillarInst = new THREE.InstancedMesh(pillarGeo, bridgeMat, pillarCount);
  pillarInst.frustumCulled = false;
  let pIdx = 0;
  for (let s = bridgeStart + 10; s <= TRACK_LENGTH; s += 28) {
    sampleTrackAt(track, s, tmpSample);
    for (const side of [-1, 1]) {
      if (pIdx >= pillarCount) break;
      const px = tmpSample.x + tmpSample.rx * side * (ROAD_HALF_WIDTH - 0.6);
      const pz = tmpSample.z + tmpSample.rz * side * (ROAD_HALF_WIDTH - 0.6);
      tmpPos.set(px, tmpSample.y - 11.2, pz);
      tmpQuat.identity();
      tmpScale.set(1, 1, 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      pillarInst.setMatrixAt(pIdx++, tmpMat);
    }
  }
  pillarInst.count = pIdx;
  pillarInst.instanceMatrix.needsUpdate = true;

  const railCount = Math.floor((TRACK_LENGTH - bridgeStart) / 8) * 2 + 8;
  const railInst = new THREE.InstancedMesh(railGeo, archAccentMat, railCount);
  railInst.frustumCulled = false;
  let rIdx = 0;
  for (let s = bridgeStart; s <= TRACK_LENGTH; s += 8) {
    sampleTrackAt(track, s, tmpSample);
    const yaw = Math.atan2(tmpSample.tx, tmpSample.tz);
    for (const side of [-1, 1]) {
      if (rIdx >= railCount) break;
      const px = tmpSample.x + tmpSample.rx * side * (ROAD_HALF_WIDTH + 0.36);
      const pz = tmpSample.z + tmpSample.rz * side * (ROAD_HALF_WIDTH + 0.36);
      tmpPos.set(px, tmpSample.y + 0.68, pz);
      tmpEuler.set(0, yaw, 0, "YXZ");
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(1, 1, 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      railInst.setMatrixAt(rIdx++, tmpMat);
    }
  }
  railInst.count = rIdx;
  railInst.instanceMatrix.needsUpdate = true;

  // Grand iconic blue suspension portal towers along the Ocean Bridge
  const towerGeo = new THREE.TorusGeometry(ROAD_HALF_WIDTH + 0.9, 0.45, 8, 22, Math.PI);
  geos.push(towerGeo);
  const towerSList = [1840, 2020, 2200, 2380];
  const towerInst = new THREE.InstancedMesh(towerGeo, archAccentMat, towerSList.length);
  towerInst.frustumCulled = false;
  for (let i = 0; i < towerSList.length; i++) {
    sampleTrackAt(track, towerSList[i], tmpSample);
    const yaw = Math.atan2(tmpSample.tx, tmpSample.tz);
    tmpPos.set(tmpSample.x, tmpSample.y + 0.1, tmpSample.z);
    tmpEuler.set(0, yaw, 0, "YXZ");
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(1, 1.35, 1);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    towerInst.setMatrixAt(i, tmpMat);
  }
  towerInst.instanceMatrix.needsUpdate = true;
  root.add(pillarInst, railInst, towerInst);

  // 3. Finish Line Grand Archway at s = 2600m
  sampleTrackAt(track, TRACK_LENGTH, tmpSample);
  const finishGroup = new THREE.Group();
  finishGroup.position.set(tmpSample.x, tmpSample.y, tmpSample.z);
  finishGroup.rotation.y = Math.atan2(tmpSample.tx, tmpSample.tz);

  const postGeo = new THREE.CylinderGeometry(0.45, 0.55, 9.2, 10);
  const bannerGeo = new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 1.4, 2.3, 0.45);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const bannerMat = new THREE.MeshBasicMaterial({ map: finishTex });
  geos.push(postGeo, bannerGeo);
  mats.push(postMat, bannerMat);

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(side * (ROAD_HALF_WIDTH + 0.5), 4.6, 0);
    finishGroup.add(post);
  }
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.2, 0);
  finishGroup.add(banner);
  root.add(finishGroup);

  // 4. Sliding-Window InstancedMeshes: Golden Speed Rings, Energy Orbs, Obstacles!
  const ringGeo = new THREE.TorusGeometry(2.45, 0.24, 10, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.85, 0.38), // Bright HDR golden bloom rings!
  });
  const ringInst = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, track.rings.length));
  ringInst.frustumCulled = false;

  const orbGeo = new THREE.OctahedronGeometry(0.68, 1);
  const orbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.42, 2.15, 2.35), // Luminous turquoise HDR energy gems!
  });
  const orbInst = new THREE.InstancedMesh(orbGeo, orbMat, Math.max(1, track.orbs.length));
  orbInst.frustumCulled = false;

  // Sculpted Boulder (dodecahedron), Fallen Log (cylinder), Coastal Barrier (beveled roadblock)
  const boulderGeo = new THREE.DodecahedronGeometry(1.18, 0);
  const logGeo = new THREE.CylinderGeometry(0.46, 0.52, 3.2, 9);
  logGeo.rotateZ(Math.PI / 2);
  const barrierGeo = new THREE.BoxGeometry(2.9, 1.28, 0.92);

  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.86,
    metalness: 0.05,
  });
  const logMat = new THREE.MeshStandardMaterial({
    color: 0x6b4423,
    roughness: 0.88,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: new THREE.Color(0xea580c),
    emissiveIntensity: 0.22,
    roughness: 0.42,
  });

  const maxObs = Math.max(1, track.obstacles.length);
  const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, maxObs);
  const logInst = new THREE.InstancedMesh(logGeo, logMat, maxObs);
  const barrierInst = new THREE.InstancedMesh(barrierGeo, barrierMat, maxObs);
  boulderInst.frustumCulled = false;
  logInst.frustumCulled = false;
  barrierInst.frustumCulled = false;
  boulderInst.castShadow = true;
  logInst.castShadow = true;
  barrierInst.castShadow = true;

  geos.push(ringGeo, orbGeo, boulderGeo, logGeo, barrierGeo);
  mats.push(ringMat, orbMat, boulderMat, logMat, barrierMat);
  root.add(ringInst, orbInst, boulderInst, logInst, barrierInst);

  return {
    root,
    update: (state: RaceState, playerS: number, elapsed: number) => {
      const minS = playerS - SLIDING_WINDOW_BACK;
      const maxS = playerS + SLIDING_WINDOW_AHEAD;

      // A. Golden Boost Rings
      let rCount = 0;
      for (let i = 0; i < state.track.rings.length; i++) {
        const ring = state.track.rings[i];
        if (ring.s < minS || ring.s > maxS) continue;
        sampleTrackAt(state.track, ring.s, tmpSample);
        const yaw = Math.atan2(tmpSample.tx, tmpSample.tz);
        const pulse = 1 + Math.sin(elapsed * 5.2 + i) * 0.05;
        const ringScale = (ring.radius / 2.45) * pulse;
        tmpPos.set(
          tmpSample.x + tmpSample.rx * ring.u,
          tmpSample.y + ring.yOffset,
          tmpSample.z + tmpSample.rz * ring.u
        );
        tmpEuler.set(0, yaw, elapsed * 1.4 + i * 0.4, "YXZ");
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.setScalar(ringScale);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        ringInst.setMatrixAt(rCount++, tmpMat);
      }
      ringInst.count = rCount;
      ringInst.instanceMatrix.needsUpdate = true;

      // B. Floating Energy Orbs (hide if bit 0 collected by player!)
      let oCount = 0;
      for (let i = 0; i < state.track.orbs.length; i++) {
        const orb = state.track.orbs[i];
        if ((orb.collectedMask & 1) !== 0) continue;
        if (orb.s < minS || orb.s > maxS) continue;
        sampleTrackAt(state.track, orb.s, tmpSample);
        const bob = Math.sin(elapsed * 4.5 + i * 0.7) * 0.22;
        tmpPos.set(
          tmpSample.x + tmpSample.rx * orb.u,
          tmpSample.y + orb.yOffset + bob,
          tmpSample.z + tmpSample.rz * orb.u
        );
        tmpEuler.set(elapsed * 1.2, elapsed * 2.8 + i, 0, "YXZ");
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.setScalar(1.0);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        orbInst.setMatrixAt(oCount++, tmpMat);
      }
      orbInst.count = oCount;
      orbInst.instanceMatrix.needsUpdate = true;

      // C. Obstacles (hide if smashed by player during Ultimate!)
      let bCount = 0;
      let lCount = 0;
      let barCount = 0;
      for (let i = 0; i < state.track.obstacles.length; i++) {
        const obs = state.track.obstacles[i];
        if ((obs.smashedMask & 1) !== 0) continue;
        if (obs.s < minS || obs.s > maxS) continue;
        sampleTrackAt(state.track, obs.s, tmpSample);
        const yaw = Math.atan2(tmpSample.tx, tmpSample.tz);
        tmpPos.set(
          tmpSample.x + tmpSample.rx * obs.u,
          tmpSample.y + obs.height * 0.45,
          tmpSample.z + tmpSample.rz * obs.u
        );
        tmpEuler.set(0, yaw, 0, "YXZ");
        tmpQuat.setFromEuler(tmpEuler);
        if (obs.kind === "BOULDER") {
          tmpScale.set(obs.width * 0.46, obs.height * 0.56, obs.length * 0.48);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          boulderInst.setMatrixAt(bCount++, tmpMat);
        } else if (obs.kind === "LOG") {
          tmpScale.set(obs.width / 3.2, 1, 1);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          logInst.setMatrixAt(lCount++, tmpMat);
        } else {
          tmpScale.set(obs.width / 2.9, 1, 1);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          barrierInst.setMatrixAt(barCount++, tmpMat);
        }
      }
      boulderInst.count = bCount;
      boulderInst.instanceMatrix.needsUpdate = true;
      logInst.count = lCount;
      logInst.instanceMatrix.needsUpdate = true;
      barrierInst.count = barCount;
      barrierInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
      for (let i = 0; i < textures.length; i++) textures[i].dispose();
    },
  };
}
