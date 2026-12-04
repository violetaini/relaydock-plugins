import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const metadata = { id: "webssh", version: "1.0.1", capability: "webssh.v1" };
const { outputFiles } = await build({
  entryPoints: { terminal: "webssh/terminal.js" },
  outdir: "build",
  bundle: true,
  minify: true,
  platform: "browser",
  format: "iife",
  legalComments: "none",
  write: false,
});

const licenses = await Promise.all(["@xterm/xterm", "@xterm/addon-fit", "@xterm/addon-search"].map(async (name) =>
  `${name}\n${await readFile(`node_modules/${name}/LICENSE`, "utf8")}`));
const archive = JSON.stringify({
  ...metadata,
  script: outputFiles.find((file) => file.path.endsWith(".js")).text,
  style: outputFiles.find((file) => file.path.endsWith(".css")).text,
  notices: licenses.join("\n"),
}) + "\n";
const digest = createHash("sha256").update(archive).digest("hex");
const path = `packages/${metadata.id}-${metadata.version}.json`;
await mkdir("packages", { recursive: true });
await writeFile(path, archive);
await writeFile("catalog.json", JSON.stringify({
  schema: 1,
  plugins: [{
    ...metadata,
    name: "Agent WebSSH",
    description: "在网页中打开 Agent 终端。",
    publisher: "RelayDock",
    sha256: digest,
  }],
}, null, 2) + "\n");
console.log(`${digest}  ${path}`);
