"use server";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/supabase";
import { formValue, limit, uuidPattern } from "@/lib/guard";
import { publicError } from "@/lib/commerce";
import { saveProfile } from "./profile";

export async function dashboardAction(form:FormData) {
  const session=await requireAccount("/dashboard");
  const {client,user}=session;
  const action=formValue(form,"action");
  const id=formValue(form,"id");
  let path="/dashboard";
  let problem="";
  if (!await limit("dashboard",user.id,60,300)) redirect(path+"?error=Try%20again%20shortly.");
  if (action==="profile") {
    path+="?tab=profile";
    problem=await saveProfile(form,session);
  } else if (action==="read") {
    path+="?tab=notifications";
    if ((await client.from("notifications").update({read_at:new Date().toISOString()}).eq("customer_id",user.id).is("read_at",null)).error) problem="Notifications could not be updated.";
  } else if (action==="unwish" && uuidPattern.test(id)) {
    path+="?tab=wishlist";
    if ((await client.from("wishlists").delete().eq("customer_id",user.id).eq("product_id",id)).error) problem="Wishlist could not be updated.";
  } else if (action==="ticket") {
    path+="?tab=support";
    const subject=formValue(form,"subject"),body=formValue(form,"body"),category=formValue(form,"category"),order=formValue(form,"order");
    if (!subject || subject.length>150 || !body || body.length>5000 || !["Order","Payment","Technical","General"].includes(category) || (order && !uuidPattern.test(order))) problem="Check the subject, order and message.";
    else {
      const {error,data}=await client.rpc("new_ticket",{ticket_subject:subject,ticket_category:category,order_key:order || null,first_message:body});
      if (error) problem="Ticket could not be created. Check the selected order and try again.";
      else path="/support/"+data;
    }
  } else if (action==="review" && uuidPattern.test(id)) {
    path+="?tab=orders";
    const stars=Number(formValue(form,"rating")),body=formValue(form,"body");
    if (!Number.isInteger(stars) || stars<1 || stars>5 || !body || body.length>2000) problem="Enter a rating and review.";
    else {
      const {error}=await client.rpc("review_product",{product_key:id,stars,comment:body});
      if (error) problem=publicError(error.message);
    }
  } else problem="Invalid dashboard action.";
  redirect(path+(problem?(path.includes("?")?"&":"?")+"error="+encodeURIComponent(problem):(path.includes("?")?"&":"?")+"saved=1"));
}

