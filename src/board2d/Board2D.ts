/**
 * Tabuleiro 2D em mármore azul e branco com coordenadas legíveis em ambas orientações,
 * peças cburnett, animações ágeis (60 fps) e efeitos de impacto não-bloqueantes
 * (captura, xeque, promoção, golpe tático executado).
 */
import { marbleImage, drawBoard } from '../board3d/marble';
import { pieceSvg } from './pieces2d';
import { paintEffects } from './effects';
import type { TacticId } from '../tactics/cards';

export interface MoveAnim {
  from: string;
  to: string;
  castle?: boolean;
  enPassant?: boolean;
  capture?: boolean;
  check?: boolean;
  promotion?: boolean;
}

export interface Target {
  to: string;
  capture: boolean;
}

export interface BoardHandlers {
  canSelect(sq: string): boolean;
  targets(from: string): Target[];
  onUserMove(from: string, to: string, dropped: boolean): void;
  /** Botão direito no tabuleiro (cancela premove). */
  onCancel?(): void;
}

/** Um efeito tático no tabuleiro. key/targets seguem o ThemeHit do analisador. */
export interface Effect {
  id: TacticId;
  side: 'attack' | 'defense';
  key: string;
  targets: string[];
  /** 'state': situação já presente no tabuleiro; 'tactic': linha encontrada pela análise. */
  kind?: 'tactic' | 'state';
  /** Casa legal para onde a peça que sai da linha vai (fantasma do ataque descoberto e da espetada). */
  dest?: string;
}

export type BurstKind = 'move' | 'capture' | 'check' | 'promote' | 'tactic';
export type FxIntensity = 'full' | 'subtle';

const FILES = 'abcdefgh';
const SVGNS = 'http://www.w3.org/2000/svg';
const MOVE_MS = 185;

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

