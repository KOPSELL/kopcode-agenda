import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckCircle2, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react'
import { supabase } from './lib/supabase'
import './recover-password.css'

export default function RecoverPassword(){
  const [ready,setReady]=useState(false)
  const [accountEmail,setAccountEmail]=useState('')
  const [password,setPassword]=useState('')
  const [confirmPassword,setConfirmPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [success,setSuccess]=useState(false)

  useEffect(()=>{
    let live=true
    const query = new URLSearchParams(window.location.search)
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const tokenHash = fragment.get('token_hash') || query.get('token_hash')
    const isRecoveryLink = (fragment.get('type') || query.get('type')) === 'recovery'
    if(tokenHash || isRecoveryLink){
      // Do not trust any pre-existing session when redeeming an external recovery link.
      if(!tokenHash || !isRecoveryLink){
        setError('Link inválido. Solicite uma nova recuperação.');setReady(true)
        return()=>{live=false}
      }
      // Remove the credential from browser history as soon as it is captured.
      window.history.replaceState(null,'','/recuperar-senha')
      void supabase.auth.verifyOtp({token_hash:tokenHash,type:'recovery'}).then(({data,error:verifyError})=>{
        if(!live)return
        if(verifyError||!data.user?.email){
          setAccountEmail('')
          setError('Este link é inválido, já foi utilizado ou expirou. Solicite outro link de recuperação.')
        }else{
          setAccountEmail(data.user.email)
          setError('')
        }
        setReady(true)
      }).catch(()=>{if(live){setAccountEmail('');setError('Não foi possível validar o link.');setReady(true)}})
      return()=>{live=false}
    }
    const {data:listener}=supabase.auth.onAuthStateChange((event,session)=>{
      if(!live)return
      if(event==='PASSWORD_RECOVERY'||event==='SIGNED_IN'){
        if(session?.user?.email){setAccountEmail(session.user.email);setReady(true)}
      }
    })
    void supabase.auth.getUser().then(({data})=>{
      if(!live)return
      setAccountEmail(data.user?.email||'')
      setReady(true)
    }).catch(()=>{if(live)setReady(true)})
    return()=>{live=false;listener.subscription.unsubscribe()}
  },[])

  const changePassword=async(event:FormEvent)=>{
    event.preventDefault()
    if(busy||success)return
    if(password.length<8||password.length>72){setError('Use uma senha entre 8 e 72 caracteres.');return}
    if(password!==confirmPassword){setError('As senhas não são iguais.');return}
    setBusy(true);setError('')
    const {data,error:authError}=await supabase.auth.updateUser({password})
    if(authError||!data.user){
      setError(authError?.message||'Não foi possível alterar a senha. Solicite outro link.')
      setBusy(false)
      return
    }
    setSuccess(true);setPassword('');setConfirmPassword('')
    await supabase.auth.signOut()
    setBusy(false)
  }

  return <main className="recover-page"><section className="recover-card"><div className="recover-icon"><KeyRound size={27}/></div><span className="recover-eyebrow">AGENDAKOPCODE · ACESSO SEGURO</span><h1>Recuperar sua senha</h1>{success?<><div className="recover-success"><CheckCircle2 size={19}/><strong>Senha alterada com sucesso!</strong></div><p>Agora você pode entrar com a nova senha, usando seu e-mail.</p><div className="recover-links"><a href="/">Entrar como proprietário</a><a href="/barber">Entrar como barbeiro</a></div></>:ready&&accountEmail?<><p>Defina uma nova senha para a conta <strong>{accountEmail}</strong>.</p><form onSubmit={changePassword}><label>Nova senha<input type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/></label><label>Confirme a nova senha<input type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Digite novamente"/></label>{error&&<p className="recover-error" role="alert">{error}</p>}<button type="submit" disabled={busy}>{busy?<LoaderCircle size={17} className="spin"/>:<ShieldCheck size={17}/>} {busy?'Salvando...':'Alterar minha senha'}</button></form></>:ready?<><p>{error || 'O link de recuperação expirou ou não foi reconhecido. Solicite um novo envio ao suporte ou pela página de login.'}</p><div className="recover-links"><a href="/">Voltar ao login</a></div></>:<p>Verificando link de recuperação...</p>}<p className="recover-footer"><ShieldCheck size={14}/> Sua senha não é exibida nem enviada ao administrador.</p></section></main>
}
