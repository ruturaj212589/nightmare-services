import "server-only";
import { z } from "zod";
import type { requireAccount } from "@/lib/supabase";
import { formValue } from "@/lib/guard";
import { removeAvatar, uploadAvatar } from "@/lib/avatar";

export async function saveProfile(form:FormData,{client,user}:Awaited<ReturnType<typeof requireAccount>>) {
  const input=z.object({name:z.string().max(100),username:z.string().regex(/^[a-z0-9][a-z0-9_]{2,23}$/).or(z.literal(""))}).safeParse({
    name:formValue(form,"name"),username:formValue(form,"username").toLowerCase()
  });
  if (!input.success) return "Use 3–24 letters, numbers or underscores for the username.";
  const avatar=form.get("avatar");
  const incoming=avatar instanceof File && avatar.size>0 ? avatar : null;
  const remove=form.get("remove_avatar")==="on";
  if (remove && incoming) return "Choose either a replacement picture or removal.";
  const {data:profile,error}=await client.from("profiles").select("avatar_path").eq("id",user.id).single();
  if (error) return "Profile details are unavailable. Apply the latest database migration.";
  let nextPath:string|null=profile.avatar_path;
  if (incoming) {
    try {nextPath=await uploadAvatar(incoming,user.id);}
    catch {return "The picture could not be uploaded. Choose a valid image under 4 MB.";}
  } else if (remove) {
    nextPath=null;
  }
  const values={name:input.data.name,username:input.data.username || null,avatar_path:nextPath};
  let update=client.from("profiles").update(values).eq("id",user.id);
  update=profile.avatar_path===null ? update.is("avatar_path",null) : update.eq("avatar_path",profile.avatar_path);
  const saved=await update.select("id").maybeSingle();
  if (saved.error || !saved.data) {
    if(nextPath!==profile.avatar_path) await removeAvatar(nextPath,user.id);
    if (saved.error?.code==="23505") return "That username is already taken.";
    return "Profile could not be saved. Refresh and try again.";
  }
  if (nextPath!==profile.avatar_path) await removeAvatar(profile.avatar_path,user.id);
  return "";
}
