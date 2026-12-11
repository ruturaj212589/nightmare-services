import Link from "next/link";
import type { ReactNode } from "react";
import { defaults, safeLink } from "@/lib/types";

export function DiscordLink({invite,children="Ask Nightmare Hub on Discord",className="button subtle"}:{
  invite?:string;
  children?:ReactNode;
  className?:string;
}) {
  return <Link className={className} href={safeLink(invite || "") || defaults.discord_url}>{children}</Link>;
}
