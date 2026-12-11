import { readFile,writeFile } from "node:fs/promises";
const examples=JSON.parse(await readFile(new URL("../data/artwork.json",import.meta.url),"utf8")).toSorted((a,b)=>Number(Boolean(b.cover))-Number(Boolean(a.cover)));
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
const commands=["-- Development browse-only examples. No inventory or price is created.", "begin;"];
for (const [position,item] of examples.entries()){
  commands.push("insert into products(slug,title,category,platform,description,example,published,featured,position,steam_app_id) values("+
    [literal(item.slug),literal(item.title),"'pc-games'",literal(item.platform),"'This title is included as a catalog example.'","true","true",position<4?"true":"false",position,item.steamId || "null"].join(",")+
    ") on conflict(slug) do nothing;");
  for (const kind of ["cover","banner"]){
    if (!item[kind]) continue;
    commands.push("insert into product_images(product_id,kind,url,alt,source_url,permission,approved) select id,"+
      [literal(kind),literal(item[kind]),literal(item.title),literal(item.source),literal(item.permission),"true"].join(",")+
      " from products where slug="+literal(item.slug)+" and example on conflict do nothing;");
  }
}
commands.push("commit;","");
await writeFile(new URL("../supabase/seed.sql",import.meta.url),commands.join("\n"));
