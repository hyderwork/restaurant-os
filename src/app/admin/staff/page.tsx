import {requireRestaurant} from "@/lib/auth/tenant";
import {addStaff,removeStaff} from "./actions";
import {CreateStaffForm,StaffPermissionEditor} from "./staff-access-forms";
import {STAFF_PERMISSIONS,normalizeStaffPermissions} from "@/lib/auth/staff-permissions";

export default async function StaffPage({searchParams}:{searchParams:Promise<{success?:string}>}){
 const params=await searchParams;
 const m=await requireRestaurant();
 const db=m.supabase as any;
 const [members,sub]=await Promise.all([
  db.from("memberships").select("id,role,status,permissions,created_at,users(email,full_name)").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}),
  m.supabase.from("subscriptions").select("subscription_plans(max_staff)").eq("restaurant_id",m.restaurant_id).maybeSingle()
 ]);
 if(members.error)throw new Error(members.error.message);
 const staff=(members.data||[]).filter((x:any)=>["MANAGER","CASHIER","CHEF","WAITER"].includes(x.role));
 const canManageStaff=["OWNER","ADMIN"].includes(String(m.role));
 const maxStaff=(sub.data?.subscription_plans as any)?.[0]?.max_staff??(sub.data?.subscription_plans as any)?.max_staff??"—";
 return <>
  <p className="text-xs font-bold tracking-widest text-orange-300">TEAM MANAGEMENT</p>
  <h1 className="mt-2 text-2xl font-black sm:text-3xl">Staff accounts & access</h1>
  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Create staff logins, choose a role and control each permission individually. Only the restaurant owner and admin can create, edit or suspend staff access.</p>
  {params.success&&<div role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/[.06] p-4 text-sm text-emerald-200">{params.success}</div>}
  {canManageStaff&&<section className="mt-6 rounded-2xl border border-white/10 bg-white/[.02] p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">Create staff account</h2><p className="mt-1 text-xs text-slate-500">Set role defaults or customize the permissions before creating the account.</p></div><span className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-slate-400">{staff.filter((x:any)=>x.status==="ACTIVE").length} / {maxStaff} active</span></div>
   <p className="mt-3 text-xs leading-5 text-slate-500">New staff receive an email verification and password setup link. Existing accounts can be added directly.</p>
   <CreateStaffForm/>
  </section>}
  <section className="mt-7 space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Team members</h2><span className="text-xs text-slate-500">{staff.length} staff accounts</span></div>
   {staff.map((x:any)=>{
    const perms=normalizeStaffPermissions(x.role,x.permissions);
    const enabled=STAFF_PERMISSIONS.filter(p=>perms[p.key]).length;
    return <article key={x.id} className="min-w-0 rounded-2xl border border-white/10 bg-white/[.02] p-4 sm:p-5">
     <div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="break-words font-bold">{x.users?.full_name||x.users?.email||"Staff account"}</p><p className="mt-1 break-all text-xs text-slate-400">{x.users?.email}</p><div className="mt-2 flex flex-wrap items-center gap-2"><span className="rounded-full bg-orange-400/10 px-2.5 py-1 text-[10px] font-black text-orange-300">{x.role}</span><span className={"rounded-full px-2.5 py-1 text-[10px] font-bold "+(x.status==="ACTIVE"?"bg-emerald-400/10 text-emerald-300":"bg-white/10 text-slate-400")}>{x.status}</span><span className="text-[10px] text-slate-500">{enabled} of {STAFF_PERMISSIONS.length} permissions enabled</span></div></div>
      {canManageStaff&&x.status==="ACTIVE"&&<form action={removeStaff}><input type="hidden" name="membership_id" value={x.id}/><button className="min-h-10 rounded-xl border border-red-400/20 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-400/10">Suspend access</button></form>}
     </div>
     {canManageStaff&&x.status==="ACTIVE"&&<StaffPermissionEditor membershipId={x.id} role={x.role} permissions={x.permissions}/>}
     {!canManageStaff&&<p className="mt-3 text-xs text-slate-500">Permission management is restricted to the restaurant owner and admin.</p>}
    </article>;
   })}
   {!staff.length&&<p className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">No staff added yet.</p>}
  </section>
 </>;
}
