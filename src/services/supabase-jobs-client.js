/**
 * Browser-side adapter for Supabase Edge Function + RLS-protected job table.
 * Only project URL, anon key and signed-in user's access token belong here.
 * Never place service-role, GitHub or Kaggle secrets in browser code.
 */
export class SupabaseJobsClient {
  constructor({ supabaseUrl = "", anonKey = "", accessToken = "" } = {}) {
    this.supabaseUrl = supabaseUrl.replace(/\/$/, "");
    this.anonKey = anonKey;
    this.accessToken = accessToken;
  }
  get configured() { return Boolean(this.supabaseUrl && this.anonKey); }
  setAccessToken(token) { this.accessToken = token || ""; }
  headers() {
    if (!this.configured) throw new Error("Supabase remote execution is not configured.");
    if (!this.accessToken) throw new Error("Sign in to Supabase before submitting or reading jobs.");
    return { apikey: this.anonKey, Authorization: `Bearer ${this.accessToken}`, "Content-Type": "application/json" };
  }
  async request(path, options = {}) {
    const response = await fetch(`${this.supabaseUrl}${path}`, {
      ...options, headers: { ...this.headers(), ...(options.headers || {}) }, cache: "no-store"
    });
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try { const body = await response.json(); detail = body.error || body.message || body.details || detail; } catch {}
      throw new Error(`Supabase job API error: ${detail}`);
    }
    if (response.status === 204) return null;
    return response.json();
  }
  submitJob({ job_type, payload = {} }, { signal } = {}) {
    return this.request("/functions/v1/data-analyzer", {
      method: "POST", body: JSON.stringify({ job_type, payload }), signal
    });
  }
  listJobs({ limit = 50, signal } = {}) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    return this.request(`/rest/v1/data_analyzer_jobs?select=id,job_type,status,result,error,kaggle_kernel_ref,created_at,started_at,finished_at&order=created_at.desc&limit=${safeLimit}`, { signal });
  }
  async getJob(id, { signal } = {}) {
    const rows = await this.request(`/rest/v1/data_analyzer_jobs?id=eq.${encodeURIComponent(id)}&select=id,job_type,status,result,error,kaggle_kernel_ref,created_at,started_at,finished_at&limit=1`, { signal });
    if (!rows.length) throw new Error("Computation job not found or access denied.");
    return rows[0];
  }
}
