import { Terminal } from "@xterm/xterm";
import { WebglAddon } from "@xterm/addon-webgl";
import { createInputPreview } from "./input-preview.js";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";
import { createIcon } from "./icons.js";

const DEFAULT_QUICK_COMMANDS = [
  { id: "sys-overview", label: "系统概览", command: "uptime && free -h && df -h /" },
  { id: "ls-la", label: "ls -la", command: "ls -la" },
  { id: "df-h", label: "df -h", command: "df -h" },
  { id: "ports", label: "监听端口", command: "ss -tulpn" },
  { id: "top-mem", label: "内存排行", command: "ps aux --sort=-%mem | head -n 11" },
  { id: "logs", label: "最近日志", command: "journalctl -n 50 --no-pager" },
  { id: "docker-ps", label: "docker ps", command: "docker ps" },
  { id: "bbr", label: "BBR", command: "sysctl net.ipv4.tcp_congestion_control net.core.default_qdisc" },
];

function normalizeQuickCommands(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  for (let i = 0; i < input.length && out.length < 24; i++) {
    const raw = input[i];
    if (!raw || typeof raw !== "object") continue;
    const command = typeof raw.command === "string" ? raw.command.replace(/\r?\n$/, "").trim() : "";
    const label = typeof raw.label === "string" ? raw.label.trim() : "";
    if (!command) continue;
    out.push({
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `cmd-${i}`,
      label: (label || command).slice(0, 32),
      command: command.slice(0, 500),
    });
  }
  return out;
}

const MOBILE_KEYS = [
  { label: "Esc", seq: "\x1b", title: "Escape" },
  { label: "Tab", seq: "\t", title: "Tab 补全" },
  { label: "^C", seq: "\x03", title: "Ctrl+C 中断" },
  { label: "^D", seq: "\x04", title: "Ctrl+D 退出" },
  { label: "^L", seq: "\x0c", title: "Ctrl+L 清屏" },
  { label: "↑", seq: "\x1b[A", title: "上一条历史" },
  { label: "↓", seq: "\x1b[B", title: "下一条历史" },
  { label: "←", seq: "\x1b[D", title: "左移" },
  { label: "→", seq: "\x1b[C", title: "右移" },
  { label: "/", seq: "/", title: "斜杠 /" },
  { label: "-", seq: "-", title: "连字符 -" },
  { label: "|", seq: "|", title: "管道 |" },
  { label: "~", seq: "~", title: "主目录 ~" },
];

function applyModifiers(input, ctrlActive, altActive) {
  if (input.length !== 1 || (!ctrlActive && !altActive)) {
    return { text: input, usedCtrl: false, usedAlt: false };
  }
  let text = input;
  let usedCtrl = false;
  if (ctrlActive) {
    const code = text.toUpperCase().charCodeAt(0);
    if (code >= 65 && code <= 90) {
      text = String.fromCharCode(code - 64);
      usedCtrl = true;
    } else if (text === "[") {
      text = "\x1b";
      usedCtrl = true;
    } else if (text === "\\") {
      text = "\x1c";
      usedCtrl = true;
    } else if (text === "]") {
      text = "\x1d";
      usedCtrl = true;
    }
  }
  const usedAlt = altActive;
  if (altActive) text = `\x1b${text}`;
  return { text, usedCtrl, usedAlt };
}

function classifyFileKind(entry) {
  if (entry.is_dir) return "dir";
  if (entry.is_link) return "link";
  const lower = String(entry.name || "").toLowerCase();
  if (/\.(zip|tar|gz|tgz|bz2|xz|7z|rar|zst)$/.test(lower)) return "archive";
  if (/\.(png|jpe?g|gif|svg|webp|ico|bmp)$/.test(lower)) return "image";
  if (/\.(ya?ml|json|toml|conf|ini|env|sh|bash|zsh|py|go|ts|tsx|js|jsx|service|nginx|caddyfile|dockerfile)$/.test(lower) || lower === "dockerfile" || lower === "makefile") {
    return "code";
  }
  if (/\.(md|txt|log|csv|out|err)$/.test(lower)) return "doc";
  return "plain";
}

function entryIconName(kind) {
  if (kind === "dir") return "folder";
  if (kind === "link") return "link2";
  if (kind === "archive") return "fileArchive";
  if (kind === "image") return "fileImage";
  if (kind === "code") return "fileCode2";
  if (kind === "doc") return "fileText";
  return "file";
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(1)} ${units[idx]}`;
}

function buildBreadcrumbs(dir) {
  if (!dir || dir === "~" || !dir.startsWith("/")) return [];
  const parts = dir.split("/").filter(Boolean);
  const crumbs = [{ label: "/", path: "/" }];
  let acc = "";
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

function posixQuote(val) {
  return `'${String(val).replace(/'/g, "'\\''")}'`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createActionButton({ label, icon, title, className = "rd-btn", text, onClick }) {
  const button = el("button", className);
  button.type = "button";
  if (label) button.setAttribute("aria-label", label);
  if (title) button.title = title;
  if (icon) button.appendChild(createIcon(icon, 14));
  if (text !== undefined) button.appendChild(text);
  button.addEventListener("click", onClick);
  return button;
}

const rootHost = document.querySelector("#terminal");
const root = el("div", "rd-webssh-root");
rootHost.appendChild(root);

// Detect narrow/touch viewport
const isCompact = typeof window.matchMedia === "function"
  ? window.matchMedia("(max-width: 959px)").matches
  : false;
const isTouchLike = typeof window.matchMedia === "function"
  ? window.matchMedia("(max-width: 959px), (pointer: coarse)").matches
  : false;

const appState = {
  attached: false,
  hostMode: false, // becomes true on host-state
  serverName: "Agent WebSSH",
  status: { enabled: true, plugin_enabled: true, agent_state: "ready", ready: true, files_supported: false },
  terminalState: "idle",
  disconnected: false,
  manualDisconnected: false,
  canReconnect: false,
  canReconnectOnEnter: false,
  reconnectIn: null,
  statusTone: "",
  statusLabel: "未连接",
  blockedText: "",
  messageText: "",
  clipboardMessage: "",
  saving: false,

  filesOpen: false, // ALWAYS collapsed by default
  quickOpen: !isCompact,
  quickCommands: DEFAULT_QUICK_COMMANDS.map((item) => ({ ...item })),
  moreOpen: false,
  vkeysOpen: isTouchLike,
  searchOpen: false,
  searchQuery: "",
  searchCaseSensitive: false,
  ctrlMod: false,
  altMod: false,

  currentDir: "~",
  pathInput: "~",
  parentDir: "",
  entries: [],
  filesLoadedOnce: false,
  filesLoading: false,
  initialFilesRequested: false,
  fileError: "",
  transferStatus: "",
  fileFilter: "",
  fileFilterOpen: false,
  creatingFolder: false,
  renamingPath: null,
  renameValue: "",
  confirmDeletePath: null,
};

