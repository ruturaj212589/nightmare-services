"use client";
import {useState} from "react";
type Entry={id:number;name:string};
type Detail=Entry & {description:string;requirements:string;source:string;images:string[]};
export function SteamTools(){
  const [q,setQ]=useState("");
  const [entries,setEntries]=useState<Entry[]>([]);
  const [product,setProduct]=useState<Detail|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function search(input:string){
    setBusy(true);setMessage("");setProduct(null);
    try {
      const response=await fetch("/api/admin/steam?q="+encodeURIComponent(input));
      const data=await response.json();
      if (!response.ok) throw new Error(data.error);
      setEntries(data.items || []);
      setProduct(data.items?null:data);
      if (data.items?.length===0) setMessage("No Steam results.");
    } catch(error){setMessage(error instanceof Error?error.message:"Could not retrieve metadata.");}
    finally {setBusy(false);}
  }
  function field(name:string,value:string){
    const input=document.querySelector<HTMLInputElement|HTMLTextAreaElement>("#product-details [name='"+name+"']");
    if (input) input.value=value;
  }
  return <section className="panel stack">
    <h2>Steam metadata</h2>
    <form className="form" onSubmit={event=>{event.preventDefault();void search(q);}}>
      <label>Game name or Steam App ID<input value={q} required onChange={event=>setQ(event.target.value)}/></label>
      <button className="button subtle" disabled={busy}>Search Steam</button>
    </form>
    {message && <p className="notice" role="status">{message}</p>}
    {entries.map(entry=><button key={entry.id} className="button subtle" onClick={()=>void search(String(entry.id))}>{entry.name} · {entry.id}</button>)}
    {product && <><h3>{product.name}</h3><p>{product.description}</p>
      <button className="button subtle" onClick={()=>{field("title",product.name);field("steam_app_id",String(product.id));field("description",product.description);field("requirements",product.requirements);setMessage("Metadata filled into the product form. Review and save the product.");}}>Fill product fields</button>
      <a href={product.source} target="_blank" rel="noreferrer">Open Steam listing</a>
      {product.images.map(url=><a key={url} href={url} target="_blank" rel="noreferrer">Open artwork source · {url.split("/").at(-1)}</a>)}
    </>}
  </section>;
}
