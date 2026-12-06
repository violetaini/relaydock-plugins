import "./charts.css";

const root = document.getElementById("charts");
const svgNS = "http://www.w3.org/2000/svg";

const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const round2 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const round1 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

function formatSpeed(value) {
  if (!Number.isFinite(value)) return "—";
  if (value >= 1024 ** 2) return round2.format(value / 1024 ** 2) + " MB/s";
  if (value >= 1024) return round2.format(value / 1024) + " KB/s";
  return Math.round(value) + " B/s";
}

function formatBytes(value) {
  if (!Number.isFinite(value)) return "";
  if (value >= 1024 ** 3) return round2.format(value / 1024 ** 3) + " GB";
  if (value >= 1024 ** 2) return round2.format(value / 1024 ** 2) + " MB";
  if (value >= 1024) return round1.format(value / 1024) + " KB";
  return Math.round(value) + " B";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text != null) node.textContent = text;
  return node;
}

function smoothPath(points) {
  if (points.length < 2) return "";
  let d = `M ${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function linearPath(points) {
  return points.map(([px, py], idx) => `${idx === 0 ? "M" : "L"} ${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
}

function niceMax(maxVal, minCeiling = 10) {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return minCeiling;
  if (maxVal <= minCeiling) return minCeiling;
  const pow = 10 ** Math.floor(Math.log10(maxVal));
  const scaled = maxVal / pow;
  const step = scaled <= 1.2 ? 1.2 : scaled <= 1.5 ? 1.5 : scaled <= 2 ? 2 : scaled <= 3 ? 3 : scaled <= 4 ? 4 : scaled <= 5 ? 5 : scaled <= 8 ? 8 : 10;
  return step * pow;
}

let gradientSeq = 0;

function renderPerfCard({ title, seriesList, slots, from, step, limit, minCeiling, formatAxis, formatMain, subText, fillArea = true }) {
  const card = el("section", "chart-card");
  const header = el("div", "chart-header");
  const titleWrap = el("div", "chart-title-wrap");
  titleWrap.append(el("h2", "", title));
  const hoverTime = el("time", "chart-hover-time");
  titleWrap.append(hoverTime);

  const valStack = el("div", "chart-value-stack");
  const valueEls = seriesList.map((s) => {
    if (seriesList.length > 1) {
      const row = el("span", "chart-value-row");
      row.style.setProperty("--trace", s.color);
      const val = el("span", "", "—");
      row.append(el("i"), el("span", "", s.prefix || ""), val);
      valStack.append(row);
      return { key: s.key, el: val, format: s.format || formatMain };
    }
    const main = el("span", "chart-value-main", "—");
    valStack.append(main);
    return { key: s.key, el: main, format: s.format || formatMain };
  });
  if (subText) valStack.append(el("span", "chart-value-sub", subText));

  header.append(titleWrap, valStack);
  card.append(header);

  const values = seriesList.flatMap((s) => slots.map((p) => p?.[s.key]).filter(Number.isFinite));
  if (!values.length) {
    card.append(el("p", "chart-empty", "此时段尚无采样数据"));
    return card;
  }

  const top = limit ?? niceMax(Math.max(...values, 0), minCeiling ?? 1);
  const left = 54, right = 394, topY = 8, base = 136, height = base - topY;
  const x = (i) => left + (right - left) * i / Math.max(1, slots.length - 1);
  const y = (v) => base - height * Math.max(0, Math.min(v, top)) / top;

  const plotWrap = el("div", "plot-wrap");
  const plot = svgEl("svg", { viewBox: "0 0 404 156", role: "img", "aria-label": title + "走势图" });
  const defs = svgEl("defs", {});
  plot.append(defs);

  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const py = y(top * frac);
    plot.append(svgEl("line", { x1: left, x2: right, y1: py, y2: py, class: frac === 0 ? "grid-base" : "grid" }));
    plot.append(svgEl("text", { x: left - 6, y: py + 3.5, "text-anchor": "end" }, formatAxis(top * frac)));
  }

  const fmtTime = slots.length * step > 3600 ? calendar : clock;
  for (const frac of [0, 0.5, 1]) {
    const idx = Math.round((slots.length - 1) * frac);
    const dt = new Date((from + idx * step) * 1e3);
    plot.append(svgEl("text", {
      x: x(idx), y: 151,
      "text-anchor": frac === 0 ? "start" : frac === 1 ? "end" : "middle",
    }, fmtTime.format(dt)));
  }

  const dots = [];
  for (const s of seriesList) {
    const gradId = `pg-${++gradientSeq}`;
    if (fillArea) {
      const grad = svgEl("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
      grad.append(svgEl("stop", { offset: "0%", "stop-color": s.color, "stop-opacity": "0.42" }));
      grad.append(svgEl("stop", { offset: "100%", "stop-color": s.color, "stop-opacity": "0.06" }));
      defs.append(grad);
    }

    let seg = [];
    const flush = () => {
      if (seg.length === 1) {
        const dot = svgEl("circle", { cx: seg[0][0], cy: seg[0][1], r: 2.2, class: "sample" });
        dot.style.setProperty("--trace", s.color);
        plot.append(dot);
      } else if (seg.length > 1) {
        const strokeD = linearPath(seg);
        if (fillArea) {
          const areaD = `${strokeD} L ${seg[seg.length - 1][0].toFixed(1)},${base} L ${seg[0][0].toFixed(1)},${base} Z`;
          plot.append(svgEl("path", { d: areaD, fill: `url(#${gradId})`, class: "area" }));
        }
        const path = svgEl("path", { d: strokeD, class: "stroke" });
        path.style.setProperty("--trace", s.color);
        plot.append(path);
      }
      seg = [];
    };

    slots.forEach((p, idx) => {
      if (Number.isFinite(p?.[s.key])) seg.push([x(idx), y(p[s.key])]);
      else flush();
    });
    flush();

    const activeDot = svgEl("circle", { cx: left, cy: base, r: 3.8, class: "cursor-dot" });
    activeDot.style.setProperty("--trace", s.color);
    dots.push({ key: s.key, el: activeDot });
  }

  const cursor = svgEl("line", { y1: topY, y2: base, class: "cursor" });
  plot.append(cursor);
  for (const d of dots) plot.append(d.el);
  plotWrap.append(plot);
  card.append(plotWrap);

  const last = Math.max(0, slots.findLastIndex((p) => seriesList.some((s) => Number.isFinite(p?.[s.key]))));

  function updateReadout(idx, inspecting) {
    const safe = Math.max(0, Math.min(idx, slots.length - 1));
    const point = slots[safe];
    const dt = new Date((from + safe * step) * 1e3);
    hoverTime.textContent = calendar.format(dt);
    const cx = x(safe);
    cursor.setAttribute("x1", String(cx));
    cursor.setAttribute("x2", String(cx));
    for (const v of valueEls) {
      v.el.textContent = Number.isFinite(point?.[v.key]) ? v.format(point[v.key]) : "—";
    }
    for (const d of dots) {
      if (Number.isFinite(point?.[d.key])) {
        d.el.setAttribute("cx", String(cx));
        d.el.setAttribute("cy", String(y(point[d.key])));
        d.el.style.display = "";
      } else {
        d.el.style.display = "none";
      }
    }
    card.classList.toggle("is-inspecting", inspecting);
  }

  updateReadout(last, false);
  plot.addEventListener("pointermove", (ev) => {
    const ctm = plot.getScreenCTM()?.inverse();
    if (!ctm) return;
    const { x: px } = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm);
    const idx = Math.round((px - left) / (right - left) * (slots.length - 1));
    updateReadout(idx, true);
  });
  plot.addEventListener("pointerleave", () => updateReadout(last, false));

  return card;
}

