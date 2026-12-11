import { cache } from "react";
import { db, configured } from "./supabase";
import { defaults, type Product, type Settings, type Banner, type Category } from "./types";
import local from "@/data/artwork.json";

type Seed = {slug:string; title:string; platform:string; steamId?: number};
const columns = "*, product_images(*), product_plans(*)";

type SiteState = "preview" | "ready" | "needs-migrations" | "unavailable";

export const siteConfiguration = cache(async ():Promise<{site:Settings;state:SiteState}> => {
  if (!configured) return {site:defaults,state:"preview"};
  try {
    const client=await db();
    const {data,error}=await client.from("website_settings").select("data,maintenance").eq("id",1).maybeSingle();
    if (error) {
      const state=["PGRST205","42P01"].includes(error.code) ? "needs-migrations" : "unavailable";
      return {site:defaults,state};
    }
    return {site:{...defaults,...(data?.data as Partial<Settings>),maintenance:data?.maintenance ?? false},state:"ready"};
  } catch {
    return {site:defaults,state:"unavailable"};
  }
});

export const settings = cache(async () => (await siteConfiguration()).site);

export const storefront = cache(async () => {
  if (!configured) return {products:(local as Seed[]).map((seed,index):Product=>{
    return {
      id:seed.slug,slug:seed.slug,title:seed.title,category:"pc-games",platform:seed.platform,
      description:"This title is included as a catalog example.",requirements:"",terms:"",delivery:"",
      example:true,authorized:false,published:true,featured:index<4,cloud:false,badge:"",popularity:0,
      steam_app_id:seed.steamId ?? null,created_at:"2026-12-11",product_images:[],product_plans:[]
    };
  }),banners:[] as Banner[],categoryList:[] as Category[]};
  const client = await db();
  const [products,banners,categoryList] = await Promise.all([
    client.from("products").select(columns).eq("published",true).order("featured",{ascending:false}).order("position").limit(1000),
    client.from("banners").select("title,body,product_id,href,position").eq("published",true).order("position"),
    client.from("categories").select("slug,name").order("position")
  ]);
  if (products.error || banners.error || categoryList.error) throw new Error("The catalog is unavailable.");
  return {products:products.data as Product[],banners:banners.data as Banner[],categoryList:categoryList.data as Category[]};
});

