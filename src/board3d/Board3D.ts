/**
 * Tabuleiro 3D em visão de cima (top down, levemente inclinada para as peças terem volume).
 * Renderiza sob demanda: só desenha quando algo muda ou anima, para manter 60 fps sem gastar bateria.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { marbleImage, drawBoard } from './marble';
import { pieceGeometry, pieceMaterials, type PieceKind } from './pieces';

export interface MoveAnim {
  from: string;
  to: string;
  castle?: boolean;
  enPassant?: boolean;
}

export interface Target {
  to: string;
  capture: boolean;
}

export interface BoardHandlers {
  /** A peça nesta casa pode ser selecionada pelo jogador agora? */
  canSelect(sq: string): boolean;
  /** Casas de destino legais da peça em `from`. */
  targets(from: string): Target[];
  /** O jogador escolheu um lance. `dropped` = arrastou a peça até a casa (sem animação). */
  onUserMove(from: string, to: string, dropped: boolean): void;
}

export interface Marks {
  key?: string[];
  targets?: string[];
  threats?: string[];
}

const FILES = 'abcdefgh';
const SCALE = 0.86;

export function sqToXZ(sq: string): [number, number] {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return [f - 3.5, 3.5 - r];
}

function xzToSq(x: number, z: number): string | null {
  const f = Math.floor(x + 4);
  const r = Math.floor(4 - z);
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return FILES[f] + (r + 1);
}

function parseFen(fen: string): Map<string, string> {
  const m = new Map<string, string>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { m.set(FILES[f] + (8 - i), ch); f++; }
    }
  });
  return m;
}

interface Tween {
  update(t: number): boolean; // true = terminou
}

export class Board3D {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private pieces = new Map<string, THREE.Mesh>();
  private mats = pieceMaterials();
  private outlineMat = new THREE.MeshBasicMaterial({ color: 0x15181b, side: THREE.BackSide });
  private overlay = new THREE.Group();
  private marks = new THREE.Group();
  private boardCanvas = document.createElement('canvas');
  private boardTex: THREE.CanvasTexture;
  private marbleBase: ImageData;
  private flipped = false;
  private tweens: Tween[] = [];
  private dirty = true;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private selected: string | null = null;
  private lastMove: [string, string] | null = null;
  private checkSq: string | null = null;
  private drag: { from: string; mesh: THREE.Mesh; startX: number; startY: number; active: boolean } | null = null;
  private hoverSq: string | null = null;
  private frameTimes: number[] = [];
  private continuous = false;
  private markState: Marks = {};
  private tilt = THREE.MathUtils.degToRad(32);

  constructor(private container: HTMLElement, private handlers: BoardHandlers) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Neutro preserva as cores do mármore da referência (ACES clareava e lavava o azul)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.display = 'block';

    this.scene.background = new THREE.Color(0x1d2124);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    // Luzes
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2c3844, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(-3.5, 10, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 25;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);

