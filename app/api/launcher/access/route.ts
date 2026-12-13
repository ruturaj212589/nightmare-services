import { createClient } from "@supabase/supabase-js";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const response = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers });
const unavailable = () => response({ allowed: false, code: "unavailable", reason: "License verification is temporarily unavailable. Try again when connected." }, 503);

function versionParts(value: string | null) {
  if (!value || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value)) return null;
  return value.split(".").map(Number);
}

export async function GET(request: Request) {
  const token = /^Bearer ([\w.-]{1,8192})$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  const unauthorized = () => response({ allowed: false, code: "session_revoked", reason: "Sign in again to continue." }, 401);
  if (!token) return unauthorized();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return unavailable();
  const minimum = versionParts(process.env.LAUNCHER_MIN_VERSION || "5.1.0");
  if (!minimum) return unavailable();

  try {
    const client = createClient(url, key, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await client.auth.getUser(token);
    if (authError) return !authError.status || authError.status >= 500 ? unavailable() : unauthorized();
    if (!user) return unauthorized();
    if (!user.email_confirmed_at) {
      return response({ allowed: false, code: "email_unverified", reason: "Verify your email address to continue." }, 403);
    }

    const { data, error } = await client.rpc("launcher_access");
    if (error || !data || typeof data.allowed !== "boolean" || typeof data.reason !== "string") return unavailable();
    if (data.allowed) {
      const deployed = versionParts(request.headers.get("X-Launcher-Version"));
      const difference = deployed?.map((part, index) => part - minimum[index]).find(Boolean) ?? 0;
      if (!deployed || difference < 0) {
        return response({ allowed: false, code: "update_required", reason: "Update Nightmare Launcher to continue.", serverTime: data.serverTime }, 426);
      }
    }
    const account = { id: user.id, email: user.email, name: data.accountName || user.user_metadata?.full_name || "", picture: user.user_metadata?.avatar_url ?? null };
    return response({ ...data, account }, data.allowed ? 200 : data.code === "session_revoked" ? 401 : data.code === "maintenance" ? 503 : 403);
  } catch {
    return unavailable();
  }
}