let activePort = null;
let requestCounter = 0;

// Build Topbar (Option A: grouped & refined)
const topbar = el("div", "rd-topbar");
const identity = el("div", "rd-identity");
const statusDot = el("span", "rd-dot");
const serverTitleEl = el("strong", "rd-server-name", appState.serverName);
const statusPill = el("span", "rd-status-pill", "未连接");
statusPill.setAttribute("role", "status");
const rttBadge = el("span", "rd-rtt");
rttBadge.title = "浏览器经主控到 Agent 的往返延迟";
rttBadge.hidden = true;
identity.append(statusDot, serverTitleEl, statusPill, rttBadge);

const actionsBar = el("div", "rd-actions");
const quickBtn = createActionButton({
  label: "快捷指令",
  icon: "zap",
  className: "rd-btn rd-desktop-only rd-btn-quick",
  title: "快捷指令（可在「系统设置 → 基础」编辑）",
  text: el("span", "rd-label-desktop", "快捷指令"),
  onClick: () => {
    appState.quickOpen = !appState.quickOpen;
    renderChrome();
  },
});
const filesToggleBtn = createActionButton({
  label: "文件管理",
  icon: "folderOpen",
  text: el("span", undefined, "文件管理"),
  onClick: () => toggleFilesDrawer(),
});
const vkeysBtn = createActionButton({
  label: "虚拟按键",
  icon: "keyboard",
  title: "移动端 SSH 虚拟按键栏",
  text: el("span", "rd-label-desktop", "按键"),
  onClick: () => {
    appState.vkeysOpen = !appState.vkeysOpen;
    renderChrome();
  },
});
const dividerView = el("span", "rd-divider rd-desktop-only");
dividerView.setAttribute("aria-hidden", "true");
const searchToggleBtn = createActionButton({
  label: "搜索终端",
  icon: "search",
  className: "rd-btn rd-btn-icon",
  title: "搜索终端 (Ctrl+F)",
  onClick: () => {
    appState.searchOpen = !appState.searchOpen;
    renderChrome();
    if (appState.searchOpen) searchInput.focus();
    else terminal.focus();
  },
});
const clearBtn = createActionButton({
  label: "清空屏幕",
  icon: "eraser",
  className: "rd-btn rd-btn-icon",
  title: "清空终端屏幕",
  onClick: () => {
    terminal.clear();
    terminal.focus();
  },
});
const fullscreenBtn = createActionButton({
  label: "全屏",
  icon: "maximize",
  className: "rd-btn rd-btn-icon rd-desktop-only",
  title: "全屏显示",
  onClick: () => activePort?.postMessage({ type: "fullscreen" }),
});
const dividerSession = el("span", "rd-divider rd-desktop-only");
dividerSession.setAttribute("aria-hidden", "true");
const disconnectBtn = createActionButton({
  label: "断开连接",
  icon: "x",
  className: "rd-btn rd-btn-disconnect",
  title: "断开连接",
  text: el("span", undefined, "断开"),
  onClick: () => activePort?.postMessage({ type: "disconnect" }),
});
const reconnectBtn = createActionButton({
  label: "重新连接",
  icon: "plugZap",
  className: "rd-btn is-primary",
  text: el("span", undefined, "重新连接"),
  onClick: () => activePort?.postMessage({ type: "connect" }),
});
const enableNodeBtn = createActionButton({
  label: "启用此 Agent 的 WebSSH",
  text: el("span", undefined, "启用此 Agent 的 WebSSH"),
  onClick: () => activePort?.postMessage({ type: "node-toggle" }),
});
const moreWrap = el("div", "rd-more-wrap");
const moreBtn = createActionButton({
  label: "更多操作",
  icon: "moreHorizontal",
  className: "rd-btn rd-btn-icon",
  title: "更多操作",
  onClick: (e) => {
    e.stopPropagation();
    appState.moreOpen = !appState.moreOpen;
    renderChrome();
  },
});
moreBtn.setAttribute("aria-haspopup", "menu");
const moreMenu = el("div", "rd-more-menu");
moreMenu.setAttribute("role", "menu");
moreMenu.hidden = true;
const disableNodeMenuItem = el("button", "rd-more-item is-danger");
disableNodeMenuItem.type = "button";
disableNodeMenuItem.setAttribute("role", "menuitem");
disableNodeMenuItem.append(createIcon("power", 13), el("span", undefined, "关闭此 Agent 的 WebSSH"));
disableNodeMenuItem.addEventListener("click", () => {
  appState.moreOpen = false;
  renderChrome();
  activePort?.postMessage({ type: "node-toggle" });
});
moreMenu.appendChild(disableNodeMenuItem);
moreWrap.append(moreBtn, moreMenu);

document.addEventListener("mousedown", (e) => {
  if (appState.moreOpen && !moreWrap.contains(e.target)) {
    appState.moreOpen = false;
    renderChrome();
  }
});
document.addEventListener("keydown", (e) => {
  if (appState.moreOpen && e.key === "Escape") {
    appState.moreOpen = false;
    renderChrome();
  }
});

actionsBar.append(
  quickBtn, filesToggleBtn, vkeysBtn,
  dividerView, searchToggleBtn, clearBtn, fullscreenBtn,
  dividerSession, disconnectBtn, reconnectBtn, enableNodeBtn, moreWrap,
);
topbar.append(identity, actionsBar);
topbar.hidden = true; // stays hidden unless host-state arrives (preserves v1 test frames cleanly!)

// Quick commands bar (desktop-only, dynamically rebuilt from hostState.quickCommands)
const quickBar = el("div", "rd-quick-bar rd-desktop-only");
const quickCmdsWrap = el("div", "rd-quick-cmds");
quickBar.appendChild(quickCmdsWrap);
quickBar.hidden = true;

let renderedQuickCommandsKey = "";
function renderQuickCommands() {
  const key = JSON.stringify(appState.quickCommands);
  if (key !== renderedQuickCommandsKey) {
    renderedQuickCommandsKey = key;
    quickCmdsWrap.replaceChildren();
    for (const item of appState.quickCommands) {
      const chip = el("button", "rd-chip", item.label);
      chip.type = "button";
      chip.title = item.command;
      chip.addEventListener("click", () => {
        const text = item.command.endsWith("\n") ? item.command : `${item.command}\n`;
        sendInput(text);
        terminal.focus();
      });
      quickCmdsWrap.appendChild(chip);
    }
  }
  const isOnline = appState.terminalState === "online";
  for (const chip of quickCmdsWrap.querySelectorAll(".rd-chip")) {
    chip.disabled = !isOnline;
  }
}

