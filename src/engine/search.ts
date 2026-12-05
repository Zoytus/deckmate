import {
  Position, F_CAPTURE, F_EP, F_PROMO, PAWN,
  moveFrom, moveTo, moveFlags, movePromo, pieceType,
} from '../core/board';
import { evaluate, PIECE_VALUE } from './eval';

export const MATE = 100000;
export const MATE_BOUND = MATE - 1000;
const INF = 1 << 30;
const MAX_PLY = 64;

export interface SearchOptions {
  /** Profundidade máxima em meios-lances. */
  depth: number;
  /** Limite de tempo em ms (opcional). */
  timeMs?: number;
  /** Limite de nós (opcional). */
  maxNodes?: number;
  /** Restringe os lances considerados na raiz (útil para comparar alternativas). */
  rootMoves?: number[];
}

export interface SearchResult {
  /** Melhor lance (0 se não houver lance legal). */
  bestMove: number;
  /** Pontuação em centipeões do ponto de vista de quem joga. */
  score: number;
  /** Variante principal. */
  pv: number[];
  /** Última profundidade concluída. */
  depth: number;
  nodes: number;
  /** Mate em N lances: positivo se quem joga dá mate, negativo se leva. */
  mateIn: number | null;
}

class Abort extends Error {}

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

export function mateInFromScore(score: number): number | null {
  if (score > MATE_BOUND) return Math.ceil((MATE - score) / 2);
  if (score < -MATE_BOUND) return -Math.ceil((MATE + score) / 2);
  return null;
}

export class Searcher {
  private ttLo = new Int32Array(TT_SIZE);
  private ttHi = new Int32Array(TT_SIZE);
  private ttMove = new Int32Array(TT_SIZE);
  private ttScore = new Int32Array(TT_SIZE);
  private ttDepth = new Int8Array(TT_SIZE);
  private ttFlag = new Int8Array(TT_SIZE);
  private killers = new Int32Array(MAX_PLY * 2);
  private history = new Int32Array(128 * 128);
  private pvTable = new Int32Array(MAX_PLY * MAX_PLY);
  private pvLen = new Int32Array(MAX_PLY);
  private nodes = 0;
  private deadline = Infinity;
  private maxNodes = Infinity;
  private rootMoves: number[] | null = null;

  clear(): void {
    this.ttFlag.fill(0);
    this.history.fill(0);
    this.killers.fill(0);
  }

  search(pos: Position, opts: SearchOptions): SearchResult {
    const startPly = pos.ply;
    this.nodes = 0;
    this.deadline = opts.timeMs ? performance.now() + opts.timeMs : Infinity;
    this.maxNodes = opts.maxNodes ?? Infinity;
    this.killers.fill(0);
    this.history.fill(0);

    const legalRoot = (opts.rootMoves ?? pos.generate()).filter((m) => {
      if (!pos.make(m)) return false;
      pos.unmake();
      return true;
    });
    this.rootMoves = legalRoot;

    let result: SearchResult = { bestMove: 0, score: 0, pv: [], depth: 0, nodes: 0, mateIn: null };
    if (legalRoot.length === 0) {
      result.score = pos.inCheck() ? -MATE : 0;
      result.mateIn = pos.inCheck() ? 0 : null;
      return result;
    }
    result.bestMove = legalRoot[0];
    result.pv = [legalRoot[0]];

    for (let d = 1; d <= opts.depth; d++) {
      let score: number;
      try {
        score = this.negamax(pos, d, -INF, INF, 0);
      } catch (e) {
        if (!(e instanceof Abort)) throw e;
        while (pos.ply > startPly) pos.unmake();
        break;
      }
      const pv: number[] = [];
      for (let i = 0; i < this.pvLen[0]; i++) pv.push(this.pvTable[i]);
      result = {
        bestMove: pv[0] ?? result.bestMove,
        score,
        pv: pv.length ? pv : result.pv,
        depth: d,
        nodes: this.nodes,
        mateIn: mateInFromScore(score),
      };
      // Mate encontrado dentro do horizonte: não precisa ir mais fundo
      if (Math.abs(score) > MATE_BOUND && MATE - Math.abs(score) <= d) break;
    }
    result.nodes = this.nodes;
    this.rootMoves = null;
    return result;
  }

  private checkLimits(): void {
    if ((this.nodes & 1023) === 0) {
      if (this.nodes >= this.maxNodes || performance.now() > this.deadline) throw new Abort();
    }
  }

  private scoreMove(pos: Position, m: number, ttMove: number, ply: number): number {
    if (m === ttMove) return 2_000_000;
    const flags = moveFlags(m);
    if (flags & F_CAPTURE) {
      const victim = flags & F_EP ? PAWN : pieceType(pos.board[moveTo(m)]);
      const attacker = pieceType(pos.board[moveFrom(m)]);
      return 1_000_000 + victim * 16 - attacker + (flags & F_PROMO ? movePromo(m) * 100 : 0);
    }
    if (flags & F_PROMO) return 900_000 + movePromo(m);
    if (this.killers[ply * 2] === m) return 800_000;
    if (this.killers[ply * 2 + 1] === m) return 799_000;
    return this.history[moveFrom(m) * 128 + moveTo(m)];
  }