    // Tabuleiro: mármore + moldura
    const size = Math.min(2048, this.renderer.capabilities.maxTextureSize);
    this.marbleBase = marbleImage(size >= 2048 ? 1536 : 1024);
    this.boardCanvas.width = this.marbleBase.width;
    this.boardCanvas.height = this.marbleBase.height;
    drawBoard(this.boardCanvas, this.marbleBase, false);
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshPhysicalMaterial({ map: this.boardTex, roughness: 0.4, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.2 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.scene.add(top);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.32, 8.5),
      new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.55, metalness: 0.1 }),
    );
    frame.position.y = -0.161;
    frame.receiveShadow = true;
    this.scene.add(frame);

    this.overlay.position.y = 0.002;
    this.marks.position.y = 0.003;
    this.scene.add(this.overlay, this.marks);

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(container);
    this.resize();

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', () => this.cancelDrag());
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    const loop = (t: number) => {
      requestAnimationFrame(loop);
      this.tick(t);
    };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ câmera e tamanho

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight || w;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.placeCamera();
    this.dirty = true;
  }

  private placeCamera(): void {
    const half = 4.45;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const fitV = half / Math.tan(vfov / 2);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const fitH = half / Math.tan(hfov / 2);
    const dist = Math.max(fitV, fitH) * 1.0 + 0.3;
    const s = this.flipped ? -1 : 1;
    this.camera.position.set(0, dist * Math.cos(this.tilt), s * dist * Math.sin(this.tilt));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, s * 0.25);
    this.camera.updateProjectionMatrix();
  }

  setFlipped(f: boolean): void {
    if (f === this.flipped) return;
    this.flipped = f;
    drawBoard(this.boardCanvas, this.marbleBase, f);
    this.boardTex.needsUpdate = true;
    this.placeCamera();
    for (const m of this.pieces.values()) this.orientKnight(m);
    this.dirty = true;
  }

  isFlipped(): boolean {
    return this.flipped;
  }

  // ------------------------------------------------------------ peças

  private makePiece(code: string): THREE.Mesh {
    const kind = code.toLowerCase() as PieceKind;
    const white = code === code.toUpperCase();
    const mesh = new THREE.Mesh(pieceGeometry(kind), white ? this.mats.w : this.mats.b);
    mesh.scale.setScalar(SCALE);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.code = code;
    // Contorno escuro (casca invertida), como o traço dos ícones da referência: separa a peça da casa
    const outline = new THREE.Mesh(mesh.geometry, this.outlineMat);
    outline.scale.setScalar(1.045);
    outline.position.y = -0.004;
    mesh.add(outline);
    this.orientKnight(mesh);
    this.scene.add(mesh);
    return mesh;
  }

  /** Cavalos olham para a esquerda de quem está jogando. */
  private orientKnight(m: THREE.Mesh): void {
    if ((m.userData.code as string).toLowerCase() !== 'n') return;
    m.rotation.y = this.flipped ? Math.PI : 0;
  }

  private placeAt(m: THREE.Mesh, sq: string, y = 0): void {
    const [x, z] = sqToXZ(sq);
    m.position.set(x, y, z);
  }

  /** Coloca as peças exatamente como no FEN (sem animação). */
  setPosition(fen: string): void {
    const want = parseFen(fen);
    for (const [sq, m] of this.pieces) {
      if (want.get(sq) !== m.userData.code) {
        this.scene.remove(m);
        this.pieces.delete(sq);
      }
    }
    for (const [sq, code] of want) {
      let m = this.pieces.get(sq);
      if (!m) {
        m = this.makePiece(code);
        this.pieces.set(sq, m);
      }
      m.scale.setScalar(SCALE);
      this.placeAt(m, sq);
    }
    this.dirty = true;
  }

  /** Anima um lance e depois sincroniza com o FEN resultante (promoção, en passant, roque). */
  animateMove(mv: MoveAnim, fenAfter: string, animate = true): Promise<void> {
    this.selected = null;
    const mesh = this.pieces.get(mv.from);
    if (!mesh || !animate) {
      this.setPosition(fenAfter);
      this.refreshOverlay();
      return Promise.resolve();
    }
    const jobs: Promise<void>[] = [];
    const capSq = mv.enPassant ? mv.to[0] + mv.from[1] : mv.to;
    const victim = this.pieces.get(capSq);
    if (victim && victim !== mesh) {
      this.pieces.delete(capSq);
      jobs.push(this.fadeOut(victim, 140));
    }
    this.pieces.delete(mv.from);
    this.pieces.set(mv.to, mesh);
    const isKnight = (mesh.userData.code as string).toLowerCase() === 'n';
    jobs.push(this.slide(mesh, mv.to, isKnight ? 230 : 190, isKnight ? 0.45 : 0.12));
    if (mv.castle) {
      const rank = mv.from[1];
      const kingside = mv.to[0] === 'g';
      const rf = (kingside ? 'h' : 'a') + rank;
      const rt = (kingside ? 'f' : 'd') + rank;
      const rook = this.pieces.get(rf);
      if (rook) {
        this.pieces.delete(rf);
        this.pieces.set(rt, rook);
        jobs.push(this.slide(rook, rt, 210, 0.12));
      }
    }
    return Promise.all(jobs).then(() => {
      this.setPosition(fenAfter);
    });
  }

  private slide(m: THREE.Mesh, to: string, ms: number, arc: number): Promise<void> {
    const [x1, z1] = sqToXZ(to);
    const x0 = m.position.x;
    const z0 = m.position.z;
    const y0 = m.position.y;
    return new Promise((resolve) => {
      let start = -1;
      this.tweens.push({
        update: (t) => {
          if (start < 0) start = t;
          const k = Math.min(1, (t - start) / ms);
          const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          m.position.set(x0 + (x1 - x0) * e, y0 * (1 - e) + Math.sin(Math.PI * k) * arc, z0 + (z1 - z0) * e);
          if (k >= 1) { m.position.y = 0; resolve(); return true; }
          return false;
        },
      });
      this.dirty = true;
    });
  }

  private fadeOut(m: THREE.Mesh, ms: number): Promise<void> {
    return new Promise((resolve) => {
      let start = -1;
      this.tweens.push({
        update: (t) => {
          if (start < 0) start = t;
          const k = Math.min(1, (t - start) / ms);
          m.scale.setScalar(SCALE * (1 - 0.6 * k));
          m.position.y = -0.2 * k;
          if (k >= 1) { this.scene.remove(m); resolve(); return true; }
          return false;
        },
      });
    });
  }

  // ------------------------------------------------------------ destaques

  setLastMove(from: string | null, to: string | null): void {
    this.lastMove = from && to ? [from, to] : null;
    this.refreshOverlay();
  }

  setCheck(sq: string | null): void {
    this.checkSq = sq;
    this.refreshOverlay();
  }

  clearSelection(): void {
    this.selected = null;
    this.refreshOverlay();
  }

  setMarks(m: Marks): void {
    this.markState = m;
    this.disposeGroup(this.marks);
    for (const sq of m.threats ?? []) this.marks.add(this.squareFrame(sq, 0xff5a4d, 0.95));
    for (const sq of m.targets ?? []) this.marks.add(this.squareFrame(sq, 0xff7a5c, 0.85));
    for (const sq of m.key ?? []) {
      this.marks.add(this.squareTint(sq, 0xffd34d, 0.35));
      this.marks.add(this.squareFrame(sq, 0xffd34d, 1));
    }
    this.dirty = true;
  }

  getMarks(): Marks {
    return this.markState;
  }

  private squareTint(sq: string, color: number, opacity: number): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    const [x, z] = sqToXZ(sq);
    m.position.set(x, 0, z);
    m.userData.sq = sq;
    return m;
  }

  private squareFrame(sq: string, color: number, opacity: number): THREE.Mesh {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, -0.5); shape.lineTo(0.5, -0.5); shape.lineTo(0.5, 0.5); shape.lineTo(-0.5, 0.5); shape.closePath();
    const hole = new THREE.Path();
    const w = 0.43;
    hole.moveTo(-w, -w); hole.lineTo(-w, w); hole.lineTo(w, w); hole.lineTo(w, -w); hole.closePath();
    shape.holes.push(hole);
    const m = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    const [x, z] = sqToXZ(sq);
    m.position.set(x, 0.001, z);
    m.userData.sq = sq;
    return m;
  }

  private dot(sq: string, capture: boolean): THREE.Mesh {
    const geo = capture ? new THREE.RingGeometry(0.39, 0.47, 40) : new THREE.CircleGeometry(0.15, 32);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x14202a, transparent: true, opacity: 0.28, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    const [x, z] = sqToXZ(sq);
    m.position.set(x, 0.002, z);
    m.userData.sq = sq;
    m.userData.kind = capture ? 'ring' : 'dot';
    return m;
  }

  private disposeGroup(g: THREE.Group): void {
    for (const c of g.children) {
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material)?.dispose();
    }
    g.clear();
  }

  private refreshOverlay(): void {
    this.disposeGroup(this.overlay);
    if (this.lastMove) for (const sq of this.lastMove) this.overlay.add(this.squareTint(sq, 0xffd65a, 0.38));
    if (this.checkSq) {
      const c = this.squareTint(this.checkSq, 0xff3b3b, 0.55);
      (c.material as THREE.MeshBasicMaterial).map = checkTexture();
      (c.material as THREE.MeshBasicMaterial).color.set(0xffffff);
      (c.material as THREE.MeshBasicMaterial).opacity = 1;
      c.userData.kind = 'check';
      this.overlay.add(c);
    }
    if (this.selected) {
      this.overlay.add(this.squareTint(this.selected, 0xffd65a, 0.6));
      for (const t of this.handlers.targets(this.selected)) this.overlay.add(this.dot(t.to, t.capture));
    }
    if (this.drag?.active && this.hoverSq) {
      const f = this.squareFrame(this.hoverSq, 0xffffff, 0.7);
      this.overlay.add(f);
    }
    this.dirty = true;
  }

  /** Estado dos destaques, para testes automatizados. */
  overlayState(): { selected: string | null; dots: string[]; rings: string[]; check: string | null; last: string[] } {
    const dots: string[] = [];
    const rings: string[] = [];
    for (const c of this.overlay.children) {
      if (c.userData.kind === 'dot') dots.push(c.userData.sq);
      if (c.userData.kind === 'ring') rings.push(c.userData.sq);
    }
    return { selected: this.selected, dots, rings, check: this.checkSq, last: this.lastMove ?? [] };
  }

  // ------------------------------------------------------------ entrada (mouse e toque)

  /** Casa da peça atingida (a cabeça da peça pode ficar sobre a casa de trás, por causa da inclinação) e casa do chão. */
  private pick(e: PointerEvent): { piece: string | null; floor: string | null } {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    let piece: string | null = null;
    const hits = this.raycaster.intersectObjects([...this.pieces.values()], false);
    if (hits.length) {
      for (const [sq, m] of this.pieces) if (m === hits[0].object) piece = sq;
    }
    const p = new THREE.Vector3();
    const floor = this.raycaster.ray.intersectPlane(this.plane, p) ? xzToSq(p.x, p.z) : null;
    return { piece, floor };
  }

  private pickPlane(e: PointerEvent, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }

  /** Casa sob o ponto (x, y) da tela, para testes automatizados. */
  screenPointOf(sq: string): { x: number; y: number } {
    const [x, z] = sqToXZ(sq);
    const v = new THREE.Vector3(x, 0, z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const { piece, floor } = this.pick(e);
    if (!piece && !floor) { this.clearSelection(); return; }
    try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético ou já liberado */ }
    // Com peça selecionada, um destino legal tem prioridade (pelo chão ou pela peça que será capturada)
    if (this.selected) {
      const tg = this.handlers.targets(this.selected);
      const dest = [floor, piece].find((s) => s && s !== this.selected && tg.some((t) => t.to === s));
      if (dest) {
        const from = this.selected;
        this.selected = null;
        this.refreshOverlay();
        this.handlers.onUserMove(from, dest, false);
        return;
      }
    }
    const sq = piece && this.handlers.canSelect(piece) ? piece : floor;
    if (sq && this.handlers.canSelect(sq)) {
      const mesh = this.pieces.get(sq);
      if (mesh) this.drag = { from: sq, mesh, startX: e.clientX, startY: e.clientY, active: false };
      this.selected = sq;
    } else {
      this.selected = null;
    }
    this.refreshOverlay();
  }

  private onMove(e: PointerEvent): void {
    if (!this.drag) return;
    if (!this.drag.active) {
      if (Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY) < 6) return;
      this.drag.active = true;
    }
    const p = this.pickPlane(e, 0.3);
    if (p) {
      this.drag.mesh.position.set(p.x, 0.3, p.z);
      const hs = xzToSq(p.x, p.z);
      if (hs !== this.hoverSq) {
        this.hoverSq = hs;
        this.refreshOverlay();
      }
      this.dirty = true;
    }
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    this.hoverSq = null;
    if (!d || !d.active) return;
    const p = this.pickPlane(e, 0);
    const to = p ? xzToSq(p.x, p.z) : null;
    if (to && to !== d.from && this.handlers.targets(d.from).some((t) => t.to === to)) {
      const [x, z] = sqToXZ(to);
      d.mesh.position.set(x, 0, z);
      this.selected = null;
      this.refreshOverlay();
      this.handlers.onUserMove(d.from, to, true);
    } else {
      void this.slide(d.mesh, d.from, 120, 0);
      this.refreshOverlay();
    }
  }

  private cancelDrag(): void {
    if (!this.drag) return;
    void this.slide(this.drag.mesh, this.drag.from, 120, 0);
    this.drag = null;
    this.hoverSq = null;
    this.refreshOverlay();
  }

  // ------------------------------------------------------------ laço de desenho

  private tick(t: number): void {
    if (this.tweens.length) {
      this.tweens = this.tweens.filter((tw) => !tw.update(t));
      this.dirty = true;
    }
    if (this.dirty || this.continuous) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
      this.frameTimes.push(t);
      if (this.frameTimes.length > 240) this.frameTimes.shift();
    }
  }

  /** Mede quadros por segundo desenhando sem parar durante `ms` (teste de desempenho). */
  measureFps(ms = 2000): Promise<{ fps: number; worstMs: number }> {
    this.continuous = true;
    this.frameTimes = [];
    return new Promise((resolve) => {
      setTimeout(() => {
        this.continuous = false;
        const ft = this.frameTimes;
        const fps = ft.length > 1 ? ((ft.length - 1) * 1000) / (ft[ft.length - 1] - ft[0]) : 0;
        let worst = 0;
        for (let i = 1; i < ft.length; i++) worst = Math.max(worst, ft[i] - ft[i - 1]);
        resolve({ fps: Math.round(fps * 10) / 10, worstMs: Math.round(worst * 10) / 10 });
      }, ms);
    });
  }

  isAnimating(): boolean {
    return this.tweens.length > 0;
  }

  pieceAt(sq: string): string | null {
    return (this.pieces.get(sq)?.userData.code as string) ?? null;
  }
}

let checkTex: THREE.Texture | null = null;
function checkTexture(): THREE.Texture {
  if (checkTex) return checkTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,40,40,0.95)');
  grad.addColorStop(0.45, 'rgba(255,60,60,0.6)');
  grad.addColorStop(1, 'rgba(255,60,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  checkTex = new THREE.CanvasTexture(c);
  checkTex.colorSpace = THREE.SRGBColorSpace;
  return checkTex;
}
