import { notFound } from "next/navigation";
import Link from "next/link";
import { settings } from "@/lib/catalog";
const pages:Record<string,{title:string;body:string;policy?:boolean}>={
  about:{title:"About Nightmare Services",body:"Nightmare Services brings together a browsable catalog of PC games, software, subscriptions and authorized digital services. Each listing shows its availability and applicable delivery terms."},
  contact:{title:"Contact",body:"Open a support ticket for order, payment, or technical questions. Sign in to keep the conversation in your dashboard."},
  terms:{title:"Terms and conditions",policy:true,body:"Digital offerings require documented authorization. The plan, access duration, and delivery method are shown on each eligible listing. Catalog examples are browsing entries and cannot be ordered. Review applicable consumer and provider terms before launch."},
  privacy:{title:"Privacy policy",policy:true,body:"The storefront uses account details, order records and support conversations to operate the marketplace. Payment verification uses provider references. The checkout never requests banking passwords, OTPs or UPI PINs. Add retention, rights and actual processors before launch."},
  refund:{title:"Refund policy",policy:true,body:"Open an order support ticket to request cancellation or a refund. A refund status is recorded after a merchant refund has been confirmed. Establish eligibility and decision times before launch."},
  delivery:{title:"Delivery policy",policy:true,body:"Available listings describe their approved delivery method. Confirmed orders show delivery updates and instructions in your account. Establish service-level commitments before launch."},
  shipping:{title:"Shipping policy",policy:true,body:"The marketplace is designed for digital delivery. Check each listing for its delivery method and access terms."},
  maintenance:{title:"Maintenance",body:"Service availability is shown in the catalog. Check back if a service is temporarily unavailable."}
};
export async function generateMetadata({params}:{params:Promise<{info:string}>}) {const {info}=await params;return {title:Object.hasOwn(pages,info)?pages[info].title:"Page unavailable"};}
export default async function Page({params}:{params:Promise<{info:string}>}) {
  const {info}=await params;
  if (!Object.hasOwn(pages,info)) notFound();
  const page=pages[info];
  const site=await settings();
  return <article className="wrap inner narrow"><h1>{page.title}</h1>{page.policy && <p className="notice">Draft policy for review before launch.</p>}<p className="muted">{page.body}</p>
    {info==="contact" && <div className="stack">{site.contact && <p className="preline">{site.contact}</p>}{site.support_email && <a href={"mailto:"+site.support_email}>{site.support_email}</a>}<Link className="button primary" href="/dashboard?tab=support">Open support</Link></div>}
    {info==="about" && <Link href="/art/credits.txt">Artwork credits</Link>}
  </article>;
}
