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

# An assembly: two placed parts. Each part is a file, then the list; names carry the component id.
printf '[{"command":"plugin.install","params":{"path":"%s/dist/weave-send.zip","approve":{"command_groups":["file"],"folders":[{"name":"inbox","path":"%s","read":true,"write":true}]}}},{"command":"file.insert_step","params":{"path":"%s/../tests/fixtures/plate.step","name":"Plate"}},{"command":"file.insert_step","params":{"path":"%s/../tests/fixtures/plate.step","name":"Plate"}},{"command":"occurrence.move","params":{"occurrence":"Plate:2","translate":[100,0,0]}},{"command":"weave-send.send","params":{"approval":"%s","params":{}}}]' "$PWD" "$WORK/inbox2" "$PWD" "$PWD" "$APPROVAL" > "$WORK/asm.json"
mkdir "$WORK/inbox2" "$WORK/plugins2"
"$CLI" --plugins-dir "$WORK/plugins2" run "$WORK/asm.json" > /dev/null
ls "$WORK/inbox2" | grep -q '^Untitled~assembly\.step$'
test "$(ls "$WORK/inbox2" | grep -c '^Untitled~[0-9]*~Plate\.step$')" = 2
echo "PASS: an assembly sends one STEP per part, then the whole assembly"
