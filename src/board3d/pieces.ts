/**
 * Peças 3D originais, geradas por código (torno + extrusão). Unidade: 1 = lado de uma casa.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

type P = [number, number];

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([Math.max(0, cx + r * Math.cos(a)), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Base comum: pé largo com dois anéis. */
function base(r: number): P[] {
  return [
    [0, 0], [r, 0], [r + 0.01, 0.025], [r, 0.05], [r - 0.03, 0.065],
    [r - 0.03, 0.08], [r - 0.06, 0.095], [r - 0.07, 0.11],
  ];
}

function lathe(points: P[], segments = 48): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  g.computeVertexNormals();
  return g;
}

function nonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n.getAttribute('uv') === undefined) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n.getAttribute('position').count) * 2), 2));
  return n;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(nonIndexed), false);
  if (!g) throw new Error('Falha ao unir geometrias');
  g.computeBoundingBox();
  return g;
}

function pawn(): THREE.BufferGeometry {
  const pts: P[] = [
    ...base(0.3),
    [0.2, 0.13], [0.15, 0.17], [0.11, 0.26], [0.1, 0.33], [0.16, 0.36], [0.16, 0.38], [0.09, 0.4],
    ...arc(0, 0.5, 0.125, -Math.PI / 2 + 0.75, Math.PI / 2, 14),
  ];
  return lathe(pts);
}

function rook(): THREE.BufferGeometry {
  const body = lathe([
    ...base(0.32),
    [0.22, 0.14], [0.19, 0.2], [0.18, 0.46], [0.2, 0.5], [0.25, 0.53], [0.25, 0.62],
    [0.18, 0.62], [0.17, 0.58], [0, 0.58],
  ]);
  const parts = [body];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = new THREE.BoxGeometry(0.1, 0.08, 0.075);
    m.rotateY(-a);
    m.translate(Math.cos(a) * 0.212, 0.66, Math.sin(a) * 0.212);
    parts.push(m);
  }
  return merge(parts);
}

function bishop(): THREE.BufferGeometry {
  const body = lathe([
    ...base(0.3),
    [0.2, 0.14], [0.14, 0.2], [0.1, 0.36], [0.09, 0.44], [0.17, 0.47], [0.17, 0.495], [0.1, 0.51],
    [0.13, 0.55], [0.15, 0.61], [0.14, 0.68], [0.1, 0.75], [0.04, 0.8], [0, 0.82],
  ]);
  const tip = new THREE.SphereGeometry(0.045, 16, 12);
  tip.translate(0, 0.855, 0);
  return merge([body, tip]);
}

function queen(): THREE.BufferGeometry {
  const body = lathe([
    ...base(0.34),
    [0.23, 0.14], [0.16, 0.2], [0.11, 0.4], [0.1, 0.52], [0.19, 0.55], [0.19, 0.575], [0.11, 0.6],
    [0.13, 0.66], [0.19, 0.76], [0.22, 0.81], [0.15, 0.82], [0.1, 0.86], [0, 0.88],
  ]);
  const parts = [body];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.SphereGeometry(0.038, 12, 10);
    s.translate(Math.cos(a) * 0.2, 0.84, Math.sin(a) * 0.2);
    parts.push(s);
  }
  const top = new THREE.SphereGeometry(0.055, 16, 12);
  top.translate(0, 0.93, 0);
  parts.push(top);
  return merge(parts);
}

function king(): THREE.BufferGeometry {
  const body = lathe([
    ...base(0.34),
    [0.23, 0.14], [0.16, 0.2], [0.115, 0.42], [0.105, 0.55], [0.2, 0.58], [0.2, 0.605], [0.115, 0.63],
    [0.14, 0.7], [0.2, 0.8], [0.21, 0.84], [0.14, 0.87], [0.08, 0.9], [0, 0.91],
  ]);
  const v = new THREE.BoxGeometry(0.06, 0.22, 0.06);
  v.translate(0, 1.0, 0);
  const h = new THREE.BoxGeometry(0.17, 0.06, 0.06);
  h.translate(0, 1.03, 0);
  return merge([body, v, h]);
}

function knight(): THREE.BufferGeometry {
  const b = lathe([...base(0.31), [0.22, 0.14], [0.2, 0.16], [0, 0.16]]);
  // Silhueta da cabeça do cavalo olhando para a esquerda (-x)
  // Contorno em linhas retas com cantos marcados: lê melhor de cima do que uma curva suave
  const pts: P[] = [
    [0.2, 0], [0.23, 0.13], [0.22, 0.27], [0.18, 0.39], [0.12, 0.49], [0.07, 0.56], [0.08, 0.68],
    [0.0, 0.6], [-0.07, 0.585], [-0.15, 0.52], [-0.24, 0.41], [-0.31, 0.33], [-0.3, 0.27],
    [-0.21, 0.245], [-0.14, 0.275], [-0.08, 0.24], [-0.09, 0.15], [-0.14, 0.06], [-0.17, 0],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const depth = 0.17;
  const head = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.022, bevelSegments: 3, curveSegments: 8,
  });
  head.translate(0, 0, -depth / 2);
  // Cabeça levemente inclinada para trás: a silhueta fica de frente para a câmera de cima
  head.rotateX(-0.42);
  head.translate(0, 0.14, 0.03);
  head.computeVertexNormals();
  return merge([b, head]);
}

const BUILDERS: Record<PieceKind, () => THREE.BufferGeometry> = { p: pawn, n: knight, b: bishop, r: rook, q: queen, k: king };
const cache = new Map<PieceKind, THREE.BufferGeometry>();

export function pieceGeometry(kind: PieceKind): THREE.BufferGeometry {
  let g = cache.get(kind);
  if (!g) {
    g = BUILDERS[kind]();
    cache.set(kind, g);
  }
  return g;
}

export function pieceMaterials(): { w: THREE.Material; b: THREE.Material } {
  const w = new THREE.MeshPhysicalMaterial({
    color: 0xeae6dc, roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3,
  });
  const b = new THREE.MeshPhysicalMaterial({
    color: 0x45494e, roughness: 0.36, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25,
  });
  return { w, b };
}
