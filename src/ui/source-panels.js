/** Data-source panels. The GEANT4 loader and the demo simulator are used by BOTH modes (one implementation each). */
import { el, clear, fmtNum, mathInline, mathBlock, typesetMath } from "./dom.js";
import { dataSourceManager as dsm } from "../data/data-source-manager.js";
import { ENERGY_UNITS } from "../data/canonical-dataset.js";
import { DEFAULTS, MODEL } from "../simulation/neutron-demo.js";
import { LIMITS } from "../io/geant4-parser.js";

const errBox = () => el("div", { class: "nr-err", role: "alert", "aria-live": "polite" });
const show = (box, e) => { clear(box); if (e) { box.append(el("p", { text: e.message ?? String(e) })); for (const i of (e.issues ?? []).slice(1, 4)) box.append(el("p", { class: "mu", text: i })); } };
const unitSel = (id, value = "MeV") => el("select", { id, "aria-label": "Unidad de energía" }, ...Object.keys(ENERGY_UNITS).map(u => el("option", { value: u, selected: u === value }, u)));

export function mountGeant4Loader(parent, { onLoaded = () => {} } = {}) {
  const box = el("div", { class: "nr-src", "data-testid": "src-geant4" }), err = errBox(), map = el("div"), file = el("input", { type: "file", id: "g4file", accept: ".csv,.txt,.tsv,.dat", "aria-label": "Archivo GEANT4" });
  box.append(el("h4", { text: "Cargar archivo generado por GEANT4" }),
    el("p", { class: "mu", text: `Formato admitido: ntupla CSV del Analysis Manager de Geant4 (cabecera «#column» o «Hippo»), CSV/TSV con fila de encabezado. No se admiten ROOT, HDF5, XML ni histogramas ya agrupados. Máx. ${LIMITS.maxBytes / 1048576} MB.` }), file, err, map); parent.append(box);
  file.addEventListener("change", async () => {
    show(err, null); clear(map); const f = file.files[0]; if (!f) return;
    try {
      if (f.size > LIMITS.maxBytes) throw new Error(`Archivo demasiado grande (${(f.size / 1048576).toFixed(1)} MB; máx. ${LIMITS.maxBytes / 1048576} MB).`);
      const head = new Uint8Array(await f.slice(0, 4).arrayBuffer()); if (head[0] === 0x72 && head[1] === 0x6f && head[2] === 0x6f && head[3] === 0x74) throw new Error("Formato ROOT no admitido. Exporte la ntupla en formato CSV.");
      const { parsed, suggestion } = dsm.inspectGeant4(await f.text(), f.name); renderMapping(parsed, suggestion);
    } catch (e) { show(err, e); }
  });
  function renderMapping(parsed, sg) {
    const num = j => sg.numeric[j], eSel = el("select", { id: "g4energy", "aria-label": "Columna de energía depositada" }, ...parsed.columns.map((c, j) => el("option", { value: j, disabled: !num(j), selected: sg.energy[0] === j }, `${c.name}${c.type ? " (" + c.type + ")" : ""}${num(j) ? "" : " — no numérica"}`)));
    const evSel = el("select", { id: "g4event", "aria-label": "Columna de evento" }, el("option", { value: "" }, "— ninguna: cada fila es un evento (lo confirmo) —"), ...parsed.columns.map((c, j) => el("option", { value: j, selected: sg.event === j }, c.name)));
    const u = unitSel("g4unit", "MeV"), nTot = el("input", { type: "number", id: "g4total", min: 1, step: 1, placeholder: "opcional", "aria-label": "Total de eventos simulados" });
    const prev = el("table", { class: "nr-table" }, el("tr", {}, ...parsed.columns.map(c => el("th", { text: c.name }))), ...parsed.rows.slice(0, 5).map(r => el("tr", {}, ...r.map(v => el("td", { text: v })))));
    map.append(el("p", { class: "mu", text: `Formato detectado: ${parsed.format}${parsed.title ? ` · título «${parsed.title}»` : ""} · ${parsed.rows.length} filas · ${parsed.columns.length} columnas` }), ...parsed.warnings.map(w => el("p", { class: "wn", text: `⚠ ${w}` })),
      el("div", { class: "g2" }, el("div", {}, el("label", { for: "g4energy", text: "Columna de energía depositada" }), eSel, el("label", { for: "g4unit", text: "Unidad en el archivo (GEANT4 CSV no guarda unidades; las internas son MeV)" }), u),
        el("div", {}, el("label", { for: "g4event", text: "Columna de evento (si hay datos por paso, se suman por evento)" }), evSel, el("label", { for: "g4total", text: "Total de eventos simulados N (incluidos los sin depósito)" }), nTot)),
      el("details", {}, el("summary", { text: "Vista previa: así se interpretarán sus datos" }), prev),
      el("button", { id: "g4use", onclick: () => {
        try { const ev = evSel.value === "" ? null : +evSel.value; show(err, null);
          const ds = dsm.fromGeant4(parsed, { energyColumn: +eSel.value, unit: u.value, eventColumn: ev, rowsAreEvents: ev === null, nEventsTotal: nTot.value ? +nTot.value : null }); onLoaded(ds);
        } catch (e) { show(err, e); } } }, "Usar estos datos"));
  }
  return box;
}

