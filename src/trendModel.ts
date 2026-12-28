import {cents} from './financeModel.ts'
export type RawMonth={month:string;revenue:number;out:number;visits:number;work:number;sales:number;plans:number;units:number}
export function toMonth(m:RawMonth){
 const revenue=cents(m.revenue),out=cents(m.out)
 return {...m,revenue,out,net:revenue-out,work:cents(m.work),sales:cents(m.sales),plans:cents(m.plans)}
}
export type Month=ReturnType<typeof toMonth>
export type Metric='revenue'|'net'|'visits'|'out'
export const label=(m:string)=>['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][+m.slice(5)-1]+'/'+m.slice(2,4)
export function peak(rows:Month[],metric:Metric){
 return rows.filter(r=>r.revenue||r.visits||r.out||r.units).reduce<Month|undefined>((best,r)=>!best||r[metric]>=best[metric]?r:best,undefined)
}
export function change(value:number,before:number){
 if(!before)return value?'Sem base anterior':'Sem movimento'
 const difference=(value-before)/Math.abs(before)*100
 return (difference>0?'+':'')+difference.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'
}
