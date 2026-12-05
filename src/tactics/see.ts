/**
 * Troca estática (SEE): quanto quem joga ganha ao capturar numa casa, se os dois lados
 * continuam trocando com a peça de menor valor e podem parar quando quiserem.
 * Usa lances legais (respeita cravadas absolutas e raios-x por make/unmake).
 */
import { Position, Color, KING, pieceType, pieceColor, moveTo, moveFrom, moveFlags, F_EP, sqName } from '../core/board';
import { PIECE_VALUE } from '../engine/eval';

/** Melhor ganho (>= 0) de quem joga capturando em `sq`. */
function seeSquare(pos: Position, sq: number, depth: number): number {
  if (depth > 12) return 0;
  const victim = pos.board[sq];
  if (!victim) return 0;
  let best = 0;
  let bestVal = Infinity;
  for (const m of pos.generate([], true)) {
    if (moveTo(m) !== sq || moveFlags(m) & F_EP) continue;
    const v = PIECE_VALUE[pieceType(pos.board[moveFrom(m)])];
    if (v >= bestVal) continue;
    if (!pos.make(m)) continue;
    pos.unmake();
    best = m;
    bestVal = v;
  }
  if (!best) return 0;
  const gain = PIECE_VALUE[pieceType(victim)];
  pos.make(best);
  const r = gain - seeSquare(pos, sq, depth + 1);
  pos.unmake();
  return Math.max(0, r);
}

/** Ganho da captura `m` (pode ser negativo). */
export function seeMove(pos: Position, m: number): number {
  const to = moveTo(m);
  const victim = moveFlags(m) & F_EP ? 1 : pieceType(pos.board[to]);
  if (!victim) return 0;
  const gain = PIECE_VALUE[victim];
  if (!pos.make(m)) return -Infinity;
  const r = gain - seeSquare(pos, to, 1);
  pos.unmake();
  return r;
}

/** Captura que ganha material só pela troca na casa (sem tática): "pegar peça solta". */
export function isWinningCapture(pos: Position, m: number, min = 100): boolean {
  return seeMove(pos, m) >= min;
}

/**
 * Peças (sem rei e sem peões) que o adversário pode ganhar agora numa troca.
 * Para as peças de quem joga, considera o adversário jogando (como se passasse a vez).
 */
export function hangingSquares(fen: string, min = 100): string[] {
  const pos = new Position(fen);
  const out: string[] = [];
  const scan = (victimColor: Color) => {
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = pos.board[s];
      if (!p || pieceColor(p) !== victimColor || pieceType(p) === KING || pieceType(p) === 1) continue;
      if (seeSquare(pos, s, 0) >= min) out.push(sqName(s));
    }
  };
  const side = pos.side;
  scan((side ^ 1) as Color); // peças do adversário de quem joga
  if (!pos.inCheck()) {
    pos.makeNull();
    scan(side);
    pos.unmakeNull();
  }
  return out;
}
