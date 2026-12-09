# Send to Weave (SolidCraft plugin)

Adds a "send" button to SolidCraft. It exports the open design to `~/Weave-Inbox/<design name>.step`.
An assembly (a design with placed components) is sent as one STEP file per part, `<design>~<id>~<part>.step`,
then the whole assembly as `<design>~assembly.step`. Parts are in assembly (world) coordinates.
Weave takes the file into the open project. Sending the same design name again updates that model.

## Install (once)
1. Start Weave once, so `~/Weave-Inbox` exists.
2. `./build.sh`
3. SolidCraft: File > Plugins… > Install, pick `dist/weave-send.zip`.
4. Approve the **file** command group and choose `~/Weave-Inbox` for the `inbox` folder (read and write).

The plugin has no network access and can write only into that folder.

## Test
`SOLIDCRAFT_CLI=/path/to/solidcraft-cli ./test.sh` (checked with SolidCraft 0.58.0).

`plugin.wit` is a subset of SolidCraft's plugin interface (MIT OR Apache-2.0).
