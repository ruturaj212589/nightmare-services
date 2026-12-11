import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export async function db() {
  if (!url || !key) throw new Error("Supabase is unavailable.");
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: entries => { try { entries.forEach(({name,value,options}) => jar.set(name,value,options)); } catch {} }
    }
  });
}

export function service() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) throw new Error("Server database credentials are unavailable.");
  return createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
}

export async function account() {
  if (!configured) return null;
  const client = await db();
  const {data:{user}} = await client.auth.getUser();
  if (!user) return null;
  const {data:profile} = await client.from("profiles").select("name,role,suspended").eq("id",user.id).maybeSingle();
  if (!profile || profile.suspended) return null;
  return { user, profile, client };
}

export async function requireAccount(next:string, roles?:string[]) {
  const session = await account();
  if (!session) redirect("/login?next="+encodeURIComponent(next));
  if (roles && !roles.includes(session.profile.role)) redirect("/dashboard?error="+encodeURIComponent("You do not have access to that workspace."));
  return session;
}

export const staff = ["support","admin","super_admin"];
export const admins = ["admin","super_admin"];
