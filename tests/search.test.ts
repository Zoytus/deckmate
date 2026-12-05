import { Position, moveToUci } from '../src/core/board';
import { Searcher } from '../src/engine/search';
import { evaluate } from '../src/engine/eval';

function best(fen: string, depth: number) {
  const pos = new Position(fen);
  const before = pos.fen();
  const r = new Searcher().search(pos, { depth });
  expect(pos.fen()).toBe(before); // a busca não altera a posição
  return { ...r, uci: moveToUci(r.bestMove), pvUci: r.pv.map(moveToUci) };
}

describe('avaliação', () => {
  it('posição inicial é equilibrada', () => {
    expect(evaluate(new Position())).toBe(0);
  });
  it('simétrica para brancas e pretas', () => {
    const w = evaluate(new Position('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1'));
    const b = evaluate(new Position('3rk3/8/8/8/3Q4/8/8/4K3 b - - 0 1'));
    expect(w).toBe(b);
  });
});

describe('busca', () => {
  it('acha mate em 1', () => {
    const r = best('k7/8/1K6/8/8/8/8/7R w - - 0 1', 4);
    expect(r.uci).toBe('h1h8');
    expect(r.mateIn).toBe(1);
  });

  it('acha mate em 2', () => {
    const r = best('k7/8/2K5/8/8/8/8/7R w - - 0 1', 6);
    expect(r.mateIn).toBe(2);
  });

  it('reconhece que está levando mate', () => {
    const r = best('k7/8/1K6/8/8/8/8/7R b - - 0 1', 4);
    expect(r.mateIn).toBe(-1);
  });

  it('captura peça pendurada', () => {
    expect(best('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 4).uci).toBe('d1d5');
  });

  it('captura peça pendurada com as pretas', () => {
    expect(best('3rk3/8/8/8/3Q4/8/8/4K3 b - - 0 1', 4).uci).toBe('d8d4');
  });

  it('não toma peão defendido com a dama', () => {
    const r = best('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 4);
    expect(r.uci).not.toBe('d1d5');
  });

  it('acha o garfo de cavalo e a variante mostra o ganho', () => {
    // Com um peão branco extra (sem ele, rei e cavalo contra rei é empate por material insuficiente)
    const r = best('r3k3/8/8/1N6/8/8/4P3/4K3 w - - 0 1', 4);
    expect(r.uci).toBe('b5c7');
    expect(r.pvUci[2]).toBe('c7a8');
    expect(r.score).toBeGreaterThan(300);
  });

  it('afogamento vale zero', () => {
    const r = best('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1', 3);
    expect(r.bestMove).toBe(0);
    expect(r.score).toBe(0);
  });

  it('respeita limite de tempo', () => {
    const pos = new Position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    const t0 = performance.now();
    const r = new Searcher().search(pos, { depth: 30, timeMs: 300 });
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(1000);
    expect(r.bestMove).not.toBe(0);
    console.log(`kiwipete: profundidade ${r.depth}, ${r.nodes} nós em ${dt.toFixed(0)} ms (${Math.round(r.nodes / dt)} mil nós/s)`);
  });
});
