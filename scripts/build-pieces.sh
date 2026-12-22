#!/bin/sh
# Rebuild the six pieces: sculpt, unwrap, bake, break and pack them into public/assets/pieces.
# Needs a C++17 compiler and uv (https://docs.astral.sh/uv/). Pass piece names to rebuild only those.
set -e
cd "$(dirname "$0")/../sculpt"
./build.sh
mkdir -p raw ../public/assets/pieces
names="${*:-pawn rook knight bishop queen king}"
.build/sculpt build "$(echo $names | tr ' ' ',')" raw | grep -v "^  "
uv run --no-project --python 3.12 --with numpy --with pillow --with manifold3d python -I pack.py raw ../public/assets/pieces $names
