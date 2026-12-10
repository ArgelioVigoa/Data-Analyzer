import { AIProvider } from "../provider-interface.js";

/** Browser-safe adapter: all model calls and secrets remain on the authenticated backend. */
export class BackendAgentProvider extends AIProvider {
  constructor(client) {
    super();
    if (!client?.configured || typeof client.agentChat !== "function") throw new Error("BackendClient no configurado o sin soporte para el agente.");
    this.client = client;
  }
  get id() { return "backend-agent"; }
  get label() { return "Agente científico híbrido (backend)"; }
  get isMock() { return false; }
  get transport() { return "remote"; }
  get capabilities() { return Object.freeze({ streaming: false, structuredOutput: true }); }
  async generate({ messages = [], context = {}, signal } = {}) {
    const last = [...messages].reverse().find(message => message.role === "user");
    if (!last?.content?.trim()) throw new Error("El agente necesita un mensaje del usuario.");
    const result = await this.client.agentChat({ message: last.content, context }, { signal });
    return {
      text: result.text,
      provider: this.id,
      model: result.model || result.provider || "configured-provider",
      isMock: false,
      structured: {
        actualProvider: result.provider,
        autonomy: result.autonomy,
        executionPerformed: result.execution_performed,
        proposedActions: result.proposed_actions,
        approvalRequiredForActions: result.approval_required_for_actions,
      },
    };
  }
}
