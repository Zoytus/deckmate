# Deckmate: guia para revisão

Jogo de xadrez no navegador em que cartas de tática (garfo, cravada, espetada, ataque descoberto, peça presa, mate em N e outras) acendem só quando a tática é real. Publicado em https://zoytus.github.io/deckmate/ (GitHub Pages, branch `gh-pages`; código em `main` de https://github.com/Zoytus/deckmate).

Leia também `ESPECIFICACAO.md` (especificação aprovada) e `README.md`.

## Regras do projeto (do dono, Thiago)

- Sem alarme falso: uma carta só acende se a tática existe de verdade. Na dúvida, não acender.
- Uma linha de lances = uma carta (o tema principal). Peça pendurada não é carta: só pinta a casa de vermelho.
- Padrão: cartas de defesa proibidas (cada jogador vê só os próprios ataques).
- No modo Iniciante, só um efeito no tabuleiro por vez, escolhido tocando na carta ou na peça que brilha. Fantasmas só fazem lances legais.
- Não copiar arte, código ou marca do chess.com. Não inventar regras de xadrez (FIDE).
- Não publicar, hospedar ou usar serviço pago sem aprovação do Thiago. Não colocar senhas ou chaves no código.
- Antes de dizer que algo funciona, testar no navegador e nos testes.

## Como rodar

```
npm install
npm run dev        # http://127.0.0.1:5173
npm run typecheck
npx vitest run --exclude "**/audit*" --exclude "**/diag*" --exclude "**/puzzles*"   # suíte normal (~50 s)
npm run build
```

Testes pesados (minutos):
- `PUZZLES=1 npx vitest run tests/puzzles.test.ts`: 210 quebra-cabeças reais do lichess (CC0), 15 por tema. Mede acende, carta certa, linhas com vários temas e "peça presa" indevida.
- `npx vitest run tests/diag-false.test.ts`: partidas contra o bot Médio; cada carta é conferida com busca de profundidade 8 (alarmes falsos).
- `npx vitest run tests/diag-games.test.ts`: com que frequência o jogador recebe tática contra cada nível do bot.

Última medição (dez/2026): 175 de 210 quebra-cabeças acendem, 155 com a carta certa como principal; 0 alarmes falsos em 37 cartas de 4 partidas; suíte normal 108 passando + 1 falha esperada.

Na página, `window.__deckmate` expõe ganchos de teste: `game()`, `board`, `analysis()`, `loadFen(fen)`, `play(uci)`, `engine`, `busy()`, `clock()`, `premove()`, `online()`.

## Mapa do código

- `src/core/board.ts`: representação do tabuleiro, geração de lances, make/unmake.
- `src/engine/search.ts`, `eval.ts`: motor próprio (negamax, alfa-beta, TT, quiescência). `engine.worker.ts`: dois Web Workers (lance do bot e análise de táticas). `weak.ts`: níveis Fácil/Médio, que às vezes escolhem de propósito um lance que deixa tática real para o jogador (confirmada com `attackOnly`).
- `src/tactics/analyze.ts`: detecção de táticas por busca + classificação de temas (`classify`, `DETECTORS`), `analyze` (ataque, defesa, extras e continuidade entre posições via `carryFrom`).
- `src/tactics/static.ts`: situações já presentes no tabuleiro (cravada, bateria, peça presa, defensor sobrecarregado).
- `src/tactics/see.ts`: troca estática e peças penduradas. `cards.ts`: lista e ordem de prioridade das cartas.
- `src/app/main.ts`: fluxo do jogo, cartas, seleção de efeito, premove, navegação de lances, relógio, níveis. `deck.ts`: deck lateral e faces das cartas. `i18n.ts`: PT/EN. `sounds.ts`: sons sintetizados (Web Audio). `clock.ts`: relógio com incremento.
- `src/board2d/Board2D.ts`: tabuleiro 2D, animações, destaques. `effects.ts`: cenas animadas de cada tática.
- `src/board3d/`: tabuleiro 3D antigo (não usado na página atual).
- `src/net/online.ts`: partida online por link (PeerJS/WebRTC).
- `public/cards/pt|en/*.jpg`: arte das cartas (criada pelo Thiago no Gemini).

## Limites conhecidos

- Desvio, Atração e Remover o defensor com sequência longa (mais de 3 lances próprios) muitas vezes não acendem.
- Em 9 quebra-cabeças o tema principal escolhido não é o do lichess (ex.: xeque duplo que termina em mate mostra a carta Mate, que tem prioridade).
- Na abertura quase nunca há tática; contra o nível Difícil quase nunca aparece.
- Online (relógio e premove), sons e celular foram pouco testados.
- Desvio, Atração, Promoção e Golpe tático ainda não têm arte própria (usam moldura com ícone).
