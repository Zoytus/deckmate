/**
 * Textura de mármore azul e branco gerada por código (ruído fractal + veios).
 * Arte original: nada copiado de outros sites.
 */

export const LIGHT_HEX = '#dfe8ee';
export const DARK_HEX = '#6f96b4';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeNoise(seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const perm = new Uint16Array(512);
  const vals = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) vals[i] = r();
  const fade = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const a = vals[perm[perm[X] + Y]];
    const b = vals[perm[perm[X + 1] + Y]];
    const c = vals[perm[perm[X] + Y + 1]];
    const d = vals[perm[perm[X + 1] + Y + 1]];
    const u = fade(xf);
    const v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function fbm(n: (x: number, y: number) => number, x: number, y: number, oct: number): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    sum += amp * n(x * f, y * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return sum / (1 - Math.pow(0.5, oct));
}

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16),
];

/** Gera a imagem base do tabuleiro (8x8 casas) em mármore, sem coordenadas. */
export function marbleImage(size: number, seed = 1337): ImageData {
  const n1 = makeNoise(seed);
  const n2 = makeNoise(seed * 7 + 3);
  const r = rng(seed + 99);
  const sq = size / 8;
  const offsets = Array.from({ length: 64 }, () => [r() * 100, r() * 100, r() * Math.PI, 0.6 + r() * 0.8]);
  const light = hex(LIGHT_HEX);
  const dark = hex(DARK_HEX);
  const lightVein = [176, 194, 208];
  const darkVein = [160, 188, 208];
  const darkShade = [86, 120, 150];
  const img = new ImageData(size, size);
  const d = img.data;
  for (let py = 0; py < size; py++) {
    const row = Math.floor(py / sq); // 0 = fileira 8
    for (let px = 0; px < size; px++) {
      const col = Math.floor(px / sq);
      const rank = 7 - row;
      const isLight = (col + rank) % 2 === 1;
      const [ox, oy, ang, sc] = offsets[row * 8 + col];
      const u = (px / sq) * sc + ox;
      const v = (py / sq) * sc + oy;
      const cloud = fbm(n1, u * 1.6, v * 1.6, 5);
      const warp = fbm(n2, u * 0.9, v * 0.9, 4);
      const dir = u * Math.cos(ang) + v * Math.sin(ang);
      const vein = Math.pow(1 - Math.abs(Math.sin(dir * 2.2 + warp * 7)), 14);
      const fine = Math.pow(1 - Math.abs(Math.sin(dir * 5.1 + warp * 11 + 1.3)), 30) * 0.5;
      let R: number;
      let G: number;
      let B: number;
      if (isLight) {
        const k = 0.965 + 0.06 * (cloud - 0.5);
        R = light[0] * k; G = light[1] * k; B = light[2] * k;
        const t = Math.min(1, (vein + fine) * 0.45);
        R += (lightVein[0] - R) * t; G += (lightVein[1] - G) * t; B += (lightVein[2] - B) * t;
      } else {
        const k = (cloud - 0.5) * 1.1;
        R = dark[0]; G = dark[1]; B = dark[2];
        if (k < 0) {
          R += (darkShade[0] - R) * -k; G += (darkShade[1] - G) * -k; B += (darkShade[2] - B) * -k;
        } else {
          R += (darkVein[0] - R) * k * 0.45; G += (darkVein[1] - G) * k * 0.45; B += (darkVein[2] - B) * k * 0.45;
        }
        const t = Math.min(1, (vein + fine) * 0.3);
        R += (darkVein[0] - R) * t; G += (darkVein[1] - G) * t; B += (darkVein[2] - B) * t;
      }
      const i = (py * size + px) * 4;
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
    }
  }
  return img;
}

/**
 * Desenha a imagem base mais as coordenadas, como na referência: números no canto superior
 * esquerdo da coluna da esquerda, letras no canto inferior direito da fileira de baixo.
 * `flipped`: visão das pretas (textos girados 180 graus para ficarem de pé na tela).
 */
export function drawBoard(canvas: HTMLCanvasElement, base: ImageData, flipped: boolean, upright2d = false): void {
  const size = base.width;
  const sq = size / 8;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(base, 0, 0);
  const fs = Math.round(sq * 0.195);
  ctx.font = `700 ${fs}px "Segoe UI", system-ui, sans-serif`;
  const pad = sq * 0.065;
  const files = 'abcdefgh';
  const colorFor = (col: number, row: number) => ((col + (7 - row)) % 2 === 1 ? '#537a99' : '#e8f1f7');

  const label = (text: string, col: number, row: number, corner: 'tl' | 'br', rotate180 = false) => {
    const x0 = col * sq;
    const y0 = row * sq;
    ctx.save();
    ctx.fillStyle = colorFor(col, row);
    if (!rotate180) {
      ctx.textAlign = corner === 'tl' ? 'left' : 'right';
      ctx.textBaseline = corner === 'tl' ? 'top' : 'bottom';
      ctx.fillText(text, corner === 'tl' ? x0 + pad : x0 + sq - pad, corner === 'tl' ? y0 + pad * 0.65 : y0 + sq - pad * 0.45);
    } else {
      // Na visão das pretas em 3D a câmera gira 180°: escreve invertido para ficar de pé
      ctx.translate(x0 + sq / 2, y0 + sq / 2);
      ctx.rotate(Math.PI);
      ctx.textAlign = corner === 'tl' ? 'left' : 'right';
      ctx.textBaseline = corner === 'tl' ? 'top' : 'bottom';
      ctx.fillText(text, corner === 'tl' ? -sq / 2 + pad : sq / 2 - pad, corner === 'tl' ? -sq / 2 + pad * 0.65 : sq / 2 - pad * 0.45);
    }
    ctx.restore();
  };

  for (let i = 0; i < 8; i++) {
    if (!flipped) {
      label(String(8 - i), 0, i, 'tl'); // coluna a, fileiras 8..1
      label(files[i], i, 7, 'br'); // fileira 1, colunas a..h
    } else if (upright2d) {
      label(String(i + 1), 0, i, 'tl'); // coluna h vista pela esquerda das pretas: 1..8 de cima para baixo
      label(files[7 - i], i, 7, 'br'); // fileira 8 vista por baixo: h..a da esquerda para direita
    } else {
      label(String(8 - i), 7, i, 'tl', true);
      label(files[i], i, 0, 'br', true);
    }
  }
}
