import { AuthForm, type AuthSearch } from "@/components/auth-form";
export default async function Page({searchParams}:{searchParams:Promise<AuthSearch>}){return <AuthForm mode="register" params={await searchParams}/>;}
