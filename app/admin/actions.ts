"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { admins, requireAccount,service } from "@/lib/supabase";
import { formValue, limit, uuidPattern } from "@/lib/guard";
import { categories, safeLink } from "@/lib/types";
import { readMedia, storeMedia, deleteMedia } from "@/lib/media";
import { parseCsv } from "@/lib/csv";
import { paymentRequest } from "@/lib/commerce";
import { encryptAccess, emailDeliveredAccess } from "@/lib/access-delivery";

const slug=z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const category=z.string().refine(value=>categories.some(item=>item.slug===value));
const short=z.string().max(300);
const long=z.string().max(6000);
const detailSchema=z.object({
  slug,title:z.string().min(1).max(160),category,platform:short,description:long,requirements:long,delivery:long,terms:long,
  badge:z.enum(["","Trending","Special","New"]),authorization_record:long
});
const webLink=z.string().max(1500).refine(value=>Boolean(safeLink(value)));
const assetUrl=z.string().max(1500).refine(value=>!value || value.startsWith("/art/") || Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && value.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL+"/storage/v1/object/public/catalog/")));
function int(input:string,minimum:number,maximum:number){return z.number().int().min(minimum).max(maximum).parse(Number(input));}
function amount(input:string){if(!/^\d{1,7}(\.\d{1,2})?$/.test(input)) throw new Error("Enter a valid INR amount.");return Math.round(100*Number(input));}

