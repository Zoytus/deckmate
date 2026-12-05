import { Chess, type Square } from 'chess.js';
import { Game, type PromotionPiece } from '../game/game';
import { EngineClient } from '../engine/client';
import type { EngineResponse } from '../engine/engine.worker';
import type { AnalysisResult, TacticReport } from '../tactics/analyze';
import { CARD_BY_ID } from '../tactics/cards';

const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const FILES = 'abcdefgh';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $('board');
const statusEl = $('status');
const movesEl = $('moves');
const engineEl = $('engine');
const cardsEl = $('cards');
const fenEl = $<HTMLInputElement>('fen');
const cpuEl = $<HTMLSelectElement>('cpu');
const depthEl = $<HTMLSelectElement>('depth');
const promoEl = $<HTMLSelectElement>('promo');
const hintEl = $<HTMLSelectElement>('hintmode');

let game = new Game();
let flipped = false;
let selected: Square | null = null;
let thinking = false;
let lastEngine: EngineResponse | null = null;
const engine = new EngineClient();

// Estado das cartas
let analysis: AnalysisResult | null = null;
let analysisFen = '';
let analysing = false;
let analysisMs = 0;
// Fantasmas: carta em uso e quantos lances da linha já aparecem
let ghost: { report: TacticReport; step: number; timer: number } | null = null;

function squareAt(row: number, col: number): Square {
  const file = flipped ? 7 - col : col;
  const rank = flipped ? row : 7 - row;
  return (FILES[file] + (rank + 1)) as Square;
}

function placement(fen: string): Map<string, string> {
  const pieces = new Map<string, string>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { pieces.set(FILES[f] + (8 - i), ch); f++; }
    }
  });
  return pieces;
}

function lineSan(fen: string, line: string[]): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san); } catch { break; }
  }
  return out.join(' ');
}

function ghostFen(): string | null {
  if (!ghost) return null;
  const c = new Chess(game.fen());
  if (ghost.report.side === 'defense') {
    // Ameaça: mostra como se fosse a vez do adversário
    const parts = c.fen().split(' ');
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    c.load(parts.join(' '), { skipValidation: true });
  }
  for (const u of ghost.report.line.slice(0, ghost.step)) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); } catch { break; }
  }
  return c.fen();
}

