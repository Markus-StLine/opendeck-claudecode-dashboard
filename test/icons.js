// Rigenera le icone statiche del plugin:  node test/icons.js
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { staticIcon, C } = require("../io.github.markus-stline.claudecode-dashboard.sdPlugin/lib/render");
const dir = path.join(__dirname, "..", "io.github.markus-stline.claudecode-dashboard.sdPlugin", "imgs");
const icons = { icon: ["spark", C.brand], limits: ["bars", C.brand], request: ["spark", C.amber], allow: ["check", C.green], deny: ["cross", C.red], always: ["always", C.teal], option: ["check", C.blue], sessions: ["bars", C.violet], mode: ["hand", C.amber], model: ["chip", C.brand] };
for (const [file, args] of Object.entries(icons)) fs.writeFileSync(path.join(dir, `${file}.svg`), staticIcon(...args) + "\n");
