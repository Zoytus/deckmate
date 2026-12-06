/**
 * Detecção de táticas sem falso alerta.
 *
 * 1. Uma busca minimax (com a melhor defesa do adversário) procura o melhor lance.
 * 2. A linha só conta se ganhar material de verdade (>= limiar) ou der mate em até N lances.
 *    Ganho medido em material, depois de resolver todas as capturas pendentes no fim da linha.
 * 3. A linha validada é classificada em padrões (garfo, cravada, ...). Cada padrão vira uma carta.
 *
 * Cartas de ataque: táticas de quem joga agora.
 * Cartas de defesa: o que o adversário ganharia se quem joga passasse a vez (ameaças reais).
 */
import {
  Position, Color, WHITE, BLACK, PAWN, BISHOP, ROOK, QUEEN, KING,
  pieceType, pieceColor, moveFrom, moveTo, moveFlags, movePromo, moveToUci, sqName, sqFile, sqRank, onBoard,
  F_CAPTURE, F_EP, F_PROMO, F_CASTLE, KING_DIRS,
} from '../core/board';
import { Searcher } from '../engine/search';
import { PIECE_VALUE } from '../engine/eval';
import { CARDS, type TacticId } from './cards';
import { isWinningCapture, seeMove } from './see';

export const GAIN_THRESHOLD = 150;
export const MAX_MATE_MOVES = 3;

export interface AnalyzeOptions {
  maxDepth?: number;
  maxNodes?: number;
  threshold?: number;
}

export interface ThemeHit {
  id: TacticId;
  /** Meio-lance da linha onde o padrão aparece (0 = primeiro lance). */
  ply: number;
  /** Casa-chave para o modo iniciante. */
  key: string;
  /** Peças-alvo envolvidas. */
  targets: string[];
}

export interface TacticReport {
  side: 'attack' | 'defense';
  /** Cor de quem aplica a tática. */
  color: 'w' | 'b';
  themes: ThemeHit[];
  /** Linha curta para os fantasmas (UCI), até o ganho se concretizar. */
  line: string[];
  /** Ganho de material em centipeões (Infinity para mate). */
  gain: number;
  mateIn: number | null;
  depth: number;
  nodes: number;
}

export interface AnalysisResult {
  attack: TacticReport | null;
  defense: TacticReport | null;
  /** Táticas da posição anterior que continuam valendo (ameaça não evitada, tática não jogada). */
  extra: TacticReport[];
}

/** Primeiros lances das táticas da posição anterior, para conferir se continuam valendo. */
export interface Carry {
  /** Ameaças do lado que agora joga (viram ataque). */
  attack: string[];
  /** Táticas de quem acabou de jogar e não foram usadas (viram ameaça). */
  threat: string[];
}

export const VAL = [0, 1, 3, 3, 5, 9, 99];
const MATE_V = 1_000_000;

interface Step {
  move: number;
  from: number;
  to: number;
  piece: number; // tipo
  captured: number; // tipo, 0 se nenhuma
  flags: number;
  before: Position;
  after: Position;
  checkAfter: boolean;
  mateAfter: boolean;
}

function matDiff(pos: Position, pov: Color): number {
  let d = 0;
  const B = pos.board;
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = B[s];
    if (!p || pieceType(p) === KING) continue;
    d += pieceColor(p) === pov ? PIECE_VALUE[pieceType(p)] : -PIECE_VALUE[pieceType(p)];
  }
  return d;
}

/** Quiescência só de material, com variante. Resolve capturas pendentes. */
function materialQ(pos: Position, alpha: number, beta: number, depth: number, pv: number[]): number {
  pv.length = 0;
  const inCheck = pos.inCheck();
  const stand = matDiff(pos, pos.side);
  let best = -MATE_V;
  if (!inCheck) {
    if (stand >= beta || depth === 0) return stand;
    if (stand > alpha) alpha = stand;
    best = stand;
  } else if (depth === 0) {
    return stand;
  }
  let legal = 0;
  const child: number[] = [];
  for (const m of pos.generate([], !inCheck)) {
    if (!pos.make(m)) continue;
    legal++;
    const sc = -materialQ(pos, -beta, -alpha, depth - 1, child);
    pos.unmake();
    if (sc > best) {
      best = sc;
      if (sc > alpha) {
        alpha = sc;
        pv.length = 0;
        pv.push(m, ...child);
        if (sc >= beta) break;
      }
    }
  }
  if (inCheck && legal === 0) return -MATE_V;
  return best;
}

