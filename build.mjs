import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const plugins = [
  {
    id: "webssh", version: "2.0.8", capability: "webssh.v2",
    name: "Agent WebSSH", description: "在网页中打开 Agent 终端。",
    entry: "webssh/terminal.js", licenses: ["@xterm/xterm", "@xterm/addon-fit", "@xterm/addon-search", "@xterm/addon-webgl"],
  },
  {
    id: "monitoring", version: "1.4.4", capability: "monitoring.v1",
    name: "延迟与性能监控", description: "在探针首页点击服务器卡片进入详情页，查看 6 项负载图表与自定义多协议延迟走势。",
    entry: "monitoring/charts.js", licenses: [],
  },
  {
    id: "streaming", version: "1.0.1", capability: "streaming.v1",
    min_panel_version: "0.6.164",
    name: "流媒体解锁检测", description: "定期检测节点对 Netflix、Disney+、YouTube、ChatGPT 等流媒体与 AI 服务的 IPv4/IPv6 解锁状态与地区。",
    entry: "streaming/matrix.js", licenses: [],
  },
];

const versionPattern = /^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$/;

await mkdir("packages", { recursive: true });
const entriesV2 = [];
for (const { id, version, capability, min_panel_version, name, description, entry, licenses } of plugins) {
  if (min_panel_version && !versionPattern.test(min_panel_version)) {
    throw new Error(`Invalid min_panel_version for ${id}@${version}: ${min_panel_version}`);
  }
  const metadata = {
    id,
    version,
    capability,
    ...(min_panel_version ? { min_panel_version } : {}),
  };
  const entryName = id === "webssh" ? "terminal" : id === "streaming" ? "matrix" : "charts";
  const { outputFiles } = await build({
    entryPoints: { [entryName]: entry },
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
  entriesV2.push({ ...metadata, name, description, publisher: "RelayDock", sha256: digest });
  console.log(digest + "  " + path + (min_panel_version ? ` (min panel >= ${min_panel_version})` : ""));
}

// Keep catalog.json (schema 1) compatible with older panels that reject unknown fields
// (e.g. min_panel_version) and cannot install plugins requiring newer panel versions.
const entriesV1 = entriesV2.filter((entry) => !entry.min_panel_version);
await writeFile("catalog.json", JSON.stringify({ schema: 1, plugins: entriesV1 }, null, 2) + "\n");
await writeFile("catalog-v2.json", JSON.stringify({ schema: 2, plugins: entriesV2 }, null, 2) + "\n");
