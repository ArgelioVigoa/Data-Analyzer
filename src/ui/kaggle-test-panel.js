/**
 * End-to-end Kaggle pipeline smoke test.
 * This is an infrastructure benchmark, not a nuclear-physics calculation.
 */
import { el, clear } from "./dom.js";

const TERMINAL = new Set(["completed", "failed"]);
const STATUS_LABEL = {
  queued: "En cola de ejecución",
  running: "Kaggle está ejecutando el kernel",
  completed: "Cálculo completado",
  failed: "El cálculo ha fallado"
};

export function mountKaggleTestPanel(parent, { getJobsClient } = {}) {
  const box = el("section", { class: "nr-src da-kaggle-panel", "data-testid": "kaggle-test-panel" });
  const samples = el("input", { type: "number", min: "1", max: "2000000", step: "1", value: "100000", "aria-label": "Número de muestras Monte Carlo" });
  const seed = el("input", { type: "number", min: "0", max: "4294967295", step: "1", value: "42", "aria-label": "Semilla aleatoria" });
  const submit = el("button", { type: "button", id: "kaggleSubmit" }, "Enviar prueba a Kaggle");
  const refresh = el("button", { type: "button", class: "g", id: "kaggleRefresh", disabled: true }, "Comprobar estado");
  const status = el("p", { class: "mu", role: "status", "aria-live": "polite", text: "Preparado. Esta prueba requiere iniciar sesión." });
  const output = el("div", { class: "da-kaggle-output", "aria-live": "polite" });
  let jobId = null;
  let pollTimer = null;
  let pollUntil = 0;
  let checking = false;
  let disposed = false;

  const stopPolling = () => {
    if (pollTimer !== null) clearTimeout(pollTimer);
    pollTimer = null;
  };

  function renderJob(job) {
    const label = STATUS_LABEL[job.status] || job.status || "Estado desconocido";
    status.textContent = label;
    clear(output);
    output.append(
      el("p", {}, el("b", { text: "Identificador del trabajo: " }), el("code", { text: job.id || jobId })),
      el("p", {}, el("b", { text: "Estado: " }), label)
    );
    if (job.kaggle_kernel_ref) {
      output.append(el("p", {}, el("b", { text: "Kernel Kaggle: " }), el("code", { text: job.kaggle_kernel_ref })));
    }
    if (job.error) output.append(el("p", { class: "nr-err", role: "alert", text: job.error }));
    if (job.status === "completed" && job.result) {
      output.append(el("h4", { text: "Resultado devuelto por Kaggle" }),
        el("pre", { class: "da-kaggle-result", text: JSON.stringify(job.result, null, 2) }));
    }
  }

  async function checkJob() {
    if (!jobId || checking || disposed) return;
    checking = true;
    refresh.disabled = true;
    try {
      const client = await getJobsClient();
      const job = await client.getJob(jobId);
      renderJob(job);
      if (TERMINAL.has(job.status)) {
        stopPolling();
        submit.disabled = false;
      } else if (Date.now() < pollUntil) {
        pollTimer = setTimeout(checkJob, 5000);
      } else {
        status.textContent = "El trabajo sigue activo. Puedes comprobar su estado manualmente.";
        submit.disabled = false;
      }
    } catch (error) {
      status.textContent = error.message || "No se pudo consultar el trabajo.";
      submit.disabled = false;
    } finally {
      checking = false;
      refresh.disabled = false;
    }
  }

  submit.addEventListener("click", async () => {
    const count = Number(samples.value);
    const randomSeed = Number(seed.value);
    if (!Number.isInteger(count) || count < 1 || count > 2000000) {
      status.textContent = "Introduce entre 1 y 2 000 000 muestras enteras.";
      samples.focus();
      return;
    }
    if (!Number.isInteger(randomSeed) || randomSeed < 0 || randomSeed > 4294967295) {
      status.textContent = "La semilla debe ser un entero entre 0 y 4 294 967 295.";
      seed.focus();
      return;
    }
    stopPolling();
    submit.disabled = true;
    refresh.disabled = true;
    status.textContent = "Enviando el trabajo a Supabase…";
    clear(output);
    try {
      const client = await getJobsClient();
      const accepted = await client.submitJob({
        job_type: "monte_carlo_pi",
        payload: { samples: count, seed: randomSeed }
      });
      jobId = accepted.id;
      if (!jobId) throw new Error("Supabase no devolvió el identificador del trabajo.");
      refresh.disabled = false;
      status.textContent = "Trabajo registrado. Esperando a GitHub Actions y Kaggle…";
      output.append(el("p", {}, el("b", { text: "Identificador del trabajo: " }), el("code", { text: jobId })));
      pollUntil = Date.now() + 10 * 60 * 1000;
      await checkJob();
    } catch (error) {
      status.textContent = error.message || "No se pudo enviar el trabajo.";
      submit.disabled = false;
      refresh.disabled = Boolean(!jobId);
    }
  });

  refresh.addEventListener("click", () => {
    stopPolling();
    pollUntil = Date.now() + 10 * 60 * 1000;
    checkJob();
  });

  box.append(
    el("h3", { text: "Prueba de ejecución remota en Kaggle" }),
    el("p", { class: "mu", text: "Prueba técnica del circuito Data Analyzer → Supabase → GitHub Actions → Kaggle → Supabase. Calcula una estimación de π mediante Monte Carlo; no es una simulación nuclear." }),
    el("div", { class: "g2 da-kaggle-fields" },
      el("div", {}, el("label", {}, "Número de muestras"), samples),
      el("div", {}, el("label", {}, "Semilla reproducible"), seed)),
    el("div", { class: "nr-btns" }, submit, refresh),
    status, output,
    el("p", { class: "mu", text: "El estado se consulta automáticamente durante un máximo de 10 minutos. Si Kaggle sigue en cola o ejecutándose, usa «Comprobar estado» para continuar." })
  );
  parent.append(box);
  return {
    destroy() {
      disposed = true;
      stopPolling();
      box.remove();
    }
  };
}
