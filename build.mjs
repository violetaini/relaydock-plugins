import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const plugins = [
  {
    id: "webssh", version: "2.0.1", capability: "webssh.v2",
    name: "Agent WebSSH", description: "在网页中打开 Agent 终端。",
    entry: "webssh/terminal.js", licenses: ["@xterm/xterm", "@xterm/addon-fit", "@xterm/addon-search"],
  },
  {
    id: "monitoring", version: "1.0.0", capability: "monitoring.v1",
    name: "延迟与性能监控", description: "按节点查看 TCP 延迟、探测失败率、CPU、内存、磁盘和网速趋势。支持已公开节点的探针首页。",
    entry: "monitoring/charts.js", licenses: [],
  },
];

await mkdir("packages", { recursive: true });
const entries = [];
for (const { id, version, capability, name, description, entry, licenses } of plugins) {
  const metadata = { id, version, capability };
  const { outputFiles } = await build({
    entryPoints: { [id === "webssh" ? "terminal" : "charts"]: entry },
    outdir: "build",
    bundle: true,
    minify: true,
    platform: "browser",
    format: "iife",
    legalComments: "none",
    write: false,
  });
  const notices = await Promise.all(licenses.map(async (packageName) =>
    packageName + "\n" + await readFile("node_modules/" + packageName + "/LICENSE", "utf8")));
  const archive = JSON.stringify({
    ...metadata,
    script: outputFiles.find((file) => file.path.endsWith(".js")).text,
    style: outputFiles.find((file) => file.path.endsWith(".css")).text,
    notices: notices.join("\n"),
  }) + "\n";
  const digest = createHash("sha256").update(archive).digest("hex");
  const path = "packages/" + id + "-" + version + ".json";
  await writeFile(path, archive);
  entries.push({ ...metadata, name, description, publisher: "RelayDock", sha256: digest });
  console.log(digest + "  " + path);
}
await writeFile("catalog.json", JSON.stringify({ schema: 1, plugins: entries }, null, 2) + "\n");
