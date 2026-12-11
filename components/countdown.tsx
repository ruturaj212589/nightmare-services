"use client";
import {useEffect,useState} from "react";
export function Countdown({start,end}:{start:string;end:string}){
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  const next=Date.parse(start),finish=Date.parse(end);
  if (now===null) return <p>Session starts <time dateTime={start}>{new Date(start).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</time></p>;
  const difference=Math.max(0,Math.ceil(((now<next?next:finish)-now)/1000));
  const clock=[Math.floor(difference/3600),Math.floor(difference/60)%60,difference%60].map(n=>String(n).padStart(2,"0")).join(":");
  return <p>{now>=finish?"Session ended":(now<next?"Session starts in ":"Session time left ")+clock}</p>;
}
