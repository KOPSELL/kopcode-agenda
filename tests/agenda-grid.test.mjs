import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/agendaGridModel.ts', import.meta.url),'utf8')
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText
const { makeAgendaGrid, matchCustomers, nationalPhone, dateShift, dayStart, minuteLabel } = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const date='2026-12-28', cfg={enabled:true,start:'08:00',end:'18:00',breakEnabled:true,breakStart:'12:00',breakEnd:'13:30'}
const barbers=[{id:'a',name:'Antonio',active:true},{id:'b',name:'Bruno',active:true}]
const services=[{id:'long',name:'Corte e barba',duration_minutes:60,price:65,active:true},{id:'short',name:'Corte',duration_minutes:30,price:35,active:true}]
const ap=(id, barber_id, start, end, status='confirmed')=>({id,barber_id,status,client_name:'Cliente '+id,client_phone:'',service_id:'short',starts_at:date+'T'+start+':00-03:00',ends_at:date+'T'+end+':00-03:00'})
const grid=(appointments=[],config=cfg,now=dayStart(date),bs=barbers,ss=services)=>makeAgendaGrid(date,config,bs,ss,appointments,now)
const at=(result,minute,col=0)=>result.rows.find(row=>row.minute===minute)?.cells[col]
test('shows free cells only when a real service fits, respects break and closing',()=>{
  const result=grid()
  assert.equal(at(result,480).kind,'free')
  assert.equal(at(result,480).serviceId,'long')
  assert.equal(at(result,690).serviceId,'short')
  assert.deepEqual(at(result,720),{kind:'blocked',reason:'Intervalo'})
  assert.equal(at(result,810).kind,'free')
  assert.equal(at(result,1050).serviceId,'short')
})
test('accurate split for non-half-hour appointments and independent barber availability',()=>{
  const result=grid([ap('1','a','09:15','10:15'),ap('2','b','10:00','10:30')])
  assert.equal(at(result,540).reason,'Sem tempo')
  assert.equal(at(result,555).kind,'occupied')
  assert.equal(at(result,600).kind,'occupied')
  assert.equal(at(result,615).kind,'free')
  assert.equal(at(result,555,1).kind,'free')
  assert.equal(at(result,600,1).kind,'occupied')
})
test('cancelled bookings are free; completed/no-show keep registered history',()=>{
  const result=grid([ap('1','a','09:00','09:30','cancelled'),ap('2','a','10:00','10:30','completed'),ap('3','a','11:00','11:30','no_show')])
  assert.equal(at(result,540).kind,'free')
  assert.equal(at(result,600).bookings[0].status,'completed')
  assert.equal(at(result,660).bookings[0].status,'no_show')
  assert.equal(result.valid.length,2)
})
test('closed dates have no free cells; existing bookings are retained',()=>{
  const closed={...cfg,closedDates:[date]}
  assert.equal(grid([],closed).rows.length,0)
  const result=grid([ap('1','a','09:00','10:00')],closed)
  assert.equal(result.free,0)
  assert.equal(at(result,540).kind,'occupied')
  assert.equal(at(result,540,1).reason,'Fechado')
})
test('elapsed slots are blocked; inactive professionals cannot be booked',()=>{
  const result=grid([ap('1','b','11:00','11:30')],cfg,dayStart(date)+600*60000,[barbers[0],{...barbers[1],active:false}])
  assert.equal(at(result,600).reason,'Passou')
  assert.equal(at(result,630).kind,'free')
  assert.equal(at(result,630,1).reason,'Inativo')
  assert.equal(at(result,660,1).kind,'occupied')
})
test('disabled services cannot create vacancies and short intervals are not advertised',()=>{
  assert.equal(grid([],cfg,dayStart(date),barbers,[{...services[0],active:false}]).free,0)
  assert.equal(at(grid([ap('1','a','09:00','09:45')]),705),undefined)
  assert.equal(at(grid([ap('1','a','09:00','09:45')]),585).kind,'free')
})
test('date navigation and timezone',()=>{
  assert.equal(dateShift('2026-12-31',1),'2027-01-01')
  assert.equal(dateShift('2027-01-01',-1),'2026-12-31')
  assert.equal(new Date(dayStart(date)).toISOString(),date+'T03:00:00.000Z')
  assert.equal(minuteLabel(555),'09:15')
})
test('customer search ignores accents, ranks prefix and preserves distinct people with same name',()=>{
  const customers=[{id:'1',full_name:'João da Silva',phone:'54912345678'},{id:'2',full_name:'Joana',phone:''},{id:'3',full_name:'Pedro João',phone:''},{id:'4',full_name:'João da Silva',phone:'54998765432'}]
  assert.deepEqual(matchCustomers(customers,'JOAO').map(c=>c.id),['1','4','3'])
  assert.equal(matchCustomers(customers,'j').length,0)
  assert.equal(nationalPhone('55 (54) 91234-5678'),'54912345678')
})
