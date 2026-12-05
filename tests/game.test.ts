import { Game, canMate } from '../src/game/game';

function play(g: Game, ...sans: string[]) {
  for (const s of sans) {
    const r = g.moveSan(s);
    if (!r) throw new Error(`Lance recusado: ${s} em ${g.fen()}`);
  }
}

describe('regras FIDE na camada de partida', () => {
  it('roque curto e longo movem a torre', () => {
    const g = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(g.move('e1', 'g1')?.castle).toBe(true);
    expect(g.fen().split(' ')[0]).toBe('r3k2r/8/8/8/8/8/8/R4RK1');
    expect(g.move('e8', 'c8')?.castle).toBe(true);
    expect(g.fen().split(' ')[0]).toBe('2kr3r/8/8/8/8/8/8/R4RK1');
  });

  it('não roca passando por casa atacada nem saindo de xeque', () => {
    const g = new Game('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(g.move('e1', 'g1')).toBeNull();
    expect(g.move('e1', 'c1')?.castle).toBe(true);
    const g2 = new Game('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
    expect(g2.inCheck()).toBe(true);
    expect(g2.move('e1', 'g1')).toBeNull();
    expect(g2.move('e1', 'c1')).toBeNull();
  });

  it('perde o roque depois de mexer o rei ou a torre', () => {
    const g = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    play(g, 'Rh2', 'Kd8', 'Rh1', 'Ke8');
    expect(g.move('e1', 'g1')).toBeNull();
    expect(g.move('e1', 'c1')?.castle).toBe(true);
  });

  it('en passant só no lance imediato e remove o peão capturado', () => {
    const g = new Game();
    play(g, 'e4', 'a6', 'e5', 'd5');
    const m = g.move('e5', 'd6');
    expect(m?.enPassant).toBe(true);
    expect(g.fen().split(' ')[0]).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR');

    const g2 = new Game();
    play(g2, 'e4', 'a6', 'e5', 'd5', 'Nf3', 'h6');
    expect(g2.move('e5', 'd6')).toBeNull();
  });

  it('promoção com escolha de peça', () => {
    const g = new Game('8/P7/8/8/8/8/k7/4K3 w - - 0 1');
    expect(g.isPromotion('a7', 'a8')).toBe(true);
    const m = g.move('a7', 'a8', 'n');
    expect(m?.promotion).toBe('n');
    expect(g.fen().split(' ')[0]).toBe('N7/8/8/8/8/8/k7/4K3');
  });

  it('xeque-mate (mate do louco)', () => {
    const g = new Game();
    play(g, 'f3', 'e5', 'g4', 'Qh4#');
    expect(g.status()).toMatchObject({ over: true, result: '0-1', reason: 'checkmate' });
    expect(g.move('a2', 'a3')).toBeNull();
    expect(g.pgn()).toContain('[Result "0-1"]');
    expect(g.pgn().trim().endsWith('0-1')).toBe(true);
    g.undo();
    expect(g.pgn()).toContain('[Result "*"]');
  });

  it('afogamento', () => {
    const g = new Game('k7/8/1Q6/8/8/8/8/4K3 b - - 0 1');
    expect(g.status()).toMatchObject({ over: true, result: '1/2-1/2', reason: 'stalemate' });
  });

  it('repetição tripla', () => {
    const g = new Game();
    play(g, 'Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1');
    expect(g.status().over).toBe(false);
    play(g, 'Ng8');
    expect(g.status()).toMatchObject({ over: true, reason: 'threefold' });
  });

  it('regra dos 50 lances', () => {
    const g = new Game('k7/8/8/8/8/8/8/K6R w - - 99 80');
    expect(g.status().over).toBe(false);
    play(g, 'Rh2');
    expect(g.status()).toMatchObject({ over: true, reason: 'fifty-moves' });
  });

  it('material insuficiente', () => {
    expect(new Game('k7/8/8/8/8/8/8/KB6 w - - 0 1').status()).toMatchObject({ reason: 'insufficient' });
    expect(new Game('k7/8/8/8/8/8/8/KR6 w - - 0 1').status().over).toBe(false);
  });

  it('tempo esgotado: vitória, ou empate se o adversário não tem como dar mate', () => {
    const g = new Game('k7/8/8/8/8/8/8/KR6 w - - 0 1');
    g.end('timeout', 'b');
    expect(g.status()).toMatchObject({ result: '1-0', reason: 'timeout' });
    // Rei e cavalo contra rei e peão: existe mate possível, então vence por tempo
    const g2 = new Game('k7/p7/8/8/8/8/8/KN6 w - - 0 1');
    g2.end('timeout', 'b');
    expect(g2.status()).toMatchObject({ result: '1-0', reason: 'timeout' });
    // Só rei e bispo contra rei e bispo da mesma cor: não há mate possível, empate
    const g3 = new Game('k1b5/8/8/8/8/8/8/KB6 w - - 0 1');
    g3.end('timeout', 'b');
    expect(g3.status()).toMatchObject({ result: '1/2-1/2', reason: 'timeout' });
    // Rei e cavalo contra rei sozinho: empate
    const g4 = new Game('k7/8/8/8/8/8/8/KN6 w - - 0 1');
    g4.end('timeout', 'b');
    expect(g4.status()).toMatchObject({ result: '1/2-1/2', reason: 'timeout' });
  });

  it('canMate cobre os casos da regra 6.9', () => {
    expect(canMate('k7/8/8/8/8/8/8/K7 w - - 0 1', 'w')).toBe(false);
    expect(canMate('k7/8/8/8/8/8/8/KQ6 w - - 0 1', 'w')).toBe(true);
    expect(canMate('k7/8/8/8/8/8/8/KN6 w - - 0 1', 'w')).toBe(false);
    expect(canMate('kr6/8/8/8/8/8/8/KN6 w - - 0 1', 'w')).toBe(true);
    expect(canMate('k1b5/8/8/8/8/8/8/KB6 w - - 0 1', 'w')).toBe(false);
    expect(canMate('kb6/8/8/8/8/8/8/KB6 w - - 0 1', 'w')).toBe(true);
    expect(canMate('kn6/8/8/8/8/8/8/KB6 w - - 0 1', 'w')).toBe(true);
    expect(canMate('k7/8/8/8/8/8/8/KNN5 w - - 0 1', 'w')).toBe(true);
  });

  it('lance ilegal é recusado', () => {
    const g = new Game();
    expect(g.move('e2', 'e5')).toBeNull();
    expect(g.moveSan('Ke2')).toBeNull();
    expect(g.turn()).toBe('w');
  });

  it('PGN ida e volta reproduz a posição', () => {
    const g = new Game();
    play(g, 'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O');
    const g2 = Game.fromPgn(g.pgn());
    expect(g2.fen()).toBe(g.fen());
    expect(g2.uciHistory()).toEqual(g.uciHistory());
  });

  it('desfazer volta o lance', () => {
    const g = new Game();
    const start = g.fen();
    play(g, 'e4');
    expect(g.undo()).toBe(true);
    expect(g.fen()).toBe(start);
  });
});
