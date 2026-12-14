/**
 * Efeitos visuais de cada tática no tabuleiro (SVG, viewBox 800, casa = 100).
 * Camadas de alto contraste (halo escuro + núcleo luminoso) para leitura cristalina
 * tanto nas casas claras quanto nas casas azuis de mármore, mantendo 60 fps constantes.
 */
import type { Effect } from './Board2D';
import { pieceSvg } from './pieces2d';

const SVGNS = 'http://www.w3.org/2000/svg';
const GOLD = '#ffc83a';
const RED = '#ff4d4d';
/** Duração de um ciclo da cena (s). Todas as partes compartilham o ciclo e ficam sincronizadas. */
const T = 3.4;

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
  .b2 .fx .flow { stroke-dasharray: 18 14; animation: b2dash 0.95s linear infinite; }
  .b2.fx-subtle .fx { opacity: .68; }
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

/** Aplica uma animação em ciclo ao elemento. */
function anim(el: Element, frames: string, timing = 'cubic-bezier(.4,0,.2,1)', dur = T): void {
  const s = (el as SVGElement | HTMLElement).style;
  s.animation = `${kf(frames)} ${dur}s ${timing} infinite both`;
  s.transformBox = 'fill-box';
  s.transformOrigin = 'center';
}

const pct = (x: number) => `${Math.max(0, Math.min(100, x)).toFixed(1)}%`;

function showFrames(a: number, b = 88, c = 96, pop = false, op = 1): string {
  const s0 = pop ? 'transform:scale(.25);' : '';
  const s1 = pop ? 'transform:scale(1.14);' : '';
  const s2 = pop ? 'transform:scale(1);' : '';
  return `0%{opacity:0;${s0}} ${pct(a)}{opacity:0;${s0}} ${pct(a + 4.5)}{opacity:${op};${s1}} ${pct(a + 8.5)}{opacity:${op};${s2}} ${pct(b)}{opacity:${op};${s2}} ${pct(c)}{opacity:0;${s2}} 100%{opacity:0;${s2}}`;
}

