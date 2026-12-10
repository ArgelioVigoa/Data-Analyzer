/** "Seleccionar archivo para analizar": entry (two distinct flows), manual workspace, and the AI-assisted section (structure only). */
import { el, clear } from "./dom.js";
import { CHART_CATALOG, isAvailable } from "../analysis/chart-catalog.js";
import { dataSourceManager as dsm } from "../data/data-source-manager.js";
import { mountResultPanel, state as rstate } from "./result-panel.js";
import { mountGeant4Loader, mountDemoPanel, mountManualTable } from "./source-panels.js";
import { AICore } from "../ai-core/index.js";
import { MOCK_BANNER } from "../ai-core/providers/mock-provider.js";
import { SupabaseAuthClient } from "../services/supabase-auth-client.js";
import { SupabaseJobsClient } from "../services/supabase-jobs-client.js";
import { SUPABASE_CONFIG } from "../config/supabase.js";
import { mountKaggleTestPanel } from "./kaggle-test-panel.js";

const supabaseAuth = new SupabaseAuthClient({ url: SUPABASE_CONFIG.url, publishableKey: SUPABASE_CONFIG.publishableKey });
let supabaseJobs = null;

async function getSupabaseJobsClient() {
  const user = await supabaseAuth.getUser();
  const session = supabaseAuth.session;
  if (!user || !session?.access_token) {
    throw new Error("Inicia sesión desde la esquina superior derecha antes de enviar un trabajo a Kaggle.");
  }
  if (!supabaseJobs) {
    supabaseJobs = new SupabaseJobsClient({
      supabaseUrl: SUPABASE_CONFIG.url,
      anonKey: SUPABASE_CONFIG.publishableKey,
      accessToken: session.access_token
    });
  } else {
    supabaseJobs.setAccessToken(session.access_token);
  }
  return supabaseJobs;
}

function authPanel(initialMode = "login", initialNotice = "", onDismiss = () => {}) {
  const panel = el("div", { class: "box nr-supabase-auth", style: "max-width:560px" });
  let mode = initialMode === "signup" ? "signup" : "login";
  const renderAuth = async (notice = "") => {
    clear(panel);
    panel.append(el("h3", { text: "Tu cuenta de Data Analyzer" }));
    const status = el("p", { class: "mu", role: "status", "aria-live": "polite", text: notice || "Comprobando sesión…" });
    panel.append(status);
    let user = null;
    try { user = await supabaseAuth.getUser(); }
    catch (error) { status.textContent = error.message; }
    if (user) {
      supabaseJobs = new SupabaseJobsClient({
        supabaseUrl: SUPABASE_CONFIG.url,
        anonKey: SUPABASE_CONFIG.publishableKey,
        accessToken: supabaseAuth.session?.access_token
      });
      clear(panel);
      panel.append(
        el("div", { class: "da-auth-success", role: "status", "aria-live": "polite" },
          el("div", { class: "da-auth-success-icon", "aria-hidden": "true", text: "✓" }),
          el("h3", { text: "Sesión iniciada correctamente" }),
          el("p", { text: user.email || "Tu cuenta está activa." }),
          el("p", { class: "mu", text: "Ya puedes continuar en Data Analyzer." }),
          el("button", { type: "button", class: "da-account-button da-account-register", onclick: onDismiss }, "OK")
        )
      );
      return;
    }
    supabaseJobs = null;
    clear(panel);
    const tabs = el("div", { class: "nr-auth-tabs", style: "display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 16px" },
      el("button", { type: "button", class: mode === "login" ? "" : "g", onclick: () => { mode = "login"; renderAuth(); } }, "Iniciar sesión"),
      el("button", { type: "button", class: mode === "signup" ? "" : "g", onclick: () => { mode = "signup"; renderAuth(); } }, "Crear cuenta")
    );
    const form = el("form", { style: "display:grid;gap:10px" });
    const email = el("input", { type: "email", autocomplete: "email", placeholder: "tu correo electrónico", "aria-label": "Correo electrónico", required: true, style: "width:100%;box-sizing:border-box" });
    const password = el("input", { type: "password", autocomplete: mode === "login" ? "current-password" : "new-password", placeholder: mode === "login" ? "Contraseña" : "Crea una contraseña (mínimo 6 caracteres)", "aria-label": "Contraseña", minlength: "6", required: true, style: "width:100%;box-sizing:border-box" });
    const submit = el("button", { type: "submit" }, mode === "login" ? "Iniciar sesión" : "Crear mi cuenta");
    const feedback = el("p", { class: "mu", role: "status", "aria-live": "polite" });
    form.append(
      el("label", { for: "da-auth-email", text: "Correo electrónico" }),
      email,
      el("label", { for: "da-auth-password", text: "Contraseña" }),
      password,
      submit,
      feedback
    );
    email.id = "da-auth-email";
    password.id = "da-auth-password";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      feedback.textContent = mode === "login" ? "Verificando tus datos…" : "Creando tu cuenta…";
      try {
        if (mode === "login") {
          await supabaseAuth.signIn(email.value.trim(), password.value);
          password.value = "";
          globalThis.dispatchEvent(new Event("da-auth-change"));
          await renderAuth("Acceso correcto.");
        } else {
          const result = await supabaseAuth.signUp(email.value.trim(), password.value);
          password.value = "";
          if (result?.access_token) {
            globalThis.dispatchEvent(new Event("da-auth-change"));
            await renderAuth("Cuenta creada correctamente.");
          } else {
            mode = "login";
            feedback.textContent = "Cuenta creada. Supabase requiere confirmar el correo antes del primer acceso. Revisa tu bandeja de entrada y, después, inicia sesión aquí.";
            submit.disabled = false;
            submit.textContent = "Iniciar sesión";
            tabs.querySelectorAll("button")[0].focus();
          }
        }
      } catch (error) {
        feedback.textContent = error.message || "No se pudo completar la operación.";
        submit.disabled = false;
      }
    });
    panel.append(
      el("p", { class: "mu", text: mode === "login"
        ? "Accede con tu correo y contraseña."
        : "Regístrate aquí. No necesitas crear manualmente el usuario desde el panel de Supabase." }),
      tabs,
      form,
      el("p", { class: "mu", text: "La autenticación y las contraseñas se gestionan directamente en Supabase. Data Analyzer no almacena tu contraseña." })
    );
    if (notice) feedback.textContent = notice;
  };
  renderAuth(initialNotice || "Formulario de acceso y registro.");
  return panel;
}


