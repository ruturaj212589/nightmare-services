import { Catalog } from "./catalog";
import { settings, storefront } from "@/lib/catalog";
import { account } from "@/lib/supabase";
export async function StorePage({params,home=true}:{params:{q?:string;category?:string};home?:boolean}) {
  const [store,site,session]=await Promise.all([storefront(),settings(),account()]);
  return <Catalog {...store} site={site} q={typeof params.q==="string"?params.q:""} category={typeof params.category==="string"?params.category:""} signedIn={!!session} home={home}/>;
}
