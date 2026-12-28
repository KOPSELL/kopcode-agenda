import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=stripTypeScriptTypes(readFileSync(new URL('../src/customerAccountModel.ts',import.meta.url),'utf8'))
const {normalizeInstagram,initials}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
test('normalizes social profile and rejects redirects or unsafe links',()=>{
 assert.equal(normalizeInstagram('@teste.barber'),'https://www.instagram.com/teste.barber/')
 assert.equal(normalizeInstagram('https://instagram.com/teste.barber?igsh=abc'),'https://www.instagram.com/teste.barber/')
 for(const x of ['','javascript:alert(1)','https://instagram.com.evil.test/user','https://instagram.com/p/x','https://user@instagram.com/foo','..','stories','http://instagram.com/test'])assert.equal(normalizeInstagram(x),null)
 assert.equal(initials('João Victor'),'JV')
})
