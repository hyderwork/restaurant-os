import {requireWorkspacePermission} from "@/lib/auth/tenant";
import SalesReportClient from "./sales-report-client";

export default async function Reports(){
 const m=await requireWorkspacePermission("reports");
 const [subResult,restaurantResult]=await Promise.all([
  m.supabase.from("subscriptions").select("subscription_plans(name)").eq("restaurant_id",m.restaurant_id).in("status",["ACTIVE","TRIALING"]).maybeSingle(),
  m.supabase.from("restaurants").select("timezone").eq("id",m.restaurant_id).maybeSingle()
 ]);
 if(subResult.error)throw new Error(subResult.error.message);
 if(restaurantResult.error)throw new Error(restaurantResult.error.message);
 const planName=(subResult.data?.subscription_plans as any)?.name||"Starter";
 const starter=planName==="Starter";
 const timeZone=restaurantResult.data?.timezone||"Asia/Karachi";
 // Include a one-day UTC buffer so local-midnight records are not omitted.
 const since=new Date();
 since.setDate(since.getDate()-(starter?8:366));
 since.setHours(0,0,0,0);
 const {data,error}=await m.supabase.from("orders")
  .select("id,order_number,total,status,created_at,order_type,payments(status,amount)")
  .eq("restaurant_id",m.restaurant_id)
  .gte("created_at",since.toISOString())
  .order("created_at",{ascending:false})
  .limit(10000);
 if(error)throw new Error(error.message);
 return <SalesReportClient orders={(data||[]) as any} starter={starter} timeZone={timeZone}/>;
}
