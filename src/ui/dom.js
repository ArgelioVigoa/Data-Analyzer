/** Tiny DOM helper: builds elements with textContent only (no innerHTML), so file names, notes and AI text can never inject markup. */
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(n.dataset, v); else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
export const clear = n => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
export const fmtNum = x => (x == null ? "n/d" : (x !== 0 && (Math.abs(x) >= 1e4 || Math.abs(x) < 1e-3) ? x.toExponential(3) : String(+x.toPrecision(5))));


/** Safe TeX helpers: formulas are inserted as text, never interpreted as HTML. */
export const mathInline = (tex, label = tex) => el("span", { class: "math-inline", "aria-label": label }, `\\(${tex}\\)`);
export const mathBlock = (tex, label = tex) => el("div", { class: "math-block", "aria-label": label }, `\\[${tex}\\]`);
const pendingMathRoots = new Set();
let mathTypesetInFlight = false;

/**
 * MathJax is loaded asynchronously from the page header. Dynamic analysis
 * panels can be mounted before its startup has completed, so queue their roots
 * and typeset them only after MathJax signals readiness.
 */
async function flushMathQueue() {
  const mj = globalThis.MathJax;
  if (!mj?.typesetPromise || !mj?.startup?.promise || mathTypesetInFlight || pendingMathRoots.size === 0) return;
  mathTypesetInFlight = true;
  try {
    await mj.startup.promise;
    while (pendingMathRoots.size) {
      const roots = [...pendingMathRoots].filter(root => root?.isConnected);
      pendingMathRoots.clear();
      if (roots.length) await mj.typesetPromise(roots);
    }
  } catch (error) {
    console.warn("MathJax could not render one or more equations.", error);
  } finally {
    mathTypesetInFlight = false;
    if (pendingMathRoots.size) queueMicrotask(flushMathQueue);
  }
}

if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("mathjax:ready", flushMathQueue);
}

export function typesetMath(root) {
  if (!root) return;
  pendingMathRoots.add(root);
  void flushMathQueue();
}