export function isHanging(b: Position, sq: number): boolean {
  const p = b.board[sq];
  return b.attackersOf(sq, pieceColor(p)).length === 0;
}

/** Peça atacada e (sem defesa ou atacada por peça de menor valor). */
export function isInBadSpot(b: Position, sq: number): boolean {
  const p = b.board[sq];
  if (!p) return false;
  const enemy = (pieceColor(p) ^ 1) as Color;
  const att = b.attackersOf(sq, enemy);
  if (att.length === 0) return false;
  if (isHanging(b, sq)) return true;
  return att.some((a) => VAL[pieceType(b.board[a])] < VAL[pieceType(p)]);
}

export function between(a: number, b: number): number[] {
  const df = sqFile(b) - sqFile(a);
  const dr = sqRank(b) - sqRank(a);
  if (!(df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr))) return [];
  const step = Math.sign(dr) * 16 + Math.sign(df);
  const out: number[] = [];
  for (let x = a + step; x !== b; x += step) out.push(x);
  return out;
}

/**
 * A peça em `sq` (do adversário de `pov`) está cravada por uma peça deslizante de `pov`?
 * Absoluta: atrás está o rei. Relativa: atrás está peça mais valiosa que a cravada e
 * (mais valiosa que a peça que crava, ou sem defesa).
 */
export function pinOf(b: Position, sq: number, pov: Color): { pinner: number; behind: number } | null {
  const a = b.board[sq];
  if (!a || pieceColor(a) === pov || pieceType(a) === KING) return null;
  for (const d of KING_DIRS) {
    const diagonal = Math.abs(d) === 15 || Math.abs(d) === 17;
    let s = sq - d;
    while (onBoard(s) && b.board[s] === 0) s -= d;
    if (!onBoard(s)) continue;
    const sp = b.board[s];
    if (pieceColor(sp) !== pov) continue;
    const st = pieceType(sp);
    if (!(st === QUEEN || (diagonal ? st === BISHOP : st === ROOK))) continue;
    let t = sq + d;
    while (onBoard(t) && b.board[t] === 0) t += d;
    if (!onBoard(t)) continue;
    const bp = b.board[t];
    if (pieceColor(bp) === pov) continue;
    const bt = pieceType(bp);
    if (bt === KING) return { pinner: s, behind: t };
    if (VAL[bt] > VAL[pieceType(a)] && (VAL[bt] > VAL[st] || isHanging(b, t))) return { pinner: s, behind: t };
  }
  return null;
}

function buildSteps(root: Position, line: number[]): Step[] {
  const steps: Step[] = [];
  const pos = new Position(root.fen());
  for (const m of line) {
    const before = new Position(pos.fen());
    const from = moveFrom(m);
    const to = moveTo(m);
    const flags = moveFlags(m);
    const piece = pieceType(pos.board[from]);
    const captured = flags & F_EP ? PAWN : pos.board[to] ? pieceType(pos.board[to]) : 0;
    if (!pos.make(m)) break;
    const after = new Position(pos.fen());
    const checkAfter = after.inCheck();
    steps.push({
      move: m, from, to, piece, captured, flags, before, after, checkAfter,
      mateAfter: checkAfter && !after.hasLegalMove(),
    });
  }
  return steps;
}

// ---------------------------------------------------------------- padrões

type Detector = (steps: Step[], pov: Color) => ThemeHit | null;

const solverPlies = (steps: Step[]) => steps.map((_, i) => i).filter((i) => i % 2 === 0);