export function mountDemoPanel(parent, { onRun = () => {} } = {}) {
  const box = el("div", { class: "nr-src nr-demo-card", "data-testid": "src-demo" }), err = errBox(), inputs = {};
  const fields = [
    ["nEvents", "Eventos primarios", 1, 1e6, 1, "Número de historias de neutrones que se generan."],
    ["energyMeV", "Energía inicial E₀ (MeV)", 0.01, 10, "any", "Energía de cada neutrón incidente; el modelo usa un haz monoenergético."],
    ["sigmaBarn", "Sección eficaz n–p σ (barn)", 0.01, 100, "any", "Valor constante simplificado para la dispersión neutrón–protón."],
    ["thicknessCm", "Espesor de la lámina (cm)", 0.001, 100, "any", "Distancia recorrida dentro de la lámina de polietileno."],
    ["densityGcm3", "Densidad del polietileno (g/cm³)", 0.1, 3, "any", "Se usa para estimar la densidad de núcleos de hidrógeno."],
    ["seed", "Semilla aleatoria", 0, 4294967295, 1, "Permite repetir exactamente la misma muestra pseudoaleatoria."]
  ];
  const intro = el("div", { class: "demo-intro" },
    el("span", { class: "demo-kicker", text: "LABORATORIO DIDÁCTICO · MODELO LOCAL" }),
    el("h4", { text: "Simulación demostrativa de transporte neutrónico" }),
    el("p", { class: "mu", text: "Explora cómo una población de neutrones puede producir depósitos de energía en una lámina de polietileno. Ajusta los parámetros, ejecuta el modelo y analiza el conjunto de eventos resultante." }),
    el("div", { class: "demo-notice", role: "note" },
      el("strong", { text: "Importante: esto NO es GEANT4." }),
      " Los datos se generan en el navegador mediante un modelo matemático simplificado y un generador pseudoaleatorio con semilla fija. No proceden de una medición, de un archivo GEANT4 ni de una simulación Monte Carlo completa de transporte."));
  const context = el("div", { class: "demo-context-grid" },
    el("article", { class: "demo-context-card" }, el("span", { class: "demo-step", text: "01 · SISTEMA" }), el("h5", { text: "Qué se representa" }), el("p", {}, "Neutrones monoenergéticos inciden perpendicularmente sobre una lámina de polietileno ", mathInline("(CH_2)_n"), ". El modelo considera únicamente una dispersión elástica ", mathInline("n-p"), ".")),
    el("article", { class: "demo-context-card" }, el("span", { class: "demo-step", text: "02 · INTERACCIÓN" }), el("h5", {}, "Cómo se genera ", mathInline("E_{dep}")), el("p", {}, "La probabilidad de interacción viene dada por ", mathInline("P=1-e^{-\\Sigma t}"), ". Si interactúa, el protón de retroceso deposita localmente una energía entre 0 y ", mathInline("E_0"), "; si no, el depósito es cero.")),
    el("article", { class: "demo-context-card" }, el("span", { class: "demo-step", text: "03 · ORIGEN" }), el("h5", { text: "De dónde salen los datos" }), el("p", {}, "Se calculan la sección eficaz macroscópica y la probabilidad a partir de la densidad, el espesor y la sección eficaz microscópica: ", mathInline("\\Sigma=n_H\\sigma_{np}"), " y ", mathInline("P=1-e^{-\\Sigma t}"), ". Después se generan ", mathInline("N"), " eventos pseudoaleatorios. El resultado es reproducible, pero solo ilustrativo.")));
  const paramsTitle = el("div", { class: "demo-section-heading" }, el("h5", { text: "Parámetros de la simulación" }), el("p", { class: "mu", text: "Los valores iniciales son orientativos. Puedes modificarlos antes de ejecutar." }));
  const grid = el("div", { class: "demo-parameter-grid" }, ...fields.map(([k, title, mn, mx, st, help]) => {
    const input = el("input", { type: "number", id: `demo_${k}`, min: mn, max: mx, step: st, value: DEFAULTS[k], required: true });
    inputs[k] = input;
    return el("label", { class: "demo-field", for: `demo_${k}` },
      el("span", { class: "demo-field-title", text: title }), input, el("small", { text: help }));
  }));
  const guide = el("details", { class: "demo-guide" },
    el("summary", { text: "Guía de uso y ejemplo resuelto paso a paso" }),
    el("div", { class: "demo-guide-content" },
      el("h5", { text: "Cómo realizar el análisis" }),
      el("ol", {},
        el("li", { text: "Revisa el sistema físico y las hipótesis del modelo; recuerda que no sustituye una simulación GEANT4." }),
        el("li", { text: "Define el número de eventos, la energía inicial y los parámetros de la lámina." }),
        el("li", { text: "Mantén o cambia la semilla. La misma combinación de parámetros y semilla produce la misma muestra." }),
        el("li", { text: "Pulsa «Generar datos y analizar». El conjunto se incorpora al modelo común de datos de Data Analyzer." }),
        el("li", { text: "Interpreta el histograma y los indicadores. La fracción de interacción y la energía media incluyen los eventos con depósito cero; mediana, P95 e IQR se calculan sobre depósitos positivos." }),
        el("li", { text: "Registra los parámetros y las limitaciones antes de exportar o comparar resultados." })),
      el("div", { class: "demo-worked-example" },
        el("span", { class: "demo-step", text: "EJEMPLO RESUELTO · DATOS DIDÁCTICOS, NO USADOS POR EL SIMULADOR" }),
        el("h5", { text: "Calcular indicadores a partir de diez eventos" }),
        el("p", { text: "Supongamos que un conjunto independiente contiene estos depósitos por evento (MeV): 0; 0; 0; 0,2; 0,4; 0,6; 0,8; 1,0; 0; 0." }),
        el("p", {}, "Hay ", mathInline("N=10"), " eventos y ", mathInline("k=5"), " con depósito positivo. Por tanto, la fracción de interacción es ", mathInline("f=\\frac{k}{N}=\\frac{5}{10}=0.50"), " (50 %)."),
        el("p", {}, "La energía media por evento incluye también los ceros: ", mathInline("\\overline{E}_{dep}=\\frac{\\sum_{i=1}^{N}E_{dep,i}}{N}=0.30\\,\\mathrm{MeV}"), "."),
        el("p", {}, "Ordenando solo los depósitos positivos: 0,2; 0,4; 0,6; 0,8; 1,0 MeV. La mediana es 0,60 MeV; con cuantiles tipo 7, ", mathInline("P_{95}=0.96\\,\\mathrm{MeV}"), ", ", mathInline("Q_1=0.40\\,\\mathrm{MeV}"), " y ", mathInline("Q_3=0.80\\,\\mathrm{MeV}"), ", por lo que ", mathInline("IQR=Q_3-Q_1=0.40\\,\\mathrm{MeV}"), "."),
        el("p", { class: "demo-example-conclusion", text: "Interpretación: la mitad de los eventos no deposita energía; la energía media por neutrón primario es 0,30 MeV. Entre los eventos que sí depositan energía, el centro de la distribución es 0,60 MeV y el 95.º percentil es 0,96 MeV." }))),
    el("details", { class: "demo-model-details" }, el("summary", { text: "Hipótesis, ecuaciones y límites físicos" }),
      el("ul", {}, ...MODEL.assumptions.map(a => el("li", { text: a })), el("li", { text: MODEL.validity }))),
    el("div", { class: "demo-equations" }, el("h5", { text: "Ecuaciones del modelo" }), mathBlock("n_H=\\frac{2\\rho N_A}{M_{CH_2}}"), mathBlock("\\Sigma=n_H\\sigma_{np}"), mathBlock("P_{int}=1-e^{-\\Sigma t}"), mathBlock("E_{dep}=\\begin{cases}E_0U,&\\text{si ocurre la interacción}\\\\0,&\\text{en caso contrario}\\end{cases},\\quad U\\sim\\mathcal{U}(0,1)"), el("p", { class: "mu", text: "Las expresiones describen el modelo didáctico simplificado; no sustituyen una simulación completa de transporte." })));
  const status = el("p", { class: "demo-status mu", role: "status", "aria-live": "polite", text: "Preparado. Aún no se han generado datos." });
  const run = el("button", { id: "demoRun", class: "demo-run-button", onclick: () => {
    try {
      show(err, null);
      const p = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, Number(i.value)]));
      const ds = dsm.fromDemo(p);
      onRun(ds);
      status.textContent = `Datos generados: ${ds.nEvents.toLocaleString("es-ES")} eventos · semilla ${p.seed}. El conjunto ya está disponible para el panel de análisis.`;
    } catch (e) { show(err, e); status.textContent = "No se generaron datos. Revisa los parámetros indicados."; }
  } }, "▶ Generar datos y analizar");
  box.append(intro, context, paramsTitle, grid, el("div", { class: "demo-actions" }, run, status), err, guide);
  parent.append(box); typesetMath(box); return box;
}

