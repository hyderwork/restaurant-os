import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {hasStaffPermission,type StaffPermission} from "@/lib/auth/staff-permissions";
export async function requireUser(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");return {supabase,user};}
export async function getMemberships(){const {supabase,user}=await requireUser();const db=supabase as any;const {data,error}=await db.from("memberships").select("id,restaurant_id,role,status,permissions,restaurants(id,name,slug,status)").eq("user_id",user.id).eq("status","ACTIVE");if(error)throw new Error(error.message);return data||[];}
export async function requirePlatformAdmin(){const {supabase,user}=await requireUser();const {data}=await supabase.from("platform_admins").select("user_id").eq("user_id",user.id).eq("is_active",true).maybeSingle();if(!data)redirect("/login?error=Platform%20administrator%20access%20required");return {supabase,user};}
export async function requireRestaurant(){const {supabase,user}=await requireUser();const {data,error}=await supabase.from("memberships").select("id,restaurant_id,role,status,restaurants(id,name,slug,status)").eq("user_id",user.id).eq("status","ACTIVE").limit(1).maybeSingle();if(error)throw new Error(error.message);if(!data)redirect("/admin/setup");if(!["OWNER","ADMIN","MANAGER"].includes(String(data.role)))redirect("/staff");const r:any=data.restaurants;if(r?.status!=="ACTIVE")redirect("/login?error=Restaurant%20workspace%20is%20not%20active");return {...data,supabase,user};}
export async function requireStaff(){
 const {supabase,user}=await requireUser();
 const db=supabase as any;
 const {data,error}=await db.from("memberships").select("id,restaurant_id,role,status,permissions,restaurants(id,name,slug,status)").eq("user_id",user.id).eq("status","ACTIVE").in("role",["MANAGER","CASHIER","CHEF","WAITER"]).limit(1).maybeSingle();
 if(error)throw new Error(error.message);
 if(!data)redirect("/login?error=Staff%20access%20required");
 const r:any=data.restaurants;if(r?.status!=="ACTIVE")redirect("/login?error=Restaurant%20workspace%20is%20not%20active");
 return {...data,supabase,user,permissions:data.permissions||{}};
}
export async function requireStaffPermission(permission:StaffPermission){
 const m=await requireStaff();
 if(!hasStaffPermission(String(m.role),m.permissions,permission))redirect("/staff?error=Permission%20not%20assigned");
 return m;
}

export async function requireWorkspacePermission(permission:StaffPermission){
 const {supabase,user}=await requireUser();
 const db=supabase as any;
 const {data,error}=await db.from("memberships").select("id,restaurant_id,role,status,permissions,restaurants(id,name,slug,status)").eq("user_id",user.id).eq("status","ACTIVE").limit(1).maybeSingle();
 if(error)throw new Error(error.message);
 if(!data)redirect("/admin/setup");
 const role=String(data.role);
 if(!hasStaffPermission(role,data.permissions,permission))redirect("/staff?error=Permission%20not%20assigned");
 const r:any=data.restaurants;
 if(r?.status!=="ACTIVE")redirect("/login?error=Restaurant%20workspace%20is%20not%20active");
 return {...data,supabase,user,permissions:data.permissions||{}};
}
export async function requirePOS(){
 const {supabase,user}=await requireUser();
 const db=supabase as any;
 const {data,error}=await db.from("memberships").select("id,restaurant_id,role,status,permissions,restaurants(id,name,slug,status)").eq("user_id",user.id).eq("status","ACTIVE").limit(1).maybeSingle();
 if(error)throw new Error(error.message);
 if(!data)redirect("/staff");
 const role=String(data.role);
 if(!["OWNER","ADMIN","MANAGER","CASHIER"].includes(role)&&!hasStaffPermission(role,data.permissions,"pos"))redirect("/staff?error=POS%20access%20not%20assigned");
 if(["MANAGER","CASHIER"].includes(role)&&data.permissions&&Object.keys(data.permissions).length&&!hasStaffPermission(role,data.permissions,"pos"))redirect("/staff?error=POS%20access%20not%20assigned");
 const r:any=data.restaurants;if(r?.status!=="ACTIVE")redirect("/login?error=Restaurant%20workspace%20is%20not%20active");
 return {...data,supabase,user};
}
