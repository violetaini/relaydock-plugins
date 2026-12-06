import "./charts.css";

const root = document.getElementById("charts");
const svgNS = "http://www.w3.org/2000/svg";
const seriesLabel = {
  cpu: "CPU",
  memory: "内存",
  disk: "磁盘",
  upload: "上传",
  download: "下载",
  cloudflare: "Cloudflare",
  alidns: "阿里云 DNS",
  cloudflare_failure: "Cloudflare",
  alidns_failure: "阿里云 DNS",
};

const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const rounding = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const shortRound = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

function speed(value) {
  if (value >= 1024 ** 2) return shortRound.format(value / 1024 ** 2) + " MB/s";
  if (value >= 1024) return shortRound.format(value / 1024) + " KB/s";
  return shortRound.format(value) + " B/s";
}

function bytes(value) {
  if (!Number.isFinite(value)) return "";
  if (value >= 1024 ** 3) return rounding.format(value / 1024 ** 3) + " GB";
  if (value >= 1024 ** 2) return rounding.format(value / 1024 ** 2) + " MB";
  if (value >= 1024) return shortRound.format(value / 1024) + " KB";
  return Math.round(value) + " B";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgNode(tag, attributes, text) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text != null) node.textContent = text;
  return node;
}

let gradientSeq = 0;

function renderCard({ title, metrics, colors, slots, from, step, limit, format, formatTime, subtitle }) {
  const card = element("section", "chart-card");
  const header = element("div", "chart-header");
  const titleWrap = element("div", "chart-title-wrap");
  titleWrap.append(element("h2", "", title));
  const hoverTime = element("time", "chart-hover-time");
  titleWrap.append(hoverTime);

  const legend = element("div", "chart-legend");
  const showSeriesName = metrics.length > 1;
  const entries = metrics.map((key, i) => {
    const colorVar = colors?.[i] ?? `var(--trace-${i})`;
    const item = element("span", "legend-item");
    item.style.setProperty("--trace", colorVar);
    const value = element("strong", "legend-value", "—");
    if (showSeriesName) {
      item.append(element("i", "legend-dot"), element("span", "legend-label", seriesLabel[key] || key), value);
    } else {
      item.append(value);
    }
    legend.append(item);
    return { key, value, colorVar };
  });
  if (subtitle) {
    const subWrap = element("div", "");
    subWrap.append(legend, element("span", "legend-sub", subtitle));
    header.append(titleWrap, subWrap);
  } else {
    header.append(titleWrap, legend);
  }
  card.append(header);

  const maxima = metrics.flatMap((key) => slots.map((p) => p?.[key]).filter(Number.isFinite));
  if (!maxima.length) {
    card.append(element("p", "chart-empty", "此时段尚无采样数据"));
    return card;
  }

  const max = limit ?? Math.max(...maxima, 1);
  const top = limit ?? (max <= 10 ? 10 : Math.ceil(max / 10 ** Math.floor(Math.log10(max))) * 10 ** Math.floor(Math.log10(max)));
  const left = 58, right = 582, topY = 10, base = 152, height = base - topY;
  const x = (index) => left + (right - left) * index / Math.max(1, slots.length - 1);
  const y = (value) => base - height * Math.max(0, Math.min(value, top)) / top;

  const plotWrap = element("div", "plot-wrap");
  const plot = svgNode("svg", { viewBox: "0 0 594 176", role: "img", "aria-label": title + "走势图" });
  const defs = svgNode("defs", {});
  plot.append(defs);

  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    const pos = y(top * fraction);
    plot.append(svgNode("line", {
      x1: left, x2: right, y1: pos, y2: pos,
      class: fraction === 0 ? "grid-base" : "grid",
    }));
    plot.append(svgNode("text", { x: left - 8, y: pos + 3.5, "text-anchor": "end" }, format(top * fraction)));
  }

  const tickFractions = slots.length > 4 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];
  for (const fraction of tickFractions) {
    const index = Math.round((slots.length - 1) * fraction);
    const time = new Date((from + index * step) * 1e3);
    plot.append(svgNode("text", {
      x: x(index), y: 171,
      "text-anchor": fraction === 0 ? "start" : fraction === 1 ? "end" : "middle",
    }, formatTime.format(time)));
  }

  const dots = [];
  entries.forEach(({ key, colorVar }) => {
    const gradId = `g-${++gradientSeq}`;
    const grad = svgNode("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.append(svgNode("stop", { offset: "0%", "stop-color": colorVar, "stop-opacity": "0.34" }));
    grad.append(svgNode("stop", { offset: "100%", "stop-color": colorVar, "stop-opacity": "0.02" }));
    defs.append(grad);

    let segment = [];
    const flush = () => {
      if (segment.length === 1) {
        const [cx, cy] = segment[0];
        const dot = svgNode("circle", { cx, cy, r: 2.5, class: "sample" });
        dot.style.setProperty("--trace", colorVar);
        plot.append(dot);
      } else if (segment.length > 1) {
        const firstX = segment[0][0];
        const lastX = segment[segment.length - 1][0];
        const areaD = `M ${firstX},${base} ` +
          segment.map(([px, py]) => `L ${px},${py}`).join(" ") +
          ` L ${lastX},${base} Z`;
        plot.append(svgNode("path", { d: areaD, fill: `url(#${gradId})`, class: "area" }));
        const line = svgNode("polyline", {
          points: segment.map((pt) => pt.join(",")).join(" "),
          class: "stroke",
        });
        line.style.setProperty("--trace", colorVar);
        plot.append(line);
      }
      segment = [];
    };

    slots.forEach((p, i) => {
      if (Number.isFinite(p?.[key])) segment.push([x(i), y(p[key])]);
      else flush();
    });
    flush();

    const activeDot = svgNode("circle", { cx: left, cy: base, r: 4, class: "cursor-dot" });
    activeDot.style.setProperty("--trace", colorVar);
    dots.push({ key, el: activeDot });
  });

  const cursor = svgNode("line", { y1: topY, y2: base, class: "cursor" });
  plot.append(cursor);
  for (const { el } of dots) plot.append(el);
  plotWrap.append(plot);

  const slider = element("input", "chart-slider");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(slots.length - 1);
  slider.setAttribute("aria-label", title + "采样时刻");
  plotWrap.append(slider);
  card.append(plotWrap);

  const last = Math.max(0, slots.findLastIndex((p) => entries.some(({ key }) => Number.isFinite(p?.[key]))));

  function select(index, inspecting = false) {
    const safeIndex = Math.max(0, Math.min(index, slots.length - 1));
    const point = slots[safeIndex];
    slider.value = String(safeIndex);
    const date = new Date((from + step * safeIndex) * 1e3);
    hoverTime.dateTime = date.toISOString();
    hoverTime.textContent = calendar.format(date);
    slider.setAttribute("aria-valuetext", hoverTime.textContent);
    const cx = x(safeIndex);
    cursor.setAttribute("x1", String(cx));
    cursor.setAttribute("x2", String(cx));
    for (const { key, value } of entries) {
      value.textContent = Number.isFinite(point?.[key]) ? format(point[key]) : "—";
    }
    for (const { key, el } of dots) {
      if (Number.isFinite(point?.[key])) {
        el.setAttribute("cx", String(cx));
        el.setAttribute("cy", String(y(point[key])));
        el.style.display = "";
      } else {
        el.style.display = "none";
      }
    }
    card.classList.toggle("is-inspecting", inspecting);
  }

  select(last, false);

  slider.addEventListener("input", () => select(Number(slider.value), true));
  slider.addEventListener("blur", () => select(last, false));
  plot.addEventListener("pointermove", (event) => {
    const transform = plot.getScreenCTM()?.inverse();
    if (!transform) return;
    const { x: position } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform);
    const index = Math.round((position - left) / (right - left) * (slots.length - 1));
    select(index, true);
  });
  plot.addEventListener("pointerleave", () => select(last, false));

  return card;
}

