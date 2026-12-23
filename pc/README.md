# Asset Library on the PC

All our 3D models in one page. Runs only on this machine (`127.0.0.1`), needs only Node, no internet.

| I want to | Do |
|---|---|
| Open it | double-click **Asset Library** on the desktop (`node launch.mjs shortcut` makes it again) |
| Stop it | `node launch.mjs stop` |
| Add a folder, collection or game | edit `roots.json` (copy `roots.example.json`; the real one stays out of git), then stop and open |
| Read what goes into which game | the `marks` file named in `roots.json`: `byGame.<game>` = name + path, `cosmetic` = wardrobe item id |

- `server.mjs` reads the folders and never writes to them. It writes `.cache/` (pictures, header cache) and the marks file.
- New, changed and removed files show up by themselves. A folder marked `"stream": true` (Google Drive) is listed by name and size only.
- `"skip": ["folder/"]` in a root leaves those folders out of the cards.
- Cards: game copy, master, far copy and older tries of one model sit behind one card. Work-in-progress folders are hidden.
- `worn/` = clothes on the six Pupkin classes, a Pupkins kit page started when it is first needed. The bodies come from the kit and are never saved here.
- Keys: arrows = next / previous, `1`-`4` = mark for a game, `F` favourite, `P` pup for size, `C` compare, `W` wires, `/` search, Esc = stop comparing.
- `page/vendor/`: three.js 0.180 (MIT) and the Fredoka font (OFL), kept local.