const ui = { view: "entry", chart: null, source: "geant4", panel: null, ai: AICore.withMock() };
let root = null;

function navigateView(view, chart=ui.chart) {
  ui.view=view;ui.chart=chart;ui.panel?.destroy?.();ui.panel=null;
  globalThis.AppNavigation?.pushAnalysis?.({view:ui.view,chart:ui.chart,source:ui.source});
  render();
}
const back = (to, label) => el("button", { class: "g nr-back", onclick: () => { if (!globalThis.AppNavigation?.back?.()) navigateView(to); } }, `← ${label}`);

function viewEntry() {
  const wrap = el("div", { class: "nr-entry" });
  wrap.append(
    el("p", { class: "mu", text: "Elija cómo quiere trabajar. Ambos flujos usan los mismos datos, el mismo motor de gráficos y las mismas estadísticas." }),
    el("div", { class: "nr-modes" },
      el("button", { class: "mode-card manual", id: "modeManual", onclick: () => navigateView("manual") }, el("span", { class: "mc-ic", "aria-hidden": "true", text: "📈" }), el("h3", { text: "Analizar Manualmente" }), el("p", { text: "Elija un gráfico del catálogo, aporte sus datos (archivo GEANT4, simulación demostrativa o tabla editable) y configure los indicadores estadísticos." }), el("span", { class: "bd b1", text: "Disponible · no requiere IA ni cuenta" })),
      el("button", { class: "mode-card ai", id: "modeAI", onclick: () => navigateView("ai") }, el("span", { class: "mc-ic", "aria-hidden": "true", text: "🧠" }), el("h3", { text: "Analizar con asistencia de IA" }), el("p", { text: "Sección del futuro agente científico: carga de archivo, contexto científico y conversaciones. La entrevista y el proveedor de IA aún no están implementados." }), el("span", { class: "bd b2", text: "Estructura preparada · IA no conectada" })))
  );
  const kaggleHost = el("div");
  ui.panel = mountKaggleTestPanel(kaggleHost, { getJobsClient: getSupabaseJobsClient });
  wrap.append(kaggleHost);
  return wrap;
}
function viewManual() {
  const wrap = el("div", { class: "nr-manual" }, back("entry", "Modos de análisis"),
    el("h3", { text: "Catálogo de gráficos" }),
    el("p", { class: "mu", text: "Seleccione un tipo de gráfico. Su espacio de trabajo se abrirá en una vista independiente para mantener la página despejada." }),
    el("div", { class: "nr-catalog", role: "list" }, ...CHART_CATALOG.map(c => {
      const ok = isAvailable(c.id);
      return el("button", { role: "listitem", class: `chart-card${ok ? "" : " locked"}`, "data-chart": c.id, disabled: !ok, "aria-disabled": String(!ok), title: ok ? "Abrir espacio de trabajo" : "Bloqueado: se habilitará en una etapa posterior", onclick: ok ? () => navigateView("workspace",c.id) : undefined },
        el("span", { class: "cc-n", text: c.n }), el("span", { class: "cc-t", text: c.title }), el("span", { class: ok ? "bd b1" : "bd b3", text: ok ? "Disponible · abrir" : "🔒 Bloqueado" }));
    })));
  return wrap;
}

