"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Gamepad2, MessageCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { DiscordLink } from "@/components/discord-link";

const colors=["#4443a3","#2c406a","#573876","#324773","#4b3c86","#285265","#493771"];
type WheelGame={href:string;title:string};
const steam="https://store.steampowered.com/genre/Free%20to%20Play/";
const rockstar="https://www.rockstargames.com/VI";

export function HomeSpotlight({games,discord}:{games:{slug:string;title:string}[];discord:string}) {
  const picks=games.slice(0,colors.length).map(({slug,title})=>({href:"/products/"+slug,title}));
  if(picks.length<2) picks.push({href:steam,title:"Steam Free-to-Play"},{href:rockstar,title:"GTA VI at Rockstar"});
  return <section className="home-spotlight wrap" aria-labelledby="spotlight-title">
    <div className="spotlight-info stack">
      <div><h2 id="spotlight-title">Find your next game</h2></div>
      <article className="spotlight-card panel">
        <Gamepad2 size={22} aria-hidden="true"/>
        <h3>Play free games on Steam</h3>
        <p>Explore Steam’s free-to-play catalog. Check each game for offline and multiplayer support.</p>
        <Link className="button subtle" href={steam}>Browse Steam</Link>
        <DiscordLink invite={discord} className="button primary spotlight-discord"><MessageCircle size={18} aria-hidden="true"/> Join Nightmare Hub on Discord</DiscordLink>
      </article>
      <article className="spotlight-card panel">
        <Gamepad2 size={22} aria-hidden="true"/>
        <h3>Grand Theft Auto VI</h3>
        <p>Rockstar lists PlayStation 5 and Xbox Series X|S. Check the official site for platforms and editions.</p>
        <Link className="button subtle" href={rockstar}>View official GTA VI details</Link>
        <DiscordLink invite={discord} className="button primary spotlight-discord"><MessageCircle size={18} aria-hidden="true"/> Join Nightmare Hub on Discord</DiscordLink>
      </article>
    </div>
    <DiscoveryWheel games={picks}/>
  </section>;
}

function DiscoveryWheel({games}:{games:WheelGame[]}) {
  const [rotation,setRotation]=useState(0);
  const [waiting,setWaiting]=useState(false);
  const [picked,setPicked]=useState<WheelGame|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const step=360/games.length;
  const segments=games.map((_,index)=>colors[index]+" "+index*step+"deg "+(index+1)*step+"deg").join(", ");
  useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);},[]);

  function spin() {
    if(waiting) return;
    const index=Math.floor(Math.random()*games.length);
    const target=(360-(index+.5)*step)%360;
    const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setRotation(previous=>reduce ? target : previous+1440+(target-previous%360+360)%360);
    if(reduce) {
      setPicked(games[index]);
      return;
    }
    setPicked(null);
    setWaiting(true);
    timer.current=setTimeout(()=>{
      setPicked(games[index]);
      setWaiting(false);
      timer.current=null;
    },1450);
  }

  return <section className="panel discovery-wheel" aria-labelledby="discovery-title">
    <h2 id="discovery-title">Spin for a game pick</h2>
    <p className="muted">Get a recommendation from the catalog.</p>
    <p className="muted">₹50 spins are currently unavailable.</p>
    <div className="wheel-frame" aria-hidden="true">
      <span className="wheel-pointer"/>
      <div className="wheel-disc" style={{"--wheel-rotation":rotation+"deg","--wheel-segments":segments} as CSSProperties}>
        {games.map((game,index)=>{
          const angle=(index+.5)*step*Math.PI/180;
          return <span className="wheel-label" key={game.href} style={{left:50+33*Math.sin(angle)+"%",top:50-33*Math.cos(angle)+"%"}}>{game.title}</span>;
        })}
      </div>
      <span className="wheel-hub"><RotateCw size={25}/></span>
    </div>
    <button className="button primary" type="button" onClick={spin} disabled={waiting}>{waiting?"Spinning…":"Spin the wheel"}</button>
    <div className="wheel-result" aria-live="polite">
      {picked && <p>Try <Link href={picked.href}>{picked.title}</Link></p>}
    </div>
  </section>;
}
