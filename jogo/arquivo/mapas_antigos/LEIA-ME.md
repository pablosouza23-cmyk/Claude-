# Mapas antigos do Battle Island (até a v6.1)

Guardados aqui na v7, quando os mapas novos (Ilha Sentinela e Arquipélago Coral) entraram no lugar deles.

- `maps.js` — todos os mapas antigos (Ilha Tropical, Savana Seca, Arquipélago Pôr do Sol, Megacidade, Metrópole,
  Ilha Battle e Ilha Triângulo) e as construções de cada um, como estavam na v6.1.
- `world.js` — terreno, mar, árvores, grama, casas e galpões, como estavam na v6.1.
- `mapa_cidade.json`, `mapa_megacidade.json` — cidades montadas no Godot (o projeto continua em `godot_mapas/`).

Os mapas antigos **continuam no código do jogo** (`js/maps.js`), só saíram da lista de escolha.

## Como trazer um mapa antigo de volta

Em `js/mapas_v7.js`, no fim do arquivo, acrescente o nome dele em `W.MAP_LIST`, por exemplo:

```js
W.MAP_LIST = ['sentinela', 'coral', 'tropical'];
```

Nomes: `tropical`, `savana`, `por_do_sol`, `megacidade`, `metropole`, `ilha`, `triangulo`.
Se algum dia `js/maps.js` for alterado, a cópia daqui é a versão original.
