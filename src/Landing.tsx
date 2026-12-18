import { useRef, useState, type ReactNode } from 'react'
import { ArrowRight, CalendarDays, Check, CheckCheck, CirclePlay, MessageCircle, Scissors, Users, Wallet, X } from 'lucide-react'
import './landing.css'

const screens = [
  { name: 'Agenda', icon: CalendarDays, title: 'Horários de hoje', note: 'Hoje, 18 de junho', rows: [
    ['09:00','Rafael Costa','Corte degradê','Concluído'],
    ['10:00','André Lima','Corte + barba','Confirmado'],
    ['11:15','Bruno Dias','Barba','Pendente'],
    ['13:30','Lucas Alves','Corte clássico','Confirmado']] },
  { name: 'Clientes', icon: Users, title: 'Histórico de clientes', note: 'Última visita', rows: [
    ['RC','Rafael Costa','Corte degradê · 12 visitas','Hoje'],
    ['AL','André Lima','Corte + barba · 8 visitas','05 jun'],
    ['BD','Bruno Dias','Barba · 3 visitas','02 jun'],
    ['LA','Lucas Alves','Corte clássico · 6 visitas','28 mai']] },
  { name: 'Financeiro', icon: Wallet, title: 'Movimento de hoje', note: 'Por forma de pagamento', rows: [
    ['01','Serviços','Pix','R$ 420'],
    ['02','Produtos','Cartão','R$ 120'],
    ['03','Despesas','Dinheiro','− R$ 80'],
    ['04','Saldo do dia','Entradas menos despesas','R$ 460']] }
]
const chats = [
  ['Horários','Tem horário hoje depois das 16h?', 'Tenho 16h30 com o Leo e 18h com o Gui. Qual fica melhor?', '18h com o Gui!', 'Ótimo! Vou passar o pedido para a equipe confirmar.'],
  ['Serviços','Quanto custa corte e barba?', 'O combo sai por R$ 65 e leva cerca de uma hora. Quer ver os horários?', 'Pode ser amanhã de manhã?', 'O Leo tem 9h e 11h livres amanhã. Qual você prefere?'],
  ['Profissionais','Quem faz degradê?', 'O Gui e o Leo fazem degradê. Tem preferência?', 'Com o Leo, no sábado.', 'O Leo tem 10h livre no sábado. Quer solicitar esse horário?']
]
const plans = [
  ['Inicial','39,90','Até 2 profissionais','14 dias grátis'],
  ['Intermediário','49,90','Até 4 profissionais','Gestão financeira'],
  ['Definitivo','59,90','Profissionais ilimitados','Para equipes maiores']
]

function Preview() {
  const [page,setPage] = useState(0)
  const screen = screens[page]
  return <div className="ak-preview" id="painel">
    <div className="ak-window">
      <div className="ak-line"><strong><Scissors size={17}/> Barbearia Central</strong><small>DEMONSTRAÇÃO</small></div>
      <div className="ak-tabs">{screens.map(({name,icon:Icon},i)=>
        <button key={name} aria-pressed={page===i} onClick={()=>setPage(i)}><Icon size={15}/>{name}</button>)}</div>
      <div aria-live="polite" key={page} className="ak-fade">
        <div className="ak-line ak-title"><b>{screen.title}</b><span>{screen.note}</span></div>
        {screen.rows.map(([time,name,detail,value],i)=><div className="ak-row" key={name}>
          <span>{time}</span><div><b>{name}</b><small>{detail}</small></div><em className={page===0?'ak-status s'+i:''}>{value}</em>
        </div>)}
      </div>
    </div>
    <a href="#atendimento" className="ak-toast"><MessageCircle size={22}/><span><b>IA no WhatsApp</b><small>Ver uma conversa de exemplo</small></span><ArrowRight size={17}/></a>
  </div>
}

type Mode = 'login'|'signup'
export default function Landing({children,mode,onMode}:{children:ReactNode,mode:Mode,onMode:(mode:Mode)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [scenario,setScenario]=useState(0)
  function open(next:Mode) {
    onMode(next)
    dialog.current?.showModal()
    dialog.current?.querySelector('input')?.focus()
  }
  const trial=<button className="ak-primary" onClick={()=>open('signup')}>Testar grátis por 14 dias <ArrowRight size={18}/></button>
  const brand=<a href="#inicio" className="ak-brand"><Scissors size={21}/>agenda<span>kopcode</span></a>
  return <main className="ak" id="inicio">
    <header>{brand}<nav><a href="#painel">Por dentro</a><a href="#atendimento">IA no WhatsApp</a><a href="#planos">Planos</a></nav>
      <button className="ak-login" onClick={()=>open('login')}>Entrar <ArrowRight size={16}/></button>
    </header>
    <section className="ak-hero">
      <div>
        <div className="ak-kicker"><i/> SISTEMA PARA BARBEARIAS</div>
        <h1>Você corta.<br/>A IA atende <br/><span>no WhatsApp.</span></h1>
        <p>Enquanto você cuida do corte, a IA responde aos clientes, informa preços e consulta horários livres. Sua equipe confirma os pedidos no painel.</p>
        <div className="ak-actions">{trial}<a href="#atendimento"><CirclePlay size={19}/> Ver a IA em ação</a></div>
        <small><Check size={15}/> Plano Inicial · Sem cartão e sem cobrança automática</small>
      </div>
      <Preview/>
    </section>
    <section id="atendimento" className="ak-demo">
      <div><div className="ak-kicker">ATENDIMENTO AUTOMÁTICO</div>
        <h2>“Tem horário hoje?”<br/><span>A IA responde por você.</span></h2>
        <p>Conecte o WhatsApp da barbearia e configure a atendente virtual. Ela consulta a agenda e apresenta opções ao cliente. Você mantém o controle da confirmação.</p>
        <b>Escolha uma conversa para testar</b>
        <div className="ak-options">{chats.map(([name],i)=><button key={name} aria-pressed={scenario===i} onClick={()=>setScenario(i)}>{name}</button>)}</div>
      </div>
      <div className="ak-chat">
        <div className="ak-line"><strong><MessageCircle size={20}/>Barbearia Central</strong><small>Simulação</small></div>
        <div key={scenario} className="ak-fade" aria-live="polite">{chats[scenario].slice(1).map((line,i)=><div className="ak-bubble" key={i}>{line}{i%2===1&&<CheckCheck size={15}/>}</div>)}</div>
      </div>
    </section>
    <section id="planos">
      <div className="ak-kicker">PLANOS</div><h2>Comece com 14 dias grátis.</h2>
      <p>Teste o plano Inicial sem cartão. Depois, escolha o plano que acompanha o tamanho da sua equipe.</p>
      <div className="ak-plans">{plans.map(([name,price,team,extra])=><article key={name}>
        <h3>{name}</h3><strong>R$ {price}</strong> / 30 dias
        <div><Check size={16}/>{team}</div><div><Check size={16}/>{extra}</div>
      </article>)}</div>
      {trial}
    </section>
    <footer>{brand}<button onClick={()=>open('login')}>Entrar no painel <ArrowRight size={15}/></button></footer>
    <dialog ref={dialog} aria-label={mode==='signup'?'Criar conta':'Entrar no painel'} onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <div className="ak-form"><button aria-label="Fechar" onClick={()=>dialog.current?.close()}><X size={20}/></button>{children}</div>
    </dialog>
  </main>
}