  private orderMoves(pos: Position, moves: number[], ttMove: number, ply: number): number[] {
    const scores = moves.map((m) => this.scoreMove(pos, m, ttMove, ply));
    const idx = moves.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
    return idx.map((i) => moves[i]);
  }

  private updatePv(ply: number, m: number): void {
    const base = ply * MAX_PLY;
    const child = (ply + 1) * MAX_PLY;
    this.pvTable[base + ply] = m;
    const len = ply + 1 < MAX_PLY ? this.pvLen[ply + 1] : ply + 1;
    for (let k = ply + 1; k < len; k++) this.pvTable[base + k] = this.pvTable[child + k];
    this.pvLen[ply] = Math.max(len, ply + 1);
  }

  private negamax(pos: Position, depth: number, alpha: number, beta: number, ply: number): number {
    this.pvLen[ply] = ply;
    this.nodes++;
    this.checkLimits();

    if (ply > 0) {
      if (pos.halfmove >= 100 || pos.isRepetition() || pos.isInsufficientMaterial()) return 0;
      // Poda por distância de mate
      alpha = Math.max(alpha, -MATE + ply);
      beta = Math.min(beta, MATE - ply - 1);
      if (alpha >= beta) return alpha;
    }
    if (ply >= MAX_PLY - 2) return evaluate(pos);

    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.qsearch(pos, alpha, beta, ply);

    const ti = pos.hashLo & TT_MASK;
    let ttMove = 0;
    if (this.ttFlag[ti] && this.ttLo[ti] === pos.hashLo && this.ttHi[ti] === pos.hashHi) {
      ttMove = this.ttMove[ti];
      // Corte por TT só fora da variante principal, para a PV sair completa (os fantasmas usam a PV)
      if (ply > 0 && beta - alpha === 1 && this.ttDepth[ti] >= depth) {
        let s = this.ttScore[ti];
        if (s > MATE_BOUND) s -= ply;
        else if (s < -MATE_BOUND) s += ply;
        const f = this.ttFlag[ti];
        if (f === TT_EXACT || (f === TT_LOWER && s >= beta) || (f === TT_UPPER && s <= alpha)) return s;
      }
    }

    const moves = this.orderMoves(pos, ply === 0 && this.rootMoves ? this.rootMoves : pos.generate(), ttMove, ply);
    const origAlpha = alpha;
    let best = -INF;
    let bestMove = 0;
    let legal = 0;

    for (const m of moves) {
      if (!pos.make(m)) continue;
      legal++;
      let score: number;
      if (legal === 1) {
        score = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1);
      } else {
        score = -this.negamax(pos, depth - 1, -alpha - 1, -alpha, ply + 1);
        if (score > alpha && score < beta) score = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1);
      }
      pos.unmake();
      if (score > best) {
        best = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          this.updatePv(ply, m);
          if (score >= beta) {
            if (!(moveFlags(m) & (F_CAPTURE | F_PROMO))) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              this.history[moveFrom(m) * 128 + moveTo(m)] += depth * depth;
            }
            break;
          }
        }
      }
    }

    if (legal === 0) return inCheck ? -MATE + ply : 0;

    if (!(ply === 0 && this.rootMoves)) {
      let s = best;
      if (s > MATE_BOUND) s += ply;
      else if (s < -MATE_BOUND) s -= ply;
      this.ttLo[ti] = pos.hashLo;
      this.ttHi[ti] = pos.hashHi;
      this.ttMove[ti] = bestMove;
      this.ttScore[ti] = s;
      this.ttDepth[ti] = depth;
      this.ttFlag[ti] = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
    }
    return best;
  }

  private qsearch(pos: Position, alpha: number, beta: number, ply: number): number {
    this.pvLen[ply] = ply;
    this.nodes++;
    this.checkLimits();
    if (ply >= MAX_PLY - 2) return evaluate(pos);

    const inCheck = pos.inCheck();
    let best = -INF;
    let stand = 0;
    if (!inCheck) {
      stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      best = stand;
    }

    const moves = this.orderMoves(pos, pos.generate([], !inCheck), 0, ply);
    let legal = 0;
    for (const m of moves) {
      const flags = moveFlags(m);
      if (!inCheck && !(flags & F_PROMO)) {
        // Poda delta: nem capturando a peça dá para alcançar alpha
        const victim = flags & F_EP ? PAWN : pieceType(pos.board[moveTo(m)]);
        if (stand + PIECE_VALUE[victim] + 200 < alpha) continue;
      }
      if (!pos.make(m)) continue;
      legal++;
      const score = -this.qsearch(pos, -beta, -alpha, ply + 1);
      pos.unmake();
      if (score > best) {
        best = score;
        if (score > alpha) {
          alpha = score;
          this.updatePv(ply, m);
          if (score >= beta) break;
        }
      }
    }
    if (inCheck && legal === 0) return -MATE + ply;
    return best;
  }
}
