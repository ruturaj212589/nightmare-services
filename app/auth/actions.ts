"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appUrl, configured, db } from "@/lib/supabase";
import { formValue, localPath, limit, requestIdentity } from "@/lib/guard";
import { siteConfiguration } from "@/lib/catalog";

export async function authenticate(data:FormData) {
  const mode=formValue(data,"mode");
  const pages:Record<string,string>={login:"/login",register:"/register",forgot:"/forgot-password",reset:"/reset-password",google:"/login"};
  const page=Object.hasOwn(pages,mode)?pages[mode]:"/login";
  const next=localPath(data.get("next"));
  const fail=(message:string)=>redirect(page+"?error="+encodeURIComponent(message)+"&next="+encodeURIComponent(next));
  if (!configured) return fail("Account services require a configured Supabase project.");
  if (!Object.hasOwn(pages,mode)) return fail("Invalid account action.");
  const {state}=await siteConfiguration();
  if (state==="needs-migrations") return fail("Apply the Nightmare Services database migrations before using accounts.");
  if (state!=="ready") return fail("The account database is currently unavailable.");
  let allowed=false;
  try {allowed=await limit("auth",await requestIdentity(),48,900);} catch {return fail("Account services are temporarily unavailable.");}
  if (!allowed) return fail("Too many requests. Try again in a few minutes.");
  const client=await db();
  const callback=new URL("/auth/callback",appUrl);
  callback.searchParams.set("next",mode==="forgot"?"/reset-password":next);
  const email=formValue(data,"email").toLowerCase();
  const password=String(data.get("password") ?? "");
  if (mode==="google") {
    const {data:result,error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo:callback.toString()}});
    if (error || !result.url) return fail("Google sign-in is unavailable.");
    redirect(result.url);
  }
  if (mode!=="reset" && !z.email().safeParse(email).success) return fail("Enter a valid email address.");
  if (["register","reset"].includes(mode) && (password.length<12 || password.length>128)) return fail("Use a password with 12 to 128 characters.");
  if (mode==="register") {
    const {error}=await client.auth.signUp({email,password,options:{emailRedirectTo:callback.toString()}});
    if (error) return fail("Registration could not be completed.");
    redirect("/login?message="+encodeURIComponent("Check your email for a confirmation link."));
  }
  if (mode==="forgot") {
    await client.auth.resetPasswordForEmail(email,{redirectTo:callback.toString()});
    redirect(page+"?message="+encodeURIComponent("If an account exists, a reset link will arrive by email."));
  }
  if (mode==="reset") {
    const {data:{user}}=await client.auth.getUser();
    if (!user) return fail("Open your password reset link first.");
    const {error}=await client.auth.updateUser({password});
    if (error) return fail("Your password could not be changed.");
    redirect("/dashboard?message="+encodeURIComponent("Password updated."));
  }
  if (password.length>128) return fail("Email or password is incorrect.");
  const {data:result,error}=await client.auth.signInWithPassword({email,password});
  if (error || !result.user) return fail("Email or password is incorrect, or your email needs verification.");
  const {data:profile}=await client.from("profiles").select("suspended").eq("id",result.user.id).maybeSingle();
  if (!profile || profile.suspended) {
    await client.auth.signOut();
    return fail("This account is unavailable.");
  }
  redirect(next);
}

export async function logout() {
  if (configured) await (await db()).auth.signOut();
  redirect("/");
}
