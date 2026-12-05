/**
 * Efeitos visuais de cada tática no tabuleiro (SVG, viewBox 800, casa = 100).
 * Cada tema tem identidade própria:
 *   cravada = peça congelada num bloco de gelo, corrente de quem crava até a peça de trás
 *   espetada = raio laser vermelho que atravessa a peça da frente e explode na de trás
 *   garfo = dentes do garfo até os alvos, com miras girando
 *   descoberto = raio-x violeta escondido atrás da peça que vai sair
 *   xeque duplo = dois raios elétricos no rei
 *   peça presa = jaula
 *   remover o defensor = escudo rachado ligado à peça que ele protege
 *   desvio/sobrecarga = elásticos esticados do defensor até as obrigações
 *   atração = ímã puxando para a casa
 *   promoção = coluna de luz dourada e estrela
 *   mate de corredor = faixa de barreira na fileira do rei e mira no rei
 *   mate = mira vermelha no rei
 * A cor do lado (dourado = sua chance, vermelho = ameaça) aparece nos selos e anéis.
 */
import type { Effect } from './Board2D';

const SVGNS = 'http://www.w3.org/2000/svg';
const GOLD = '#ffc83a';
const RED = '#ff4d4d';

export interface FxCtx {
  under: SVGSVGElement;
  over: SVGSVGElement;
  center(sq: string): [number, number];
  pieceEl(sq: string): HTMLElement | undefined;
}