// Notices
const blockedBanner = el("div", "rd-notice");
blockedBanner.setAttribute("role", "status");
blockedBanner.hidden = true;
const msgBanner = el("div", "rd-notice");
msgBanner.setAttribute("role", "status");
msgBanner.hidden = true;

// Main workbench
const workbench = el("div", "rd-workbench");
const terminalShell = el("div", "rd-terminal-shell");
const stage = el("div", "rd-stage");
const xtermMount = el("div", "rd-xterm-mount");

// Floating Search Box
const floatingSearch = el("div", "rd-floating-search");
floatingSearch.setAttribute("role", "search");
floatingSearch.setAttribute("aria-label", "终端输出搜索");
floatingSearch.hidden = true;
const searchInput = el("input");
searchInput.placeholder = "搜索输出...";
searchInput.setAttribute("aria-label", "搜索终端输出");
searchInput.maxLength = 256;
searchInput.addEventListener("input", () => {
  appState.searchQuery = searchInput.value;
});
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runFind(e.shiftKey ? "prev" : "next");
  } else if (e.key === "Escape") {
    appState.searchOpen = false;
    renderChrome();
    terminal.focus();
  }
});
const caseBtn = el("button", "rd-search-btn", "Aa");
caseBtn.type = "button";
caseBtn.title = "区分大小写";
caseBtn.setAttribute("aria-label", "区分大小写");
caseBtn.addEventListener("click", () => {
  appState.searchCaseSensitive = !appState.searchCaseSensitive;
  caseBtn.classList.toggle("is-active", appState.searchCaseSensitive);
});
const prevBtn = createActionButton({
  label: "查找上一个",
  icon: "chevronUp",
  className: "rd-search-btn",
  title: "上一个 (Shift+Enter)",
  onClick: () => runFind("prev"),
});
const nextBtn = createActionButton({
  label: "查找下一个",
  icon: "chevronDown",
  className: "rd-search-btn",
  title: "下一个 (Enter)",
  onClick: () => runFind("next"),
});
const closeSearchBtn = createActionButton({
  label: "关闭搜索",
  icon: "x",
  className: "rd-search-btn",
  title: "关闭 (Esc)",
  onClick: () => {
    appState.searchOpen = false;
    renderChrome();
    terminal.focus();
  },
});
floatingSearch.append(searchInput, caseBtn, prevBtn, nextBtn, closeSearchBtn);

// Right-edge Komari drawer tab
const drawerTab = el("button", "rd-drawer-tab");
drawerTab.type = "button";
drawerTab.hidden = true;
drawerTab.addEventListener("click", () => toggleFilesDrawer());

stage.append(xtermMount, floatingSearch, drawerTab);

// Mobile virtual SSH key strip
const vkeysBar = el("div", "rd-vkeys");
vkeysBar.setAttribute("role", "toolbar");
vkeysBar.setAttribute("aria-label", "SSH 虚拟快捷按键");
vkeysBar.hidden = true;
const ctrlKeyBtn = el("button", "rd-vkey", "Ctrl");
ctrlKeyBtn.type = "button";
ctrlKeyBtn.addEventListener("mousedown", (e) => e.preventDefault());
ctrlKeyBtn.addEventListener("click", () => {
  appState.ctrlMod = !appState.ctrlMod;
  renderChrome();
  terminal.focus();
});
const altKeyBtn = el("button", "rd-vkey", "Alt");
altKeyBtn.type = "button";
altKeyBtn.addEventListener("mousedown", (e) => e.preventDefault());
altKeyBtn.addEventListener("click", () => {
  appState.altMod = !appState.altMod;
  renderChrome();
  terminal.focus();
});
vkeysBar.append(ctrlKeyBtn, altKeyBtn);
for (const keyItem of MOBILE_KEYS) {
  const btn = el("button", "rd-vkey", keyItem.label);
  btn.type = "button";
  btn.title = keyItem.title;
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("click", () => {
    const mod = applyModifiers(keyItem.seq, appState.ctrlMod, appState.altMod);
    if (mod.usedCtrl) appState.ctrlMod = false;
    if (mod.usedAlt) appState.altMod = false;
    sendInput(mod.text);
    renderChrome();
    terminal.focus();
  });
  vkeysBar.appendChild(btn);
}
const pasteVkeyBtn = el("button", "rd-vkey is-paste");
pasteVkeyBtn.type = "button";
pasteVkeyBtn.title = "粘贴剪贴板";
pasteVkeyBtn.appendChild(createIcon("clipboard", 12));
pasteVkeyBtn.appendChild(document.createTextNode("粘贴"));
pasteVkeyBtn.addEventListener("mousedown", (e) => e.preventDefault());
pasteVkeyBtn.addEventListener("click", () => {
  activePort?.postMessage({ type: "clipboard-paste" });
});
vkeysBar.appendChild(pasteVkeyBtn);

const footerBar = el("div", "rd-footer");
const footerStatus = el("span", "rd-footer-security");
footerStatus.setAttribute("role", "status");
const footerMeta = el("div", "rd-footer-meta");
const footerHint = el("span", "rd-footer-hint");
const rttDetail = el("span", "rd-rtt-detail");
rttDetail.hidden = true;
footerMeta.append(footerHint, rttDetail);
footerBar.append(footerStatus, footerMeta);
footerBar.hidden = true;

terminalShell.append(stage, vkeysBar, footerBar);

// Komari File Manager Drawer (hidden by default)
const filesPane = el("section", "rd-files-pane");
filesPane.setAttribute("aria-label", "远程文件管理");
filesPane.hidden = true;

const filesHeader = el("div", "rd-files-header");
const filesTitle = el("div", "rd-files-title");
const filesTitleStrong = el("strong");
filesTitleStrong.appendChild(createIcon("server", 14));
filesTitleStrong.appendChild(el("span", undefined, "文件管理"));
const closeFilesBtn = createActionButton({
  label: "收起文件浏览器",
  icon: "panelRightClose",
  className: "rd-icon-btn",
  title: "收起文件浏览器",
  onClick: () => {
    appState.filesOpen = false;
    renderChrome();
    filesToggleBtn.focus();
  },
});
filesTitle.append(filesTitleStrong, closeFilesBtn);

