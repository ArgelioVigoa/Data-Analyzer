/**
 * Minimal Supabase Auth REST client for the static GitHub Pages frontend.
 * Publishable keys are public; never put service-role or sb_secret keys here.
 */
export class SupabaseAuthClient {
  constructor({ url, publishableKey }) {
    this.url = String(url || "").replace(/\/$/, "");
    this.publishableKey = publishableKey || "";
    this.storageKey = "data-analyzer.supabase.session";
  }
  get configured() { return Boolean(this.url && this.publishableKey); }
  get session() {
    try { return JSON.parse(sessionStorage.getItem(this.storageKey) || "null"); }
    catch { return null; }
  }
  saveSession(session) {
    if (session) sessionStorage.setItem(this.storageKey, JSON.stringify(session));
    else sessionStorage.removeItem(this.storageKey);
  }
  async request(path, { method = "GET", body, token } = {}) {
    if (!this.configured) throw new Error("Supabase URL or publishable key is missing.");
    const headers = { apikey: this.publishableKey, "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${this.url}/auth/v1${path}`, {
      method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store"
    });
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || `Supabase Auth HTTP ${response.status}`);
    return data;
  }
  async signIn(email, password) {
    const session = await this.request("/token?grant_type=password", { method: "POST", body: { email, password } });
    this.saveSession(session);
    return session;
  }
  async getUser() {
    const session = this.session;
    if (!session?.access_token) return null;
    try { return await this.request("/user", { token: session.access_token }); }
    catch { this.saveSession(null); return null; }
  }
  async signOut() {
    const session = this.session;
    try { if (session?.access_token) await this.request("/logout", { method: "POST", token: session.access_token }); }
    finally { this.saveSession(null); }
  }
}