function viewWorkspace() {
  const chart = CHART_CATALOG.find(c => c.id === ui.chart);
  const wrap = el("div", { class: "nr-workspace" },
    back("manual", "Catálogo de gráficos"),
    el("div", { class: "nr-workspace-heading" },
      el("div", {},
        el("p", { class: "mu nr-kicker", text: "ESPACIO DE TRABAJO · ANÁLISIS MANUAL" }),
        el("h3", { text: chart?.title || "Análisis del gráfico" }),
        el("p", { class: "mu", text: "Configure la fuente de datos y ejecute el análisis en este espacio independiente." }))));
  if (ui.chart !== "neutron-edep" || !chart) {
    wrap.append(el("p", { class: "mu", text: "Este gráfico todavía no está disponible." }));
    return wrap;
  }
  const tabs = el("div", { class: "tabs", role: "tablist" }, ...[["geant4", "A · Archivo GEANT4"], ["demo", "B · Simulación demostrativa"], ["manual", "C · Tabla manual"]].map(([k, t]) => el("button", { role: "tab", class: ui.source === k ? "on" : "", "aria-selected": String(ui.source === k), "data-source": k, onclick: () => { ui.source = k; render(); } }, t)));
  const src = el("div", { class: "nr-workspace-source" });
  wrap.append(tabs, src);
  if (ui.source === "geant4") mountGeant4Loader(src); else if (ui.source === "demo") mountDemoPanel(src); else mountManualTable(src);
  ui.panel = mountResultPanel(wrap);
  return wrap;
}

function viewAI() {
  const ai = ui.ai, wrap = el("div", { class: "nr-ai" }, back("entry", "Modos de análisis"));
  wrap.append(el("div", { class: "nr-banner", role: "note" }, el("b", { text: "Estructura del agente científico — IA NO conectada. " }), "Aquí se prepara la gestión de archivos, el contexto científico y las conversaciones. El «proveedor» disponible es un Mock de pruebas que devuelve texto con plantilla fija: no es una IA y no interpreta sus datos."));
  const src = el("div", { class: "g2" }); mountGeant4Loader(src); mountDemoPanel(src); wrap.append(el("h3", { text: "1 · Datos de entrada" }), src);
  const ctxBox = el("div", { class: "nr-ctx" }), chat = el("div", { class: "nr-chat" }), log = el("div", { class: "nr-log", "aria-live": "polite" }), ta = el("textarea", { id: "aiInput", rows: 2, maxlength: 8000, placeholder: "Escriba un mensaje de prueba…", "aria-label": "Mensaje" }), perr = el("div", { class: "nr-err", role: "alert" });
  const paintCtx = () => { clear(ctxBox); const ds = dsm.get(); if (!ds) { ctxBox.append(el("p", { class: "mu", text: "Sin datos: cargue un archivo GEANT4 o ejecute la simulación demostrativa." })); return; }
    const a = rstate.last; const { context, report } = ai.previewContext({ dataset: ds, analysis: a, objective: "" });
    ctxBox.append(el("p", { class: "mu", text: `Contexto que un futuro proveedor recibiría (${report.chars} de ${ai.settings.value.maxContextChars} caracteres). Valores individuales: NO incluidos.` }), el("p", { text: `Incluye: ${report.included.join(", ")}` }), el("p", { class: "mu", text: `Excluye: ${report.excluded.join(", ")}` }), el("details", {}, el("summary", { text: "Ver contexto (JSON)" }), el("pre", { text: JSON.stringify(context, null, 2) }))); };
  const paintLog = () => { clear(log); for (const m of ai.conversations.current?.messages ?? []) log.append(el("div", { class: `nr-msg ${m.role}` }, el("small", { text: m.role === "user" ? "Usted" : (m.meta?.isMock ? "Proveedor de pruebas (Mock)" : "Asistente") }), el("div", { text: m.content }))); log.scrollTop = log.scrollHeight; };
  const send = el("button", { id: "aiSend", onclick: async () => { const t = ta.value.trim(); if (!t) return; clear(perr); send.disabled = true; try { await ai.send(t, { dataset: dsm.get(), analysis: rstate.last }); ta.value = ""; paintLog(); } catch (e) { perr.append(el("p", { text: e.message })); } finally { send.disabled = false; } } }, "Enviar al proveedor de pruebas");
  const close = el("button", { class: "g", id: "aiClose", onclick: async () => { await ai.conversations.close(); paintLog(); perr.textContent = "Conversación cerrada; puede reabrirla desde la lista."; paintList(); } }, "Cerrar conversación");
  const listSel = el("select", { id: "aiList", "aria-label": "Conversaciones guardadas", onchange: async e => { if (e.target.value) { await ai.conversations.resume(e.target.value); clear(perr); paintLog(); } } });
  const paintList = async () => { clear(listSel); listSel.append(el("option", { value: "" }, "Conversaciones guardadas…")); for (const c of await ai.conversations.store.list()) listSel.append(el("option", { value: c.id }, `${c.title} · ${c.status === "open" ? "abierta" : "cerrada"} · ${new Date(c.updatedAt).toLocaleTimeString()}`)); };
  chat.append(el("p", { class: "nr-mockline", text: `Proveedor activo: ${ai.providers.active.label} ${ai.providers.active.isMock ? "· " + MOCK_BANNER : ""}` }), log, ta, el("div", { class: "nr-btns" }, send, close, listSel), perr,
    el("p", { class: "mu", text: "La entrevista científica, la recomendación de análisis clásicos/cuánticos y la bibliografía se implementarán cuando se conecte un proveedor real." }));
  wrap.append(el("h3", { text: "2 · Resultados (mismo motor que el análisis manual)" })); ui.panel = mountResultPanel(wrap, { onAnalysis: paintCtx });
  wrap.append(el("h3", { text: "3 · Contexto científico preparado" }), ctxBox, el("h3", { text: "4 · Conversación (solo prueba de arquitectura)" }), chat); paintCtx(); paintLog(); paintList(); return wrap;
}

