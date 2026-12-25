import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    console.error("Supabase server credentials are not configured.");
    return respond(500, { error: "Password reset is not configured." });
  }
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in as the site owner to continue." });
  }

  const userClient = createClient(projectUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(
    authorization.slice("Bearer ".length),
  );
  if (userError || !userData.user) {
    return respond(401, { error: "Your sign-in has expired. Sign in again." });
  }

  const admin = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: owner, error: ownerError } = await admin
    .from("comment_admins")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (ownerError) {
    console.error("Could not verify the password reset permission:", ownerError);
    return respond(500, { error: "Could not verify owner permissions." });
  }
  if (!owner) {
    return respond(403, { error: "Only the site owner can reset passwords." });
  }

  let payload: { username?: unknown; password?: unknown };
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return respond(400, { error: "Invalid request body." });
    }
    payload = body as { username?: unknown; password?: unknown };
  } catch {
    return respond(400, { error: "Invalid request body." });
  }

  const username = typeof payload.username === "string"
    ? payload.username.trim().toLowerCase()
    : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const passwordBytes = new TextEncoder().encode(password).length;
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return respond(400, { error: "Enter a valid account nickname." });
  }
  if (passwordBytes < 10 || passwordBytes > 72) {
    return respond(400, {
      error: "Password must be between 10 and 72 bytes.",
    });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (profileError) {
    console.error("Could not find the account for password reset:", profileError);
    return respond(500, { error: "Could not find that account." });
  }
  if (!profile) {
    return respond(404, { error: "No account has that nickname." });
  }

  const { error: resetError } = await admin.auth.admin.updateUserById(
    profile.id,
    { password },
  );
  if (resetError) {
    console.error("Could not reset the account password:", resetError);
    return respond(500, { error: "Could not reset that password." });
  }
  return respond(200, { reset: true });
});
