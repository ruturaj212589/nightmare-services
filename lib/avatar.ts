import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { service } from "./supabase";

const maximum=4*1024*1024;
export function ownedAvatar(path:string|null|undefined,user:string):path is string {
  return Boolean(path && path.startsWith(user+"/") && /^[a-f0-9-]{36}\.webp$/.test(path.slice(user.length+1)));
}
export async function uploadAvatar(file:File,user:string) {
  if (file.size>maximum) throw new Error("Choose a picture under 4 MB.");
  const input=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:20_000_000,failOn:"error"});
  const metadata=await input.metadata();
  if (!metadata.format || !["jpeg","png","webp","avif"].includes(metadata.format)) throw new Error("Choose a JPEG, PNG, WebP or AVIF picture.");
  const path=user+"/"+randomUUID()+".webp";
  const image=await input.rotate().resize(320,320,{fit:"cover"}).webp({quality:82}).toBuffer();
  const {error}=await service().storage.from("avatars").upload(path,image,{contentType:"image/webp",cacheControl:"60"});
  if (error) throw new Error("The picture could not be uploaded.");
  return path;
}
export async function removeAvatar(path:string|null|undefined,user:string) {
  if (ownedAvatar(path,user)) await service().storage.from("avatars").remove([path]);
}
export async function avatarPreview(path:string|null|undefined,user:string) {
  if (!ownedAvatar(path,user)) return null;
  const {data}=await service().storage.from("avatars").createSignedUrl(path,300);
  return data?.signedUrl ?? null;
}
