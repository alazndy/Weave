#!/bin/sh
# Builds dist/weave-send.zip. Needs the wasm32-unknown-unknown Rust target (Arch: rust-wasm).
set -eu
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown --manifest-path guest/Cargo.toml
mkdir -p dist
cargo run --release --manifest-path componentize/Cargo.toml -- \
  guest/target/wasm32-unknown-unknown/release/weave_send.wasm dist/weave-send.wasm
cp plugin.json dist/
python3 -c "
import zipfile
with zipfile.ZipFile('dist/weave-send.zip', 'w') as z:
    for f in ('plugin.json', 'weave-send.wasm'):
        z.write('dist/' + f, f)
"
echo "Built $(pwd)/dist/weave-send.zip"