function render(): void {
  const fen = game.fen();
  const real = placement(fen);
  const gf = ghostFen();
  const shown = gf ? placement(gf) : real;
  const hist = game.history();
  const last = hist[hist.length - 1];
  const moveTargets = selected ? game.legalMoves(selected).map((m) => m.to) : [];
  let checkSq = '';
  if (game.inCheck()) {
    const k = game.turn() === 'w' ? 'K' : 'k';
    for (const [sq, p] of real) if (p === k) checkSq = sq;
  }

  // Destaques do modo iniciante
  const mode = hintEl.value;
  const fresh = analysis && analysisFen === fen;
  const keySq = new Set<string>();
  const targetSq = new Set<string>();
  const threatSq = new Set<string>();
  if (fresh && mode === 'beginner') {
    const a = analysis!.attack;
    if (a) for (const t of a.themes) { keySq.add(t.key); t.targets.forEach((x) => targetSq.add(x)); }
    const d = analysis!.defense;
    if (d) for (const t of d.themes) threatSq.add(t.key);
  }

  boardEl.innerHTML = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = squareAt(row, col);
      const fileIdx = FILES.indexOf(sq[0]);
      const rankIdx = Number(sq[1]) - 1;
      const el = document.createElement('div');
      el.className = 'sq ' + ((fileIdx + rankIdx) % 2 === 1 ? 'l' : 'd');
      el.dataset.sq = sq;
      if (last && (last.from === sq || last.to === sq)) el.classList.add('last');
      if (selected === sq) el.classList.add('sel');
      if (checkSq === sq) el.classList.add('check');
      if (keySq.has(sq)) el.classList.add('key');
      else if (threatSq.has(sq)) el.classList.add('threat');
      else if (targetSq.has(sq)) el.classList.add('target');
      const p = shown.get(sq);
      if (p) {
        const span = document.createElement('span');
        span.className = 'pc ' + (p === p.toUpperCase() ? 'w' : 'b');
        if (gf && real.get(sq) !== p) span.classList.add('ghost');
        span.textContent = GLYPH[p.toLowerCase()];
        el.appendChild(span);
      }
      if (moveTargets.includes(sq)) {
        const mark = document.createElement('div');
        mark.className = real.get(sq) ? 'ring' : 'dot';
        el.appendChild(mark);
      }
      if (col === 0) { const c = document.createElement('span'); c.className = 'coord r'; c.textContent = sq[1]; el.appendChild(c); }
      if (row === 7) { const c = document.createElement('span'); c.className = 'coord f'; c.textContent = sq[0]; el.appendChild(c); }
      boardEl.appendChild(el);
    }
  }

  const st = game.status();
  statusEl.textContent = st.over
    ? `Fim: ${st.text} (${st.result})`
    : `${game.turn() === 'w' ? 'Brancas' : 'Pretas'} jogam${st.text ? ' · ' + st.text : ''}${thinking ? ' · motor pensando...' : ''}`;

  let txt = '';
  hist.forEach((m, i) => {
    if (i % 2 === 0) txt += `${i / 2 + 1}. `;
    txt += m.san + ' ';
  });
  movesEl.textContent = txt || '(sem lances)';
  fenEl.value = fen;

  if (lastEngine) {
    const e = lastEngine;
    const score = e.mateIn !== null ? `mate em ${e.mateIn}` : `${(e.score / 100).toFixed(2)}`;
    engineEl.textContent = `lance ${e.bestUci ?? '-'} · ${score} (visão do lado do motor)\nprof. ${e.depth} · ${e.nodes} nós · ${e.ms} ms\nPV: ${e.pv.join(' ')}`;
  }
  renderCards(fresh ? analysis : null, mode);
}

function renderCards(a: AnalysisResult | null, mode: string): void {
  cardsEl.innerHTML = '';
  if (mode === 'off') return;
  if (analysing && !a) { cardsEl.textContent = 'analisando táticas...'; return; }
  if (!a) return;
  const reports = [a.attack, a.defense].filter((r): r is TacticReport => !!r);
  if (!reports.length) { cardsEl.textContent = `nenhuma tática (${analysisMs} ms)`; return; }
  for (const r of reports) {
    for (const t of r.themes) {
      const info = CARD_BY_ID[t.id];
      const el = document.createElement('div');
      el.className = 'card ' + r.side;
      el.dataset.card = t.id;
      el.dataset.side = r.side;
      const who = r.color === 'w' ? 'brancas' : 'pretas';
      const title = t.id === 'mate' && r.mateIn ? `Mate em ${r.mateIn}` : info.name;
      let sub = `${r.side === 'attack' ? 'Ataque' : 'Ameaça'} das ${who} · ${info.en}`;
      if (mode === 'beginner') {
        const baseFen = r.side === 'attack' ? game.fen() : flipTurn(game.fen());
        sub += ` · ${lineSan(baseFen, r.line)} · ganho ${r.gain === Infinity ? 'mate' : r.gain}`;
      } else {
        sub += ` · ${info.hint}`;
      }
      el.innerHTML = `<div class="t"></div><div class="s"></div>`;
      (el.querySelector('.t') as HTMLElement).textContent = title;
      (el.querySelector('.s') as HTMLElement).textContent = sub;
      el.onclick = () => useCard(r);
      cardsEl.appendChild(el);
    }
  }
}

