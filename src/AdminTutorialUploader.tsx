import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { supabase } from './lib/supabase'

const bucket='agenda-tutorials'
const filename='iphone-notifications.mp4'
export default function AdminTutorialUploader(){
 const [videoUrl,setVideoUrl]=useState('')
 const [selectedFile,setSelectedFile]=useState<File|null>(null)
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const refresh=async()=>{
  const {data,error}=await supabase.storage.from(bucket).list('',{limit:20,search:filename})
  if(error||!data?.some(item=>item.name===filename)){setVideoUrl('');return}
  const {data:link}=supabase.storage.from(bucket).getPublicUrl(filename)
  setVideoUrl(link.publicUrl+'?v='+Date.now())
 }
 useEffect(()=>{void refresh()},[])
 const choose=(event:ChangeEvent<HTMLInputElement>)=>{
  setSelectedFile(event.target.files?.[0]||null);setMessage('');setError('')
 }
 const upload=async()=>{
  if(!selectedFile||busy)return
  if(selectedFile.type!=='video/mp4'||selectedFile.size>15*1024*1024){
   setError('Envie um vídeo MP4 de até 15 MB.');return
  }
  setBusy(true);setError('');setMessage('')
  const {error:e}=await supabase.storage.from(bucket).upload(filename,selectedFile,{
   contentType:'video/mp4',cacheControl:'60',upsert:true
  })
  if(e)setError('Não foi possível publicar o tutorial: '+e.message)
  else{
   setMessage('Vídeo publicado! Agora aparece automaticamente no tutorial de notificações do iPhone, tanto para proprietários quanto para barbeiros.')
   setSelectedFile(null)
   await refresh()
  }
  setBusy(false)
 }
 return <div className="sa-tutorial-upload">
  <div><h3>Tutorial de notificações do iPhone</h3><p>Publique o vídeo que os barbeiros assistirão na área de notificações. O player é compacto e só abre quando alguém tocar em “Assistir vídeo”.</p></div>
  <div className="sa-tutorial-upload-fields">
    <label>Escolha o vídeo MP4
      <input type="file" accept="video/mp4,.mp4" onChange={choose}/>
    </label>
    <button disabled={!selectedFile||busy} type="button" onClick={()=>void upload()}>{busy?'Publicando vídeo...':'Publicar vídeo tutorial'}</button>
  </div>
  {selectedFile&&<p className="sa-tutorial-file">Selecionado: {selectedFile.name} ({(selectedFile.size/1024/1024).toFixed(1)} MB)</p>}
  {error&&<p role="alert" className="sa-support-error">{error}</p>}
  {message&&<p role="status" className="sa-tutorial-success">{message}</p>}
  {videoUrl?<div className="sa-tutorial-preview"><strong>Vídeo publicado</strong><video controls playsInline preload="metadata" src={videoUrl}/><a href={videoUrl} target="_blank" rel="noopener noreferrer">Abrir vídeo publicado</a></div>:<p className="sa-tutorial-empty">Nenhum vídeo publicado ainda. Escolha o arquivo enviado e clique em “Publicar vídeo tutorial”.</p>}
 </div>
}
