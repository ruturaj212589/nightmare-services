import { BagView } from "@/components/bag-view";
import { account } from "@/lib/supabase";
export const metadata={title:"Shopping bag"};
export default async function Page() { return <BagView checkout={false} enabled={false} signedIn={!!(await account())}/>; }
