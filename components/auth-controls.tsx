"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

export function PasswordField({mode}:{mode:"login"|"register"|"reset"}) {
  const [show,setShow]=useState(false);
  return <div className="stack auth-password">
    <label htmlFor="auth-password">Password</label>
    <div className="auth-password-row">
      <input id="auth-password" name="password" type={show?"text":"password"} autoComplete={mode==="login"?"current-password":"new-password"} minLength={mode==="login"?1:12} maxLength={128} required aria-describedby={mode==="login"?undefined:"password-hint"}/>
      <button type="button" className="button subtle" onClick={()=>setShow(!show)} aria-pressed={show}>{show?"Hide":"Show"}</button>
    </div>
    {mode!=="login" && <span className="muted" id="password-hint">Use at least 12 characters.</span>}
  </div>;
}

export function AuthSubmit({children,busy,disabled=false,subtle=false}:{children:React.ReactNode;busy:string;disabled?:boolean;subtle?:boolean}) {
  const {pending}=useFormStatus();
  return <button type="submit" className={"button "+(subtle?"subtle":"primary")} disabled={disabled || pending} aria-busy={pending}>{pending?busy:children}</button>;
}
