"use client";
import {useEffect,useState} from "react";
import {adminAction} from "@/app/admin/actions";
export function MediaForm({product,title}:{product:string;title:string}){
  const [preview,setPreview]=useState("");
  const [url,setUrl]=useState("");
  useEffect(()=>()=>{if(preview.startsWith("blob:"))URL.revokeObjectURL(preview);},[preview]);
  return <form className="panel form" action={adminAction}><h2>Add or replace artwork</h2>
    <input type="hidden" name="action" value="media"/><input type="hidden" name="product" value={product}/>
    <label>Image role<select name="kind"><option value="cover">Cover</option><option value="banner">Banner</option><option value="gallery">Gallery</option></select></label>
    <label>Upload image<input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={event=>setPreview(event.target.files?.[0]?URL.createObjectURL(event.target.files[0]):"")}/></label>
    <label>Or import URL<input type="url" name="import_url" value={url} onChange={event=>setUrl(event.target.value)}/></label>
    <button type="button" className="button subtle" disabled={!url.startsWith("https://")} onClick={()=>setPreview(url)}>Preview remote image</button>
    {preview && /* eslint-disable-next-line @next/next/no-img-element */
      <img className="media-preview" src={preview} alt="Artwork preview" referrerPolicy="no-referrer"/>}
    <label>Alt text<input required name="alt" defaultValue={title} maxLength={300}/></label>
    <label>Source or license URL<input required name="source_url" type="url"/></label>
    <label>Permission and attribution<textarea required name="permission" minLength={10} maxLength={2000}/></label>
    <label>Position<input name="position" type="number" defaultValue={0} min={0} max={10000}/></label>
    <label><input type="checkbox" name="approved" required/> Confirm authorized display and storage</label>
    <button className="button primary">Save artwork</button>
  </form>;
}
