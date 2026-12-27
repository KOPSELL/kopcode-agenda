import { useEffect, useRef, useState } from 'react'
import { Gift, Sparkles, X } from 'lucide-react'
import './christmas-greeting.css'

const viewed = new Set<string>()
const campaign = '2026'
function eligible() {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone:'America/Sao_Paulo',year:'numeric',month:'numeric',day:'numeric'}).formatToParts()
  const get = (type:string) => parts.find(p => p.type === type)?.value
  return get('year') === campaign && get('month') === '12' && Number(get('day')) >= 24
}
function alreadySeen(key:string) {
  try { return viewed.has(key) || localStorage.getItem(key) === '1' } catch { return viewed.has(key) }
}
export function ChristmasGreeting({userId}:{userId:string}) {
  const key = 'kopcode.christmas.' + campaign + '.' + userId
  const [visible,setVisible] = useState(() => eligible() && !alreadySeen(key))
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!visible || !dialog.current) return
    const panel = dialog.current
    if (!panel.open) panel.showModal()
    viewed.add(key)
    try { localStorage.setItem(key,'1') } catch { /* storage may be blocked */ }
    return () => { if(panel.open) panel.close() }
  },[visible,key])
  if (!visible) return null
  const dismiss=()=>setVisible(false)
  return <dialog ref={dialog} className="kopcode-christmas" aria-labelledby="christmas-title" onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===e.currentTarget)dismiss()}}>
    <div className="kopcode-christmas-inner">
      <button className="kopcode-christmas-close" type="button" aria-label="Fechar mensagem de Natal" onClick={dismiss}><X size={20}/></button>
      <div className="kopcode-christmas-mark" aria-hidden="true"><Sparkles className="kopcode-christmas-sparkle" size={23}/><Gift size={42}/></div>
      <span className="kopcode-christmas-brand">KOPCODE</span>
      <h2 id="christmas-title">Feliz Natal! 🎄</h2>
      <p>Que este Natal seja repleto de paz, amor, saúde e momentos especiais ao lado de quem você ama.</p>
      <p>Obrigado por fazer parte da nossa história. Que 2027 traga novas conquistas, muitos clientes, prosperidade e sonhos realizados!</p>
      <strong>Um abraço de toda a equipe Kopcode.</strong>
      <button type="button" className="kopcode-christmas-action" onClick={dismiss} autoFocus>Obrigado! ✨</button>
    </div>
  </dialog>
}
