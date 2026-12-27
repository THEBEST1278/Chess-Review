# Fairy-Stockfish for Ply's variants

`fairy-ply.js` / `.wasm` is [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish)
14 (tag `fairy_sf_14`, commit `f3e6969d11d1bec17eba26e7ae0e629ad4af71dd`), GPL-3.0 (see
`Copying.txt`), with `ply.patch` applied. The patch

- adds a universal mover (Betza `U`: reaches any square) and the `frogs` variant,
- adds the `fog` variant (king capture) and `snail` (snails can't be captured, and
  crawl every third move inside the search: `Position::crawl`),
- adds the `wildebeest` variant (`atomic` comes with Fairy-Stockfish),
- adds `custom` and `customatomic`, which mix all of these pieces for the playground,
- runs the search inside the `go` command, so it needs no threads (a static host can't
  offer them). `stop` therefore has no effect mid-search: use `go depth N movetime MS`,
- turns the neural network off (it was trained on normal chess).

To rebuild, with [Emscripten](https://emscripten.org) 3.1.64 on the PATH:

    git clone -b fairy_sf_14 https://github.com/fairy-stockfish/Fairy-Stockfish.git
    cd Fairy-Stockfish
    git apply ../ply.patch
    cp ../build.sh ../pre.js .
    sh build.sh

New variants go in `variant.cpp`, next to `frogs_variant()`.
