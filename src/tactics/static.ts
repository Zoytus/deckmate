/**
 * Situações táticas que já existem no tabuleiro, sem precisar de ganho imediato de material:
 * cravada, espetada, garfo, bateria para ataque/xeque descoberto, xeque duplo, peça presa,
 * defensor único, defensor sobrecarregado, peão prestes a promover e corredor fraco.
 * Cada regra é estrita para não acender à toa (peões cravados no rei, por exemplo, não contam).
 */
import {
  Position, Color, PAWN, BISHOP, ROOK, QUEEN, KING,
  pieceType, pieceColor, sqName, sqRank, onBoard, KING_DIRS, moveFrom, moveTo, moveFlags, F_PROMO,
} from '../core/board';
import { VAL, isHanging, isInBadSpot, pinOf, between } from './analyze';
import type { TacticId } from './cards';

export interface StateHit {
  id: TacticId;
  /** Cor de quem se beneficia da situação. */
  color: 'w' | 'b';
  key: string;
  targets: string[];
}

const SQUARES: number[] = [];
for (let s = 0; s < 128; s++) if (!(s & 0x88)) SQUARES.push(s);

const colorName = (c: Color): 'w' | 'b' => (c === 0 ? 'w' : 'b');
const isSlider = (t: number) => t === BISHOP || t === ROOK || t === QUEEN;
const slides = (t: number, d: number) => {
  const diag = Math.abs(d) === 15 || Math.abs(d) === 17;
  return t === QUEEN || (diag ? t === BISHOP : t === ROOK);
};

/** Roda `fn` com `c` a jogar (passando a vez se preciso). Sem resultado se a posição não permitir. */
function asSide<T>(pos: Position, c: Color, fn: (p: Position) => T, fallback: T): T {
  if (pos.side === c) return fn(pos);
  if (pos.inCheck()) return fallback;
  pos.makeNull();
  try { return fn(pos); } finally { pos.unmakeNull(); }
}

/** Próxima peça a partir de `s` na direção `d` (exclusive). */
function nextPiece(pos: Position, s: number, d: number): number {
  let x = s + d;
  while (onBoard(x) && pos.board[x] === 0) x += d;
  return onBoard(x) ? x : -1;
}

function pins(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const p = pos.board[s];
    if (!p || pieceType(p) === KING || pieceType(p) === PAWN) continue; // peão cravado no rei não conta
    const pov = (pieceColor(p) ^ 1) as Color;
    const pin = pinOf(pos, s, pov);
    if (!pin) continue;
    // Se a peça cravada pode capturar quem crava sem perder material, não há cravada de verdade
    if (pos.attacksFrom(s).includes(pin.pinner) &&
      (VAL[pieceType(p)] <= VAL[pieceType(pos.board[pin.pinner])] || isHanging(pos, pin.pinner))) continue;
    // Cravada em peça que não é o rei, quando quem crava vale mais que a peça de trás e ela enxerga
    // quem crava pela mesma linha: sair da linha é um ataque descoberto sobre quem crava, não uma cravada.
    const bt = pieceType(pos.board[pin.behind]);
    if (bt !== KING && VAL[pieceType(pos.board[pin.pinner])] > VAL[bt]) {
      const dir = KING_DIRS.find((k) => nextPiece(pos, pin.behind, k) === s);
      if (dir !== undefined && isSlider(bt) && slides(bt, dir)) continue;
    }
    out.push({ id: 'pin', color: colorName(pov), key: sqName(s), targets: [sqName(pin.pinner), sqName(pin.behind)] });
  }
}

function skewers(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const a = pos.board[s];
    if (!a || !isSlider(pieceType(a))) continue;
    const c = pieceColor(a);
    for (const d of KING_DIRS) {
      if (!slides(pieceType(a), d)) continue;
      const f = nextPiece(pos, s, d);
      if (f < 0 || pieceColor(pos.board[f]) === c) continue;
      const b = nextPiece(pos, f, d);
      if (b < 0 || pieceColor(pos.board[b]) === c) continue;
      const ft = pieceType(pos.board[f]);
      const bt = pieceType(pos.board[b]);
      if (bt === KING || bt === PAWN) continue;
      const frontMustMove = ft === KING || (VAL[ft] > VAL[bt] && isInBadSpot(pos, f));
      if (!frontMustMove) continue;
      if (!(isHanging(pos, b) || VAL[bt] > VAL[pieceType(a)])) continue;
      // A peça da frente simplesmente captura quem espeta
      if (pos.attacksFrom(f).includes(s) && (ft === KING ? isHanging(pos, s) : (isHanging(pos, s) || VAL[pieceType(a)] >= VAL[ft]))) continue;
      out.push({ id: 'skewer', color: colorName(c), key: sqName(s), targets: [sqName(f), sqName(b)] });
    }
  }
}

