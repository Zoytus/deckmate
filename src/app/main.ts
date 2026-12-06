import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { Game, type PromotionPiece, type MoveRecord } from '../game/game';
import { EngineClient } from '../engine/client';
import type { BotLevel } from '../engine/engine.worker';
import { Board2D, type Target, type Effect } from '../board2d/Board2D';
import type { AnalysisResult, TacticReport } from '../tactics/analyze';
import { hangingSquares } from '../tactics/see';
import { Deck, cardFace, type ActiveCard } from './deck';
import { playSound, type MoveSound } from './sounds';
import { ChessClock, TIME_CONTROLS, tcById, fmtClock } from './clock';
import { staticThemes } from '../tactics/static';
import { getLang, setLang, cardName, cardHint, describeState, t, type Lang } from './i18n';
import { OnlineRoom, newRoomCode, type Color, type NetMsg, type NetStatus } from '../net/online';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $('status');
const movesEl = $('moves');
const cardsEl = $('cards');
const oppEl = $<HTMLSelectElement>('opp');
const hintEl = $<HTMLSelectElement>('hint');
const promoEl = $('promo');

const ENGINE_DEPTH = 4;
/** Nível do computador: Fácil e Médio erram às vezes e deixam táticas para o jogador. */
const lvlEl = document.getElementById('lvl') as HTMLSelectElement;
lvlEl.value = localStorage.getItem('deckmate-nivel') ?? 'medium';
lvlEl.onchange = () => localStorage.setItem('deckmate-nivel', lvlEl.value);

let game = new Game();
const engine = new EngineClient();
let busy = false; // animando ou motor pensando
let thinking = false;
let analysis: AnalysisResult | null = null;
let analysisFen = '';
let analysisSeq = 0;

// ------------------------------------------------------------ online
let room: OnlineRoom | null = null;
let myColor: Color = 'w';
let hostColor: Color = 'w';
const online = () => oppEl.value === 'online';

const cpuSide = (): 'w' | 'b' | null => (oppEl.value === 'cpu-b' ? 'b' : oppEl.value === 'cpu-w' ? 'w' : null);
/** Cor de quem olha a tela: online, a sua; contra o computador, a do humano; no mesmo aparelho, quem joga. */
const viewerColor = (): 'w' | 'b' => {
  if (online()) return myColor;
  const cpu = cpuSide();
  if (cpu) return cpu === 'w' ? 'b' : 'w';
  return game.turn();
};
const humanTurn = () => {
  if (game.status().over) return false;
  if (online()) return !!room?.connected && game.turn() === myColor;
  return game.turn() !== cpuSide();
};

// ------------------------------------------------------------ premove
/** Pode marcar premove: é a vez do adversário (computador ou amigo online) e a partida está em andamento. */
const premoveMode = () => {
  if (game.status().over || viewPly !== null) return false;
  if (online()) return !!room?.connected && game.turn() !== myColor;
  const cpu = cpuSide();
  return !!cpu && game.turn() === cpu;
};
let premove: { from: string; to: string } | null = null;

/** Lances possíveis da peça na posição atual, como se fosse a vez dela (mais as capturas de peão). */
function premoveTargets(from: string): Target[] {
  const me = viewerColor();
  const p = game.fen().split(' ');
  p[1] = me;
  p[3] = '-';
  const out = new Map<string, boolean>();
  try {
    const c = new Chess(p.join(' '), { skipValidation: true });
    const pc = c.get(from as Square);
    if (!pc || pc.color !== me) return [];
    for (const m of c.moves({ square: from as Square, verbose: true })) out.set(m.to, !!m.captured);
    if (pc.type === 'p') {
      const f = from.charCodeAt(0);
      const r = Number(from[1]) + (me === 'w' ? 1 : -1);
      for (const df of [-1, 1]) {
        const sq = String.fromCharCode(f + df) + r;
        if (r >= 1 && r <= 8 && f + df >= 97 && f + df <= 104 && c.get(sq as Square)?.color !== me) out.set(sq, !!c.get(sq as Square));
      }
    }
  } catch { return []; }
  return [...out].map(([to, capture]) => ({ to, capture }));
}

function setPremove(p: { from: string; to: string } | null): void {
  premove = p;
  board.setPremove(p ? p.from : null, p ? p.to : null);
}

/** Na sua vez, executa o premove se ele for legal; senão o descarta. */
async function tryPremove(): Promise<void> {
  if (!premove || !humanTurn() || busy) return;
  const { from, to } = premove;
  setPremove(null);
  const rec = game.legalMoves(from as Square).some((m) => m.to === to) ? game.move(from as Square, to as Square, 'q') : null;
  if (rec) await playedMove(rec, true);
}

