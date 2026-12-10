import test from "node:test";
import assert from "node:assert/strict";
import { BackendAgentProvider } from "../src/ai-core/providers/backend-agent-provider.js";

test("backend agent adapter sends only the latest user turn and returns supervised metadata", async () => {
  let request;
  const client = { configured: true, async agentChat(payload) { request = payload; return { text: "Propuesta", provider: "ollama", model: "qwen", autonomy: "supervised", execution_performed: false, proposed_actions: [], approval_required_for_actions: true }; } };
  const provider = new BackendAgentProvider(client);
  const result = await provider.generate({ messages: [{ role: "user", content: "turno anterior" }, { role: "assistant", content: "respuesta" }, { role: "user", content: "analiza T2" }], context: { objective: "decoherencia" } });
  assert.equal(request.message, "analiza T2");
  assert.deepEqual(request.context, { objective: "decoherencia" });
  assert.equal(result.provider, "backend-agent");
  assert.equal(result.isMock, false);
  assert.equal(result.structured.actualProvider, "ollama");
  assert.equal(result.structured.executionPerformed, false);
});

test("backend agent adapter refuses an unconfigured backend", () => {
  assert.throws(() => new BackendAgentProvider({ configured: false }), /BackendClient no configurado/);
});
