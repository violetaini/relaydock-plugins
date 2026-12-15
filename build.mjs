import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const plugins = [
  {
    id: "webssh", version: "2.0.5", capability: "webssh.v2",
    name: "Agent WebSSH", description: "在网页中打开 Agent 终端。",
    entry: "webssh/terminal.js", licenses: ["@xterm/xterm", "@xterm/addon-fit", "@xterm/addon-search", "@xterm/addon-webgl"],
  },
  {
    id: "monitoring", version: "1.4.2", capability: "monitoring.v1",
    name: "延迟与性能监控", description: "在探针首页点击服务器卡片进入详情页，查看 6 项负载图表与自定义多协议延迟走势。",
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
