/**
 * Núcleo de regras rápido em 0x88, usado pelo motor de busca e pela detecção de táticas.
 * A camada de partida (src/game) usa chess.js; este núcleo é validado por perft contra
 * valores de referência e contra o próprio chess.js.
 */

export type Color = 0 | 1;
export const WHITE: Color = 0;
export const BLACK: Color = 1;

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const pieceType = (p: number): number => p & 7;
export const pieceColor = (p: number): Color => (p >> 3) as Color;
export const makePiece = (c: Color, t: number): number => (c << 3) | t;

export const sqFile = (s: number): number => s & 7;
export const sqRank = (s: number): number => s >> 4;
export const toSq = (file: number, rank: number): number => rank * 16 + file;
export const onBoard = (s: number): boolean => (s & 0x88) === 0;
export const sqName = (s: number): string => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export function parseSq(name: string): number {
  const f = name.charCodeAt(0) - 97;
  const r = name.charCodeAt(1) - 49;
  if (f < 0 || f > 7 || r < 0 || r > 7 || name.length !== 2) return -1;
  return toSq(f, r);
}

// Codificação de lance em inteiro: from(7) | to(7) | promo(3) | flags(5)
export const F_CAPTURE = 1;
export const F_EP = 2;
export const F_CASTLE = 4;
export const F_DOUBLE = 8;
export const F_PROMO = 16;

export const encodeMove = (from: number, to: number, promo: number, flags: number): number =>
  from | (to << 7) | (promo << 14) | (flags << 17);
export const moveFrom = (m: number): number => m & 0x7f;
export const moveTo = (m: number): number => (m >> 7) & 0x7f;
export const movePromo = (m: number): number => (m >> 14) & 7;
export const moveFlags = (m: number): number => (m >> 17) & 0x1f;

const PROMO_CHARS = ['', '', 'n', 'b', 'r', 'q'];
export function moveToUci(m: number): string {
  const p = movePromo(m);
  return sqName(moveFrom(m)) + sqName(moveTo(m)) + (p ? PROMO_CHARS[p] : '');
}

export const KNIGHT_DIRS = [33, 31, 18, 14, -33, -31, -18, -14];
export const KING_DIRS = [1, -1, 16, -16, 17, 15, -17, -15];
export const BISHOP_DIRS = [17, 15, -17, -15];
export const ROOK_DIRS = [1, -1, 16, -16];

// Direitos de roque
export const WK = 1;
export const WQ = 2;
export const BK = 4;
export const BQ = 8;

const CASTLE_MASK = new Int32Array(128).fill(15);
CASTLE_MASK[0x04] = 15 & ~(WK | WQ); // e1
CASTLE_MASK[0x00] = 15 & ~WQ; // a1
CASTLE_MASK[0x07] = 15 & ~WK; // h1
CASTLE_MASK[0x74] = 15 & ~(BK | BQ); // e8
CASTLE_MASK[0x70] = 15 & ~BQ; // a8
CASTLE_MASK[0x77] = 15 & ~BK; // h8

// Zobrist com duas metades de 32 bits
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
}
const rnd = mulberry32(0x5eed1234);
const Z_PIECE_LO = new Int32Array(16 * 128);
const Z_PIECE_HI = new Int32Array(16 * 128);
for (let i = 0; i < 16 * 128; i++) {
  Z_PIECE_LO[i] = rnd();
  Z_PIECE_HI[i] = rnd();
}
const Z_CASTLE_LO = new Int32Array(16);
const Z_CASTLE_HI = new Int32Array(16);
for (let i = 0; i < 16; i++) {
  Z_CASTLE_LO[i] = rnd();
  Z_CASTLE_HI[i] = rnd();
}
const Z_EP_LO = new Int32Array(8);
const Z_EP_HI = new Int32Array(8);
for (let i = 0; i < 8; i++) {
  Z_EP_LO[i] = rnd();
  Z_EP_HI[i] = rnd();
}
const Z_SIDE_LO = rnd();
const Z_SIDE_HI = rnd();