let stylesAdded = false;
function addStyles(): void {
  if (stylesAdded) return;
  stylesAdded = true;
  const css = `
  .b2 { position: absolute; inset: 0; user-select: none; touch-action: none; border-radius: 6px; overflow: hidden; }
  .b2 canvas.bg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .b2 .layer { position: absolute; inset: 0; pointer-events: none; }
  .b2 .sqx { position: absolute; width: 12.5%; height: 12.5%; left: 0; top: 0; }
  .b2 .pc { position: absolute; width: 12.5%; height: 12.5%; left: 0; top: 0; will-change: transform;
    transition: transform ${MOVE_MS}ms cubic-bezier(.22, 1, .36, 1); cursor: grab; }
  .b2 .pc svg { width: 100%; height: 100%; display: block;
    filter: drop-shadow(0 2px 2px rgba(6, 14, 24, .32));
    transition: transform .14s cubic-bezier(.22, 1, .36, 1), filter .14s ease; }
  .b2 .pc.drag { transition: none; z-index: 7; cursor: grabbing; }
  .b2 .pc.drag svg { transform: scale(1.13) translateY(-3%); filter: drop-shadow(0 10px 10px rgba(4, 10, 18, .48)); }
  .b2 .pc.out { opacity: 0; transition: transform ${MOVE_MS}ms cubic-bezier(.4, 0, .2, 1), opacity ${Math.round(MOVE_MS * 0.85)}ms ease-in; }
  .b2 .pc.out svg { transform: scale(.62); opacity: 0; transition: transform ${Math.round(MOVE_MS * 0.85)}ms ease-in, opacity ${Math.round(MOVE_MS * 0.8)}ms ease-in; }
  .b2 .pc.in svg { animation: b2pcIn 240ms cubic-bezier(.2, 1.15, .36, 1) both; }
  .b2 .pc.dim { opacity: .28; transition: transform ${MOVE_MS}ms cubic-bezier(.22, 1, .36, 1), opacity .18s; }
  .b2 .pc.ghost { opacity: .68; z-index: 3; filter: drop-shadow(0 0 7px #7ad6ff) drop-shadow(0 2px 4px rgba(5, 16, 28, .55));
    transition: transform ${MOVE_MS + 130}ms cubic-bezier(.25, .85, .3, 1), opacity .22s; }
  .b2 .pc.ghost.same { opacity: 0; }
  .b2 .pc.king-shake svg { animation: b2kingShake 320ms cubic-bezier(.36,.07,.19,.97) both; }
  @keyframes b2pcIn { 0% { transform: scale(.55); opacity: 0; } 70% { transform: scale(1.07); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
  @keyframes b2kingShake {
    0%, 100% { transform: translate(0, 0) rotate(0); }
    18% { transform: translate(-5%, 0) rotate(-4deg); }
    38% { transform: translate(5%, 0) rotate(4deg); }
    58% { transform: translate(-3.5%, 0) rotate(-2.5deg); }
    78% { transform: translate(2.5%, 0) rotate(1.5deg); }
  }

  .b2 .hl-last { background: rgba(247, 206, 86, .42); }
  .b2 .hl-sel { background: rgba(255, 212, 74, .58); box-shadow: inset 0 0 0 2px rgba(255, 232, 148, .85); }
  .b2 .hl-pre { background: rgba(240, 86, 68, .54); box-shadow: inset 0 0 0 3px rgba(205, 42, 34, .65); }
  .b2 .hl-hover { box-shadow: inset 0 0 0 4px rgba(255, 255, 255, .86); background: rgba(255, 255, 255, .14); }
  .b2 .hl-tac {
    background: radial-gradient(circle, rgba(255, 214, 74, .34) 0%, rgba(255, 184, 36, .12) 70%, transparent 100%);
    box-shadow: inset 0 0 0 3.5px rgba(255, 208, 66, .95), inset 0 0 20px 4px rgba(255, 185, 38, .52);
    animation: b2tac 1.45s ease-in-out infinite;
  }
  @keyframes b2tac { 0%, 100% { opacity: .62; } 50% { opacity: 1; } }
  .b2 .hl-hang {
    background: radial-gradient(circle, rgba(232, 42, 36, .58) 0%, rgba(226, 40, 36, .34) 55%, rgba(226, 40, 36, .12) 100%);
    box-shadow: inset 0 0 0 3px rgba(215, 38, 32, .62);
  }
  .b2 .mark { opacity: .78; }
  .b2 .hl-check {
    background: radial-gradient(circle, rgba(255, 34, 34, .95) 0%, rgba(255, 52, 52, .56) 44%, rgba(255, 52, 52, 0) 74%);
    animation: b2checkPulse 1.3s ease-in-out infinite;
  }
  @keyframes b2checkPulse { 0%, 100% { opacity: .82; } 50% { opacity: 1; } }

  .b2 .dot::after {
    content: ''; position: absolute; left: 35%; top: 35%; width: 30%; height: 30%; border-radius: 50%;
    background: rgba(16, 28, 40, .28); transition: transform .12s ease, background .12s ease;
  }
  .b2 .dot.aim::after { transform: scale(1.32); background: rgba(16, 28, 40, .42); }
  .b2 .ring::after {
    content: ''; position: absolute; inset: 4%; border-radius: 50%;
    border: max(4px, 0.55vmin) solid rgba(16, 28, 40, .28); transition: transform .12s ease, border-color .12s ease;
  }
  .b2 .ring.aim::after { transform: scale(1.04); border-color: rgba(220, 48, 40, .52); }

  .b2 svg.fx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .b2 svg.fx-burst { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; z-index: 6; }

  @keyframes b2pulse { 0% { opacity: .95; } 50% { opacity: .48; } 100% { opacity: .95; } }
  @keyframes b2grow { 0% { transform: scale(.82); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
  @keyframes b2dash { to { stroke-dashoffset: -64; } }
  @keyframes b2shake { 0%,100% { transform: rotate(0); } 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
  @keyframes b2ringOut {
    0% { opacity: .95; transform: scale(.28); }
    100% { opacity: 0; transform: scale(1.62); }
  }
  @keyframes b2ringSoft {
    0% { opacity: .55; transform: scale(.52); }
    100% { opacity: 0; transform: scale(1.18); }
  }
  @keyframes b2sparkFly {
    0% { opacity: 1; transform: translate(0, 0) scale(1); }
    100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(.35); }
  }
  .b2 .burst-ring { transform-box: fill-box; transform-origin: center; animation: b2ringOut 440ms cubic-bezier(.16, 1, .3, 1) forwards; }
  .b2 .burst-soft { transform-box: fill-box; transform-origin: center; animation: b2ringSoft 280ms ease-out forwards; }
  .b2 .burst-spark { transform-box: fill-box; transform-origin: center; animation: b2sparkFly 460ms cubic-bezier(.18, .9, .3, 1) forwards; }
  .b2.fx-subtle .burst-spark { display: none; }
  .b2 .fx .pulse { animation: b2pulse 1.4s ease-in-out infinite; }
  .b2 .fx .grow { transform-box: fill-box; transform-origin: center; animation: b2grow .4s ease-out both; }
  .b2 .fx .flow { stroke-dasharray: 20 14; animation: b2dash 1s linear infinite; }
  `;
  const el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
}