const pathForm = el("form", "rd-path-bar");
const upDirBtn = createActionButton({
  label: "上级目录",
  icon: "arrowUp",
  className: "rd-icon-btn",
  title: "返回上级目录",
  onClick: () => requestFilesList(appState.parentDir),
});
const pathField = el("div", "rd-path-field");
const pathInput = el("input");
pathInput.setAttribute("aria-label", "远程目录路径");
pathInput.placeholder = "/root";
pathInput.value = "~";
pathInput.addEventListener("input", () => {
  appState.pathInput = pathInput.value;
});
const goDirBtn = createActionButton({
  label: "跳转目录",
  icon: "arrowRight",
  className: "rd-icon-btn",
  title: "跳转到此路径",
  onClick: () => {},
});
goDirBtn.type = "submit";
pathField.append(pathInput, goDirBtn);
const refreshDirBtn = createActionButton({
  label: "刷新目录",
  icon: "refreshCw",
  className: "rd-icon-btn",
  title: "刷新目录",
  onClick: () => requestFilesList(appState.currentDir),
});
pathForm.addEventListener("submit", (e) => {
  e.preventDefault();
  requestFilesList(pathInput.value);
});
pathForm.append(upDirBtn, pathField, refreshDirBtn);

const breadcrumbsBar = el("div", "rd-breadcrumbs");
breadcrumbsBar.setAttribute("aria-label", "目录面包屑");
breadcrumbsBar.hidden = true;

const filesTools = el("div", "rd-files-tools");
const homeBtn = createActionButton({
  label: "主目录",
  icon: "home",
  className: "rd-icon-btn",
  title: "返回主目录 (~)",
  onClick: () => requestFilesList("~"),
});
const mkdirBtn = createActionButton({
  label: "新建文件夹",
  icon: "folderPlus",
  className: "rd-icon-btn",
  title: "新建文件夹",
  onClick: () => {
    appState.creatingFolder = !appState.creatingFolder;
    newFolderInput.value = "";
    renderFilesPane();
    if (appState.creatingFolder) newFolderInput.focus();
  },
});
const uploadBtn = createActionButton({
  label: "上传文件",
  icon: "upload",
  className: "rd-icon-btn is-upload",
  title: "上传文件",
  onClick: () => uploadInput.click(),
});
const uploadInput = el("input");
uploadInput.type = "file";
uploadInput.multiple = true;
uploadInput.hidden = true;
uploadInput.setAttribute("aria-label", "选择上传文件");
uploadInput.addEventListener("change", () => {
  if (uploadInput.files?.length) uploadFilesList(uploadInput.files);
  uploadInput.value = "";
});
const cdTerminalBtn = createActionButton({
  label: "在终端进入此目录",
  icon: "terminal",
  className: "rd-icon-btn",
  title: "在终端进入此目录 (cd)",
  onClick: () => {
    sendInput(`cd ${posixQuote(appState.currentDir)}\n`);
    terminal.focus();
  },
});
const filterToggleBtn = createActionButton({
  label: "筛选文件",
  icon: "search",
  className: "rd-icon-btn",
  title: "筛选当前目录",
  onClick: () => {
    appState.fileFilterOpen = !appState.fileFilterOpen;
    if (!appState.fileFilterOpen) {
      appState.fileFilter = "";
      filterInput.value = "";
    }
    renderFilesPane();
    if (appState.fileFilterOpen) filterInput.focus();
  },
});
const filesCountEl = el("span", "rd-files-count", "0 项");
filesTools.append(homeBtn, mkdirBtn, uploadBtn, el("span", "rd-divider-v"), cdTerminalBtn, filterToggleBtn, filesCountEl, uploadInput);

const filterRow = el("label", "rd-filter-row");
filterRow.appendChild(createIcon("search", 13));
const filterInput = el("input");
filterInput.type = "search";
filterInput.setAttribute("aria-label", "筛选文件或目录");
filterInput.placeholder = "过滤当前目录文件名...";
filterInput.addEventListener("input", () => {
  appState.fileFilter = filterInput.value;
  renderFilesList();
});
filterRow.appendChild(filterInput);
filterRow.hidden = true;

filesHeader.append(filesTitle, pathForm, breadcrumbsBar, filesTools, filterRow);

// Inline mkdir form
const mkdirForm = el("div", "rd-inline-form");
mkdirForm.hidden = true;
const newFolderInput = el("input");
newFolderInput.setAttribute("aria-label", "新文件夹名称");
newFolderInput.placeholder = "输入文件夹名称...";
newFolderInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    submitMkdir();
  } else if (e.key === "Escape") {
    appState.creatingFolder = false;
    renderFilesPane();
  }
});
const createFolderBtn = el("button", "rd-mini-btn is-primary", "创建");
createFolderBtn.type = "button";
createFolderBtn.addEventListener("click", submitMkdir);
const cancelFolderBtn = el("button", "rd-mini-btn", "取消");
cancelFolderBtn.type = "button";
cancelFolderBtn.addEventListener("click", () => {
  appState.creatingFolder = false;
  renderFilesPane();
});
mkdirForm.append(newFolderInput, createFolderBtn, cancelFolderBtn);

const transferBar = el("div", "rd-transfer-bar");
transferBar.setAttribute("role", "status");
transferBar.hidden = true;

const fileErrorBanner = el("div", "rd-notice");
fileErrorBanner.setAttribute("role", "alert");
fileErrorBanner.hidden = true;

const fileScroll = el("div", "rd-file-scroll");

filesPane.addEventListener("dragover", (e) => {
  if (!appState.status.files_supported || !appState.status.ready || !appState.filesLoadedOnce || appState.filesLoading) return;
  e.preventDefault();
  filesPane.classList.add("is-drag-active");
});
filesPane.addEventListener("dragleave", () => filesPane.classList.remove("is-drag-active"));
filesPane.addEventListener("drop", (e) => {
  e.preventDefault();
  filesPane.classList.remove("is-drag-active");
  if (appState.status.files_supported && appState.status.ready && appState.filesLoadedOnce && !appState.filesLoading && e.dataTransfer?.files?.length) {
    uploadFilesList(e.dataTransfer.files);
  }
});

filesPane.append(filesHeader, mkdirForm, transferBar, fileErrorBanner, fileScroll);
workbench.append(terminalShell, filesPane);
root.append(topbar, quickBar, blockedBanner, msgBanner, workbench);