interface Undo {
  move: number;
  captured: number;
  castling: number;
  ep: number;
  halfmove: number;
  hashLo: number;
  hashHi: number;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FEN_PIECES: Record<string, number> = {
  P: makePiece(WHITE, PAWN), N: makePiece(WHITE, KNIGHT), B: makePiece(WHITE, BISHOP),
  R: makePiece(WHITE, ROOK), Q: makePiece(WHITE, QUEEN), K: makePiece(WHITE, KING),
  p: makePiece(BLACK, PAWN), n: makePiece(BLACK, KNIGHT), b: makePiece(BLACK, BISHOP),
  r: makePiece(BLACK, ROOK), q: makePiece(BLACK, QUEEN), k: makePiece(BLACK, KING),
};
const PIECE_CHARS = ' PNBRQK  pnbrqk';

export class Position {
  board = new Int8Array(128);
  side: Color = WHITE;
  castling = 0;
  ep = -1;
  halfmove = 0;
  fullmove = 1;
  kings = new Int32Array(2);
  hashLo = 0;
  hashHi = 0;
  private stack: Undo[] = [];

  constructor(fen: string = START_FEN) {
    this.setFen(fen);
  }

  clone(): Position {
    const p = new Position(this.fen());
    return p;
  }

  setFen(fen: string): void {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error('FEN inválido: ' + fen);
    this.board.fill(0);
    this.kings[0] = this.kings[1] = -1;
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN inválido (linhas): ' + fen);
    for (let i = 0; i < 8; i++) {
      const rank = 7 - i;
      let file = 0;
      for (const ch of rows[i]) {
        if (ch >= '1' && ch <= '8') {
          file += ch.charCodeAt(0) - 48;
        } else {
          const p = FEN_PIECES[ch];
          if (p === undefined || file > 7) throw new Error('FEN inválido (peça): ' + fen);
          const s = toSq(file, rank);
          this.board[s] = p;
          if (pieceType(p) === KING) this.kings[pieceColor(p)] = s;
          file++;
        }
      }
      if (file !== 8) throw new Error('FEN inválido (colunas): ' + fen);
    }
    if (this.kings[0] < 0 || this.kings[1] < 0) throw new Error('FEN sem rei: ' + fen);
    this.side = parts[1] === 'b' ? BLACK : WHITE;
    this.castling = 0;
    if (parts[2] !== '-') {
      for (const ch of parts[2]) {
        if (ch === 'K') this.castling |= WK;
        else if (ch === 'Q') this.castling |= WQ;
        else if (ch === 'k') this.castling |= BK;
        else if (ch === 'q') this.castling |= BQ;
      }
    }
    // Remove direitos inconsistentes com a posição
    const B = this.board;
    if (B[0x04] !== makePiece(WHITE, KING)) this.castling &= ~(WK | WQ);
    if (B[0x07] !== makePiece(WHITE, ROOK)) this.castling &= ~WK;
    if (B[0x00] !== makePiece(WHITE, ROOK)) this.castling &= ~WQ;
    if (B[0x74] !== makePiece(BLACK, KING)) this.castling &= ~(BK | BQ);
    if (B[0x77] !== makePiece(BLACK, ROOK)) this.castling &= ~BK;
    if (B[0x70] !== makePiece(BLACK, ROOK)) this.castling &= ~BQ;

    this.ep = -1;
    if (parts[3] !== '-') {
      const s = parseSq(parts[3]);
      if (s >= 0 && this.epCapturePossible(s)) this.ep = s;
    }
    this.halfmove = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
    this.fullmove = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
    this.stack = [];
    this.computeHash();
  }

  /** Só registra casa de en passant quando há peão inimigo ao lado (convenção Polyglot). */
  private epCapturePossible(epSq: number): boolean {
    // epSq é a casa atravessada; o peão que andou duas casas está à frente dela
    const pawnSq = this.side === WHITE ? epSq - 16 : epSq + 16;
    const capturer = makePiece(this.side, PAWN);
    for (const d of [-1, 1]) {
      const s = pawnSq + d;
      if (onBoard(s) && this.board[s] === capturer) return true;
    }
    return false;
  }

  fen(): string {
    let out = '';
    for (let rank = 7; rank >= 0; rank--) {
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const p = this.board[toSq(file, rank)];
        if (p === 0) {
          empty++;
        } else {
          if (empty) { out += empty; empty = 0; }
          out += PIECE_CHARS[p];
        }
      }
      if (empty) out += empty;
      if (rank > 0) out += '/';
    }
    let c = '';
    if (this.castling & WK) c += 'K';
    if (this.castling & WQ) c += 'Q';
    if (this.castling & BK) c += 'k';
    if (this.castling & BQ) c += 'q';
    return `${out} ${this.side === WHITE ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.halfmove} ${this.fullmove}`;
  }

