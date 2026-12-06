/**
 * Efeitos visuais de cada tática no tabuleiro (SVG, viewBox 800, casa = 100).
 * Cada efeito é uma pequena cena em etapas que se repete num ciclo, contando o que acontece:
 *   cravada   = corrente de gelo nasce de quem crava, a peça congela, tenta sair e não consegue,
 *               a linha até a peça de trás mostra o que ficaria exposto
 *   espetada  = quem espeta carrega um laser, o raio acerta a peça da frente, ela foge (fantasma)
 *               e o raio segue até a peça de trás, que explode
 *   garfo     = a peça salta, os dentes do garfo saem até os alvos e as miras travam em cada um
 *   descoberto= cortina na peça da frente, ela sai do caminho (fantasma) e o raio-x atinge o alvo
 *   xeque duplo = dois raios caem no rei, um depois do outro, e o rei treme
 *   peça presa = as barras da jaula caem uma a uma, o cadeado fecha e a peça se debate
 *   remover o defensor = elo verde de proteção, o escudo racha e se estilhaça, a peça protegida fica exposta
 *   desvio    = elásticos esticando o defensor até arrebentar
 *   atração   = ondas de ímã puxam a peça (fantasma) para a casa
 *   promoção  = rastro de luz, o peão (fantasma) sobe e vira dama com explosão dourada
 *   corredor  = barreira fecha a fileira do rei, a torre (fantasma) entra e a mira trava no rei
 *   mate      = a mira se fecha no rei e a coroa racha
 * A cor do lado (dourado = sua chance, vermelho = ameaça) aparece nos selos, anéis e miras.
 */
import type { Effect } from './Board2D';
import { pieceSvg } from './pieces2d';

const SVGNS = 'http://www.w3.org/2000/svg';
const GOLD = '#ffc83a';
const RED = '#ff4d4d';
/** Duração de um ciclo da cena (s). Todas as partes usam o mesmo ciclo e ficam sincronizadas. */
const T = 3.6;

export interface FxCtx {
  under: SVGSVGElement;
  over: SVGSVGElement;
  center(sq: string): [number, number];
  pieceEl(sq: string): HTMLElement | undefined;
}

// ---------------------------------------------------------------- keyframes gerados

let sheet: CSSStyleSheet | null = null;
const kfCache = new Map<string, string>();

function baseStyles(): void {
  if (sheet) return;
  const st = document.createElement('style');
  st.textContent = `
  .b2 .fx .spin { transform-box: fill-box; transform-origin: center; animation: fxSpin 6s linear infinite; }
  .b2 .fx .flow { stroke-dasharray: 22 16; animation: b2dash 1.1s linear infinite; }
  @keyframes fxSpin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .b2 .fx * { animation-duration: 0s !important; animation-iteration-count: 1 !important; } }
  `;
  document.head.appendChild(st);
  sheet = st.sheet;
}

/** Cria (uma vez) um @keyframes com o corpo dado e devolve o nome. */
function kf(body: string): string {
  let name = kfCache.get(body);
  if (!name) {
    name = 'fxk' + kfCache.size;
    sheet!.insertRule(`@keyframes ${name} { ${body} }`, sheet!.cssRules.length);
    kfCache.set(body, name);
  }
  return name;
}

/** Aplica uma animação em ciclo ao elemento. `frames`: "0%{...} 40%{...}". */
function anim(el: Element, frames: string, timing = 'ease-in-out', dur = T): void {
  const s = (el as SVGElement | HTMLElement).style;
  s.animation = `${kf(frames)} ${dur}s ${timing} infinite both`;
  s.transformBox = 'fill-box';
  s.transformOrigin = 'center';
}

const pct = (x: number) => `${Math.max(0, Math.min(100, x)).toFixed(1)}%`;

/** Aparece em `a`%, fica até `b`%, some até `c`%. Com zoom opcional na entrada. */
function showFrames(a: number, b = 90, c = 97, pop = false, op = 1): string {
  const s0 = pop ? 'transform:scale(.2);' : '';
  const s1 = pop ? 'transform:scale(1.15);' : '';
  const s2 = pop ? 'transform:scale(1);' : '';
  return `0%{opacity:0;${s0}} ${pct(a)}{opacity:0;${s0}} ${pct(a + 5)}{opacity:${op};${s1}} ${pct(a + 9)}{opacity:${op};${s2}} ${pct(b)}{opacity:${op};${s2}} ${pct(c)}{opacity:0;${s2}} 100%{opacity:0;${s2}}`;
}

/** Traço que se desenha de `a`% a `b`% (precisa de pathLength=100). */
function drawFrames(a: number, b: number, hold = 90, end = 97, op = 1): string {
  return `0%{stroke-dashoffset:100;opacity:0} ${pct(a)}{stroke-dashoffset:100;opacity:${op}} ${pct(b)}{stroke-dashoffset:0;opacity:${op}} ${pct(hold)}{stroke-dashoffset:0;opacity:${op}} ${pct(end)}{stroke-dashoffset:0;opacity:0} 100%{stroke-dashoffset:0;opacity:0}`;
}

// ---------------------------------------------------------------- peças fantasma

const ghostUrl = new Map<string, string>();
function pieceUrl(code: string): string {
  let u = ghostUrl.get(code);
  if (!u) {
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pieceSvg(code));
    ghostUrl.set(code, u);
  }
  return u;
}

type Attrs = Record<string, string | number>;

class Painter {
  constructor(private c: FxCtx) {}

