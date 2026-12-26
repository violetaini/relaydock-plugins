import "./charts.css";

const root = document.getElementById("charts");
const svgNS = "http://www.w3.org/2000/svg";

const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const komariDateTime = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true });
const round2 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const round1 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

// Komari chartHelper.ts: generateColor (OKLCH with HSL fallback)
function generateKomariColor(index, total) {
  const safeTotal = Math.max(1, total);
  const hue = (index * (360 / safeTotal)) % 360;
  const oklchColor = `oklch(0.7 0.2 ${hue} / .85)`;
  const hslFallback = `hsl(${hue}, 55%, 60%)`;
  if (typeof window !== "undefined" && window.CSS && CSS.supports("color", oklchColor)) {
    return oklchColor;
  }
  return hslFallback;
}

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

function makeIconSvg(paths) {
  const svg = svgEl("svg", { viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", class: "btn-icon", "aria-hidden": "true" });
  for (const d of paths) svg.append(svgEl("path", { d }));
  return svg;
}

const ICONS = {
  eye: () => makeIconSvg(["M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"]),
  eyeOff: () => makeIconSvg(["M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49", "M14.084 14.158a3 3 0 0 1-4.242-4.242", "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143", "m2 2 20 20"]),
  quarter: () => makeIconSvg(["M17 12H3", "m11 18 6-6-6-6", "M21 5v14"]),
  reset: () => makeIconSvg(["M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", "M8 16H3v5"]),
};

// Recharts "monotone" curve (Fritsch-Carlson monotone cubic Hermite spline)
function monotonePath(points) {
  const n = points.length;
  if (n < 2) return "";
  if (n === 2) return linearPath(points);

  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const slopes = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1][0] - points[i][0];
    dy[i] = points[i + 1][1] - points[i][1];
    slopes[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
  }

  const m = new Array(n);
  m[0] = slopes[0];
  m[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
  }

  let d = `M ${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3;
    const cp1x = points[i][0] + segDx;
    const cp1y = points[i][1] + m[i] * segDx;
    const cp2x = points[i + 1][0] - segDx;
    const cp2y = points[i + 1][1] - m[i + 1] * segDx;
    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${points[i + 1][0].toFixed(1)},${points[i + 1][1].toFixed(1)}`;
  }
  return d;
}

