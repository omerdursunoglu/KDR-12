import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createConcreteFloorTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1d232a';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 26 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 9}, 0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(8, 10, 13, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.strokeRect(256, 0, 256, 256);
  ctx.strokeRect(0, 256, 256, 256);
  ctx.strokeRect(256, 256, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWallTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1a2028';
  ctx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = '#222a34';
    ctx.fillRect(x, 0, 30, 512);
    ctx.fillStyle = '#12161b';
    ctx.fillRect(x + 30, 0, 4, 512);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 248, 512, 16);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawETypeContour(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(86, 780);
  ctx.lineTo(426, 780);
  ctx.lineTo(426, 336);
  ctx.quadraticCurveTo(420, 250, 332, 232);
  ctx.lineTo(312, 224);
  ctx.lineTo(322, 146);
  ctx.quadraticCurveTo(318, 60, 256, 52);
  ctx.quadraticCurveTo(194, 60, 190, 146);
  ctx.lineTo(200, 224);
  ctx.lineTo(180, 232);
  ctx.quadraticCurveTo(92, 250, 86, 336);
  ctx.closePath();
}

function drawIPSCContour(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(92, 780);
  ctx.lineTo(420, 780);
  ctx.lineTo(420, 342);
  ctx.lineTo(368, 226);
  ctx.lineTo(312, 206);
  ctx.lineTo(312, 62);
  ctx.lineTo(200, 62);
  ctx.lineTo(200, 206);
  ctx.lineTo(144, 226);
  ctx.lineTo(92, 342);
  ctx.closePath();
}