const board = new Board2D($('board'), {
  canSelect(sq) {
    if (viewPly !== null) { goLive(); return false; } // consultando: o primeiro toque volta ao jogo
    if (premoveMode()) {
      const p = new Chess(game.fen()).get(sq as Square);
      if (premove) setPremove(null); // um toque novo troca ou cancela o premove
      return !!p && p.color === viewerColor();
    }
    if (busy || !humanTurn()) return false;
    const ok = game.legalMoves(sq as Square).length > 0;
    if (ok) revealTacticAt(sq);
    return ok;
  },
  targets(from): Target[] {
    if (premoveMode()) return premoveTargets(from);
    const seen = new Map<string, boolean>();
    for (const m of game.legalMoves(from as Square)) seen.set(m.to, !!m.captured);
    return [...seen].map(([to, capture]) => ({ to, capture }));
  },
  onUserMove(from, to, dropped) {
    if (premoveMode()) {
      setPremove({ from, to });
      if (dropped) void board.setPosition(game.fen());
      playSound('premove', deck.sound);
      return;
    }
    void userMove(from as Square, to as Square, dropped);
  },
  onCancel() {
    if (premove) setPremove(null);
  },
});

function choosePromotion(): Promise<PromotionPiece> {
  promoEl.classList.add('show');
  return new Promise((resolve) => {
    for (const b of promoEl.querySelectorAll('button')) {
      (b as HTMLButtonElement).onclick = () => {
        promoEl.classList.remove('show');
        resolve((b as HTMLButtonElement).dataset.p as PromotionPiece);
      };
    }
  });
}

async function userMove(from: Square, to: Square, dropped: boolean): Promise<void> {
  if (busy) return;
  let promo: PromotionPiece = 'q';
  if (game.isPromotion(from, to)) {
    busy = true;
    promo = await choosePromotion();
    busy = false;
  }
  const rec = game.move(from, to, promo);
  if (!rec) { void board.setPosition(game.fen(), true); return; }
  await playedMove(rec, !dropped);
}

async function playedMove(rec: MoveRecord, animate: boolean, remote = false, remoteMs?: number): Promise<void> {
  clock.moved(rec.color, game.history().length);
  if (remote && remoteMs !== undefined) clock.set(rec.color, remoteMs);
  if (game.status().over) clock.stop();
  if (online() && room) {
    if (!remote) room.send({ t: 'move', uci: rec.uci, n: game.history().length - 1, ms: clock.enabled ? Math.round(clock.left(rec.color)) : undefined });
    if (room.role === 'host') saveHostGame();
  }
  if (viewPly !== null) {
    // Chegou lance novo durante a consulta: volta à posição anterior ao lance e anima normalmente
    viewPly = null;
    viewEl.style.display = 'none';
    const h = game.history();
    board.setPosition(h.length >= 2 ? h[h.length - 2].fenAfter : game.initialFen());
  }
  busy = true;
  stopGhost();
  cardsEl.textContent = '';
  board.setEffects([]);
  board.setTacticSquares([]);
  tacticStarts = new Map();
  const anim = board.animateMove({ from: rec.from, to: rec.to, castle: rec.castle, enPassant: rec.enPassant }, rec.fenAfter, animate);
  // Som quando a peça pousa
  window.setTimeout(() => playMoveSound(rec), animate ? 200 : 0);
  await anim;
  busy = false;
  refresh();
  void runAnalysis();
  void maybeEngine();
  if (premove && humanTurn()) await tryPremove();
  else if (premove && !premoveMode()) setPremove(null);
}

function moveSoundOf(rec: MoveRecord): MoveSound {
  return rec.check ? 'check' : rec.promotion ? 'promote' : rec.castle ? 'castle' : rec.captured ? 'capture' : 'move';
}

function playMoveSound(rec: MoveRecord): void {
  playSound(moveSoundOf(rec), deck.sound);
  if (game.status().over && game.history().at(-1) === rec) window.setTimeout(() => playSound('end', deck.sound), 260);
}

async function maybeEngine(): Promise<void> {
  const side = cpuSide();
  if (!side || game.turn() !== side || game.status().over || thinking) return;
  thinking = true;
  refreshStatus();
  const fen = game.fen();
  const t0 = performance.now();
  // Com relógio, o computador também administra o tempo dele
  const budget = clock.enabled ? Math.max(150, Math.min(3000, clock.left(side) / 40 + clock.tc.inc * 500)) : 3000;
  const res = await engine.analyse(game.initialFen(), game.uciHistory(), ENGINE_DEPTH, budget, lvlEl.value as BotLevel);
  // Pausa mínima para o lance do computador não parecer instantâneo. Se apareceu uma carta sua
  // (uma ameaça que você criou), o computador espera mais para dar tempo de ler antes de ele responder.
  const myCard = analysisFen === fen && !!cardsEl.querySelector('.card');
  const wait = Math.min(myCard ? 1800 : 350, budget) - (performance.now() - t0);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  thinking = false;
  if (game.fen() !== fen || !res.bestUci || game.status().over) { refresh(); return; }
  const rec = game.moveUci(res.bestUci);
  if (rec) await playedMove(rec, true);
}

function kingSquareInCheck(fen = game.fen()): string | null {
  const c = new Chess(fen);
  if (!c.inCheck()) return null;
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === c.turn()) return p.square;
  return null;
}

