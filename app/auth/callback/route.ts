import { type NextRequest, NextResponse } from "next/server";
import { appUrl, configured, db } from "@/lib/supabase";
import { localPath } from "@/lib/guard";
export async function GET(request:NextRequest) {
  const code=request.nextUrl.searchParams.get("code");
  const path=localPath(request.nextUrl.searchParams.get("next"));
  if (configured && code) {
    const {error}=await (await db()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(path,appUrl));
  }
  return NextResponse.redirect(new URL("/login?error=This%20sign-in%20link%20is%20unavailable.",appUrl));
}