// 延迟单图状态（Komari 风格：平滑、连接断点、四分之一缩放、目标开关）
const latencyState = {
  smooth: true,
  connectGaps: true,
  quarterZoom: false,
  hidden: new Set(),
};
let lastPayload = null;

function renderLatencyView(slots, from, step) {
  const targets = [
    { key: "cloudflare", failKey: "cloudflare_failure", name: "Cloudflare", color: "var(--trace-cf)" },
    { key: "alidns", failKey: "alidns_failure", name: "阿里云 DNS", color: "var(--trace-ali)" },
  ];

  // 计算每个目标的最近延迟 & 区间丢包率
  const stats = targets.map((t) => {
    const latValues = slots.map((p) => p?.[t.key]).filter(Number.isFinite);
    const failValues = slots.map((p) => p?.[t.failKey]).filter(Number.isFinite);
    const latestMs = latValues.length ? latValues[latValues.length - 1] : null;
    const lossPct = failValues.length
      ? (failValues.reduce((acc, v) => acc + v, 0) / failValues.length) * 100
      : 0;
    return { ...t, latestMs, lossPct };
  });

  // 1. 顶部目标胶囊栏
  const bar = el("section", "latency-targets-bar");
  bar.setAttribute("aria-label", "延迟监测目标");
  for (const item of stats) {
    const isHidden = latencyState.hidden.has(item.key);
    const pill = el("button", "latency-target-pill" + (isHidden ? " is-muted" : ""));
    pill.type = "button";
    pill.style.setProperty("--trace", item.color);
    pill.setAttribute("aria-pressed", String(!isHidden));
    pill.append(
      el("span", "latency-target-name", item.name),
      el("span", "latency-target-meta", `${item.latestMs != null ? round1.format(item.latestMs) + " ms" : "—"} | ${round1.format(item.lossPct)}%`)
    );
    pill.addEventListener("click", () => {
      if (latencyState.hidden.has(item.key)) latencyState.hidden.delete(item.key);
      else latencyState.hidden.add(item.key);
      if (lastPayload) render(lastPayload);
    });
    bar.append(pill);
  }

  // 2. 单张全宽毛玻璃延迟图卡
  const card = el("section", "chart-card latency-chart-card");
  const controls = el("div", "latency-controls");
  const toggles = el("div", "latency-toggles");

  const makeSwitch = (label, pressed, onToggle) => {
    const btn = el("button", "komari-switch");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(pressed));
    btn.append(el("span", "komari-switch-track"), el("span", "", label));
    btn.addEventListener("click", () => {
      onToggle();
      if (lastPayload) render(lastPayload);
    });
    return btn;
  };

  toggles.append(
    makeSwitch("平滑", latencyState.smooth, () => { latencyState.smooth = !latencyState.smooth; }),
    makeSwitch("连接断点", latencyState.connectGaps, () => { latencyState.connectGaps = !latencyState.connectGaps; })
  );

  const actions = el("div", "latency-actions");
  const allHidden = targets.every((t) => latencyState.hidden.has(t.key));
  const toggleAllBtn = el("button", "latency-action-btn", allHidden ? "显示全部" : "隐藏全部");
  toggleAllBtn.type = "button";
  toggleAllBtn.addEventListener("click", () => {
    if (allHidden) latencyState.hidden.clear();
    else targets.forEach((t) => latencyState.hidden.add(t.key));
    if (lastPayload) render(lastPayload);
  });

  const zoomBtn = el("button", "latency-action-btn", latencyState.quarterZoom ? "全部区间" : "四分之一");
  zoomBtn.type = "button";
  zoomBtn.setAttribute("aria-pressed", String(latencyState.quarterZoom));
  zoomBtn.addEventListener("click", () => {
    latencyState.quarterZoom = !latencyState.quarterZoom;
    if (lastPayload) render(lastPayload);
  });

  actions.append(toggleAllBtn, zoomBtn);
  controls.append(toggles, actions);
  card.append(controls);

  const viewOffset = latencyState.quarterZoom && slots.length > 8 ? Math.floor(slots.length * 0.75) : 0;
  const viewSlots = slots.slice(viewOffset);
  const viewFrom = from + viewOffset * step;
  const activeTargets = stats.filter((t) => !latencyState.hidden.has(t.key));
  const allValues = activeTargets.flatMap((t) => viewSlots.map((p) => p?.[t.key]).filter(Number.isFinite));

  if (!allValues.length) {
    card.append(el("p", "chart-empty", activeTargets.length ? "此时段尚无延迟采样数据" : "已隐藏全部监测目标，点击上方胶囊即可显示"));
    return [bar, card];
  }

  const top = niceMax(Math.max(...allValues, 1), 40);
  const left = 54, right = 1098, topY = 12, base = 240, height = base - topY;
  const x = (i) => left + (right - left) * i / Math.max(1, viewSlots.length - 1);
  const y = (v) => base - height * Math.max(0, Math.min(v, top)) / top;

  const plotWrap = el("div", "plot-wrap");
  const plot = svgEl("svg", { viewBox: "0 0 1112 266", role: "img", "aria-label": "TCP 连接延迟走势图" });
  const defs = svgEl("defs", {});
  plot.append(defs);

  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const py = y(top * frac);
    plot.append(svgEl("line", { x1: left, x2: right, y1: py, y2: py, class: frac === 0 ? "grid-base" : "grid" }));
    plot.append(svgEl("text", { x: left - 8, y: py + 3.5, "text-anchor": "end" }, `${round1.format(top * frac)} ms`));
  }

  const fmtTime = viewSlots.length * step > 3600 ? calendar : clock;
  const tickCount = Math.min(7, Math.max(3, viewSlots.length));
  for (let t = 0; t < tickCount; t++) {
    const frac = t / (tickCount - 1);
    const idx = Math.round((viewSlots.length - 1) * frac);
    const dt = new Date((viewFrom + idx * step) * 1e3);
    plot.append(svgEl("text", {
      x: x(idx), y: 260,
      "text-anchor": t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle",
    }, fmtTime.format(dt)));
  }

  const dots = [];
  for (const t of activeTargets) {
    const gradId = `lg-${++gradientSeq}`;
    const grad = svgEl("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.append(svgEl("stop", { offset: "0%", "stop-color": t.color, "stop-opacity": "0.24" }));
    grad.append(svgEl("stop", { offset: "100%", "stop-color": t.color, "stop-opacity": "0.01" }));
    defs.append(grad);

    const drawSeg = (seg) => {
      if (seg.length === 1) {
        const dot = svgEl("circle", { cx: seg[0][0], cy: seg[0][1], r: 2.6, class: "sample" });
        dot.style.setProperty("--trace", t.color);
        plot.append(dot);
      } else if (seg.length > 1) {
        const strokeD = latencyState.smooth ? smoothPath(seg) : linearPath(seg);
        const areaD = `${strokeD} L ${seg[seg.length - 1][0].toFixed(1)},${base} L ${seg[0][0].toFixed(1)},${base} Z`;
        plot.append(svgEl("path", { d: areaD, fill: `url(#${gradId})`, class: "area" }));
        const path = svgEl("path", { d: strokeD, class: "stroke" });
        path.style.setProperty("--trace", t.color);
        plot.append(path);
      }
    };

    if (latencyState.connectGaps) {
      const allPts = [];
      viewSlots.forEach((p, idx) => {
        if (Number.isFinite(p?.[t.key])) allPts.push([x(idx), y(p[t.key])]);
      });
      drawSeg(allPts);
    } else {
      let seg = [];
      viewSlots.forEach((p, idx) => {
        if (Number.isFinite(p?.[t.key])) seg.push([x(idx), y(p[t.key])]);
        else { drawSeg(seg); seg = []; }
      });
      drawSeg(seg);
    }

    const activeDot = svgEl("circle", { cx: left, cy: base, r: 4.2, class: "cursor-dot" });
    activeDot.style.setProperty("--trace", t.color);
    dots.push({ ...t, el: activeDot });
  }

  const cursor = svgEl("line", { y1: topY, y2: base, class: "cursor" });
  plot.append(cursor);
  for (const d of dots) plot.append(d.el);
  plotWrap.append(plot);

  const tooltip = el("div", "chart-tooltip");
  plotWrap.append(tooltip);
  card.append(plotWrap);

  plot.addEventListener("pointermove", (ev) => {
    const ctm = plot.getScreenCTM()?.inverse();
    if (!ctm) return;
    const { x: px } = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm);
    const idx = Math.max(0, Math.min(viewSlots.length - 1, Math.round((px - left) / (right - left) * (viewSlots.length - 1))));
    const point = viewSlots[idx];
    const cx = x(idx);
    cursor.setAttribute("x1", String(cx));
    cursor.setAttribute("x2", String(cx));

    const dt = new Date((viewFrom + idx * step) * 1e3);
    const rows = [el("div", "tooltip-time", calendar.format(dt))];
    for (const d of dots) {
      const val = point?.[d.key];
      const fail = point?.[d.failKey];
      if (Number.isFinite(val)) {
        d.el.setAttribute("cx", String(cx));
        d.el.setAttribute("cy", String(y(val)));
        d.el.style.display = "";
      } else {
        d.el.style.display = "none";
      }
      const row = el("div", "tooltip-row");
      const nameWrap = el("span", "tooltip-name");
      nameWrap.style.setProperty("--trace", d.color);
      nameWrap.append(el("i"), el("span", "", d.name));
      const valText = Number.isFinite(val)
        ? `${round1.format(val)} ms${Number.isFinite(fail) && fail > 0 ? ` (${round1.format(fail * 100)}% 丢包)` : ""}`
        : (Number.isFinite(fail) && fail > 0 ? "超时 / 丢包" : "—");
      row.append(nameWrap, el("span", "tooltip-val", valText));
      rows.push(row);
    }
    tooltip.replaceChildren(...rows);

    const rect = plotWrap.getBoundingClientRect();
    const relX = ev.clientX - rect.left;
    const tipW = tooltip.offsetWidth || 168;
    const tipLeft = relX + 14 + tipW > rect.width ? Math.max(8, relX - tipW - 14) : Math.max(8, relX + 14);
    tooltip.style.left = `${tipLeft}px`;
    card.classList.add("is-inspecting");
  });

  plot.addEventListener("pointerleave", () => {
    card.classList.remove("is-inspecting");
  });

  return [bar, card];
}

