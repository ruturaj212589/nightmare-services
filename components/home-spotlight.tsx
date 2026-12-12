import { Gamepad2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { DiscordLink } from "@/components/discord-link";

const steam="https://store.steampowered.com/";
const rockstar="https://www.rockstargames.com/VI";

export function HomeSpotlight({discord}:{discord:string}) {
  return <section className="home-spotlight wrap" aria-labelledby="spotlight-title">
    <div className="spotlight-info stack">
      <div><h2 id="spotlight-title">Find your next game</h2></div>
      <article className="spotlight-card panel">
        <Gamepad2 size={22} aria-hidden="true"/>
        <h3>Nearly all paid Steam games for ₹200?</h3>
        <p>Hey! Want to play on your own Steam account? Check which games are included and how access works on Nightmare Hub.</p>
        <Link className="button subtle" href={steam}>Browse Steam</Link>
        <DiscordLink invite={discord} className="button primary spotlight-discord"><MessageCircle size={18} aria-hidden="true"/> Join Nightmare Hub on Discord</DiscordLink>
      </article>
      <article className="spotlight-card panel">
        <Gamepad2 size={22} aria-hidden="true"/>
        <h3>Grand Theft Auto VI</h3>
        <p>Hey! Planning to play GTA VI on your PC? Get the details on our ₹100 setup service on Discord.</p>
        <Link className="button subtle" href={rockstar}>View official GTA VI details</Link>
        <DiscordLink invite={discord} className="button primary spotlight-discord"><MessageCircle size={18} aria-hidden="true"/> Join Nightmare Hub on Discord</DiscordLink>
      </article>
    </div>
    <aside className="wheel-status" aria-label="Chance to win">
      <span className="wheel-emblem" aria-hidden="true"/>
      <div><strong>Chance to win</strong><small>₹50 per spin · Currently unavailable</small></div>
    </aside>
  </section>;
}
