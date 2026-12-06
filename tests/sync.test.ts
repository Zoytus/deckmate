import { analyze, carryFrom, type AnalysisResult } from '../src/tactics/analyze';

const firsts = (r: AnalysisResult, side: 'attack' | 'defense') =>
  [r.attack, r.defense, ...r.extra].filter((x) => x && x.side === side).map((x) => x!.line[0]);

describe('ataque de um = ameaça do outro', () => {
  it('ameaça não evitada vira ataque no lance seguinte', () => {
    const start = 'r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1';
    const before = analyze(start, []);
    expect(firsts(before, 'defense')).toContain('d5c7');
    const after = analyze(start, ['h7h6'], {}, carryFrom(before));
    expect(firsts(after, 'attack')).toContain('d5c7');
  });

  it('tática não usada continua como ameaça', () => {
    const start = 'r3k3/8/8/3N4/8/8/7P/4K3 w - - 0 1';
    const before = analyze(start, []);
    const mine = firsts(before, 'attack');
    expect(mine.length).toBeGreaterThan(0);
    const after = analyze(start, ['h2h3'], {}, carryFrom(before));
    for (const u of mine) expect(firsts(after, 'defense')).toContain(u);
  });

  it('ameaça evitada some', () => {
    const start = 'r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1';
    const before = analyze(start, []);
    const after = analyze(start, ['a8a1'], {}, carryFrom(before));
    expect(firsts(after, 'attack')).not.toContain('d5c7');
  });
});
