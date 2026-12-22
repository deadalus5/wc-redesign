#!/bin/sh
# Compiles the sculpting tool into .build/sculpt. Needs only a C++17 compiler.
set -e
cd "$(dirname "$0")"
mkdir -p .build
CXX=${CXX:-c++}
FLAGS="-std=c++17 -O3 -ffast-math -march=native -Wall -Wno-unused-function -Wno-missing-braces"
objs=""
pids=""
for f in src/*.cpp src/pieces/*.cpp third_party/xatlas/xatlas.cpp third_party/meshoptimizer/*.cpp; do
  [ -f "$f" ] || continue
  o=".build/$(echo "$f" | tr '/' '_' | sed 's/\.cpp$/.o/')"
  objs="$objs $o"
  # Rebuild when the source or any shared header is newer.
  if [ ! -f "$o" ] || [ "$f" -nt "$o" ] || [ -n "$(find src -name '*.h' -newer "$o" 2>/dev/null | head -1)" -a "${f#third_party}" = "$f" ]; then
    # The libraries rely on exact float rules, so they are built without fast-math.
    case "$f" in third_party/*) flags="-std=c++17 -O3 -w" ;; *) flags="$FLAGS" ;; esac
    $CXX $flags -c "$f" -o "$o" &
    pids="$pids $!"
  fi
done
for p in $pids; do wait "$p"; done
$CXX $objs -o .build/sculpt
