import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export interface HallTextures {
  stageWoodMap: THREE.CanvasTexture;
  stageWoodRoughness: THREE.CanvasTexture;
  flutedWallMap: THREE.CanvasTexture;
  flutedWallBump: THREE.CanvasTexture;
  velvetMap: THREE.CanvasTexture;
  organPipeMap: THREE.CanvasTexture;
  sheetMusicMap: THREE.CanvasTexture;
}

export function createHallTextures(maxAnisotropy = 8): HallTextures {
  // 1. Stage Warm Maple/Cedar Planks
  const [woodC, wctx] = makeCanvas(512, 512);
  const [roughC, rctx] = makeCanvas(512, 512);
  wctx.fillStyle = '#9a683a';
  wctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#555555';
  rctx.fillRect(0, 0, 512, 512);

  const plankCount = 12;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shade = (Math.sin(p * 2.3) * 10) | 0;
    wctx.fillStyle = `rgb(${150 + shade}, ${100 + Math.floor(shade * 0.7)}, ${56 + Math.floor(shade * 0.4)})`;
    wctx.fillRect(0, y0, 512, plankH - 1.5);

    const rShade = 72 + ((p * 17) % 30);
    rctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rctx.fillRect(0, y0, 512, plankH - 1.5);

    // Fine wood grain lines
    for (let g = 0; g < 18; g++) {
      const gy = y0 + (g / 18) * (plankH - 2);
      wctx.strokeStyle = g % 3 === 0 ? 'rgba(65, 35, 14, 0.14)' : 'rgba(215, 165, 110, 0.08)';
      wctx.lineWidth = 1;
      wctx.beginPath();
      wctx.moveTo(0, gy);
      for (let x = 0; x <= 512; x += 32) {
        wctx.lineTo(x, gy + Math.sin(x * 0.03 + p + g) * 1.4);
      }
      wctx.stroke();
    }

    // Plank seam
    wctx.fillStyle = 'rgba(35, 18, 8, 0.6)';
    wctx.fillRect(0, y0 + plankH - 1.5, 512, 1.5);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, y0 + plankH - 1.5, 512, 1.5);

    // Vertical joint
    const vx = ((p * 173 + 90) % 440) + 30;
    wctx.fillRect(vx, y0, 1.5, plankH);
  }

  const stageWoodMap = new THREE.CanvasTexture(woodC);
  stageWoodMap.wrapS = stageWoodMap.wrapT = THREE.RepeatWrapping;
  stageWoodMap.repeat.set(4, 4);
  stageWoodMap.colorSpace = THREE.SRGBColorSpace;
  stageWoodMap.anisotropy = maxAnisotropy;

  const stageWoodRoughness = new THREE.CanvasTexture(roughC);
  stageWoodRoughness.wrapS = stageWoodRoughness.wrapT = THREE.RepeatWrapping;
  stageWoodRoughness.repeat.set(4, 4);

  // 2. Fluted Acoustic Cedar Wall Panels (Seoul Arts Center signature ribbing)
  const [wallC, wallCtx] = makeCanvas(512, 512);
  const [wallBC, wallBCtx] = makeCanvas(512, 512);
  const ribs = 32;
  const ribW = 512 / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const grad = wallCtx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, '#3a2011');
    grad.addColorStop(0.25, '#7c4b27');
    grad.addColorStop(0.55, '#996236');
    grad.addColorStop(0.85, '#683d1e');
    grad.addColorStop(1, '#2b160b');
    wallCtx.fillStyle = grad;
    wallCtx.fillRect(x, 0, ribW, 512);

    const bGrad = wallBCtx.createLinearGradient(x, 0, x + ribW, 0);
    bGrad.addColorStop(0, '#222');
    bGrad.addColorStop(0.5, '#eee');
    bGrad.addColorStop(1, '#222');
    wallBCtx.fillStyle = bGrad;
    wallBCtx.fillRect(x, 0, ribW, 512);
  }
  // Horizontal acoustic joint bands
  for (let y = 128; y < 512; y += 128) {
    wallCtx.fillStyle = 'rgba(20, 10, 5, 0.55)';
    wallCtx.fillRect(0, y, 512, 3);
    wallBCtx.fillStyle = '#111';
    wallBCtx.fillRect(0, y, 512, 3);
  }

  const flutedWallMap = new THREE.CanvasTexture(wallC);
  flutedWallMap.wrapS = flutedWallMap.wrapT = THREE.RepeatWrapping;
  flutedWallMap.repeat.set(6, 2);
  flutedWallMap.colorSpace = THREE.SRGBColorSpace;
  flutedWallMap.anisotropy = maxAnisotropy;

  const flutedWallBump = new THREE.CanvasTexture(wallBC);
  flutedWallBump.wrapS = flutedWallBump.wrapT = THREE.RepeatWrapping;
  flutedWallBump.repeat.set(6, 2);

  // 3. Crimson Velvet Auditorium Seats
  const [velC, vctx] = makeCanvas(256, 256);
  vctx.fillStyle = '#5c121b';
  vctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    vctx.fillStyle = i % 2 === 0 ? 'rgba(130, 32, 46, 0.25)' : 'rgba(38, 6, 12, 0.25)';
    vctx.fillRect(x, y, 2, 2);
  }
  const velvetMap = new THREE.CanvasTexture(velC);
  velvetMap.wrapS = velvetMap.wrapT = THREE.RepeatWrapping;
  velvetMap.colorSpace = THREE.SRGBColorSpace;

  // 4. Brushed Pewter/Brass Organ Pipe Metal
  const [orgC, octx] = makeCanvas(256, 256);
  const oGrad = octx.createLinearGradient(0, 0, 256, 0);
  oGrad.addColorStop(0, '#6e6456');
  oGrad.addColorStop(0.28, '#dcd3c2');
  oGrad.addColorStop(0.5, '#f6efe0');
  oGrad.addColorStop(0.75, '#b8ab96');
  oGrad.addColorStop(1, '#585044');
  octx.fillStyle = oGrad;
  octx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    octx.fillStyle = 'rgba(255,255,255,0.03)';
    octx.fillRect(0, y, 256, 1);
  }
  const organPipeMap = new THREE.CanvasTexture(orgC);
  organPipeMap.colorSpace = THREE.SRGBColorSpace;

  // 5. Crisp Sheet Music Score Texture
  const [scoreC, sctx] = makeCanvas(512, 384);
  sctx.fillStyle = '#f6eed9';
  sctx.fillRect(0, 0, 512, 384);
  // Center spine crease
  const spineGrad = sctx.createLinearGradient(246, 0, 266, 0);
  spineGrad.addColorStop(0, 'rgba(0,0,0,0)');
  spineGrad.addColorStop(0.5, 'rgba(70,50,30,0.28)');
  spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = spineGrad;
  sctx.fillRect(246, 0, 20, 384);

  // Two-page orchestral score staves & notes
  for (const pageX of [24, 276]) {
    sctx.fillStyle = '#2a2118';
    sctx.font = 'bold 11px serif';
    sctx.fillText('PARTITURA · CONCERT HALL', pageX, 26);

    for (let sys = 0; sys < 5; sys++) {
      const sy = 48 + sys * 64;
      sctx.strokeStyle = 'rgba(42, 33, 24, 0.55)';
      sctx.lineWidth = 0.8;
      for (let line = 0; line < 5; line++) {
        sctx.beginPath();
        sctx.moveTo(pageX, sy + line * 6);
        sctx.lineTo(pageX + 206, sy + line * 6);
        sctx.stroke();
      }
      // Note heads & stems
      sctx.fillStyle = '#1f1812';
      for (let n = 0; n < 14; n++) {
        const nx = pageX + 16 + n * 13.5;
        const ny = sy + ((n * 7 + sys * 5) % 5) * 6;
        sctx.beginPath();
        sctx.ellipse(nx, ny, 3.2, 2.2, -0.35, 0, Math.PI * 2);
        sctx.fill();
        sctx.fillRect(nx + 2.4, ny - 16, 1.1, 16);
        if (n % 2 === 0 && n < 13) {
          sctx.fillRect(nx + 2.4, ny - 16, 14, 2.2);
        }
      }
    }
  }
  const sheetMusicMap = new THREE.CanvasTexture(scoreC);
  sheetMusicMap.colorSpace = THREE.SRGBColorSpace;
  sheetMusicMap.anisotropy = maxAnisotropy;

  return {
    stageWoodMap,
    stageWoodRoughness,
    flutedWallMap,
    flutedWallBump,
    velvetMap,
    organPipeMap,
    sheetMusicMap,
  };
}