function drawFrames(a: number, b: number, hold = 88, end = 96, op = 1): string {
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

      // Bloom suave
      const f = this.el('filter', { id: 'b2glow' + sfx, x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
      this.el('feGaussianBlur', { stdDeviation: 6.5 }, f);

      // Sombra escura para destaque sobre o mármore claro
      const sh = this.el('filter', { id: 'b2sh' + sfx, x: '-35%', y: '-35%', width: '170%', height: '170%' }, d);
      this.el('feDropShadow', { dx: 0, dy: 2.5, stdDeviation: 3.5, 'flood-color': '#06111c', 'flood-opacity': 0.72 }, sh);

      // Cristal de gelo com contraste safira
      const ice = this.el('linearGradient', { id: 'b2ice' + sfx, x1: 0, y1: 0, x2: 1, y2: 1 }, d);
      this.el('stop', { offset: '0', 'stop-color': '#e8fbff', 'stop-opacity': 0.86 }, ice);
      this.el('stop', { offset: '.42', 'stop-color': '#56c7f5', 'stop-opacity': 0.56 }, ice);
      this.el('stop', { offset: '1', 'stop-color': '#0b5f96', 'stop-opacity': 0.72 }, ice);

      // Pilar dourado da promoção
      const pil = this.el('linearGradient', { id: 'b2pillar' + sfx, x1: 0, y1: 1, x2: 0, y2: 0 }, d);
      this.el('stop', { offset: '0', 'stop-color': '#d6961c', 'stop-opacity': 0.1 }, pil);
      this.el('stop', { offset: '.55', 'stop-color': '#ffd65c', 'stop-opacity': 0.55 }, pil);
      this.el('stop', { offset: '1', 'stop-color': '#fff6cc', 'stop-opacity': 0.88 }, pil);

      // Faixa diagonal do corredor
      const hatch = this.el('pattern', { id: 'b2hatch' + sfx, width: 22, height: 22, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d);
      this.el('rect', { width: 11, height: 22, fill: '#e02424', opacity: 0.45 }, hatch);
      this.el('rect', { x: 11, width: 11, height: 22, fill: '#2a0606', opacity: 0.22 }, hatch);

      // Núcleo do laser
      const orb = this.el('radialGradient', { id: 'b2orb' + sfx }, d);
      this.el('stop', { offset: '0', 'stop-color': '#ffffff' }, orb);
      this.el('stop', { offset: '.35', 'stop-color': '#ff6a5a' }, orb);
      this.el('stop', { offset: '.7', 'stop-color': '#d81313', 'stop-opacity': 0.8 }, orb);
      this.el('stop', { offset: '1', 'stop-color': '#8a0505', 'stop-opacity': 0 }, orb);

      // Gradiente metálico de aço (jaula)
      const steel = this.el('linearGradient', { id: 'b2steel' + sfx, x1: 0, y1: 0, x2: 1, y2: 0 }, d);
      this.el('stop', { offset: '0', 'stop-color': '#52606d' }, steel);
      this.el('stop', { offset: '.4', 'stop-color': '#eef4f8' }, steel);
      this.el('stop', { offset: '1', 'stop-color': '#2e3842' }, steel);
    }
  }

  glowId(l: 'under' | 'over'): string { return l === 'under' ? 'url(#b2glow)' : 'url(#b2glow2)'; }
  shId(l: 'under' | 'over'): string { return l === 'under' ? 'url(#b2sh)' : 'url(#b2sh2)'; }
  xy(sq: string): [number, number] { return this.c.center(sq); }

  pieceSvgEl(sq: string): SVGElement | null {
    return (this.c.pieceEl(sq)?.querySelector('svg') as SVGElement | null) ?? null;
  }
  pieceCode(sq: string): string | null { return this.c.pieceEl(sq)?.dataset.code ?? null; }

  animPiece(sq: string, frames: string, timing = 'ease-in-out'): void {
    const s = this.pieceSvgEl(sq);
    if (s) anim(s, frames, timing);
  }

  ghost(code: string | null, from: [number, number], to: [number, number], a: number, b: number, hold = 88, op = 0.78): SVGImageElement | null {
    if (!code) return null;
    const [x, y] = from;
    const img = this.el('image', { href: pieceUrl(code), x: x - 50, y: y - 50, width: 100, height: 100 }, this.c.over);
    img.style.filter = 'drop-shadow(0 0 8px rgba(105,210,255,.95)) drop-shadow(0 3px 6px rgba(6,16,28,.65))';
    const dx = to[0] - x;
    const dy = to[1] - y;
    anim(
      img,
      `0%{opacity:0;transform:translate(0,0) scale(.94)} ${pct(a - 4)}{opacity:0;transform:translate(0,0) scale(.94)} ${pct(a)}{opacity:${op};transform:translate(0,0) scale(1)} ${pct(b)}{opacity:${op};transform:translate(${dx}px,${dy}px) scale(1)} ${pct(hold)}{opacity:${op};transform:translate(${dx}px,${dy}px) scale(1)} ${pct(hold + 6)}{opacity:0;transform:translate(${dx}px,${dy}px) scale(.96)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`,
      'cubic-bezier(.22,1,.36,1)',
    );
    return img;
  }

  /** Linha luminosa com base escura de contraste, brilho e núcleo vivo. */
  drawLine(p1: [number, number], p2: [number, number], color: string, w: number, l: 'under' | 'over', a: number, b: number, hold = 88, end = 96, dash = ''): SVGGElement {
    const g = this.g(l);
    const d = `M${p1[0]} ${p1[1]} L${p2[0]} ${p2[1]}`;
    // Contorno escuro fino garante legibilidade sobre casas claras
    const casing = this.el('path', { d, pathLength: 100, stroke: '#07131f', 'stroke-width': w + 5, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45, 'stroke-dasharray': '100 100' }, g);
    anim(casing, drawFrames(a, b, hold, end, 0.45), 'ease-out');
    const glow = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w * 2.8, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45, filter: this.glowId(l), 'stroke-dasharray': '100 100' }, g);
    anim(glow, drawFrames(a, b, hold, end, 0.45), 'ease-out');
    const core = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', fill: 'none', 'stroke-dasharray': '100 100' }, g);
    anim(core, drawFrames(a, b, hold, end), 'ease-out');
    if (dash) {
      const wrap = this.el('g', {}, g);
      this.el('path', { d, stroke: '#ffffff', 'stroke-width': Math.max(2.2, w / 2.6), 'stroke-linecap': 'round', fill: 'none', class: 'flow' }, wrap);
      anim(wrap, showFrames(b, hold, end, false, 0.85));
    }
    return g;
  }

  drawPath(d: string, color: string, w: number, l: 'under' | 'over', a: number, b: number, hold = 88, end = 96): void {
    const g = this.g(l);
    const casing = this.el('path', { d, pathLength: 100, stroke: '#081320', 'stroke-width': w + 5.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: 0.48, 'stroke-dasharray': '100 100' }, g);
    anim(casing, drawFrames(a, b, hold, end, 0.48), 'ease-out');
    const glow = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w * 2.6, 'stroke-linecap': 'round', fill: 'none', opacity: 0.48, filter: this.glowId(l), 'stroke-dasharray': '100 100' }, g);
    anim(glow, drawFrames(a, b, hold, end, 0.48), 'ease-out');
    const core = this.el('path', { d, pathLength: 100, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', 'stroke-dasharray': '100 100' }, g);
    anim(core, drawFrames(a, b, hold, end), 'ease-out');
    const hot = this.el('path', { d, pathLength: 100, stroke: '#fff7dc', 'stroke-width': Math.max(2, w * 0.34), 'stroke-linecap': 'round', fill: 'none', 'stroke-dasharray': '100 100' }, g);
    anim(hot, drawFrames(a, b, hold, end, 0.82), 'ease-out');
  }

  /** Onda de choque expansiva. */
  shock(sq: string | [number, number], color: string, a: number, n = 2, l: 'under' | 'over' = 'over'): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    for (let i = 0; i < n; i++) {
      const c = this.el('circle', { cx: x, cy: y, r: 48, fill: 'none', stroke: color, 'stroke-width': 5.5, filter: this.shId(l) }, this.layer(l));
      const s = a + i * 3.8;
      anim(c, `0%{opacity:0;transform:scale(.22)} ${pct(s)}{opacity:0;transform:scale(.22)} ${pct(s + 1.5)}{opacity:.95;transform:scale(.35)} ${pct(s + 13)}{opacity:0;transform:scale(1.48)} 100%{opacity:0;transform:scale(1.48)}`, 'ease-out');
    }
  }

  /** Faíscas radiantes. */
  sparks(sq: string | [number, number], color: string, a: number, n = 10, dist = 60): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    const g = this.g('over');
    g.setAttribute('filter', 'url(#b2sh2)');
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (i % 2) * 0.28;
      const ln = this.el('line', { x1: x, y1: y, x2: x + Math.cos(ang) * 13, y2: y + Math.sin(ang) * 13, stroke: color, 'stroke-width': 3.6, 'stroke-linecap': 'round' }, g);
      const dx = Math.cos(ang) * dist * (0.72 + (i % 3) * 0.16);
      const dy = Math.sin(ang) * dist * (0.72 + (i % 3) * 0.16);
      (ln as SVGElement).style.transformOrigin = `${x}px ${y}px`;
      ln.style.animation = `${kf(`0%{opacity:0;transform:translate(0,0)} ${pct(a)}{opacity:0;transform:translate(0,0)} ${pct(a + 1.2)}{opacity:1;transform:translate(0,0)} ${pct(a + 12.5)}{opacity:0;transform:translate(${dx}px,${dy}px)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`)} ${T}s ease-out infinite both`;
    }
  }

  /** Mira de precisão com contraste escuro que trava no alvo em `a`%. */
  lockOn(sq: string, color: string, a: number, r = 39): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over');
    g.setAttribute('filter', 'url(#b2sh2)');
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: '#07131f', 'stroke-width': 8.5, 'stroke-dasharray': '19 10', opacity: 0.65 }, g);
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': 4.5, 'stroke-dasharray': '19 10' }, g);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      this.el('line', { x1: x + dx * (r - 11), y1: y + dy * (r - 11), x2: x + dx * (r + 12), y2: y + dy * (r + 12), stroke: '#07131f', 'stroke-width': 9, 'stroke-linecap': 'round', opacity: 0.65 }, g);
      this.el('line', { x1: x + dx * (r - 11), y1: y + dy * (r - 11), x2: x + dx * (r + 12), y2: y + dy * (r + 12), stroke: color, 'stroke-width': 4.8, 'stroke-linecap': 'round' }, g);
    }
    anim(g, `0%{opacity:0;transform:scale(2.1) rotate(-110deg)} ${pct(a - 11)}{opacity:0;transform:scale(2.1) rotate(-110deg)} ${pct(a)}{opacity:1;transform:scale(1) rotate(0deg)} ${pct(a + 2.8)}{transform:scale(.9) rotate(0deg)} ${pct(a + 6)}{transform:scale(1) rotate(0deg)} 88%{opacity:1;transform:scale(1) rotate(0deg)} 96%{opacity:0;transform:scale(1) rotate(0deg)} 100%{opacity:0}`, 'cubic-bezier(.2,.85,.3,1)');
    this.flash(sq, color, a);
  }

  flash(sq: string | [number, number], color: string, a: number, r = 46): void {
    const [x, y] = typeof sq === 'string' ? this.xy(sq) : sq;
    const c = this.el('circle', { cx: x, cy: y, r, fill: color, filter: 'url(#b2glow2)' }, this.c.over);
    anim(c, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 2)}{opacity:.7} ${pct(a + 10)}{opacity:0} 100%{opacity:0}`, 'ease-out');
  }

  ring(sq: string, color: string, a: number, r = 44, w = 5.5): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over');
    g.setAttribute('filter', 'url(#b2sh2)');
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: '#07131f', 'stroke-width': w + 4, opacity: 0.55 }, g);
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': w }, g);
    anim(g, `0%{opacity:0;transform:scale(.62)} ${pct(a)}{opacity:0;transform:scale(.62)} ${pct(a + 5.5)}{opacity:1;transform:scale(1.07)} ${pct(a + 11)}{opacity:.95;transform:scale(1)} ${pct((a + 88) / 2)}{opacity:.55;transform:scale(1.03)} 88%{opacity:.95;transform:scale(1)} 96%{opacity:0} 100%{opacity:0}`);
  }

  halo(sq: string, color: string, a: number, r = 46, op = 0.52): void {
    const [x, y] = this.xy(sq);
    const c = this.el('circle', { cx: x, cy: y, r, fill: color, filter: 'url(#b2glow)' }, this.c.under);
    anim(c, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 7)}{opacity:${op}} ${pct((a + 88) / 2)}{opacity:${op * 0.55}} 88%{opacity:${op}} 96%{opacity:0} 100%{opacity:0}`);
  }

  /** Selo metálico de alto contraste no canto da casa. */
  badge(sq: string, color: string, icon: string, a: number, corner: 'tr' | 'tl' = 'tr'): void {
    const [cx, cy] = this.xy(sq);
    const x = corner === 'tl' ? cx - 31 : cx + 31;
    const y = cy - 32;
    const g = this.g('over');
    g.setAttribute('filter', 'url(#b2sh2)');
    this.el('circle', { cx: x, cy: y, r: 17, fill: '#11161c', stroke: color, 'stroke-width': 2.5 }, g);
    this.el('circle', { cx: x, cy: y, r: 14.5, fill: color }, g);
    const ink = '#171b20';
    const P = (d: string, w = 2.8) => this.el('path', { d, fill: 'none', stroke: ink, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    switch (icon) {
      case 'snow':
        for (const ang of [0, 60, 120]) {
          const r = (ang * Math.PI) / 180;
          P(`M${x - Math.cos(r) * 9.5} ${y - Math.sin(r) * 9.5} L${x + Math.cos(r) * 9.5} ${y + Math.sin(r) * 9.5}`, 2.5);
        }
        break;
      case 'eye':
        P(`M${x - 9.5} ${y} Q${x} ${y - 8.5} ${x + 9.5} ${y} Q${x} ${y + 8.5} ${x - 9.5} ${y} Z`, 2.3);
        this.el('circle', { cx: x, cy: y, r: 3.3, fill: ink }, g);
        break;
      case 'bars':
        P(`M${x - 7.5} ${y - 8.5} L${x - 7.5} ${y + 8.5} M${x} ${y - 8.5} L${x} ${y + 8.5} M${x + 7.5} ${y - 8.5} L${x + 7.5} ${y + 8.5} M${x - 10} ${y - 8.5} L${x + 10} ${y - 8.5}`, 2.5);
        break;
      case 'shield':
        P(`M${x} ${y - 9.5} L${x + 8.5} ${y - 5.5} Q${x + 8.5} ${y + 5.5} ${x} ${y + 10} Q${x - 8.5} ${y + 5.5} ${x - 8.5} ${y - 5.5} Z`, 2.3);
        P(`M${x + 1} ${y - 7.5} L${x - 2} ${y} L${x + 2} ${y + 3} L${x - 1} ${y + 8.5}`, 1.9);
        break;
      case 'star':
        P(`M${x} ${y - 9.5} L${x + 3} ${y - 3} L${x + 9.5} ${y - 3} L${x + 4} ${y + 2} L${x + 6} ${y + 9.5} L${x} ${y + 5} L${x - 6} ${y + 9.5} L${x - 4} ${y + 2} L${x - 9.5} ${y - 3} L${x - 3} ${y - 3} Z`, 2);
        break;
      case 'bolt':
        P(`M${x + 2} ${y - 10} L${x - 5.5} ${y + 1} L${x} ${y + 1} L${x - 2} ${y + 10} L${x + 5.5} ${y - 2} L${x} ${y - 2} Z`, 2.1);
        break;
      case 'magnet':
        P(`M${x - 6.5} ${y - 7.5} L${x - 6.5} ${y + 1} Q${x - 6.5} ${y + 7.5} ${x} ${y + 7.5} Q${x + 6.5} ${y + 7.5} ${x + 6.5} ${y + 1} L${x + 6.5} ${y - 7.5}`, 3.2);
        break;
      case 'crown':
        P(`M${x - 9.5} ${y + 5.5} L${x - 9.5} ${y - 5.5} L${x - 4} ${y} L${x} ${y - 8.5} L${x + 4} ${y} L${x + 9.5} ${y - 5.5} L${x + 9.5} ${y + 5.5} Z`, 2.1);
        break;
      case 'laser':
        P(`M${x - 10} ${y} L${x + 10} ${y}`, 2.8);
        this.el('circle', { cx: x, cy: y, r: 3.8, fill: ink }, g);
        break;
      default: {
        const t = this.el('text', { x, y: y + 6.5, 'text-anchor': 'middle', 'font-size': icon.length > 1 ? 14 : 19, 'font-weight': 800, fill: ink, 'font-family': 'Segoe UI, system-ui, sans-serif' }, g);
        t.textContent = icon;
      }
    }
    anim(g, showFrames(a, 88, 96, true));
  }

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
      const p = this.xy(pinner);
      const b = this.xy(behind);
      // 1. Feixe safira-gelo de alto contraste sob a corrente
      this.drawLine(p, b, '#38bdf8', 7, 'under', 4, 24, 88, 96);
      const len = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const n = Math.max(4, Math.round(len / 28));
      const ang = (Math.atan2(b[1] - p[1], b[0] - p[0]) * 180) / Math.PI;
      const chain = this.g('under');
      chain.setAttribute('filter', 'url(#b2sh)');
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const cx = p[0] + (b[0] - p[0]) * t;
        const cy = p[1] + (b[1] - p[1]) * t;
        const rot = `rotate(${ang + (i % 2 ? 54 : 0)} ${cx} ${cy})`;
        const gLink = this.el('g', {}, chain);
        this.el('ellipse', { cx, cy, rx: 12.5, ry: 6.5, fill: 'none', stroke: '#063354', 'stroke-width': 7, transform: rot, opacity: 0.7 }, gLink);
        this.el('ellipse', { cx, cy, rx: 12.5, ry: 6.5, fill: 'none', stroke: '#d9f8ff', 'stroke-width': 3.6, transform: rot }, gLink);
        anim(gLink, showFrames(4 + 20 * t, 88, 96, true));
      }
      // 4. Linha tracejada até a peça valiosa exposta atrás
      this.drawLine(k, b, sc, 5.5, 'over', 50, 60, 88, 96, 'flow');
      this.ring(behind, sc, 58);
    }
    // 2. Prisma de gelo cristalizado sobre a peça cravada (com contorno safira escuro para contraste)
    const block = this.g('over');
    block.setAttribute('filter', 'url(#b2sh2)');
    this.el('rect', { x: k[0] - 43, y: k[1] - 43, width: 86, height: 86, rx: 13, fill: 'url(#b2ice2)', stroke: '#0c5280', 'stroke-width': 4.5 }, block);
    this.el('rect', { x: k[0] - 41, y: k[1] - 41, width: 82, height: 82, rx: 11, fill: 'none', stroke: '#e8fbff', 'stroke-width': 2.2 }, block);
    const shard = (pts: number[][]) => this.el('polygon', { points: pts.map(([a, b]) => `${k[0] + a},${k[1] + b}`).join(' '), fill: '#ffffff', opacity: 0.72 }, block);
    shard([[-41, -28], [-28, -41], [-19, -41], [-41, -16]]);
    shard([[41, 25], [25, 41], [35, 41], [41, 35]]);
    this.el('path', { d: `M${k[0] - 28} ${k[1] - 10} L${k[0] - 10} ${k[1] - 22} M${k[0] + 12} ${k[1] + 25} L${k[0] + 29} ${k[1] + 11}`, stroke: '#ffffff', 'stroke-width': 2.8, 'stroke-linecap': 'round', opacity: 0.85 }, block);
    anim(block, `0%{opacity:0;transform:scale(.35)} 22%{opacity:0;transform:scale(.35)} 28%{opacity:.88;transform:scale(1.08)} 32%{opacity:.78;transform:scale(1)} 88%{opacity:.78;transform:scale(1)} 96%{opacity:0;transform:scale(1.04)} 100%{opacity:0}`);
    this.sparks(f.key, '#bae6fd', 26, 10, 54);

    // 3. A peça congelada tenta sair da linha e volta travada
    this.c.pieceEl(f.key)?.classList.add('frozen');
    const off = pinner && behind ? this.sideStep(f.key, pinner, behind) : [k[0] + 100, k[1]];
    const tx = (off[0] - k[0]) * 0.2;
    const ty = (off[1] - k[1]) * 0.2;
    this.animPiece(
      f.key,
      `0%{transform:translate(0,0);filter:none} 24%{transform:translate(0,0);filter:none} 30%{filter:drop-shadow(0 0 6px #38bdf8) saturate(.4) brightness(1.06)} 38%{transform:translate(0,0)} 44%{transform:translate(${tx}px,${ty}px)} 48%{transform:translate(${tx * 0.75}px,${ty * 0.75}px)} 52%{transform:translate(0,0)} 54%{transform:translate(-2px,1px)} 56%{transform:translate(2px,-1px)} 58%{transform:translate(0,0)} 88%{filter:drop-shadow(0 0 6px #38bdf8) saturate(.4) brightness(1.06)} 100%{transform:translate(0,0);filter:none}`,
    );
    this.badge(f.key, sc, 'snow', 32);
  }

  skewer(f: Effect, sc: string): void {
    const [front, back] = f.targets;
    if (!front || !back) return;
    const s = this.xy(f.key);
    const fr = this.xy(front);
    const bk = this.xy(back);
    // 1. Carrega energia plasma
    const orb = this.el('circle', { cx: s[0], cy: s[1], r: 30, fill: 'url(#b2orb2)' }, this.c.over);
    anim(orb, `0%{opacity:0;transform:scale(.1)} 4%{opacity:.95;transform:scale(.35)} 17%{opacity:1;transform:scale(1.22)} 21%{opacity:1;transform:scale(.9)} 58%{opacity:.85;transform:scale(1)} 88%{opacity:.85} 96%{opacity:0} 100%{opacity:0}`);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const ln = this.el('line', { x1: s[0] + Math.cos(a) * 58, y1: s[1] + Math.sin(a) * 58, x2: s[0] + Math.cos(a) * 44, y2: s[1] + Math.sin(a) * 44, stroke: '#ff6b57', 'stroke-width': 4, 'stroke-linecap': 'round' }, this.c.over);
      (ln as SVGElement).style.transformOrigin = `${s[0]}px ${s[1]}px`;
      ln.style.animation = `${kf(`0%{opacity:0;transform:scale(1)} 3%{opacity:1;transform:scale(1)} 17%{opacity:0;transform:scale(.3)} 100%{opacity:0;transform:scale(.3)}`)} ${T}s ease-in infinite both`;
    }
    // 2. Laser acerta a peça da frente
    this.drawLine(s, fr, '#ef2323', 8.5, 'over', 19, 26, 88, 96);
    this.drawLine(s, fr, '#fff5f5', 2.6, 'over', 19, 26, 88, 96);
    this.flash(front, '#ff3b30', 26, 40);
    // 3. Peça da frente foge (fantasma) e o laser atravessa até a peça de trás
    if (f.dest) {
      this.animPiece(front, `0%{transform:translate(0,0);opacity:1} 26%{transform:translate(0,0)} 28%{transform:translate(-3px,2px)} 30%{transform:translate(3px,-2px)} 32%{transform:translate(0,0);opacity:1} 37%{opacity:.18} 88%{opacity:.18} 96%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(front), fr, this.xy(f.dest), 33, 45, 88, 0.78);
    } else {
      this.animPiece(front, `0%{transform:translate(0,0)} 26%{transform:translate(0,0)} 28%{transform:translate(-3px,2px)} 30%{transform:translate(3px,-2px)} 32%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    }
    this.drawLine(fr, bk, '#ef2323', 8.5, 'over', 45, 53, 88, 96);
    this.drawLine(fr, bk, '#fff5f5', 2.6, 'over', 45, 53, 88, 96);
    // 4. Impacto na peça de trás
    this.shock(back, '#ff3b30', 53, 3);
    this.sparks(back, '#ffb199', 53, 12, 68);
    this.flash(back, '#ff2020', 53, 48);
    this.animPiece(back, `0%{transform:translate(0,0);filter:none} 53%{transform:translate(0,0);filter:none} 55%{transform:translate(-5px,2px);filter:drop-shadow(0 0 8px #ff2020)} 57%{transform:translate(5px,-2px)} 59%{transform:translate(-3px,1px)} 62%{transform:translate(0,0)} 88%{filter:drop-shadow(0 0 8px #ff2020)} 100%{filter:none}`);
    this.ring(back, sc, 56);
    this.badge(f.key, sc, 'laser', 19);
  }

  fork(f: Effect, sc: string): void {
    const k = this.xy(f.key);
    this.animPiece(f.key, `0%{transform:translateY(0)} 4%{transform:translateY(0) scale(1)} 10%{transform:translateY(-13px) scale(1.1)} 16%{transform:translateY(0) scale(1)} 18%{transform:translateY(-3px)} 20%{transform:translateY(0)} 100%{transform:translateY(0)}`, 'ease-out');
    this.shock(f.key, sc, 15, 1, 'under');
    this.halo(f.key, sc, 12);
    f.targets.forEach((t) => {
      const [x, y] = this.xy(t);
      const mx = (k[0] + x) / 2;
      const my = (k[1] + y) / 2;
      const nx = -(y - k[1]) * 0.2;
      const ny = (x - k[0]) * 0.2;
      this.drawPath(`M${k[0]} ${k[1]} Q${mx + nx} ${my + ny} ${x} ${y}`, sc, 8, 'under', 17, 33);
      this.lockOn(t, sc, 38);
      this.animPiece(t, `0%{transform:translate(0,0)} 38%{transform:translate(0,0)} 40%{transform:translate(-4px,0)} 42%{transform:translate(4px,0)} 44%{transform:translate(-2px,0)} 46%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    });
    this.badge(f.key, sc, `×${f.targets.length}`, 42);
  }

  discovered(f: Effect, sc: string, check: boolean): void {
    const [slider, target] = f.targets;
    const violet = '#b36bff';
    const m = this.xy(f.key);
    const left = this.el('rect', { x: m[0] - 46, y: m[1] - 46, width: 46, height: 92, rx: 6, fill: violet, opacity: 0.42 }, this.c.over);
    const right = this.el('rect', { x: m[0], y: m[1] - 46, width: 46, height: 92, rx: 6, fill: violet, opacity: 0.42 }, this.c.over);
    anim(left, `0%{opacity:0;transform:translateX(0)} 4%{opacity:.46} 21%{opacity:.46;transform:translateX(0)} 33%{opacity:0;transform:translateX(-40px)} 100%{opacity:0;transform:translateX(-40px)}`);
    anim(right, `0%{opacity:0;transform:translateX(0)} 4%{opacity:.46} 21%{opacity:.46;transform:translateX(0)} 33%{opacity:0;transform:translateX(40px)} 100%{opacity:0;transform:translateX(40px)}`);
    if (slider && target) {
      this.animPiece(f.key, `0%{opacity:1} 21%{opacity:1} 29%{opacity:.2} 88%{opacity:.2} 96%{opacity:1} 100%{opacity:1}`);
      if (f.dest) this.ghost(this.pieceCode(f.key), m, this.xy(f.dest), 23, 35, 88, 0.78);
      const s = this.xy(slider);
      const tg = this.xy(target);
      this.drawLine(s, tg, violet, 7.5, 'over', 35, 47, 88, 96, 'flow');
      this.halo(slider, violet, 33, 46, 0.48);
      if (check) {
        this.lockOn(target, '#ff3b30', 49, 40);
        this.badge(target, '#ff3b30', '+', 53, 'tl');
      } else {
        this.shock(target, violet, 47, 2);
        this.ring(target, sc, 49);
      }
      this.animPiece(target, `0%{transform:translate(0,0)} 47%{transform:translate(0,0)} 49%{transform:translate(-4px,1px)} 51%{transform:translate(4px,-1px)} 53%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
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
    this.el('path', { d, fill: 'none', stroke: '#0c2f59', 'stroke-width': 13, opacity: 0.65, 'stroke-linejoin': 'round' }, g);
    this.el('path', { d, fill: 'none', stroke: '#38bdf8', 'stroke-width': 16, opacity: 0.55, filter: 'url(#b2glow2)' }, g);
    this.el('path', { d, fill: 'none', stroke: '#f0fdff', 'stroke-width': 4.4, 'stroke-linejoin': 'round' }, g);
    anim(g, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 1)}{opacity:1} ${pct(a + 3)}{opacity:.32} ${pct(a + 4)}{opacity:1} ${pct(a + 7)}{opacity:.65} ${pct(a + 9)}{opacity:1} 68%{opacity:.88} 72%{opacity:.45} 74%{opacity:1} 88%{opacity:.92} 96%{opacity:0} 100%{opacity:0}`, 'linear');
  }

  doubleCheck(f: Effect, sc: string): void {
    const king = f.kind === 'state' ? f.key : null;
    if (!king) {
      f.targets.forEach((t, i) => { this.ring(t, '#38bdf8', 10 + i * 14); this.badge(t, sc, 'bolt', 14 + i * 14); });
      this.halo(f.key, sc, 6);
      return;
    }
    const kx = this.xy(king);
    f.targets.forEach((t, i) => {
      const a = 12 + i * 15;
      this.bolt(this.xy(t), kx, a);
      this.flash(king, '#bff4ff', a + 1, 46);
      this.sparks(king, '#e9fbff', a + 1, 8, 50);
    });
    this.animPiece(king, `0%{transform:translate(0,0)} 27%{transform:translate(0,0)} 29%{transform:translate(-5px,0) rotate(-4deg)} 32%{transform:translate(5px,0) rotate(4deg)} 35%{transform:translate(-4px,0) rotate(-3deg)} 38%{transform:translate(4px,0) rotate(3deg)} 41%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.ring(king, '#ff3b30', 29, 44, 7);
    this.badge(king, sc, '×2', 31);
  }

  trapped(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    for (const t of f.targets) if (t !== f.key) this.drawLine(this.xy(t), [x, y], sc, 5, 'under', 4, 18, 88, 96, 'flow');
    const cage = this.g('over');
    cage.setAttribute('filter', 'url(#b2sh2)');
    const frame = this.el('rect', { x: x - 43, y: y - 43, width: 86, height: 86, rx: 7, fill: 'rgba(12,18,24,.28)', stroke: '#232c35', 'stroke-width': 7 }, cage);
    const frameHi = this.el('rect', { x: x - 43, y: y - 43, width: 86, height: 86, rx: 7, fill: 'none', stroke: 'url(#b2steel2)', 'stroke-width': 4.5 }, cage);
    anim(frame, showFrames(15, 88, 96));
    anim(frameHi, showFrames(15, 88, 96));
    [-28, -9.5, 9.5, 28].forEach((dx, i) => {
      const bgBar = this.el('line', { x1: x + dx, y1: y - 43, x2: x + dx, y2: y + 43, stroke: '#151c24', 'stroke-width': 7.5, 'stroke-linecap': 'round' }, cage);
      const bar = this.el('line', { x1: x + dx, y1: y - 43, x2: x + dx, y2: y + 43, stroke: 'url(#b2steel2)', 'stroke-width': 4.5, 'stroke-linecap': 'round' }, cage);
      const a = 17 + i * 4.5;
      const kfStr = `0%{opacity:0;transform:translateY(-86px)} ${pct(a)}{opacity:0;transform:translateY(-86px)} ${pct(a + 1)}{opacity:1;transform:translateY(-86px)} ${pct(a + 5)}{opacity:1;transform:translateY(0)} ${pct(a + 6)}{transform:translateY(-5px)} ${pct(a + 7)}{transform:translateY(0)} 88%{opacity:1;transform:translateY(0)} 96%{opacity:0} 100%{opacity:0}`;
      anim(bgBar, kfStr, 'ease-in');
      anim(bar, kfStr, 'ease-in');
    });
    const lock = this.g('over');
    lock.setAttribute('filter', 'url(#b2sh2)');
    this.el('rect', { x: x - 12, y: y + 25, width: 24, height: 19, rx: 4, fill: '#f3c142', stroke: '#151a20', 'stroke-width': 2.6 }, lock);
    this.el('path', { d: `M${x - 7} ${y + 25} L${x - 7} ${y + 18} Q${x} ${y + 9} ${x + 7} ${y + 18} L${x + 7} ${y + 25}`, fill: 'none', stroke: '#f3c142', 'stroke-width': 3.8 }, lock);
    anim(lock, showFrames(38, 88, 96, true));
    this.flash([x, y + 34], '#ffe08a', 40, 18);
    this.animPiece(f.key, `0%{transform:translate(0,0)} 46%{transform:translate(0,0)} 49%{transform:translate(-7px,0)} 52%{transform:translate(7px,0)} 55%{transform:translate(-5px,0)} 58%{transform:translate(5px,0)} 61%{transform:translate(0,0)} 72%{transform:translate(0,-5px)} 75%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.badge(f.key, sc, 'bars', 42);
  }

  shield(c: [number, number], fill: string, stroke: string): SVGGElement {
    const [x, y] = c;
    const g = this.g('over');
    g.setAttribute('filter', 'url(#b2sh2)');
    this.el('path', { d: `M${x} ${y - 40} L${x + 34} ${y - 26} Q${x + 34} ${y + 18} ${x} ${y + 42} Q${x - 34} ${y + 18} ${x - 34} ${y - 26} Z`, fill, stroke: '#082538', 'stroke-width': 7 }, g);
    this.el('path', { d: `M${x} ${y - 40} L${x + 34} ${y - 26} Q${x + 34} ${y + 18} ${x} ${y + 42} Q${x - 34} ${y + 18} ${x - 34} ${y - 26} Z`, fill: 'none', stroke, 'stroke-width': 3.8 }, g);
    return g;
  }

  removeDefender(f: Effect, sc: string): void {
    const d = this.xy(f.key);
    for (const t of f.targets) {
      this.drawLine(d, this.xy(t), '#34d399', 5.5, 'under', 4, 18, 54, 59, 'flow');
      const [tx, ty] = this.xy(t);
      const mini = this.g('over');
      mini.setAttribute('filter', 'url(#b2sh2)');
      this.el('path', { d: `M${tx - 30} ${ty - 44} l10 -4 l10 4 q0 12 -10 18 q-10 -6 -10 -18 Z`, fill: '#34d399', stroke: '#0c1f1a', 'stroke-width': 2.2 }, mini);
      anim(mini, `0%{opacity:0} 15%{opacity:0} 19%{opacity:1} 54%{opacity:1} 59%{opacity:0} 100%{opacity:0}`);
      this.drawLine(d, this.xy(t), '#ff3b30', 4.5, 'under', 60, 68, 88, 96);
      this.lockOn(t, sc, 64);
    }
    const sh = this.shield(d, 'rgba(56,189,248,.28)', '#7dd3fc');
    anim(sh, `0%{opacity:0;transform:scale(.4)} 19%{opacity:0;transform:scale(.4)} 25%{opacity:1;transform:scale(1.07)} 28%{transform:scale(1)} 54%{opacity:1;transform:scale(1)} 59%{opacity:0;transform:scale(1.24)} 100%{opacity:0;transform:scale(1.24)}`);
    const crack = this.el('path', { d: `M${d[0] + 4} ${d[1] - 38} L${d[0] - 8} ${d[1] - 8} L${d[0] + 8} ${d[1] + 6} L${d[0] - 4} ${d[1] + 40} M${d[0] - 8} ${d[1] - 8} L${d[0] - 24} ${d[1] - 2} M${d[0] + 8} ${d[1] + 6} L${d[0] + 22} ${d[1] + 16}`, pathLength: 100, fill: 'none', stroke: '#ff3b30', 'stroke-width': 4.5, 'stroke-linejoin': 'round', 'stroke-dasharray': '100 100', filter: 'url(#b2sh2)' }, this.c.over);
    anim(crack, `0%{stroke-dashoffset:100;opacity:0} 31%{stroke-dashoffset:100;opacity:1} 49%{stroke-dashoffset:0;opacity:1} 54%{opacity:1} 59%{opacity:0} 100%{opacity:0;stroke-dashoffset:0}`);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const px = d[0] + Math.cos(a) * 14;
      const py = d[1] + Math.sin(a) * 18;
      const frag = this.el('polygon', { points: `${px},${py - 8} ${px + 9},${py + 4} ${px - 6},${py + 7}`, fill: '#bae6fd', stroke: '#0c4a6e', 'stroke-width': 1.8 }, this.c.over);
      const dx = Math.cos(a) * 55;
      const dy = Math.sin(a) * 55 + 24;
      anim(frag, `0%{opacity:0;transform:translate(0,0) rotate(0)} 54%{opacity:0;transform:translate(0,0) rotate(0)} 55%{opacity:1} 70%{opacity:0;transform:translate(${dx}px,${dy}px) rotate(${i % 2 ? 160 : -160}deg)} 100%{opacity:0;transform:translate(${dx}px,${dy}px)}`, 'ease-out');
    }
    this.animPiece(f.key, `0%{transform:translate(0,0)} 54%{transform:translate(0,0)} 56%{transform:translate(-4px,1px)} 58%{transform:translate(4px,-1px)} 60%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
    this.badge(f.key, sc, 'shield', 23);
  }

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
    this.el('path', { d: wave(9), fill: 'none', stroke: '#1c1005', 'stroke-width': 11, opacity: 0.45, 'stroke-linecap': 'round' }, g);
    this.el('path', { d: wave(9), fill: 'none', stroke: color, 'stroke-width': 17, opacity: 0.35, filter: 'url(#b2glow)' }, g);
    const p = this.el('path', { d: wave(9), fill: 'none', stroke: color, 'stroke-width': 5.5, 'stroke-linecap': 'round' }, g);
    this.el('animate', { attributeName: 'd', dur: '0.45s', repeatCount: 'indefinite', values: `${wave(11)};${wave(-11)};${wave(11)}` }, p);
    if (snap === null) anim(g, showFrames(a, 88, 96));
    else anim(g, `0%{opacity:0} ${pct(a)}{opacity:0} ${pct(a + 5)}{opacity:1} ${pct(snap)}{opacity:1} ${pct(snap + 2)}{opacity:0} 100%{opacity:0}`);
  }

  deflection(f: Effect, sc: string): void {
    const orange = '#ff9f43';
    if (f.kind === 'state') {
      f.targets.forEach((t, i) => {
        this.elastic(this.xy(f.key), this.xy(t), orange, 6 + i * 6, i === 0 ? 56 : null);
        if (i === 0) {
          this.sparks([(this.xy(f.key)[0] + this.xy(t)[0]) / 2, (this.xy(f.key)[1] + this.xy(t)[1]) / 2], orange, 56, 8, 40);
          this.lockOn(t, sc, 62);
        } else this.ring(t, sc, 20);
      });
      const pulls = f.targets.map((t) => { const [x, y] = this.xy(t); const [kx, ky] = this.xy(f.key); const l = Math.hypot(x - kx, y - ky) || 1; return [((x - kx) / l) * 7, ((y - ky) / l) * 7]; });
      const [a1, b1] = pulls[0] ?? [6, 0];
      const [a2, b2] = pulls[1] ?? [-6, 0];
      this.animPiece(f.key, `0%{transform:translate(0,0)} 15%{transform:translate(${a1}px,${b1}px)} 25%{transform:translate(${a2}px,${b2}px)} 35%{transform:translate(${a1}px,${b1}px)} 45%{transform:translate(${a2}px,${b2}px)} 53%{transform:translate(${a1 * 1.35}px,${b1 * 1.35}px)} 58%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
      this.halo(f.key, orange, 6);
      this.badge(f.key, sc, '!!', 12);
      return;
    }
    const [def, x] = f.targets;
    if (def && x) {
      this.elastic(this.xy(def), this.xy(x), orange, 6, 48);
      this.drawLine(this.xy(def), this.xy(f.key), sc, 6, 'under', 14, 29, 88, 96, 'flow');
      const dp = this.xy(def);
      const kp = this.xy(f.key);
      this.animPiece(def, `0%{opacity:1} 29%{opacity:1} 37%{opacity:.22} 88%{opacity:.22} 96%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(def), dp, kp, 31, 46, 88, 0.78);
      this.sparks([(dp[0] + this.xy(x)[0]) / 2, (dp[1] + this.xy(x)[1]) / 2], orange, 48, 8, 40);
      this.lockOn(x, sc, 56);
    }
    this.halo(f.key, sc, 10);
    this.badge(f.key, sc, '!!', 14);
  }

  attraction(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    for (let i = 0; i < 3; i++) {
      const c = this.el('circle', { cx: x, cy: y, r: 68, fill: 'none', stroke: sc, 'stroke-width': 4.5, filter: 'url(#b2sh2)' }, this.c.over);
      anim(c, `0%{opacity:0;transform:scale(1.28)} 12%{opacity:.92} 36%{opacity:0;transform:scale(.18)} 100%{opacity:0;transform:scale(.18)}`, 'ease-in', T / 3);
      c.style.animationDelay = `${(i * T) / 9}s`;
    }
    for (const t of f.targets) {
      if (t === f.key) continue;
      const p = this.xy(t);
      this.drawLine(p, [x, y], sc, 5.5, 'under', 10, 26, 88, 96, 'flow');
      this.animPiece(t, `0%{opacity:1} 27%{opacity:1} 33%{opacity:.22} 88%{opacity:.22} 96%{opacity:1} 100%{opacity:1}`);
      this.ghost(this.pieceCode(t), p, [x, y], 29, 46, 88, 0.78);
      this.lockOn(f.key, sc, 54);
    }
    this.badge(f.key, sc, 'magnet', 8);
  }

  promotion(f: Effect, sc: string): void {
    const dest = f.kind === 'state' ? f.targets[0] ?? f.key : f.key;
    const from = f.kind === 'state' ? f.key : null;
    const d = this.xy(dest);
    const code = from ? this.pieceCode(from) : this.pieceCode(dest);
    const p1 = from ? this.xy(from) : d;
    const top = Math.min(p1[1], d[1]) - 46;
    const bottom = Math.max(p1[1], d[1]) + 46;
    const pillar = this.el('rect', { x: Math.min(p1[0], d[0]) - 36, y: top, width: Math.abs(d[0] - p1[0]) + 72, height: bottom - top, rx: 30, fill: 'url(#b2pillar)' }, this.c.under);
    anim(pillar, `0%{opacity:0;transform:scaleY(.1)} 4%{opacity:0;transform:scaleY(.1)} 16%{opacity:1;transform:scaleY(1)} 88%{opacity:1;transform:scaleY(1)} 96%{opacity:0} 100%{opacity:0}`);
    if (from && code) {
      this.animPiece(from, `0%{opacity:1} 16%{opacity:1} 22%{opacity:.22} 88%{opacity:.22} 96%{opacity:1} 100%{opacity:1}`);
      this.ghost(code, p1, d, 18, 39, 43, 0.82);
      const queen = code === 'P' ? 'Q' : 'q';
      const q = this.el('image', { href: pieceUrl(queen), x: d[0] - 50, y: d[1] - 50, width: 100, height: 100 }, this.c.over);
      q.style.filter = 'drop-shadow(0 0 10px #ffd447) drop-shadow(0 2px 6px rgba(20,14,4,.6))';
      anim(q, `0%{opacity:0;transform:scale(.3)} 43%{opacity:0;transform:scale(.3)} 49%{opacity:.98;transform:scale(1.18)} 53%{transform:scale(1)} 88%{opacity:.98;transform:scale(1)} 96%{opacity:0} 100%{opacity:0}`);
    }
    this.shock(dest, '#ffd447', 45, 2);
    this.sparks(dest, '#ffe9a0', 45, 14, 72);
    this.flash(dest, '#ffe9a0', 45, 48);
    this.badge(dest, sc, 'star', 49);
  }

  rankBand(kingSq: string, a: number): void {
    const [, y] = this.xy(kingSq);
    const g = this.g('under');
    this.el('rect', { x: 0, y: y - 50, width: 800, height: 100, fill: 'url(#b2hatch)' }, g);
    this.el('line', { x1: 0, y1: y - 48, x2: 800, y2: y - 48, stroke: '#ff3b30', 'stroke-width': 4.5 }, g);
    this.el('line', { x1: 0, y1: y + 48, x2: 800, y2: y + 48, stroke: '#ff3b30', 'stroke-width': 4.5 }, g);
    (g as SVGElement).style.transformOrigin = `0px ${y}px`;
    g.style.animation = `${kf(`0%{opacity:0;transform:scaleX(0)} ${pct(a)}{opacity:0;transform:scaleX(0)} ${pct(a + 1)}{opacity:1;transform:scaleX(0)} ${pct(a + 14)}{opacity:1;transform:scaleX(1)} 88%{opacity:1;transform:scaleX(1)} 96%{opacity:0;transform:scaleX(1)} 100%{opacity:0}`)} ${T}s ease-out infinite both`;
  }

  backRank(f: Effect, sc: string): void {
    if (f.kind === 'state') {
      this.rankBand(f.key, 4);
      const [from, entry] = f.targets;
      if (from && entry) {
        const p = this.xy(from);
        const e = this.xy(entry);
        this.drawLine(p, e, '#ff3b30', 6.5, 'under', 19, 33, 88, 96, 'flow');
        this.ghost(this.pieceCode(from), p, e, 29, 46, 88, 0.78);
        this.flash(entry, '#ff3b30', 46, 44);
      }
      this.lockOn(f.key, '#ff3b30', 52, 40);
      this.animPiece(f.key, `0%{transform:translate(0,0)} 52%{transform:translate(0,0)} 55%{transform:translate(-4px,0)} 58%{transform:translate(4px,0)} 61%{transform:translate(0,0)} 100%{transform:translate(0,0)}`);
      this.badge(f.key, sc, 'crown', 56);
      return;
    }
    const king = f.targets[0];
    if (king) { this.rankBand(king, 4); this.lockOn(king, '#ff3b30', 38, 40); }
    this.halo(f.key, sc, 10);
    this.shock(f.key, sc, 21, 2);
  }

  mate(f: Effect, sc: string): void {
    const king = f.targets[0];
    if (king) {
      const [x, y] = this.xy(king);
      for (let i = 0; i < 3; i++) {
        const c = this.el('circle', { cx: x, cy: y, r: 46, fill: 'none', stroke: '#ff2424', 'stroke-width': 4.5, 'stroke-dasharray': '14 8', filter: 'url(#b2sh2)' }, this.c.over);
        const a = 6 + i * 9.5;
        anim(c, `0%{opacity:0;transform:scale(2.5) rotate(0)} ${pct(a)}{opacity:0;transform:scale(${2.5 - i * 0.48}) rotate(0)} ${pct(a + 4)}{opacity:1} ${pct(a + 9.5)}{opacity:1;transform:scale(${1.85 - i * 0.43}) rotate(90deg)} ${pct(35)}{opacity:${i === 2 ? 1 : 0};transform:scale(1) rotate(180deg)} 88%{opacity:${i === 2 ? 1 : 0};transform:scale(1) rotate(180deg)} 96%{opacity:0} 100%{opacity:0}`, 'ease-in-out');
      }
      this.lockOn(king, '#ff2424', 36, 40);
      this.halo(king, '#ff2424', 34, 52, 0.65);
      const crack = this.el('path', { d: `M${x - 6} ${y - 40} L${x + 4} ${y - 18} L${x - 6} ${y - 2} L${x + 6} ${y + 16} L${x - 2} ${y + 38}`, pathLength: 100, fill: 'none', stroke: '#fff', 'stroke-width': 3.6, 'stroke-dasharray': '100 100', filter: 'url(#b2sh2)' }, this.c.over);
      anim(crack, drawFrames(42, 54));
      this.animPiece(king, `0%{transform:translate(0,0);filter:none} 36%{transform:translate(0,0)} 38%{transform:translate(-5px,0) rotate(-6deg);filter:drop-shadow(0 0 8px #ff2424)} 42%{transform:translate(5px,0) rotate(6deg)} 46%{transform:translate(0,0) rotate(0)} 54%{transform:rotate(-10deg) translateY(4px)} 88%{transform:rotate(-10deg) translateY(4px);filter:drop-shadow(0 0 8px #ff2424)} 100%{transform:translate(0,0);filter:none}`);
      this.badge(king, sc, 'crown', 48);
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
