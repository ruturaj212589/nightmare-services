import "server-only";
import {randomUUID} from "node:crypto";
import sharp from "sharp";
import { service } from "./supabase";

const maximum=8*1024*1024;
const importedHosts=new Set(["cdn.cloudflare.steamstatic.com","shared.fastly.steamstatic.com","cdn.akamai.steamstatic.com","cdn.steamstatic.com",...(process.env.ARTWORK_IMPORT_HOSTS || "").split(",").map(host=>host.trim()).filter(Boolean)]);
export async function readMedia(file:FormDataEntryValue|null,source:string){
  if (file instanceof File && file.size) {
    if (file.size>maximum) throw new Error("Choose an image up to 8 MB.");
    return Buffer.from(await file.arrayBuffer());
  }
  const url=new URL(source);
  if (url.protocol!=="https:" || url.port || url.username || url.password || !importedHosts.has(url.hostname)) throw new Error("Choose an HTTPS URL from a configured artwork host.");
  const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(10000),cache:"no-store"});
  if (!response.ok || !response.body || Number(response.headers.get("content-length"))>maximum) throw new Error("Could not download the image.");
  const reader=response.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0;
  try {
    for(;;) {
      const run=await reader.read();
      if (run.done) break;
      total+=run.value.byteLength;
      if (total>maximum) throw new Error("Choose an image up to 8 MB.");
      chunks.push(run.value);
    }
  } finally {await reader.cancel();}
  return Buffer.concat(chunks);
}

export async function storeMedia(bytes:Buffer,folder:string) {
  const image=sharp(bytes,{limitInputPixels:25_000_000,failOn:"error"});
  const metadata=await image.metadata();
  if (!metadata.format || !["jpeg","png","webp","avif","gif"].includes(metadata.format)) throw new Error("Use a supported raster image.");
  const path=folder+"/"+randomUUID()+".webp";
  const converted=await image.rotate().resize({width:1920,height:1600,fit:"inside",withoutEnlargement:true}).webp({quality:85}).toBuffer();
  const bucket=service().storage.from("catalog");
  const {error}=await bucket.upload(path,converted,{contentType:"image/webp",cacheControl:"31536000",upsert:false});
  if (error) throw new Error("Image storage is unavailable.");
  return {url:bucket.getPublicUrl(path).data.publicUrl,path};
}
export async function deleteMedia(path:string) {
  await service().storage.from("catalog").remove([path]);
}
