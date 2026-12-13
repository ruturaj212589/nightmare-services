export function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let publicKey = key?.startsWith("sb_publishable_");
  if (!publicKey && key) {
    try { publicKey = JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString("utf8")).role === "anon"; }
    catch { publicKey = false; }
  }
  if (!url || !url.startsWith("https://") || !publicKey) {
    return Response.json({ reason: "Account services are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ supabaseUrl: url, publishableKey: key }, { headers: { "Cache-Control": "no-store" } });
}