// Initialize XTerm with Komari Theme
const terminal = new Terminal({
  allowProposedApi: false,
  disableStdin: true,
  cursorBlink: true,
  cursorStyle: "bar",
  cursorWidth: 2,
  rightClickSelectsWord: false,
  scrollback: 5000,
  fontSize: 14,
  fontFamily: "'Cascadia Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  theme: {
    background: "#060807",
    foreground: "#d6e2db",
    cursor: "#6cd3a4",
    selectionBackground: "rgba(108, 211, 164, 0.35)",
    selectionForeground: "#f3fbf7",
    selectionInactiveBackground: "rgba(108, 211, 164, 0.22)",
    scrollbarSliderBackground: "#2d3c35",
    scrollbarSliderHoverBackground: "#3d5248",
    scrollbarSliderActiveBackground: "#46c08a",
  },
});
const fit = new FitAddon();
const searchAddon = new SearchAddon();
terminal.loadAddon(fit);
terminal.loadAddon(searchAddon);
terminal.open(xtermMount);
terminal.parser.registerOscHandler(8, () => true);
terminal.parser.registerOscHandler(52, () => true);

const preview = createInputPreview(terminal);
function enableAcceleration() {
  // Keep the built-in renderer on browsers without WebGL2 or after context loss.
  let addon;
  try {
    addon = new WebglAddon();
    addon.onContextLoss(() => addon.dispose());
    terminal.loadAddon(addon);
    terminal.refresh(0, terminal.rows - 1);
  } catch {
    addon?.dispose();
  }
}

let online = false;
let selectionRevision = 0;
let nextCopyId = 0;
let pendingCopy;

function refit() {
  try {
    fit.fit();
  } catch {
    // Ignore hidden intermediate frame
  }
}

const observer = new ResizeObserver(refit);
observer.observe(xtermMount);

function runFind(direction) {
  if (!appState.searchQuery) return;
  const opts = { caseSensitive: appState.searchCaseSensitive };
  if (direction === "prev") searchAddon.findPrevious(appState.searchQuery, opts);
  else searchAddon.findNext(appState.searchQuery, opts);
}

function sendInput(data) {
  if (!online || !activePort || !data) return;
  preview.reset();
  activePort.postMessage({ type: "input", data });
}

function requestFilesList(targetDir) {
  if (!activePort) return;
  appState.filesLoading = true;
  appState.fileError = "";
  renderFilesPane();
  const requestId = ++requestCounter;
  activePort.postMessage({ type: "files-list", requestId, path: targetDir || "~" });
}

function submitMkdir() {
  const trimmed = newFolderInput.value.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed || !activePort) return;
  const base = appState.currentDir === "/" ? "" : appState.currentDir;
  const targetPath = `${base}/${trimmed}`;
  appState.fileError = "";
  const requestId = ++requestCounter;
  activePort.postMessage({ type: "files-mkdir", requestId, path: targetPath });
}

async function uploadFilesList(fileList) {
  if (!activePort) return;
  const uploadDir = appState.currentDir === "~" ? "" : appState.currentDir;
  if (!uploadDir.startsWith("/")) {
    appState.fileError = "请先加载或进入目标绝对路径后再上传文件。";
    renderFilesPane();
    return;
  }
  const items = Array.from(fileList);
  const packed = [];
  const transferables = [];
  for (const file of items) {
    const buffer = await file.arrayBuffer();
    packed.push({ name: file.name, type: file.type, buffer });
    transferables.push(buffer);
  }
  const requestId = ++requestCounter;
  activePort.postMessage({ type: "files-upload", requestId, dir: uploadDir, files: packed }, transferables);
}

function toggleFilesDrawer() {
  appState.filesOpen = !appState.filesOpen;
  if (appState.filesOpen && appState.status.ready && appState.status.files_supported && !appState.initialFilesRequested) {
    appState.initialFilesRequested = true;
    requestFilesList("~");
  }
  renderChrome();
  requestAnimationFrame(refit);
}

function renderChrome() {
  if (!appState.hostMode) return;
  topbar.hidden = false;
  footerBar.hidden = false;

  const isOnline = appState.terminalState === "online";
  const tone = appState.statusTone || "";
  statusDot.className = "rd-dot" + (tone ? " " + tone : "");
  // Option A hides the redundant "已连接" pill while online — the pulsing dot + live RTT pill convey status.
  statusPill.hidden = isOnline;
  statusPill.className = "rd-status-pill" + (tone ? " " + tone : "");
  statusPill.textContent = appState.statusLabel || "未连接";
  serverTitleEl.textContent = appState.serverName || "Agent WebSSH";

  const isConnOrOnline = isOnline || appState.terminalState === "connecting";
  disconnectBtn.hidden = !isConnOrOnline;
  reconnectBtn.hidden = !appState.canReconnect;
  reconnectBtn.disabled = appState.saving;

  quickBtn.hidden = !appState.status.ready;
  quickBtn.classList.toggle("is-active", appState.quickOpen);
  vkeysBtn.hidden = !appState.status.ready;
  vkeysBtn.classList.toggle("is-active", appState.vkeysOpen);

  dividerView.hidden = !isOnline;
  searchToggleBtn.hidden = !isOnline;
  searchToggleBtn.classList.toggle("is-active", appState.searchOpen);
  clearBtn.hidden = !isOnline;
  fullscreenBtn.hidden = !isOnline;

  filesToggleBtn.hidden = !(appState.status.files_supported || appState.filesOpen);
  filesToggleBtn.classList.toggle("is-active", appState.filesOpen);
  filesToggleBtn.setAttribute("aria-expanded", String(appState.filesOpen));

  const nodeEnabled = Boolean(appState.status.enabled);
  enableNodeBtn.hidden = nodeEnabled;
  enableNodeBtn.disabled = appState.saving;
  moreWrap.hidden = !nodeEnabled;
  if (!nodeEnabled) appState.moreOpen = false;
  moreBtn.classList.toggle("is-active", appState.moreOpen);
  moreBtn.setAttribute("aria-expanded", String(appState.moreOpen));
  moreMenu.hidden = !appState.moreOpen;
  disableNodeMenuItem.disabled = appState.saving;

  renderQuickCommands();
  quickBar.hidden = !(appState.status.ready && appState.quickOpen && appState.quickCommands.length > 0);

  blockedBanner.hidden = !appState.blockedText;
  if (appState.blockedText) blockedBanner.textContent = appState.blockedText;

  msgBanner.hidden = !appState.messageText;
  if (appState.messageText) {
    msgBanner.className = "rd-notice" + (appState.disconnected && appState.terminalState === "idle" ? "" : " is-info");
    msgBanner.textContent = appState.messageText;
  }

  floatingSearch.hidden = !(appState.searchOpen && isOnline);
  drawerTab.hidden = !appState.status.files_supported;
  if (appState.status.files_supported) {
    drawerTab.replaceChildren(createIcon(appState.filesOpen ? "panelRightClose" : "panelRightOpen", 14));
    drawerTab.setAttribute("aria-label", appState.filesOpen ? "收起文件边栏" : "展开文件边栏");
    drawerTab.title = appState.filesOpen ? "收起文件浏览器" : "展开文件浏览器";
  }

  vkeysBar.hidden = !(appState.vkeysOpen && appState.status.ready);
  ctrlKeyBtn.classList.toggle("is-armed", appState.ctrlMod);
  ctrlKeyBtn.setAttribute("aria-pressed", String(appState.ctrlMod));
  altKeyBtn.classList.toggle("is-armed", appState.altMod);
  altKeyBtn.setAttribute("aria-pressed", String(appState.altMod));
  for (const keyEl of vkeysBar.querySelectorAll(".rd-vkey")) {
    keyEl.disabled = !isOnline;
  }

  const mods = [appState.ctrlMod ? "Ctrl" : "", appState.altMod ? "Alt" : ""].filter(Boolean);
  footerStatus.replaceChildren();
  if (appState.clipboardMessage) {
    footerStatus.textContent = appState.clipboardMessage;
  } else if (mods.length) {
    footerStatus.textContent = `已锁定修饰键：${mods.join(" + ")}`;
  } else {
    footerStatus.append(createIcon("lock", 12), el("span", undefined, "WebSSH · TLS 加密"));
  }
  footerHint.hidden = Boolean(appState.status.files_supported);
  footerHint.textContent = appState.status.files_supported ? "" : "升级 Agent 后可使用文件管理";

  workbench.classList.toggle("with-files", appState.filesOpen);
  filesPane.hidden = !appState.filesOpen;
  if (appState.filesOpen) renderFilesPane();
}

