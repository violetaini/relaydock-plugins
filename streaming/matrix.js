import "./matrix.css";

const root = document.getElementById("streaming");

const SERVICE_LABELS = {
  netflix: "Netflix",
  disney: "Disney+",
  youtube: "YouTube",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  meta: "Meta AI",
  spotify: "Spotify",
  tiktok: "TikTok",
  max: "HBO Max",
  primevideo: "Prime Video",
  appletv: "Apple TV+",
  bilibili: "Bilibili",
};

const SERVICE_ORDER = Object.keys(SERVICE_LABELS);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function makePill(result, stackTag) {
  const pill = el("span", "sm-pill");
  if (!result || result.status === "error" || result.status === "unsupported") {
    const isUnsupported = result?.status === "unsupported";
    pill.title = [stackTag, isUnsupported ? "不支持" : (result?.detail || "暂无数据")].filter(Boolean).join(" · ");
    pill.append(el("span", "", isUnsupported ? "不支持" : "—"));
    if (stackTag) pill.append(el("em", "sm-stack", stackTag));
    return pill;
  }
  const region = (result.region || "").toUpperCase();
  if (result.status === "unlocked" || result.status === "originals") {
    const isOrig = result.status === "originals";
    pill.classList.add(isOrig ? "is-originals" : "is-unlocked");
    const label = region || (isOrig ? "自制" : "解锁");
    pill.title = [stackTag, isOrig ? "仅自制剧" : "完全解锁", region, result.detail].filter(Boolean).join(" · ");
    pill.append(el("span", "", (isOrig ? "△ " : "✓ ") + label));
  } else {
    pill.classList.add("is-blocked");
    pill.title = [stackTag, "封锁", region, result.detail].filter(Boolean).join(" · ");
    pill.append(el("span", "", "× " + (region || "封锁")));
  }
  if (stackTag) pill.append(el("em", "sm-stack", stackTag));
  return pill;
}

function render(payload) {
  if (!root) return;
  if (payload?.theme === "light" || payload?.theme === "dark") {
    document.documentElement.dataset.theme = payload.theme;
  }
  if (payload?.font === "serif") {
    document.documentElement.dataset.font = "serif";
  } else {
    delete document.documentElement.dataset.font;
  }

  root.textContent = "";
  const wrap = el("div", "sm-wrap");
  const servers = Array.isArray(payload?.servers) ? payload.servers : [];
  const latest = Array.isArray(payload?.latest) ? payload.latest : [];
  const configuredServices = Array.isArray(payload?.services) && payload.services.length > 0
    ? payload.services.filter((s) => typeof s === "string" && Object.hasOwn(SERVICE_LABELS, s))
    : SERVICE_ORDER;
  const stackMode = payload?.stack_mode === "ipv4" || payload?.stack_mode === "ipv6" ? payload.stack_mode : "dual";

  if (servers.length === 0 || latest.length === 0) {
    wrap.append(el("div", "sm-empty", "暂无流媒体解锁检测数据"));
    root.append(wrap);
    return;
  }

  const byKey = new Map();
  for (const item of latest) {
    if (!item || !item.server_id || !item.service || !item.stack) continue;
    byKey.set(`${item.server_id}:${item.service}:${item.stack}`, item);
  }

  const tableWrap = el("div", "sm-table-wrap");
  const table = el("table", "sm-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headRow.append(el("th", "", "服务器"));
  for (const svc of configuredServices) {
    headRow.append(el("th", "", SERVICE_LABELS[svc] || svc));
  }
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement("tbody");
  for (const srv of servers) {
    const row = document.createElement("tr");
    row.append(el("td", "", srv.name || `#${srv.id}`));
    for (const svc of configuredServices) {
      const td = document.createElement("td");
      const stackWrap = el("div", "sm-pills");
      const v4 = byKey.get(`${srv.id}:${svc}:ipv4`);
      const v6 = byKey.get(`${srv.id}:${svc}:ipv6`);
      if (stackMode === "ipv4") {
        stackWrap.append(makePill(v4, "v4"));
      } else if (stackMode === "ipv6") {
        stackWrap.append(makePill(v6, "v6"));
      } else if (v4 && v6 && v4.status === v6.status && (v4.region || "") === (v6.region || "")) {
        stackWrap.append(makePill(v4, "4·6"));
      } else {
        if (v4) stackWrap.append(makePill(v4, "v4"));
        if (v6) stackWrap.append(makePill(v6, "v6"));
        if (!v4 && !v6) stackWrap.append(makePill(undefined, ""));
      }
      td.append(stackWrap);
      row.append(td);
    }
    tbody.append(row);
  }
  table.append(tbody);
  tableWrap.append(table);
  wrap.append(tableWrap);
  root.append(wrap);
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event?.data;
  if (!data || data.type !== "relaydock:streaming") return;
  render(data.payload);
});

render({ servers: [], latest: [] });
if (window.parent && window.parent !== window) {
  window.parent.postMessage({ type: "relaydock:streaming-ready" }, "*");
}