function render(data) {
  lastPayload = data;
  document.documentElement.dataset.theme = data.theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.glass = data.glass ? "true" : "false";
  document.documentElement.dataset.font = data.font === "serif" ? "serif" : "sans";

  if (!data.history) {
    root.dataset.mode = "latency";
    root.replaceChildren(el("p", "chart-empty", "正在读取历史数据…"));
    return;
  }
  const { points, visible, from, to, step } = data.history;
  const node = data.node || null;
  const count = Math.ceil((to - from) / step);
  if (!Number.isInteger(count) || count <= 0 || count > 1000 || !Array.isArray(points) || !visible) return;

  const byTime = new Map(points.map((p) => [p.at, p]));
  const slots = Array.from({ length: count }, (_, i) => byTime.get(from + i * step));
  const mode = data.mode === "latency" ? "latency" : "performance";
  root.dataset.mode = mode;

  if (mode === "latency") {
    root.replaceChildren(...renderLatencyView(slots, from, step));
    return;
  }

  const pct = (n) => round1.format(n) + "%";
  const memSub = node && Number.isFinite(node.mem_total) ? `${formatBytes(node.mem_used)} / ${formatBytes(node.mem_total)}` : "";
  const diskSub = node && Number.isFinite(node.disk_total) ? `${formatBytes(node.disk_used)} / ${formatBytes(node.disk_total)}` : "";

  // 负载 6 图（3x2 网格）：CPU / 内存 / 磁盘 / 网络 / 系统负载 / 进程数
  const cards = [];
  if (visible.cpu) {
    cards.push(renderPerfCard({
      title: "CPU",
      seriesList: [{ key: "cpu", color: "var(--trace-cpu)" }],
      slots, from, step, limit: 100,
      formatAxis: (n) => Math.round(n) + "%",
      formatMain: (n) => round2.format(n) + "%",
    }));
  }
  if (visible.memory) {
    cards.push(renderPerfCard({
      title: "内存",
      seriesList: [{ key: "memory", color: "var(--trace-mem)" }],
      slots, from, step, limit: 100,
      formatAxis: (n) => Math.round(n) + "%",
      formatMain: pct,
      subText: memSub,
    }));
  }
  if (visible.disk) {
    cards.push(renderPerfCard({
      title: "磁盘",
      seriesList: [{ key: "disk", color: "var(--trace-disk)" }],
      slots, from, step, limit: 100,
      formatAxis: (n) => Math.round(n) + "%",
      formatMain: pct,
      subText: diskSub,
    }));
  }
  if (visible.speed) {
    cards.push(renderPerfCard({
      title: "网络",
      seriesList: [
        { key: "upload", color: "var(--trace-up)", prefix: "↑ " },
        { key: "download", color: "var(--trace-down)", prefix: "↓ " },
      ],
      slots, from, step, minCeiling: 1024,
      formatAxis: formatSpeed,
      formatMain: formatSpeed,
      fillArea: false,
    }));
  }
  if (visible.load !== false && visible.cpu) {
    cards.push(renderPerfCard({
      title: "系统负载",
      seriesList: [{ key: "load1", color: "var(--trace-load)" }],
      slots, from, step, minCeiling: 1,
      formatAxis: (n) => round2.format(n),
      formatMain: (n) => round2.format(n),
    }));
  }
  if (visible.processes !== false && visible.cpu) {
    cards.push(renderPerfCard({
      title: "进程数",
      seriesList: [{ key: "processes", color: "var(--trace-proc)" }],
      slots, from, step, minCeiling: 100,
      formatAxis: (n) => String(Math.round(n)),
      formatMain: (n) => String(Math.round(n)),
    }));
  }

  if (!cards.length) {
    root.replaceChildren(el("p", "chart-empty", "此节点暂无可展示的性能指标。"));
    return;
  }
  root.replaceChildren(...cards);
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.data?.kind !== "relaydock-monitoring:history") return;
  render(event.data);
});

new ResizeObserver(() => {
  const height = Math.ceil(root.getBoundingClientRect().height);
  window.parent.postMessage({ kind: "relaydock-monitoring:resize", detail: true, height }, "*");
}).observe(root);
