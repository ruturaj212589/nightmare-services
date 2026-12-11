import { BagView } from "@/components/bag-view";
import { account } from "@/lib/supabase";
import { gatewayReady } from "@/lib/commerce";
export const metadata={title:"Checkout"};
export default async function Page() {return <BagView checkout enabled={gatewayReady} signedIn={!!(await account())}/>;}