// ------------------------------------------------------------ consulta de lances anteriores
/** Lance em consulta (posição após `viewPly` lances); null = partida ao vivo. */
let viewPly: number | null = null;
const viewEl = $('viewing');

function showPly(k: number): void {
  const hist = game.history();
  k = Math.max(0, Math.min(k, hist.length));
  if (k === hist.length) { goLive(); return; }
  if (busy) return;
  const cur = viewPly ?? hist.length;
  if (k !== cur) playSound(moveSoundOf(hist[Math.max(k, cur) - 1]), deck.sound);
  viewPly = k;
  stopGhost();
  deck.select(null);
  const fen = k === 0 ? game.initialFen() : hist[k - 1].fenAfter;
  board.setEffects([]);
  board.setHanging([]);
  board.setTacticSquares([]);
  void board.setPosition(fen, true);
  board.setLastMove(k ? hist[k - 1].from : null, k ? hist[k - 1].to : null);
  board.setCheck(kingSquareInCheck(fen));
  markMoves();
  viewEl.textContent = k === 0
    ? (getLang() === 'en' ? 'Viewing the start position · back to game' : 'Vendo a posição inicial · voltar ao jogo')
    : (getLang() === 'en' ? `Viewing move ${Math.ceil(k / 2)}${k % 2 ? '.' : '...'} ${hist[k - 1].san} · back to game` : `Vendo o lance ${Math.ceil(k / 2)}${k % 2 ? '.' : '...'} ${hist[k - 1].san} · voltar ao jogo`);
  viewEl.style.display = 'block';
}

function goLive(): void {
  if (viewPly === null) return;
  const h = game.history();
  if (h.length) playSound(moveSoundOf(h[h.length - 1]), deck.sound);
  viewPly = null;
  viewEl.style.display = 'none';
  void board.setPosition(game.fen(), true);
  refresh();
}

function markMoves(): void {
  const cur = viewPly ?? game.history().length;
  for (const el of movesEl.querySelectorAll<HTMLElement>('[data-ply]')) el.classList.toggle('cur', Number(el.dataset.ply) === cur);
  movesEl.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

function refreshStatus(): void {
  const st = game.status();
  let who = game.turn() === 'w' ? 'Brancas' : 'Pretas';
  if (online() && room?.connected) who = game.turn() === myColor ? 'Sua vez' : 'Vez do amigo';
  else if (online()) who = 'Aguardando o amigo';
  statusEl.textContent = st.over
    ? `Fim: ${st.text} (${st.result})`
    : `${who}${online() ? '' : ' jogam'}${st.text ? ' · ' + st.text : ''}${thinking ? ' · computador pensando...' : ''}`;
}

function refresh(): void {
  const hist = game.history();
  if (viewPly !== null && viewPly >= hist.length) { viewPly = null; viewEl.style.display = 'none'; }
  if (viewPly === null) {
    const last = hist[hist.length - 1];
    board.setLastMove(last?.from ?? null, last?.to ?? null);
    board.setCheck(kingSquareInCheck());
  }
  refreshStatus();
  movesEl.innerHTML = '';
  for (let i = 0; i < hist.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'mv';
    row.innerHTML = '<span class="n"></span><span class="san"></span><span class="san"></span>';
    const spans = row.querySelectorAll('span');
    spans[0].textContent = `${i / 2 + 1}.`;
    for (const j of [0, 1]) {
      const m = hist[i + j];
      if (!m) continue;
      spans[1 + j].textContent = m.san;
      spans[1 + j].dataset.ply = String(i + j + 1);
      spans[1 + j].onclick = () => showPly(i + j + 1);
    }
    movesEl.appendChild(row);
  }
  movesEl.scrollTop = movesEl.scrollHeight;
  markMoves();
  if (viewPly === null) renderCards();
}

// ------------------------------------------------------------ cartas (versão simples; visual final na etapa 4)

async function runAnalysis(): Promise<void> {
  const fen = game.fen();
  const seq = ++analysisSeq;
  analysis = null;
  renderCards();
  if (game.status().over || hintEl.value === 'off') return;
  const res = await engine.tactics(game.initialFen(), game.uciHistory());
  if (seq !== analysisSeq || game.fen() !== fen) return;
  analysis = res.result;
  analysisFen = fen;
  renderCards();
}

function lineSan(fen: string, line: string[]): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san); } catch { break; }
  }
  return out.join(' ');
}

function flipTurn(fen: string): string {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

// Fantasmas: usar uma carta (modo iniciante) mostra a linha lance a lance com peças translúcidas
let ghost: { report: TacticReport; step: number; timer: number } | null = null;

function stopGhost(): void {
  if (ghost) window.clearTimeout(ghost.timer);
  ghost = null;
  board.showGhost(null, game.fen());
}

function useCard(r: TacticReport): void {
  if (hintEl.value !== 'beginner' || busy) return;
  stopGhost();
  const base = r.side === 'attack' ? game.fen() : flipTurn(game.fen());
  const fens: string[] = [];
  const c = new Chess(base);
  for (const u of r.line) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); } catch { break; }
    fens.push(c.fen());
  }
  if (!fens.length) return;
  ghost = { report: r, step: 0, timer: 0 };
  const tick = () => {
    if (!ghost) return;
    board.showGhost(fens[ghost.step], game.fen());
    ghost.step++;
    ghost.timer = window.setTimeout(ghost.step < fens.length ? tick : () => stopGhost(), ghost.step < fens.length ? 1100 : 2000);
  };
  tick();
}

