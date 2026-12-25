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
    return respond(400, {
      error: "Use a nickname of 3–24 letters, numbers, or underscores.",
    });
  }
  if (passwordBytes < 10 || passwordBytes > 72) {
    return respond(400, {
      error: "Password must be between 10 and 72 bytes.",
    });
  }

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceRoleKey) {
    console.error("Supabase server credentials are not configured.");
    return respond(500, { error: "Registration is not configured." });
  }

  const admin = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: `${username}@username-login.invalid`,
    password,
    email_confirm: true,
    user_metadata: { username },
  });

  if (createError || !created.user) {
    if (
      createError?.message.toLowerCase().includes("already") ||
      createError?.message.toLowerCase().includes("registered")
    ) {
      return respond(409, { error: "That nickname is already taken." });
    }
    console.error("Could not create a comment account:", createError);
    return respond(500, { error: "Could not create the account." });
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id,
    username,
  });

  if (profileError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(
      created.user.id,
    );
    if (cleanupError) {
      console.error("Could not remove an incomplete account:", cleanupError);
    }
    if (profileError.code === "23505") {
      return respond(409, { error: "That nickname is already taken." });
    }
    if (profileError.code === "23514") {
      return respond(400, { error: "That nickname contains a blocked term." });
    }
    console.error("Could not create a comment profile:", profileError);
    return respond(500, { error: "Could not finish creating the account." });
  }

  return respond(201, { created: true });
});
