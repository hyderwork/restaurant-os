"use server";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireRestaurant} from "@/lib/auth/tenant";
import {ensureAccountForInvitation} from "@/lib/auth/provisioning";
import {defaultStaffPermissions,parseStaffPermissions,type StaffRole} from "@/lib/auth/staff-permissions";
const v=(f:FormData,k:string)=>String(f.get(k)||"").trim();
function assertAdmin(m:any){if(!["OWNER","ADMIN"].includes(String(m.role)))throw new Error("Only the restaurant owner or admin can manage staff accounts and permissions.");}
function permissionPayload(f:FormData){const selected=f.getAll("permissions");return f.get("permissions_configured")==="1"?parseStaffPermissions(selected):defaultStaffPermissions(v(f,"role"));}
export async function addStaff(f:FormData){
 const m=await requireRestaurant();assertAdmin(m);
 const email=v(f,"email").toLowerCase(),role=v(f,"role") as StaffRole,fullName=v(f,"full_name");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!["MANAGER","CASHIER","CHEF","WAITER"].includes(role))throw new Error("Select a valid staff email and role.");
 if(fullName.length>100)throw new Error("Staff name must be 100 characters or fewer.");
 const [staffCount,subscription]=await Promise.all([
  m.supabase.from("memberships").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id).in("status",["ACTIVE","INVITED"]).in("role",["MANAGER","CASHIER","CHEF","WAITER"]),
  m.supabase.from("subscriptions").select("subscription_plans(max_staff)").eq("restaurant_id",m.restaurant_id).in("status",["ACTIVE","TRIALING"]).maybeSingle()
 ]);
 if(staffCount.error)throw new Error(staffCount.error.message);
 if(subscription.error)throw new Error(subscription.error.message);
 const maxStaff=(subscription.data?.subscription_plans as any)?.max_staff ?? (subscription.data?.subscription_plans as any)?.[0]?.max_staff ?? 0;
 if(!maxStaff)throw new Error("This restaurant does not have an active staff package.");
 if((staffCount.count||0)>=maxStaff)throw new Error("Your package staff limit has been reached. Upgrade the package to add more staff.");
 const invitation=await ensureAccountForInvitation({email,fullName});
 const {data:userId,error}=await m.supabase.rpc("restaurant_add_existing_staff",{p_restaurant_id:m.restaurant_id,p_email:email,p_role:role});
 if(error)throw new Error(error.message);
 const db=m.supabase as any;
 const {data:member,error:memberError}=await db.from("memberships").select("id").eq("restaurant_id",m.restaurant_id).eq("user_id",userId).maybeSingle();
 if(memberError||!member)throw new Error(memberError?.message||"Staff account was created but its membership could not be loaded.");
 const {error:permissionError}=await db.rpc("restaurant_update_staff_access",{p_restaurant_id:m.restaurant_id,p_membership_id:member.id,p_role:role,p_permissions:permissionPayload(f)});
 if(permissionError)throw new Error(permissionError.message);
 revalidatePath("/admin/staff");
 const message=invitation.created?("Staff account created. Verification and password setup email sent to "+email+"."):invitation.emailSent?("Staff member verification email resent to "+email+"."):"Existing account successfully added to your staff team.";
 redirect("/admin/staff?success="+encodeURIComponent(message));
}
export async function updateStaff(f:FormData){
 const m=await requireRestaurant();assertAdmin(m);
 const id=v(f,"membership_id"),role=v(f,"role") as StaffRole;
 if(!id||!["MANAGER","CASHIER","CHEF","WAITER"].includes(role))throw new Error("Select a valid staff account and role.");
 const db=m.supabase as any;
 const {error}=await db.rpc("restaurant_update_staff_access",{p_restaurant_id:m.restaurant_id,p_membership_id:id,p_role:role,p_permissions:permissionPayload(f)});
 if(error)throw new Error(error.message);
 revalidatePath("/admin/staff");revalidatePath("/staff");revalidatePath("/admin");
}
export async function removeStaff(f:FormData){
 const m=await requireRestaurant();assertAdmin(m);
 const {error}=await m.supabase.rpc("restaurant_remove_staff",{p_restaurant_id:m.restaurant_id,p_membership_id:v(f,"membership_id")});
 if(error)throw new Error(error.message);
 revalidatePath("/admin/staff");revalidatePath("/staff");revalidatePath("/admin");
}
