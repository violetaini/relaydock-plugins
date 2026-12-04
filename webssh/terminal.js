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
  rightClickSelectsWord: false,
  scrollback: 2000,
  fontSize: 14,
  fontFamily: "ui-monospace, Consolas, monospace",
  theme: { background: "#111318", foreground: "#dde2ed", cursor: "#dde2ed" },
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
  const handleContextMenu = (event) => {
    if (!event.isTrusted) return;
    event.preventDefault();
    const selection = terminal.getSelection();
    if (selection) {
      pendingCopy = { id: ++nextCopyId, selectionRevision };
      port.postMessage({ type: "clipboard-copy", data: selection, id: pendingCopy.id });
    } else if (online) {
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
      search.findNext(message.query);
    } else if (message?.type === "clipboard-text" && online && typeof message.data === "string") {
      terminal.paste(message.data);
    } else if (message?.type === "clipboard-copied" && pendingCopy && message.id === pendingCopy.id) {
      if (pendingCopy.selectionRevision === selectionRevision) terminal.clearSelection();
      pendingCopy = undefined;
    }
  };
  port.postMessage({ type: "ready" });
  window.addEventListener("pagehide", () => {
    port.close();
    element.removeEventListener("contextmenu", handleContextMenu, true);
    observer.disconnect();
    input.dispose();
    size.dispose();
    selectionChange.dispose();
    terminal.dispose();
  }, { once: true });
}

window.addEventListener("message", attach);