function forks(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const a = pos.board[s];
    if (!a) continue;
    const c = pieceColor(a);
    const at = pieceType(a);
    if (pos.side !== c && isInBadSpot(pos, s)) continue; // o adversário a captura com vantagem
    const targets: number[] = [];
    for (const t of pos.attacksFrom(s)) {
      const v = pos.board[t];
      if (!v || pieceColor(v) === c) continue;
      const vt = pieceType(v);
      if (vt === PAWN) continue;
      if (vt === KING || VAL[vt] > VAL[at] || isHanging(pos, t)) targets.push(t);
    }
    if (targets.length < 2) continue;
    if (at === KING && targets.some((t) => !isHanging(pos, t))) continue;
    out.push({ id: 'fork', color: colorName(c), key: sqName(s), targets: targets.map(sqName) });
  }
}

function discovered(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const a = pos.board[s];
    if (!a || !isSlider(pieceType(a))) continue;
    const c = pieceColor(a);
    for (const d of KING_DIRS) {
      if (!slides(pieceType(a), d)) continue;
      const m = nextPiece(pos, s, d);
      if (m < 0 || pieceColor(pos.board[m]) !== c || pieceType(pos.board[m]) === KING) continue;
      const t = nextPiece(pos, m, d);
      if (t < 0 || pieceColor(pos.board[t]) === c) continue;
      const tt = pieceType(pos.board[t]);
      const check = tt === KING;
      if (!check && (tt === PAWN || !(VAL[tt] > VAL[pieceType(a)] || isHanging(pos, t)))) continue;
      // Bateria de mão dupla: o alvo enxerga quem está atrás pela mesma linha. Quando a peça da frente
      // sai, o alvo captura primeiro (é cravada do outro lado, não ataque descoberto).
      if (!check && slides(tt, d) && (VAL[pieceType(a)] >= VAL[tt] || isHanging(pos, s))) continue;
      const line = new Set([...between(s, t), t]);
      const canLeave = asSide(pos, c, (p) => p.legalMoves().some((mv) => moveFrom(mv) === m && !line.has(moveTo(mv))), false);
      if (!canLeave) continue;
      out.push({ id: check ? 'discoveredCheck' : 'discoveredAttack', color: colorName(c), key: sqName(m), targets: [sqName(s), sqName(t)] });
    }
  }
}

function doubleCheck(pos: Position, out: StateHit[]): void {
  if (!pos.inCheck()) return;
  const ch = pos.checkers();
  if (ch.length >= 2) out.push({ id: 'doubleCheck', color: colorName((pos.side ^ 1) as Color), key: sqName(pos.kings[pos.side]), targets: ch.map(sqName) });
}

function trapped(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const p = pos.board[s];
    if (!p || pieceType(p) === KING || pieceType(p) === PAWN) continue;
    const e = pieceColor(p);
    const c = (e ^ 1) as Color;
    // Em xeque a peça não pode sair por causa do xeque, não por estar presa
    if (pos.side === e && pos.inCheck()) continue;
    // Cravada não é peça presa: ela não sai por causa da cravada (já tem a carta Cravada)
    if (pinOf(pos, s, c)) continue;
    const cheap = pos.attackersOf(s, c).filter((x) => VAL[pieceType(pos.board[x])] < VAL[pieceType(p)]);
    if (!cheap.length) continue;
    const escape = asSide(pos, e, (q) => {
      for (const mv of q.legalMoves()) {
        if (moveFrom(mv) !== s) continue;
        const cap = q.board[moveTo(mv)];
        if (cap && VAL[pieceType(cap)] >= VAL[pieceType(p)]) return true;
        q.make(mv);
        const bad = isInBadSpot(q, moveTo(mv));
        q.unmake();
        if (!bad) return true;
      }
      return false;
    }, true);
    if (!escape) out.push({ id: 'trappedPiece', color: colorName(c), key: sqName(s), targets: cheap.map(sqName) });
  }
}

