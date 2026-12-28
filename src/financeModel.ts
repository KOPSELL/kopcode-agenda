export type Person={id:string;name:string;commission_percent?:number;active:boolean}
export type Expense={id:string;description:string;category:string;amount:number;expense_date:string;barber_id:string|null;product_id:string|null;service_id:string|null}
type Entry={item:string;name:string;qty:number;revenue:number;barber:string|null}
export type Ledger={
 services:(Entry&{rate:number;covered:number;discount:number})[]
 sales:(Entry&{id:string;cost:number;day:string})[]
 expenses:Expense[]
 plans:{qty:number;revenue:number}
}
export function monthDate(date:string,offset:number){
 const [y,m,d]=date.split('-').map(Number)
 const last=new Date(Date.UTC(y,m+offset,0))
 last.setUTCDate(Math.min(d,last.getUTCDate()))
 return last.toISOString().slice(0,10)
}
export function parseAmount(input:string){
 const value=input.trim().replace(/^R\$\s*/,'')
 const normalized=/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)?value.replace(/\./g,''):value
 if(!/^\d{1,8}([,.]\d{1,2})?$/.test(normalized))return 0
 return Math.round(Number(normalized.replace(',','.'))*100)
}
export const cents=(value:number)=>Math.round(Number(value)*100)
const blank=(id:string,name:string)=>({id,name,qty:0,covered:0,revenue:0,cost:0,extra:0,net:0})
export type Line=ReturnType<typeof blank>
const row=(map:Map<string,Line>,key:string,name:string)=>{
 if(!map.has(key)) map.set(key,blank(key,name))
 return map.get(key)!
}
const ranked=(map:Map<string,Line>)=>Array.from(map.values()).map(r=>({...r,net:r.revenue-r.cost-r.extra})).sort((a,b)=>b.revenue-a.revenue)
export function summarize(data:Ledger,person:string,names:Map<string,string>){
 const services=new Map<string,Line>(),products=new Map<string,Line>(),cats=new Map<string,Line>()
 let visits=0,covered=0,discount=0,fees=0,work=0,sales=0,cost=0,expenses=0,units=0,zeroCost=0
 const filter=(id:string|null)=>!person||person===id
 const running=new Map<string,number>()
 for(const s of data.services){
  if(!filter(s.barber)) continue
  const line=row(services,s.item,s.name),value=cents(s.revenue)
  const key=s.barber||'',prev=running.get(key)||0
  const fee=Math.round((prev+value)*s.rate/100)-Math.round(prev*s.rate/100)
  running.set(key,prev+value)
  line.qty+=s.qty;line.revenue+=value;line.cost+=fee;line.covered+=s.covered
  visits+=s.qty;covered+=s.covered;discount+=cents(s.discount);fees+=fee;work+=value
 }
 for(const s of data.sales){
  if(!filter(s.barber))continue
  const line=row(products,s.item,s.name)
  line.qty+=s.qty;line.revenue+=cents(s.revenue);line.cost+=cents(s.cost)
  units+=s.qty;sales+=cents(s.revenue);cost+=cents(s.cost)
  if(!s.cost)zeroCost+=s.qty
 }
 const ledger=data.expenses.filter(e=>filter(e.barber_id))
 for(const e of ledger){
  const price=cents(e.amount),item=e.service_id||e.product_id
  expenses+=price
  row(cats,e.category,e.category).revenue+=price
  if(item)row(e.service_id?services:products,item,names.get(item)||'Item inativo').extra+=price
 }
 const plans=person?0:cents(data.plans.revenue),revenue=work+sales+plans,out=fees+cost+expenses
 return {revenue,out,net:revenue-out,work,fees,visits,covered,discount,sales,cost,units,zeroCost,expenses,plans,
 services:ranked(services),products:ranked(products),categories:ranked(cats),ledger}
}