function linearPath(points) {
  return points.map(([px, py], idx) => `${idx === 0 ? "M" : "L"} ${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
}

/**
 * Komari RecordHelper.tsx cutPeakValues — exact 1-to-1 port:
 * 1. Spike detection & removal (windowSize=15, spikeThreshold=0.3)
 * 2. Forward EWMA smoothing & fill (alpha=0.1)
 */
function komariCutPeakValues(rows, keys, alpha = 0.1, windowSize = 15, spikeThreshold = 0.3) {
  if (!rows || rows.length === 0) return rows;
  const result = rows.map((r) => ({ ...r }));
  const halfWindow = Math.floor(windowSize / 2);

  for (const key of keys) {
    // Pass 1: detect & strip spike outliers (>30% deviation from neighbor mean)
    for (let i = 0; i < result.length; i++) {
      const currentValue = result[i][key];
      if (currentValue != null && typeof currentValue === "number" && Number.isFinite(currentValue)) {
        const neighborValues = [];
        for (let j = Math.max(0, i - halfWindow); j <= Math.min(result.length - 1, i + halfWindow); j++) {
          if (j === i) continue;
          const neighbor = result[j][key];
          if (neighbor != null && typeof neighbor === "number" && Number.isFinite(neighbor)) {
            neighborValues.push(neighbor);
          }
        }
        if (neighborValues.length >= 2) {
          const neighborMean = neighborValues.reduce((s, v) => s + v, 0) / neighborValues.length;
          if (neighborMean > 0) {
            if (Math.abs(currentValue - neighborMean) / neighborMean > spikeThreshold) {
              result[i][key] = null;
            }
          } else if (Math.abs(currentValue) > 10) {
            result[i][key] = null;
          }
        }
      }
    }

    // Pass 2: EWMA smoothing + filling null/stripped points with current EWMA
    let ewma = null;
    for (let i = 0; i < result.length; i++) {
      const currentValue = result[i][key];
      if (currentValue != null && typeof currentValue === "number" && Number.isFinite(currentValue)) {
        ewma = ewma === null
          ? Math.round(currentValue * 100) / 100
          : Math.round((alpha * currentValue + (1 - alpha) * ewma) * 100) / 100;
        result[i][key] = ewma;
      } else if (ewma !== null) {
        result[i][key] = ewma;
      }
    }
  }
  return result;
}

/**
 * Komari RecordHelper.tsx interpolateNullsLinear — exact 1-to-1 port:
 * Interpolates short non-drop sampling gaps while preserving explicit drop nulls.
 */
function komariInterpolateNullsLinear(rows, keys, { maxGapMultiplier = 6, minCapMs = 120_000, maxCapMs = 1_800_000 } = {}) {
  if (!rows || rows.length === 0 || !keys.length) return rows;
  const out = rows.map((r) => ({ ...r }));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  for (const key of keys) {
    const validIdx = [];
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][key];
      if (typeof v === "number" && Number.isFinite(v)) validIdx.push(i);
    }
    if (validIdx.length < 2) continue;

    const gaps = [];
    for (let s = 0; s < validIdx.length - 1; s++) {
      const dt = rows[validIdx[s + 1]].time - rows[validIdx[s]].time;
      if (Number.isFinite(dt) && dt > 0) gaps.push(dt);
    }
    if (!gaps.length) continue;
    gaps.sort((a, b) => a - b);
    const median = gaps[(gaps.length / 2) | 0];
    const perKeyMaxGap = clamp(median * maxGapMultiplier, minCapMs, maxCapMs);

    for (let s = 0; s < validIdx.length - 1; s++) {
      const i0 = validIdx[s];
      const i1 = validIdx[s + 1];
      const t0 = rows[i0].time;
      const t1 = rows[i1].time;
      if (t1 <= t0 || t1 - t0 > perKeyMaxGap) continue;
      const v0 = rows[i0][key];
      const v1 = rows[i1][key];
      for (let j = i0 + 1; j < i1; j++) {
        const ratio = (rows[j].time - t0) / (t1 - t0);
        out[j][key] = v0 + (v1 - v0) * ratio;
      }
    }
  }
  return out;
}

// Recharts-style clean 4-interval Y-axis ceiling (e.g. 40, 80, 100, 120, 160, 200, 240, 300, 360, 400...)
function niceMax(maxVal, minCeiling = 10) {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return minCeiling;
  if (maxVal <= minCeiling) return minCeiling;
  const pow = 10 ** Math.floor(Math.log10(maxVal));
  const scaled = maxVal / pow;
  const steps = [1.2, 1.6, 2, 2.4, 3, 3.6, 4, 4.8, 6, 8, 10];
  const step = steps.find((s) => scaled <= s) ?? 10;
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
    cursor.style.display = inspecting || values.length > 0 ? "" : "none";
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

// Komari PingChart.tsx 默认状态：cutPeak=false, connectBreaks=false
const latencyState = {
  cutPeak: false,
  connectBreaks: false,
  brushStart: 0,
  brushEnd: 1,
  hidden: new Set(),
};
let lastPayload = null;

function buildKomariMidData(history, slots, from, step) {
  const rawTasks = Array.isArray(history.ping_tasks) ? history.ping_tasks : [];
  const rawPingPoints = Array.isArray(history.ping_points) ? history.ping_points : [];

  let targets;
  let rows;
  const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "time", "_fail", "toString", "valueOf"]);
  const safeTasks = rawTasks.filter((task) => task && typeof task.key === "string" && task.key.length > 0 && !FORBIDDEN_KEYS.has(task.key));
  if (safeTasks.length > 0) {
    const pingByAt = new Map(rawPingPoints.map((p) => [p.at, p]));
    targets = safeTasks.map((task, idx) => ({
      key: task.key,
      name: typeof task.name === "string" && task.name ? task.name : task.key,
      type: task.type || "tcp",
      color: generateKomariColor(idx, safeTasks.length),
    }));
    rows = slots.map((legacy, i) => {
      const at = from + i * step;
      const pp = pingByAt.get(at);
      const row = { time: at * 1000, _fail: Object.create(null) };
      for (const t of targets) {
        const hasLat = pp?.latency && Object.hasOwn(pp.latency, t.key) && Number.isFinite(pp.latency[t.key]);
        const hasFail = pp?.failed && Object.hasOwn(pp.failed, t.key) && Number.isFinite(pp.failed[t.key]);
        if (hasLat) {
          row[t.key] = pp.latency[t.key];
          if (hasFail) row._fail[t.key] = pp.failed[t.key];
        } else if (hasFail && pp.failed[t.key] > 0) {
          // 显式丢包 -> Komari 的 rec.value < 0 ? null : rec.value
          row[t.key] = null;
          row._fail[t.key] = pp.failed[t.key];
        } else if (legacy) {
          const lower = String(t.name || "").toLowerCase();
          if (lower.includes("cloudflare")) {
            if (Number.isFinite(legacy.cloudflare)) row[t.key] = legacy.cloudflare;
            else if (Number.isFinite(legacy.cloudflare_failure) && legacy.cloudflare_failure > 0) row[t.key] = null;
            if (Number.isFinite(legacy.cloudflare_failure)) row._fail[t.key] = legacy.cloudflare_failure;
          } else if (lower.includes("阿里") || lower.includes("alidns")) {
            if (Number.isFinite(legacy.alidns)) row[t.key] = legacy.alidns;
            else if (Number.isFinite(legacy.alidns_failure) && legacy.alidns_failure > 0) row[t.key] = null;
            if (Number.isFinite(legacy.alidns_failure)) row._fail[t.key] = legacy.alidns_failure;
          }
        }
      }
      return row;
    });
  } else {
    targets = [
      { key: "cloudflare", name: "Cloudflare", type: "tcp", color: generateKomariColor(0, 2) },
      { key: "alidns", name: "阿里云 DNS", type: "tcp", color: generateKomariColor(1, 2) },
    ];
    rows = slots.map((p, i) => {
      const row = { time: (from + i * step) * 1000, _fail: {} };
      if (Number.isFinite(p?.cloudflare)) row.cloudflare = p.cloudflare;
      else if (Number.isFinite(p?.cloudflare_failure) && p.cloudflare_failure > 0) row.cloudflare = null;
      if (Number.isFinite(p?.cloudflare_failure)) row._fail.cloudflare = p.cloudflare_failure;

      if (Number.isFinite(p?.alidns)) row.alidns = p.alidns;
      else if (Number.isFinite(p?.alidns_failure) && p.alidns_failure > 0) row.alidns = null;
      if (Number.isFinite(p?.alidns_failure)) row._fail.alidns = p.alidns_failure;
      return row;
    });
  }

  return { targets, rows };
}

function makeInfoBadge(text) {
  const badge = el("span", "komari-info-badge", "i");
  badge.title = text;
  badge.setAttribute("aria-label", text);
  return badge;
}

function renderLatencyView(history, slots, from, step) {
  const { targets, rows: midData } = buildKomariMidData(history, slots, from, step);
  const keys = targets.map((t) => t.key);

  // Komari PingChart.tsx lines 132-168: EXACT processing pipeline!
  let full = midData.map((r) => ({ ...r }));
  if (latencyState.cutPeak) {
    full = komariCutPeakValues(full, keys, 0.1, 15, 0.3);
  }
  // 暂存 -1/丢包 导致的显式 null 值（注意：当 cutPeak=true 时，EWMA 已填充，preservedNulls 为空）
  const preservedNulls = new Set();
  full.forEach((d, i) => {
    for (const key of keys) {
      if (d[key] === null) preservedNulls.add(`${i}-${key}`);
    }
  });
  full = komariInterpolateNullsLinear(full, keys, {
    maxGapMultiplier: 6,
    minCapMs: 2 * 60_000,
    maxCapMs: 30 * 60_000,
  });
  full.forEach((d, i) => {
    for (const key of keys) {
      if (preservedNulls.has(`${i}-${key}`)) d[key] = null;
    }
  });

  const totalCount = full.length;
  const startIdx = Math.max(0, Math.min(totalCount - 2, Math.floor(latencyState.brushStart * (totalCount - 1))));
  const endIdx = Math.max(startIdx + 1, Math.min(totalCount - 1, Math.ceil(latencyState.brushEnd * (totalCount - 1))));
  const viewRows = full.slice(startIdx, endIdx + 1);
  const rawViewRows = midData.slice(startIdx, endIdx + 1);
  const isZoomed = latencyState.brushStart > 0.005 || latencyState.brushEnd < 0.995;

  // 统计每个目标在当前 timeRange 内的最新延迟与丢包率（与 Komari calculateTaskStats 一致，始终基于原始样本）
  const stats = targets.map((t) => {
    let latestMs = null;
    let totalSamples = 0;
    let failSum = 0;
    for (const r of rawViewRows) {
      const v = r[t.key];
      const f = r._fail?.[t.key];
      if (Number.isFinite(v)) {
        latestMs = v;
        totalSamples++;
        if (Number.isFinite(f)) failSum += f;
      } else if (v === null || (Number.isFinite(f) && f > 0)) {
        totalSamples++;
        failSum += Number.isFinite(f) ? f : 1;
      }
    }
    const lossPct = totalSamples > 0 ? (failSum / totalSamples) * 100 : 0;
    return { ...t, latestMs, lossPct };
  });

  // 1. 顶部目标胶囊栏（Komari 风格：选中带 2px 彩色外框 + 8px 柔和光晕，隐藏去边框）
  const bar = el("section", "latency-targets-bar");
  bar.setAttribute("aria-label", "延迟监测目标");
  const pillRow = el("div", "latency-pills-row");
  for (const item of stats) {
    const isVisible = !latencyState.hidden.has(item.key);
    const pill = el("button", "latency-target-pill" + (isVisible ? " is-visible" : " is-muted"));
    pill.type = "button";
    pill.style.setProperty("--trace", item.color);
    pill.setAttribute("aria-pressed", String(isVisible));
    pill.title = `${item.name} (${String(item.type || "tcp").toUpperCase()})`;
    const metaText = item.latestMs != null
      ? `${item.latestMs.toFixed(1)} ms | ${item.lossPct.toFixed(1)}%`
      : (item.lossPct > 0 ? `— | ${item.lossPct.toFixed(1)}%` : "不可用");
    pill.append(
      el("span", "latency-target-name", item.name),
      el("span", "latency-target-meta", metaText)
    );
    pill.addEventListener("click", () => {
      if (latencyState.hidden.has(item.key)) latencyState.hidden.delete(item.key);
      else latencyState.hidden.add(item.key);
      if (lastPayload) render(lastPayload);
    });
    pillRow.append(pill);
  }
  bar.append(pillRow, makeInfoBadge("丢包率基于所选时间区间内的原始探测结果计算，平滑与连接断点仅影响图表视觉展示。"));

  // 2. 单张毛玻璃延迟图卡（Komari PingChart.tsx 1-to-1）
  const card = el("section", "chart-card latency-chart-card");
  const controls = el("div", "latency-controls");
  const toggles = el("div", "latency-toggles");

  const makeSwitch = (label, tip, pressed, onToggle) => {
    const wrap = el("span", "komari-switch-wrap");
    const btn = el("button", "komari-switch");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(pressed));
    btn.append(el("span", "komari-switch-track"), el("span", "", label));
    btn.addEventListener("click", () => {
      onToggle();
      if (lastPayload) render(lastPayload);
    });
    wrap.append(btn, makeInfoBadge(tip));
    return wrap;
  };

  toggles.append(
    makeSwitch(
      "平滑",
      "使用 EWMA（α=0.1）与滑动窗口削峰（阈值 30%）过滤突变尖峰并平滑曲线，同时平滑填充短暂空值。",
      latencyState.cutPeak,
      () => { latencyState.cutPeak = !latencyState.cutPeak; }
    ),
    makeSwitch(
      "连接断点",
      "启用后跨过断点连成连续曲线，并用对应颜色的半透明全高垂直参考线标出每个断点位置；仅影响视觉，不影响丢包率计算。",
      latencyState.connectBreaks,
      () => { latencyState.connectBreaks = !latencyState.connectBreaks; }
    )
  );

  const actions = el("div", "latency-actions");
  const visibleCount = targets.filter((t) => !latencyState.hidden.has(t.key)).length;
  const allVisible = targets.length > 0 && visibleCount === targets.length;
  const toggleAllBtn = el("button", "latency-action-btn");
  toggleAllBtn.type = "button";
  toggleAllBtn.append(allVisible ? ICONS.eyeOff() : ICONS.eye(), el("span", "", allVisible ? "隐藏全部" : "显示全部"));
  toggleAllBtn.addEventListener("click", () => {
    if (allVisible) targets.forEach((t) => latencyState.hidden.add(t.key));
    else latencyState.hidden.clear();
    if (lastPayload) render(lastPayload);
  });

  const zoomBtn = el("button", "latency-action-btn");
  zoomBtn.type = "button";
  zoomBtn.append(isZoomed ? ICONS.reset() : ICONS.quarter(), el("span", "", isZoomed ? "重置范围" : "四分之一"));
  zoomBtn.addEventListener("click", () => {
    if (isZoomed) {
      latencyState.brushStart = 0;
      latencyState.brushEnd = 1;
    } else {
      latencyState.brushStart = 0.75;
      latencyState.brushEnd = 1;
    }
    if (lastPayload) render(lastPayload);
  });

  actions.append(toggleAllBtn, zoomBtn);
  controls.append(toggles, actions);
  card.append(controls);

  if (!targets.length) {
    card.append(el("p", "chart-empty", "暂无延迟监测任务"));
    return [bar, card];
  }

  const activeTargets = stats.filter((t) => !latencyState.hidden.has(t.key));
  const allValues = activeTargets.flatMap((t) =>
    viewRows.map((r) => r[t.key]).filter((v) => typeof v === "number" && Number.isFinite(v))
  );

  const top = niceMax(Math.max(...allValues, 0), 40);
  // Komari Recharts margin & mirror YAxis inside left edge
  const left = 18, right = 1098, topY = 10, base = 250, height = base - topY;
  const x = (i) => left + (right - left) * i / Math.max(1, viewRows.length - 1);
  const y = (v) => base - height * Math.max(0, Math.min(v, top)) / top;

  const plotWrap = el("div", "plot-wrap");
  const plot = svgEl("svg", { viewBox: "0 0 1112 276", role: "img", "aria-label": "延迟走势图" });

  // Horizontal dashed grid + mirrored Y-axis ticks INSIDE the left axis line (Komari mirror={true}!)
  plot.append(svgEl("line", { x1: left, x2: left, y1: topY, y2: base, class: "axis-y" }));
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const py = y(top * frac);
    plot.append(svgEl("line", { x1: left, x2: right, y1: py, y2: py, class: frac === 0 ? "grid-base" : "grid" }));
    plot.append(svgEl("line", { x1: left, x2: left + 5, y1: py, y2: py, class: "axis-tick" }));
    plot.append(svgEl("text", { x: left + 7, y: py + 3.5, "text-anchor": "start", class: "yaxis-label" }, String(Math.round(top * frac))));
  }

  // X-axis time ticks (Komari format)
  const spanSec = viewRows.length * step;
  const fmtTime = spanSec > 3600 ? komariDateTime : clock;
  const tickCount = Math.min(10, Math.max(viewRows.length >= 2 ? 2 : 1, Math.floor(viewRows.length / 5)));
  for (let t = 0; t < tickCount; t++) {
    const frac = tickCount === 1 ? 0 : t / (tickCount - 1);
    const idx = Math.round((viewRows.length - 1) * frac);
    const dt = new Date(viewRows[idx].time);
    plot.append(svgEl("text", {
      x: x(idx), y: 268,
      "text-anchor": tickCount === 1 || t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle",
    }, fmtTime.format(dt)));
  }

  // 1. Komari breakPoints ReferenceLine (PingChart.tsx lines 206-235 & 456-465):
  // ONLY when connectBreaks is ON: draw full-height translucent vertical line in task's color at every valid->null transition!
  if (latencyState.connectBreaks && viewRows.length >= 2) {
    for (const t of activeTargets) {
      for (let i = 1; i < viewRows.length; i++) {
        const prev = viewRows[i - 1][t.key];
        const curr = viewRows[i][t.key];
        const isBreak = (curr === null || curr === undefined) && prev !== null && prev !== undefined;
        if (isBreak) {
          const px = x(i);
          const refLine = svgEl("line", {
            x1: px, x2: px, y1: topY, y2: base,
            class: "break-ref-line",
          });
          refLine.style.setProperty("--trace", t.color);
          plot.append(refLine);
        }
      }
    }
  }

  // 2. Komari Lines (PingChart.tsx lines 466-478): type="monotone", strokeWidth=2, dot=false, connectNulls={connectBreaks}
  const dots = [];
  for (const t of activeTargets) {
    const drawSeg = (seg) => {
      if (seg.length === 1) {
        const dot = svgEl("circle", { cx: seg[0][0], cy: seg[0][1], r: 2, class: "sample" });
        dot.style.setProperty("--trace", t.color);
        plot.append(dot);
      } else if (seg.length > 1) {
        const path = svgEl("path", { d: monotonePath(seg), class: "stroke stroke-latency" });
        path.style.setProperty("--trace", t.color);
        plot.append(path);
      }
    };

    if (latencyState.connectBreaks) {
      const allPts = [];
      viewRows.forEach((r, idx) => {
        if (typeof r[t.key] === "number" && Number.isFinite(r[t.key])) allPts.push([x(idx), y(r[t.key])]);
      });
      drawSeg(allPts);
    } else {
      let seg = [];
      viewRows.forEach((r, idx) => {
        if (typeof r[t.key] === "number" && Number.isFinite(r[t.key])) {
          seg.push([x(idx), y(r[t.key])]);
        } else {
          drawSeg(seg);
          seg = [];
        }
      });
      drawSeg(seg);
    }

    const activeDot = svgEl("circle", { cx: left, cy: base, r: 3.8, class: "cursor-dot" });
    activeDot.style.setProperty("--trace", t.color);
    dots.push({ ...t, el: activeDot });
  }

  for (const d of dots) plot.append(d.el);
  plotWrap.append(plot);

  const tooltip = el("div", "chart-tooltip");
  plotWrap.append(tooltip);
  card.append(plotWrap);

  // 3. Komari Brush bar (PingChart.tsx lines 479-521: height=30, translucent purple fill + crisp left/right thumbs)
  if (totalCount > 6) {
    const brushTrack = el("div", "latency-brush");
    brushTrack.setAttribute("role", "group");
    brushTrack.setAttribute("aria-label", "时间范围缩放条");
    const brushSelection = el("div", "latency-brush-selection");
    brushSelection.style.left = `${(latencyState.brushStart * 100).toFixed(2)}%`;
    brushSelection.style.width = `${Math.max(4, (latencyState.brushEnd - latencyState.brushStart) * 100).toFixed(2)}%`;
    const handleL = el("span", "latency-brush-handle is-left");
    const handleR = el("span", "latency-brush-handle is-right");
    brushSelection.append(handleL, handleR);
    brushTrack.append(brushSelection);

    let dragMode = null;
    let dragOriginX = 0;
    let initStart = 0;
    let initEnd = 1;

    const startDrag = (mode, ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dragMode = mode;
      dragOriginX = ev.clientX;
      initStart = latencyState.brushStart;
      initEnd = latencyState.brushEnd;
      brushTrack.setPointerCapture(ev.pointerId);
    };

    handleL.addEventListener("pointerdown", (ev) => startDrag("left", ev));
    handleR.addEventListener("pointerdown", (ev) => startDrag("right", ev));
    brushSelection.addEventListener("pointerdown", (ev) => startDrag("move", ev));
    brushTrack.addEventListener("pointerdown", (ev) => {
      if (ev.target !== brushTrack) return;
      const rect = brushTrack.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      const half = Math.max(0.08, (latencyState.brushEnd - latencyState.brushStart) / 2);
      latencyState.brushStart = Math.max(0, Math.min(1 - half * 2, frac - half));
      latencyState.brushEnd = Math.min(1, latencyState.brushStart + half * 2);
      if (lastPayload) render(lastPayload);
    });
    brushTrack.addEventListener("pointermove", (ev) => {
      if (!dragMode) return;
      const rect = brushTrack.getBoundingClientRect();
      const delta = (ev.clientX - dragOriginX) / Math.max(1, rect.width);
      const minSpan = Math.max(0.06, 4 / totalCount);
      if (dragMode === "left") {
        latencyState.brushStart = Math.max(0, Math.min(initEnd - minSpan, initStart + delta));
      } else if (dragMode === "right") {
        latencyState.brushEnd = Math.min(1, Math.max(initStart + minSpan, initEnd + delta));
      } else if (dragMode === "move") {
        const span = initEnd - initStart;
        const nextStart = Math.max(0, Math.min(1 - span, initStart + delta));
        latencyState.brushStart = nextStart;
        latencyState.brushEnd = nextStart + span;
      }
      brushSelection.style.left = `${(latencyState.brushStart * 100).toFixed(2)}%`;
      brushSelection.style.width = `${Math.max(4, (latencyState.brushEnd - latencyState.brushStart) * 100).toFixed(2)}%`;
    });
    const endDrag = (ev) => {
      if (!dragMode) return;
      dragMode = null;
      if (brushTrack.hasPointerCapture(ev.pointerId)) brushTrack.releasePointerCapture(ev.pointerId);
      if (lastPayload) render(lastPayload);
    };
    brushTrack.addEventListener("pointerup", endDrag);
    brushTrack.addEventListener("pointercancel", endDrag);
    card.append(brushTrack);
  }

  plot.addEventListener("pointermove", (ev) => {
    const ctm = plot.getScreenCTM()?.inverse();
    if (!ctm) return;
    const { x: px } = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm);
    const idx = Math.max(0, Math.min(viewRows.length - 1, Math.round((px - left) / (right - left) * (viewRows.length - 1))));
    const cx = x(idx);
    const row = viewRows[idx];
    const rawRow = rawViewRows[idx];

    const dt = new Date(row.time);
    const rowsDom = [el("div", "tooltip-time", komariDateTime.format(dt))];
    for (const d of dots) {
      const val = row[d.key];
      const rawVal = rawRow?.[d.key];
      const fail = rawRow?._fail?.[d.key];
      if (typeof val === "number" && Number.isFinite(val)) {
        d.el.setAttribute("cx", String(cx));
        d.el.setAttribute("cy", String(y(val)));
        d.el.style.display = "";
      } else {
        d.el.style.display = "none";
      }
      const tr = el("div", "tooltip-row");
      const nameWrap = el("span", "tooltip-name");
      nameWrap.style.setProperty("--trace", d.color);
      nameWrap.append(el("i"), el("span", "", d.name));
      const valWrap = el("span", "tooltip-val");
      if (typeof val === "number" && Number.isFinite(val)) {
        valWrap.textContent = `${val.toFixed(1)} ms`;
        if (Number.isFinite(fail) && fail > 0) {
          valWrap.append(el("span", "tooltip-loss", ` (${(fail * 100).toFixed(1)}% 丢包)`));
        }
      } else if (rawVal === null || (Number.isFinite(fail) && fail > 0)) {
        valWrap.textContent = "超时 / 丢包";
        valWrap.classList.add("is-drop");
      } else {
        valWrap.textContent = "—";
      }
      tr.append(nameWrap, valWrap);
      rowsDom.push(tr);
    }
    tooltip.replaceChildren(...rowsDom);

    const rect = plotWrap.getBoundingClientRect();
    const relX = ev.clientX - rect.left;
    const tipW = tooltip.offsetWidth || 184;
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
    root.replaceChildren(...renderLatencyView(data.history, slots, from, step));
    return;
  }

  const pct = (n) => round1.format(n) + "%";
  const memSub = node && Number.isFinite(node.mem_total) ? `${formatBytes(node.mem_used)} / ${formatBytes(node.mem_total)}` : "";
  const diskSub = node && Number.isFinite(node.disk_total) ? `${formatBytes(node.disk_used)} / ${formatBytes(node.disk_total)}` : "";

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

function notifyResize() {
  const height = Math.max(Math.ceil(root.getBoundingClientRect().height), Math.ceil(root.scrollHeight));
  if (height > 0) {
    const targetOrigin = window.location.origin && window.location.origin !== "null" ? window.location.origin : "*";
    window.parent.postMessage({ kind: "relaydock-monitoring:resize", detail: true, height: height + 4 }, targetOrigin);
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.data?.kind !== "relaydock-monitoring:history") return;
  if (window.location.origin && window.location.origin !== "null" && event.origin !== window.location.origin) return;
  render(event.data);
  requestAnimationFrame(() => notifyResize());
});

new ResizeObserver(() => {
  notifyResize();
}).observe(root);