export class Board2D {
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private marble: ImageData;
  private hlLayer: HTMLDivElement;
  private fxUnder: SVGSVGElement;
  private pcLayer: HTMLDivElement;
  private dotLayer: HTMLDivElement;
  private fxOver: SVGSVGElement;
  private fxBurst: SVGSVGElement;
  private pieces = new Map<string, HTMLDivElement>();
  private ghosts = new Map<string, HTMLDivElement>();
  private flipped = false;
  private selected: string | null = null;
  private lastMove: [string, string] | null = null;
  private premove: [string, string] | null = null;
  private checkSq: string | null = null;
  private drag: { from: string; el: HTMLDivElement; sx: number; sy: number; active: boolean; pid: number } | null = null;
  private hoverSq: string | null = null;
  private effects: Effect[] = [];
  private animating = 0;
  private hanging: string[] = [];
  private tacticSq: string[] = [];
  private intensity: FxIntensity = 'full';
  // Anotações com o botão direito: casas marcadas e setas (chave "e2e4"), cada uma com sua cor
  private marks = new Map<string, string>();
  private arrows = new Map<string, string>();
  private rdrag: { from: string; color: string; to: string | null } | null = null;
  private markLayer!: HTMLDivElement;
  private arrowLayer!: SVGSVGElement;

  constructor(container: HTMLElement, private handlers: BoardHandlers) {
    addStyles();
    this.root = document.createElement('div');
    this.root.className = 'b2';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'bg';
    this.marble = marbleImage(1024);
    this.canvas.width = this.canvas.height = 1024;
    drawBoard(this.canvas, this.marble, false, true);
    const layer = () => { const d = document.createElement('div'); d.className = 'layer'; return d; };
    const svgLayer = (cls = 'fx') => {
      const s = document.createElementNS(SVGNS, 'svg') as SVGSVGElement;
      s.setAttribute('class', cls);
      s.setAttribute('viewBox', '0 0 800 800');
      return s;
    };
    this.hlLayer = layer();
    this.fxUnder = svgLayer();
    this.pcLayer = layer();
    this.dotLayer = layer();
    this.fxOver = svgLayer();
    this.fxBurst = svgLayer('fx-burst');
    this.markLayer = layer();
    this.arrowLayer = svgLayer();
    this.root.append(this.canvas, this.hlLayer, this.markLayer, this.fxUnder, this.pcLayer, this.dotLayer, this.fxOver, this.fxBurst, this.arrowLayer);
    container.appendChild(this.root);

    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => this.onMove(e));
    this.root.addEventListener('pointerup', (e) => this.onUp(e));
    this.root.addEventListener('pointercancel', () => this.cancelDrag());
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setIntensity(level: FxIntensity): void {
    this.intensity = level;
    this.root.classList.toggle('fx-subtle', level === 'subtle');
  }

  // ------------------------------------------------------------ geometria

