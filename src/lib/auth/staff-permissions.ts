export const STAFF_PERMISSIONS = [
 {key:"dashboard",label:"Dashboard overview",description:"View restaurant activity and summary"},
 {key:"orders",label:"Floor & assigned orders",description:"Accept and update orders assigned to your station"},
 {key:"all_orders",label:"All order channels",description:"View dine-in, takeaway and delivery orders across the restaurant"},
 {key:"kitchen",label:"Kitchen display",description:"View tickets and update preparation status"},
 {key:"pos",label:"Point of sale",description:"Create POS orders and use the counter"},
 {key:"payments",label:"Receive payments",description:"Record cash, card, Easypaisa and other payments"},
 {key:"tables",label:"Floors & tables",description:"View and manage table status"},
 {key:"service_requests",label:"Guest service requests",description:"Receive and complete waiter calls"},
 {key:"menu",label:"Menu & products",description:"View and edit categories and products"},
 {key:"qr",label:"QR ordering",description:"Manage table QR codes"},
 {key:"takeaway",label:"Takeaway & delivery",description:"Manage off-premise orders"},
 {key:"reports",label:"Reports & analytics",description:"View sales and performance reports"},
 {key:"visitors",label:"Visitors & feedback",description:"View customer directory and feedback"},
 {key:"settings",label:"Restaurant settings",description:"Edit restaurant configuration"},
] as const;
export type StaffPermission = typeof STAFF_PERMISSIONS[number]["key"];
export type StaffRole = "MANAGER"|"CASHIER"|"CHEF"|"WAITER";
export type PermissionMap = Record<StaffPermission,boolean>;
const ALL=STAFF_PERMISSIONS.map(x=>x.key) as StaffPermission[];
const defaults:Record<StaffRole,StaffPermission[]> = {
 MANAGER:["dashboard","orders","all_orders","kitchen","pos","payments","tables","service_requests","menu","qr","takeaway","reports","visitors"],
 CASHIER:["dashboard","orders","all_orders","pos","payments"],
 CHEF:["dashboard","kitchen"],
 WAITER:["dashboard","orders","payments","tables","service_requests"],
};
export function defaultStaffPermissions(role:string):PermissionMap{
 const allowed=new Set(defaults[role as StaffRole]||[]);
 return Object.fromEntries(ALL.map(key=>[key,allowed.has(key)])) as PermissionMap;
}
export function normalizeStaffPermissions(role:string,value:unknown):PermissionMap{
 const base=defaultStaffPermissions(role);
 if(!value||typeof value!=="object"||Array.isArray(value))return base;
 const source=value as Record<string,unknown>;
 return Object.fromEntries(ALL.map(key=>[key,typeof source[key]==="boolean"?source[key]:base[key]])) as PermissionMap;
}
export function parseStaffPermissions(value:FormDataEntryValue[]):PermissionMap{
 const allowed=new Set(value.map(String));
 return Object.fromEntries(ALL.map(key=>[key,allowed.has(key)])) as PermissionMap;
}
export function hasStaffPermission(role:string,value:unknown,key:StaffPermission):boolean{
 if(role==="OWNER"||role==="ADMIN")return true;
 return normalizeStaffPermissions(role,value)[key]===true;
}
