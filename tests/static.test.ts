import { staticThemes } from '../src/tactics/static';
import { Position, START_FEN } from '../src/core/board';

const after = (moves: string[]) => { const p = new Position(START_FEN); p.playUci(moves); return p.fen(); };
const show = (fen: string) => staticThemes(fen).map((h) => `${h.id}:${h.color}:${h.key}>${h.targets.join(',')}`);

describe('situações na posição', () => {
  it('partida real: Bg5 crava o cavalo de f6 na dama', () => {
    const fen = after(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'a7a6', 'c1g5']);
    expect(show(fen)).toContain('pin:w:f6>g5,d8');
  });

  it('dama atrás do cavalo cravado não é ataque descoberto (o bispo captura antes)', () => {
    const fen = after(['e2e4', 'g8f6', 'd2d3', 'e7e5', 'c1g5']);
    const got = show(fen);
    expect(got).toContain('pin:w:f6>g5,d8');
    expect(got.filter((x) => x.startsWith('discovered'))).toEqual([]);
  });

  const QUIET: Array<[string, string]> = [
    ['inicial', START_FEN],
    ['peão d7 cravado pelo Bb5 não conta', after(['e2e4', 'e7e5', 'f1b5'])],
    ['Italiana tranquila', after(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6'])],
    ['Siciliana tranquila', after(['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'])],
    ['Espanhola', after(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7'])],
  ];
  for (const [name, fen] of QUIET) it(`sem ruído: ${name}`, () => expect(show(fen)).toEqual([]));

  it('em xeque, peça que não pode sair não é "presa"', () => {
    expect(show('r3k3/2N5/8/8/8/8/4P3/4K3 b - - 0 1').filter((x) => x.startsWith('trappedPiece'))).toEqual([]);
  });
  it('bateria com a vez de quem "está cravado" não é cravada', () => {
    expect(show('6k1/4q3/8/8/4N3/8/5PPP/4R1K1 w - - 0 1').filter((x) => x.startsWith('pin'))).toEqual([]);
  });

  const CASES: Array<[string, string, string]> = [
    ['espetada no rei', '8/R1k4r/8/8/8/8/6PP/6K1 b - - 0 1', 'skewer:w:a7>c7,h7'],
    ['garfo de cavalo', 'r3k3/2N5/8/8/8/8/4P3/4K3 b - - 0 1', 'fork:w:c7>a8,e8'],
    ['bateria para ataque descoberto', '6k1/4q3/8/8/4N3/8/5PPP/4RK2 w - - 0 1', 'discoveredAttack:w:e4>e1,e7'],
    ['peça presa', '6k1/5ppp/1p6/b7/1P6/2P5/5PPP/6K1 b - - 0 1', 'trappedPiece:w:a5>b4'],
    ['defensor único', '6k1/5b2/6B1/3n4/8/8/8/3R2K1 w - - 0 1', 'removeDefender:w:f7>d5'],
    ['defensor sobrecarregado', '7k/3q1r2/8/3n4/8/8/6P1/3R1RK1 w - - 0 1', 'deflection:w:d7>f7,d5'],
    ['peão prestes a promover', '8/4P3/8/8/8/k7/8/4K3 w - - 0 1', 'promotion:w:e7>e8'],
    ['corredor fraco', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', 'backRankMate:w:g8>d1,d8'],
  ];
  for (const [name, fen, want] of CASES) {
    it(name, () => {
      const got = show(fen);
      const [id, color, rest] = want.split(':');
      const [key, tg] = rest.split('>');
      const hit = staticThemes(fen).find((h) => h.id === id && h.color === color && h.key === key);
      expect(hit, got.join(' | ')).toBeTruthy();
      expect([...hit!.targets].sort()).toEqual(tg.split(',').sort());
    });
  }
});
