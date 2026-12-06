// Posição do relato: Te1 crava a dama de e4 no rei de e8. É Cravada, não Peça presa.
import { expect, it } from 'vitest';
import { analyze } from '../src/tactics/analyze';
import { staticThemes } from '../src/tactics/static';

const FEN = 'r1b1kb1r/p1pp1ppp/5n2/8/2p1q3/8/PPPP1PPP/R1BQ1RK1 w kq - 0 1';

it('Te1 é cravada e não acende peça presa', () => {
  const a = analyze(FEN, []);
  expect(a.attack).not.toBeNull();
  expect(a.attack!.line[0]).toBe('f1e1');
  const ids = a.attack!.themes.map((t) => t.id);
  expect(ids[0]).toBe('pin');
  expect(ids).not.toContain('trappedPiece');
});

it('depois de Te1 a dama cravada não é peça presa na posição', () => {
  const ids = staticThemes('r1b1kb1r/p1pp1ppp/5n2/8/2p1q3/8/PPPP1PPP/R1BQR1K1 b kq - 1 1').map((h) => h.id + '@' + h.key);
  expect(ids).not.toContain('trappedPiece@e4');
});
