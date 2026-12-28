import test from 'node:test'
import assert from 'node:assert/strict'
import {summarize,monthDate,parseAmount} from '../src/financeModel.ts'
test('valores em reais e calendário',()=>{
 assert.equal(parseAmount('1.999,90'),199990)
 assert.equal(parseAmount('R$ 49,99'),4999)
 assert.equal(parseAmount('14.50'),1450)
 for(const input of ['-10','0','5,999','1e4',''])assert.equal(parseAmount(input),0)
 assert.equal(monthDate('2027-01-31',1),'2027-02-28')
 assert.equal(monthDate('2027-01-31',2),'2027-03-31')
 assert.equal(monthDate('2027-12-31',2),'2028-02-29')
})
test('totais, balcão, comissões, despesas por profissional e por item',()=>{
 const data={
 services:[{barber:'a',item:'s',name:'Corte',qty:3,revenue:90,discount:10,covered:1,rate:50},{barber:'b',item:'t',name:'Barba',qty:1,revenue:30,discount:0,covered:0,rate:30}],
 sales:[{barber:'a',item:'p',name:'Gel',qty:2,cost:15,revenue:30},{barber:null,item:'p',name:'Gel',qty:1,cost:7.5,revenue:15}],
 plans:{qty:1,revenue:70},expenses:[{category:'Aluguel',amount:100,barber_id:null},{category:'Lâminas',amount:5,barber_id:'a',service_id:'s'},{category:'Embalagem',amount:1,barber_id:'a',product_id:'p'}]}
 const store=summarize(data,'',new Map()),a=summarize(data,'a',new Map()),b=summarize(data,'b',new Map())
 assert.equal(store.revenue,23500);assert.equal(store.net,5250)
 assert.equal(a.net,5400);assert.equal(b.net,2100)
 assert.equal(a.services[0].net,4000);assert.equal(a.products[0].net,1400)
 assert.equal(store.covered,1);assert.equal(store.discount,1000);assert.equal(store.fees,5400)
 assert.equal(store.net,a.net+b.net+750+7000-10000)
})
test('mais de mil vendas e resultado negativo',()=>{
 const r=summarize({services:[],sales:Array(1201).fill({item:'a',qty:1,cost:2,revenue:1}),expenses:[],plans:{revenue:0}},'',new Map())
 assert.equal(r.units,1201);assert.equal(r.net,-120100)
})
