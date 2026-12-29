import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// Exercise the component's own event handlers and state with an isolated RPC.
// Input blur before click is the sequence observed on mobile Safari.
const source = readFileSync(new URL('../src/CustomerNameSearch.tsx',import.meta.url),'utf8')
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
const model = readFileSync(new URL('../src/agendaGridModel.ts',import.meta.url),'utf8')
const modelJs = ts.transpileModule(model,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText
const {nationalPhone} = await import('data:text/javascript;base64,'+Buffer.from(modelJs).toString('base64'))
const accounts = [
  {id:'profile-1',full_name:'Cliente Exemplo',phone:'54912345678',has_account:true,account_code:'EXAMPLE1'},
  {id:'profile-2',full_name:'Cliente Exemplo',phone:'54912345678',has_account:true,account_code:'EXAMPLE2'},
]
function harness() {
  const state=[], effects=[], timers=new Map()
  let cursor=0, sequence=0, tree
  const props={name:'',phone:'',selectedId:'',shopId:'shop-id',
    onName(value){props.name=value;props.selectedId=''},
    onPhone(value){props.phone=value;props.selectedId=''},
    onSelect(customer){props.name=customer.full_name;props.phone=customer.phone;props.selectedId='account:'+customer.id}}
  const react={
    useId:()=> 'search',
    useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v}]},
    useEffect(effect,deps){const i=cursor++;const prev=effects[i];if(!prev||deps.some((v,j)=>v!==prev.deps[j])){prev?.cleanup?.();effects[i]={deps,cleanup:effect()}}}
  }
  const jsx=(type,props)=>({type,props:props||{}})
  const module={exports:{}}
  const fakeDocument={activeElement:null}
  runInNewContext(js,{exports:module.exports,module,
    require(name){
      if(name==='react')return react
      if(name==='react/jsx-runtime')return {jsx,jsxs:jsx}
      if(name==='lucide-react')return {Search:'svg',UserRound:'svg',CheckCircle2:'svg'}
      if(name==='./agendaGridModel')return {nationalPhone}
      if(name==='./lib/supabase')return {supabase:{rpc:async(_,args)=>({data:args.p_query.toLowerCase().includes('cliente')||args.p_query==='54912345678'?accounts:[],error:null})}}
      throw Error('Unexpected import '+name)
    },
    window:{setTimeout(fn){const id=++sequence;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)}},
    document:fakeDocument,HTMLElement:class {}
  })
  const render=()=>{cursor=0;tree=module.exports.CustomerNameSearch(props);return tree}
  const nodes=(node)=> {
    if(!node||typeof node!=='object')return []
    if(Array.isArray(node))return node.flatMap(nodes)
    if(typeof node.type==='function')return nodes(node.type(node.props))
    return [node,...nodes(node.props?.children)]
  }
  const input=(i)=>nodes(tree).filter(node=>node.type==='input')[i]
  const options=()=>nodes(tree).filter(node=>node.props?.role==='option')
  const settle=async()=>{const queued=[...timers.values()];timers.clear();for(const cb of queued)await cb();render()}
  const search=async(i,value)=>{render();input(i).props.onFocus();input(i).props.onChange({target:{value}});render();await settle()}
  return {render,input,options,settle,search,props}
}

test('name results stay mounted when the iPhone keyboard dismisses before a customer is tapped',async()=>{
  const h=harness()
  await h.search(0,'Cliente')
  assert.equal(h.options().length,2)
  h.input(0).props.onBlur?.()
  h.render()
  assert.equal(h.options().length,2,'blur must never remove a result before its click')
  h.options()[1].props.onClick()
  h.render()
  assert.equal(h.props.selectedId,'account:profile-2')
  assert.equal(h.input(0).props.value,'Cliente Exemplo')
  assert.equal(h.input(1).props.value,'54912345678')
  assert.equal(h.options().length,0)
})

test('phone search survives keyboard dismissal and keeps distinct accounts selectable',async()=>{
  const h=harness()
  await h.search(1,'(54) 91234-5678')
  assert.equal(h.options().length,2)
  h.input(1).props.onBlur?.()
  h.render()
  assert.equal(h.options().length,2)
  h.options()[0].props.onClick()
  h.render()
  assert.equal(h.props.selectedId,'account:profile-1')
  assert.equal(h.input(1).props.readOnly,true)
  assert.equal(h.input(0).props.value,'Cliente Exemplo')
})

test('moving to an empty phone field preserves existing name results',async()=>{
  const h=harness()
  await h.search(0,'Cliente')
  h.input(0).props.onBlur?.()
  h.input(1).props.onFocus()
  h.render()
  assert.equal(h.options().length,2)
  h.options()[0].props.onClick()
  h.render()
  assert.equal(h.props.selectedId,'account:profile-1')
})
