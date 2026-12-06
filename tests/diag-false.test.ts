// Diagnóstico (fora da suíte normal): alarmes falsos em partidas contra o bot Médio.
// Cada carta de ataque que acende é conferida com uma busca mais funda do próprio motor (profundidade 8):
// o primeiro lance da carta precisa ganhar pelo menos meio peão a mais que a avaliação atual, ou dar mate.
import { it } from 'vitest';
import { Position, moveToUci } from '../src/core/board';
import { Searcher, MATE_BOUND } from '../src/engine/search';
import { evaluate } from '../src/engine/eval';
import { weakSearch } from '../src/engine/weak';
import { analyze, attackOnly, carryFrom } from '../src/tactics/analyze';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const out = (s: string) => (globalThis as unknown as { process: { stdout: { write(s: string): void } } }).process.stdout.write(s + '\n');

it('alarmes falsos contra o bot Médio', () => {
  let cards = 0, falses = 0, multi = 0;
  const lines: string[] = [];
  for (let g = 1; g <= 4; g++) {
    const s = new Searcher();
    const deep = new Searcher();
    const moves: string[] = [];
    let prev: ReturnType<typeof analyze> | undefined;
    let rnd = g * 31;
    const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
    for (let i = 0; i < 50; i++) {
      const pos = new Position(START);
      pos.playUci(moves);
      if (!pos.legalMoves().length) break;
      const white = i % 2 === 0;
      let uci: string;
      if (white) {
        const a = analyze(START, moves, {}, prev ? carryFrom(prev) : undefined);
        prev = a;
        const reports = [a.attack, ...a.extra.filter((r) => r.side === 'attack')].filter((r): r is NonNullable<typeof r> => !!r);
        for (const r of reports) {
          cards++;
          if (r.themes.length > 1) multi++;
          const m = pos.legalMoves().find((x) => moveToUci(x) === r.line[0]);
          const d = m === undefined ? null : deep.search(pos, { depth: 8, timeMs: 6000, rootMoves: [m] });
          const ok = !!d && (d.score > MATE_BOUND || d.score >= evaluate(pos) + 50);
          if (!ok) { falses++; lines.push(`FALSO g${g} ${pos.fen()} ${r.themes.map((t) => t.id).join('+')} ${r.line.join(' ')} prof8=${d?.score} aval=${evaluate(pos)}`); }
        }
        uci = a.attack?.line[0] ?? moveToUci(s.search(pos, { depth: 2, timeMs: 800 }).bestMove);
      } else {
        prev = analyze(START, moves, {}, prev ? carryFrom(prev) : undefined);
        uci = moveToUci(weakSearch(s, pos, 'medium', rand, (u) => !!attackOnly(START, [...moves, u]), performance.now() + 2200).bestMove);
      }
      moves.push(uci);
    }
  }
  out(`RESULT cartas=${cards} falsos=${falses} linhasComVariosTemas=${multi}`);
  out(lines.join('\n'));
}, 3_600_000);
