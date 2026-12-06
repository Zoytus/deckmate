# Deckmate

Xadrez no navegador com cartas de táticas: quando existe uma tática real no próximo lance (garfo, cravada, espetada, ataque descoberto, peça presa, mate em N...), a carta acende. Situações já presentes no tabuleiro (uma cravada, uma bateria, um defensor sobrecarregado) acendem a carta mais fraca, com o rótulo "Na posição". No modo Iniciante cada tática tem um efeito próprio no tabuleiro (cravada congela a peça, espetada é um laser vermelho que atravessa até a peça de trás, garfo mira os alvos, ataque descoberto é um raio-x, peça presa fica numa jaula, defensor tem escudo trincado, promoção tem coluna dourada, corredor fraco tem faixa vermelha) e a carta simula a linha com peças fantasmas; no modo Avançado só a carta acende. Nomes e descrições das cartas em português ou inglês.

Jogar: https://zoytus.github.io/deckmate/

Os dois jogadores veem a mesma análise: o ataque de um aparece como ameaça para o outro, e uma ameaça não evitada continua no lance seguinte. As peças deslizam nos lances, na navegação e nos fantasmas; cada lance tem som (lance, captura, xeque, roque, promoção, fim). Premove na vez do adversário.

Padrão: cartas de defesa proibidas (cada jogador só vê os próprios ataques e as peças soltas do adversário); dá para permitir nas opções. Relógio com Bullet (1, 1|1, 2|1), Blitz (3, 3|2, 5) e Rápida (10, 15|10, 30), ou sem relógio.

No modo Iniciante a peça que começa uma tática sua brilha em dourado; tocar nela ou na carta mostra só aquela tática no tabuleiro (uma por vez). Os fantasmas só fazem lances legais.

Computador com três níveis: Fácil e Médio olham só 2 meios-lances e sorteiam entre lances quase tão bons quanto o melhor, então caem em garfos, cravadas e espetadas; Difícil (profundidade 4) quase nunca deixa tática.

Peça pendurada não é carta: a casa dela fica avermelhada. Botão direito marca casas e desenha setas (Shift, Alt e Ctrl mudam a cor).

Validação das táticas com quebra-cabeças reais do lichess (base pública CC0): `PUZZLES=1 npx vitest run tests/puzzles.test.ts`.

Modos: contra o computador, dois jogadores no mesmo aparelho, e online com um amigo por link (conexão direta entre navegadores via PeerJS/WebRTC).

## Desenvolvimento

```
npm install
npm run dev      # http://127.0.0.1:5173
npm test
npm run build
```

## Créditos

Arte das cartas (public/cards): criada por Thiago Lima com o Gemini. Desvio, Atração, Promoção e Golpe tático usam a mesma moldura com ícone desenhado no jogo, até ganharem arte própria.

- Peças: conjunto "cburnett" de Colin M.L. Burnett, licença GPLv2+ (https://www.gnu.org/licenses/gpl-2.0.txt), arquivos em `src/board2d/cburnett`.
- Quebra-cabeças de teste: base de puzzles do lichess (https://database.lichess.org/, CC0).
- Regras da partida: chess.js (BSD-2-Clause). Conexão online: PeerJS (MIT).