function render(data) {
  document.documentElement.dataset.theme = data.theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.glass = data.glass ? "true" : "false";
  document.documentElement.dataset.font = data.font === "serif" ? "serif" : "sans";

  if (!data.history) {
    root.replaceChildren(element("p", "chart-empty", "正在读取历史数据…"));
    return;
  }
  const { points, visible, from, to, step } = data.history;
  const node = data.node || null;
  const count = Math.ceil((to - from) / step);
  if (!Number.isInteger(count) || count <= 0 || count > 1000 || !Array.isArray(points) || !visible) return;
  const byTime = new Map(points.map((p) => [p.at, p]));
  const slots = Array.from({ length: count }, (_, i) => byTime.get(from + i * step));
  const formatTime = to - from > 3600 ? calendar : clock;
  const percent = (n) => shortRound.format(n) + "%";

  const memSub = node && Number.isFinite(node.mem_total) ? `${bytes(node.mem_used)} / ${bytes(node.mem_total)}` : "";
  const diskSub = node && Number.isFinite(node.disk_total) ? `${bytes(node.disk_used)} / ${bytes(node.disk_total)}` : "";

  const latencyCharts = [
    {
      title: "TCP 连接延迟",
      metrics: ["cloudflare", "alidns"],
      colors: ["var(--trace-3)", "var(--trace-2)"],
      format: (n) => shortRound.format(n) + " ms",
    },
    {
      title: "探测失败率",
      metrics: ["cloudflare_failure", "alidns_failure"],
      colors: ["var(--trace-1)", "var(--trace-4)"],
      limit: 1,
      format: (n) => shortRound.format(n * 100) + "%",
    },
  ];
  const performanceCharts = [
    { title: "CPU", metrics: visible.cpu ? ["cpu"] : [], colors: ["var(--trace-0)"], limit: 100, format: percent },
    { title: "内存", metrics: visible.memory ? ["memory"] : [], colors: ["var(--trace-1)"], limit: 100, format: percent, subtitle: memSub },
    { title: "磁盘", metrics: visible.disk ? ["disk"] : [], colors: ["var(--trace-2)"], limit: 100, format: percent, subtitle: diskSub },
    { title: "节点网速", metrics: visible.speed ? ["download", "upload"] : [], colors: ["var(--trace-3)", "var(--trace-4)"], format: speed },
  ];

  root.dataset.mode = data.mode === "latency" ? "latency" : "performance";
  const charts = data.mode === "latency"
    ? latencyCharts
    : data.mode === "performance"
      ? performanceCharts
      : [...latencyCharts, ...performanceCharts];

  if (!charts.some(({ metrics }) => metrics.length)) {
    root.replaceChildren(element("p", "chart-empty", "此节点暂无可展示的性能指标。"));
    return;
  }
  root.replaceChildren(...charts.filter(({ metrics }) => metrics.length)
    .map((chart) => renderCard({ ...chart, slots, from, step, formatTime })));
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.data?.kind !== "relaydock-monitoring:history") return;
  render(event.data);
});
new ResizeObserver(() => {
  window.parent.postMessage({ kind: "relaydock-monitoring:resize", detail: true, height: Math.ceil(root.getBoundingClientRect().height) }, "*");
}).observe(root);
