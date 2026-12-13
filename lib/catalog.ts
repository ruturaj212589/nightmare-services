import { cache } from "react";
import { db, configured } from "./supabase";
import { defaults, type Product, type Settings, type Banner, type Category } from "./types";
import local from "@/data/artwork.json";

import reference from "@/data/rentpass-games.json";
import userArtwork from "@/data/user-game-artwork.json";
import zipArtwork from "@/data/zip-game-artwork.json";

const references = new Map(reference.games.map(game => [game.slug, game]));
const localSlugs = new Set(local.map(game => game.slug));
const suppliedArtwork = [...zipArtwork, ...userArtwork];
const userCovers = new Map(suppliedArtwork.map(game => [game.slug, game]));

function withReference(product: Product): Product {
  const game = references.get(product.slug);
  const supplied = userCovers.get(product.slug);
  const cover = supplied && !product.product_images.some(image => image.kind === "cover") ? [{
    url: supplied.cover, kind: "cover" as const, alt: product.title + " artwork",
    source_url: supplied.source, permission: supplied.permission, position: 0,
    ...("width" in supplied ? {width:supplied.width,height:supplied.height} : {})
  }] : [];
  return {
    ...product,
    product_images: [...product.product_images, ...cover],
    ...(product.example && game ? {reference: {
      title: game.title,
      price: game.price * 100,
      original: game.original ? game.original * 100 : undefined,
      period: game.period,
      color: game.color
    }} : {})
  };
}

function example(slug: string, title: string, platform: string): Product {
  return {
    id:slug, slug, title, category:"pc-games", platform,
    description:"This title is included as a catalog example.", requirements:"", terms:"", delivery:"",
    example:true, authorized:false, published:true, featured:false, cloud:false, badge:"", popularity:0,
    steam_app_id:null, created_at:"2026-12-12", product_images:[], product_plans:[]
  };
}

function catalogProducts(products: Product[]) {
  const extraTitles = new Map(local.map(game => [game.slug,game.title]));
  const arc = suppliedArtwork.filter((game,index) => !references.has(game.slug) && !products.some(product => product.slug === game.slug) && suppliedArtwork.findIndex(item => item.slug===game.slug)===index)
    .map(game => example(game.slug, extraTitles.get(game.slug) || ("title" in game ? game.title : game.slug.replaceAll("-", " ")), "PC"));
  // Once the import is installed, respect the admin's publish and archive choices.
  if (products.some(product => "reference_catalog" in product)) return [...products, ...arc].map(withReference);
  const extras = reference.games
    .filter(game => !localSlugs.has(game.slug) && !products.some(product => product.slug === game.slug))
    .map(game => example(game.slug, game.title, "PC"));
  return [...products, ...extras, ...arc].map(withReference);
}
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
  if (!configured) {
    const examples = local.map((seed,index) => ({
      ...example(seed.slug, seed.title, seed.platform),
      featured:index<4, steam_app_id:seed.steamId ?? null
    }));
    return {products:catalogProducts(examples), banners:[] as Banner[], categoryList:[] as Category[]};
  }
  const client = await db();
  const [products,banners,categoryList] = await Promise.all([
    client.from("products").select(columns).eq("published",true).order("featured",{ascending:false}).order("position").limit(1000),
    client.from("banners").select("title,body,product_id,href,position").eq("published",true).order("position"),
    client.from("categories").select("slug,name").order("position")
  ]);
  if (products.error || banners.error || categoryList.error) throw new Error("The catalog is unavailable.");
  return {products:catalogProducts(products.data as Product[]),banners:banners.data as Banner[],categoryList:categoryList.data as Category[]};
});