const deck = new Deck($('deck'), (c) => pickCard(c));
const soundBtn = $('sound');
const paintSound = () => {
  const en = getLang() === 'en';
  soundBtn.textContent = deck.sound ? (en ? 'Sound: on' : 'Som: ligado') : (en ? 'Sound: off' : 'Som: desligado');
};
soundBtn.onclick = () => { deck.setSound(!deck.sound); paintSound(); };
paintSound();
const langEl = $<HTMLSelectElement>('lang');
langEl.value = getLang();
langEl.onchange = () => { setLang(langEl.value as Lang); paintSound(); renderCards(); };

function boardMap(fen: string): Map<string, string> {
  const m = new Map<string, string>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { m.set('abcdefgh'[f] + (8 - i), ch); f++; }
    }
  });
  return m;
}

/** Efeito de cada carta ativa (só um tipo de tática aparece no tabuleiro por vez). */
let allFx: Effect[] = [];
/** Carta escolhida pelo jogador e a posição em que foi escolhida. */
let selId: string | null = null;
let selFen = '';

const lineKey = (sq: string) => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
/** `s` está na reta que passa por `a` e `b` (linha, coluna ou diagonal)? */
function onLine(s: string, a: string, b: string): boolean {
  const [x, y] = lineKey(s), [x1, y1] = lineKey(a), [x2, y2] = lineKey(b);
  return (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1) === 0;
}

/**
 * Casa para onde a peça em `sq` pode ir de verdade saindo da linha a-b (para o fantasma).
 * Usa o lance da linha da análise quando ele move essa peça; senão um lance legal dela.
 */
function escapeSquare(fen: string, sq: string, a: string, b: string, prefer: string[] = []): string | undefined {
  for (const u of prefer) if (u && u.slice(0, 2) === sq && !onLine(u.slice(2, 4), a, b)) return u.slice(2, 4);
  const bm = boardMap(fen);
  const p = bm.get(sq);
  if (!p) return undefined;
  const color = p === p.toUpperCase() ? 'w' : 'b';
  const parts = fen.split(' ');
  if (parts[1] !== color) { parts[1] = color; parts[3] = '-'; }
  let dests: string[] = [];
  try {
    dests = new Chess(parts.join(' ')).moves({ square: sq as Square, verbose: true }).map((m) => m.to);
  } catch { dests = []; }
  dests = dests.filter((d) => !onLine(d, a, b));
  if (!dests.length) return undefined;
  // A mais perto da casa de origem e, no empate, a mais central
  const [x0, y0] = lineKey(sq);
  const score = (d: string) => {
    const [x, y] = lineKey(d);
    return Math.max(Math.abs(x - x0), Math.abs(y - y0)) * 10 + Math.abs(x - 3.5) + Math.abs(y - 3.5);
  };
  return dests.sort((u, v) => score(u) - score(v))[0];
}

/** Efeito no tabuleiro de uma carta, com destinos legais para as peças fantasmas. */
function effectOf(a: ActiveCard): Effect {
  const fx: Effect = { id: a.id, side: a.side, key: a.theme.key, targets: a.theme.targets, kind: a.kind };
  const line = a.report?.line ?? [];
  let fen = a.report && a.report.side !== 'attack' ? flipTurn(game.fen()) : game.fen();
  const [t0, t1] = fx.targets;
  if ((a.id === 'discoveredAttack' || a.id === 'discoveredCheck') && t0 && t1) {
    fx.dest = escapeSquare(fen, fx.key, t0, t1, line.slice(0, 1));
  } else if (a.id === 'skewer' && t0 && t1) {
    // A peça da frente foge depois do lance de quem espeta
    if (line[0] && line[0].slice(2, 4) === fx.key) {
      try {
        const c = new Chess(fen);
        c.move({ from: line[0].slice(0, 2), to: line[0].slice(2, 4), promotion: line[0][4] || undefined });
        fen = c.fen();
      } catch { /* mantém a posição atual */ }
    }
    fx.dest = escapeSquare(fen, t0, fx.key, t1, line.slice(1, 2));
  }
  return fx;
}

/** Mostra no tabuleiro só os efeitos da carta escolhida (nenhum se nada estiver escolhido). */
function paintSelection(): void {
  const mode = hintEl.value;
  deck.select((selId as ActiveCard['id']) ?? null);
  cardsEl.querySelectorAll<HTMLElement>('.card').forEach((el) => el.classList.toggle('sel', el.dataset.card === selId));
  board.setEffects(mode === 'beginner' && selId ? allFx.filter((f) => f.id === selId) : []);
}

