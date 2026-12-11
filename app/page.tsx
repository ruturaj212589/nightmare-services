import { StorePage } from "@/components/store-page";
export default async function Home({searchParams}:{searchParams:Promise<{q?:string;category?:string}>}) {
  return <StorePage params={await searchParams}/>;
}