let styled = false;
function addStyles(): void {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
  .b2 .fx .spin { transform-box: fill-box; transform-origin: center; animation: fxSpin 5s linear infinite; }
  .b2 .fx .zap { animation: fxZap .12s steps(2) infinite; }
  .b2 .fx .frost { animation: fxFrost 2.6s ease-in-out infinite; }
  .b2 .fx .scan { stroke-dasharray: 10 14; animation: b2dash 1.4s linear infinite; }
  .b2 .fx .slow { stroke-dasharray: 16 10; animation: b2dash 2.6s linear infinite; }
  .b2 .fx .shake { transform-box: fill-box; transform-origin: center; animation: fxShake .35s ease-in-out infinite; }
  .b2 .fx .crack { stroke-dasharray: 140; stroke-dashoffset: 140; animation: fxCrack 1.8s ease-out infinite; }
  .b2 .fx .breathe { transform-box: fill-box; transform-origin: center; animation: fxBreathe 1.6s ease-in-out infinite; }
  .b2 .pc.frozen svg { filter: drop-shadow(0 0 5px #bdf1ff) drop-shadow(0 0 2px #ffffff) saturate(.35) brightness(1.08); }
  @keyframes fxSpin { to { transform: rotate(360deg); } }
  @keyframes fxZap { 0% { opacity: 1; } 100% { opacity: .78; } }
  @keyframes fxFrost { 0%, 100% { opacity: .62; } 50% { opacity: .9; } }
  @keyframes fxShake { 0%, 100% { transform: translate(0, 0); } 25% { transform: translate(-2px, 1px); } 75% { transform: translate(2px, -1px); } }
  @keyframes fxCrack { 0% { stroke-dashoffset: 140; } 60%, 100% { stroke-dashoffset: 0; } }
  @keyframes fxBreathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
  @media (prefers-reduced-motion: reduce) { .b2 .fx * { animation: none !important; } }
  `;
  document.head.appendChild(st);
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

  g(layer: 'under' | 'over', cls = 'grow'): SVGGElement {
    return this.el('g', { class: cls }, layer === 'under' ? this.c.under : this.c.over);
  }

  defs(): void {
    const d = this.el('defs', {}, this.c.under);
    const f = this.el('filter', { id: 'b2glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, d);
    this.el('feGaussianBlur', { stdDeviation: 7 }, f);
    const ice = this.el('linearGradient', { id: 'b2ice', x1: 0, y1: 0, x2: 1, y2: 1 }, d);
    this.el('stop', { offset: '0', 'stop-color': '#ffffff', 'stop-opacity': 0.85 }, ice);
    this.el('stop', { offset: '.45', 'stop-color': '#bfefff', 'stop-opacity': 0.55 }, ice);
    this.el('stop', { offset: '1', 'stop-color': '#4fb3e6', 'stop-opacity': 0.6 }, ice);
    const pil = this.el('linearGradient', { id: 'b2pillar', x1: 0, y1: 1, x2: 0, y2: 0 }, d);
    this.el('stop', { offset: '0', 'stop-color': '#ffd447', 'stop-opacity': 0.05 }, pil);
    this.el('stop', { offset: '1', 'stop-color': '#ffe9a0', 'stop-opacity': 0.75 }, pil);
    const hatch = this.el('pattern', { id: 'b2hatch', width: 22, height: 22, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d);
    this.el('rect', { width: 11, height: 22, fill: '#ff3b30', opacity: 0.5 }, hatch);
    // Os filtros ficam no primeiro SVG; o segundo também precisa deles
    const d2 = this.el('defs', {}, this.c.over);
    const f2 = this.el('filter', { id: 'b2glow2', x: '-50%', y: '-50%', width: '200%', height: '200%' }, d2);
    this.el('feGaussianBlur', { stdDeviation: 6 }, f2);
    const ice2 = ice.cloneNode(true) as SVGElement;
    ice2.setAttribute('id', 'b2ice2');
    d2.appendChild(ice2);
  }

  xy(sq: string): [number, number] { return this.c.center(sq); }

  /** Linha com brilho por baixo e núcleo por cima. */
  glowLine(a: string, b: string, color: string, width: number, layer: 'under' | 'over', coreCls = 'flow'): SVGGElement {
    const [x1, y1] = this.xy(a);
    const [x2, y2] = this.xy(b);
    const g = this.g(layer);
    this.el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width * 3, 'stroke-linecap': 'round', opacity: 0.4, filter: `url(#${layer === 'under' ? 'b2glow' : 'b2glow2'})` }, g);
    this.el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', class: coreCls }, g);
    return g;
  }

  ring(sq: string, color: string, r = 44, w = 6): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over');
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': w, class: 'pulse' }, g);
  }

  halo(sq: string, color: string, r = 46, op = 0.45): void {
    const [x, y] = this.xy(sq);
    this.el('circle', { cx: x, cy: y, r, fill: color, opacity: op, filter: 'url(#b2glow)', class: 'pulse' }, this.c.under);
  }

  /** Selo redondo num canto da casa. */
  badge(sq: string, color: string, icon: string, corner: 'tr' | 'tl' = 'tr'): void {
    const [cx, cy] = this.xy(sq);
    const x = corner === 'tl' ? cx - 31 : cx + 31;
    const y = cy - 32;
    const g = this.g('over');
    this.el('circle', { cx: x, cy: y, r: 16, fill: color, stroke: '#1d2124', 'stroke-width': 3 }, g);
    const ink = '#1d2124';
    const P = (d: string, w = 3) => this.el('path', { d, fill: 'none', stroke: ink, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    switch (icon) {
      case 'snow':
        for (const a of [0, 60, 120]) {
          const r = (a * Math.PI) / 180;
          const dx = Math.cos(r) * 10;
          const dy = Math.sin(r) * 10;
          P(`M${x - dx} ${y - dy} L${x + dx} ${y + dy}`, 2.6);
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
      default: {
        const t = this.el('text', { x, y: y + 7, 'text-anchor': 'middle', 'font-size': icon.length > 1 ? 15 : 20, 'font-weight': 800, fill: ink, 'font-family': 'Segoe UI, system-ui, sans-serif' }, g);
        t.textContent = icon;
      }
    }
  }

  /** Mira girando em volta da casa. */
  reticle(sq: string, color: string, r = 36): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over', 'spin');
    this.el('circle', { cx: x, cy: y, r, fill: 'none', stroke: color, 'stroke-width': 4, 'stroke-dasharray': '18 10' }, g);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      this.el('line', { x1: x + dx * (r - 10), y1: y + dy * (r - 10), x2: x + dx * (r + 10), y2: y + dy * (r + 10), stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' }, g);
    }
  }

  /** Explosão de faíscas. */
  burst(sq: string, color: string, r1 = 18, r2 = 40): void {
    const [x, y] = this.xy(sq);
    const g = this.g('over', 'spin');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rr = i % 2 ? r2 - 10 : r2;
      this.el('line', { x1: x + Math.cos(a) * r1, y1: y + Math.sin(a) * r1, x2: x + Math.cos(a) * rr, y2: y + Math.sin(a) * rr, stroke: color, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
    }
  }

  // ---------------------------------------------------------------- temas

  pin(f: Effect, sc: string): void {
    const [pinner, behind] = f.targets;
    if (pinner && behind) {
      // Corrente gelada de quem crava até o que está atrás
      this.glowLine(pinner, behind, '#9be7ff', 7, 'under', 'slow');
    }
    const [x, y] = this.xy(f.key);
    // Bloco de gelo sobre a peça cravada
    const g = this.g('over', 'grow');
    const block = this.el('g', { class: 'frost' }, g);
    this.el('rect', { x: x - 44, y: y - 44, width: 88, height: 88, rx: 12, fill: 'url(#b2ice2)', stroke: '#eafcff', 'stroke-width': 3 }, block);
    const shard = (pts: number[][]) => this.el('polygon', { points: pts.map(([a, b]) => `${x + a},${y + b}`).join(' '), fill: '#ffffff', opacity: 0.75 }, block);
    shard([[-44, -30], [-30, -44], [-22, -44], [-44, -18]]);
    shard([[44, 26], [26, 44], [36, 44], [44, 36]]);
    shard([[-40, 34], [-34, 40], [-28, 30]]);
    this.el('path', { d: `M${x - 30} ${y - 10} L${x - 12} ${y - 22} M${x + 14} ${y + 26} L${x + 30} ${y + 12}`, stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.8 }, block);
    this.c.pieceEl(f.key)?.classList.add('frozen');
    this.badge(f.key, sc, 'snow');
    if (behind) this.ring(behind, sc);
  }

  skewer(f: Effect, sc: string): void {
    const [front, back] = f.targets;
    if (!front || !back) return;
    const [x1, y1] = this.xy(f.key);
    const [x2, y2] = this.xy(back);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const sx = x1 + ((x2 - x1) / len) * 30;
    const sy = y1 + ((y2 - y1) / len) * 30;
    // Laser por cima das peças: atravessa a da frente e acerta a de trás
    const g = this.g('over', 'grow');
    this.el('line', { x1: sx, y1: sy, x2, y2, stroke: '#ff1a1a', 'stroke-width': 24, 'stroke-linecap': 'round', opacity: 0.45, filter: 'url(#b2glow2)' }, g);
    const core = this.el('g', { class: 'zap' }, g);
    this.el('line', { x1: sx, y1: sy, x2, y2, stroke: '#ff2424', 'stroke-width': 8, 'stroke-linecap': 'round' }, core);
    this.el('line', { x1: sx, y1: sy, x2, y2, stroke: '#fff1f1', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, core);
    const dot = this.el('circle', { r: 6, fill: '#ffffff' }, g);
    this.el('animateMotion', { dur: '0.7s', repeatCount: 'indefinite', path: `M${sx} ${sy} L${x2} ${y2}` }, dot);
    // Furo na peça da frente e impacto na de trás
    this.ring(front, '#ff2a2a', 30, 4);
    this.burst(back, '#ff3b30');
    this.ring(back, sc);
  }

  fork(f: Effect, sc: string): void {
    const [x0, y0] = this.xy(f.key);
    for (const t of f.targets) {
      const [x, y] = this.xy(t);
      const mx = (x0 + x) / 2;
      const my = (y0 + y) / 2;
      const nx = -(y - y0) * 0.18;
      const ny = (x - x0) * 0.18;
      const d = `M${x0} ${y0} Q${mx + nx} ${my + ny} ${x} ${y}`;
      const g = this.g('under');
      this.el('path', { d, fill: 'none', stroke: sc, 'stroke-width': 24, opacity: 0.4, filter: 'url(#b2glow)', 'stroke-linecap': 'round' }, g);
      this.el('path', { d, fill: 'none', stroke: sc, 'stroke-width': 8, 'stroke-linecap': 'round', class: 'flow' }, g);
      this.reticle(t, sc);
    }
    this.halo(f.key, sc);
    this.badge(f.key, sc, `×${f.targets.length}`);
  }

  discovered(f: Effect, sc: string, check: boolean): void {
    const [slider, target] = f.targets;
    const violet = '#c48bff';
    if (slider && target) this.glowLine(slider, target, violet, 6, 'under', 'scan');
    const [x, y] = this.xy(f.key);
    // Cortina violeta na peça que vai sair da frente
    const g = this.g('under', 'breathe');
    this.el('rect', { x: x - 46, y: y - 46, width: 92, height: 92, rx: 10, fill: violet, opacity: 0.22, stroke: violet, 'stroke-width': 3, 'stroke-dasharray': '8 6' }, g);
    this.badge(f.key, sc, 'eye');
    if (target) {
      if (check) { this.reticle(target, '#ff3b30', 38); this.badge(target, '#ff3b30', '+', 'tl'); } else this.ring(target, sc);
    }
  }

  doubleCheck(f: Effect, sc: string): void {
    const king = f.kind === 'state' ? f.key : null;
    for (const t of f.targets) {
      if (!king) { this.ring(t, '#7fe3ff'); this.badge(t, sc, 'bolt'); continue; }
      // Raio elétrico em zigue-zague do atacante até o rei
      const [x1, y1] = this.xy(t);
      const [x2, y2] = this.xy(king);
      const n = 6;
      let d = `M${x1} ${y1}`;
      for (let i = 1; i < n; i++) {
        const k = i / n;
        const off = (i % 2 ? 1 : -1) * 10;
        const nx = -(y2 - y1) / (Math.hypot(x2 - x1, y2 - y1) || 1);
        const ny = (x2 - x1) / (Math.hypot(x2 - x1, y2 - y1) || 1);
        d += ` L${x1 + (x2 - x1) * k + nx * off} ${y1 + (y2 - y1) * k + ny * off}`;
      }
      d += ` L${x2} ${y2}`;
      const g = this.g('over', 'zap');
      this.el('path', { d, fill: 'none', stroke: '#7fe3ff', 'stroke-width': 16, opacity: 0.45, filter: 'url(#b2glow2)' }, g);
      this.el('path', { d, fill: 'none', stroke: '#e9fbff', 'stroke-width': 4, 'stroke-linejoin': 'round' }, g);
    }
    if (king) {
      const [x, y] = this.xy(king);
      const g = this.g('over', 'shake');
      this.el('circle', { cx: x, cy: y, r: 44, fill: 'none', stroke: '#ff3b30', 'stroke-width': 7 }, g);
      this.badge(king, sc, '×2');
    } else this.halo(f.key, sc);
  }

  trapped(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    for (const t of f.targets) if (t !== f.key) this.glowLine(t, f.key, sc, 5, 'under');
    // Jaula sobre a peça presa
    const g = this.g('over', 'grow');
    const steel = '#cfd8de';
    this.el('rect', { x: x - 42, y: y - 42, width: 84, height: 84, rx: 6, fill: 'rgba(20,26,30,.18)', stroke: steel, 'stroke-width': 5 }, g);
    for (const dx of [-21, 0, 21]) this.el('line', { x1: x + dx, y1: y - 42, x2: x + dx, y2: y + 42, stroke: steel, 'stroke-width': 4.5 }, g);
    this.el('line', { x1: x - 42, y1: y - 10, x2: x + 42, y2: y - 10, stroke: steel, 'stroke-width': 3, opacity: 0.8 }, g);
    this.badge(f.key, sc, 'bars');
  }

  removeDefender(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    for (const t of f.targets) {
      // Ligação de proteção (tracejada verde) do defensor até a peça protegida
      this.glowLine(f.key, t, '#8ef0c0', 4, 'under', 'scan');
      this.ring(t, sc);
    }
    // Escudo sobre o defensor, rachando
    const g = this.g('over', 'grow');
    this.el('path', { d: `M${x} ${y - 40} L${x + 34} ${y - 26} Q${x + 34} ${y + 18} ${x} ${y + 42} Q${x - 34} ${y + 18} ${x - 34} ${y - 26} Z`, fill: 'rgba(120,210,255,.22)', stroke: '#9fe1ff', 'stroke-width': 4 }, g);
    this.el('path', { d: `M${x + 4} ${y - 38} L${x - 8} ${y - 8} L${x + 8} ${y + 6} L${x - 4} ${y + 40}`, fill: 'none', stroke: '#ff3b30', 'stroke-width': 4, 'stroke-linejoin': 'round', class: 'crack' }, g);
    this.badge(f.key, sc, 'shield');
  }

  /** Elástico ondulado entre duas casas. */
  elastic(a: string, b: string, color: string): void {
    const [x1, y1] = this.xy(a);
    const [x2, y2] = this.xy(b);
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
    this.el('animate', { attributeName: 'd', dur: '0.5s', repeatCount: 'indefinite', values: `${wave(10)};${wave(-10)};${wave(10)}` }, p);
  }

  deflection(f: Effect, sc: string): void {
    const orange = '#ffa94d';
    if (f.kind === 'state') {
      // Defensor sobrecarregado: elásticos esticados até cada peça que só ele defende
      for (const t of f.targets) { this.elastic(f.key, t, orange); this.ring(t, sc); }
      this.halo(f.key, orange);
      this.badge(f.key, sc, '!!');
      return;
    }
    // Na linha: o defensor é puxado para a casa-chave e abandona o que defendia
    const [def, x] = f.targets;
    if (def && x) { this.elastic(def, x, orange); this.ring(x, sc); }
    if (def) this.glowLine(def, f.key, sc, 6, 'under');
    this.halo(f.key, sc);
    this.badge(f.key, sc, '!!');
  }

  attraction(f: Effect, sc: string): void {
    const [x, y] = this.xy(f.key);
    // Ondas de ímã se fechando sobre a casa
    for (let i = 0; i < 3; i++) {
      const c = this.el('circle', { cx: x, cy: y, r: 70, fill: 'none', stroke: sc, 'stroke-width': 4, opacity: 0 }, this.c.over);
      this.el('animate', { attributeName: 'r', from: 80, to: 12, dur: '1.5s', begin: `${i * 0.5}s`, repeatCount: 'indefinite' }, c);
      this.el('animate', { attributeName: 'opacity', values: '0;.9;0', dur: '1.5s', begin: `${i * 0.5}s`, repeatCount: 'indefinite' }, c);
    }
    for (const t of f.targets) if (t !== f.key) this.glowLine(t, f.key, sc, 5, 'under');
    this.badge(f.key, sc, 'magnet');
  }

  promotion(f: Effect, sc: string): void {
    const dest = f.kind === 'state' ? f.targets[0] ?? f.key : f.key;
    const [x1, y1] = this.xy(f.key);
    const [x2, y2] = this.xy(dest);
    const top = Math.min(y1, y2) - 46;
    const bottom = Math.max(y1, y2) + 46;
    // Coluna de luz dourada do peão até a casa de promoção
    const g = this.g('under', 'pulse');
    this.el('rect', { x: Math.min(x1, x2) - 34, y: top, width: Math.abs(x2 - x1) + 68, height: bottom - top, rx: 30, fill: 'url(#b2pillar)' }, g);
    this.burst(dest, '#ffd447', 22, 46);
    this.badge(dest, sc, 'star');
  }

  rankBand(kingSq: string): void {
    const [, y] = this.xy(kingSq);
    const g = this.g('under', 'pulse');
    this.el('rect', { x: 0, y: y - 50, width: 800, height: 100, fill: 'url(#b2hatch)' }, g);
    this.el('line', { x1: 0, y1: y - 48, x2: 800, y2: y - 48, stroke: '#ff3b30', 'stroke-width': 4 }, g);
    this.el('line', { x1: 0, y1: y + 48, x2: 800, y2: y + 48, stroke: '#ff3b30', 'stroke-width': 4 }, g);
  }

  backRank(f: Effect, sc: string): void {
    if (f.kind === 'state') {
      this.rankBand(f.key);
      const [from, entry] = f.targets;
      if (from && entry) this.glowLine(from, entry, '#ff3b30', 6, 'under');
      this.reticle(f.key, '#ff3b30', 40);
      this.badge(f.key, sc, 'crown');
      return;
    }
    const king = f.targets[0];
    if (king) { this.rankBand(king); this.reticle(king, '#ff3b30', 40); }
    this.halo(f.key, sc);
  }

  mate(f: Effect, sc: string): void {
    const king = f.targets[0];
    if (king) {
      this.halo(king, '#ff2020', 50, 0.6);
      this.reticle(king, '#ff2020', 40);
      this.badge(king, sc, 'crown');
    }
    this.halo(f.key, sc);
  }

  generic(f: Effect, sc: string): void {
    this.halo(f.key, sc);
    this.ring(f.key, sc);
    this.badge(f.key, sc, 'bolt');
  }
}

/** Desenha todos os efeitos. Limpa antes o que já estava desenhado. */
export function paintEffects(ctx: FxCtx, effects: Effect[], allPieces: Iterable<HTMLElement>): void {
  addStyles();
  ctx.under.innerHTML = '';
  ctx.over.innerHTML = '';
  for (const p of allPieces) p.classList.remove('frozen');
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
