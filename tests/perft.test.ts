import { Chess } from 'chess.js';
import { Position, perft, moveToUci, START_FEN } from '../src/core/board';

// Valores de referência públicos (chessprogramming wiki, "Perft Results")
const CASES: Array<{ name: string; fen: string; counts: number[] }> = [
  { name: 'inicial', fen: START_FEN, counts: [20, 400, 8902, 197281, 4865609] },
  {
    name: 'kiwipete',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    counts: [48, 2039, 97862, 4085603],
  },
  { name: 'posicao 3', fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', counts: [14, 191, 2812, 43238, 674624] },
  {
    name: 'posicao 4',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    counts: [6, 264, 9467, 422333],
  },
  {
    name: 'posicao 4 espelhada',
    fen: 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1',
    counts: [6, 264, 9467, 422333],
  },
  {
    name: 'posicao 5',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    counts: [44, 1486, 62379, 2103487],
  },
  {
    name: 'posicao 6',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    counts: [46, 2079, 89890, 3894594],
  },
];

describe('perft contra valores de referência', () => {
  for (const c of CASES) {
    c.counts.forEach((expected, i) => {
      const depth = i + 1;
      it(`${c.name} profundidade ${depth} = ${expected}`, () => {
        const pos = new Position(c.fen);
        const before = pos.fen();
        expect(perft(pos, depth)).toBe(expected);
        // make/unmake devolve exatamente a mesma posição
        expect(pos.fen()).toBe(before);
      });
    });
  }
});

describe('comparação com chess.js em partidas aleatórias', () => {
  function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  it('mesmos lances legais e mesmo estado em 80 partidas aleatórias', () => {
    const rand = rng(42);
    let positions = 0;
    for (let g = 0; g < 80; g++) {
      const chess = new Chess();
      const pos = new Position(START_FEN);
      for (let ply = 0; ply < 300; ply++) {
        const ours = pos.legalMoves().map(moveToUci).sort();
        const theirs = chess.moves({ verbose: true }).map((m) => m.lan).sort();
        if (ours.join(',') !== theirs.join(',')) {
          throw new Error(`Divergência em ${chess.fen()}\nnosso: ${ours}\nchess.js: ${theirs}`);
        }
        expect(pos.inCheck()).toBe(chess.inCheck());
        positions++;
        if (ours.length === 0 || chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) {
          expect(pos.isInsufficientMaterial()).toBe(chess.isInsufficientMaterial());
          break;
        }
        expect(pos.isInsufficientMaterial()).toBe(false);
        const uci = ours[Math.floor(rand() * ours.length)];
        pos.playUci([uci]);
        chess.move(uci);
        // Tabuleiro, vez, roque e contadores iguais (en passant comparado só quando há captura possível)
        const a = pos.fen().split(' ');
        const b = chess.fen().split(' ');
        expect(a.slice(0, 3).concat(a.slice(4))).toEqual(b.slice(0, 3).concat(b.slice(4)));
      }
    }
    expect(positions).toBeGreaterThan(5000);
  }, 300000);
});

describe('hash e repetição', () => {
  it('hash incremental igual ao hash recalculado', () => {
    const pos = new Position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    for (const m of pos.legalMoves()) {
      pos.make(m);
      const lo = pos.hashLo;
      const hi = pos.hashHi;
      pos.computeHash();
      expect([pos.hashLo, pos.hashHi]).toEqual([lo, hi]);
      pos.unmake();
    }
  });

  it('detecta repetição de posição', () => {
    const pos = new Position();
    pos.playUci(['g1f3', 'g8f6', 'f3g1', 'f6g8']);
    expect(pos.isRepetition()).toBe(true);
  });
});
