# Deckmate

Xadrez no navegador com cartas de táticas: quando existe uma tática real no próximo lance (garfo, cravada, espetada, ataque descoberto, peça pendurada, mate em N...), a carta acende. No modo Iniciante o tabuleiro mostra onde está a tática e a carta simula a linha com peças fantasmas; no modo Avançado só a carta acende.

Jogar: https://zoytus.github.io/deckmate/

Modos: contra o computador, dois jogadores no mesmo aparelho, e online com um amigo por link (conexão direta entre navegadores via PeerJS/WebRTC).

## Desenvolvimento

```
npm install
npm run dev      # http://127.0.0.1:5173
npm test
npm run build
```

## Créditos

- Peças: conjunto "cburnett" de Colin M.L. Burnett, licença GPLv2+ (https://www.gnu.org/licenses/gpl-2.0.txt), arquivos em `src/board2d/cburnett`.
- Regras da partida: chess.js (BSD-2-Clause). Conexão online: PeerJS (MIT).
