import Image from "next/image";
import { UserRound } from "lucide-react";
import type { requireAccount } from "@/lib/supabase";
import { avatarPreview } from "@/lib/avatar";
import { dashboardAction } from "@/app/dashboard/actions";
import { AuthSubmit } from "./auth-controls";

export async function ProfileEditor({session}:{session:Awaited<ReturnType<typeof requireAccount>>}) {
  const {client,user,profile}=session;
  const {data,error}=await client.from("profiles").select("username,avatar_path").eq("id",user.id).single();
  if (error) return <p className="notice" role="status">Apply the latest database upgrade to enable profile pictures and usernames.</p>;
  const avatar=await avatarPreview(data.avatar_path,user.id).catch(()=>null);
  return <form className="form panel" action={dashboardAction}>
    <input type="hidden" name="action" value="profile"/>
    <div className="profile-avatar">{avatar?<Image src={avatar} unoptimized width={76} height={76} alt="Your profile picture"/>:<UserRound size={32} aria-hidden="true"/>}</div>
    <label>Profile picture<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp,image/avif"/></label>
    {data.avatar_path && <label><input name="remove_avatar" type="checkbox"/> Remove current picture</label>}
    <label>Username<input name="username" defaultValue={data.username || ""} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_]{2,23}" placeholder="your_username" autoComplete="off"/></label>
    <label>Display name<input name="name" defaultValue={profile.name} maxLength={100}/></label>
    <p className="muted">{user.email}</p>
    <AuthSubmit busy="Saving profile…">Save profile</AuthSubmit>
  </form>;
}
