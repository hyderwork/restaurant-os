"use client";
import {useMemo,useState} from "react";
import {addStaff,updateStaff} from "./actions";
import {defaultStaffPermissions,STAFF_PERMISSIONS,normalizeStaffPermissions,type StaffRole,type PermissionMap} from "@/lib/auth/staff-permissions";
const roles:[StaffRole,string][]=[["WAITER","Waiter"],["CASHIER","Cashier"],["CHEF","Kitchen / Chef"],["MANAGER","Manager"]];
function PermissionChecks({value,onChange}:{value:PermissionMap;onChange:(next:PermissionMap)=>void}){
 return <div className="grid gap-2 sm:grid-cols-2">{STAFF_PERMISSIONS.map(item=><label key={item.key} className="flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[.025] p-3 hover:border-orange-400/30"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-orange-500" checked={value[item.key]} onChange={e=>onChange({...value,[item.key]:e.target.checked})}/><span className="min-w-0"><span className="block text-xs font-bold">{item.label}</span><span className="mt-1 block text-[10px] leading-4 text-slate-500">{item.description}</span></span></label>)}</div>;
}
export function CreateStaffForm(){
 const [role,setRole]=useState<StaffRole>("WAITER");
 const [permissions,setPermissions]=useState<PermissionMap>(()=>defaultStaffPermissions("WAITER"));
 const [show,setShow]=useState(false);
 const changeRole=(next:StaffRole)=>{setRole(next);setPermissions(defaultStaffPermissions(next));};
 return <form action={addStaff} className="mt-4 space-y-4"><input type="hidden" name="permissions_configured" value="1"/>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><input name="full_name" maxLength={100} placeholder="Staff full name" className="field min-w-0"/><input required type="email" name="email" placeholder="staff@example.com" className="field min-w-0"/><select name="role" value={role} onChange={e=>changeRole(e.target.value as StaffRole)} className="field min-w-0">{roles.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
  <div className="rounded-2xl border border-white/10 bg-white/[.02] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">Access permissions</h3><p className="mt-1 text-[11px] text-slate-500">Role defaults se start hota hai; admin har permission customize kar sakta hai.</p></div><button type="button" onClick={()=>setShow(v=>!v)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-bold text-orange-300">{show?"Hide permissions":"Customize access"}</button></div>{show&&<div className="mt-4"><PermissionChecks value={permissions} onChange={setPermissions}/></div>}</div>
  {STAFF_PERMISSIONS.filter(x=>permissions[x.key]).map(x=><input key={x.key} type="hidden" name="permissions" value={x.key}/>)}
  <button className="btn-primary min-h-11 w-full sm:w-auto">Create staff account</button>
 </form>;
}
export function StaffPermissionEditor({membershipId,role:initialRole,permissions:initialPermissions}:{membershipId:string;role:StaffRole;permissions:unknown}){
 const [role,setRole]=useState<StaffRole>(initialRole);
 const [permissions,setPermissions]=useState<PermissionMap>(()=>normalizeStaffPermissions(initialRole,initialPermissions));
 const [show,setShow]=useState(false);
 const changeRole=(next:StaffRole)=>{setRole(next);setPermissions(defaultStaffPermissions(next));};
 const activeCount=useMemo(()=>STAFF_PERMISSIONS.filter(x=>permissions[x.key]).length,[permissions]);
 return <form action={updateStaff} className="mt-3 w-full min-w-0"><input type="hidden" name="permissions_configured" value="1"/><input type="hidden" name="membership_id" value={membershipId}/><div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><select name="role" value={role} onChange={e=>changeRole(e.target.value as StaffRole)} className="field min-w-0">{roles.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button type="button" onClick={()=>setShow(v=>!v)} className="min-h-11 rounded-xl border border-white/10 px-4 text-xs font-bold text-orange-300">{show?"Close access editor":"Edit access · "+activeCount+"/"+STAFF_PERMISSIONS.length}</button></div>{show&&<div className="mt-3 rounded-2xl border border-white/10 bg-black/10 p-3 sm:p-4"><PermissionChecks value={permissions} onChange={setPermissions}/></div>}{STAFF_PERMISSIONS.filter(x=>permissions[x.key]).map(x=><input key={x.key} type="hidden" name="permissions" value={x.key}/>)}<button className="mt-3 min-h-10 w-full rounded-xl border border-orange-400/25 px-4 py-2 text-xs font-bold text-orange-300 hover:bg-orange-400/10 sm:w-auto">Save role & permissions</button></form>;
}
