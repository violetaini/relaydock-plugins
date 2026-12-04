import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";

const element = document.querySelector("#terminal");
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
    background: "#000000",
    foreground: "#ffffff",
    cursor: "#ffffff",
    selectionBackground: "#ffffff",
    selectionForeground: "#000000",
    selectionInactiveBackground: "#ffffff",
    scrollbarSliderBackground: "#555555",
    scrollbarSliderHoverBackground: "#777777",
    scrollbarSliderActiveBackground: "#888888",
  },
});
const fit = new FitAddon();
const search = new SearchAddon();
terminal.loadAddon(fit);
terminal.loadAddon(search);
terminal.open(element);
terminal.parser.registerOscHandler(8, () => true);
terminal.parser.registerOscHandler(52, () => true);
const observer = new ResizeObserver(() => fit.fit());
observer.observe(element);

function attach(event) {
  if (event.source !== window.parent || event.data !== "relaydock-terminal-v1" || event.ports.length !== 1) return;
  window.removeEventListener("message", attach);
  const [port] = event.ports;
  let online = false;
  let selectionRevision = 0;
  let nextCopyId = 0;
  let pendingCopy;
  const selectionChange = terminal.onSelectionChange(() => {
    selectionRevision += 1;
  });
  const sendSize = () => {
    if (online && terminal.cols && terminal.rows) {
      port.postMessage({ type: "size", cols: terminal.cols, rows: terminal.rows });
    }
  };
  const size = terminal.onResize(sendSize);
  const input = terminal.onData((data) => {
    if (online) port.postMessage({ type: "input", data });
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
  const handleContextMenu = (event) => {
    if (!event.isTrusted) return;
    event.preventDefault();
    if (!requestCopy() && online) {
      port.postMessage({ type: "clipboard-paste" });
    }
  };
  element.addEventListener("contextmenu", handleContextMenu, true);
  port.onmessage = ({ data: message }) => {
    if (message?.type === "status") {
      online = message.online === true;
      terminal.options.disableStdin = !online;
      if (online) {
        terminal.reset();
        fit.fit();
        terminal.focus();
        sendSize();
      }
    } else if (message?.type === "output" && message.data instanceof ArrayBuffer) {
      terminal.write(new Uint8Array(message.data));
    } else if (message?.type === "find" && typeof message.query === "string") {
      const opts = { caseSensitive: message.caseSensitive === true };
      if (message.direction === "prev") search.findPrevious(message.query, opts);
      else search.findNext(message.query, opts);
    } else if (message?.type === "clear") {
      terminal.clear();
    } else if (message?.type === "focus") {
      terminal.focus();
    } else if (message?.type === "clipboard-text" && online && typeof message.data === "string") {
      terminal.clearSelection();
      terminal.focus();
      terminal.paste(message.data);
    } else if (message?.type === "clipboard-copied" && pendingCopy && message.id === pendingCopy.id) {
      if (pendingCopy.selectionRevision === selectionRevision) {
        terminal.clearSelection();
        terminal.focus();
      }
      pendingCopy = undefined;
    }
  };
  port.postMessage({ type: "ready" });
  window.addEventListener("pagehide", () => {
    port.close();
    element.removeEventListener("contextmenu", handleContextMenu, true);
    observer.disconnect();
    customKeys?.dispose?.();
    input.dispose();
    size.dispose();
    selectionChange.dispose();
    terminal.dispose();
  }, { once: true });
}

window.addEventListener("message", attach);