const fork: Detector = (steps, pov) => {
  const sp = solverPlies(steps);
  for (const i of sp.slice(0, -1)) {
    const st = steps[i];
    if (st.piece === KING) continue;
    const b = st.after;
    if (isInBadSpot(b, st.to)) continue;
    const targets: number[] = [];
    for (const sq of b.attacksFrom(st.to)) {
      const p = b.board[sq];
      if (!p || pieceColor(p) === pov || pieceType(p) === PAWN) continue;
      if (VAL[pieceType(p)] > VAL[st.piece] || (isHanging(b, sq) && !b.attacksFrom(sq).includes(st.to))) targets.push(sq);
    }
    if (targets.length < 2) continue;
    const cashed = sp.some((j) => j > i && steps[j].captured && targets.includes(steps[j].to)) || steps[steps.length - 1].mateAfter;
    if (cashed) return { id: 'fork', ply: i, key: sqName(st.to), targets: targets.map(sqName) };
  }
  return null;
};

const pin: Detector = (steps, pov) => {
  // Cravada que já existe: o primeiro lance captura uma peça cravada (ela não pode fugir sem expor o que está atrás)
  const s0 = steps[0];
  if (s0 && s0.captured && !(s0.flags & F_EP) && !s0.before.inCheck()) {
    const p = pinOf(s0.before, s0.to, pov);
    if (p && isInBadSpot(s0.before, s0.to)) {
      return { id: 'pin', ply: 0, key: sqName(s0.to), targets: [sqName(p.pinner), sqName(p.behind)] };
    }
  }
  for (const j of solverPlies(steps)) {
    if (j < 2) continue;
    const st = steps[j];
    if (!st.captured || st.flags & F_EP) continue;
    const b = steps[j - 2].after; // posição em que o adversário precisou responder
    if (b.inCheck()) continue;
    const x = st.to;
    if (b.board[x] !== st.before.board[x]) continue; // a peça ficou presa no lugar
    const p = pinOf(b, x, pov);
    if (!p || !isInBadSpot(b, x)) continue;
    return { id: 'pin', ply: j - 2, key: sqName(x), targets: [sqName(p.pinner), sqName(p.behind)] };
  }
  // Cravada no rei depois de um lance nosso (padrões do lichess):
  // a peça cravada não pode capturar o que ataca, ou não pode fugir de quem a ataca
  for (const i of solverPlies(steps)) {
    const b = steps[i].after;
    if (b.inCheck() && steps[i].after.checkers().length > 1) continue;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const piece = b.board[sq];
      if (!piece || pieceColor(piece) === pov || pieceType(piece) === KING) continue;
      const p = pinOf(b, sq, pov);
      if (!p || pieceType(b.board[p.behind]) !== KING) continue;
      const lineSq = new Set([...between(p.pinner, p.behind), p.pinner]);
      const hit: ThemeHit = { id: 'pin', ply: i, key: sqName(sq), targets: [sqName(p.pinner), sqName(p.behind)] };
      // Impede o ataque: ataca uma peça nossa fora da linha da cravada que valeria capturar
      for (const a of b.attacksFrom(sq)) {
        const t = b.board[a];
        if (t && pieceColor(t) === pov && !lineSq.has(a) && pieceType(t) !== KING &&
          (isHanging(b, a) || VAL[pieceType(t)] > VAL[pieceType(piece)])) return hit;
      }
      // Impede a fuga: atacada na linha da cravada por peça de menor valor, ou sem defesa e capturada depois
      for (const att of b.attackersOf(sq, pov)) {
        if (!lineSq.has(att)) continue;
        if (VAL[pieceType(piece)] > VAL[pieceType(b.board[att])]) return hit;
        if (isHanging(b, sq) && steps.some((s, j) => j > i && j % 2 === 0 && s.to === sq && s.captured)) return hit;
      }
    }
  }
  return null;
};

const skewer: Detector = (steps) => {
  for (const j of solverPlies(steps)) {
    if (j < 2) continue;
    const st = steps[j];
    if (!st.captured || ![BISHOP, ROOK, QUEEN].includes(st.piece) || st.mateAfter) continue;
    const op = steps[j - 1];
    if (op.to === st.to || !between(st.from, st.to).includes(op.from)) continue;
    if (VAL[op.piece] > VAL[st.captured] && isInBadSpot(op.after, st.to)) {
      return { id: 'skewer', ply: j - 2, key: sqName(st.from), targets: [sqName(op.from), sqName(st.to)] };
    }
  }
  return null;
};

