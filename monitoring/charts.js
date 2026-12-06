import "./charts.css";

const root = document.getElementById("charts");
const svgNS = "http://www.w3.org/2000/svg";
const series = {
  cpu: "CPU", memory: "内存", disk: "磁盘", upload: "上传", download: "下载",
  cloudflare: "Cloudflare", alidns: "阿里云 DNS",
  cloudflare_failure: "Cloudflare", alidns_failure: "阿里云 DNS",
};
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const rounding = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

function speed(value) {
  if (value >= 1024 ** 2) return rounding.format(value / 1024 ** 2) + " MiB/s";
  if (value >= 1024) return rounding.format(value / 1024) + " KiB/s";
  return rounding.format(value) + " B/s";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgNode(tag, attributes, text) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text != null) node.textContent = text;
  return node;
}

function renderCard({ title, metrics, slots, from, step, limit, format, formatTime }) {
  const card = element("section", "chart-card");
  card.append(element("h2", "", title));
  const legend = element("div", "chart-legend");
  const entries = metrics.map((key, i) => {
    const item = element("span", "legend-item series-" + i);
    const value = element("strong", "legend-value", "—");
    item.append(element("i", "legend-dot"), element("span", "", series[key]), value);
    legend.append(item);
    return { key, value };
  });
  card.append(legend);

  const maxima = metrics.flatMap((key) => slots.map((p) => p?.[key]).filter(Number.isFinite));
  if (!maxima.length) {
    card.append(element("p", "chart-empty", "此时段尚无采样数据"));
    return card;
  }
  const max = limit ?? Math.max(...maxima, 1);
  const top = limit ?? (max <= 10 ? 10 : Math.ceil(max / 10 ** Math.floor(Math.log10(max))) * 10 ** Math.floor(Math.log10(max)));
  const left = 76, right = 580, base = 150, height = 140;
  const x = (index) => left + (right - left) * index / Math.max(1, slots.length - 1);
  const y = (value) => base - height * value / top;
  const plot = svgNode("svg", { viewBox: "0 0 594 178", role: "img", "aria-label": title + "走势图" });
  for (const fraction of [0, .25, .5, .75, 1]) {
    const pos = y(top * fraction);
    plot.append(svgNode("line", { x1: left, x2: right, y1: pos, y2: pos, class: "grid" }));
    plot.append(svgNode("text", { x: left - 8, y: pos + 4, "text-anchor": "end" }, format(top * fraction)));
  }
  for (const fraction of [0, .5, 1]) {
    const index = Math.round((slots.length - 1) * fraction);
    const time = new Date((from + index * step) * 1e3);
    plot.append(svgNode("text", {
      x: x(index), y: 174, "text-anchor": fraction === 0 ? "start" : fraction === 1 ? "end" : "middle",
    }, formatTime.format(time)));
  }

  entries.forEach(({ key }, color) => {
    let segment = [];
    const draw = () => {
      if (segment.length === 1) {
        const [cx, cy] = segment[0];
        plot.append(svgNode("circle", { cx, cy, r: 2.5, class: "sample series-" + color }));
      }
      if (segment.length > 1) {
        plot.append(svgNode("polyline", { points: segment.map((point) => point.join(",")).join(" "), class: "stroke series-" + color }));
      }
      segment = [];
    };
    slots.forEach((p, i) => {
      if (Number.isFinite(p?.[key])) segment.push([x(i), y(p[key])]);
      else draw();
    });
    draw();
  });

  const cursor = svgNode("line", { y1: base - height, y2: base, class: "cursor" });
  plot.append(cursor);
  card.append(plot);
  const footer = element("div", "chart-footer");
  const time = element("time");
  const slider = element("input", "chart-slider");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(slots.length - 1);
  slider.setAttribute("aria-label", title + "采样时刻");
  footer.append(slider, time);
  card.append(footer);
  const last = slots.findLastIndex((p) => entries.some(({ key }) => Number.isFinite(p?.[key])));
  function select(index) {
    const point = slots[index];
    slider.value = String(index);
    const date = new Date((from + step * index) * 1e3);
    time.dateTime = date.toISOString();
    time.textContent = calendar.format(date);
    slider.setAttribute("aria-valuetext", time.textContent);
    cursor.setAttribute("x1", x(index));
    cursor.setAttribute("x2", x(index));
    for (const { key, value } of entries) {
      value.textContent = Number.isFinite(point?.[key]) ? format(point[key]) : "—";
    }
  }
  select(last);
  slider.addEventListener("input", () => select(Number(slider.value)));
  plot.addEventListener("pointermove", (event) => {
    const transform = plot.getScreenCTM()?.inverse();
    if (!transform) return;
    const { x: position } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform);
    const index = Math.round((position - left) / (right - left) * (slots.length - 1));
    select(Math.max(0, Math.min(index, slots.length - 1)));
  });
  return card;
}

function render(data) {
  document.documentElement.dataset.theme = data.theme === "dark" ? "dark" : "light";
  if (!data.history) {
    root.replaceChildren(element("p", "chart-empty", "正在读取历史数据…"));
    return;
  }
  const { points, visible, from, to, step } = data.history;
  const count = Math.ceil((to - from) / step);
  if (!Number.isInteger(count) || count <= 0 || count > 1000 || !Array.isArray(points) || !visible) return;
  const byTime = new Map(points.map((p) => [p.at, p]));
  const slots = Array.from({ length: count }, (_, i) => byTime.get(from + i * step));
  const formatTime = to - from > 3600 ? calendar : clock;
  const percent = (n) => rounding.format(n) + "%";
  const latencyCharts = [
    { title: "TCP 连接延迟", metrics: ["cloudflare", "alidns"], format: (n) => rounding.format(n) + " ms" },
    { title: "探测失败率", metrics: ["cloudflare_failure", "alidns_failure"], limit: 1, format: (n) => rounding.format(n * 100) + "%" },
  ];
  const performanceCharts = [
    { title: "CPU", metrics: visible.cpu ? ["cpu"] : [], limit: 100, format: percent },
    { title: "内存", metrics: visible.memory ? ["memory"] : [], limit: 100, format: percent },
    { title: "磁盘", metrics: visible.disk ? ["disk"] : [], limit: 100, format: percent },
    { title: "节点网速", metrics: visible.speed ? ["download", "upload"] : [], format: speed },
  ];
  root.dataset.mode = data.mode === "latency" ? "latency" : "performance";
  const charts = data.mode === "latency" ? latencyCharts : data.mode === "performance" ? performanceCharts : [...latencyCharts, ...performanceCharts];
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