/** Peças que começam uma tática sua neste lance (casa de origem do 1º lance da linha). */
let tacticStarts = new Map<string, ActiveCard>();

/** Tocar numa peça que tem tática mostra essa tática no tabuleiro. */
function revealTacticAt(sq: string): void {
  const c = tacticStarts.get(sq);
  if (!c || hintEl.value !== 'beginner') return;
  if (selId === c.id && selFen === game.fen()) return;
  pickCard(c);
}

/** Tocar numa carta escolhe o tipo de tática mostrado; tocar de novo na mesma esconde. */
function pickCard(c: ActiveCard): void {
  if (hintEl.value !== 'beginner') return;
  if (selId === c.id && selFen === game.fen()) {
    selId = null;
    stopGhost();
    paintSelection();
    return;
  }
  selId = c.id;
  selFen = game.fen();
  paintSelection();
  if (c.report) useCard(c.report);
  else stopGhost();
}

function renderCards(): void {
  if (viewPly !== null) return; // consultando lances antigos: cartas e efeitos ficam para a posição ao vivo
  const mode = hintEl.value;
  cardsEl.innerHTML = '';
  allFx = [];
  board.setEffects([]);
  tacticStarts = new Map();
  board.setTacticSquares([]);
  // A escolha de carta vale só para a posição em que foi feita
  if (selFen !== game.fen()) selId = null;
  deck.select(null);
  // Peça pendurada não é carta: a casa fica avermelhada (some com as dicas desligadas)
  // Sem cartas de defesa, só as peças soltas do adversário (alvos) ficam marcadas, não as suas
  const bm = boardMap(game.fen());
  const viewer = viewerColor();
  const mineSq = (sq: string) => { const p = bm.get(sq); return !!p && (p === p.toUpperCase() ? 'w' : 'b') === viewer; };
  board.setHanging(mode === 'off' || game.status().over ? [] : hangingSquares(game.fen()).filter((sq) => defenseAllowed() || !mineSq(sq)));
  const off = () => deck.update([]);
  if (game.status().over) { off(); return; }
  if (mode === 'off') { off(); cardsEl.textContent = t('off'); return; }
  // A mesma análise vale para os dois jogadores: o que é ataque de um aparece como ameaça para o outro.
  // As cores seguem quem está olhando a tela (no mesmo aparelho, quem está na vez).
  const fresh = analysis && analysisFen === game.fen() ? analysis : null;
  const me = viewerColor();
  const active: ActiveCard[] = [];
  const states = staticThemes(game.fen());
  const sideOf = (c: string) => (c === me ? 'attack' : 'defense');
  const NAMED: string[] = ['removeDefender', 'discoveredAttack', 'discoveredCheck', 'trappedPiece', 'skewer', 'fork', 'pin'];
  if (fresh) {
    for (const r of [fresh.attack, fresh.defense, ...(fresh.extra ?? [])]) {
      if (!r) continue;
      const side = sideOf(r.color);
      // Uma linha = uma carta: o tema principal (os temas vêm na ordem de importância das cartas)
      let added = false;
      for (const th of r.themes) {
        if (added) break;
        // "Golpe tático" genérico cujo primeiro lance age sobre uma situação do tabuleiro ganha o nome dela
        if (th.id === 'tactic' && r.line[0]) {
          const from = r.line[0].slice(0, 2), to = r.line[0].slice(2, 4);
          const h = states.find((x) => NAMED.includes(x.id) && x.color === r.color && (x.key === from || x.key === to));
          if (h) {
            if (!active.some((a) => a.id === h.id && a.side === side && a.kind === 'tactic')) active.push({ id: h.id, side, report: r, theme: { key: h.key, targets: h.targets }, kind: 'tactic' });
            added = true;
            continue;
          }
        }
        if (active.some((a) => a.id === th.id && a.side === side && a.kind === 'tactic')) continue;
        active.push({ id: th.id, side, report: r, theme: th, kind: 'tactic' });
        added = true;
      }
    }
  }
  // Situações já presentes no tabuleiro (cravadas, baterias, defensores sobrecarregados...)
  for (const h of states) {
    const side = sideOf(h.color);
    if (active.some((a) => a.kind === 'tactic' && a.id === h.id && a.side === side)) continue;
    // A mesma peça já está numa carta de tática: não acende outra carta para ela
    if (active.some((a) => a.kind === 'tactic' && a.side === side && a.theme.key === h.key)) continue;
    active.push({ id: h.id, side, theme: { key: h.key, targets: h.targets }, kind: 'state' });
  }
  // Cartas de defesa proibidas: ninguém vê as táticas do adversário (o jogo é sobre atacar)
  if (!defenseAllowed()) for (let i = active.length - 1; i >= 0; i--) if (active[i].side === 'defense') active.splice(i, 1);
  deck.update(active);
  // Peças que começam uma tática sua agora ganham brilho dourado (Iniciante); tocar nelas mostra a tática
  tacticStarts = new Map();
  if (mode === 'beginner') {
    for (const a of active) {
      const u = a.report?.line[0];
      if (a.kind === 'tactic' && a.side === 'attack' && a.report?.side === 'attack' && u && !tacticStarts.has(u.slice(0, 2))) tacticStarts.set(u.slice(0, 2), a);
    }
  }
  board.setTacticSquares([...tacticStarts.keys()]);
  if (!active.length) { cardsEl.textContent = fresh ? t('none') : t('analysing'); return; }
  const bmap = boardMap(game.fen());
  for (const a of active) {
    const r = a.report;
    const el = document.createElement('div');
    el.className = 'card ' + a.side + (a.kind === 'state' ? ' state' : '');
    el.dataset.card = a.id;
    let sub: string;
    if (r) {
      sub = mode === 'beginner'
        ? `${cardHint(a.id)} ${lineSan(r.side === 'attack' ? game.fen() : flipTurn(game.fen()), r.line)} · ${t('tapToSee')}`
        : cardHint(a.id);
    } else {
      sub = `${a.side === 'attack' ? t('yourChance') : t('watchOut')}: ${mode === 'beginner' ? describeState(a.id, a.theme.key, a.theme.targets, bmap) : cardHint(a.id)}`;
    }
    if (mode === 'beginner') allFx.push(effectOf(a));
    el.innerHTML = `<div class="cimg">${cardFace(a.id, r?.mateIn)}</div><div class="txt"><div class="tag"></div><div class="t"></div><div class="s"></div></div>`;
    (el.querySelector('.tag') as HTMLElement).textContent = a.kind === 'state' ? t('onBoard')
      : a.side === 'defense' ? t('threat') : r?.side === 'attack' ? t('yourTactic') : t('yourChance');
    (el.querySelector('.t') as HTMLElement).textContent = cardName(a.id, r?.mateIn);
    (el.querySelector('.s') as HTMLElement).textContent = sub;
    el.onclick = () => pickCard(a);
    cardsEl.appendChild(el);
  }
  if (!fresh) {
    const wait = document.createElement('div');
    wait.className = 'note';
    wait.textContent = t('analysing');
    cardsEl.appendChild(wait);
  }
  // Táticas da análise por cima das situações
  allFx.sort((x, y) => (x.kind === 'tactic' ? 1 : 0) - (y.kind === 'tactic' ? 1 : 0));
  if (selId && !active.some((a) => a.id === selId)) selId = null;
  paintSelection();
}

