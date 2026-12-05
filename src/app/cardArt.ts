/**
 * Ilustrações das cartas (desenho próprio, SVG 100x100). Usam currentColor para acender
 * na cor do lado (dourado = sua tática, vermelho = ameaça).
 */
import type { TacticId } from '../tactics/cards';

const S = 'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none"';

const crown = (x: number, y: number, s: number) =>
  `<path d="M${x - 18 * s} ${y + 10 * s} L${x - 22 * s} ${y - 12 * s} L${x - 10 * s} ${y - 2 * s} L${x} ${y - 18 * s} L${x + 10 * s} ${y - 2 * s} L${x + 22 * s} ${y - 12 * s} L${x + 18 * s} ${y + 10 * s} Z" fill="currentColor" fill-opacity=".25" ${S} stroke-width="${4 * s}"/>`;

const pawn = (x: number, y: number, s = 1) =>
  `<g fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="${3 * s}" stroke-linejoin="round">` +
  `<circle cx="${x}" cy="${y - 10 * s}" r="${6 * s}"/><path d="M${x - 5 * s} ${y - 4 * s} L${x - 9 * s} ${y + 8 * s} L${x + 9 * s} ${y + 8 * s} L${x + 5 * s} ${y - 4 * s} Z"/></g>`;

const ART: Record<TacticId, string> = {
  mate: crown(50, 52, 1.5) + `<path d="M28 78 L72 78" ${S} stroke-width="5"/><path d="M36 26 L64 54 M64 26 L36 54" ${S} stroke-width="5" opacity=".9"/>`,
  backRankMate:
    `<path d="M12 30 L88 30" ${S} stroke-width="6"/><path d="M80 30 L88 30 L82 24 M88 30 L82 36" ${S} stroke-width="5"/>` +
    crown(50, 52, 0.85) + pawn(26, 80, 0.9) + pawn(50, 80, 0.9) + pawn(74, 80, 0.9),
  fork:
    `<path d="M50 88 L50 52 M50 52 C34 52 28 44 28 30 L28 14 M50 52 L50 14 M50 52 C66 52 72 44 72 30 L72 14" ${S} stroke-width="7"/>` +
    `<circle cx="28" cy="12" r="5" fill="currentColor"/><circle cx="72" cy="12" r="5" fill="currentColor"/><circle cx="50" cy="12" r="5" fill="currentColor"/>`,
  pin:
    `<path d="M38 14 L62 14 L58 22 L58 42 C70 46 74 54 74 58 L26 58 C26 54 30 46 42 42 L42 22 Z" fill="currentColor" fill-opacity=".3" ${S} stroke-width="5"/>` +
    `<path d="M50 58 L50 90" ${S} stroke-width="6"/>`,
  skewer:
    `<path d="M8 50 L84 50" ${S} stroke-width="5"/><path d="M84 50 L74 42 M84 50 L74 58" ${S} stroke-width="5"/>` +
    `<circle cx="36" cy="50" r="14" fill="currentColor" fill-opacity=".35" ${S} stroke-width="4"/>` +
    `<circle cx="64" cy="50" r="9" fill="currentColor" fill-opacity=".35" ${S} stroke-width="4"/>`,
  discoveredAttack:
    `<path d="M10 50 C26 26 74 26 90 50 C74 74 26 74 10 50 Z" fill="currentColor" fill-opacity=".15" ${S} stroke-width="5"/>` +
    `<circle cx="50" cy="50" r="13" fill="currentColor" fill-opacity=".5" ${S} stroke-width="4"/><circle cx="50" cy="50" r="4" fill="currentColor"/>`,
  discoveredCheck:
    `<path d="M10 58 C26 36 74 36 90 58 C74 80 26 80 10 58 Z" fill="currentColor" fill-opacity=".15" ${S} stroke-width="4"/>` +
    `<circle cx="50" cy="58" r="9" fill="currentColor"/>` + `<path d="M50 6 L50 28 M41 15 L59 15" ${S} stroke-width="6"/>`,
  doubleCheck:
    `<path d="M14 14 L44 44 M86 14 L56 44" ${S} stroke-width="6"/><path d="M44 44 L34 42 M44 44 L42 34 M56 44 L66 42 M56 44 L58 34" ${S} stroke-width="5"/>` +
    crown(50, 70, 1),
  trappedPiece:
    `<rect x="18" y="20" width="64" height="64" rx="6" ${S} stroke-width="5"/>` +
    `<path d="M34 20 L34 84 M50 20 L50 84 M66 20 L66 84" ${S} stroke-width="4"/>` +
    `<path d="M50 10 L50 20 M40 12 C40 6 60 6 60 12" ${S} stroke-width="4"/>`,
  removeDefender:
    `<path d="M50 10 L82 22 L80 50 C78 70 64 82 50 90 C36 82 22 70 20 50 L18 22 Z" fill="currentColor" fill-opacity=".25" ${S} stroke-width="5"/>` +
    `<path d="M54 12 L44 40 L58 52 L46 88" ${S} stroke-width="6"/>`,
  deflection:
    `<path d="M14 80 L50 44" ${S} stroke-width="6"/><path d="M50 44 C60 34 74 30 86 32" ${S} stroke-width="6"/>` +
    `<path d="M86 32 L76 24 M86 32 L78 42" ${S} stroke-width="5"/><circle cx="50" cy="44" r="6" fill="currentColor"/>` +
    `<path d="M62 70 L84 70" ${S} stroke-width="4" stroke-dasharray="4 6"/>`,
  attraction:
    `<path d="M24 18 L24 52 C24 70 36 82 50 82 C64 82 76 70 76 52 L76 18 L60 18 L60 52 C60 60 56 66 50 66 C44 66 40 60 40 52 L40 18 Z" fill="currentColor" fill-opacity=".3" ${S} stroke-width="5"/>` +
    `<path d="M24 30 L40 30 M60 30 L76 30" ${S} stroke-width="5"/><path d="M50 94 L50 92" ${S} stroke-width="5"/>`,
  promotion:
    pawn(32, 72, 1.3) + `<path d="M52 66 L72 46" ${S} stroke-width="5"/><path d="M72 46 L62 46 M72 46 L72 56" ${S} stroke-width="5"/>` +
    `<path d="M74 10 L79 22 L92 23 L82 31 L85 44 L74 37 L63 44 L66 31 L56 23 L69 22 Z" fill="currentColor" fill-opacity=".5" ${S} stroke-width="3.5"/>`,
  tactic:
    `<path d="M58 8 L26 54 L48 54 L40 92 L76 40 L54 40 Z" fill="currentColor" fill-opacity=".35" ${S} stroke-width="5"/>`,
};

export function cardArt(id: TacticId): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[id]}</svg>`;
}
