import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { appUrl, service } from "./supabase";

export const localPath = (value:unknown,fallback="/dashboard") => typeof value==="string" && /^\/(?![\/\\])[A-Za-z0-9/_?=.%&-]*$/.test(value) ? value : fallback;
export const formValue = (data:FormData,key:string) => String(data.get(key) ?? "").trim();

export function sameOrigin(request:Request) {
  const origin=request.headers.get("origin");
  try { return origin===new URL(appUrl).origin; } catch {return false;}
}

export async function limit(namespace:string,identity:string,hits:number,seconds:number) {
  const key=createHash("sha256").update(namespace+":"+identity).digest("hex");
  const {data,error}=await service().rpc("take_rate_limit",{bucket:key,max_hits:hits,within_seconds:seconds});
  if (error) throw new Error("Request protection unavailable.");
  return data===true;
}

export async function requestIdentity() {
  const requestHeaders=await headers();
  return requestHeaders.get("x-vercel-forwarded-for") || requestHeaders.get("x-real-ip") || "local";
}

export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
