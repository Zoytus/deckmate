import { analyze } from '../src/tactics/analyze';
import { Position, START_FEN, moveToUci } from '../src/core/board';
import { Searcher } from '../src/engine/search';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const CASES = [
  'a2a3 b7b6 h2h4 a7a5 b2b3 a5a4 b1c3 a4b3 g1f3 b3c2 d1c2 c8b7 d2d4 f7f5 c2f5 e7e6 f5h5 g7g6 h5e5 g8f6 c1f4 b6b5 e5c7 d8c7 f4c7 f8b4 a1c1 a8a3 e1d2 f6e4 d2e3 e8f7 c7e5 h8c8 e5b8 a3c3 c1c3 b7a8 f3e5 f7f6 c3c8 b4d2 e3d3',
  'a2a4 g8f6 f2f4 f6h5 a1a3 b7b5 e2e3 b5b4 a3b3 h5f6 b3b4 b8c6 b4c4 e7e5 g1f3',
  'a2a3 b7b6 h2h4 a7a5 b2b3 a5a4 b1c3 a4b3 g1f3 b3c2 d1c2 c8b7 d2d4 f7f5 c2f5 e7e6 f5h5 g7g6 h5e5 g8f6 c1f4 b6b5 e5c7 d8c7 f4c7 f8b4 a1c1',
  'g1f3 b8c6 h1g1 f7f6 f3d4 d7d5 d4c6 b7c6 b1c3 d8d6 g1h1 e7e5 d2d4 g8e7 c1g5 f6g5 e2e4 d5e4 f1c4 d6d8 e1d2 d8d4 d2c1 d4c4 d1h5 e7g6 h1e1 c8f5 c3e2 f8c5 h5g5 c5f2 e1d1 e8g8 e2g3',
  'g1f3 b8c6 h1g1 f7f6 f3d4 d7d5 d4c6 b7c6 b1c3 d8d6 g1h1 e7e5 d2d4 g8e7 c1g5 f6g5 e2e4 d5e4 f1c4 d6d8 e1d2 d8d4 d2c1 d4c4 d1h5 e7g6 h1e1 c8f5 c3e2 f8c5 h5g5 c5f2 e1d1 e8g8 e2g3 f2g3 g5g3 f8d8 d1d8 a8d8 g3f2 g6f4 b2b4 f4d3 c1d2',
];

describe.skipIf(env.DIAG !== '1')('determinismo', () => {
  it('mesma posição, mesmo resultado', () => {
    const moves = CASES[0].split(' ');
    const runs = [0, 1, 2].map(() => JSON.stringify(analyze(START_FEN, moves).attack?.line ?? null));
    // Agora analisando antes outra posição (como na auditoria)
    analyze(START_FEN, CASES[1].split(' '));
    runs.push(JSON.stringify(analyze(START_FEN, moves).attack?.line ?? null));
    const s1 = new Searcher();
    const p = new Position(START_FEN); p.playUci(moves);
    const r1 = s1.search(p, { depth: 6, maxNodes: 300000 });
    const r2 = new Searcher().search(p, { depth: 6, maxNodes: 300000 });
    console.log('runs', runs, 'searches', r1.score, r1.depth, r1.nodes, r2.score, r2.depth, r2.nodes);
  });
});

describe.skipIf(env.DIAG !== '1')('diagnóstico', () => {
  it('casos não confirmados', () => {
    for (const c of CASES) {
      const moves = c.split(' ');
      const pos = new Position(START_FEN);
      pos.playUci(moves);
      const a = analyze(START_FEN, moves);
      const d = analyze(START_FEN, moves, { maxDepth: 9, maxNodes: 2_000_000 });
      const s = new Searcher().search(pos, { depth: 9, maxNodes: 2_000_000 });
      console.log([
        pos.fen(),
        ' raso  ataque:', JSON.stringify(a.attack && { t: a.attack.themes.map((x) => x.id), l: a.attack.line, g: a.attack.gain, d: a.attack.depth }),
        ' raso  defesa:', JSON.stringify(a.defense && { t: a.defense.themes.map((x) => x.id), l: a.defense.line, g: a.defense.gain }),
        ' fundo ataque:', JSON.stringify(d.attack && { t: d.attack.themes.map((x) => x.id), l: d.attack.line, g: d.attack.gain, d: d.attack.depth }),
        ' fundo defesa:', JSON.stringify(d.defense && { t: d.defense.themes.map((x) => x.id), l: d.defense.line, g: d.defense.gain }),
        ` busca funda: prof ${s.depth} score ${s.score} mate ${s.mateIn} pv ${s.pv.map(moveToUci).join(' ')}`,
      ].join('\n'));
    }
  }, 600000);
});