function renderFilesPane() {
  pathInput.value = appState.pathInput;
  upDirBtn.disabled = !appState.status.ready || !appState.parentDir || appState.filesLoading;
  goDirBtn.disabled = !appState.status.ready || appState.filesLoading || !appState.pathInput.trim();
  refreshDirBtn.disabled = !appState.status.ready || appState.filesLoading;
  homeBtn.disabled = !appState.status.ready || appState.filesLoading;
  mkdirBtn.disabled = !appState.status.ready || !appState.filesLoadedOnce || appState.filesLoading;
  uploadBtn.disabled = !appState.status.ready || !appState.filesLoadedOnce || appState.filesLoading;
  cdTerminalBtn.disabled = appState.terminalState !== "online" || !appState.currentDir.startsWith("/") || appState.filesLoading;

  filterToggleBtn.classList.toggle("is-active", appState.fileFilterOpen || Boolean(appState.fileFilter));
  filterRow.hidden = !(appState.fileFilterOpen || appState.fileFilter);

  const crumbs = buildBreadcrumbs(appState.currentDir === "~" ? "/" : appState.currentDir);
  breadcrumbsBar.hidden = crumbs.length <= 2;
  if (crumbs.length > 2) {
    breadcrumbsBar.replaceChildren();
    crumbs.forEach((c, idx) => {
      const wrap = el("span");
      if (idx > 1) wrap.appendChild(document.createTextNode("/"));
      const btn = el("button", undefined, c.label);
      btn.type = "button";
      btn.disabled = appState.filesLoading;
      btn.addEventListener("click", () => requestFilesList(c.path));
      wrap.appendChild(btn);
      breadcrumbsBar.appendChild(wrap);
    });
  }

  filesCountEl.textContent = `${appState.entries.length} 项`;
  mkdirForm.hidden = !appState.creatingFolder;
  transferBar.hidden = !appState.transferStatus;
  if (appState.transferStatus) transferBar.textContent = appState.transferStatus;

  fileErrorBanner.hidden = !appState.fileError;
  if (appState.fileError) {
    fileErrorBanner.replaceChildren(el("span", undefined, appState.fileError));
    const retry = el("button", "rd-mini-btn", "重试");
    retry.type = "button";
    retry.addEventListener("click", () => requestFilesList(appState.currentDir));
    fileErrorBanner.appendChild(retry);
  }

  renderFilesList();
}