/** Authentic transparent die-cut US Army E-Type / USPSA IPSC Metric / No-Shoot silhouettes */
export function createSilhouetteTexture(
  variant: 'green' | 'threat' | 'friendly',
  zoneHighlight: 'none' | 'chest' | 'head' | 'full' = 'none'
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 820);
  ctx.clearRect(0, 0, 512, 820);

  if (variant === 'green') {
    // True US Army E-Type Olive Drab molded polyethylene silhouette (NO white rectangle!)
    ctx.save();
    drawETypeContour(ctx);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 40, 0, 780);
    grad.addColorStop(0, '#445238');
    grad.addColorStop(0.45, '#35422c');
    grad.addColorStop(1, '#273121');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 820);

    // Subtle molded polyethylene surface grain & scuffs
    for (let i = 0; i < 2400; i++) {
      const gx = Math.random() * 512;
      const gy = Math.random() * 820;
      const lum = Math.random() > 0.5 ? 'rgba(200,215,175,0.06)' : 'rgba(10,14,8,0.1)';
      ctx.fillStyle = lum;
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Subtle realistic bullet impact scuffs & olive repair patches
    const patches = [
      { x: 242, y: 420, r: 8 },
      { x: 274, y: 458, r: 7 },
      { x: 230, y: 486, r: 6 },
      { x: 266, y: 392, r: 7 },
    ];
    for (const p of patches) {
      ctx.fillStyle = 'rgba(26, 32, 20, 0.55)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // US Army TC 3-20.40 faint khaki scoring ovals (subtle, authentic!)
    const rings = [
      { rx: 138, ry: 210, label: '6' },
      { rx: 108, ry: 168, label: '7' },
      { rx: 78, ry: 124, label: '8' },
      { rx: 50, ry: 82, label: '9' },
      { rx: 24, ry: 40, label: 'X' },
    ];
    ctx.strokeStyle = 'rgba(218, 210, 174, 0.44)';
    ctx.lineWidth = 2.5;
    ctx.fillStyle = 'rgba(218, 210, 174, 0.58)';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    for (const r of rings) {
      ctx.beginPath();
      ctx.ellipse(256, 468, r.rx, r.ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (r.label !== 'X') ctx.fillText(r.label, 256, 468 - r.ry + 20);
    }

    // Faint hit-sensor rib line on lower torso
    ctx.strokeStyle = 'rgba(15, 20, 12, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(86, 680);
    ctx.lineTo(426, 680);
    ctx.stroke();

    // Small authentic stencil text at bottom
    ctx.fillStyle = 'rgba(220, 214, 180, 0.42)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('E-TYPE · US ARMY', 256, 738);
    ctx.restore();

    // Clean silhouette rim edge
    drawETypeContour(ctx);
    ctx.strokeStyle = zoneHighlight === 'full' ? '#f0b842' : 'rgba(162, 178, 134, 0.55)';
    ctx.lineWidth = zoneHighlight === 'full' ? 12 : 5;
    ctx.stroke();
  } else if (variant === 'threat') {
    // Authentic USPSA / IPSC Kraft Tan Cardboard Metric Target
    ctx.save();
    drawIPSCContour(ctx);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 50, 0, 780);
    grad.addColorStop(0, '#c7a474');
    grad.addColorStop(0.55, '#b28d5d');
    grad.addColorStop(1, '#9c784c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 820);

    // Corrugated cardboard horizontal ribbing
    for (let y = 0; y < 820; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(65, 42, 18, 0.06)' : 'rgba(255, 238, 208, 0.04)';
      ctx.fillRect(0, y, 512, 3);
    }

    // Authentic dashed/embossed IPSC A, C, D scoring zone lines
    ctx.strokeStyle = 'rgba(72, 48, 22, 0.52)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    // C-Zone torso
    ctx.strokeRect(142, 266, 228, 368);
    // A-Zone chest box
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(58, 36, 14, 0.65)';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(202, 326, 108, 222);
    // Head A-Zone box
    ctx.strokeRect(216, 100, 80, 96);

    // Zone letters embossed in cardboard
    ctx.fillStyle = 'rgba(62, 40, 18, 0.62)';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('A', 256, 448);
    ctx.font = 'bold 28px monospace';
    ctx.fillText('A', 256, 158);
    ctx.fillText('C', 172, 324);
    ctx.fillText('D', 118, 448);

    // Authentic subtle tan tape paster squares (used target look!)
    const pasters = [
      { x: 240, y: 400 },
      { x: 278, y: 472 },
      { x: 185, y: 388 },
    ];
    for (const p of pasters) {
      ctx.fillStyle = 'rgba(218, 190, 142, 0.72)';
      ctx.fillRect(p.x - 10, p.y - 10, 20, 20);
      ctx.strokeStyle = 'rgba(85, 60, 32, 0.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 10, p.y - 10, 20, 20);
    }

    // Crisp crimson threat identifier bar low on target
    ctx.fillStyle = 'rgba(182, 52, 52, 0.92)';
    ctx.fillRect(92, 682, 328, 66);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 38px Outfit, sans-serif';
    ctx.fillText('TEHDİT', 256, 728);
    ctx.restore();

    drawIPSCContour(ctx);
    ctx.strokeStyle = zoneHighlight === 'full' ? '#f0b842' : '#5e4324';
    ctx.lineWidth = zoneHighlight === 'full' ? 12 : 5;
    ctx.stroke();
  } else {
    // Authentic die-cut US Law Enforcement / USPSA No-Shoot white cardboard silhouette
    ctx.save();
    drawIPSCContour(ctx);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 50, 0, 780);
    grad.addColorStop(0, '#eef3f8');
    grad.addColorStop(1, '#cfd9e3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 820);

    // Subtle blue tactical sash / shield badge
    ctx.fillStyle = '#2d6291';
    ctx.fillRect(92, 392, 328, 120);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 64px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DOST', 256, 474);

    // Subtle X marker above head
    ctx.strokeStyle = '#386894';
    ctx.lineWidth = 8;
    ctx.strokeRect(102, 682, 308, 64);
    ctx.fillStyle = '#274d70';
    ctx.font = 'bold 34px Outfit, sans-serif';
    ctx.fillText('ATEŞ ETME', 256, 726);
    ctx.restore();

    drawIPSCContour(ctx);
    ctx.strokeStyle = '#386894';
    ctx.lineWidth = 10;
    ctx.stroke();
  }

  // Diegetic active zone highlight for Mozambique (chest / head)
  if (zoneHighlight === 'chest') {
    ctx.strokeStyle = '#f5be48';
    ctx.lineWidth = 10;
    ctx.fillStyle = 'rgba(217, 155, 38, 0.22)';
    ctx.fillRect(172, 320, 168, 238);
    ctx.strokeRect(172, 320, 168, 238);
  } else if (zoneHighlight === 'head') {
    ctx.strokeStyle = '#f5be48';
    ctx.lineWidth = 10;
    ctx.fillStyle = 'rgba(217, 155, 38, 0.28)';
    ctx.beginPath();
    ctx.arc(256, 146, 76, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Classic 1-10 bullseye paper target */
export function createBullseyeTexture(active = false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(768, 768);
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 0, 768, 768);

  const cx = 384;
  const cy = 384;
  const maxR = 352;
  const step = maxR / 10;

  for (let ring = 1; ring <= 10; ring++) {
    const r = maxR - (ring - 1) * step;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (ring === 10) ctx.fillStyle = '#c93c3c';
    else if (ring >= 7) ctx.fillStyle = '#14171a';
    else ctx.fillStyle = '#f4f6f8';
    ctx.fill();
    ctx.strokeStyle = ring >= 7 ? '#e2e8f0' : '#181e24';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let ring = 1; ring <= 9; ring++) {
    const midR = maxR - (ring - 0.5) * step;
    ctx.fillStyle = ring >= 7 ? '#f1f5f9' : '#111827';
    ctx.fillText(String(ring), cx, cy - midR);
    ctx.fillText(String(ring), cx, cy + midR);
    ctx.fillText(String(ring), cx - midR, cy);
    ctx.fillText(String(ring), cx + midR, cy);
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('10', cx, cy + 1);

  ctx.strokeStyle = active ? '#d99b26' : '#334155';
  ctx.lineWidth = active ? 14 : 6;
  ctx.strokeRect(4, 4, 760, 760);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Sequential numbered target disc */
export function createNumberPlateTexture(
  label: string,
  state: 'standby' | 'active' | 'done' | 'hold'
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const r = 216;

  ctx.beginPath();
  ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.fillStyle =
    state === 'active'
      ? '#d99b26'
      : state === 'done'
        ? '#395e48'
        : state === 'hold'
          ? '#c94a4a'
          : '#536273';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, 0, Math.PI * 2);
  ctx.fillStyle =
    state === 'active'
      ? '#f2be4f'
      : state === 'done'
        ? '#1b2b22'
        : state === 'hold'
          ? '#2d1616'
          : '#eef2f6';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${label.length > 2 ? 120 : 196}px Outfit, sans-serif`;
  ctx.fillStyle =
    state === 'active'
      ? '#14171a'
      : state === 'done'
        ? '#8ec8a6'
        : state === 'hold'
          ? '#fca5a5'
          : '#182028';
  ctx.fillText(label, cx, cy + 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createDistanceLabelTexture(text: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 96);
  ctx.fillStyle = 'rgba(18, 22, 27, 0.9)';
  ctx.fillRect(4, 4, 248, 88);
  ctx.strokeStyle = 'rgba(217, 155, 38, 0.62)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
