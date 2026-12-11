"use client";
import {useEffect,useMemo} from "react";
import {useRouter} from "next/navigation";
import {createBrowserClient} from "@supabase/ssr";
export function Live({table,column,id}:{table:string;column:string;id:string}){
  const router=useRouter();
  const client=useMemo(()=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    return url && key ? createBrowserClient(url,key):null;
  },[]);
  useEffect(()=>{
    if (!client) return;
    const channel=client.channel(table+":"+id).on("postgres_changes",{event:"*",schema:"public",table,filter:column+"=eq."+id},()=>router.refresh()).subscribe();
    return ()=>{void client.removeChannel(channel);};
  },[client,column,id,router,table]);
  return null;
}
