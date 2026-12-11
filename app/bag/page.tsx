import { BagView } from "@/components/bag-view";
import { account } from "@/lib/supabase";
import { settings } from "@/lib/catalog";
export const metadata={title:"Shopping bag"};
export default async function Page() { return <BagView checkout={false} enabled={false} signedIn={!!(await account())} invite={(await settings()).discord_url}/>; }
