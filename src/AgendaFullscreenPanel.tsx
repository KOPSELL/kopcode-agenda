import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize, Minimize } from 'lucide-react'
import './agenda-fullscreen.css'

// A full-viewport mode inside the app (rather than browser Fullscreen API):
// works in iOS/PWA and allows booking/payment dialogs to appear above the grid.
export function AgendaFullscreenPanel({className,label,children}:{
  className:string; label:string; children:(toggle:ReactNode)=>ReactNode
}) {
  const [expanded,setExpanded]=useState(false)
  const section=useRef<HTMLElement>(null)
  const toggleRef=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!expanded)return
    const previousBodyOverflow=document.body.style.overflow
    const previousRootOverflow=document.documentElement.style.overflow
    document.body.style.overflow='hidden'
    document.documentElement.style.overflow='hidden'
    const handleKey=(event:KeyboardEvent)=>{
      // Let a booking, payment, or appointment detail dialog handle its own keys.
      if(event.defaultPrevented||Array.from(document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')).some(el=>el.getClientRects().length>0))return
      if(event.key==='Escape'){
        event.preventDefault()
        setExpanded(false)
        toggleRef.current?.focus({preventScroll:true})
      }else if(event.key==='Tab'&&section.current){
        const focusable=Array.from(section.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')).filter(el=>el.getClientRects().length>0&&el.tabIndex>=0)
        if(!focusable.length)return
        const first=focusable[0],last=focusable[focusable.length-1]
        if(!section.current.contains(document.activeElement)||(event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last)){
          event.preventDefault()
          ;(event.shiftKey?last:first).focus()
        }
      }
    }
    window.addEventListener('keydown',handleKey,true)
    toggleRef.current?.focus({preventScroll:true})
    return()=>{
      document.body.style.overflow=previousBodyOverflow
      document.documentElement.style.overflow=previousRootOverflow
      window.removeEventListener('keydown',handleKey,true)
    }
  },[expanded])
  const toggle=<button ref={toggleRef} type="button" className={'btn btn-outline btn-sm agenda-fullscreen-toggle'+(expanded?' is-expanded':'')} aria-pressed={expanded} title={expanded?'Sair da tela cheia (Esc)':'Abrir em tela cheia'} onClick={()=>setExpanded(current=>!current)}>
    {expanded?<Minimize size={17}/>:<Maximize size={17}/>}<span>{expanded?'Sair da tela cheia':'Tela cheia'}</span>
  </button>
  return <section ref={section} aria-label={label} className={className+(expanded?' agenda-fullscreen-active':'')}>{children(toggle)}</section>
}
