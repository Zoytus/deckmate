// Diagnóstico: o bot fraco enxerga um lance-armadilha (deixa garfo) e o analisador confirma?
import { it } from 'vitest';
import { Position, moveToUci } from '../src/core/board';
import { Searcher } from '../src/engine/search';
import { weakSearch, lastTeach } from '../src/engine/weak';
import { analyze } from '../src/tactics/analyze';

it('armadilha de garfo', () => {
  const fen = 'r3k3/2p4p/8/1N6/8/8/7P/4K3 b - - 0 1';
  const pos = new Position(fen);
  const s = new Searcher();
  const rows: string[] = [];
  for (const m of pos.legalMoves()) {
    const d2 = s.search(pos, { depth: 2, rootMoves: [m] }).score;
    const d3 = s.search(pos, { depth: 3, rootMoves: [m] }).score;
    const tac = analyze(fen, [moveToUci(m)], {}).attack;
    rows.push(`${moveToUci(m)} d2=${d2} d3=${d3} ${tac ? tac.themes.map((t) => t.id).join('+') + ' ' + tac.line.join(' ') : ''}`);
  }
  const r = weakSearch(s, pos, 'easy', () => 0, (u) => !!analyze(fen, [u], {}).attack);
  rows.push('escolhido ' + moveToUci(r.bestMove) + ' ' + JSON.stringify(lastTeach));
  (globalThis as unknown as { process: { stdout: { write(s: string): void } } }).process.stdout.write(rows.join('\n') + '\n');
});
