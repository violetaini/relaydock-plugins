// Keep speculative text outside xterm. Only the remote PTY can change the buffer.
export function createInputPreview(term) {
  const screen = term.element.querySelector(".xterm-screen");
  const overlay = document.createElement("span");
  overlay.className = "rd-input-preview";
  overlay.setAttribute("aria-hidden", "true");
  overlay.hidden = true;
  screen.append(overlay);

  let enabled = false;
  let line;
  let timer;
  function reset() {
    clearTimeout(timer);
    line = undefined;
    overlay.hidden = true;
    overlay.textContent = "";
  }

  function paint() {
    if (!line) return;
    const buf = term.buffer.active;
    const x = buf.cursorX;
    const rendered = x - line.start;
    if (buf.type !== "normal" || buf.viewportY !== buf.baseY ||
        buf.baseY + buf.cursorY !== line.row || rendered < 0 || rendered > line.echoed ||
        term.hasSelection()) return reset();
    // Require real echo on this very line. Never predict the first character.
    const suffix = line.typed.slice(rendered);
    overlay.hidden = !rendered || !suffix;
    overlay.textContent = rendered ? suffix : "";
    if (overlay.hidden) return;
    overlay.style.fontSize = term.options.fontSize + "px";
    overlay.style.left = (100 * x / term.cols) + "%";
    overlay.style.top = (100 * buf.cursorY / term.rows) + "%";
    overlay.style.height = (100 / term.rows) + "%";
  }

  function input(text) {
    if (!enabled) return;
    if (!/^[ -~]$/.test(text) || term.hasSelection()) return reset();
    if (!line) {
      const buf = term.buffer.active;
      if (buf.type !== "normal" || buf.viewportY !== buf.baseY) return;
      const row = buf.baseY + buf.cursorY;
      const content = buf.getLine(row);
      if (!content || content.isWrapped || content.translateToString(true, buf.cursorX)) return;
      const prompt = content.translateToString(false, 0, buf.cursorX);
      if (!/^(?:[^\s]*[#$] |[^\s]+ [#$] |(?:PS )?[A-Za-z]:\\.*> ?)$/.test(prompt)) return;
      line = { row, start: buf.cursorX, typed: "", echoed: 0 };
    }
    if (line.start + line.typed.length + 1 >= term.cols || line.typed.length >= 256) return reset();
    line.typed += text;
    clearTimeout(timer);
    timer = setTimeout(reset, 1500);
    paint();
  }

  function output(bytes) {
    if (!line) return;
    // Any escape sequence, unrelated output or transformed echo cancels prediction.
    for (const byte of bytes) {
      if (byte !== line.typed.charCodeAt(line.echoed)) return reset();
      line.echoed++;
    }
  }

  const subscriptions = [
    term.onRender(paint), term.onResize(reset), term.onScroll(reset), term.onSelectionChange(reset),
  ];
  const events = ["focusout", "compositionstart", "paste", "pointerdown"];
  for (const event of events) term.element.addEventListener(event, reset, true);
  return {
    input, output, reset,
    setLatency(ms) {
      enabled = ms >= 100;
      if (!enabled) reset();
    },
    dispose() {
      reset();
      for (const sub of subscriptions) sub.dispose();
      for (const event of events) term.element.removeEventListener(event, reset, true);
      overlay.remove();
    },
  };
}