/** Peças atacadas que só se mantêm por causa de um único defensor. */
function soleDefenses(pos: Position): Array<{ x: number; d: number; c: Color }> {
  const res: Array<{ x: number; d: number; c: Color }> = [];
  for (const x of SQUARES) {
    const p = pos.board[x];
    if (!p || pieceType(p) === KING || pieceType(p) === PAWN) continue;
    const e = pieceColor(p);
    const c = (e ^ 1) as Color;
    const att = pos.attackersOf(x, c);
    if (!att.length) continue;
    if (att.some((a) => VAL[pieceType(pos.board[a])] < VAL[pieceType(p)])) continue; // já está perdida (casa vermelha)
    const def = pos.attackersOf(x, e);
    if (def.length !== 1 || pieceType(pos.board[def[0]]) === KING) continue;
    res.push({ x, d: def[0], c });
  }
  return res;
}

function defenders(pos: Position, out: StateHit[]): void {
  const sole = soleDefenses(pos);
  const byDef = new Map<number, typeof sole>();
  for (const r of sole) byDef.set(r.d, [...(byDef.get(r.d) ?? []), r]);
  for (const [d, list] of byDef) {
    const c = list[0].c;
    if (list.length >= 2) {
      // Defensor sobrecarregado: sozinho, segura duas peças atacadas
      out.push({ id: 'deflection', color: colorName(c), key: sqName(d), targets: list.map((r) => sqName(r.x)) });
      continue;
    }
    // Defensor único que pode ser capturado sem perder material
    const dv = VAL[pieceType(pos.board[d])];
    const hitters = pos.attackersOf(d, c).filter((a) => VAL[pieceType(pos.board[a])] <= dv || isHanging(pos, d));
    if (hitters.length) out.push({ id: 'removeDefender', color: colorName(c), key: sqName(d), targets: [sqName(list[0].x)] });
  }
}

function promotions(pos: Position, out: StateHit[]): void {
  for (const s of SQUARES) {
    const p = pos.board[s];
    if (!p || pieceType(p) !== PAWN) continue;
    const c = pieceColor(p);
    if (sqRank(s) !== (c === 0 ? 6 : 1)) continue;
    const e = (c ^ 1) as Color;
    const dests = asSide(pos, c, (q) => q.legalMoves().filter((mv) => moveFrom(mv) === s && moveFlags(mv) & F_PROMO).map(moveTo), [] as number[]);
    const ok = [...new Set(dests)].find((t) => !pos.attackersOf(t, e).length || pos.attackersOf(t, c).length > 0);
    if (ok !== undefined) out.push({ id: 'promotion', color: colorName(c), key: sqName(s), targets: [sqName(ok)] });
  }
}

function backRanks(pos: Position, out: StateHit[]): void {
  for (const e of [0, 1] as Color[]) {
    const k = pos.kings[e];
    const back = e === 0 ? 0 : 7;
    if (sqRank(k) !== back) continue;
    const c = (e ^ 1) as Color;
    const fwd = e === 0 ? 16 : -16;
    const flights = [k + fwd - 1, k + fwd, k + fwd + 1].filter((x) => onBoard(x) && Math.abs((x & 7) - (k & 7)) <= 1);
    const boxed = flights.every((x) => (pos.board[x] && pieceColor(pos.board[x]) === e) || pos.attackersOf(x, c).length > 0);
    if (!boxed) continue;
    const hit = asSide(pos, c, (q) => {
      for (const mv of q.legalMoves()) {
        const from = moveFrom(mv);
        const to = moveTo(mv);
        const t = pieceType(q.board[from]);
        if ((t !== ROOK && t !== QUEEN) || sqRank(to) !== back) continue;
        if (between(to, k).some((x) => q.board[x] !== 0 && x !== from)) continue;
        if (q.attackersOf(to, e).some((x) => x !== k)) continue; // a casa de entrada está defendida
        const adjacent = Math.abs((to & 7) - (k & 7)) <= 1;
        if (adjacent && q.attackersOf(to, c).length < 2) continue; // o rei captura
        return [from, to];
      }
      return null;
    }, null as number[] | null);
    if (hit) out.push({ id: 'backRankMate', color: colorName(c), key: sqName(k), targets: hit.map(sqName) });
  }
}

/** Todas as situações táticas presentes na posição. */
export function staticThemes(fen: string): StateHit[] {
  const pos = new Position(fen);
  const out: StateHit[] = [];
  doubleCheck(pos, out);
  backRanks(pos, out);
  forks(pos, out);
  pins(pos, out);
  skewers(pos, out);
  discovered(pos, out);
  trapped(pos, out);
  defenders(pos, out);
  promotions(pos, out);
  // Uma situação por (tema, lado, casa-chave)
  const seen = new Set<string>();
  return out.filter((h) => {
    const k = h.id + h.color + h.key;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
