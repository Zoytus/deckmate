import { Chess, type Move, type Square } from 'chess.js';

export type Side = 'w' | 'b';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'fifty-moves'
  | 'insufficient'
  | 'timeout'
  | 'resign'
  | 'agreement';

export interface GameStatus {
  over: boolean;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  reason: EndReason | null;
  /** Texto curto em português para a interface. */
  text: string;
}

export interface MoveRecord {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: Side;
  piece: string;
  captured?: string;
  promotion?: string;
  check: boolean;
  castle: boolean;
  enPassant: boolean;
  fenAfter: string;
}

const REASON_TEXT: Record<EndReason, string> = {
  checkmate: 'Xeque-mate',
  stalemate: 'Afogamento',
  threefold: 'Repetição tripla',
  'fifty-moves': 'Regra dos 50 lances',
  insufficient: 'Material insuficiente',
  timeout: 'Tempo esgotado',
  resign: 'Abandono',
  agreement: 'Empate combinado',
};

/**
 * Partida com regras FIDE (via chess.js): roque, en passant, promoção, mate, afogamento,
 * repetição tripla, 50 lances e material insuficiente. FEN e PGN.
 */
export class Game {
  private chess: Chess;
  private startFen: string;
  private forced: { result: GameStatus['result']; reason: EndReason } | null = null;

  constructor(fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.startFen = this.chess.fen();
  }

  static fromPgn(pgn: string): Game {
    const g = new Game();
    g.chess.loadPgn(pgn);
    const hist = g.chess.history({ verbose: true });
    g.startFen = hist.length ? hist[0].before : g.chess.fen();
    return g;
  }

  fen(): string {
    return this.chess.fen();
  }

  initialFen(): string {
    return this.startFen;
  }

  turn(): Side {
    return this.chess.turn();
  }

  inCheck(): boolean {
    return this.chess.inCheck();
  }

  /** Lances legais (opcionalmente só de uma casa). */
  legalMoves(from?: Square): Move[] {
    if (this.forced) return [];
    return from ? this.chess.moves({ verbose: true, square: from }) : this.chess.moves({ verbose: true });
  }

  /** O lance de `from` para `to` é uma promoção? (útil para abrir o seletor de peça) */
  isPromotion(from: Square, to: Square): boolean {
    return this.legalMoves(from).some((m) => m.to === to && m.isPromotion());
  }

  /** Tenta jogar um lance. Retorna null se for ilegal ou se a partida acabou. */
  move(from: Square, to: Square, promotion: PromotionPiece = 'q'): MoveRecord | null {
    if (this.status().over) return null;
    const candidates = this.legalMoves(from).filter((m) => m.to === to);
    if (candidates.length === 0) return null;
    const needsPromo = candidates.some((m) => m.isPromotion());
    try {
      const m = this.chess.move(needsPromo ? { from, to, promotion } : { from, to });
      return toRecord(m);
    } catch {
      return null;
    }
  }

  /** Joga a partir de notação UCI (e2e4, e7e8q). */
  moveUci(uci: string): MoveRecord | null {
    return this.move(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, (uci[4] as PromotionPiece) || 'q');
  }

  /** Joga a partir de SAN (Nf3, exd5, O-O, e8=Q). */
  moveSan(san: string): MoveRecord | null {
    if (this.status().over) return null;
    try {
      return toRecord(this.chess.move(san));
    } catch {
      return null;
    }
  }

  undo(): boolean {
    this.forced = null;
    return this.chess.undo() !== null;
  }

  history(): MoveRecord[] {
    return this.chess.history({ verbose: true }).map(toRecord);
  }

  /** Lances em UCI desde a posição inicial (para o motor reconstruir a história e as repetições). */
  uciHistory(): string[] {
    return this.chess.history({ verbose: true }).map((m) => m.lan);
  }

  pgn(): string {
    this.chess.setHeader('Result', this.status().result);
    return this.chess.pgn();
  }

  setHeader(key: string, value: string): void {
    this.chess.setHeader(key, value);
  }

  /** Encerra a partida por motivo externo (tempo, abandono, acordo). */
  end(reason: 'timeout' | 'resign' | 'agreement', loser?: Side): void {
    let result: GameStatus['result'] = '1/2-1/2';
    if (reason !== 'agreement') {
      if (!loser) throw new Error('Informe quem perdeu');
      // Tempo esgotado contra material insuficiente do adversário é empate (FIDE 6.9)
      if (reason === 'timeout' && !canMate(this.fen(), loser === 'w' ? 'b' : 'w')) result = '1/2-1/2';
      else result = loser === 'w' ? '0-1' : '1-0';
    }
    this.forced = { result, reason };
  }

  status(): GameStatus {
    if (this.forced) {
      const { result, reason } = this.forced;
      return { over: true, result, reason, text: REASON_TEXT[reason] };
    }
    const c = this.chess;
    const mk = (result: GameStatus['result'], reason: EndReason): GameStatus => ({
      over: true, result, reason, text: REASON_TEXT[reason],
    });
    if (c.isCheckmate()) return mk(c.turn() === 'w' ? '0-1' : '1-0', 'checkmate');
    if (c.isStalemate()) return mk('1/2-1/2', 'stalemate');
    if (c.isInsufficientMaterial()) return mk('1/2-1/2', 'insufficient');
    if (c.isThreefoldRepetition()) return mk('1/2-1/2', 'threefold');
    if (c.isDrawByFiftyMoves()) return mk('1/2-1/2', 'fifty-moves');
    return { over: false, result: '*', reason: null, text: c.inCheck() ? 'Xeque' : '' };
  }
}

function toRecord(m: Move): MoveRecord {
  return {
    san: m.san,
    uci: m.lan,
    from: m.from,
    to: m.to,
    color: m.color,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion,
    check: m.san.includes('+') || m.san.includes('#'),
    castle: m.isKingsideCastle() || m.isQueensideCastle(),
    enPassant: m.isEnPassant(),
    fenAfter: m.after,
  };
}

/**
 * O lado `side` consegue dar mate por alguma sequência legal (FIDE 6.9, tempo esgotado)?
 * - Peão, torre ou dama: sim.
 * - Só rei: não.
 * - Só um cavalo: sim se o adversário tiver qualquer peça além do rei (ela pode bloquear a fuga).
 * - Só bispos de uma mesma cor de casa: sim se o adversário tiver peão, cavalo, torre, dama
 *   ou bispo na outra cor (algo que ocupe as casas que o bispo não cobre).
 * - Duas ou mais peças menores (fora o caso acima): sim.
 */
export function canMate(fen: string, side: Side): boolean {
  const rows = fen.split(' ')[0].split('/');
  const own: Array<{ t: string; light: boolean }> = [];
  const opp: Array<{ t: string; light: boolean }> = [];
  rows.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) { file += Number(ch); continue; }
      const isWhite = ch === ch.toUpperCase();
      const t = ch.toLowerCase();
      if (t !== 'k') ((isWhite ? 'w' : 'b') === side ? own : opp).push({ t, light: (file + rank) % 2 === 1 });
      file++;
    }
  });
  if (own.some((p) => p.t === 'p' || p.t === 'r' || p.t === 'q')) return true;
  if (own.length === 0) return false;
  const knights = own.filter((p) => p.t === 'n').length;
  const bishops = own.filter((p) => p.t === 'b');
  if (knights === 1 && bishops.length === 0) return opp.length > 0;
  if (knights === 0) {
    const colour = bishops[0].light;
    if (bishops.every((b) => b.light === colour)) {
      return opp.some((p) => p.t !== 'b' || p.light !== colour);
    }
  }
  return true;
}