  el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs, parent: SVGElement): SVGElementTagNameMap[K] {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    parent.appendChild(e);
    return e;
  }

  layer(l: 'under' | 'over'): SVGSVGElement { return l === 'under' ? this.c.under : this.c.over; }
  g(l: 'under' | 'over', cls = ''): SVGGElement { return this.el('g', cls ? { class: cls } : {}, this.layer(l)); }

  defs(): void {
    for (const [svg, sfx] of [[this.c.under, ''], [this.c.over, '2']] as const) {
      const d = this.el('defs', {}, svg);
      const f = this.el('filter', { id: 'b2glow' + sfx, x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
      this.el('feGaussianBlur', { stdDeviation: 7 }, f);
      const ice = this.el('linearGradient', { id: 'b2ice' + sfx, x1: 0, y1: 0, x2: 1, y2: 1 }, d);
      this.el('stop', { offset: '0', 'stop-color': '#ffffff', 'stop-opacity': 0.9 }, ice);
      this.el('stop', { offset: '.45', 'stop-color': '#bfefff', 'stop-opacity': 0.55 }, ice);
      this.el('stop', { offset: '1', 'stop-color': '#4fb3e6', 'stop-opacity': 0.65 }, ice);
      const pil = this.el('linearGradient', { id: 'b2pillar' + sfx, x1: 0, y1: 1, x2: 0, y2: 0 }, d);
      this.el('stop', { offset: '0', 'stop-color': '#ffd447', 'stop-opacity': 0.05 }, pil);
      this.el('stop', { offset: '1', 'stop-color': '#ffe9a0', 'stop-opacity': 0.8 }, pil);
      const hatch = this.el('pattern', { id: 'b2hatch' + sfx, width: 22, height: 22, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d);
      this.el('rect', { width: 11, height: 22, fill: '#ff3b30', opacity: 0.5 }, hatch);
      const orb = this.el('radialGradient', { id: 'b2orb' + sfx }, d);
      this.el('stop', { offset: '0', 'stop-color': '#ffffff' }, orb);
      this.el('stop', { offset: '.35', 'stop-color': '#ff6a5a' }, orb);
      this.el('stop', { offset: '1', 'stop-color': '#ff1a1a', 'stop-opacity': 0 }, orb);
    }
  }

  glowId(l: 'under' | 'over'): string { return l === 'under' ? 'url(#b2glow)' : 'url(#b2glow2)'; }
  xy(sq: string): [number, number] { return this.c.center(sq); }

  /** SVG da peça real (para animar a própria peça em sincronia com a cena). */
  pieceSvgEl(sq: string): SVGElement | null {
    return (this.c.pieceEl(sq)?.querySelector('svg') as SVGElement | null) ?? null;
  }
  pieceCode(sq: string): string | null { return this.c.pieceEl(sq)?.dataset.code ?? null; }

  /** Anima a peça de verdade (tremer, apagar, brilhar...) no mesmo ciclo da cena. */
  animPiece(sq: string, frames: string, timing = 'ease-in-out'): void {
    const s = this.pieceSvgEl(sq);
    if (s) anim(s, frames, timing);
  }

  /** Peça fantasma que sai de `from` e vai até o ponto (x,y) entre `a`% e `b`%. */
  ghost(code: string | null, from: [number, number], to: [number, number], a: number, b: number, hold = 90, op = 0.7): SVGImageElement | null {
    if (!code) return null;
    const [x, y] = from;
    const img = this.el('image', { href: pieceUrl(code), x: x - 50, y: y - 50, width: 100, height: 100 }, this.c.over);
    img.style.filter = 'drop-shadow(0 0 6px #8fdcff) drop-shadow(0 0 2px #8fdcff)';
    const dx = to[0] - x;
    const dy = to[1] - y;
    anim(img, `0%{opacity:0;transform:translate(0,0)} ${pct(a - 4)}{opacity:0;transform:translate(0,0)} ${pct(a)}{opacity:${op};transform:translate(0,0)} ${pct(b)}{opacity:${op};transform:translate(${dx}px,${dy}px)} ${pct(hold)}{opacity:${op};transform:translate(${dx}px,${dy}px)} ${pct(hold + 6)}{opacity:0;transform:translate(${dx}px,${dy}px)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`, 'cubic-bezier(.4,.1,.2,1)');
    return img;
  }

  /** Linha que se desenha (com brilho) de a até b. */
  drawLine(p1: [number, number], p2: [number, number], color: string, w: number, l: 'under' | 'over', a: number, b: number, hold = 90, end = 97, dash = ''): SVGGElement {
    const g = this.g(l);
    const d = `M${p1[0]} ${p1[1]} L${p2[0]} ${p2[1]}`;
    const glow = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w * 3, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45, filter: this.glowId(l), 'stroke-dasharray': '100 100' }, g);
    anim(glow, drawFrames(a, b, hold, end, 0.45), 'ease-out');
    const core = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', fill: 'none', 'stroke-dasharray': '100 100' }, g);
    anim(core, drawFrames(a, b, hold, end), 'ease-out');
    if (dash) {
      // Trilha animada por cima depois de desenhada
      const wrap = this.el('g', {}, g);
      this.el('path', { d, stroke: '#ffffff', 'stroke-width': Math.max(2, w / 3), 'stroke-linecap': 'round', fill: 'none', class: 'flow' }, wrap);
      anim(wrap, showFrames(b, hold, end, false, 0.7));
    }
    return g;
  }

  drawPath(d: string, color: string, w: number, l: 'under' | 'over', a: number, b: number, hold = 90, end = 97): void {
    const g = this.g(l);
    const glow = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w * 3, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45, filter: this.glowId(l), 'stroke-dasharray': '100 100' }, g);
    anim(glow, drawFrames(a, b, hold, end, 0.45), 'ease-out');
    const core = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', 'stroke-dasharray': '100 100' }, g);
    anim(core, drawFrames(a, b, hold, end), 'ease-out');
  }

  /** Onda de choque que se expande a partir da casa. */
  shock(sq: string | [number, number], color: string, a: number, n = 2, l: 'under' | 'over' = 'over'): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    for (let i = 0; i < n; i++) {
      const c = this.el('circle', { cx: x, cy: y, r: 50, fill: 'none', stroke: color, 'stroke-width': 6 }, this.layer(l));
      const s = a + i * 4;
      anim(c, `0%{opacity:0;transform:scale(.2)} ${pct(s)}{opacity:0;transform:scale(.2)} ${pct(s + 1)}{opacity:1;transform:scale(.3)} ${pct(s + 14)}{opacity:0;transform:scale(1.5)} 100%{opacity:0;transform:scale(1.5)}`, 'ease-out');
    }
  }

  /** Faíscas que voam para fora a partir da casa. */
  sparks(sq: string | [number, number], color: string, a: number, n = 10, dist = 60): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    const g = this.g('over');
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (i % 2) * 0.3;
      const ln = this.el('line', { x1: x, y1: y, x2: x + Math.cos(ang) * 12, y2: y + Math.sin(ang) * 12, stroke: color, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
      const dx = Math.cos(ang) * dist * (0.7 + (i % 3) * 0.15);
      const dy = Math.sin(ang) * dist * (0.7 + (i % 3) * 0.15);
      (ln as SVGElement).style.transformOrigin = `${x}px ${y}px`;
      ln.style.animation = `${kf(`0%{opacity:0;transform:translate(0,0)} ${pct(a)}{opacity:0;transform:translate(0,0)} ${pct(a + 1)}{opacity:1;transform:translate(0,0)} ${pct(a + 13)}{opacity:0;transform:translate(${dx}px,${dy}px)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`)} ${T}s ease-out infinite both`;
    }
  }

  /** Mira que chega grande e girando e trava na casa em `a`%. */
  lockOn(sq: string, color: string, a: number, r = 38): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over');
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': 4.5, 'stroke-dasharray': '20 10' }, g);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      this.el('line', { x1: x + dx * (r - 12), y1: y + dy * (r - 12), x2: x + dx * (r + 12), y2: y + dy * (r + 12), stroke: color, 'stroke-width': 5.5, 'stroke-linecap': 'round' }, g);
    }
    anim(g, `0%{opacity:0;transform:scale(2.2) rotate(-120deg)} ${pct(a - 12)}{opacity:0;transform:scale(2.2) rotate(-120deg)} ${pct(a)}{opacity:1;transform:scale(1) rotate(0deg)} ${pct(a + 3)}{transform:scale(.88) rotate(0deg)} ${pct(a + 6)}{transform:scale(1) rotate(0deg)} 90%{opacity:1;transform:scale(1) rotate(0deg)} 97%{opacity:0;transform:scale(1) rotate(0deg)} 100%{opacity:0}`, 'cubic-bezier(.2,.8,.3,1)');
    this.flash(sq, color, a);
  }

  /** Clarão rápido na casa. */
  flash(sq: string | [number, number], color: string, a: number, r = 48): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    const c = this.el('circle', { cx: x, cy: y, r, fill: color, filter: 'url(#b2glow2)' }, this.c.over);
    anim(c, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 2)}{opacity:.75} ${pct(a + 10)}{opacity:0} 100%{opacity:0}`, 'ease-out');
  }

  /** Anel pulsando (aparece em `a`%). */
  ring(sq: string, color: string, a: number, r = 44, w = 6): void {
    const [x, y] = this.xy(sq);
    const c = this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': w }, this.c.over);
    anim(c, `0%{opacity:0;transform:scale(.6)} ${pct(a)}{opacity:0;transform:scale(.6)} ${pct(a + 6)}{opacity:1;transform:scale(1.08)} ${pct(a + 12)}{opacity:.9;transform:scale(1)} ${pct((a + 90) / 2)}{opacity:.45;transform:scale(1.04)} 90%{opacity:.9;transform:scale(1)} 97%{opacity:0} 100%{opacity:0}`);
  }

  halo(sq: string, color: string, a: number, r = 46, op = 0.5): void {
    const [x, y] = this.xy(sq);
    const c = this.el('circle', { cx: x, cy: y, r, fill: color, filter: 'url(#b2glow)' }, this.c.under);
    anim(c, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 8)}{opacity:${op}} ${pct((a + 90) / 2)}{opacity:${op * 0.5}} 90%{opacity:${op}} 97%{opacity:0} 100%{opacity:0}`);
  }

  /** Selo redondo num canto da casa, que surge com um pulo em `a`%. */
  badge(sq: string, color: string, icon: string, a: number, corner: 'tr' | 'tl' = 'tr'): void {
    const [cx, cy] = this.xy(sq);
    const x = corner === 'tl' ? cx - 31 : cx + 31;
    const y = cy - 32;
    const g = this.g('over');
    this.el('circle', { cx: x, cy: y, r: 16, fill: color, stroke: '#1d2124', 'stroke-width': 3 }, g);
    const ink = '#1d2124';
    const P = (d: string, w = 3) => this.el('path', { d, fill: 'none', stroke: ink, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    switch (icon) {
      case 'snow':
        for (const ang of [0, 60, 120]) {
          const r = (ang * Math.PI) / 180;
          P(`M${x - Math.cos(r) * 10} ${y - Math.sin(r) * 10} L${x + Math.cos(r) * 10} ${y + Math.sin(r) * 10}`, 2.6);
        }
        break;
      case 'eye':
        P(`M${x - 10} ${y} Q${x} ${y - 9} ${x + 10} ${y} Q${x} ${y + 9} ${x - 10} ${y} Z`, 2.4);
        this.el('circle', { cx: x, cy: y, r: 3.5, fill: ink }, g);
        break;
      case 'bars':
        P(`M${x - 8} ${y - 9} L${x - 8} ${y + 9} M${x} ${y - 9} L${x} ${y + 9} M${x + 8} ${y - 9} L${x + 8} ${y + 9} M${x - 11} ${y - 9} L${x + 11} ${y - 9}`, 2.6);
        break;
      case 'shield':
        P(`M${x} ${y - 10} L${x + 9} ${y - 6} Q${x + 9} ${y + 6} ${x} ${y + 11} Q${x - 9} ${y + 6} ${x - 9} ${y - 6} Z`, 2.4);
        P(`M${x + 1} ${y - 8} L${x - 2} ${y} L${x + 2} ${y + 3} L${x - 1} ${y + 9}`, 2);
        break;
      case 'star':
        P(`M${x} ${y - 10} L${x + 3} ${y - 3} L${x + 10} ${y - 3} L${x + 4} ${y + 2} L${x + 6} ${y + 10} L${x} ${y + 5} L${x - 6} ${y + 10} L${x - 4} ${y + 2} L${x - 10} ${y - 3} L${x - 3} ${y - 3} Z`, 2);
        break;
      case 'bolt':
        P(`M${x + 2} ${y - 11} L${x - 6} ${y + 1} L${x} ${y + 1} L${x - 2} ${y + 11} L${x + 6} ${y - 2} L${x} ${y - 2} Z`, 2.2);
        break;
      case 'magnet':
        P(`M${x - 7} ${y - 8} L${x - 7} ${y + 1} Q${x - 7} ${y + 8} ${x} ${y + 8} Q${x + 7} ${y + 8} ${x + 7} ${y + 1} L${x + 7} ${y - 8}`, 3.4);
        break;
      case 'crown':
        P(`M${x - 10} ${y + 6} L${x - 10} ${y - 6} L${x - 4} ${y} L${x} ${y - 9} L${x + 4} ${y} L${x + 10} ${y - 6} L${x + 10} ${y + 6} Z`, 2.2);
        break;
      case 'laser':
        P(`M${x - 11} ${y} L${x + 11} ${y}`, 3);
        this.el('circle', { cx: x, cy: y, r: 4, fill: ink }, g);
        break;
      default: {
        const t = this.el('text', { x, y: y + 7, 'text-anchor': 'middle', 'font-size': icon.length > 1 ? 15 : 20, 'font-weight': 800, fill: ink, 'font-family': 'Segoe UI, system-ui, sans-serif' }, g);
        t.textContent = icon;
      }
    }
    anim(g, showFrames(a, 90, 97, true));
  }

  /** Casa vizinha na perpendicular da linha a→b (para a peça "sair da frente"). */
  sideStep(sq: string, a: string, b: string): [number, number] {
    const [x, y] = this.xy(sq);
    const [x1, y1] = this.xy(a);
    const [x2, y2] = this.xy(b);
    const ux = Math.sign(x2 - x1);
    const uy = Math.sign(y2 - y1);
    let px = -uy * 100;
    let py = ux * 100;
    if (x + px < 0 || x + px > 800 || y + py < 0 || y + py > 800) { px = -px; py = -py; }
    return [x + px, y + py];
  }

  // ---------------------------------------------------------------- temas

  pin(f: Effect, sc: string): void {
    const [pinner, behind] = f.targets;
    const k = this.xy(f.key);
    if (pinner && behind) {
      // 1. Corrente de gelo nasce em quem crava e vai até a peça de trás, elo por elo
      const p = this.xy(pinner);
      const b = this.xy(behind);
      const len = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const n = Math.max(4, Math.round(len / 26));
      const ang = (Math.atan2(b[1] - p[1], b[0] - p[0]) * 180) / Math.PI;
      const chain = this.g('under');
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const cx = p[0] + (b[0] - p[0]) * t;
        const cy = p[1] + (b[1] - p[1]) * t;
        const link = this.el('ellipse', { cx, cy, rx: 13, ry: 7, fill: 'none', stroke: '#c9f3ff', 'stroke-width': 4.5, transform: `rotate(${ang + (i % 2 ? 90 : 0) * 0.6} ${cx} ${cy})` }, chain);
        anim(link, showFrames(4 + 22 * t, 90, 97, true));
      }
      const glow = this.el('line', { x1: p[0], y1: p[1], x2: b[0], y2: b[1], stroke: '#9be7ff', 'stroke-width': 20, opacity: 0.35, filter: 'url(#b2glow)', 'stroke-linecap': 'round' }, this.c.under);
      anim(glow, showFrames(10, 90, 97, false, 0.35));
      // 4. O que fica exposto se a peça sair: linha vermelha tracejada até a peça de trás
      this.drawLine(k, b, sc, 5, 'over', 52, 62, 88, 95, 'flow');
      this.ring(behind, sc, 60);
    }
    // 2. Gelo cristaliza sobre a peça cravada
    const block = this.g('over');
    this.el('rect', { x: k[0] - 45, y: k[1] - 45, width: 90, height: 90, rx: 12, fill: 'url(#b2ice2)', stroke: '#eafcff', 'stroke-width': 3 }, block);
    const shard = (pts: number[][]) => this.el('polygon', { points: pts.map(([a, b]) => `${k[0] + a},${k[1] + b}`).join(' '), fill: '#ffffff', opacity: 0.8 }, block);
    shard([[-45, -31], [-31, -45], [-22, -45], [-45, -18]]);
    shard([[45, 27], [27, 45], [37, 45], [45, 37]]);
    shard([[-41, 35], [-35, 41], [-28, 30]]);
    this.el('path', { d: `M${k[0] - 30} ${k[1] - 10} L${k[0] - 12} ${k[1] - 22} M${k[0] + 14} ${k[1] + 26} L${k[0] + 30} ${k[1] + 12}`, stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.85 }, block);
    anim(block, `0%{opacity:0;transform:scale(.3)} 24%{opacity:0;transform:scale(.3)} 30%{opacity:.85;transform:scale(1.12)} 34%{opacity:.75;transform:scale(1)} 90%{opacity:.75;transform:scale(1)} 97%{opacity:0;transform:scale(1.05)} 100%{opacity:0}`);
    this.sparks(f.key, '#e6fbff', 27, 12, 55);
    // Flocos de neve caindo em volta
    for (let i = 0; i < 4; i++) {
      const fx = k[0] - 36 + i * 24;
      const flake = this.el('text', { x: fx, y: k[1] - 52, 'font-size': 16, fill: '#e9fbff', 'text-anchor': 'middle' }, this.c.over);
      flake.textContent = '✻';
      anim(flake, `0%{opacity:0;transform:translate(0,0)} ${pct(30 + i * 6)}{opacity:0;transform:translate(0,0)} ${pct(36 + i * 6)}{opacity:.9;transform:translate(0,20px)} ${pct(70 + i * 5)}{opacity:0;transform:translate(${i % 2 ? 6 : -6}px,100px)} 100%{opacity:0;transform:translate(0,100px)}`, 'linear');
    }
    // 3. A peça congela, tenta sair da linha e volta (não pode)
    this.c.pieceEl(f.key)?.classList.add('frozen');
    const off = pinner && behind ? this.sideStep(f.key, pinner, behind) : [k[0] + 100, k[1]];
    const tx = (off[0] - k[0]) * 0.22;
    const ty = (off[1] - k[1]) * 0.22;
    this.animPiece(f.key, `0%{transform:translate(0,0);filter:none} 26%{transform:translate(0,0);filter:none} 32%{filter:drop-shadow(0 0 6px #bdf1ff) saturate(.3) brightness(1.1)} 40%{transform:translate(0,0)} 46%{transform:translate(${tx}px,${ty}px)} 49%{transform:translate(${tx * 0.8}px,${ty * 0.8}px)} 53%{transform:translate(0,0)} 55%{transform:translate(-2px,1px)} 57%{transform:translate(2px,-1px)} 59%{transform:translate(0,0)} 92%{filter:drop-shadow(0 0 6px #bdf1ff) saturate(.3) brightness(1.1)} 100%{transform:translate(0,0);filter:none}`);
    this.badge(f.key, sc, 'snow', 34);
  }

  skewer(f: Effect, sc: string): void {
    const [front, back] = f.targets;
    if (!front || !back) return;
    const s = this.xy(f.key);
    const fr = this.xy(front);
    const bk = this.xy(back);
    // 1. Carrega o laser
    const orb = this.el('circle', { cx: s[0], cy: s[1], r: 30, fill: 'url(#b2orb2)' }, this.c.over);
    anim(orb, `0%{opacity:0;transform:scale(.1)} 4%{opacity:.9;transform:scale(.3)} 18%{opacity:1;transform:scale(1.25)} 22%{opacity:1;transform:scale(.9)} 60%{opacity:.8;transform:scale(1)} 90%{opacity:.8} 97%{opacity:0} 100%{opacity:0}`);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const ln = this.el('line', { x1: s[0] + Math.cos(a) * 60, y1: s[1] + Math.sin(a) * 60, x2: s[0] + Math.cos(a) * 46, y2: s[1] + Math.sin(a) * 46, stroke: '#ff8a7a', 'stroke-width': 4, 'stroke-linecap': 'round' }, this.c.over);
      (ln as SVGElement).style.transformOrigin = `${s[0]}px ${s[1]}px`;
      ln.style.animation = `${kf(`0%{opacity:0;transform:scale(1)} 3%{opacity:1;transform:scale(1)} 18%{opacity:0;transform:scale(.3)} 100%{opacity:0;transform:scale(.3)}`)} ${T}s ease-in infinite both`;
    }
    // 2. Raio acerta a peça da frente
    this.drawLine(s, fr, '#ff2424', 8, 'over', 20, 27, 90, 97);
    this.drawLine(s, fr, '#fff1f1', 2.4, 'over', 20, 27, 90, 97);
    this.flash(front, '#ff3b30', 27, 40);
    // 3. A peça da frente foge (fantasma) e o raio segue até a de trás
    // Só com um lance legal de fuga: a peça não se move de um jeito que as regras não permitem
    if (f.dest) {
      this.animPiece(front, `0%{transform:translate(0,0);opacity:1} 27%{transform:translate(0,0)} 29%{transform:translate(-3px,2px)} 31%{transform:translate(3px,-2px)} 33%{transform:translate(0,0);opacity:1} 38%{opacity:.18} 90%{opacity:.18} 97%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(front), fr, this.xy(f.dest), 34, 46, 90, 0.75);
    } else {
      this.animPiece(front, `0%{transform:translate(0,0)} 27%{transform:translate(0,0)} 29%{transform:translate(-3px,2px)} 31%{transform:translate(3px,-2px)} 33%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    }
    this.drawLine(fr, bk, '#ff2424', 8, 'over', 46, 54, 90, 97);
    this.drawLine(fr, bk, '#fff1f1', 2.4, 'over', 46, 54, 90, 97);
    // 4. Impacto na peça de trás
    this.shock(back, '#ff3b30', 54, 3);
    this.sparks(back, '#ffb199', 54, 12, 70);
    this.flash(back, '#ff2020', 54, 50);
    this.animPiece(back, `0%{transform:translate(0,0);filter:none} 54%{transform:translate(0,0);filter:none} 56%{transform:translate(-5px,2px);filter:drop-shadow(0 0 8px #ff2020)} 58%{transform:translate(5px,-2px)} 60%{transform:translate(-3px,1px)} 63%{transform:translate(0,0)} 90%{filter:drop-shadow(0 0 8px #ff2020)} 100%{filter:none}`);
    this.ring(back, sc, 58);
    this.badge(f.key, sc, 'laser', 20);
  }

  fork(f: Effect, sc: string): void {
    const k = this.xy(f.key);
    // 1. A peça salta
    this.animPiece(f.key, `0%{transform:translateY(0)} 4%{transform:translateY(0) scale(1)} 10%{transform:translateY(-14px) scale(1.12)} 16%{transform:translateY(0) scale(1)} 18%{transform:translateY(-4px)} 20%{transform:translateY(0)} 100%{transform:translateY(0)}`, 'ease-out');
    this.shock(f.key, sc, 16, 1, 'under');
    this.halo(f.key, sc, 14);
    // 2. Dentes do garfo saem até cada alvo, ao mesmo tempo
    f.targets.forEach((t) => {
      const [x, y] = this.xy(t);
      const mx = (k[0] + x) / 2;
      const my = (k[1] + y) / 2;
      const nx = -(y - k[1]) * 0.22;
      const ny = (x - k[0]) * 0.22;
      this.drawPath(`M${k[0]} ${k[1]} Q${mx + nx} ${my + ny} ${x} ${y}`, sc, 8, 'under', 18, 34);
      // 3. Mira trava no alvo, e o alvo treme
      this.lockOn(t, sc, 40);
      this.animPiece(t, `0%{transform:translate(0,0)} 40%{transform:translate(0,0)} 42%{transform:translate(-4px,0)} 44%{transform:translate(4px,0)} 46%{transform:translate(-2px,0)} 48%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    });
    this.badge(f.key, sc, `×${f.targets.length}`, 44);
  }

  discovered(f: Effect, sc: string, check: boolean): void {
    const [slider, target] = f.targets;
    const violet = '#c48bff';
    const m = this.xy(f.key);
    // 1. Cortina violeta na peça que vai sair
    const left = this.el('rect', { x: m[0] - 46, y: m[1] - 46, width: 46, height: 92, rx: 6, fill: violet, opacity: 0.35 }, this.c.over);
    const right = this.el('rect', { x: m[0], y: m[1] - 46, width: 46, height: 92, rx: 6, fill: violet, opacity: 0.35 }, this.c.over);
    anim(left, `0%{opacity:0;transform:translateX(0)} 4%{opacity:.4} 22%{opacity:.4;transform:translateX(0)} 34%{opacity:0;transform:translateX(-40px)} 100%{opacity:0;transform:translateX(-40px)}`);
    anim(right, `0%{opacity:0;transform:translateX(0)} 4%{opacity:.4} 22%{opacity:.4;transform:translateX(0)} 34%{opacity:0;transform:translateX(40px)} 100%{opacity:0;transform:translateX(40px)}`);
    // 2. A peça sai do caminho (fantasma)
    if (slider && target) {
      this.animPiece(f.key, `0%{opacity:1} 22%{opacity:1} 30%{opacity:.2} 90%{opacity:.2} 97%{opacity:1} 100%{opacity:1}`);
      // Fantasma faz um lance legal da peça para fora da linha
      if (f.dest) this.ghost(this.pieceCode(f.key), m, this.xy(f.dest), 24, 36, 90, 0.75);
      // 3. Raio-x de quem estava escondido até o alvo
      const s = this.xy(slider);
      const tg = this.xy(target);
      this.drawLine(s, tg, violet, 7, 'over', 36, 48, 90, 97, 'flow');
      this.halo(slider, violet, 34, 46, 0.45);
      // 4. Alvo atingido
      if (check) {
        this.lockOn(target, '#ff3b30', 50, 40);
        this.badge(target, '#ff3b30', '+', 54, 'tl');
      } else {
        this.shock(target, violet, 48, 2);
        this.ring(target, sc, 50);
      }
      this.animPiece(target, `0%{transform:translate(0,0)} 48%{transform:translate(0,0)} 50%{transform:translate(-4px,1px)} 52%{transform:translate(4px,-1px)} 54%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    }
    this.badge(f.key, sc, 'eye', 6);
  }

  bolt(p1: [number, number], p2: [number, number], a: number): void {
    const n = 7;
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
    const nx = -(p2[1] - p1[1]) / len;
    const ny = (p2[0] - p1[0]) / len;
    let d = `M${p1[0]} ${p1[1]}`;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const off = (i % 2 ? 1 : -1) * (8 + (i % 3) * 4);
      d += ` L${p1[0] + (p2[0] - p1[0]) * k + nx * off} ${p1[1] + (p2[1] - p1[1]) * k + ny * off}`;
    }
    d += ` L${p2[0]} ${p2[1]}`;
    const g = this.g('over');
    this.el('path', { d, fill: 'none', stroke: '#7fe3ff', 'stroke-width': 18, opacity: 0.5, filter: 'url(#b2glow2)' }, g);
    this.el('path', { d, fill: 'none', stroke: '#f0fdff', 'stroke-width': 4.5, 'stroke-linejoin': 'round' }, g);
    anim(g, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 1)}{opacity:1} ${pct(a + 3)}{opacity:.3} ${pct(a + 4)}{opacity:1} ${pct(a + 7)}{opacity:.6} ${pct(a + 9)}{opacity:1} 70%{opacity:.85} 74%{opacity:.4} 76%{opacity:1} 90%{opacity:.9} 97%{opacity:0} 100%{opacity:0}`, 'linear');
  }

  doubleCheck(f: Effect, sc: string): void {
    const king = f.kind === 'state' ? f.key : null;
    if (!king) {
      f.targets.forEach((t, i) => { this.ring(t, '#7fe3ff', 10 + i * 14); this.badge(t, sc, 'bolt', 14 + i * 14); });
      this.halo(f.key, sc, 6);
      return;
    }
    const kx = this.xy(king);
    // Raios caem no rei, um depois do outro
    f.targets.forEach((t, i) => {
      const a = 12 + i * 16;
      this.bolt(this.xy(t), kx, a);
      this.flash(king, '#bff4ff', a + 1, 46);
      this.sparks(king, '#e9fbff', a + 1, 8, 50);
    });
    this.animPiece(king, `0%{transform:translate(0,0)} 28%{transform:translate(0,0)} 30%{transform:translate(-5px,0) rotate(-4deg)} 33%{transform:translate(5px,0) rotate(4deg)} 36%{transform:translate(-4px,0) rotate(-3deg)} 39%{transform:translate(4px,0) rotate(3deg)} 42%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.ring(king, '#ff3b30', 30, 44, 7);
    this.badge(king, sc, '×2', 32);
  }

  trapped(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    // Atacantes miram a peça
    for (const t of f.targets) if (t !== f.key) this.drawLine(this.xy(t), [x, y], sc, 5, 'under', 4, 18, 90, 97, 'flow');
    // 1. Barras caem uma a uma
    const steel = '#d5dde2';
    const cage = this.g('over');
    const frame = this.el('rect', { x: x - 43, y: y - 43, width: 86, height: 86, rx: 6, fill: 'rgba(20,26,30,.2)', stroke: steel, 'stroke-width': 5 }, cage);
    anim(frame, showFrames(16, 90, 97));
    [-29, -10, 10, 29].forEach((dx, i) => {
      const bar = this.el('line', { x1: x + dx, y1: y - 43, x2: x + dx, y2: y + 43, stroke: steel, 'stroke-width': 5, 'stroke-linecap': 'round' }, cage);
      const a = 18 + i * 5;
      anim(bar, `0%{opacity:0;transform:translateY(-90px)} ${pct(a)}{opacity:0;transform:translateY(-90px)} ${pct(a + 1)}{opacity:1;transform:translateY(-90px)} ${pct(a + 5)}{opacity:1;transform:translateY(0)} ${pct(a + 6)}{transform:translateY(-6px)} ${pct(a + 7)}{transform:translateY(0)} 90%{opacity:1;transform:translateY(0)} 97%{opacity:0} 100%{opacity:0}`, 'ease-in');
    });
    // 2. Cadeado fecha
    const lock = this.g('over');
    this.el('rect', { x: x - 11, y: y + 26, width: 22, height: 18, rx: 3, fill: '#f0c040', stroke: '#1d2124', 'stroke-width': 2.5 }, lock);
    this.el('path', { d: `M${x - 7} ${y + 26} L${x - 7} ${y + 19} Q${x} ${y + 10} ${x + 7} ${y + 19} L${x + 7} ${y + 26}`, fill: 'none', stroke: '#f0c040', 'stroke-width': 3.5 }, lock);
    anim(lock, showFrames(40, 90, 97, true));
    this.flash([x, y + 34], '#ffe08a', 42, 18);
    // 3. A peça se debate contra as barras
    this.animPiece(f.key, `0%{transform:translate(0,0)} 48%{transform:translate(0,0)} 51%{transform:translate(-8px,0)} 54%{transform:translate(8px,0)} 57%{transform:translate(-6px,0)} 60%{transform:translate(6px,0)} 63%{transform:translate(0,0)} 74%{transform:translate(0,-6px)} 77%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.badge(f.key, sc, 'bars', 44);
  }

  shield(c: [number, number], fill: string, stroke: string): SVGGElement {
    const [x, y] = c;
    const g = this.g('over');
    this.el('path', { d: `M${x} ${y - 40} L${x + 34} ${y - 26} Q${x + 34} ${y + 18} ${x} ${y + 42} Q${x - 34} ${y + 18} ${x - 34} ${y - 26} Z`, fill, stroke, 'stroke-width': 4 }, g);
    return g;
  }

  removeDefender(f: Effect, sc: string): void {
    const d = this.xy(f.key);
    // 1. Elo verde de proteção do defensor até cada peça protegida (que ganha um escudinho)
    for (const t of f.targets) {
      const link = this.drawLine(d, this.xy(t), '#8ef0c0', 5, 'under', 4, 18, 56, 60, 'flow');
      void link;
      const [tx, ty] = this.xy(t);
      const mini = this.g('over');
      this.el('path', { d: `M${tx - 30} ${ty - 44} l10 -4 l10 4 q0 12 -10 18 q-10 -6 -10 -18 Z`, fill: '#8ef0c0', stroke: '#1d2124', 'stroke-width': 2 }, mini);
      anim(mini, `0%{opacity:0} 16%{opacity:0} 20%{opacity:1} 56%{opacity:1} 60%{opacity:0} 100%{opacity:0}`);
      // 5. Elo partido: a peça fica desprotegida
      this.drawLine(d, this.xy(t), '#ff3b30', 4, 'under', 62, 70, 90, 97);
      this.lockOn(t, sc, 66);
    }
    // 2. Escudo sobre o defensor
    const sh = this.shield(d, 'rgba(120,210,255,.25)', '#9fe1ff');
    anim(sh, `0%{opacity:0;transform:scale(.4)} 20%{opacity:0;transform:scale(.4)} 26%{opacity:1;transform:scale(1.08)} 29%{transform:scale(1)} 56%{opacity:1;transform:scale(1)} 60%{opacity:0;transform:scale(1.25)} 100%{opacity:0;transform:scale(1.25)}`);
    // 3. Rachadura cresce
    const crack = this.el('path', { d: `M${d[0] + 4} ${d[1] - 38} L${d[0] - 8} ${d[1] - 8} L${d[0] + 8} ${d[1] + 6} L${d[0] - 4} ${d[1] + 40} M${d[0] - 8} ${d[1] - 8} L${d[0] - 24} ${d[1] - 2} M${d[0] + 8} ${d[1] + 6} L${d[0] + 22} ${d[1] + 16}`, pathLength: 100, fill: 'none', stroke: '#ff3b30', 'stroke-width': 4, 'stroke-linejoin': 'round', 'stroke-dasharray': '100 100' }, this.c.over);
    anim(crack, `0%{stroke-dashoffset:100;opacity:0} 32%{stroke-dashoffset:100;opacity:1} 50%{stroke-dashoffset:0;opacity:1} 56%{opacity:1} 60%{opacity:0} 100%{opacity:0;stroke-dashoffset:0}`);
    // 4. Escudo se estilhaça
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const px = d[0] + Math.cos(a) * 14;
      const py = d[1] + Math.sin(a) * 18;
      const frag = this.el('polygon', { points: `${px},${py - 8} ${px + 9},${py + 4} ${px - 6},${py + 7}`, fill: '#bfeaff', stroke: '#9fe1ff', 'stroke-width': 1.5 }, this.c.over);
      const dx = Math.cos(a) * 55;
      const dy = Math.sin(a) * 55 + 25;
      anim(frag, `0%{opacity:0;transform:translate(0,0) rotate(0)} 56%{opacity:0;transform:translate(0,0) rotate(0)} 57%{opacity:1} 72%{opacity:0;transform:translate(${dx}px,${dy}px) rotate(${i % 2 ? 160 : -160}deg)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`, 'ease-out');
    }
    this.animPiece(f.key, `0%{transform:translate(0,0)} 56%{transform:translate(0,0)} 58%{transform:translate(-4px,1px)} 60%{transform:translate(4px,-1px)} 62%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.badge(f.key, sc, 'shield', 24);
  }

  /** Elástico ondulado entre dois pontos que estica e arrebenta em `snap`% (ou nunca). */
  elastic(p1: [number, number], p2: [number, number], color: string, a: number, snap: number | null): void {
    const [x1, y1] = p1;
    const [x2, y2] = p2;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const wave = (amp: number) => {
      let d = `M${x1} ${y1}`;
      const n = Math.max(4, Math.round(len / 40));
      for (let i = 1; i <= n; i++) {
        const k0 = (i - 0.5) / n;
        const k1 = i / n;
        const s = (i % 2 ? 1 : -1) * amp;
        d += ` Q${x1 + (x2 - x1) * k0 + nx * s} ${y1 + (y2 - y1) * k0 + ny * s} ${x1 + (x2 - x1) * k1} ${y1 + (y2 - y1) * k1}`;
      }
      return d;
    };
    const g = this.g('under');
    this.el('path', { d: wave(9), fill: 'none', stroke: color, 'stroke-width': 18, opacity: 0.35, filter: 'url(#b2glow)' }, g);
    const p = this.el('path', { d: wave(9), fill: 'none', stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' }, g);
    this.el('animate', { attributeName: 'd', dur: '0.45s', repeatCount: 'indefinite', values: `${wave(12)};${wave(-12)};${wave(12)}` }, p);
    if (snap === null) anim(g, showFrames(a, 90, 97));
    else anim(g, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 5)}{opacity:1} ${pct(snap)}{opacity:1} ${pct(snap + 2)}{opacity:0} 100%{opacity:0}`);
  }

  deflection(f: Effect, sc: string): void {
    const orange = '#ffa94d';
    if (f.kind === 'state') {
      // Defensor sobrecarregado: puxado para os dois lados, um elástico arrebenta
      f.targets.forEach((t, i) => {
        this.elastic(this.xy(f.key), this.xy(t), orange, 6 + i * 6, i === 0 ? 58 : null);
        if (i === 0) { this.sparks([(this.xy(f.key)[0] + this.xy(t)[0]) / 2, (this.xy(f.key)[1] + this.xy(t)[1]) / 2], orange, 58, 8, 40); this.lockOn(t, sc, 64); } else this.ring(t, sc, 20);
      });
      const pulls = f.targets.map((t) => { const [x, y] = this.xy(t); const [kx, ky] = this.xy(f.key); const l = Math.hypot(x - kx, y - ky) || 1; return [((x - kx) / l) * 7, ((y - ky) / l) * 7]; });
      const [a1, b1] = pulls[0] ?? [6, 0];
      const [a2, b2] = pulls[1] ?? [-6, 0];
      this.animPiece(f.key, `0%{transform:translate(0,0)} 15%{transform:translate(${a1}px,${b1}px)} 25%{transform:translate(${a2}px,${b2}px)} 35%{transform:translate(${a1}px,${b1}px)} 45%{transform:translate(${a2}px,${b2}px)} 55%{transform:translate(${a1 * 1.4}px,${b1 * 1.4}px)} 60%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
      this.halo(f.key, orange, 6);
      this.badge(f.key, sc, '!!', 12);
      return;
    }
    // Na linha: o defensor é puxado para a casa-chave e abandona o que defendia
    const [def, x] = f.targets;
    if (def && x) {
      this.elastic(this.xy(def), this.xy(x), orange, 6, 50);
      this.drawLine(this.xy(def), this.xy(f.key), sc, 6, 'under', 14, 30, 90, 97, 'flow');
      const dp = this.xy(def);
      const kp = this.xy(f.key);
      this.animPiece(def, `0%{opacity:1} 30%{opacity:1} 38%{opacity:.25} 90%{opacity:.25} 97%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(def), dp, kp, 32, 48, 90, 0.75);
      this.sparks([(dp[0] + this.xy(x)[0]) / 2, (dp[1] + this.xy(x)[1]) / 2], orange, 50, 8, 40);
      this.lockOn(x, sc, 58);
    }
    this.halo(f.key, sc, 10);
    this.badge(f.key, sc, '!!', 14);
  }

  attraction(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    // Ondas de ímã se fechando sobre a casa
    for (let i = 0; i < 3; i++) {
      const c = this.el('circle', { cx: x, cy: y, r: 70, fill: 'none', stroke: sc, 'stroke-width': 4 }, this.c.over);
      anim(c, `0%{opacity:0;transform:scale(1.3)} 10%{opacity:.9} 35%{opacity:0;transform:scale(.15)} 100%{opacity:0;transform:scale(.15)}`, 'ease-in', T / 3);
      c.style.animationDelay = `${(i * T) / 9}s`;
    }
    // A peça é puxada (fantasma) para a casa
    for (const t of f.targets) {
      if (t === f.key) continue;
      const p = this.xy(t);
      this.drawLine(p, [x, y], sc, 5, 'under', 10, 26, 90, 97, 'flow');
      this.animPiece(t, `0%{opacity:1} 28%{opacity:1} 34%{opacity:.25} 90%{opacity:.25} 97%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(t), p, [x, y], 30, 48, 90, 0.75);
      this.lockOn(f.key, sc, 56);
    }
    this.badge(f.key, sc, 'magnet', 8);
  }

  promotion(f: Effect, sc: string): void {
    const dest = f.kind === 'state' ? f.targets[0] ?? f.key : f.key;
    const from = f.kind === 'state' ? f.key : null;
    const d = this.xy(dest);
    const code = from ? this.pieceCode(from) : this.pieceCode(dest);
    // Coluna de luz dourada
    const p1 = from ? this.xy(from) : d;
    const top = Math.min(p1[1], d[1]) - 46;
    const bottom = Math.max(p1[1], d[1]) + 46;
    const pillar = this.el('rect', { x: Math.min(p1[0], d[0]) - 36, y: top, width: Math.abs(d[0] - p1[0]) + 72, height: bottom - top, rx: 30, fill: 'url(#b2pillar)' }, this.c.under);
    anim(pillar, `0%{opacity:0;transform:scaleY(.1)} 4%{opacity:0;transform:scaleY(.1)} 16%{opacity:1;transform:scaleY(1)} 90%{opacity:1;transform:scaleY(1)} 97%{opacity:0} 100%{opacity:0}`);
    if (from && code) {
      // O peão sobe (fantasma) e vira dama
      this.animPiece(from, `0%{opacity:1} 16%{opacity:1} 22%{opacity:.25} 90%{opacity:.25} 97%{opacity:1} 100%{opacity:1}`);
      this.ghost(code, p1, d, 18, 40, 44, 0.8);
      const queen = code === 'P' ? 'Q' : 'q';
      const q = this.el('image', { href: pieceUrl(queen), x: d[0] - 50, y: d[1] - 50, width: 100, height: 100 }, this.c.over);
      q.style.filter = 'drop-shadow(0 0 8px #ffd447) drop-shadow(0 0 3px #fff3c4)';
      anim(q, `0%{opacity:0;transform:scale(.3)} 44%{opacity:0;transform:scale(.3)} 50%{opacity:.95;transform:scale(1.2)} 54%{transform:scale(1)} 90%{opacity:.95;transform:scale(1)} 97%{opacity:0} 100%{opacity:0}`);
    }
    this.shock(dest, '#ffd447', 46, 2);
    this.sparks(dest, '#ffe9a0', 46, 14, 75);
    this.flash(dest, '#ffe9a0', 46, 50);
    this.badge(dest, sc, 'star', 50);
  }

  rankBand(kingSq: string, a: number): void {
    const [, y] = this.xy(kingSq);
    const g = this.g('under');
    this.el('rect', { x: 0, y: y - 50, width: 800, height: 100, fill: 'url(#b2hatch)' }, g);
    this.el('line', { x1: 0, y1: y - 48, x2: 800, y2: y - 48, stroke: '#ff3b30', 'stroke-width': 4 }, g);
    this.el('line', { x1: 0, y1: y + 48, x2: 800, y2: y + 48, stroke: '#ff3b30', 'stroke-width': 4 }, g);
    (g as SVGElement).style.transformOrigin = `0px ${y}px`;
    g.style.animation = `${kf(`0%{opacity:0;transform:scaleX(0)} ${pct(a)}{opacity:0;transform:scaleX(0)} ${pct(a + 1)}{opacity:1;transform:scaleX(0)} ${pct(a + 14)}{opacity:1;transform:scaleX(1)} 90%{opacity:1;transform:scaleX(1)} 97%{opacity:0;transform:scaleX(1)} 100%{opacity:0}`)} ${T}s ease-out infinite both`;
  }

  backRank(f: Effect, sc: string): void {
    if (f.kind === 'state') {
      // Barreira fecha a fileira, a peça pesada entra (fantasma) e a mira trava no rei
      this.rankBand(f.key, 4);
      const [from, entry] = f.targets;
      if (from && entry) {
        const p = this.xy(from);
        const e = this.xy(entry);
        this.drawLine(p, e, '#ff3b30', 6, 'under', 20, 34, 90, 97, 'flow');
        this.ghost(this.pieceCode(from), p, e, 30, 48, 90, 0.75);
        this.flash(entry, '#ff3b30', 48, 44);
      }
      this.lockOn(f.key, '#ff3b30', 54, 40);
      this.animPiece(f.key, `0%{transform:translate(0,0)} 54%{transform:translate(0,0)} 57%{transform:translate(-4px,0)} 60%{transform:translate(4px,0)} 63%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
      this.badge(f.key, sc, 'crown', 58);
      return;
    }
    const king = f.targets[0];
    if (king) { this.rankBand(king, 4); this.lockOn(king, '#ff3b30', 40, 40); }
    this.halo(f.key, sc, 10);
    this.shock(f.key, sc, 22, 2);
  }

  mate(f: Effect, sc: string): void {
    const king = f.targets[0];
    if (king) {
      const [x, y] = this.xy(king);
      // A mira se fecha em três passos e a coroa racha
      for (let i = 0; i < 3; i++) {
        const c = this.el('circle', { cx: x, cy: y, r: 46, fill: 'none', stroke: '#ff2020', 'stroke-width': 4, 'stroke-dasharray': '14 8' }, this.c.over);
        const a = 6 + i * 10;
        anim(c, `0%{opacity:0;transform:scale(2.6) rotate(0)} ${pct(a)}{opacity:0;transform:scale(${2.6 - i * 0.5}) rotate(0)} ${pct(a + 4)}{opacity:1} ${pct(a + 10)}{opacity:1;transform:scale(${1.9 - i * 0.45}) rotate(90deg)} ${pct(36)}{opacity:${i === 2 ? 1 : 0};transform:scale(1) rotate(180deg)} 90%{opacity:${i === 2 ? 1 : 0};transform:scale(1) rotate(180deg)} 97%{opacity:0} 100%{opacity:0}`, 'ease-in-out');
      }
      this.lockOn(king, '#ff2020', 38, 40);
      this.halo(king, '#ff2020', 36, 52, 0.65);
      const crack = this.el('path', { d: `M${x - 6} ${y - 40} L${x + 4} ${y - 18} L${x - 6} ${y - 2} L${x + 6} ${y + 16} L${x - 2} ${y + 38}`, pathLength: 100, fill: 'none', stroke: '#fff', 'stroke-width': 3.5, 'stroke-dasharray': '100 100' }, this.c.over);
      anim(crack, drawFrames(44, 56));
      this.animPiece(king, `0%{transform:translate(0,0);filter:none} 38%{transform:translate(0,0)} 40%{transform:translate(-5px,0) rotate(-6deg);filter:drop-shadow(0 0 8px #ff2020)} 44%{transform:translate(5px,0) rotate(6deg)} 48%{transform:translate(0,0) rotate(0)} 56%{transform:rotate(-10deg) translateY(4px)} 90%{transform:rotate(-10deg) translateY(4px);filter:drop-shadow(0 0 8px #ff2020)} 100%{transform:translate(0,0);filter:none}`);
      this.badge(king, sc, 'crown', 50);
    }
    this.halo(f.key, sc, 4);
  }

  generic(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    this.bolt([x + 20, y - 120], [x, y], 14);
    this.flash(f.key, sc, 16);
    this.shock(f.key, sc, 16, 2);
    this.ring(f.key, sc, 22);
    this.badge(f.key, sc, 'bolt', 22);
  }
}

/** Desenha todos os efeitos. Limpa antes o que já estava desenhado. */
export function paintEffects(ctx: FxCtx, effects: Effect[], allPieces: Iterable<HTMLElement>): void {
  baseStyles();
  ctx.under.innerHTML = '';
  ctx.over.innerHTML = '';
  for (const p of allPieces) {
    p.classList.remove('frozen');
    const s = p.querySelector('svg') as SVGElement | null;
    if (s) { s.style.animation = ''; s.style.transformBox = ''; s.style.transformOrigin = ''; }
  }
  const P = new Painter(ctx);
  P.defs();
  for (const f of effects) {
    const sc = f.side === 'attack' ? GOLD : RED;
    switch (f.id) {
      case 'pin': P.pin(f, sc); break;
      case 'skewer': P.skewer(f, sc); break;
      case 'fork': P.fork(f, sc); break;
      case 'discoveredAttack': P.discovered(f, sc, false); break;
      case 'discoveredCheck': P.discovered(f, sc, true); break;
      case 'doubleCheck': P.doubleCheck(f, sc); break;
      case 'trappedPiece': P.trapped(f, sc); break;
      case 'removeDefender': P.removeDefender(f, sc); break;
      case 'deflection': P.deflection(f, sc); break;
      case 'attraction': P.attraction(f, sc); break;
      case 'promotion': P.promotion(f, sc); break;
      case 'backRankMate': P.backRank(f, sc); break;
      case 'mate': P.mate(f, sc); break;
      default: P.generic(f, sc);
    }
  }
}
