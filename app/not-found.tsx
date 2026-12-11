import Link from "next/link";
export default function NotFound(){return <div className="wrap inner"><h1>Page unavailable</h1><p className="muted">This page may have moved or the listing may have been removed.</p><Link className="button primary" href="/products">Browse the catalog</Link></div>;}
