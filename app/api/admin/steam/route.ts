import { NextResponse } from "next/server";
import { z } from "zod";
import { account, admins } from "@/lib/supabase";
import { limit } from "@/lib/guard";
const metadata=z.object({
  name:z.string(),short_description:z.string().optional(),header_image:z.url().optional(),
  screenshots:z.array(z.object({path_full:z.url()})).optional(),pc_requirements:z.union([z.object({minimum:z.string().optional()}),z.array(z.never())]).optional()
});
export async function GET(request:Request){
  const session=await account();
  if (!session || !admins.includes(session.profile.role)) return NextResponse.json({error:"Administrator access required."},{status:403});
  if (!await limit("steam-search",session.user.id,25,300)) return NextResponse.json({error:"Try again shortly."},{status:429});
  const input=new URL(request.url).searchParams.get("q")?.trim() || "";
  if (!input || input.length>100) return NextResponse.json({error:"Enter an App ID or game name."},{status:400});
  const isId=/^[1-9][0-9]{0,9}$/.test(input);
  const endpoint=new URL(isId?"https://store.steampowered.com/api/appdetails":"https://store.steampowered.com/api/storesearch");
  endpoint.searchParams.set(isId?"appids":"term",input);
  endpoint.searchParams.set("cc","in");
  endpoint.searchParams.set("l","english");
  try {
    const response=await fetch(endpoint,{signal:AbortSignal.timeout(10000),cache:"no-store"});
    if (!response.ok) throw new Error("Metadata unavailable");
    const raw=await response.json();
    if (!isId) {
      const items=z.array(z.object({id:z.number().int(),name:z.string()})).parse(raw.items).slice(0,12);
      return NextResponse.json({items});
    }
    const detail=metadata.parse(raw[input]?.data);
    return NextResponse.json({
      id:Number(input),name:detail.name,description:detail.short_description?.replace(/<[^>]*>/g,"") || "",
      requirements:detail.pc_requirements && !Array.isArray(detail.pc_requirements) ? detail.pc_requirements.minimum?.replace(/<[^>]*>/g," ") || "" : "",
      source:"https://store.steampowered.com/app/"+input, images:[detail.header_image,...(detail.screenshots || []).slice(0,8).map(image=>image.path_full)].filter(Boolean)
    });
  } catch {return NextResponse.json({error:"Steam metadata is unavailable for that search."},{status:502});}
}
