import test from 'node:test'
import assert from 'node:assert/strict'
import {peak,change,toMonth,label} from '../src/trendModel.ts'
const point=(month,revenue,out,visits)=>toMonth({month,revenue,out,visits,sales:0,work:revenue,plans:0,units:0})
test('maior receita, resultado e volume podem estar em meses diferentes',()=>{
 const rows=[point('2026-11',150,149,2),point('2026-12',100,10,1),point('2027-01',75.33,80,3)]
 assert.equal(peak(rows,'revenue'),rows[0])
 assert.equal(peak(rows,'net'),rows[1])
 assert.equal(peak(rows,'visits'),rows[2])
 assert.equal(rows[2].net,-467)
 assert.equal(label('2027-01'),'Jan/27')
})
test('ignora meses vazios para melhor resultado e resolve empates pelo mais recente',()=>{
 const rows=[point('2026-10',0,0,0),point('2026-11',0,15,0),point('2026-12',0,15,0)]
 assert.equal(peak(rows,'net'),rows[2])
 assert.equal(peak([], 'revenue'),undefined)
 assert.equal(change(200,100),'+100%')
 assert.equal(change(100,200),'-50%')
 assert.equal(change(100,0),'Sem base anterior')
})
