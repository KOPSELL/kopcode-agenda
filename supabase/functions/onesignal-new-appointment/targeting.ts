export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Account = {identity?:{external_id?:string};subscriptions?:{id?:string;type?:string;enabled?:boolean;token?:string}[]}
type Preference = {subscription_id:string;barber_id:string|null}

export function pushSubscriptions(account:Account|null,userId:string):string[] {
  if(account?.identity?.external_id!==userId||!Array.isArray(account.subscriptions))return [];
  return [...new Set(account.subscriptions.filter(item=>typeof item.id==="string"&&uuid.test(item.id)&&/push/i.test(String(item.type))&&item.enabled===true&&Boolean(item.token)).map(item=>item.id!))];
}

// A preference exists only after this owner and device were verified. Existing
// unconfigured owner subscriptions retain their old "all" behaviour. A stale
// professional ID remains restricted, even after that professional is deleted.
export function chooseTargets(ownerIds:string[],staffIds:string[],preferences:Preference[],appointmentBarber:string,ownerIsStaff:boolean) {
  const byDevice=new Map(preferences.map(row=>[row.subscription_id,row.barber_id]));
  const owners=ownerIds.filter(id=>!byDevice.has(id)||byDevice.get(id)===null||byDevice.get(id)?.toLowerCase()===appointmentBarber.toLowerCase());
  // Do not let an owner who is also a barber bypass their own device filter.
  return [...new Set([...owners,...(ownerIsStaff?[]:staffIds)])];
}
