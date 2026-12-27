#!/bin/sh
# Run inside a patched Fairy-Stockfish checkout, with emcc (Emscripten 3.1.64) on the PATH.
set -e
cd src
FLAGS="-O3 -std=c++17 -DNDEBUG -DIS_64BIT -DUSE_POPCNT -DNO_PREFETCH -DNNUE_EMBEDDING_OFF -fexceptions -Wno-everything"
mkdir -p ../obj
ls *.cpp syzygy/*.cpp nnue/*.cpp nnue/features/*.cpp | grep -v "ffish\|pyffish" |
  xargs -P 4 -I{} sh -c 'emcc '"$FLAGS"' -c "{}" -o "../obj/$(echo {} | tr / _).o"'
emcc -O3 -fexceptions ../obj/*.o -o ../fairy-ply.js --pre-js ../pre.js \
  -sENVIRONMENT=worker,node -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sSTACK_SIZE=16MB \
  -sDYNAMIC_EXECUTION=0 -sEXPORTED_FUNCTIONS=_main,_uci_command -sEXPORTED_RUNTIME_METHODS=cwrap \
  -sEXIT_RUNTIME=0
