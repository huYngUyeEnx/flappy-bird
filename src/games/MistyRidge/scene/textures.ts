import * as THREE from "three";

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context for texture generation");
  }
  return [canvas, ctx];
}

/**
 * Mossy highland pine-needle ground texture (Northwest Vietnam mountain ridge).
 */
export function createForestGroundTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 512);

  ctx.fillStyle = "#364432";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle earthy soil & moss patches
  let seed = 4192;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 420; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 6 + rand() * 26;
    const tone = rand();
    if (tone < 0.4) ctx.fillStyle = "rgba(42, 56, 38, 0.38)";
    else if (tone < 0.75) ctx.fillStyle = "rgba(68, 56, 40, 0.28)";
    else ctx.fillStyle = "rgba(74, 88, 58, 0.25)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scattered fallen pine needles
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 1100; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const angle = rand() * Math.PI * 2;
    const len = 4 + rand() * 9;
    ctx.strokeStyle =
      rand() < 0.55 ? "rgba(92, 72, 46, 0.45)" : "rgba(50, 74, 44, 0.4)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rugged vertical pine bark texture.
 */
export function createBarkTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);

  ctx.fillStyle = "#473528";
  ctx.fillRect(0, 0, 256, 256);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const w = 2 + rand() * 7;
    const h = 24 + rand() * 96;
    const y = rand() * 256;
    ctx.fillStyle =
      rand() < 0.5 ? "rgba(34, 23, 17, 0.55)" : "rgba(96, 72, 52, 0.35)";
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rustic timber wood texture for palisade stakes & fallen logs.
 */
export function createWoodLogTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);

  ctx.fillStyle = "#7a5b3e";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 90; i++) {
    const x = (i / 90) * 256;
    ctx.fillStyle =
      i % 2 === 0 ? "rgba(62, 42, 25, 0.28)" : "rgba(154, 121, 86, 0.22)";
    ctx.fillRect(x, 0, 3, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Distant Hanoi urban skyline tower facade textures (fine subtle glass mullions +
 * delicate micro-window night lights — avoids blocky oversized white squares).
 */
export function createSkylineBuildingTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 1024;
  const [diffCanvas, dCtx] = createCanvas(w, h);
  const [emitCanvas, eCtx] = createCanvas(w, h);

  dCtx.fillStyle = "#334152";
  dCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, w, h);

  let seed = 7711;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Fine modern high-rise curtain-wall grid (20 cols x 64 floors)
  const cols = 20;
  const rows = 64;
  const padX = 16;
  const padY = 20;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    // Crisp thin architectural floor slab line
    dCtx.fillStyle = "rgba(22, 31, 44, 0.55)";
    dCtx.fillRect(0, padY + r * cellH - 1, w, 2);

    // Subtle mechanical/refuge floor band every 16 floors
    if (r % 16 === 0 && r > 0) {
      dCtx.fillStyle = "rgba(20, 29, 40, 0.8)";
      dCtx.fillRect(0, padY + r * cellH, w, cellH);
      continue;
    }

    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 5;
      const wy = padY + r * cellH + 4;
      const ww = Math.max(4, cellW - 10);
      const wh = Math.max(4, cellH - 8);

      // Cool reflective daytime glass pane
      dCtx.fillStyle = rand() < 0.5 ? "#253445" : "#2c3d50";
      dCtx.fillRect(wx, wy, ww, wh);

      // Delicate sparse night apartment pinpricks (~9% warm amber, ~3% cool white)
      const roll = rand();
      if (roll < 0.085) {
        eCtx.fillStyle = "#ffd38a";
        eCtx.fillRect(wx + 1, wy + 1, Math.max(3, ww - 2), Math.max(3, wh - 2));
      } else if (roll < 0.115) {
        eCtx.fillStyle = "#cfe5ff";
        eCtx.fillRect(wx + 1, wy + 1, Math.max(3, ww - 2), Math.max(3, wh - 2));
      }
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(emitCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}