const discoveredAttack: Detector = (steps) => {
  for (const j of solverPlies(steps)) {
    if (j < 2) continue;
    const st = steps[j];
    if (!st.captured || steps[j - 1].to === st.to) continue;
    const prev = steps[j - 2];
    if (prev.flags & F_CASTLE) continue;
    if (between(st.from, st.to).includes(prev.from) && st.to !== prev.to && st.from !== prev.to) {
      return { id: 'discoveredAttack', ply: j - 2, key: sqName(prev.to), targets: [sqName(st.from), sqName(st.to)] };
    }
  }
  return null;
};

const discoveredCheck: Detector = (steps) => {
  for (const i of solverPlies(steps)) {
    const st = steps[i];
    if (!st.checkAfter || st.flags & F_CASTLE) continue;
    // Alguma peça que não se moveu passou a dar xeque (inclui o xeque duplo)
    const ch = st.after.checkers().filter((c) => c !== st.to);
    if (ch.length) return { id: 'discoveredCheck', ply: i, key: sqName(st.to), targets: ch.map(sqName) };
  }
  return null;
};

const doubleCheck: Detector = (steps) => {
  for (const i of solverPlies(steps)) {
    const st = steps[i];
    if (!st.checkAfter) continue;
    const ch = st.after.checkers();
    if (ch.length >= 2) return { id: 'doubleCheck', ply: i, key: sqName(st.to), targets: ch.map(sqName) };
  }
  return null;
};

/** Peça presa: um lance ataca uma peça que não tem casa segura para fugir, e ela cai depois. */
const trappedPiece: Detector = (steps, pov) => {
  for (const i of solverPlies(steps)) {
    if (i > 2) break;
    const st = steps[i];
    // Com xeque a peça "não foge" por causa do xeque: isso é garfo/xeque, não peça presa
    if (st.captured || st.checkAfter) continue;
    const b = st.after;
    for (const sq of b.attacksFrom(st.to)) {
      const p = b.board[sq];
      if (!p || pieceColor(p) === pov || pieceType(p) === PAWN || pieceType(p) === KING) continue;
      if (isInBadSpot(st.before, sq) || !isInBadSpot(b, sq)) continue;
      // Peça cravada não "fica presa": ela não foge por causa da cravada (a carta certa é Cravada)
      if (pinOf(b, sq, pov)) continue;
      const t = new Position(b.fen());
      let escape = false;
      for (const m of t.legalMoves()) {
        if (moveFrom(m) !== sq) continue;
        const cap = t.board[moveTo(m)];
        if (cap && VAL[pieceType(cap)] >= VAL[pieceType(p)]) { escape = true; break; }
        t.make(m);
        const bad = isInBadSpot(t, moveTo(m));
        t.unmake();
        if (!bad) { escape = true; break; }
      }
      if (escape) continue;
      const won = steps.some((s, j) => j > i && j % 2 === 0 && s.captured === pieceType(p));
      if (won) return { id: 'trappedPiece', ply: i, key: sqName(sq), targets: [sqName(st.to)] };
    }
  }
  return null;
};

const removeDefender: Detector = (steps, pov) => {
  const opp = (pov ^ 1) as Color;
  for (const j of solverPlies(steps)) {
    if (j < 2) continue;
    const st = steps[j];
    const ok = st.mateAfter || (st.captured && st.piece !== KING && VAL[st.captured] <= VAL[st.piece] &&
      isHanging(st.before, st.to) && steps[j - 1].to !== st.to);
    if (!ok) continue;
    const prev = steps[j - 2];
    if (prev.after.inCheck() || prev.to === st.from || !prev.captured) continue;
    const init = prev.before;
    const defender = init.board[prev.to];
    if (defender && pieceColor(defender) === opp && !init.inCheck() && init.attackersOf(st.to, opp).includes(prev.to)) {
      return { id: 'removeDefender', ply: j - 2, key: sqName(prev.to), targets: [sqName(st.to)] };
    }
  }
  return null;
};

