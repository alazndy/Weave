// Writes tests/fixtures/plate.step: a 60 x 40 x 10 mm plate with one 10 mm through hole.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { setOC, makeBaseBox, makeCylinder } from 'replicad';

const wasmBinary = fs.readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
setOC(await opencascade({ wasmBinary }));
const plate = makeBaseBox(60, 40, 10).cut(makeCylinder(5, 10));
fs.writeFileSync('tests/fixtures/plate.step', Buffer.from(await plate.blobSTEP().arrayBuffer()));