export async function adminAction(form:FormData) {
  const session=await requireAccount("/admin",admins);
  const {client,user,profile}=session;
  const val=(name:string)=>formValue(form,name);
  const flag=(name:string)=>form.get(name)==="on";
  const action=val("action");
  const id=val("id");
  const productId=val("product");
  const actionTab:Record<string,string>={
    product:"products",archive:"products",deleteDraft:"products",duplicate:"products",plan:"products",deletePlan:"products",media:"products",removeMedia:"products",csv:"products",access:"products",removeAccess:"products",cloudProduct:"bookings",
    site:"site",banner:"offers",coupon:"coupons",order:"orders",fulfill:"orders",contact:"orders",customer:"customers",suspend:"customers",launcherAccess:"customers",slot:"bookings",disableSlot:"bookings",payment:"payments",review:"reviews"
  };
  const tab=Object.hasOwn(actionTab,action)?actionTab[action]:"products";
  const slugPath=(uuid:string)=>uuidPattern.test(uuid)?"&id="+uuid:"";
  let target="/admin?tab="+tab+(tab==="products"?slugPath(productId || id):"");
  let failure="";
  try {
    if (!await limit("admin",user.id,75,300)) throw new Error("Try again shortly.");
    if (action==="product") {
      const fields=detailSchema.parse(Object.fromEntries(Object.keys(detailSchema.shape).map(name=>[name,val(name)])));
      const values={...fields,authorized:flag("authorized"),example:flag("example"),published:flag("published"),featured:flag("featured"),cloud:flag("cloud"),auto_delivery:flag("auto_delivery"),
        steam_app_id:val("steam_app_id")?int(val("steam_app_id"),1,2147483647):null,position:int(val("position"),0,100000),popularity:int(val("popularity"),0,100000)};
      if (values.published && values.authorized && !values.authorization_record) throw new Error("Record the provider authorization first.");
      if (values.auto_delivery && (!values.authorized || !values.authorization_record || values.example || values.cloud)) throw new Error("Automatic delivery requires an authorized, sellable product.");
      if (values.auto_delivery && !process.env.FULFILLMENT_ENCRYPTION_KEY) throw new Error("Configure FULFILLMENT_ENCRYPTION_KEY first.");
      const result=uuidPattern.test(id)? await client.from("products").update(values).eq("id",id).select("id").single():await client.from("products").insert(values).select("id").single();
      if (result.error) throw result.error;
      target="/admin?tab=products&id="+result.data.id;
    } else if (action==="archive") {
      if (!uuidPattern.test(id)) throw new Error("Choose a product.");
      const result=await client.from("products").update({published:false,authorized:false}).eq("id",id);
      if (result.error) throw result.error;
      target="/admin?tab=products";
    } else if (action==="deleteDraft") {
      if (!flag("confirm")) throw new Error("Confirm draft deletion.");
      const {data,error}=await client.rpc("delete_unused_draft",{product_key:id});
      if (error) throw error;
      for(const url of data as string[]){
        const path=url.split("/storage/v1/object/public/catalog/")[1];
        if(path?.startsWith(id+"/")) await deleteMedia(path);
      }
      target="/admin?tab=products";
    } else if (action==="duplicate") {
      const {data:source,error}=await client.from("products").select("title,category,platform,description,requirements,delivery,terms,badge,cloud,steam_app_id").eq("id",id).single();
      if (error) throw error;
      const {data,error:copyError}=await client.from("products").insert({...source,slug:slug.parse(val("slug")),title:(source.title+" (copy)").slice(0,160)}).select("id").single();
      if (copyError) throw copyError;
      target="/admin?tab=products&id="+data.id;
    } else if (action==="plan") {
      if (!uuidPattern.test(productId)) throw new Error("Save the product first.");
      const values={product_id:productId,name:z.string().min(1).max(100).parse(val("name")),price:amount(val("price")),list_price:val("list_price")?amount(val("list_price")):null,duration_minutes:val("duration")?int(val("duration"),1,1_000_000):null,stock:int(val("stock"),0,1_000_000),enabled:flag("enabled")};
      const {error}=uuidPattern.test(id)?await client.from("product_plans").update(values).eq("product_id",productId).eq("id",id):await client.from("product_plans").insert(values);
      if (error) throw error;
    } else if (action==="access") {
      if (!uuidPattern.test(productId)) throw new Error("Save the product first.");
      const username=z.string().min(1).max(200).parse(val("username"));
      const password=z.string().min(1).max(500).parse(val("password"));
      const {data:product,error:productError}=await client.from("products").select("authorized,authorization_record").eq("id",productId).single();
      if (productError || !product?.authorized || !product.authorization_record) throw new Error("Provider authorization is required before storing access details.");
      const {error}=await service().from("product_access_inventory").insert({product_id:productId,ciphertext:encryptAccess({username,password})});
      if (error) throw error;
    } else if (action==="removeAccess") {
      const {data,error}=await service().from("product_access_inventory").delete().eq("id",id).eq("product_id",productId).is("reserved_order_item",null).is("assigned_order_item",null).is("assigned_at",null).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Only unused access details can be removed.");
    } else if (action==="deletePlan") {
      const {error}=await client.from("product_plans").update({enabled:false}).eq("id",id).eq("product_id",productId);
      if (error) throw error;
    } else if (action==="media") {
      if (!uuidPattern.test(productId)) throw new Error("Save the product first.");
      const kind=z.enum(["cover","banner","gallery"]).parse(val("kind"));
      const permission=z.string().min(10).max(2000).parse(val("permission"));
      const source=z.url().refine(url=>url.startsWith("https://")).parse(val("source_url"));
      if (!flag("approved")) throw new Error("Confirm the permission record before uploading artwork.");
      const file=await readMedia(form.get("file"),val("import_url"));
      const {url,path}=await storeMedia(file,productId);
      const row={product_id:productId,kind,permission,source_url:source,url,alt:short.parse(val("alt")),approved:true,position:int(val("position"),0,10000)};
      try {
        const {error}=await client.rpc("publish_artwork",{entry:row});
        if (error) throw error;
      } catch(error){await deleteMedia(path);throw error;}
    } else if (action==="removeMedia") {
      const {data,error}=await client.from("product_images").delete().eq("id",id).eq("product_id",productId).select("url").maybeSingle();
      if (error) throw error;
      const path=data?.url.split("/storage/v1/object/public/catalog/")[1];
      if (path?.startsWith(productId+"/")) await deleteMedia(path);
    } else if (action==="csv") {
      const file=form.get("file");
      if (!(file instanceof File) || !file.size || file.size>250000) throw new Error("Choose a CSV file up to 250 KB.");
      const rows=parseCsv(await file.text());
      if (rows.length>200) throw new Error("Import up to 200 products per file.");
      const products=rows.map(row=>detailSchema.pick({slug:true,title:true,category:true,platform:true,description:true}).parse({platform:"",description:"",...row}));
      const {error}=await client.from("products").insert(products.map(row=>({...row,published:false})));
      if (error) throw error;
      target="/admin?tab=products";
    } else if (action==="site") {
      const {error}=await client.from("website_settings").update({maintenance:flag("maintenance"),data:{
        name:z.string().min(1).max(100).parse(val("name")),tagline:short.parse(val("tagline")),heading:short.parse(val("heading")),heading_accent:short.parse(val("heading_accent")),description:long.parse(val("description")),
        logo_url:assetUrl.parse(val("logo_url")),favicon_url:assetUrl.parse(val("favicon_url")),
        accent:z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(val("accent")),secondary:z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(val("secondary")),
        discord_url:val("discord_url")?webLink.parse(val("discord_url")):"",support_email:val("support_email")?z.email().parse(val("support_email")):"",
        contact:long.parse(val("contact")),announcement:short.parse(val("announcement")),
        faq:z.array(z.object({question:short,answer:long})).max(30).parse(JSON.parse(val("faq"))),
        footer_links:z.array(z.object({label:short,href:webLink})).max(30).parse(JSON.parse(val("footer_links")))
      }}).eq("id",1);
      if (error) throw error;
    } else if (action==="banner") {
      const row={title:z.string().min(1).max(160).parse(val("title")),body:long.parse(val("body")),href:webLink.parse(val("href")),position:int(val("position"),0,10000),published:flag("published"),product_id:val("product") || null};
      const {error}=uuidPattern.test(id)?await client.from("banners").update(row).eq("id",id):await client.from("banners").insert(row);
      if (error) throw error;
    } else if (action==="coupon") {
      const kind=z.enum(["fixed","percent"]).parse(val("kind"));
      const {error}=await client.from("coupons").upsert({code:z.string().regex(/^[A-Z0-9_-]{1,32}$/).parse(val("code").toUpperCase()),kind,
        amount:kind==="fixed"?amount(val("amount")):int(val("amount"),1,100),minimum:amount(val("minimum") || "0"),max_uses:val("max_uses")?int(val("max_uses"),1,1000000):null,
        expires_at:val("expires_at")?new Date(val("expires_at")+"+05:30").toISOString():null,category:val("category") || null,product_id:val("product") || null,enabled:flag("enabled")});
      if (error) throw error;
    } else if (action==="contact") {
      const subject=z.string().min(1).max(150).parse(val("subject"));
      const body=z.string().min(1).max(5000).parse(val("body"));
      const {data,error}=await client.rpc("contact_order_customer",{order_key:id,ticket_subject:subject,first_message:body});
      if(error) throw error;
      target="/support/"+data;
    } else if (action==="order") {
      const status=z.enum(["pending_payment","payment_confirmed","processing","delivered","active","expired","cancelled","refunded"]).parse(val("status"));
      const reference=val("reference");
      if (status==="payment_confirmed" || status==="refunded") {
        const {data:order,error}=await client.from("orders").select("total,payments(provider_payment_id)").eq("id",id).single();
        if (error) throw error;
        if (status==="payment_confirmed") {
          const tx=z.string().regex(/^pay_[A-Za-z0-9]+$/).parse(reference);
          const payment=z.object({amount:z.number(),currency:z.literal("INR"),status:z.literal("captured"),acquirer_data:z.object({rrn:z.string().optional(),upi_transaction_id:z.string().optional()})}).parse(await paymentRequest("payments/"+tx));
          const {data}=await client.from("payments").select("utr").eq("order_id",id).maybeSingle();
          if (!data?.utr || payment.amount!==order.total || ![payment.acquirer_data.rrn,payment.acquirer_data.upi_transaction_id].includes(data.utr)) throw new Error("The merchant transaction does not match this order and UTR.");
        } else {
          const tx=z.string().regex(/^rfnd_[A-Za-z0-9]+$/).parse(reference);
          const record=z.object({amount:z.number(),payment_id:z.string(),status:z.literal("processed")}).parse(await paymentRequest("refunds/"+tx));
          const original=Array.isArray(order.payments)?order.payments[0]:order.payments;
          if (record.amount!==order.total || record.payment_id!==original?.provider_payment_id) throw new Error("The merchant refund does not match this order.");
        }
      }
      const result=status==="payment_confirmed" || status==="refunded"
        ? await service().rpc("record_merchant_update",{actor:user.id,order_key:id,next_status:status,merchant_reference:reference})
        : await client.rpc("update_order",{order_key:id,next_status:status,instructions:long.parse(val("instructions")),reference});
      const {error}=result;
      if (error) throw error;
      if (status==="payment_confirmed") {
        const fulfillment=await service().rpc("fulfill_paid_order",{order_key:id});
        if (fulfillment.error) throw new Error("Payment verified, but automatic delivery needs inventory review.");
        await emailDeliveredAccess(id);
      }
    } else if (action==="fulfill") {
      const orderKey=z.uuid().parse(id);
      const {error}=await service().rpc("fulfill_paid_order",{order_key:orderKey});
      if (error) throw new Error("Automatic delivery needs inventory review.");
      await emailDeliveredAccess(orderKey);
    } else if (action==="launcherAccess") {
      const customer=z.uuid().parse(id);
      const change=z.enum(["grant","revoke","suspended","banned","restore"]).parse(val("change"));
      const duration=val("duration") || null;
      const end=val("until");
      const until=end?z.iso.datetime({offset:true}).parse(end):null;
      const {error}=await service().rpc("manage_launcher_access",{
        actor:user.id,customer,action:change,license_kind:duration,until_time:until,reason:z.string().max(500).parse(val("public_reason"))
      });
      if (error) throw new Error(error.message);
      target="/admin?tab=customers&id="+customer;
    } else if (action==="suspend") {
      const {error}=await client.rpc("set_customer_suspension",{customer:z.uuid().parse(id),suspend:flag("suspended")});
      if (error) throw error;
    } else if (action==="customer") {
      if (profile.role!=="super_admin") throw new Error("Super administrator access required.");
      const {error}=await client.rpc("manage_customer",{customer:id,new_role:z.enum(["customer","support","admin","super_admin"]).parse(val("role")),suspend:flag("suspended")});
      if (error) throw error;
    } else if (action==="cloudProduct") {
      const title=z.string().min(1).max(160).parse(val("title").trim());
      const description=long.parse(val("description"));
      const authorizationRecord=z.string().min(10).max(6000).parse(val("authorization_record").trim());
      const gameSlug=slug.parse(title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,100).replace(/-$/,""));
      const {data:existing,error:lookupError}=await client.from("products").select("id").eq("slug",gameSlug).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) throw new Error("This game already exists. Open it under Products and enable Cloud gaming and Provider authorized.");
      const {error}=await client.from("products").insert({slug:gameSlug,title,description,category:"cloud-gaming",platform:short.parse(val("platform")),authorization_record:authorizationRecord,authorized:true,published:true,cloud:true});
      if (error) throw error;
    } else if (action==="slot") {
      const start=new Date(val("start_at")+"+05:30").toISOString();
      const end=new Date(val("end_at")+"+05:30").toISOString();
      if (start<=new Date().toISOString() || end<=start) throw new Error("Set future availability with an end after the start.");
      const row={product_id:z.uuid().parse(productId),host:z.string().min(1).max(120).parse(val("host")),start_at:start,end_at:end,price:amount(val("price")),enabled:flag("enabled")};
      const {data:cloudGame,error:gameError}=await client.from("products").select("id").eq("id",row.product_id).eq("cloud",true).eq("authorized",true).eq("example",false).maybeSingle();
      if (gameError) throw gameError;
      if (!cloudGame) throw new Error("Choose an authorized cloud game. Add one manually above if the list is empty.");
      const {error}=uuidPattern.test(id) ? await client.rpc("edit_cloud_slot",{slot_key:id,game:row.product_id,host_seat:row.host,starts_at:start,ends_at:end,amount:row.price,published:row.enabled}) : await client.from("booking_slots").insert(row);
      if (error) throw error;
    } else if (action==="disableSlot") {
      const {error}=await client.from("booking_slots").update({enabled:flag("enabled")}).eq("id",id);
      if (error) throw error;
    } else if (action==="payment") {
      if (profile.role!=="super_admin") throw new Error("Super administrator access required.");
      const {error}=await client.from("payment_settings").update({enabled:flag("enabled"),manual_utr:flag("manual_utr")}).eq("id",1);
      if (error) throw error;
    } else if (action==="review") {
      const {error}=await client.from("reviews").update({published:flag("published")}).eq("id",id);
      if (error) throw error;
    } else throw new Error("Invalid management action.");
  } catch(error){
    if (error instanceof z.ZodError) failure="Check the required fields and their format.";
    else if(error instanceof Error) failure=error.message;
    else if (error && typeof error==="object" && "code" in error && error.code==="23505") failure="A record with the same identifier already exists.";
    else if (error && typeof error==="object" && "code" in error && error.code==="23P01") failure="The host already has availability in that time range.";
    else failure="The database rejected this change. Check its fields and permissions.";
  }
  const separator=target.includes("?")?"&":"?";
  redirect(target+separator+(failure?"error="+encodeURIComponent(failure):"saved=1"));
}