function renderFilesList() {
  fileScroll.replaceChildren();
  if (!appState.status.files_supported) {
    const empty = el("div", "rd-files-empty");
    empty.append(createIcon("folderOpen", 22), el("strong", undefined, "当前 Agent 暂不支持远程文件管理"), el("span", undefined, "请升级节点 Agent 到 v0.4.20 及以上版本后，即可直接浏览与传输文件。"));
    fileScroll.appendChild(empty);
    return;
  }
  if (!appState.status.ready) {
    const empty = el("div", "rd-files-empty");
    empty.append(createIcon("folder", 20), el("strong", undefined, "节点终端未就绪"), el("span", undefined, "启用插件、节点开关并确保 Agent 在线后可浏览远程文件。"));
    fileScroll.appendChild(empty);
    return;
  }
  if (appState.filesLoading && !appState.filesLoadedOnce) {
    const empty = el("div", "rd-files-empty");
    empty.append(el("span", undefined, "正在加载目录内容..."));
    fileScroll.appendChild(empty);
    return;
  }
  const needle = appState.fileFilter.trim().toLowerCase();
  const visible = needle ? appState.entries.filter((item) => String(item.name || "").toLowerCase().includes(needle)) : appState.entries;
  if (visible.length === 0) {
    const empty = el("div", "rd-files-empty");
    empty.append(createIcon("folder", 20), el("span", undefined, needle ? "没有匹配的条目" : "当前目录为空"), el("span", undefined, "可将本地文件直接拖拽到此处上传"));
    fileScroll.appendChild(empty);
    return;
  }

  for (const entry of visible) {
    const isRenaming = appState.renamingPath === entry.path;
    const isDeleting = appState.confirmDeletePath === entry.path;
    const row = el("div", "rd-file-row" + (isDeleting ? " is-confirming" : ""));
    const main = el("div", "rd-file-main");

    if (isRenaming) {
      const form = el("div", "rd-inline-form is-rename");
      const input = el("input");
      input.setAttribute("aria-label", "重命名文件");
      input.value = appState.renameValue;
      input.addEventListener("input", () => {
        appState.renameValue = input.value;
      });
      const commit = () => {
        const trimmed = appState.renameValue.trim();
        if (!trimmed || trimmed === entry.name || trimmed.includes("/") || !activePort) {
          appState.renamingPath = null;
          renderFilesList();
          return;
        }
        const parent = entry.path.slice(0, entry.path.lastIndexOf("/")) || "/";
        const target = parent === "/" ? `/${trimmed}` : `${parent}/${trimmed}`;
        activePort.postMessage({ type: "files-rename", requestId: ++requestCounter, path: entry.path, target });
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          appState.renamingPath = null;
          renderFilesList();
        }
      });
      const okBtn = createActionButton({ label: "确认重命名", icon: "check", className: "rd-icon-btn", onClick: commit });
      const noBtn = createActionButton({
        label: "取消重命名",
        icon: "x",
        className: "rd-icon-btn",
        onClick: () => {
          appState.renamingPath = null;
          renderFilesList();
        },
      });
      form.append(input, okBtn, noBtn);
      main.appendChild(form);
    } else {
      const trigger = el("button", "rd-file-trigger");
      trigger.type = "button";
      trigger.addEventListener("click", () => {
        if (entry.is_dir) requestFilesList(entry.path);
      });
      const kind = classifyFileKind(entry);
      trigger.appendChild(createIcon(entryIconName(kind), 16, `rd-file-icon is-${kind}`));
      const wrap = el("div", "rd-file-wrap");
      const label = el("span", "rd-file-label");
      const nameSpan = el("span", "rd-file-name", entry.name);
      nameSpan.title = entry.path;
      label.appendChild(nameSpan);
      if (entry.is_link && entry.link_dest) {
        const destSpan = el("span", "rd-link-dest", `→ ${entry.link_dest}`);
        destSpan.title = entry.link_dest;
        label.appendChild(destSpan);
      }
      const meta = el("span", "rd-file-meta");
      meta.appendChild(el("span", undefined, entry.mode || ""));
      if (!entry.is_dir) meta.appendChild(el("span", undefined, formatSize(entry.size)));
      meta.appendChild(el("span", undefined, entry.mod_time || ""));
      wrap.append(label, meta);
      trigger.appendChild(wrap);
      main.appendChild(trigger);
    }

    row.appendChild(main);
    if (!isRenaming) {
      const actions = el("div", "rd-file-actions");
      if (isDeleting) {
        const confirmBtn = el("button", "rd-mini-btn is-danger", "确认删除");
        confirmBtn.type = "button";
        confirmBtn.addEventListener("click", () => {
          activePort?.postMessage({ type: "files-delete", requestId: ++requestCounter, path: entry.path, recursive: true });
        });
        const cancelBtn = el("button", "rd-mini-btn", "取消");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", () => {
          appState.confirmDeletePath = null;
          renderFilesList();
        });
        actions.append(confirmBtn, cancelBtn);
      } else {
        if (!entry.is_dir) {
          actions.appendChild(createActionButton({
            label: `下载 ${entry.name}`,
            icon: "download",
            className: "rd-icon-btn",
            title: "下载",
            onClick: () => activePort?.postMessage({ type: "files-download", requestId: ++requestCounter, path: entry.path, name: entry.name }),
          }));
        }
        actions.appendChild(createActionButton({
          label: `重命名 ${entry.name}`,
          icon: "pencil",
          className: "rd-icon-btn",
          title: "重命名",
          onClick: () => {
            appState.renamingPath = entry.path;
            appState.renameValue = entry.name;
            appState.confirmDeletePath = null;
            renderFilesList();
          },
        }));
        actions.appendChild(createActionButton({
          label: `删除 ${entry.name}`,
          icon: "trash2",
          className: "rd-icon-btn is-danger",
          title: "删除",
          onClick: () => {
            appState.confirmDeletePath = entry.path;
            renderFilesList();
          },
        }));
      }
      row.appendChild(actions);
    }
    fileScroll.appendChild(row);
  }
}

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "f" && online && appState.hostMode) {
    event.preventDefault();
    appState.searchOpen = true;
    renderChrome();
    searchInput.focus();
  }
});

