import { storefront } from "@/lib/catalog";
import { appUrl } from "@/lib/supabase";
import type { MetadataRoute } from "next";
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  const {products}=await storefront();
  return ["/","/products","/cloud-gaming","/about","/contact","/terms","/privacy","/refund","/delivery",...products.map(product=>"/products/"+product.slug)].map(path=>({url:new URL(path,appUrl).toString()}));
}
