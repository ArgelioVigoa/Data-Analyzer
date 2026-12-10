/**
 * Supabase Auth REST client for the static GitHub Pages frontend.
 * Only the public publishable key is used in the browser.
 */
export class SupabaseAuthClient {
  constructor({ url, publishableKey }) {
    this.url = String(url || "").replace(/\/$/, "");
    this.publishableKey = publishableKey || "";
    this.storageKey = "data-analyzer.supabase.session";
  }
  get configured() { return Boolean(this.url && this.publishableKey); }
  get session() {
    try { return JSON.parse(globalThis.sessionStorage?.getItem(this.storageKey) || "null"); }
    catch { return null; }
  }
  saveSession(session) {
    try {
      if (session) globalThis.sessionStorage?.setItem(this.storageKey, JSON.stringify(session));
      else globalThis.sessionStorage?.removeItem(this.storageKey);
    } catch { throw new Error("El navegador bloqueó el almacenamiento de la sesión. Habilita el almacenamiento del sitio e inténtalo de nuevo."); }
  }
  async request(path, { method = "GET", body, token } = {}) {
    if (!this.configured) throw new Error("La conexión con Supabase no está configurada.");
    const headers = { apikey: this.publishableKey, "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetch(`${this.url}/auth/v1${path}`, {
        method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store"
      });
    } catch {
      throw new Error("No se pudo conectar con el servidor de autenticación. Comprueba tu conexión a Internet.");
    }
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.msg || data.message || data.error_description || data.error;
      const friendly = {
        "Invalid login credentials": "Correo o contraseña incorrectos.",
        "User already registered": "Ya existe una cuenta con ese correo. Prueba a iniciar sesión.",
        "Password should be at least 6 characters": "La contraseña debe tener al menos 6 caracteres.",
        "Email not confirmed": "Debes confirmar tu correo electrónico antes de iniciar sesión."
      };
      throw new Error(friendly[message] || message || `Error de autenticación (${response.status}).`);
    }
    return data;
  }
  consumeAuthCallback() {
    if (!globalThis.location) return null;
    const url = new URL(globalThis.location.href);
    const params = new URLSearchParams(url.hash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const errorDescription = params.get("error_description") || url.searchParams.get("error_description");
    if (accessToken && refreshToken) {
      const expiresIn = Number(params.get("expires_in") || 3600);
      this.saveSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: params.get("token_type") || "bearer",
        expires_in: expiresIn,
        expires_at: Math.floor(Date.now() / 1000) + expiresIn,
        user: null
      });
      globalThis.history?.replaceState?.(null, "", url.pathname + url.search);
      return { type: params.get("type") || "callback", error: null };
    }
    if (errorDescription) {
      globalThis.history?.replaceState?.(null, "", url.pathname);
      return { type: "error", error: decodeURIComponent(errorDescription.replace(/\+/g, " ")) };
    }
    return null;
  }
  async signUp(email, password) {
    const redirectTo = "https://argeliovigoa.github.io/Data-Analyzer/";
    const data = await this.request(`/signup?redirect_to=${encodeURIComponent(redirectTo)}`, { method: "POST", body: { email, password } });
    if (data?.access_token) this.saveSession(data);
    return data;
  }
  async signIn(email, password) {
    const session = await this.request("/token?grant_type=password", { method: "POST", body: { email, password } });
    this.saveSession(session);
    return session;
  }
  async refreshSession() {
    const session = this.session;
    if (!session?.refresh_token) return null;
    try {
      const refreshed = await this.request("/token?grant_type=refresh_token", {
        method: "POST", body: { refresh_token: session.refresh_token }
      });
      this.saveSession(refreshed);
      return refreshed;
    } catch {
      this.saveSession(null);
      return null;
    }
  }
  async getUser() {
    let session = this.session;
    if (!session?.access_token) return null;
    if (session.expires_at && session.expires_at * 1000 <= Date.now() + 30000) {
      session = await this.refreshSession();
      if (!session?.access_token) return null;
    }
    try { return await this.request("/user", { token: session.access_token }); }
    catch {
      const refreshed = await this.refreshSession();
      if (!refreshed?.access_token) { this.saveSession(null); return null; }
      try { return await this.request("/user", { token: refreshed.access_token }); }
      catch { this.saveSession(null); return null; }
    }
  }
  async signOut() {
    const session = this.session;
    try { if (session?.access_token) await this.request("/logout", { method: "POST", token: session.access_token }); }
    finally { this.saveSession(null); }
  }
}
