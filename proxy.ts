import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const requestHeaders=new Headers(request.headers);
  requestHeaders.set('x-nightmare-route',request.nextUrl.pathname);
  let response = NextResponse.next({request:{headers:requestHeaders}});
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const client = createServerClient(url,key,{
    cookies:{
      getAll: () => request.cookies.getAll(),
      setAll: entries => {
        entries.forEach(({name,value})=>request.cookies.set(name,value));
        requestHeaders.set('cookie',request.cookies.toString());
        response=NextResponse.next({request:{headers:requestHeaders}});
        entries.forEach(({name,value,options})=>response.cookies.set(name,value,options));
      }
    }
  });
  await client.auth.getUser();
  return response;
}
export const config = { matcher: ["/((?!api/webhooks|_next/static|_next/image|favicon.ico|art/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
