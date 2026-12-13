export type Category = { slug: string; name: string };
export type Plan = { id: string; name: string; price: number; list_price: number | null; duration_minutes: number | null; stock: number; enabled: boolean };
export type Artwork = { id?: string; url: string; kind: "cover" | "banner" | "gallery"; alt: string; source_url: string; permission: string; position: number; approved?: boolean; width?: number; height?: number };
export type Product = {
  reference?: {title:string; price:number; original?:number; period?:string; color:string};
  id: string; slug: string; title: string; category: string; platform: string;
  description: string; requirements: string; terms: string; delivery: string;
  example: boolean; authorized: boolean; published: boolean; featured: boolean;
  cloud: boolean; badge: string; popularity: number; created_at: string;
  steam_app_id: number | null; product_images: Artwork[]; product_plans: Plan[];
};
export type Settings = {
  name: string; tagline: string; heading: string; heading_accent: string; description: string;
  announcement: string; accent: string; secondary: string; logo_url: string; favicon_url: string;
  discord_url: string; support_email: string; contact: string; maintenance: boolean;
  faq: { question: string; answer: string }[];
  footer_links: { label: string; href: string }[];
};
export type Banner = { title: string; body: string; product_id: string | null; href: string; position: number };
export type Review = { id: string; rating: number; body: string; created_at: string };
export const categories: Category[] = [
  {slug:"pc-games",name:"PC Games"},{slug:"cloud-gaming",name:"Cloud Gaming"},{slug:"software",name:"Software"},
  {slug:"digital-subscriptions",name:"Digital Subscriptions"},{slug:"gift-cards",name:"Gift Cards"},{slug:"special-offers",name:"Special Offers"}
];
export const defaults: Settings = {
  name:"Nightmare Services",tagline:"Your Ultimate Digital Marketplace",
  heading:"Discover games.",heading_accent:"Explore digital services.",
  description:"Browse PC games, software, subscriptions and cloud gaming in one place. Explore the catalog, view each listing’s availability and manage your orders from your account.",
  announcement:"",accent:"#7c87ff",secondary:"#a8b1ff",logo_url:"",favicon_url:"",
  discord_url:"https://discord.gg/Ax6YKSK6XH",support_email:"",contact:"",maintenance:false,
  faq:[
    {question:"Can I buy games shown in the catalog?",answer:"Catalog examples are for browsing. Each listing shows whether it is available to order."},
    {question:"How are digital orders delivered?",answer:"Check the delivery section on an available listing for the authorized delivery method and access duration."},
    {question:"How do payments work?",answer:"Where enabled, checkout creates a merchant UPI QR for an eligible order. Orders update after the payment is verified."},
    {question:"How do I get help with an order?",answer:"Open a support ticket from your dashboard and select your order to share its details with support."}
  ],
  footer_links:[{label:"About",href:"/about"},{label:"Contact",href:"/contact"},{label:"Terms",href:"/terms"},{label:"Privacy",href:"/privacy"},{label:"Refund",href:"/refund"},{label:"Delivery",href:"/delivery"},{label:"Track order",href:"/track-order"}]
};
export const money = (paise: number) => new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR",maximumFractionDigits:paise % 100 ? 2 : 0}).format(paise / 100);
export const availablePlans = (product: Product) => product.authorized && !product.example ? product.product_plans.filter(plan => plan.stock > 0 && plan.enabled).sort((a,b)=>a.price-b.price) : [];
export const cover = (product: Product, kind: Artwork["kind"] = "cover") => product.product_images.find(image => image.kind === kind && image.approved !== false);
export const statusName = (status: string) => status.replaceAll("_"," ").replace(/\b\w/g, character => character.toUpperCase());
export function safeLink(value: string) {
  if (value.startsWith("/") && !/^\/[\/\\]/.test(value)) return value;
  try { return new URL(value).protocol === "https:" ? value : undefined; } catch { return undefined; }
}