  private colRow(sq: string): [number, number] {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]) - 1;
    return this.flipped ? [7 - f, r] : [f, 7 - r];
  }

  private place(el: HTMLElement, sq: string): void {
    const [c, r] = this.colRow(sq);
    el.style.transform = `translate(${c * 100}%, ${r * 100}%)`;
  }

  private center(sq: string): [number, number] {
    const [c, r] = this.colRow(sq);
    return [c * 100 + 50, r * 100 + 50];
  }

  private sqAt(clientX: number, clientY: number): string | null {
    const b = this.root.getBoundingClientRect();
    const c = Math.floor(((clientX - b.left) / b.width) * 8);
    const r = Math.floor(((clientY - b.top) / b.height) * 8);
    if (c < 0 || c > 7 || r < 0 || r > 7) return null;
    const f = this.flipped ? 7 - c : c;
    const rank = this.flipped ? r : 7 - r;
    return FILES[f] + (rank + 1);
  }

  screenPointOf(sq: string): { x: number; y: number } {
    const b = this.root.getBoundingClientRect();
    const [c, r] = this.colRow(sq);
    return { x: b.left + ((c + 0.5) / 8) * b.width, y: b.top + ((r + 0.5) / 8) * b.height };
  }

  setFlipped(f: boolean): void {
    if (f === this.flipped) return;
    this.flipped = f;
    drawBoard(this.canvas, this.marble, f, true);
    // Reposiciona imediatamente sem cruzamento caótico de peças pela tela
    for (const [sq, el] of this.pieces) {
      el.style.transition = 'none';
      this.place(el, sq);
    }
    for (const [sq, el] of this.ghosts) {
      el.style.transition = 'none';
      this.place(el, sq);
    }
    void this.root.offsetWidth;
    for (const el of this.pieces.values()) el.style.transition = '';
    for (const el of this.ghosts.values()) el.style.transition = '';
    this.refreshOverlay();
    this.drawEffects();
    this.drawAnnotations();
  }

  isFlipped(): boolean {
    return this.flipped;
  }

  // ------------------------------------------------------------ impactos não-bloqueantes (juice)

  /**
   * Dispara feedback visual instantâneo (sem bloquear entrada nem atrasar o ritmo da partida).
   */
  triggerBurst(sq: string, kind: BurstKind): void {
    if (!sq || sq.length !== 2) return;
    const [cx, cy] = this.center(sq);
    const g = this.el('g', {}, this.fxBurst);

    if (kind === 'move') {
      this.el('circle', {
        cx, cy, r: 42, fill: 'none', stroke: 'rgba(255, 224, 130, .75)', 'stroke-width': 3.5, class: 'burst-soft',
      }, g);
      window.setTimeout(() => g.remove(), 320);
      return;
    }

    const palette: Record<Exclude<BurstKind, 'move'>, { ring: string; spark: string; count: number; dist: number; rings: number }> = {
      capture: { ring: '#ffd36b', spark: '#fff1c2', count: 8, dist: 56, rings: 1 },
      check: { ring: '#ff3b30', spark: '#ff8a80', count: 8, dist: 62, rings: 2 },
      promote: { ring: '#ffd64f', spark: '#fff7cc', count: 12, dist: 72, rings: 2 },
      tactic: { ring: '#ffd24d', spark: '#fff2a8', count: 14, dist: 78, rings: 2 },
    };
    const cfg = palette[kind];

    for (let i = 0; i < cfg.rings; i++) {
      const c = this.el('circle', {
        cx, cy, r: 46, fill: 'none', stroke: cfg.ring, 'stroke-width': i === 0 ? 5.5 : 3.5, class: 'burst-ring',
      }, g);
      if (i > 0) c.style.animationDelay = `${i * 75}ms`;
    }

    if (this.intensity === 'full') {
      for (let i = 0; i < cfg.count; i++) {
        const ang = (i / cfg.count) * Math.PI * 2 + (i % 2) * 0.22;
        const d = cfg.dist * (0.72 + (i % 3) * 0.16);
        const ln = this.el('line', {
          x1: cx + Math.cos(ang) * 14,
          y1: cy + Math.sin(ang) * 14,
          x2: cx + Math.cos(ang) * 26,
          y2: cy + Math.sin(ang) * 26,
          stroke: cfg.spark,
          'stroke-width': kind === 'tactic' ? 4.2 : 3.4,
          'stroke-linecap': 'round',
          class: 'burst-spark',
        }, g);
        ln.style.setProperty('--dx', `${(Math.cos(ang) * d).toFixed(1)}px`);
        ln.style.setProperty('--dy', `${(Math.sin(ang) * d).toFixed(1)}px`);
      }
    }

    if (kind === 'check' && this.intensity === 'full') {
      const kingEl = this.pieces.get(sq);
      if (kingEl) {
        kingEl.classList.remove('king-shake');
        void kingEl.offsetWidth;
        kingEl.classList.add('king-shake');
        window.setTimeout(() => kingEl.classList.remove('king-shake'), 360);
      }
    }

    window.setTimeout(() => g.remove(), 580);
  }

  // ------------------------------------------------------------ peças

  private makePiece(code: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'pc';
    el.dataset.code = code;
    el.innerHTML = pieceSvg(code);
    this.pcLayer.appendChild(el);
    return el;
  }

  private sync(map: Map<string, HTMLDivElement>, fen: string, animate: boolean, extraClass = ''): boolean {
    const want = parseFen(fen);
    const gone: Array<[string, HTMLDivElement]> = [];
    for (const [sq, el] of map) if (want.get(sq) !== el.dataset.code) gone.push([sq, el]);
    const added: Array<[string, string]> = [];
    for (const [sq, code] of want) if (map.get(sq)?.dataset.code !== code) added.push([sq, code]);
    for (const [sq] of gone) map.delete(sq);
    const dist = (a: string, b: string) => Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), Number(a[1]) - Number(b[1]));
    const pairs: Array<[number, number, number]> = [];
    gone.forEach(([gs, el], i) => added.forEach(([as, code], j) => { if (el.dataset.code === code) pairs.push([dist(gs, as), i, j]); }));
    pairs.sort((a, b) => a[0] - b[0]);
    const usedG = new Set<number>();
    const usedA = new Set<number>();
    let moved = false;
    for (const [, i, j] of pairs) {
      if (usedG.has(i) || usedA.has(j)) continue;
      usedG.add(i); usedA.add(j);
      const el = gone[i][1];
      const to = added[j][0];
      map.set(to, el);
      el.classList.remove('drag', 'out');
      if (animate) {
        el.style.zIndex = '4';
        moved = true;
        window.setTimeout(() => { if (map.get(to) === el) el.style.zIndex = ''; }, MOVE_MS + 30);
      } else {
        el.style.transition = 'none';
      }
      this.place(el, to);
      if (!animate) { void el.offsetWidth; el.style.transition = ''; }
    }
    gone.forEach(([, el], i) => {
      if (usedG.has(i)) return;
      if (animate) { el.classList.add('out'); window.setTimeout(() => el.remove(), MOVE_MS); } else el.remove();
    });
    added.forEach(([sq, code], j) => {
      if (usedA.has(j)) return;
      const el = this.makePiece(code);
      if (extraClass) el.classList.add(...extraClass.split(' '));
      el.style.transition = 'none';
      this.place(el, sq);
      void el.offsetWidth;
      el.style.transition = '';
      if (animate) { el.classList.add('in'); window.setTimeout(() => el.classList.remove('in'), 260); }
      map.set(sq, el);
    });
    for (const el of map.values()) el.classList.remove('drag');
    return moved;
  }

  setPosition(fen: string, animate = false): Promise<void> {
    for (const el of this.pieces.values()) el.classList.remove('dim');
    const moved = this.sync(this.pieces, fen, animate);
    if (!animate || !moved) return Promise.resolve();
    this.animating++;
    return new Promise((resolve) => window.setTimeout(() => { this.animating--; resolve(); }, MOVE_MS + 15));
  }

  animateMove(mv: MoveAnim, fenAfter: string, animate = true): Promise<void> {
    this.selected = null;
    const p = this.setPosition(fenAfter, animate);
    this.refreshOverlay();
    const delay = animate ? Math.round(MOVE_MS * 0.78) : 0;
    window.setTimeout(() => {
      if (mv.promotion) this.triggerBurst(mv.to, 'promote');
      else if (mv.capture) this.triggerBurst(mv.to, 'capture');
      else this.triggerBurst(mv.to, 'move');
    }, delay);
    return p;
  }

  isAnimating(): boolean {
    return this.animating > 0;
  }

  pieceAt(sq: string): string | null {
    return this.pieces.get(sq)?.dataset.code ?? null;
  }

  showGhost(ghostFen: string | null, realFen: string): void {
    if (!ghostFen) {
      for (const g of this.ghosts.values()) { g.classList.add('out'); window.setTimeout(() => g.remove(), MOVE_MS); }
      this.ghosts.clear();
      for (const el of this.pieces.values()) el.classList.remove('dim');
      return;
    }
    const real = parseFen(realFen);
    if (!this.ghosts.size) this.sync(this.ghosts, realFen, false, 'ghost');
    this.sync(this.ghosts, ghostFen, true, 'ghost');
    const ghost = parseFen(ghostFen);
    for (const [sq, g] of this.ghosts) {
      g.classList.add('ghost');
      g.classList.toggle('same', real.get(sq) === g.dataset.code);
    }
    for (const [sq, el] of this.pieces) el.classList.toggle('dim', ghost.get(sq) !== real.get(sq));
  }

  // ------------------------------------------------------------ destaques

  setLastMove(from: string | null, to: string | null): void {
    this.lastMove = from && to ? [from, to] : null;
    this.refreshOverlay();
  }

  setPremove(from: string | null, to: string | null): void {
    this.premove = from && to ? [from, to] : null;
    this.refreshOverlay();
  }

  getPremove(): string[] | null {
    return this.premove;
  }

  setCheck(sq: string | null, pulse = false): void {
    const changed = sq && sq !== this.checkSq;
    this.checkSq = sq;
    this.refreshOverlay();
    if (pulse && sq && changed) this.triggerBurst(sq, 'check');
  }

  clearSelection(): void {
    this.selected = null;
    this.refreshOverlay();
  }

  setTacticSquares(squares: string[]): void {
    this.tacticSq = squares;
    this.refreshOverlay();
  }

  setHanging(squares: string[]): void {
    this.hanging = squares;
    this.refreshOverlay();
  }

  getHanging(): string[] {
    return this.hanging;
  }

  // ------------------------------------------------------------ anotações (botão direito)

  private annColor(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }, kind: 'mark' | 'arrow'): string {
    if (e.shiftKey) return kind === 'mark' ? 'rgb(172,206,89)' : 'rgb(159,207,63)';
    if (e.altKey) return kind === 'mark' ? 'rgb(82,176,220)' : 'rgb(72,193,249)';
    if (e.ctrlKey || e.metaKey) return kind === 'mark' ? 'rgb(255,213,64)' : 'rgb(255,200,40)';
    return kind === 'mark' ? 'rgb(235,97,80)' : 'rgb(255,170,0)';
  }

  clearAnnotations(): void {
    if (!this.marks.size && !this.arrows.size && !this.rdrag) return;
    this.marks.clear();
    this.arrows.clear();
    this.rdrag = null;
    this.drawAnnotations();
  }

  annotations(): { marks: string[]; arrows: string[] } {
    return { marks: [...this.marks.keys()], arrows: [...this.arrows.keys()] };
  }

  private drawAnnotations(): void {
    this.markLayer.innerHTML = '';
    for (const [sq, color] of this.marks) {
      const d = document.createElement('div');
      d.className = 'sqx mark';
      d.dataset.sq = sq;
      d.style.background = color;
      this.place(d, sq);
      this.markLayer.appendChild(d);
    }
    this.arrowLayer.innerHTML = '';
    for (const [k, color] of this.arrows) this.drawArrow(k.slice(0, 2), k.slice(2, 4), color, 0.82);
    if (this.rdrag?.to && this.rdrag.to !== this.rdrag.from) this.drawArrow(this.rdrag.from, this.rdrag.to, this.rdrag.color, 0.65);
  }

  private drawArrow(from: string, to: string, color: string, opacity: number): void {
    const [x1, y1] = this.center(from);
    const [x2, y2] = this.center(to);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const knight = (Math.abs(dx) === 100 && Math.abs(dy) === 200) || (Math.abs(dx) === 200 && Math.abs(dy) === 100);
    const pts: Array<[number, number]> = [[x1, y1]];
    if (knight) pts.push(Math.abs(dx) > Math.abs(dy) ? [x2, y1] : [x1, y2]);
    pts.push([x2, y2]);
    const [px, py] = pts[pts.length - 2];
    const len = Math.hypot(x2 - px, y2 - py);
    const ux = (x2 - px) / len;
    const uy = (y2 - py) / len;
    const SHAFT = 18;
    const HEAD_W = 46;
    const HEAD_L = 38;
    const tipX = x2 - ux * 8;
    const tipY = y2 - uy * 8;
    const baseX = tipX - ux * HEAD_L;
    const baseY = tipY - uy * HEAD_L;
    const g = this.el('g', { opacity }, this.arrowLayer as unknown as SVGElement);
    const shaft = [...pts.slice(0, -1), [baseX + ux * 1, baseY + uy * 1]] as Array<[number, number]>;
    const [sx0, sy0] = shaft[0];
    const [sx1, sy1] = shaft[1];
    const sl = Math.hypot(sx1 - sx0, sy1 - sy0) || 1;
    shaft[0] = [sx0 + ((sx1 - sx0) / sl) * 22, sy0 + ((sy1 - sy0) / sl) * 22];
    this.el('polyline', {
      points: shaft.map((p) => p.join(',')).join(' '), fill: 'none', stroke: color,
      'stroke-width': SHAFT, 'stroke-linejoin': 'miter', 'stroke-linecap': 'butt',
    }, g);
    const nx = -uy;
    const ny = ux;
    this.el('polygon', {
      points: `${tipX},${tipY} ${baseX + nx * HEAD_W / 2},${baseY + ny * HEAD_W / 2} ${baseX - nx * HEAD_W / 2},${baseY - ny * HEAD_W / 2}`,
      fill: color,
    }, g);
  }

  private square(cls: string, sq: string, layer: HTMLElement): void {
    const d = document.createElement('div');
    d.className = 'sqx ' + cls;
    d.dataset.sq = sq;
    this.place(d, sq);
    layer.appendChild(d);
  }

  private refreshOverlay(): void {
    this.hlLayer.innerHTML = '';
    this.dotLayer.innerHTML = '';
    if (this.lastMove) for (const sq of this.lastMove) this.square('hl-last', sq, this.hlLayer);
    if (this.premove) for (const sq of this.premove) this.square('hl-pre', sq, this.hlLayer);
    for (const sq of this.hanging) this.square('hl-hang', sq, this.hlLayer);
    for (const sq of this.tacticSq) if (sq !== this.selected) this.square('hl-tac', sq, this.hlLayer);
    if (this.checkSq) this.square('hl-check', this.checkSq, this.hlLayer);
    if (this.selected) {
      this.square('hl-sel', this.selected, this.hlLayer);
      for (const t of this.handlers.targets(this.selected)) {
        const aim = this.drag?.active && this.hoverSq === t.to ? ' aim' : '';
        this.square((t.capture ? 'ring' : 'dot') + aim, t.to, this.dotLayer);
      }
    }
    if (this.drag?.active && this.hoverSq) this.square('hl-hover', this.hoverSq, this.dotLayer);
  }

  overlayState(): { selected: string | null; dots: string[]; rings: string[]; check: string | null; last: string[] } {
    const pick = (cls: string) => [...this.dotLayer.querySelectorAll('.' + cls)].map((e) => (e as HTMLElement).dataset.sq!);
    return { selected: this.selected, dots: pick('dot'), rings: pick('ring'), check: this.checkSq, last: this.lastMove ?? [] };
  }

  // ------------------------------------------------------------ efeitos táticos

  setEffects(fx: Effect[]): void {
    this.effects = fx;
    this.drawEffects();
  }

  getEffects(): Effect[] {
    return this.effects;
  }

  private el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: SVGElement): SVGElementTagNameMap[K] {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    parent.appendChild(e);
    return e;
  }

  private drawEffects(): void {
    paintEffects({
      under: this.fxUnder,
      over: this.fxOver,
      center: (sq) => this.center(sq),
      pieceEl: (sq) => this.pieces.get(sq),
    }, this.effects, this.pieces.values());
  }

  // ------------------------------------------------------------ entrada

  private onDown(e: PointerEvent): void {
    const sq = this.sqAt(e.clientX, e.clientY);
    if (!sq) return;
    if (e.button === 2) {
      if (this.premove || this.selected) {
        this.selected = null;
        this.handlers.onCancel?.();
        this.refreshOverlay();
        return;
      }
      this.rdrag = { from: sq, color: this.annColor(e, 'arrow'), to: sq };
      try { this.root.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético */ }
      return;
    }
    if (e.button !== 0) return;
    this.clearAnnotations();
    if (this.selected && sq !== this.selected && this.handlers.targets(this.selected).some((t) => t.to === sq)) {
      const from = this.selected;
      this.selected = null;
      this.refreshOverlay();
      this.handlers.onUserMove(from, sq, false);
      return;
    }
    if (this.handlers.canSelect(sq)) {
      const el = this.pieces.get(sq);
      if (el) {
        this.drag = { from: sq, el, sx: e.clientX, sy: e.clientY, active: false, pid: e.pointerId };
        try { this.root.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético */ }
      }
      this.selected = sq;
    } else {
      this.selected = null;
    }
    this.refreshOverlay();
  }

  private onMove(e: PointerEvent): void {
    if (this.rdrag) {
      const to = this.sqAt(e.clientX, e.clientY);
      if (to !== this.rdrag.to) { this.rdrag.to = to; this.drawAnnotations(); }
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.active = true;
      d.el.classList.add('drag');
    }
    const b = this.root.getBoundingClientRect();
    const size = b.width / 8;
    d.el.style.transform = `translate(${e.clientX - b.left - size / 2}px, ${e.clientY - b.top - size / 2}px)`;
    const hs = this.sqAt(e.clientX, e.clientY);
    if (hs !== this.hoverSq) {
      this.hoverSq = hs;
      this.refreshOverlay();
    }
  }

  private onUp(e: PointerEvent): void {
    if (this.rdrag) {
      const r = this.rdrag;
      this.rdrag = null;
      const to = this.sqAt(e.clientX, e.clientY);
      if (to && to === r.from) {
        const c = this.annColor(e, 'mark');
        if (this.marks.get(to) === c) this.marks.delete(to); else this.marks.set(to, c);
      } else if (to) {
        const k = r.from + to;
        if (this.arrows.get(k) === r.color) this.arrows.delete(k); else this.arrows.set(k, r.color);
      }
      this.drawAnnotations();
      return;
    }
    const d = this.drag;
    this.drag = null;
    this.hoverSq = null;
    if (!d || !d.active) return;
    d.el.classList.remove('drag');
    const to = this.sqAt(e.clientX, e.clientY);
    if (to && to !== d.from && this.handlers.targets(d.from).some((t) => t.to === to)) {
      d.el.style.transition = 'none';
      this.place(d.el, to);
      void d.el.offsetWidth;
      d.el.style.transition = '';
      this.selected = null;
      this.refreshOverlay();
      this.handlers.onUserMove(d.from, to, true);
    } else {
      this.place(d.el, d.from);
      this.refreshOverlay();
    }
  }

  private cancelDrag(): void {
    if (this.rdrag) { this.rdrag = null; this.drawAnnotations(); }
    if (!this.drag) return;
    this.drag.el.classList.remove('drag');
    this.place(this.drag.el, this.drag.from);
    this.drag = null;
    this.hoverSq = null;
    this.refreshOverlay();
  }

  measureFps(ms = 2000): Promise<{ fps: number; worstMs: number }> {
    return new Promise((resolve) => {
      const times: number[] = [];
      const t0 = performance.now();
      const f = (t: number) => {
        times.push(t);
        if (t - t0 < ms) requestAnimationFrame(f);
        else {
          let worst = 0;
          for (let i = 1; i < times.length; i++) worst = Math.max(worst, times[i] - times[i - 1]);
          const fps = ((times.length - 1) * 1000) / (times[times.length - 1] - times[0]);
          resolve({ fps: Math.round(fps * 10) / 10, worstMs: Math.round(worst * 10) / 10 });
        }
      };
      requestAnimationFrame(f);
    });
  }
}