function attach(event) {
  if (event.source !== window.parent || event.data !== "relaydock-terminal-v1" || event.ports.length !== 1) return;
  if (window.location.origin && window.location.origin !== "null" && event.origin !== window.location.origin) return;
  window.removeEventListener("message", attach);
  const [port] = event.ports;
  activePort = port;

  const selectionChange = terminal.onSelectionChange(() => {
    selectionRevision += 1;
  });
  const sendSize = () => {
    if (online && terminal.cols && terminal.rows) {
      port.postMessage({ type: "size", cols: terminal.cols, rows: terminal.rows });
    }
  };
  const sizeSub = terminal.onResize(sendSize);
  const inputSub = terminal.onData((rawData) => {
    if (!online) return;
    const mod = applyModifiers(rawData, appState.ctrlMod, appState.altMod);
    if (mod.usedCtrl || mod.usedAlt) {
      if (mod.usedCtrl) appState.ctrlMod = false;
      if (mod.usedAlt) appState.altMod = false;
      renderChrome();
    }
    port.postMessage({ type: "input", data: mod.text });
    preview.input(mod.text);
  });

  const requestCopy = () => {
    const selection = terminal.getSelection();
    if (!selection) return false;
    pendingCopy = { id: ++nextCopyId, selectionRevision };
    port.postMessage({ type: "clipboard-copy", data: selection, id: pendingCopy.id });
    return true;
  };
  const customKeys = terminal.attachCustomKeyEventHandler((keyboardEvent) => {
    if (keyboardEvent.type !== "keydown") return true;
    if (!online && appState.canReconnectOnEnter && keyboardEvent.key === "Enter" &&
        !keyboardEvent.isComposing && !keyboardEvent.repeat &&
        !keyboardEvent.ctrlKey && !keyboardEvent.altKey && !keyboardEvent.metaKey && !keyboardEvent.shiftKey) {
      keyboardEvent.preventDefault();
      port.postMessage({ type: "connect", via: "enter" });
      return false;
    }
    const ctrlOnly = keyboardEvent.ctrlKey && !keyboardEvent.altKey && !keyboardEvent.metaKey && !keyboardEvent.shiftKey;
    const ctrlShift = keyboardEvent.ctrlKey && keyboardEvent.shiftKey && !keyboardEvent.altKey && !keyboardEvent.metaKey;
    const lowerKey = keyboardEvent.key.toLowerCase();
    if ((ctrlShift && lowerKey === "c") || (ctrlOnly && lowerKey === "c" && terminal.hasSelection())) {
      if (requestCopy()) return false;
    }
    if (ctrlShift && lowerKey === "v" && online) {
      port.postMessage({ type: "clipboard-paste" });
      return false;
    }
    return true;
  });
  const handleContextMenu = (e) => {
    if (!e.isTrusted) return;
    e.preventDefault();
    if (!requestCopy() && online) {
      port.postMessage({ type: "clipboard-paste" });
    }
  };
  xtermMount.addEventListener("contextmenu", handleContextMenu, true);

  port.onmessage = ({ data: msg }) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "status") {
      online = msg.online === true;
      if (!online) {
        rttBadge.hidden = true;
        rttDetail.hidden = true;
        rttDetail.textContent = "";
        preview.setLatency(null);
      }
      terminal.options.disableStdin = !online;
      if (online) {
        terminal.reset();
        refit();
        terminal.focus();
        sendSize();
      }
    } else if (msg.type === "host-state") {
      if (typeof msg.fontPreset === "string") {
        document.documentElement.dataset.fontPreset = msg.fontPreset === "classic-serif" ? "classic-serif" : "default";
      }
      if (!appState.hostMode) requestAnimationFrame(enableAcceleration);
      appState.hostMode = true;
      appState.serverName = msg.serverName || "Agent WebSSH";
      if (msg.status) appState.status = msg.status;
      appState.terminalState = msg.terminalState || "idle";
      appState.disconnected = Boolean(msg.disconnected);
      appState.manualDisconnected = Boolean(msg.manualDisconnected);
      appState.canReconnect = msg.canReconnect ?? (
        appState.disconnected && appState.terminalState === "idle" && appState.status.ready
      );
      appState.canReconnectOnEnter = msg.canReconnectOnEnter ?? (
        appState.canReconnect && !appState.manualDisconnected
      );
      appState.statusTone = msg.statusTone || "";
      appState.statusLabel = msg.statusLabel || "未连接";
      appState.blockedText = msg.blockedText || "";
      appState.messageText = msg.messageText || "";
      appState.clipboardMessage = msg.clipboardMessage || "";
      appState.saving = Boolean(msg.saving);
      if (Array.isArray(msg.quickCommands)) {
        const parsed = normalizeQuickCommands(msg.quickCommands);
        if (parsed !== null) appState.quickCommands = parsed;
      }
      if (msg.resetFiles) {
        appState.filesOpen = false;
        appState.filesLoadedOnce = false;
        appState.initialFilesRequested = false;
        appState.entries = [];
        appState.currentDir = "~";
        appState.pathInput = "~";
        appState.parentDir = "";
        appState.fileError = "";
      }
      renderChrome();
    } else if (msg.type === "output" && msg.data instanceof ArrayBuffer) {
      const bytes = new Uint8Array(msg.data);
      preview.output(bytes);
      terminal.write(bytes);
    } else if (msg.type === "rtt") {
      const ms = online && Number.isFinite(msg.ms) && msg.ms >= 0 ? Math.round(msg.ms) : null;
      rttBadge.hidden = !online || (ms === null && !msg.supported);
      rttBadge.textContent = (ms ?? "--") + " ms";
      rttBadge.dataset.tone = ms === null ? "pending" : ms < 100 ? "fast" : ms < 300 ? "medium" : "slow";
      const agent = msg.agentMs;
      const split = ms !== null && Number.isInteger(agent) && agent >= 0 && agent <= ms;
      rttDetail.hidden = !split;
      const fullText = split ? "浏览器 ↔ 主控 ≈ " + (ms - agent) + " ms · 主控 ↔ Agent " + agent + " ms" : "";
      rttDetail.replaceChildren();
      if (split) {
        const seg1 = el("span");
        seg1.append(document.createTextNode("浏览器↔主控 "), el("b", undefined, `${ms - agent} ms`));
        const sep = el("span", "rd-footer-sep", "|");
        sep.setAttribute("aria-hidden", "true");
        const seg2 = el("span");
        seg2.append(document.createTextNode("主控↔Agent "), el("b", "is-good", `${agent} ms`));
        rttDetail.append(seg1, sep, seg2);
        rttDetail.title = fullText;
        rttDetail.setAttribute("aria-label", fullText);
      }
      rttBadge.title = fullText || "浏览器经主控到 Agent 的往返延迟";
      preview.setLatency(ms);
    } else if (msg.type === "find" && typeof msg.query === "string") {
      const opts = { caseSensitive: msg.caseSensitive === true };
      if (msg.direction === "prev") searchAddon.findPrevious(msg.query, opts);
      else searchAddon.findNext(msg.query, opts);
    } else if (msg.type === "clear") {
      terminal.clear();
    } else if (msg.type === "focus") {
      terminal.focus();
    } else if (msg.type === "clipboard-text" && online && typeof msg.data === "string") {
      terminal.clearSelection();
      terminal.focus();
      preview.reset();
      terminal.paste(msg.data);
    } else if (msg.type === "clipboard-copied" && pendingCopy && msg.id === pendingCopy.id) {
      if (pendingCopy.selectionRevision === selectionRevision) {
        terminal.clearSelection();
        terminal.focus();
      }
      pendingCopy = undefined;
    } else if (msg.type === "files-list-result") {
      appState.filesLoading = false;
      if (msg.error) {
        appState.fileError = msg.error;
      } else if (msg.listing) {
        const nextPath = msg.listing.path || appState.pathInput || "~";
        appState.currentDir = nextPath;
        appState.pathInput = nextPath;
        appState.parentDir = msg.listing.parent || "";
        appState.entries = Array.isArray(msg.listing.entries) ? msg.listing.entries : [];
        appState.filesLoadedOnce = true;
        appState.confirmDeletePath = null;
        appState.renamingPath = null;
      }
      renderFilesPane();
    } else if (msg.type === "files-transfer-status") {
      appState.transferStatus = msg.status || "";
      renderFilesPane();
    } else if (msg.type === "files-action-result") {
      if (msg.error) {
        appState.fileError = msg.error;
        renderFilesPane();
      } else {
        if (msg.action === "mkdir") appState.creatingFolder = false;
        if (msg.action === "rename") appState.renamingPath = null;
        if (msg.action === "delete") appState.confirmDeletePath = null;
        if (msg.action !== "download") requestFilesList(appState.currentDir);
      }
    }
  };

  refit();
  port.postMessage({
    type: "ready",
    capability: "webssh.v2",
    reconnectOnEnter: true,
    cols: terminal.cols || 80,
    rows: terminal.rows || 24,
  });

  window.addEventListener("pagehide", () => {
    port.close();
    xtermMount.removeEventListener("contextmenu", handleContextMenu, true);
    observer.disconnect();
    customKeys?.dispose?.();
    inputSub.dispose();
    sizeSub.dispose();
    selectionChange.dispose();
    preview.dispose();
    terminal.dispose();
  }, { once: true });
}

window.addEventListener("message", attach);
