// Diagnóstico (fora da suíte normal): com que frequência o jogador tem uma tática contra cada nível do bot.
import { it } from 'vitest';
import { Position, moveToUci } from '../src/core/board';
import { Searcher } from '../src/engine/search';
import { weakSearch, type BotLevel } from '../src/engine/weak';
import { analyze, carryFrom } from '../src/tactics/analyze';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const out = (s: string) => (globalThis as unknown as { process: { stdout: { write(s: string): void } } }).process.stdout.write(s + '\n');

function play(bot: BotLevel, seed: number, plies = 40) {
  const s = new Searcher();
  const moves: string[] = [];
  let turnsW = 0, withAtt = 0;
  let prev: ReturnType<typeof analyze> | undefined;
  let rnd = seed;
  const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
  for (let i = 0; i < plies; i++) {
    const pos = new Position(START);
    pos.playUci(moves);
    const a = analyze(START, moves, {}, prev ? carryFrom(prev) : undefined);
    prev = a;
    const white = i % 2 === 0;
    if (white) { turnsW++; if (a.attack) withAtt++; }
    if (!pos.legalMoves().length) break;
    // Jogador: humano razoável (prof 2, joga a tática quando ela existe); bot: o nível pedido
    let r;
    if (white) r = a.attack?.line[0] ? null : s.search(pos, { depth: 2, timeMs: 800 });
    else {
      const t0 = performance.now();
      r = bot === 'hard' ? s.search(pos, { depth: 4, timeMs: 800 })
        : weakSearch(s, pos, bot, rand, (uci) => !!analyze(START, [...moves, uci], {}).attack, performance.now() + 2500);
      maxMs = Math.max(maxMs, performance.now() - t0);
    }
    const uci = r ? moveToUci(r.bestMove) : a.attack!.line[0];
    moves.push(uci);
  }
  return { turnsW, withAtt };
}
let maxMs = 0;

for (const bot of ['medium', 'easy'] as BotLevel[]) {
  it(`bot ${bot}`, () => {
    let t = 0, a = 0;
    for (let g = 1; g <= 3; g++) { const r = play(bot, g * 17); t += r.turnsW; a += r.withAtt; }
    out(`RESULT bot ${bot}: ${a} de ${t} lances do jogador com tática; lance mais lento do bot ${Math.round(maxMs)} ms`);
    maxMs = 0;
  }, 1800000);
}