function flipTurn(fen: string): string {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

/** Modo iniciante: usar a carta mostra a linha com peças fantasma, um lance por vez. */
function useCard(r: TacticReport): void {
  if (hintEl.value !== 'beginner') return;
  stopGhost();
  ghost = { report: r, step: 0, timer: 0 };
  const tick = () => {
    if (!ghost) return;
    ghost.step++;
    render();
    if (ghost.step < ghost.report.line.length) ghost.timer = window.setTimeout(tick, 900);
    else ghost.timer = window.setTimeout(() => { stopGhost(); render(); }, 1600);
  };
  ghost.timer = window.setTimeout(tick, 300);
}

function stopGhost(): void {
  if (ghost) window.clearTimeout(ghost.timer);
  ghost = null;
}

async function runAnalysis(): Promise<void> {
  const fen = game.fen();
  if (game.status().over) { analysis = null; return; }
  analysing = true;
  render();
  const res = await engine.tactics(game.initialFen(), game.uciHistory());
  if (game.fen() !== fen) return; // posição mudou enquanto analisava
  analysing = false;
  analysis = res.result;
  analysisFen = fen;
  analysisMs = res.ms;
  render();
}

function afterMove(): void {
  stopGhost();
  render();
  void runAnalysis();
  maybeEngine();
}

async function engineMove(): Promise<void> {
  if (thinking || game.status().over) return;
  thinking = true;
  render();
  const res = await engine.analyse(game.initialFen(), game.uciHistory(), Number(depthEl.value), 5000);
  thinking = false;
  lastEngine = res;
  if (res.bestUci) game.moveUci(res.bestUci);
  stopGhost();
  render();
  void runAnalysis();
}

function maybeEngine(): void {
  if (cpuEl.value === game.turn() && !game.status().over) void engineMove();
}

boardEl.addEventListener('click', (ev) => {
  if (thinking) return;
  const el = (ev.target as HTMLElement).closest('.sq') as HTMLElement | null;
  if (!el) return;
  const sq = el.dataset.sq as Square;
  if (selected) {
    if (sq === selected) { selected = null; render(); return; }
    const ok = game.legalMoves(selected).some((m) => m.to === sq);
    if (ok) {
      game.move(selected, sq, promoEl.value as PromotionPiece);
      selected = null;
      afterMove();
      return;
    }
  }
  selected = game.legalMoves(sq).length ? sq : null;
  render();
});

function reset(g: Game): void {
  game = g;
  selected = null;
  lastEngine = null;
  analysis = null;
  afterMove();
}

$('new').onclick = () => reset(new Game());
$('undo').onclick = () => {
  if (thinking) return;
  game.undo();
  if (cpuEl.value === game.turn()) game.undo();
  selected = null;
  stopGhost();
  render();
  void runAnalysis();
};
$('flip').onclick = () => { flipped = !flipped; render(); };
$('go').onclick = () => void engineMove();
cpuEl.onchange = () => maybeEngine();
hintEl.onchange = () => { stopGhost(); render(); };
$('loadfen').onclick = () => {
  try {
    reset(new Game(fenEl.value.trim()));
  } catch (e) {
    statusEl.textContent = 'FEN inválido: ' + (e as Error).message;
  }
};
$('copypgn').onclick = () => void navigator.clipboard?.writeText(game.pgn());

let selfPlayResult: { done: boolean; plies: number; error?: string } | null = null;
async function selfPlay(maxPlies: number): Promise<void> {
  selfPlayResult = { done: false, plies: 0 };
  try {
    while (selfPlayResult.plies < maxPlies && !game.status().over) {
      const before = game.history().length;
      await engineMove();
      if (game.history().length !== before + 1) throw new Error('lance do motor não foi aplicado');
      selfPlayResult.plies++;
    }
  } catch (e) {
    selfPlayResult.error = (e as Error).message;
  }
  selfPlayResult.done = true;
}

// Acesso para testes automatizados no navegador
(window as unknown as Record<string, unknown>).__debug = {
  game: () => game,
  isThinking: () => thinking,
  lastEngine: () => lastEngine,
  selfPlay: (n: number) => { void selfPlay(n); },
  selfPlayResult: () => selfPlayResult,
  analysis: () => (analysisFen === game.fen() ? analysis : null),
  ghostStep: () => (ghost ? ghost.step : -1),
};

afterMove();