const deflection: Detector = (steps) => {
  for (const j of solverPlies(steps)) {
    if (j < 2) continue;
    const st = steps[j];
    if (!st.captured && !(st.flags & F_PROMO)) continue;
    // O alvo do desvio precisa valer: uma peça (não só um peão), promoção ou mate
    if (!(st.flags & F_PROMO) && !st.mateAfter && VAL[st.captured] < 3) continue;
    const m0 = steps[j - 2];
    const r1 = steps[j - 1];
    if (!(m0.flags & F_CAPTURE) && !m0.checkAfter) continue;
    if (!(r1.to === m0.to || m0.checkAfter)) continue;
    const x = st.to;
    if (x === r1.to || x === m0.to || r1.piece === KING && !m0.checkAfter) continue;
    const guardedBefore = m0.after.attacksFrom(r1.from).includes(x);
    const guardedAfter = r1.after.attacksFrom(r1.to).includes(x);
    if (guardedBefore && !guardedAfter) {
      return { id: 'deflection', ply: j - 2, key: sqName(m0.to), targets: [sqName(r1.from), sqName(x)] };
    }
  }
  return null;
};

const attraction: Detector = (steps, pov) => {
  for (const i of solverPlies(steps)) {
    const st = steps[i];
    const reply = steps[i + 1];
    const next = steps[i + 2];
    if (!reply || !next || reply.to !== st.to) continue;
    if (![KING, QUEEN, ROOK].includes(reply.piece)) continue;
    // Precisa ser um sacrifício: depois da troca, quem ataca ficou com menos material
    if (matDiff(reply.after, pov) >= matDiff(st.before, pov) - 100) continue;
    if (!next.after.attacksFrom(next.to).includes(reply.to)) continue;
    if (reply.piece === KING || (steps[i + 4] && steps[i + 4].to === reply.to)) {
      return { id: 'attraction', ply: i, key: sqName(st.to), targets: [sqName(reply.to)] };
    }
  }
  return null;
};

const backRankMate: Detector = (steps, pov) => {
  const last = steps[steps.length - 1];
  if (!last || !last.mateAfter) return null;
  const b = last.after;
  const opp = (pov ^ 1) as Color;
  const k = b.kings[opp];
  const backRank = opp === BLACK ? 7 : 0;
  if (sqRank(k) !== backRank) return null;
  const front = k + (opp === BLACK ? -16 : 16);
  const squares = [front, front - 1, front + 1].filter((s) => onBoard(s) && Math.abs(sqFile(s) - sqFile(k)) <= 1);
  for (const s of squares) {
    const p = b.board[s];
    if (!p || pieceColor(p) === pov || b.attackersOf(s, pov).length) return null;
  }
  const ch = b.checkers();
  if (!ch.some((c) => sqRank(c) === backRank)) return null;
  return { id: 'backRankMate', ply: steps.length - 1, key: sqName(last.to), targets: [sqName(k)] };
};

const promotion: Detector = (steps) => {
  for (const i of solverPlies(steps)) {
    if (steps[i].flags & F_PROMO && movePromo(steps[i].move) === QUEEN) {
      return { id: 'promotion', ply: i, key: sqName(steps[i].to), targets: [] };
    }
  }
  return null;
};

const DETECTORS: Array<[TacticId, Detector]> = [
  ['backRankMate', backRankMate], ['fork', fork], ['pin', pin], ['skewer', skewer],
  ['discoveredAttack', discoveredAttack], ['discoveredCheck', discoveredCheck], ['doubleCheck', doubleCheck],
  ['trappedPiece', trappedPiece], ['removeDefender', removeDefender], ['deflection', deflection],
  ['attraction', attraction], ['promotion', promotion],
];

