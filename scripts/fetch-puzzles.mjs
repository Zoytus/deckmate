// Amostra de quebra-cabeças da base pública do lichess (CC0), lida por streaming:
// para assim que tiver PER quebra-cabeças por tema. Uso: node scripts/fetch-puzzles.mjs [por_tema]
import { writeFileSync } from 'node:fs';
import { createZstdDecompress } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

const THEMES = [
  'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'deflection', 'attraction',
  'capturingDefender', 'backRankMate', 'mateIn1', 'mateIn2', 'promotion', 'hangingPiece', 'trappedPiece',
];
const PER = Number(process.argv[2] ?? 15);
const OUT = new URL('../tests/fixtures/puzzles.json', import.meta.url);
const count = Object.fromEntries(THEMES.map((t) => [t, 0]));
const out = [];

const res = await fetch('https://database.lichess.org/lichess_db_puzzle.csv.zst', { headers: { 'User-Agent': 'deckmate-tests' } });
if (!res.ok) throw new Error('HTTP ' + res.status);
const ac = new AbortController();
const stream = Readable.fromWeb(res.body).pipe(createZstdDecompress());
const rl = createInterface({ input: stream });
let lines = 0;
for await (const line of rl) {
  if (lines++ === 0) continue; // cabeçalho
  const [id, fen, moves, rating, , popularity, plays, themesStr] = line.split(',');
  if (Number(popularity) < 85 || Number(plays) < 500 || Number(rating) > 2100) continue;
  const themes = themesStr.split(' ');
  // Um tema principal por quebra-cabeça: o primeiro da lista que ainda precisa de amostras
  const angle = THEMES.find((t) => themes.includes(t) && count[t] < PER);
  if (!angle) {
    if (THEMES.every((t) => count[t] >= PER)) break;
    continue;
  }
  const mv = moves.split(' ');
  const c = new Chess(fen);
  try { c.move({ from: mv[0].slice(0, 2), to: mv[0].slice(2, 4), promotion: mv[0][4] }); } catch { continue; }
  out.push({ id, angle, fen: c.fen(), solution: mv.slice(1), themes, rating: Number(rating) });
  count[angle]++;
}
stream.destroy();
ac.abort();
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(count, 'total', out.length, 'linhas lidas', lines);
process.exit(0);