// ------------------------------------------------------------ relógio

const tcEl = $<HTMLSelectElement>('tc');
{
  let group: HTMLOptGroupElement | null = null;
  for (const t of TIME_CONTROLS) {
    const o = document.createElement('option');
    o.value = t.id;
    o.textContent = t.group ? `${t.group} ${t.label}` : t.label;
    if (t.group && group?.label !== t.group) { group = document.createElement('optgroup'); group.label = t.group; tcEl.appendChild(group); }
    (t.group ? group! : tcEl).appendChild(o);
  }
  tcEl.value = localStorage.getItem('deckmate-tempo') ?? '10+0';
  if (!tcEl.value) tcEl.value = '10+0';
}

const clockBox = $('clockBox');
function paintClock(): void {
  clockBox.style.display = clock.enabled ? '' : 'none';
  if (!clock.enabled) return;
  const top: 'w' | 'b' = board.isFlipped() ? 'w' : 'b';
  const bot: 'w' | 'b' = top === 'w' ? 'b' : 'w';
  const en = getLang() === 'en';
  const name = (s: 'w' | 'b') => {
    const color = s === 'w' ? (en ? 'White' : 'Brancas') : (en ? 'Black' : 'Pretas');
    if (online()) return `${color} · ${s === myColor ? (en ? 'You' : 'Você') : (en ? 'Friend' : 'Amigo')}`;
    const cpu = cpuSide();
    if (cpu) return `${color} · ${s === cpu ? (en ? 'Computer' : 'Computador') : (en ? 'You' : 'Você')}`;
    return color;
  };
  for (const [id, s] of [['clkTop', top], ['clkBot', bot]] as const) {
    const el = $(id);
    const left = clock.left(s);
    (el.querySelector('.who') as HTMLElement).textContent = name(s);
    (el.querySelector('.time') as HTMLElement).textContent = fmtClock(left);
    el.classList.toggle('on', clock.active === s);
    el.classList.toggle('low', left < 20_000);
  }
}

function onFlag(side: 'w' | 'b'): void {
  if (game.status().over) return;
  game.end('timeout', side);
  if (online()) room?.send({ t: 'timeout', color: side });
  playSound('end', deck.sound);
  refresh();
}

const clock = new ChessClock(() => paintClock(), onFlag);

/** Reinicia o relógio no modo escolhido; se a partida já tem lances, liga para quem joga. */
function resetClock(): void {
  clock.reset(tcById(tcEl.value));
  if (game.history().length && !game.status().over) clock.start(game.turn());
}

// ------------------------------------------------------------ cartas de defesa

