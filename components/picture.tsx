import Image from "next/image";
import type { Artwork } from "@/lib/types";

export function Picture({image, sizes="(max-width: 650px) 50vw, (max-width: 1000px) 33vw, 25vw", priority=false}:{image:Artwork;sizes?:string;priority?:boolean}) {
  return <Image src={image.url} alt={image.alt} fill sizes={sizes} loading={priority?"eager":undefined} />;
}