function render() { if (!root) return; ui.panel?.destroy?.(); ui.panel = null; clear(root); root.append(ui.view === "manual" ? viewManual() : ui.view === "workspace" ? viewWorkspace() : ui.view === "ai" ? viewAI() : viewEntry()); }
export function mountAccountControls(container) {
  if (!container) return;
  const callback = supabaseAuth.consumeAuthCallback();
  const dialog = el("dialog", { class: "da-auth-dialog", "aria-label": "Cuenta de Data Analyzer" });
  const dialogBody = el("div", { class: "da-auth-dialog-body" });
  const close = el("button", { type: "button", class: "g da-auth-close", "aria-label": "Cerrar ventana", onclick: () => dialog.close() }, "×");
  dialogBody.append(close);
  dialog.append(dialogBody);
  document.body.append(dialog);
  const open = (mode, notice = "") => {
    clear(dialogBody);
    dialogBody.append(close, authPanel(mode, notice, () => dialog.close()));
    if (!dialog.open) dialog.showModal();
  };
  let menuOpen = false;
  const refresh = async () => {
    const user = await supabaseAuth.getUser().catch(() => null);
    clear(container);
    if (user) {
      const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Mi cuenta";
      const shortName = displayName.includes("@") ? displayName.split("@")[0] : displayName;
      const trigger = el("button", {
        type: "button", class: "da-account-button da-user-trigger",
        "aria-haspopup": "menu", "aria-expanded": String(menuOpen),
        "aria-label": "Cuenta de " + displayName,
        onclick: () => { menuOpen = !menuOpen; refresh(); }
      }, el("span", { class: "da-user-avatar", "aria-hidden": "true", text: "👤" }),
         el("span", { class: "da-user-name", text: shortName, title: displayName }));
      container.append(trigger);
      if (menuOpen) {
        const menu = el("div", { class: "da-account-menu", role: "menu" },
          el("div", { class: "da-account-menu-user", text: displayName, title: displayName }),
          el("button", { type: "button", class: "da-account-menu-logout", role: "menuitem", onclick: async () => {
            try {
              await supabaseAuth.signOut();
              supabaseJobs = null;
              menuOpen = false;
              globalThis.dispatchEvent(new Event("da-auth-change"));
              await refresh();
            } catch (error) {
              menuOpen = false;
              open("login", error.message || "No se pudo cerrar la sesión.");
            }
          } }, "Cerrar sesión")
        );
        container.append(menu);
      }
    } else {
      menuOpen = false;
      container.append(
        el("button", { type: "button", class: "g da-account-button", onclick: () => open("login") }, "Iniciar sesión"),
        el("button", { type: "button", class: "da-account-button da-account-register", onclick: () => open("signup") }, "Registrarse")
      );
    }
  };
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("cancel", () => clear(dialogBody));
  document.addEventListener("click", (event) => { if (menuOpen && !container.contains(event.target)) { menuOpen = false; refresh(); } });
  globalThis.addEventListener("da-auth-change", refresh);
  refresh();
  if (callback?.error) open("login", `No se pudo confirmar el correo: ${callback.error}`);
}

export const DataAnalyzerUI = { show() { root = document.getElementById("analysisRoot"); ui.view = "entry"; ui.chart=null; ui.source="geant4"; render(); }, restore(state) { root=document.getElementById("analysisRoot"); if(!state)return; ui.view=state.view||"entry"; ui.chart=state.chart??null; ui.source=state.source||"geant4"; render(); }, _state: ui };