export function mountManualTable(parent) {
  const box = el("div", { class: "nr-src", "data-testid": "src-manual" }), err = errBox(), body = el("tbody"), u = unitSel("manUnit", "MeV"), nTot = el("input", { type: "number", id: "manTotal", min: 1, step: 1, placeholder: "opcional", "aria-label": "Total de eventos simulados" });
  let rows = Array.from({ length: 5 }, () => ({ value: "" })), timer = null;
  const apply = () => { try { show(err, null); if (!rows.some(r => String(r.value).trim() !== "")) { return; } dsm.fromManualRows(rows, { unit: u.value, nEventsTotal: nTot.value ? +nTot.value : null }); } catch (e) { show(err, e); } };
  const later = () => { clearTimeout(timer); timer = setTimeout(apply, 300); };
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function paint() {
    clear(body); rows.forEach((r, i) => { const bad = String(r.value).trim() !== "" && (!NUM.test(String(r.value).trim()) || Number(r.value) < 0);
      const inp = el("input", { type: "text", inputmode: "decimal", value: r.value, "aria-label": `Energía del evento ${i + 1}`, class: bad ? "bad" : "", oninput: e => { r.value = e.target.value; e.target.classList.toggle("bad", e.target.value.trim() !== "" && (!NUM.test(e.target.value.trim()) || Number(e.target.value) < 0)); later(); },
        onpaste: e => { const t = e.clipboardData?.getData("text") ?? ""; if (/[\\r\\n]/.test(t.trim())) { e.preventDefault(); const vals = t.trim().split(/\\r?\\n/).map(s => s.split("\\t")[0].trim()); rows.splice(i, 1, ...vals.map(v => ({ value: v }))); paint(); later(); } } });
      body.append(el("tr", {}, el("td", { class: "num mu", text: i + 1 }), el("td", {}, inp), el("td", {}, el("button", { class: "g", "aria-label": `Eliminar fila ${i + 1}`, onclick: () => { rows.splice(i, 1); if (!rows.length) rows.push({ value: "" }); paint(); later(); } }, "✕")))); });
  }
  box.append(el("h4", { text: "Introducir datos manualmente" }), el("p", { class: "mu", text: "Una fila = un evento (un neutrón primario). Use 0 para eventos sin energía depositada. Punto decimal. Puede pegar una columna desde una hoja de cálculo." }),
    el("div", { class: "g2" }, el("div", {}, el("label", { for: "manUnit", text: "Unidad de la columna E_dep" }), u), el("div", {}, el("label", { for: "manTotal", text: "Total de eventos simulados N (opcional)" }), nTot)),
    el("table", { class: "nr-table nr-edit" }, el("thead", {}, el("tr", {}, el("th", { text: "#" }), el("th", { text: "E_dep" }), el("th", { text: "" }))), body),
    el("div", { class: "nr-btns" }, el("button", { class: "g", id: "manAdd", onclick: () => { rows.push({ value: "" }); paint(); } }, "+ Fila"), el("button", { class: "g", id: "manAdd10", onclick: () => { for (let k = 0; k < 10; k++) rows.push({ value: "" }); paint(); } }, "+ 10 filas"), el("button", { id: "manApply", onclick: apply }, "Validar y graficar")), err);
  u.addEventListener("change", later); nTot.addEventListener("input", later); paint(); parent.append(box); return box;
}
