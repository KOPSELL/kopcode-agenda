import { useEffect, useState } from 'react'
import { PlayCircle, X } from 'lucide-react'
import { supabase } from './lib/supabase'
import './iphone-tutorial-video.css'

/** O player aparece somente quando o vídeo foi publicado pelo Super Admin. */
export default function IphoneTutorialVideo(){
  const [src,setSrc]=useState('')
  const [expanded,setExpanded]=useState(false)
  useEffect(()=>{
    let mounted=true
    void supabase.storage.from('agenda-tutorials').list('',{limit:20,search:'iphone-notifications.mp4'})
      .then(({data,error})=>{
        if(!mounted||error||!data?.some(file=>file.name==='iphone-notifications.mp4'))return
        const {data:publicFile}=supabase.storage.from('agenda-tutorials').getPublicUrl('iphone-notifications.mp4')
        if(publicFile?.publicUrl)setSrc(publicFile.publicUrl)
      })
    return()=>{mounted=false}
  },[])
  if(!src)return null
  return <section className="iphone-video-tutorial" aria-label="Tutorial em vídeo para ativar notificações no iPhone">
    <div className="iphone-video-copy">
      <div><span className="eyebrow">TUTORIAL EM VÍDEO · IPHONE</span><h4>Veja como ativar as notificações</h4><p>Assista ao passo a passo de 39 segundos e depois siga as instruções abaixo se precisar.</p></div>
      <button type="button" className="btn btn-outline btn-sm" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>
        {expanded?<X size={16}/>:<PlayCircle size={16}/>} {expanded?'Fechar vídeo':'Assistir vídeo'}
      </button>
    </div>
    {expanded&&<div className="iphone-video-content"><video src={src} controls playsInline preload="metadata" controlsList="nodownload" aria-label="Tutorial AgendaKopcode: notificações no iPhone" onError={()=>{setSrc('');setExpanded(false)}}>Seu navegador não conseguiu reproduzir este vídeo.</video></div>}
  </section>
}
