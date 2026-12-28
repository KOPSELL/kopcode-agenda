export type CustomerAppointment={id:string;starts_at:string;ends_at:string;status:string;service_id:string;barber_id:string;service:string|null;barber:string|null;price:number|null;membership:boolean}
export type CustomerAccountData={total:number;completed:number;upcoming_count:number;past_count:number;upcoming:CustomerAppointment[];history:CustomerAppointment[];last_completed:CustomerAppointment|null;loyalty_points:number;return_optout_token:string|null;last_stamp:{stamp:number;goal:number;prize:string;created:string;redeemed:string|null}|null;prizes:{prize:string;created:string;redeemed:string|null}[]}
export const appointmentStatus:Record<string,string>={pending:'Aguardando confirmação',confirmed:'Confirmado',completed:'Concluído',cancelled:'Cancelado',no_show:'Não compareceu'}
export const brasilDate=(value:string)=>new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'long',year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date(value))
export const brasilTime=(value:string)=>new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date(value))
export const brMoney=(n:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n)
export function normalizeInstagram(input:string):string|null{
 const value=input.trim()
 if(!value)return null
 const valid=(name:string)=>/^[a-z0-9._]{1,30}$/i.test(name)&&/[a-z0-9_]/i.test(name)&&!['p','reel','reels','stories','explore','accounts','direct'].includes(name.toLowerCase())
 const profile=value.replace(/^@/,'')
 if(valid(profile))return 'https://www.instagram.com/'+profile+'/'
 try{
  const url=new URL(value.startsWith('instagram.com/')||value.startsWith('www.instagram.com/')?'https://'+value:value)
  if(url.protocol!=='https:'||!['instagram.com','www.instagram.com'].includes(url.hostname)||url.port||url.username||url.password)return null
  const name=url.pathname.replace(/^\//,'').replace(/\/$/,'')
  if(!valid(name))return null
  return 'https://www.instagram.com/'+name+'/'
 }catch{return null}
}
export const initials=(name:string)=>name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(v=>v[0].toUpperCase()).join('')