export function classify(root: Position, line: number[], pov: Color, mateIn: number | null): ThemeHit[] {
  const steps = buildSteps(root, line);
  const hits: ThemeHit[] = [];
  if (mateIn !== null && steps.length) {
    const last = steps[steps.length - 1];
    hits.push({ id: 'mate', ply: steps.length - 1, key: sqName(last.to), targets: [sqName(last.after.kings[pov ^ 1])] });
  }
  for (const [, d] of DETECTORS) {
    const h = d(steps, pov);
    if (h) hits.push(h);
  }
  if (hits.length === 0 && steps.length) {
    hits.push({ id: 'tactic', ply: 0, key: sqName(steps[0].to), targets: [] });
  }
  const order = CARDS.map((c) => c.id);
  return hits.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

// ---------------------------------------------------------------- busca e validação

interface Found {
  line: number[];
  shown: number;
  gain: number;
  mateIn: number | null;
  depth: number;
  nodes: number;
}

/**
 * Procura uma tática real para quem joga em `pos`.
 * `recapture`: casa e valor da captura que o adversário acabou de fazer; se a linha começar
 * recapturando nessa casa, o ganho é medido contra o material de antes dessa captura (recaptura não é tática).
 */
/** Meio-lance máximo (0 = primeiro) em que o ganho precisa se concretizar: até o 3º lance próprio. */
export const MAX_CUT_PLY = 4;

interface LineGain {
  line: number[];
  shown: number;
  gain: number;
}

/**
 * Reproduz a PV, resolve capturas pendentes no fim e mede o ganho de material de `pov`.
 * Retorna null se o ganho não chega ao limiar ou só se concretiza tarde demais na linha.
 */
export function measureLine(
  pos: Position, pv: number[], threshold: number, recapture: { sq: number; value: number } | null,
  maxCut = MAX_CUT_PLY,
): LineGain | null {
  const pov = pos.side;
  const sim = new Position(pos.fen());
  const line: number[] = [];
  for (const m of pv) {
    if (!sim.make(m)) break;
    line.push(m);
  }
  const qpv: number[] = [];
  materialQ(sim, -MATE_V, MATE_V, 10, qpv);
  for (const m of qpv) {
    if (!sim.make(m)) break;
    line.push(m);
  }
  if (line.length === 0) return null;

  // Recaptura não é tática: se a linha começa recapturando, mede contra o material de antes da captura
  const base0 = matDiff(pos, pov);
  const base = recapture && moveTo(line[0]) === recapture.sq ? base0 + recapture.value : base0;
  const need = base + threshold;

  const replay = new Position(pos.fen());
  const mats: number[] = [];
  for (const m of line) {
    replay.make(m);
    mats.push(matDiff(replay, pov));
  }
  const final = mats[mats.length - 1];
  if (final < need) return null;

  // Primeiro ponto a partir do qual o material fica >= nível até o fim. Uma troca no meio
  // (o adversário captura e eu recapturo no lance seguinte) não interrompe o ganho.
  const holdFrom = (level: number): number => {
    let c = mats.length - 1;
    while (c > 0) {
      const k = c - 1;
      // Troca: o adversário captura (meio-lance ímpar) e eu recapturo na mesma casa logo em seguida
      const exchange = k % 2 === 1 && k > 0 && k + 1 < mats.length && mats[k + 1] >= level && mats[k - 1] >= level &&
        !!(moveFlags(line[k]) & F_CAPTURE) && moveTo(line[k + 1]) === moveTo(line[k]);
      const ok = mats[k] >= level || exchange;
      if (!ok) break;
      c--;
    }
    return c;
  };
  // A linha mostrada vai até o ganho quase completo (para o padrão aparecer: no garfo, até pegar a dama);
  // se isso for fundo demais, basta o ganho mínimo
  let cut = holdFrom(Math.max(need, final - 100));
  if (cut > maxCut) cut = holdFrom(need);
  if (cut > maxCut) return null; // ganho só aparece fundo demais: instável e fora do escopo v1
  let shown = cut + 1;
  // Inclui a recaptura imediata do adversário, se houver, para o fantasma não enganar
  if (shown < line.length && moveTo(line[shown]) === moveTo(line[cut]) && moveFlags(line[shown]) & F_CAPTURE) shown++;
  return { line, shown, gain: final - base };
}

export function findTactic(
  pos: Position, opts: Required<AnalyzeOptions>, recapture: { sq: number; value: number } | null,
  rootMoves?: number[],
): Found | null {
  const r = new Searcher().search(pos, { depth: opts.maxDepth, maxNodes: opts.maxNodes, rootMoves });
  if (!r.bestMove) return null;
  if (r.mateIn !== null && r.mateIn < 0) return null; // levando mate: ganho de material é ilusório

  if (r.mateIn !== null && r.mateIn > 0 && r.mateIn <= MAX_MATE_MOVES) {
    return { line: r.pv, shown: r.pv.length, gain: Infinity, mateIn: r.mateIn, depth: r.depth, nodes: r.nodes };
  }

  const g = measureLine(pos, r.pv, opts.threshold, recapture);
  if (!g) return null;

  // Verificação: busca mais funda só do primeiro lance. Se o ganho some, havia contragolpe além do horizonte.
  const v = new Searcher().search(pos, {
    depth: opts.maxDepth + 2, maxNodes: opts.maxNodes * 2, rootMoves: [g.line[0]],
  });
  if (v.mateIn !== null && v.mateIn < 0) return null;
  if (!(v.mateIn !== null && v.mateIn > 0)) {
    // Só confirma que o ganho se mantém; com o ganho garantido a busca pode adiar a captura
    const vg = measureLine(pos, v.pv, opts.threshold, recapture, Infinity);
    if (!vg) return null;
  }
  return { line: g.line, shown: g.shown, gain: g.gain, mateIn: null, depth: r.depth, nodes: r.nodes + v.nodes };
}

function report(pos: Position, f: Found, side: 'attack' | 'defense'): TacticReport {
  const pov = pos.side;
  const shownLine = f.line.slice(0, f.shown);
  return {
    side,
    color: pov === WHITE ? 'w' : 'b',
    themes: classify(pos, shownLine, pov, f.mateIn),
    line: shownLine.map(moveToUci),
    gain: f.gain,
    mateIn: f.mateIn,
    depth: f.depth,
    nodes: f.nodes,
  };
}

/** Temas que, sozinhos, não fazem carta: a linha é só pegar material solto. */
const isPlainGrab = (pos: Position, f: Found, r: TacticReport): boolean =>
  f.mateIn === null &&
  r.themes.every((t) => t.id === 'tactic') &&
  !!(moveFlags(f.line[0]) & F_CAPTURE) &&
  isWinningCapture(pos, f.line[0]);

/**
 * Melhor tática real para quem joga. Pegar uma peça solta não é tática (a peça fica marcada
 * em vermelho no tabuleiro); nesse caso procura de novo, só entre os outros lances.
 */
function findReport(
  pos: Position, opts: Required<AnalyzeOptions>, recapture: { sq: number; value: number } | null,
  side: 'attack' | 'defense',
): TacticReport | null {
  const f = findTactic(pos, opts, recapture);
  if (!f) return null;
  const r = report(pos, f, side);
  if (!isPlainGrab(pos, f, r)) return r;
  let grab = 0;
  const roots: number[] = [];
  for (const m of pos.legalMoves()) {
    const g = moveFlags(m) & F_CAPTURE ? seeMove(pos, m) : 0;
    if (g >= 100) grab = Math.max(grab, g); else roots.push(m);
  }
  if (!roots.length) return null;
  const f2 = findTactic(pos, opts, recapture, roots);
  if (!f2) return null;
  const r2 = report(pos, f2, side);
  // A peça solta continua lá: só vale um padrão reconhecido que ganhe ao menos o que a captura simples ganharia
  if (f2.mateIn === null && (r2.themes.every((t) => t.id === 'tactic') || f2.gain < grab)) return null;
  return r2;
}

/**
 * Auditoria: o primeiro lance de uma carta ainda ganha (>= limiar, ou mate) contra a melhor defesa
 * numa busca mais funda? Sem limite de profundidade do ganho.
 */
export function confirmFirstMove(
  startFen: string, moves: string[], side: 'attack' | 'defense', firstUci: string,
  depth: number, maxNodes: number, threshold = GAIN_THRESHOLD,
): boolean {
  const pos = new Position(startFen);
  pos.playUci(moves);
  const last = pos.lastMove();
  let recapture = last && last.move && last.captured
    ? { sq: moveTo(last.move), value: PIECE_VALUE[pieceType(last.captured)] }
    : null;
  if (side === 'defense') { pos.makeNull(); recapture = null; }
  const first = pos.legalMoves().find((m) => moveToUci(m) === firstUci);
  if (first === undefined) return false;
  const v = new Searcher().search(pos, { depth, maxNodes, rootMoves: [first] });
  if (v.mateIn !== null) return v.mateIn > 0;
  return measureLine(pos, v.pv, threshold, recapture, Infinity) !== null;
}

/** Analisa a posição após `moves` a partir de `startFen`. */
/** Confere uma tática específica (pelo primeiro lance) na posição atual. */
function checkFirst(
  pos: Position, opts: Required<AnalyzeOptions>, recapture: { sq: number; value: number } | null,
  uci: string, side: 'attack' | 'defense',
): TacticReport | null {
  const m = pos.legalMoves().find((x) => moveToUci(x) === uci);
  if (m === undefined) return null;
  const f = findTactic(pos, opts, recapture, [m]);
  if (!f) return null;
  const r = report(pos, f, side);
  return isPlainGrab(pos, f, r) ? null : r;
}

export function analyze(startFen: string, moves: string[], options: AnalyzeOptions = {}, carry?: Carry): AnalysisResult {
  const opts: Required<AnalyzeOptions> = {
    maxDepth: options.maxDepth ?? 6,
    maxNodes: options.maxNodes ?? 300_000,
    threshold: options.threshold ?? GAIN_THRESHOLD,
  };
  const pos = new Position(startFen);
  pos.playUci(moves);
  if (!pos.hasLegalMove()) return { attack: null, defense: null, extra: [] };

  const last = pos.lastMove();
  const recapture = last && last.move && last.captured
    ? { sq: moveTo(last.move), value: PIECE_VALUE[pieceType(last.captured)] }
    : null;

  const attack = findReport(pos, opts, recapture, 'attack');
  const extra: TacticReport[] = [];
  const seen = (side: 'attack' | 'defense', uci: string) =>
    [attack, ...extra].some((r) => r && r.side === side && r.line[0] === uci);
  // Ameaça que o adversário não evitou continua: agora é ataque de quem joga
  for (const u of new Set(carry?.attack ?? [])) {
    if (seen('attack', u)) continue;
    const r = checkFirst(pos, opts, recapture, u, 'attack');
    if (r) extra.push(r);
  }

  let defense: TacticReport | null = null;
  if (!pos.inCheck()) {
    pos.makeNull();
    defense = findReport(pos, opts, null, 'defense');
    // Tática que quem acabou de jogar não usou continua como ameaça
    for (const u of new Set(carry?.threat ?? [])) {
      if (defense?.line[0] === u || extra.some((r) => r.side === 'defense' && r.line[0] === u)) continue;
      const r = checkFirst(pos, opts, null, u, 'defense');
      if (r) extra.push(r);
    }
    pos.unmakeNull();
  }
  return { attack, defense, extra };
}

/** Só a tática de quem joga (a carta de ataque), sem olhar o outro lado: metade do custo de `analyze`. */
export function attackOnly(startFen: string, moves: string[], options: AnalyzeOptions = {}): TacticReport | null {
  const opts: Required<AnalyzeOptions> = {
    maxDepth: options.maxDepth ?? 6,
    maxNodes: options.maxNodes ?? 300_000,
    threshold: options.threshold ?? GAIN_THRESHOLD,
  };
  const pos = new Position(startFen);
  pos.playUci(moves);
  if (!pos.hasLegalMove()) return null;
  const last = pos.lastMove();
  const recapture = last && last.move && last.captured
    ? { sq: moveTo(last.move), value: PIECE_VALUE[pieceType(last.captured)] }
    : null;
  return findReport(pos, opts, recapture, 'attack');
}

/** Primeiros lances a carregar para a posição seguinte. */
export function carryFrom(prev: AnalysisResult): Carry {
  const all = [prev.attack, prev.defense, ...prev.extra].filter((r): r is TacticReport => !!r);
  return {
    attack: all.filter((r) => r.side === 'defense').map((r) => r.line[0]),
    threat: all.filter((r) => r.side === 'attack').map((r) => r.line[0]),
  };
}