const defEl = $<HTMLSelectElement>('defense');
defEl.value = localStorage.getItem('deckmate-defesa') === 'on' ? 'on' : 'off';
/** Cartas de defesa proibidas (padrão): cada jogador só vê os próprios ataques. */
const defenseAllowed = () => defEl.value === 'on';
defEl.onchange = () => { localStorage.setItem('deckmate-defesa', defEl.value); refresh(); };

// ------------------------------------------------------------ controles

function resetView(): void {
  if (premove) setPremove(null);
  viewPly = null;
  viewEl.style.display = 'none';
}

function newGame(): void {
  resetView();
  game = new Game();
  analysis = null;
  resetClock();
  board.setFlipped(online() ? myColor === 'b' : cpuSide() === 'w');
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
  void maybeEngine();
}

// ------------------------------------------------------------ sala online

const onlineBox = $('onlineBox');
const onlineStatusEl = $('onlineStatus');
const linkEl = $<HTMLInputElement>('roomLink');
const linkRow = $('linkRow');
let netStatus: NetStatus | null = null;
let netDetail = '';

const STATUS_TEXT: Record<NetStatus, string> = {
  abrindo: 'Abrindo a sala...',
  aguardando: 'Sala aberta. Mande o link para o seu amigo e espere ele entrar.',
  conectando: 'Conectando na sala...',
  conectado: 'Amigo conectado.',
  desconectado: 'Conexão perdida. Tentando de novo...',
  erro: 'Erro na conexão.',
};

function hostKey(code: string): string { return 'deckmate-sala-' + code; }

function saveHostGame(): void {
  if (!room || room.role !== 'host') return;
  try { localStorage.setItem(hostKey(room.code), JSON.stringify({ moves: game.uciHistory(), hostColor })); } catch { /* sem armazenamento */ }
}

function sendSync(): void {
  room?.send({ t: 'sync', moves: game.uciHistory(), hostColor, tc: tcEl.value });
}

function applyMoves(moves: string[]): void {
  resetView();
  game = new Game();
  for (const u of moves) if (!game.moveUci(u)) break;
  stopGhost();
  analysis = null;
  resetClock();
  board.setFlipped(myColor === 'b');
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
}

let inbox: Promise<void> = Promise.resolve();
async function waitIdle(): Promise<void> {
  while (busy || board.isAnimating()) await new Promise((r) => setTimeout(r, 30));
}

async function onNet(m: NetMsg): Promise<void> {
  await waitIdle();
  if (!room) return;
  switch (m.t) {
    case 'sync':
      if (room.role !== 'guest') return;
      hostColor = m.hostColor;
      myColor = hostColor === 'w' ? 'b' : 'w';
      if (m.tc) tcEl.value = m.tc;
      applyMoves(m.moves);
      break;
    case 'syncReq':
      if (room.role === 'host') sendSync();
      break;
    case 'move': {
      const n = game.history().length;
      if (m.n < n && game.history()[m.n]?.uci === m.uci) return; // repetido
      const rec = m.n === n && game.turn() !== myColor ? game.moveUci(m.uci) : null;
      if (!rec) {
        // Divergiu: o anfitrião manda o estado dele
        if (room.role === 'host') sendSync(); else room.send({ t: 'syncReq' });
        return;
      }
      await playedMove(rec, true, true, m.ms);
      break;
    }
    case 'resign':
      if (!game.status().over) { game.end('resign', m.color); clock.stop(); refresh(); }
      break;
    case 'timeout':
      if (!game.status().over) { clock.set(m.color, 0); clock.stop(); game.end('timeout', m.color); playSound('end', deck.sound); refresh(); }
      break;
  }
}

function refreshOnline(): void {
  const on = online();
  onlineBox.style.display = on ? '' : 'none';
  $('undo').style.display = on ? 'none' : '';
  $('lvlLabel').style.display = oppEl.value.startsWith('cpu') ? '' : 'none';
  if (!on) return;
  const you = myColor === 'w' ? 'brancas' : 'pretas';
  let txt = room ? (netStatus ? STATUS_TEXT[netStatus] : '') : 'Crie uma sala e mande o link para um amigo.';
  if (netStatus === 'erro' && netDetail) txt = netDetail;
  if (room && netStatus === 'conectado') txt += ` Você joga de ${you}.`;
  onlineStatusEl.textContent = txt;
  linkRow.style.display = room && room.role === 'host' ? '' : 'none';
  if (room) linkEl.value = room.link();
  $('createRoom').style.display = room ? 'none' : '';
}

function openRoom(role: 'host' | 'guest', code: string): void {
  room?.close();
  netStatus = null;
  netDetail = '';
  const r = new OnlineRoom(role, code, {
    status(s, detail) {
      if (room !== r) return;
      netStatus = s;
      netDetail = detail ?? '';
      if (s === 'desconectado') setTimeout(() => { if (room === r && !r.connected) r.reconnect(); }, 2000);
      refreshOnline();
      refresh();
    },
    message(m) { inbox = inbox.then(() => onNet(m)); },
    joined() { sendSync(); },
  });
  room = r;
  if (role === 'host') {
    // Anfitrião volta à partida da mesma sala depois de recarregar a página
    let saved: { moves: string[]; hostColor: Color } | null = null;
    try { saved = JSON.parse(localStorage.getItem(hostKey(code)) ?? 'null'); } catch { saved = null; }
    hostColor = saved?.hostColor ?? 'w';
    myColor = hostColor;
    applyMoves(saved?.moves ?? []);
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('sala', code);
    u.searchParams.set('anfitriao', '1');
    history.replaceState(null, '', u.toString());
  } else {
    myColor = 'b';
    applyMoves([]);
  }
  r.start();
  refreshOnline();
}

