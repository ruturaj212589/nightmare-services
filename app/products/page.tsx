import { StorePage } from "@/components/store-page";
export const metadata={title:"All products"};
export default async function Products({searchParams}:{searchParams:Promise<{q?:string;category?:string}>}) {
  return <StorePage params={await searchParams} home={false}/>;
}
