/**
 * Peças 2D: conjunto clássico "cburnett", de Colin M.L. Burnett, licença GPLv2+
 * (https://www.gnu.org/licenses/gpl-2.0.txt). Arquivos originais em ./cburnett, sem alterações de desenho.
 */
import wK from './cburnett/wK.svg?raw';
import wQ from './cburnett/wQ.svg?raw';
import wR from './cburnett/wR.svg?raw';
import wB from './cburnett/wB.svg?raw';
import wN from './cburnett/wN.svg?raw';
import wP from './cburnett/wP.svg?raw';
import bK from './cburnett/bK.svg?raw';
import bQ from './cburnett/bQ.svg?raw';
import bR from './cburnett/bR.svg?raw';
import bB from './cburnett/bB.svg?raw';
import bN from './cburnett/bN.svg?raw';
import bP from './cburnett/bP.svg?raw';

const RAW: Record<string, string> = { K: wK, Q: wQ, R: wR, B: wB, N: wN, P: wP, k: bK, q: bQ, r: bR, b: bB, n: bN, p: bP };

const cache = new Map<string, string>();

/** SVG completo da peça (`code` em notação FEN: P, n, ...). */
export function pieceSvg(code: string): string {
  let s = cache.get(code);
  if (s) return s;
  // Tira largura/altura fixas para a peça ocupar a casa inteira
  s = RAW[code].replace(/\s(width|height)="45"/g, '').replace('<svg ', '<svg aria-hidden="true" ');
  cache.set(code, s);
  return s;
}
