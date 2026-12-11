import Link from "next/link";
import { authenticate } from "@/app/auth/actions";
import { siteConfiguration } from "@/lib/catalog";
import { AuthSubmit, PasswordField } from "./auth-controls";
const copy={login:"Sign in",register:"Create account",forgot:"Reset your password",reset:"Choose a new password"};
export type AuthSearch={next?:string;error?:string;message?:string};
export async function AuthForm({mode,params}:{mode:keyof typeof copy;params:AuthSearch}) {
  const {state}=await siteConfiguration();
  const notice={
    preview:"Account services are unavailable in the local catalog preview.",
    "needs-migrations":"Account setup is incomplete. Apply the Nightmare Services database migrations to the connected Supabase project.",
    unavailable:"Account services could not reach the configured database. Check the Supabase project URL and API settings.",
    ready:""
  }[state];
  return <section className="wrap inner narrow"><h1>{copy[mode]}</h1>
    {notice && <p className="notice" role="status">{notice}</p>}
    {typeof params.error==="string" && <p className="notice error" role="alert">{params.error}</p>}
    {typeof params.message==="string" && <p className="notice" role="status">{params.message}</p>}
    <form className="form panel" action={authenticate}>
      <input type="hidden" name="mode" value={mode}/><input type="hidden" name="next" value={params.next || ""}/>
      {mode!=="reset" && <label>Email<input name="email" type="email" autoComplete={mode==="login"?"username":"email"} inputMode="email" required maxLength={254}/></label>}
      {mode!=="forgot" && <PasswordField mode={mode}/>}
      <AuthSubmit disabled={state!=="ready"} busy={mode==="login"?"Signing in…":"Please wait…"}>{mode==="forgot"?"Send reset link":mode==="reset"?"Update password":copy[mode]}</AuthSubmit>
      {mode==="login" && <><Link href="/forgot-password">Forgot password?</Link><Link href={"/register"+(params.next?"?next="+encodeURIComponent(params.next):"")}>Create account</Link></>}
      {mode!=="login" && <Link href="/login">Back to sign in</Link>}
    </form>
    {mode==="login" && <form className="actions detail-panel" action={authenticate}><input type="hidden" name="mode" value="google"/><input type="hidden" name="next" value={params.next || ""}/><AuthSubmit subtle disabled={state!=="ready"} busy="Opening Google…">Continue with Google</AuthSubmit></form>}
  </section>;
}
