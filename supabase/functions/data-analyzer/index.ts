import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://argeliovigoa.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const githubToken = Deno.env.get("DATA_ANALYZER_GITHUB_TOKEN");
  const githubRepository = Deno.env.get("DATA_ANALYZER_GITHUB_REPOSITORY") ?? "ArgelioVigoa/Data-Analyzer";
  const githubWorkflow = Deno.env.get("DATA_ANALYZER_GITHUB_WORKFLOW") ?? "kaggle-worker.yml";
  const githubRef = Deno.env.get("DATA_ANALYZER_GITHUB_REF") ?? "architecture/modular-refactor";

  if (!supabaseUrl || !anonKey || !serviceRoleKey || !githubToken) {
    return json({ error: "Server configuration is incomplete. Configure the Supabase and GitHub function secrets." }, 503);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Invalid or expired session" }, 401);

  let input: Record<string, unknown>;
  try {
    input = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON" }, 400);
  }

  const jobType = input.job_type;
  const payload = input.payload ?? {};
  if (jobType !== "monte_carlo_pi" && jobType !== "descriptive_statistics") {
    return json({ error: "Unsupported job_type. Allowed: monte_carlo_pi, descriptive_statistics." }, 422);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || JSON.stringify(payload).length > 1_000_000) {
    return json({ error: "payload must be a JSON object no larger than 1 MB" }, 422);
  }
  if (jobType === "monte_carlo_pi") {
    const samples = (payload as Record<string, unknown>).samples ?? 100_000;
    if (!Number.isInteger(samples) || Number(samples) < 1 || Number(samples) > 2_000_000) {
      return json({ error: "samples must be an integer between 1 and 2,000,000" }, 422);
    }
  } else {
    const values = (payload as Record<string, unknown>).values;
    if (!Array.isArray(values) || values.length < 1 || values.length > 100_000 ||
      !values.every((v) => typeof v === "number" && Number.isFinite(v))) {
      return json({ error: "values must contain 1 to 100,000 finite numbers" }, 422);
    }
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: job, error: insertError } = await admin
    .from("data_analyzer_jobs")
    .insert({ user_id: userData.user.id, job_type: jobType, payload, status: "queued" })
    .select("id,job_type,status,created_at")
    .single();

  if (insertError || !job) return json({ error: "Could not create computation job" }, 500);

  const dispatchUrl = `https://api.github.com/repos/${githubRepository}/actions/workflows/${githubWorkflow}/dispatches`;
  const dispatch = await fetch(dispatchUrl, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${githubToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ref: githubRef,
      inputs: {
        job_id: job.id,
        job_type: jobType,
        payload_json: JSON.stringify(payload),
      },
    }),
  });

  if (!dispatch.ok) {
    await admin.from("data_analyzer_jobs").update({
      status: "failed",
      error: `GitHub Actions dispatch failed (HTTP ${dispatch.status}). Check the repository workflow and token permissions.`,
      finished_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", job.id);
    return json({ error: "Job was recorded but the remote runner could not be started", job_id: job.id }, 502);
  }

  return json({ id: job.id, job_type: job.job_type, status: "queued", created_at: job.created_at }, 202);
});
