import * as THREE from 'three';

/**
 * Procedural crisp textures for the 3D Royal Arena (grass checkerboard, stone masonry, wood bridge, water).
 */
export function createGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const tiles = 8;
  const size = c.width / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const even = (x + y) % 2 === 0;
      ctx.fillStyle = even ? '#68b847' : '#5aa63c';
      ctx.fillRect(x * size, y * size, size, size);

      // Subtle grass blade grain
      ctx.fillStyle = even ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
      for (let i = 0; i < 18; i++) {
        const gx = x * size + Math.random() * size;
        const gy = y * size + Math.random() * size;
        ctx.fillRect(gx, gy, 3, 7);
      }
    }
  }

  // Subtle tile bevel lines
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath();
    ctx.moveTo(i * size, 0);
    ctx.lineTo(i * size, c.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * size);
    ctx.lineTo(c.width, i * size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.25, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + offset;
      const y = r * rowH;
      const shade = 148 + Math.floor(Math.random() * 26);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      ctx.fillRect(x + 2, y + 2, 60, rowH - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 2, y + 2, 60, 4);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, 256, 256);

  const planks = 8;
  const ph = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = i % 2 === 0 ? '#9c6633' : '#855326';
    ctx.fillStyle = shade;
    ctx.fillRect(0, i * ph + 2, 256, ph - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, i * ph, 256, 2);
    // Nail studs
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(16, i * ph + ph / 2, 3.5, 0, Math.PI * 2);
    ctx.arc(240, i * ph + ph / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#1d8cd8');
  grad.addColorStop(0.5, '#29a9f5');
  grad.addColorStop(1, '#1d8cd8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Shimmering wave highlights
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 256;
    const y = 14 + Math.random() * 100;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 16, y - 5, x + 34, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
