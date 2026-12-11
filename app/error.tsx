"use client";
export default function ErrorPage({reset}:{reset:()=>void}){return <div className="wrap inner"><h1>Page temporarily unavailable</h1><p>Please try loading this page again.</p><button className="button primary" onClick={reset}>Try again</button></div>;}
