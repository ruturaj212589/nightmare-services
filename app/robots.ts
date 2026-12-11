import { appUrl } from "@/lib/supabase";
import type { MetadataRoute } from "next";
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:"*",allow:"/",disallow:["/admin","/dashboard","/checkout","/orders","/api","/auth"]},sitemap:new URL("/sitemap.xml",appUrl).toString()};}
