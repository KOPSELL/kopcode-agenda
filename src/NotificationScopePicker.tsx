import { Bell, Users, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './notification-scope.css'

export function NotificationScopePicker({barbers,initial,onClose,onConfirm}:{
  barbers:{id:string;name:string;active:boolean}[];initial:string|null;onClose:()=>void;onConfirm:(barberId:string|null)=>void
}){
  const available=barbers.filter(barber=>barber.active)
  const [choice,setChoice]=useState(initial===null?'all':initial)
  const [person,setPerson]=useState(initial&&available.some(b=>b.id===initial)?initial:available[0]?.id||'')
  const allRef=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const panel=dialog.current
    if(panel&&!panel.open)panel.showModal()
    return()=>{if(panel?.open)panel.close()}
  },[])
  const valid=choice==='all'||available.some(b=>b.id===person)
  return <dialog ref={dialog} className="push-scope-dialog" aria-labelledby="push-scope-title" onCancel={event=>{event.preventDefault();onClose()}}>
    <div className="push-scope-dialog-inner">
      <div className="panel-title"><div><h2 id="push-scope-title"><Bell size={21}/> Quais notificações você quer receber?</h2><p>Escolha os agendamentos que devem chegar neste aparelho, mesmo com o app fechado.</p></div><button type="button" className="icon-button" onClick={onClose} aria-label="Fechar"><X size={18}/></button></div>
      <label className={'push-scope-option '+(choice==='all'?'selected':'')}><input ref={allRef} type="radio" name="notification-scope" checked={choice==='all'} onChange={()=>setChoice('all')}/><Users size={22}/><span><strong>Todos os barbeiros</strong><small>Receba todos os novos agendamentos da barbearia.</small></span></label>
      <label className={'push-scope-option '+(choice!=='all'?'selected':'')}><input type="radio" name="notification-scope" checked={choice!=='all'} disabled={!available.length} onChange={()=>setChoice('specific')}/><UserRound size={22}/><span><strong>Um barbeiro específico</strong><small>Receba somente os agendamentos desse profissional.</small></span></label>
      {choice!=='all'&&<label className="push-scope-select">Escolha o barbeiro<select value={person} onChange={e=>{setPerson(e.target.value);setChoice('specific')}}>{!available.length&&<option value="">Nenhum profissional ativo</option>}{available.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      {initial&& !available.some(b=>b.id===initial)&&<p className="muted">O profissional selecionado anteriormente não está mais disponível. Escolha outro ou todos.</p>}
      <p className="push-scope-note">Esta escolha vale apenas para este aparelho. Outros aparelhos mantêm suas próprias configurações.</p>
      <div className="completion-actions"><button className="btn btn-outline" type="button" onClick={onClose}>Cancelar</button><button className="btn btn-primary" type="button" disabled={!valid} onClick={()=>{if(valid)onConfirm(choice==='all'?null:person)}}><Bell size={16}/> Confirmar e ativar</button></div>
    </div>
  </dialog>
}
