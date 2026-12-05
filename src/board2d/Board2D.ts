/**
 * Tabuleiro 2D no estilo da referência: mármore azul e branco, coordenadas dentro das casas,
 * peças planas com contorno. Animações por CSS transform (60 fps).
 * Camada de efeitos táticos em SVG: feixes, anéis, cadeado da cravada, etc.
 */
import { marbleImage, drawBoard } from '../board3d/marble';
import { pieceSvg } from './pieces2d';
import type { TacticId } from '../tactics/cards';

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
  canSelect(sq: string): boolean;
  targets(from: string): Target[];
  onUserMove(from: string, to: string, dropped: boolean): void;
}

/** Um efeito tático no tabuleiro. key/targets seguem o ThemeHit do analisador. */
export interface Effect {
  id: TacticId;
  side: 'attack' | 'defense';
  key: string;
  targets: string[];
}

const FILES = 'abcdefgh';
const SVGNS = 'http://www.w3.org/2000/svg';
const MOVE_MS = 170;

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
  .b2 { position: absolute; inset: 0; user-select: none; touch-action: none; border-radius: 4px; overflow: hidden; }
  .b2 canvas.bg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .b2 .layer { position: absolute; inset: 0; pointer-events: none; }
  .b2 .sqx { position: absolute; width: 12.5%; height: 12.5%; left: 0; top: 0; }
  .b2 .pc { position: absolute; width: 12.5%; height: 12.5%; left: 0; top: 0; will-change: transform; transition: transform ${MOVE_MS}ms cubic-bezier(.3,.7,.3,1); }
  .b2 .pc svg { width: 100%; height: 100%; display: block; filter: drop-shadow(0 1.5px 1px rgba(0,0,0,.25)); }
  .b2 .pc.drag { transition: none; z-index: 5; }
  .b2 .pc.drag svg { transform: scale(1.12); filter: drop-shadow(0 6px 6px rgba(0,0,0,.35)); }
  .b2 .pc.out { opacity: 0; transition: opacity 140ms; }
  .b2 .pc.dim { opacity: .35; }
  .b2 .pc.ghost { opacity: .55; filter: drop-shadow(0 0 6px #8fdcff) drop-shadow(0 0 2px #8fdcff); }
  .b2 .hl-last { background: rgba(255, 214, 90, .42); }
  .b2 .hl-sel { background: rgba(255, 214, 90, .62); }
  .b2 .hl-hover { box-shadow: inset 0 0 0 4px rgba(255,255,255,.75); }
  .b2 .hl-hang { background: radial-gradient(circle, rgba(230,45,40,.55) 0%, rgba(230,45,40,.38) 55%, rgba(230,45,40,.18) 100%); box-shadow: inset 0 0 0 3px rgba(210,40,35,.55); }
  .b2 .mark { opacity: .8; }
  .b2 .hl-check { background: radial-gradient(circle, rgba(255,40,40,.95) 0%, rgba(255,60,60,.55) 40%, rgba(255,60,60,0) 72%); }
  .b2 .dot::after { content: ''; position: absolute; left: 36%; top: 36%; width: 28%; height: 28%; border-radius: 50%; background: rgba(20, 32, 42, .26); }
  .b2 .ring::after { content: ''; position: absolute; inset: 3%; border-radius: 50%; border: 0.55vmin solid rgba(20, 32, 42, .26); }
  .b2 svg.fx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  @keyframes b2pulse { 0% { opacity: .95; } 50% { opacity: .45; } 100% { opacity: .95; } }
  @keyframes b2grow { 0% { transform: scale(.82); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
  @keyframes b2dash { to { stroke-dashoffset: -60; } }
  @keyframes b2shake { 0%,100% { transform: rotate(0); } 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
  .b2 .fx .pulse { animation: b2pulse 1.4s ease-in-out infinite; }
  .b2 .fx .grow { transform-box: fill-box; transform-origin: center; animation: b2grow .45s ease-out both; }
  .b2 .fx .flow { stroke-dasharray: 22 16; animation: b2dash 1.1s linear infinite; }
  .b2 .fx .lock { transform-box: fill-box; transform-origin: 50% 0%; animation: b2grow .45s ease-out both, b2shake 1.8s ease-in-out .5s infinite; }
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
  private pieces = new Map<string, HTMLDivElement>();
  private ghosts: HTMLDivElement[] = [];
  private flipped = false;
  private selected: string | null = null;
  private lastMove: [string, string] | null = null;
  private checkSq: string | null = null;
  private drag: { from: string; el: HTMLDivElement; sx: number; sy: number; active: boolean; pid: number } | null = null;
  private hoverSq: string | null = null;
  private effects: Effect[] = [];
  private animating = 0;
  private hanging: string[] = [];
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
    drawBoard(this.canvas, this.marble, false);
    const layer = () => { const d = document.createElement('div'); d.className = 'layer'; return d; };
    const svgLayer = () => {
      const s = document.createElementNS(SVGNS, 'svg') as SVGSVGElement;
      s.setAttribute('class', 'fx');
      s.setAttribute('viewBox', '0 0 800 800');
      return s;
    };
    this.hlLayer = layer();
    this.fxUnder = svgLayer();
    this.pcLayer = layer();
    this.dotLayer = layer();
    this.fxOver = svgLayer();
    this.markLayer = layer();
    this.arrowLayer = svgLayer();
    this.root.append(this.canvas, this.hlLayer, this.markLayer, this.fxUnder, this.pcLayer, this.dotLayer, this.fxOver, this.arrowLayer);
    container.appendChild(this.root);

    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => this.onMove(e));
    this.root.addEventListener('pointerup', (e) => this.onUp(e));
    this.root.addEventListener('pointercancel', () => this.cancelDrag());
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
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

  /** Centro da casa no sistema do SVG de efeitos (0..800). */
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
    drawBoard(this.canvas, this.marble, f);
    for (const [sq, el] of this.pieces) this.place(el, sq);
    this.refreshOverlay();
    this.drawEffects();
    this.drawAnnotations();
  }

  isFlipped(): boolean {
    return this.flipped;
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

  setPosition(fen: string): void {
    const want = parseFen(fen);
    for (const [sq, el] of this.pieces) {
      if (want.get(sq) !== el.dataset.code) {
        el.remove();
        this.pieces.delete(sq);
      }
    }
    for (const [sq, code] of want) {
      let el = this.pieces.get(sq);
      if (!el) {
        el = this.makePiece(code);
        el.style.transition = 'none';
        this.place(el, sq);
        void el.offsetWidth;
        el.style.transition = '';
        this.pieces.set(sq, el);
      } else {
        this.place(el, sq);
      }
      el.classList.remove('drag', 'dim');
    }
  }

  animateMove(mv: MoveAnim, fenAfter: string, animate = true): Promise<void> {
    this.selected = null;
    const el = this.pieces.get(mv.from);
    if (!el || !animate) {
      this.setPosition(fenAfter);
      this.refreshOverlay();
      return Promise.resolve();
    }
    const capSq = mv.enPassant ? mv.to[0] + mv.from[1] : mv.to;
    const victim = this.pieces.get(capSq);
    if (victim && victim !== el) {
      this.pieces.delete(capSq);
      victim.classList.add('out');
      setTimeout(() => victim.remove(), 160);
    }
    this.pieces.delete(mv.from);
    this.pieces.set(mv.to, el);
    el.style.zIndex = '4';
    this.place(el, mv.to);
    if (mv.castle) {
      const rank = mv.from[1];
      const ks = mv.to[0] === 'g';
      const rf = (ks ? 'h' : 'a') + rank;
      const rt = (ks ? 'f' : 'd') + rank;
      const rook = this.pieces.get(rf);
      if (rook) { this.pieces.delete(rf); this.pieces.set(rt, rook); this.place(rook, rt); }
    }
    this.animating++;
    this.refreshOverlay();
    return new Promise((resolve) => {
      setTimeout(() => {
        el.style.zIndex = '';
        this.animating--;
        this.setPosition(fenAfter);
        resolve();
      }, MOVE_MS + 20);
    });
  }

  isAnimating(): boolean {
    return this.animating > 0;
  }

  pieceAt(sq: string): string | null {
    return this.pieces.get(sq)?.dataset.code ?? null;
  }

  /** Mostra a posição dos fantasmas (linha da carta). null volta ao normal. */
  showGhost(ghostFen: string | null, realFen: string): void {
    for (const g of this.ghosts) g.remove();
    this.ghosts = [];
    for (const el of this.pieces.values()) el.classList.remove('dim');
    if (!ghostFen) return;
    const real = parseFen(realFen);
    const ghost = parseFen(ghostFen);
    for (const [sq, code] of ghost) {
      if (real.get(sq) === code) continue;
      const g = this.makePiece(code);
      g.classList.add('ghost');
      g.style.transition = 'none';
      this.place(g, sq);
      g.style.zIndex = '3';
      this.ghosts.push(g);
    }
    for (const [sq, el] of this.pieces) if (ghost.get(sq) !== real.get(sq)) el.classList.add('dim');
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

  /** Peças penduradas: a casa fica avermelhada (não é carta). */
  setHanging(squares: string[]): void {
    this.hanging = squares;
    this.refreshOverlay();
  }

  getHanging(): string[] {
    return this.hanging;
  }

  // ------------------------------------------------------------ anotações (botão direito)

  /** Cores: padrão laranja; Shift verde; Alt azul; Ctrl amarelo. */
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
    for (const [k, color] of this.arrows) this.drawArrow(k.slice(0, 2), k.slice(2, 4), color, 0.8);
    if (this.rdrag?.to && this.rdrag.to !== this.rdrag.from) this.drawArrow(this.rdrag.from, this.rdrag.to, this.rdrag.color, 0.65);
  }

  /** Seta grossa com ponta triangular; lance de cavalo vira seta em L. */
  private drawArrow(from: string, to: string, color: string, opacity: number): void {
    const [x1, y1] = this.center(from);
    const [x2, y2] = this.center(to);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const knight = (Math.abs(dx) === 100 && Math.abs(dy) === 200) || (Math.abs(dx) === 200 && Math.abs(dy) === 100);
    const pts: Array<[number, number]> = [[x1, y1]];
    if (knight) pts.push(Math.abs(dx) > Math.abs(dy) ? [x2, y1] : [x1, y2]);
    pts.push([x2, y2]);
    // Último segmento: a ponta termina perto do centro da casa de destino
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
    // Começa um pouco depois do centro da casa de origem, como no chess.com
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
    for (const sq of this.hanging) this.square('hl-hang', sq, this.hlLayer);
    if (this.checkSq) this.square('hl-check', this.checkSq, this.hlLayer);
    if (this.selected) {
      this.square('hl-sel', this.selected, this.hlLayer);
      for (const t of this.handlers.targets(this.selected)) this.square(t.capture ? 'ring' : 'dot', t.to, this.dotLayer);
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
    this.fxUnder.innerHTML = '';
    this.fxOver.innerHTML = '';
    const defs = this.el('defs', {}, this.fxUnder);
    const blur = this.el('filter', { id: 'b2glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    this.el('feGaussianBlur', { stdDeviation: 7 }, blur);
    for (const f of this.effects) this.drawEffect(f);
  }

  /** Feixe brilhante de a até b (por baixo das peças). */
  private beam(a: string, b: string, color: string): void {
    const [x1, y1] = this.center(a);
    const [x2, y2] = this.center(b);
    const g = this.el('g', { class: 'grow' }, this.fxUnder);
    this.el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 30, 'stroke-linecap': 'round', opacity: 0.55, filter: 'url(#b2glow)', class: 'pulse' }, g);
    this.el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 9, 'stroke-linecap': 'round', opacity: 0.95, class: 'flow' }, g);
  }

  /** Anel pulsante em volta da casa (por cima das peças). */
  private ring(sq: string, color: string, r = 44): void {
    const [x, y] = this.center(sq);
    const g = this.el('g', { class: 'grow' }, this.fxOver);
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': 7, class: 'pulse' }, g);
  }

  private glow(sq: string, color: string): void {
    const [x, y] = this.center(sq);
    this.el('circle', { cx: x, cy: y, r: 46, fill: color, opacity: 0.45, filter: 'url(#b2glow)', class: 'pulse' }, this.fxUnder);
  }

  /** Selo no canto superior direito da casa: cadeado, exclamação ou estrela. */
  private badge(sq: string, color: string, kind: 'lock' | '!' | 'x2'): void {
    const [cx, cy] = this.center(sq);
    // Cadeado e ×2 no canto superior direito; "!" no superior esquerdo, para não se cobrirem
    const x = kind === '!' ? cx - 30 : cx + 30;
    const y = cy - 32;
    const g = this.el('g', { class: kind === 'lock' ? 'lock' : 'grow' }, this.fxOver);
    this.el('circle', { cx: x, cy: y, r: 17, fill: color, stroke: '#1d2124', 'stroke-width': 3 }, g);
    if (kind === 'lock') {
      this.el('path', { d: `M${x - 6} ${y - 1} v-5 a6 6 0 0 1 12 0 v5`, fill: 'none', stroke: '#1d2124', 'stroke-width': 3.2 }, g);
      this.el('rect', { x: x - 9, y: y - 2, width: 18, height: 13, rx: 2.5, fill: '#1d2124' }, g);
    } else {
      const t = this.el('text', { x, y: y + 7, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 800, fill: '#1d2124', 'font-family': 'Segoe UI, system-ui, sans-serif' }, g);
      t.textContent = kind === '!' ? '!' : '×2';
    }
  }

  private drawEffect(f: Effect): void {
    const color = f.side === 'attack' ? '#ffc83a' : '#ff4d4d';
    const [t0, t1] = f.targets;
    switch (f.id) {
      case 'pin':
        // Feixe de quem crava até a peça de trás, cadeado na peça cravada e anel no alvo de trás
        if (t0 && t1) this.beam(t0, t1, color);
        this.glow(f.key, color);
        this.badge(f.key, color, 'lock');
        if (t1) this.ring(t1, color);
        break;
      case 'skewer':
        if (t1) this.beam(f.key, t1, color);
        if (t0) this.ring(t0, color);
        if (t1) this.ring(t1, color, 36);
        break;
      case 'fork':
        for (const t of f.targets) { this.beam(f.key, t, color); this.ring(t, color); }
        this.glow(f.key, color);
        this.badge(f.key, color, 'x2');
        break;
      case 'discoveredAttack':
      case 'discoveredCheck':
        if (t0 && t1) this.beam(t0, t1, color);
        this.glow(f.key, color);
        break;
      case 'doubleCheck':
        for (const t of f.targets) this.ring(t, color);
        this.glow(f.key, color);
        break;
      case 'trappedPiece':
        // Peça sem fuga: anel no alvo e feixe de quem o ataca
        for (const t of f.targets) this.beam(t, f.key, color);
        this.glow(f.key, color);
        this.ring(f.key, color);
        this.badge(f.key, color, '!');
        break;
      case 'removeDefender':
      case 'deflection':
      case 'attraction':
        this.glow(f.key, color);
        for (const t of f.targets) { this.beam(f.key, t, color); this.ring(t, color); }
        break;
      case 'mate':
      case 'backRankMate':
        for (const t of f.targets) { this.glow(t, '#ff3030'); this.ring(t, '#ff3030'); }
        this.glow(f.key, color);
        break;
      default:
        this.glow(f.key, color);
        this.ring(f.key, color);
    }
  }

  // ------------------------------------------------------------ entrada

  private onDown(e: PointerEvent): void {
    const sq = this.sqAt(e.clientX, e.clientY);
    if (!sq) return;
    if (e.button === 2) {
      // Botão direito: começa uma marcação (clique) ou seta (arrasto)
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
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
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
        // Clique: marca/desmarca a casa (mesma cor desmarca, outra cor troca)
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

  /** Mede quadros por segundo durante uma animação contínua (teste de desempenho). */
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