  computeHash(): void {
    let lo = 0;
    let hi = 0;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = this.board[s];
      if (p) {
        lo ^= Z_PIECE_LO[p * 128 + s];
        hi ^= Z_PIECE_HI[p * 128 + s];
      }
    }
    lo ^= Z_CASTLE_LO[this.castling];
    hi ^= Z_CASTLE_HI[this.castling];
    if (this.ep >= 0) {
      lo ^= Z_EP_LO[this.ep & 7];
      hi ^= Z_EP_HI[this.ep & 7];
    }
    if (this.side === BLACK) {
      lo ^= Z_SIDE_LO;
      hi ^= Z_SIDE_HI;
    }
    this.hashLo = lo;
    this.hashHi = hi;
  }

  /** A casa s é atacada por alguma peça da cor `by`? */
  attacked(s: number, by: Color): boolean {
    const B = this.board;
    if (by === WHITE) {
      const wp = makePiece(WHITE, PAWN);
      if (onBoard(s - 15) && B[s - 15] === wp) return true;
      if (onBoard(s - 17) && B[s - 17] === wp) return true;
    } else {
      const bp = makePiece(BLACK, PAWN);
      if (onBoard(s + 15) && B[s + 15] === bp) return true;
      if (onBoard(s + 17) && B[s + 17] === bp) return true;
    }
    const n = makePiece(by, KNIGHT);
    for (let i = 0; i < 8; i++) {
      const t = s + KNIGHT_DIRS[i];
      if (onBoard(t) && B[t] === n) return true;
    }
    const k = makePiece(by, KING);
    for (let i = 0; i < 8; i++) {
      const t = s + KING_DIRS[i];
      if (onBoard(t) && B[t] === k) return true;
    }
    const b = makePiece(by, BISHOP);
    const r = makePiece(by, ROOK);
    const q = makePiece(by, QUEEN);
    for (let i = 0; i < 4; i++) {
      const d = BISHOP_DIRS[i];
      let t = s + d;
      while (onBoard(t)) {
        const p = B[t];
        if (p) {
          if (p === b || p === q) return true;
          break;
        }
        t += d;
      }
    }
    for (let i = 0; i < 4; i++) {
      const d = ROOK_DIRS[i];
      let t = s + d;
      while (onBoard(t)) {
        const p = B[t];
        if (p) {
          if (p === r || p === q) return true;
          break;
        }
        t += d;
      }
    }
    return false;
  }

  inCheck(c: Color = this.side): boolean {
    return this.attacked(this.kings[c], (c ^ 1) as Color);
  }

  /** Casas atacadas pela peça em s (peão: só diagonais de captura; deslizantes param na primeira peça, inclusive). */
  attacksFrom(s: number): number[] {
    const out: number[] = [];
    const p = this.board[s];
    if (!p) return out;
    const t = pieceType(p);
    if (t === PAWN) {
      const d = pieceColor(p) === WHITE ? 16 : -16;
      if (onBoard(s + d - 1)) out.push(s + d - 1);
      if (onBoard(s + d + 1)) out.push(s + d + 1);
    } else if (t === KNIGHT || t === KING) {
      const dirs = t === KNIGHT ? KNIGHT_DIRS : KING_DIRS;
      for (const d of dirs) if (onBoard(s + d)) out.push(s + d);
    } else {
      const dirs = t === BISHOP ? BISHOP_DIRS : t === ROOK ? ROOK_DIRS : KING_DIRS;
      for (const d of dirs) {
        let x = s + d;
        while (onBoard(x)) {
          out.push(x);
          if (this.board[x]) break;
          x += d;
        }
      }
    }
    return out;
  }

  /** Casas das peças da cor `by` que atacam (ou defendem) a casa s. */
  attackersOf(s: number, by: Color): number[] {
    const out: number[] = [];
    for (let x = 0; x < 128; x++) {
      if (x & 0x88) { x += 7; continue; }
      const p = this.board[x];
      if (p && pieceColor(p) === by && this.attacksFrom(x).includes(s)) out.push(x);
    }
    return out;
  }

  /** Peças que dão xeque no rei de quem joga. */
  checkers(): number[] {
    return this.attackersOf(this.kings[this.side], (this.side ^ 1) as Color);
  }

  /** Último lance feito e a peça capturada (0 se nenhuma). Lance nulo retorna move 0. */
  lastMove(): { move: number; captured: number } | null {
    const u = this.stack[this.stack.length - 1];
    return u ? { move: u.move, captured: u.captured } : null;
  }

  /** Lances pseudo-legais. capturesOnly inclui capturas e promoções. */
  generate(out: number[] = [], capturesOnly = false): number[] {
    const B = this.board;
    const us = this.side;
    const them = (us ^ 1) as Color;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = B[s];
      if (p === 0 || pieceColor(p) !== us) continue;
      const t = pieceType(p);
      if (t === PAWN) {
        const dir = us === WHITE ? 16 : -16;
        const startRank = us === WHITE ? 1 : 6;
        const promoRank = us === WHITE ? 7 : 0;
        const one = s + dir;
        if (onBoard(one) && B[one] === 0) {
          if (sqRank(one) === promoRank) {
            for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(encodeMove(s, one, pr, F_PROMO));
          } else if (!capturesOnly) {
            out.push(encodeMove(s, one, 0, 0));
            const two = one + dir;
            if (sqRank(s) === startRank && B[two] === 0) out.push(encodeMove(s, two, 0, F_DOUBLE));
          }
        }
        for (const cd of [dir - 1, dir + 1]) {
          const c = s + cd;
          if (!onBoard(c)) continue;
          const v = B[c];
          if (v !== 0 && pieceColor(v) === them) {
            if (sqRank(c) === promoRank) {
              for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(encodeMove(s, c, pr, F_PROMO | F_CAPTURE));
            } else {
              out.push(encodeMove(s, c, 0, F_CAPTURE));
            }
          } else if (c === this.ep) {
            out.push(encodeMove(s, c, 0, F_EP | F_CAPTURE));
          }
        }
      } else if (t === KNIGHT || t === KING) {
        const dirs = t === KNIGHT ? KNIGHT_DIRS : KING_DIRS;
        for (let i = 0; i < 8; i++) {
          const to = s + dirs[i];
          if (!onBoard(to)) continue;
          const v = B[to];
          if (v === 0) {
            if (!capturesOnly) out.push(encodeMove(s, to, 0, 0));
          } else if (pieceColor(v) === them) {
            out.push(encodeMove(s, to, 0, F_CAPTURE));
          }
        }
        if (t === KING && !capturesOnly) this.genCastles(s, out);
      } else {
        const dirs = t === BISHOP ? BISHOP_DIRS : t === ROOK ? ROOK_DIRS : KING_DIRS;
        for (let i = 0; i < dirs.length; i++) {
          const d = dirs[i];
          let to = s + d;
          while (onBoard(to)) {
            const v = B[to];
            if (v === 0) {
              if (!capturesOnly) out.push(encodeMove(s, to, 0, 0));
            } else {
              if (pieceColor(v) === them) out.push(encodeMove(s, to, 0, F_CAPTURE));
              break;
            }
            to += d;
          }
        }
      }
    }
    return out;
  }

  private genCastles(s: number, out: number[]): void {
    const B = this.board;
    if (this.side === WHITE) {
      if (s !== 0x04 || !(this.castling & (WK | WQ))) return;
      if (this.attacked(0x04, BLACK)) return;
      if (this.castling & WK && B[0x05] === 0 && B[0x06] === 0 &&
          !this.attacked(0x05, BLACK) && !this.attacked(0x06, BLACK)) {
        out.push(encodeMove(0x04, 0x06, 0, F_CASTLE));
      }
      if (this.castling & WQ && B[0x03] === 0 && B[0x02] === 0 && B[0x01] === 0 &&
          !this.attacked(0x03, BLACK) && !this.attacked(0x02, BLACK)) {
        out.push(encodeMove(0x04, 0x02, 0, F_CASTLE));
      }
    } else {
      if (s !== 0x74 || !(this.castling & (BK | BQ))) return;
      if (this.attacked(0x74, WHITE)) return;
      if (this.castling & BK && B[0x75] === 0 && B[0x76] === 0 &&
          !this.attacked(0x75, WHITE) && !this.attacked(0x76, WHITE)) {
        out.push(encodeMove(0x74, 0x76, 0, F_CASTLE));
      }
      if (this.castling & BQ && B[0x73] === 0 && B[0x72] === 0 && B[0x71] === 0 &&
          !this.attacked(0x73, WHITE) && !this.attacked(0x72, WHITE)) {
        out.push(encodeMove(0x74, 0x72, 0, F_CASTLE));
      }
    }
  }

  private xorPiece(p: number, s: number): void {
    this.hashLo ^= Z_PIECE_LO[p * 128 + s];
    this.hashHi ^= Z_PIECE_HI[p * 128 + s];
  }

  /** Executa um lance pseudo-legal. Retorna false (e desfaz) se deixar o próprio rei em xeque. */
  make(m: number): boolean {
    const B = this.board;
    const us = this.side;
    const them = (us ^ 1) as Color;
    const from = moveFrom(m);
    const to = moveTo(m);
    const flags = moveFlags(m);
    const piece = B[from];
    let captured = B[to];

    this.stack.push({
      move: m, captured: 0, castling: this.castling, ep: this.ep,
      halfmove: this.halfmove, hashLo: this.hashLo, hashHi: this.hashHi,
    });
    const undo = this.stack[this.stack.length - 1];

    if (this.ep >= 0) {
      this.hashLo ^= Z_EP_LO[this.ep & 7];
      this.hashHi ^= Z_EP_HI[this.ep & 7];
    }
    this.hashLo ^= Z_CASTLE_LO[this.castling];
    this.hashHi ^= Z_CASTLE_HI[this.castling];

    if (flags & F_EP) {
      const capSq = us === WHITE ? to - 16 : to + 16;
      captured = B[capSq];
      B[capSq] = 0;
      this.xorPiece(captured, capSq);
    } else if (captured) {
      this.xorPiece(captured, to);
    }
    undo.captured = captured;

    B[to] = piece;
    B[from] = 0;
    this.xorPiece(piece, from);
    this.xorPiece(piece, to);

    if (flags & F_PROMO) {
      const np = makePiece(us, movePromo(m));
      this.xorPiece(piece, to);
      this.xorPiece(np, to);
      B[to] = np;
    }

    if (flags & F_CASTLE) {
      let rf = -1;
      let rt = -1;
      if (to === 0x06) { rf = 0x07; rt = 0x05; }
      else if (to === 0x02) { rf = 0x00; rt = 0x03; }
      else if (to === 0x76) { rf = 0x77; rt = 0x75; }
      else if (to === 0x72) { rf = 0x70; rt = 0x73; }
      const rook = B[rf];
      B[rt] = rook;
      B[rf] = 0;
      this.xorPiece(rook, rf);
      this.xorPiece(rook, rt);
    }

    if (pieceType(piece) === KING) this.kings[us] = to;

    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.hashLo ^= Z_CASTLE_LO[this.castling];
    this.hashHi ^= Z_CASTLE_HI[this.castling];

    this.ep = -1;
    if (flags & F_DOUBLE) {
      const enemyPawn = makePiece(them, PAWN);
      if ((onBoard(to - 1) && B[to - 1] === enemyPawn) || (onBoard(to + 1) && B[to + 1] === enemyPawn)) {
        this.ep = (from + to) >> 1;
        this.hashLo ^= Z_EP_LO[this.ep & 7];
        this.hashHi ^= Z_EP_HI[this.ep & 7];
      }
    }

    if (pieceType(piece) === PAWN || captured) this.halfmove = 0;
    else this.halfmove++;
    if (us === BLACK) this.fullmove++;

    this.side = them;
    this.hashLo ^= Z_SIDE_LO;
    this.hashHi ^= Z_SIDE_HI;

    if (this.attacked(this.kings[us], them)) {
      this.unmake();
      return false;
    }
    return true;
  }

  unmake(): void {
    const u = this.stack.pop();
    if (!u) throw new Error('unmake sem lance');
    const B = this.board;
    const m = u.move;
    const from = moveFrom(m);
    const to = moveTo(m);
    const flags = moveFlags(m);
    this.side = (this.side ^ 1) as Color;
    const us = this.side;
    if (us === BLACK) this.fullmove--;

    let piece = B[to];
    if (flags & F_PROMO) piece = makePiece(us, PAWN);
    B[from] = piece;
    if (flags & F_EP) {
      B[to] = 0;
      B[us === WHITE ? to - 16 : to + 16] = u.captured;
    } else {
      B[to] = u.captured;
    }
    if (flags & F_CASTLE) {
      let rf = -1;
      let rt = -1;
      if (to === 0x06) { rf = 0x07; rt = 0x05; }
      else if (to === 0x02) { rf = 0x00; rt = 0x03; }
      else if (to === 0x76) { rf = 0x77; rt = 0x75; }
      else if (to === 0x72) { rf = 0x70; rt = 0x73; }
      B[rf] = B[rt];
      B[rt] = 0;
    }
    if (pieceType(piece) === KING) this.kings[us] = from;
    this.castling = u.castling;
    this.ep = u.ep;
    this.halfmove = u.halfmove;
    this.hashLo = u.hashLo;
    this.hashHi = u.hashHi;
  }

  /** Lance nulo (passa a vez), usado em análises de ameaça. Não usar com o lado em xeque. */
  makeNull(): void {
    this.stack.push({
      move: 0, captured: 0, castling: this.castling, ep: this.ep,
      halfmove: this.halfmove, hashLo: this.hashLo, hashHi: this.hashHi,
    });
    if (this.ep >= 0) {
      this.hashLo ^= Z_EP_LO[this.ep & 7];
      this.hashHi ^= Z_EP_HI[this.ep & 7];
    }
    this.ep = -1;
    this.side = (this.side ^ 1) as Color;
    this.hashLo ^= Z_SIDE_LO;
    this.hashHi ^= Z_SIDE_HI;
  }

  unmakeNull(): void {
    const u = this.stack.pop();
    if (!u) throw new Error('unmakeNull sem lance');
    this.side = (this.side ^ 1) as Color;
    this.ep = u.ep;
    this.hashLo = u.hashLo;
    this.hashHi = u.hashHi;
  }

  legalMoves(): number[] {
    const pseudo = this.generate();
    const legal: number[] = [];
    for (const m of pseudo) {
      if (this.make(m)) {
        legal.push(m);
        this.unmake();
      }
    }
    return legal;
  }

  hasLegalMove(): boolean {
    for (const m of this.generate()) {
      if (this.make(m)) {
        this.unmake();
        return true;
      }
    }
    return false;
  }

  /** Procura um lance legal a partir de notação UCI (ex.: e2e4, e7e8q). */
  parseUci(uci: string): number | null {
    for (const m of this.legalMoves()) if (moveToUci(m) === uci) return m;
    return null;
  }

  /** Aplica uma lista de lances UCI. Lança erro se algum for ilegal. */
  playUci(moves: string[]): void {
    for (const u of moves) {
      const m = this.parseUci(u);
      if (m === null) throw new Error(`Lance ilegal: ${u} em ${this.fen()}`);
      this.make(m);
    }
  }

  /** Posição repetida desde o último lance irreversível (pelo menos uma vez antes). */
  isRepetition(): boolean {
    const n = this.stack.length;
    const limit = Math.max(0, n - this.halfmove);
    for (let i = n - 2; i >= limit; i -= 2) {
      const u = this.stack[i];
      if (u.hashLo === this.hashLo && u.hashHi === this.hashHi) return true;
    }
    return false;
  }

  /** Material insuficiente para mate (casos que a FIDE considera empate imediato). */
  isInsufficientMaterial(): boolean {
    let minors = 0;
    const bishopsColor: number[] = [];
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = this.board[s];
      if (!p) continue;
      const t = pieceType(p);
      if (t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors++;
      if (t === BISHOP) bishopsColor.push((sqFile(s) + sqRank(s)) & 1);
    }
    if (minors <= 1) return true;
    // Só bispos, todos na mesma cor de casa
    return bishopsColor.length === minors && bishopsColor.every((c) => c === bishopsColor[0]);
  }

  get ply(): number {
    return this.stack.length;
  }
}

export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = pos.generate();
  let nodes = 0;
  for (const m of moves) {
    if (!pos.make(m)) continue;
    nodes += depth === 1 ? 1 : perft(pos, depth - 1);
    pos.unmake();
  }
  return nodes;
}

export function perftDivide(pos: Position, depth: number): Map<string, number> {
  const res = new Map<string, number>();
  for (const m of pos.generate()) {
    if (!pos.make(m)) continue;
    res.set(moveToUci(m), depth <= 1 ? 1 : perft(pos, depth - 1));
    pos.unmake();
  }
  return res;
}
