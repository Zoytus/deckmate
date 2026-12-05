import { Position, WHITE, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, pieceType, pieceColor, sqFile, sqRank } from '../core/board';

/** Valor das peças em centipeões. Índice = tipo de peça. */
export const PIECE_VALUE = [0, 100, 320, 330, 500, 900, 20000];

// Tabelas de posição vistas pelas brancas, linha 8 primeiro (índice = (7 - rank) * 8 + file).
// prettier-ignore
const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];
// prettier-ignore
const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];
// prettier-ignore
const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];
// prettier-ignore
const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0,
];
// prettier-ignore
const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20,
];
// prettier-ignore
const PST_KING_MID = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20,
];
// prettier-ignore
const PST_KING_END = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50,
];

const PST: number[][] = [[], PST_PAWN, PST_KNIGHT, PST_BISHOP, PST_ROOK, PST_QUEEN, PST_KING_MID];
const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0];
const MAX_PHASE = 24;

/** Avaliação estática em centipeões do ponto de vista de quem joga. */
export function evaluate(pos: Position): number {
  let mg = 0;
  let kingMid = 0;
  let kingEnd = 0;
  let phase = 0;
  const B = pos.board;
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = B[s];
    if (!p) continue;
    const t = pieceType(p);
    const c = pieceColor(p);
    const f = sqFile(s);
    const r = sqRank(s);
    const idx = c === WHITE ? (7 - r) * 8 + f : r * 8 + f;
    const sign = c === WHITE ? 1 : -1;
    phase += PHASE_WEIGHT[t];
    if (t === KING) {
      kingMid += sign * PST_KING_MID[idx];
      kingEnd += sign * PST_KING_END[idx];
    } else {
      mg += sign * (PIECE_VALUE[t] + PST[t][idx]);
    }
  }
  if (phase > MAX_PHASE) phase = MAX_PHASE;
  const king = Math.round((kingMid * phase + kingEnd * (MAX_PHASE - phase)) / MAX_PHASE);
  const score = mg + king;
  return pos.side === WHITE ? score : -score;
}

/** Material de cada lado (sem reis), em centipeões. */
export function material(pos: Position): [number, number] {
  const m: [number, number] = [0, 0];
  const B = pos.board;
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = B[s];
    if (!p) continue;
    const t = pieceType(p);
    if (t !== KING) m[pieceColor(p)] += PIECE_VALUE[t];
  }
  return m;
}

export { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING };
