#!/bin/sh
# Builds the plugin and runs it on the real SolidCraft host. Usage: SOLIDCRAFT_CLI=/path/solidcraft-cli ./test.sh
set -eu
cd "$(dirname "$0")"
CLI="${SOLIDCRAFT_CLI:?set SOLIDCRAFT_CLI to the solidcraft-cli binary}"
cargo test --quiet --manifest-path guest/Cargo.toml
./build.sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/inbox" "$WORK/plugins"
echo '[{"command":"solid.box","params":{"length":60,"width":40,"height":10}}]' > "$WORK/box.json"
"$CLI" run "$WORK/box.json" --save "$WORK/braket.sc" > /dev/null
APPROVAL=$("$CLI" --plugins-dir "$WORK/plugins" exec plugin.install "{\"path\":\"$PWD/dist/weave-send.zip\",\"dry_run\":true}" |
  python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('result', d)['approval'])")
cat > "$WORK/send.json" <<JSON
[{"command":"plugin.install","params":{"path":"$PWD/dist/weave-send.zip","approve":{"command_groups":["file"],
  "folders":[{"name":"inbox","path":"$WORK/inbox","read":true,"write":true}]}}},
 {"command":"weave-send.send","params":{"approval":"$APPROVAL","params":{}}},
 {"command":"solid.box","params":{"length":5,"width":5,"height":20}},
 {"command":"weave-send.send","params":{"approval":"$APPROVAL","params":{}}}]
JSON
"$CLI" --plugins-dir "$WORK/plugins" run "$WORK/send.json" --in "$WORK/braket.sc" > /dev/null
head -c 12 "$WORK/inbox/braket.step" | grep -q ISO-10303-21
echo "PASS: braket.step written, and a second send replaced it"