function leaveRoom(): void {
  room?.close();
  room = null;
  netStatus = null;
  const u = new URL(location.href);
  if (u.searchParams.has('sala')) { u.search = ''; history.replaceState(null, '', u.toString()); }
}

$('createRoom').onclick = () => openRoom('host', newRoomCode());
$('copyLink').onclick = async () => {
  try { await navigator.clipboard.writeText(linkEl.value); $('copyLink').textContent = 'Copiado'; }
  catch { linkEl.select(); }
  setTimeout(() => { $('copyLink').textContent = 'Copiar'; }, 1500);
};

$('resign').onclick = () => {
  if (busy || thinking || game.status().over) return;
  const loser: Color = online() ? myColor : cpuSide() ? (cpuSide() === 'w' ? 'b' : 'w') : game.turn();
  if (!confirm('Desistir desta partida?')) return;
  game.end('resign', loser);
  clock.stop();
  if (online()) room?.send({ t: 'resign', color: loser });
  refresh();
};

$('new').onclick = () => {
  if (busy || thinking) return;
  if (online()) {
    if (!room) return;
    if (room.role !== 'host') { alert('Só quem criou a sala começa um jogo novo.'); return; }
    // Troca as cores a cada jogo novo
    hostColor = hostColor === 'w' ? 'b' : 'w';
    myColor = hostColor;
    applyMoves([]);
    saveHostGame();
    sendSync();
    refreshOnline();
    return;
  }
  newGame();
};
$('undo').onclick = () => {
  if (busy || thinking || online()) return;
  resetView();
  game.undo();
  if (cpuSide() === game.turn()) game.undo();
  if (clock.enabled && game.history().length) clock.start(game.turn()); else if (clock.enabled) clock.stop();
  void board.setPosition(game.fen(), true);
  board.clearSelection();
  refresh();
  void runAnalysis();
};
$('flip').onclick = () => { board.setFlipped(!board.isFlipped()); paintClock(); };
tcEl.onchange = () => {
  localStorage.setItem('deckmate-tempo', tcEl.value);
  if (online()) {
    // Online, só quem criou a sala muda o tempo (vale para um jogo novo)
    if (!room || room.role !== 'host') { alert('Só quem criou a sala escolhe o tempo.'); return; }
    applyMoves([]);
    saveHostGame();
    sendSync();
    return;
  }
  newGame();
};
oppEl.onchange = () => {
  if (!online()) { leaveRoom(); myColor = 'w'; }
  refreshOnline();
  newGame();
};
hintEl.onchange = () => { refresh(); void runAnalysis(); };

// Navegação pelos lances (só consulta): botões, setas do teclado e clique no lance
const curPly = () => viewPly ?? game.history().length;
$('navFirst').onclick = () => showPly(0);
$('navPrev').onclick = () => showPly(curPly() - 1);
$('navNext').onclick = () => showPly(curPly() + 1);
$('navLast').onclick = () => goLive();
viewEl.onclick = () => goLive();
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
  const go: Record<string, () => void> = {
    ArrowLeft: () => showPly(curPly() - 1),
    ArrowRight: () => showPly(curPly() + 1),
    ArrowUp: () => showPly(0),
    Home: () => showPly(0),
    ArrowDown: () => goLive(),
    End: () => goLive(),
  };
  const f = go[e.key];
  if (f) { e.preventDefault(); f(); }
});

// Acesso para testes automatizados
(window as unknown as Record<string, unknown>).__deckmate = {
  game: () => game,
  board,
  premove: () => premove,
  clock: () => clock,
  busy: () => busy || thinking || board.isAnimating(),
  online: () => ({ role: room?.role ?? null, code: room?.code ?? null, connected: !!room?.connected, myColor, status: netStatus }),
  analysis: () => (analysisFen === game.fen() ? analysis : null),
  engine,
  play: (uci: string) => userMove(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, false),
  loadFen: (fen: string) => {
    resetView();
    game = new Game(fen);
    board.setPosition(game.fen());
    board.clearSelection();
    refresh();
    void runAnalysis();
  },
};

// Link de convite (?sala=código) entra direto na sala; ?anfitriao=1 é o próprio criador voltando
{
  const q = new URLSearchParams(location.search);
  const code = q.get('sala');
  if (code && /^[a-z0-9]{4,12}$/.test(code)) {
    oppEl.value = 'online';
    openRoom(q.get('anfitriao') === '1' ? 'host' : 'guest', code);
  } else {
    refreshOnline();
    newGame();
  }
}
