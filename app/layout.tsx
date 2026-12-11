import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { settings } from "@/lib/catalog";
import { account, appUrl } from "@/lib/supabase";
import { Shell } from "@/components/shell";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const site = await settings();
  return {
    metadataBase:new URL(appUrl),
    title:{ default:site.name, template:"%s · "+site.name },
    description:site.description,
    icons:{icon:site.favicon_url || "/icon.svg"},
    openGraph:{type:"website",siteName:site.name,title:site.name,description:site.description}
  };
}

export default async function Layout({children}:{children:ReactNode}) {
  const [site,session] = await Promise.all([settings(),account()]);
  const manage = Boolean(session && ["support","admin","super_admin"].includes(session.profile.role));
  const path=site.maintenance ? (await headers()).get("x-nightmare-route") || "" : "";
  const maintenance=site.maintenance && !manage && !["/login","/forgot-password","/reset-password","/maintenance"].includes(path);
  return <html lang="en"><body style={{"--accent":site.accent,"--secondary":site.secondary} as CSSProperties}>
    <Shell site={site} signedIn={Boolean(session)} manage={manage}>
      {maintenance ? <section className="wrap inner"><h1>Maintenance</h1><p>The marketplace is temporarily offline.</p><Link className="button" href="/login">Staff sign in</Link></section> : children}
    </Shell>
  </body></html>;
}
