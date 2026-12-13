import Link from "next/link";
import { adminAction } from "@/app/admin/actions";
import { categories, type Product, type Plan } from "@/lib/types";
import { Picture } from "./picture";
import { MediaForm } from "./media-form";
import { SteamTools } from "./steam-tools";

export type AdminProduct=Product & {authorization_record:string;position:number;auto_delivery:boolean};
export function CategorySelect({initial="",optional=false}:{initial?:string;optional?:boolean}) {
  return <select name="category" defaultValue={initial} required={!optional}>{optional && <option value="">All categories</option>}{categories.map(item=><option key={item.slug} value={item.slug}>{item.name}</option>)}</select>;
}
export function ProductSelect({products,initial,optional=false}:{products:{id:string;title:string}[];initial?:string|null;optional?:boolean}) {
  return <select name="product" defaultValue={initial || ""} required={!optional}><option value="">{optional?"None":"Choose a product"}</option>{products.map(product=><option key={product.id} value={product.id}>{product.title}</option>)}</select>;
}
export function Hidden({action,id,product}:{action:string;id?:string;product?:string}) {return <><input type="hidden" name="action" value={action}/>{id && <input type="hidden" name="id" value={id}/>} {product && <input type="hidden" name="product" value={product}/>}</>;}

function PlanForm({product,plan}:{product:string;plan?:Plan}) {
  return <form className="form panel" action={adminAction}><Hidden action="plan" id={plan?.id} product={product}/>
    <h3>{plan?.name || "New plan"}</h3><label>Plan name<input name="name" required defaultValue={plan?.name}/></label>
    <div className="form-grid">
      <label>Price (₹)<input type="number" name="price" required min="1" step=".01" defaultValue={plan?plan.price/100:undefined}/></label>
      <label>Original price (₹)<input type="number" name="list_price" step=".01" min="1" defaultValue={plan?.list_price?plan.list_price/100:undefined}/></label>
      <label>Duration in minutes<input type="number" min={1} name="duration" defaultValue={plan?.duration_minutes ?? undefined}/></label>
      <label>Stock<input type="number" name="stock" defaultValue={plan?.stock ?? 0} min={0} required/></label>
    </div>
    <label><input type="checkbox" name="enabled" defaultChecked={plan?.enabled ?? true}/> Enabled</label><button className="button subtle">Save plan</button>
  </form>;
}
export function ProductEditor({product,products,access,search}:{product?:AdminProduct;products:AdminProduct[];access:{id:string;reserved_order_item:string|null;assigned_order_item:string|null}[];search:string}) {
  const images=(product?.product_images || []).sort((a,b)=>a.position-b.position);
  return <div className="stack">
    <div className="actions"><Link className="button primary" href="/admin?tab=products&new=1">Create product</Link>{product && <a className="button subtle" href="#access-details">Game account login details</a>}<form className="actions" action="/admin"><input type="hidden" name="tab" value="products"/><input name="q" aria-label="Search products" defaultValue={search} placeholder="Search listings"/><button className="button subtle">Search</button></form></div>
    <div className="panel data-scroll"><table><thead><tr><th>Title</th><th>Category</th><th>Status</th><th>Plans</th></tr></thead><tbody>{products.map(item=><tr key={item.id}><td><Link href={"/admin?tab=products&id="+item.id}>{item.title}</Link></td><td>{item.category}</td><td>{item.example?"Example":item.published?"Published":"Draft"}</td><td>{item.product_plans.length}</td></tr>)}</tbody></table>{!products.length && <p className="muted">No matching listings.</p>}</div>
    <div className="split">
      <form className="form panel" id="product-details" action={adminAction}><Hidden action="product" id={product?.id}/>
        <h2>{product?"Edit "+product.title:"New product"}</h2><label>Title<input name="title" required maxLength={160} defaultValue={product?.title}/></label>
        <label>URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={product?.slug}/></label>
        <div className="form-grid"><label>Category<CategorySelect initial={product?.category || "pc-games"}/></label><label>Platform<input name="platform" defaultValue={product?.platform}/></label>
        <label>Badge<select name="badge" defaultValue={product?.badge || ""}><option value="">None</option>{["Trending","Special","New"].map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Steam App ID (numeric game ID, not login)<input name="steam_app_id" type="number" min={1} defaultValue={product?.steam_app_id ?? undefined}/></label>
        <label>Display position<input name="position" type="number" min={0} defaultValue={product?.position ?? 0}/></label><label>Popularity<input name="popularity" type="number" min={0} defaultValue={product?.popularity ?? 0}/></label></div>
        {(["description","requirements","delivery","terms","authorization_record"] as const).map(field=><label key={field}>{({description:"Description",requirements:"System requirements",delivery:"Delivery",terms:"Product terms",authorization_record:"Provider authorization record"})[field]}<textarea name={field} defaultValue={product?.[field]}/></label>)}
        <div className="form-grid">{(["published","featured","example","authorized","cloud","auto_delivery"] as const).map(field=><label key={field}><input type="checkbox" name={field} defaultChecked={product?.[field] ?? false}/>{({published:"Published",featured:"Featured",example:"Catalog example",authorized:"Provider authorized",cloud:"Cloud gaming",auto_delivery:"Deliver stored access after verified payment"})[field]}</label>)}</div>
        <button className="button primary">Save product</button>
      </form>
      <div className="stack"><SteamTools/>
        <form className="panel form" action={adminAction}><Hidden action="csv"/><h2>Import CSV</h2><p className="muted">Columns are slug, title, category, platform and description. Imported listings start as drafts.</p><input aria-label="Product CSV" type="file" name="file" accept=".csv,text/csv" required/><button className="button subtle">Import draft products</button></form>
        {product && <><form className="panel form" action={adminAction}><Hidden action="duplicate" id={product.id}/><label>New slug<input name="slug" required defaultValue={product.slug+"-copy"}/></label><button className="button subtle">Duplicate listing as draft</button></form>
          <form action={adminAction}><Hidden action="archive" id={product.id}/><button className="button subtle">Archive listing</button></form>{!product.published && !product.authorized && <form className="panel form" action={adminAction}><Hidden action="deleteDraft" id={product.id}/><label><input type="checkbox" name="confirm" required/> Permanently delete this unused draft</label><button className="button subtle">Delete draft</button></form>}</>}
      </div>
    </div>
    {product && <>
      <h2>Images</h2><div className="split"><MediaForm product={product.id} title={product.title}/>
        <div className="stack">{images.map(image=><article className="panel stack" key={image.id}><div className="media-thumb"><Picture image={image} sizes="400px"/></div><div>{image.kind} · {image.approved?"Approved":"Draft"}</div><p className="muted">{image.permission}</p>
          <form action={adminAction}><Hidden action="removeMedia" id={image.id} product={product.id}/><button className="button subtle">Remove image</button></form></article>)}{images.length===0 && <p className="notice">No approved artwork is attached.</p>}</div>
      </div>
      <h2>Plans & inventory</h2><div className="form-grid"><PlanForm product={product.id}/>{product.product_plans.map(plan=><PlanForm key={plan.id} product={product.id} plan={plan}/>)}</div>
      <section className="panel stack" id="access-details"><h2>Game account login details</h2><p className="muted">Add one unique, provider-authorized username and password for each purchase. Details are encrypted and assigned once after merchant payment verification. Existing passwords are never shown in this panel.</p>
        <p>{access.filter(row=>!row.reserved_order_item && !row.assigned_order_item).length} available · {access.filter(row=>!!row.reserved_order_item && !row.assigned_order_item).length} reserved · {access.filter(row=>!!row.assigned_order_item).length} delivered</p>
        <form className="form" action={adminAction}><Hidden action="access" product={product.id}/><div className="form-grid"><label>{product.category==="pc-games"?"Steam login username / ID":"Account login username / ID"}<input name="username" required autoComplete="off" maxLength={200}/></label><label>Account password<input name="password" type="password" required autoComplete="new-password" maxLength={500}/></label></div><button className="button subtle">Save login for one purchase</button></form>
        {access.filter(row=>!row.reserved_order_item && !row.assigned_order_item).map(row=><form key={row.id} action={adminAction}><Hidden action="removeAccess" id={row.id} product={product.id}/><button className="button subtle">Remove unused pair</button></form>)}
      </section>
    </>}
  </div>;
}
