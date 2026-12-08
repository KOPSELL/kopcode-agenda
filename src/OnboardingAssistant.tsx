import { useEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeft, ArrowRight, Bell, CalendarCheck, Check, CheckCircle2,
  ChevronDown, ChevronUp, Clock3, Copy, ExternalLink, HelpCircle, LayoutDashboard,
  Link2, MessageCircle, Package, Scissors, Settings, ShieldCheck, Sparkles,
  Store, Users, Wallet, X, MousePointerClick
} from 'lucide-react'
import './OnboardingAssistant.css'

export type OnboardingTab = 'overview' | 'appointments' | 'crm' | 'barbers' | 'services' |
  'products' | 'accounting' | 'plan' | 'whatsapp-ai' | 'notifications' | 'settings'

type GuideStep = {
  tab: OnboardingTab
  icon: LucideIcon
  eyebrow: string
  title: string
  description: string
  actions: string[]
  hint: string
}

const guideSteps: GuideStep[] = [
  {
    tab: 'overview', icon: LayoutDashboard, eyebrow: 'CONHEÇA SEU PAINEL',
    title: 'Tudo sobre sua barbearia em um só lugar',
    description: 'Esta é a sua central de comando. Os números são atualizados conforme sua equipe recebe e conclui atendimentos.',
    actions: ['Veja os agendamentos do dia e quantos profissionais estão ativos.', 'Acompanhe serviços cadastrados e faturamento dos atendimentos concluídos.', 'Use o menu lateral para acessar cada área do sistema.'],
    hint: 'Dica: no celular, toque no ícone de menu no alto da tela para navegar.'
  },
  {
    tab: 'products', icon: Package, eyebrow: 'ORGANIZE SUAS VENDAS',
    title: 'Cadastre produtos e controle o estoque',
    description: 'Venda pomadas, shampoos, bebidas e outros produtos sem perder o controle do que entra e sai.',
    actions: ['Em “Nova categoria”, cadastre um grupo como Pomadas ou Bebidas.', 'Em “Cadastrar produto”, informe nome, categoria, preço de venda, custo e quantidade em estoque.', 'Use o registro de vendas para dar baixa no estoque e acompanhar os produtos com poucas unidades.'],
    hint: 'Exemplo: Pomada modeladora • R$ 35,00 • 10 unidades em estoque.'
  },
  {
    tab: 'barbers', icon: Users, eyebrow: 'MONTE SUA EQUIPE',
    title: 'Cadastre os profissionais da barbearia',
    description: 'Cada profissional ativo aparece como opção de escolha para seus clientes na agenda pública.',
    actions: ['Digite o nome do profissional e, se desejar, a comissão em porcentagem.', 'Clique em “Adicionar” e depois personalize a foto do profissional.', 'Você também pode criar o acesso individual para ele acompanhar sua própria agenda e receber notificações.'],
    hint: 'A quantidade de profissionais disponíveis depende do plano contratado.'
  },
  {
    tab: 'settings', icon: Store, eyebrow: 'SUA MARCA, DO SEU JEITO',
    title: 'Personalize sua barbearia',
    description: 'Deixe sua página com a identidade do seu negócio antes de divulgar o link aos clientes.',
    actions: ['Edite o nome, a descrição, o endereço e o WhatsApp de contato.', 'Escolha a cor da marca e envie a logo e a foto de capa pelo celular ou computador.', 'Confira o endereço do link e clique em “Salvar configurações” para publicar as mudanças.'],
    hint: 'O link é exclusivo da sua barbearia. Se alterar o endereço, compartilhe o novo link.'
  },
  {
    tab: 'services', icon: Scissors, eyebrow: 'PREPARE A AGENDA',
    title: 'Cadastre os serviços e os preços',
    description: 'Seus clientes só conseguem reservar horários quando existem profissionais e serviços ativos.',
    actions: ['Em “Adicionar serviço”, informe um nome como Corte, Barba ou Corte + Barba.', 'Defina o valor e a duração real do atendimento.', 'Cadastre o serviço, adicione uma foto se desejar e mantenha ativo o que pode ser reservado.'],
    hint: 'Exemplo: Corte tradicional • R$ 35,00 • 30 minutos.'
  },
  {
    tab: 'appointments', icon: CalendarCheck, eyebrow: 'SEUS HORÁRIOS',
    title: 'Acompanhe os agendamentos',
    description: 'Aqui você enxerga os atendimentos da equipe e mantém os horários organizados ao longo do dia.',
    actions: ['Escolha uma data para consultar os clientes agendados.', 'Acompanhe os atendimentos pendentes, confirmados, concluídos ou cancelados.', 'Ao concluir um atendimento, registre o pagamento para alimentar os relatórios de faturamento.'],
    hint: 'Profissionais com acesso próprio podem cadastrar e editar agendamentos da própria agenda.'
  },
  {
    tab: 'crm', icon: Users, eyebrow: 'CUIDE DOS SEUS CLIENTES',
    title: 'Clientes, histórico e fidelidade',
    description: 'Use as informações de atendimentos para conhecer melhor quem frequenta sua barbearia.',
    actions: ['Consulte os clientes identificados pelos agendamentos.', 'Acompanhe histórico, frequência, visitas e faltas registradas.', 'Veja os pontos de fidelidade disponíveis e use os dados para melhorar o relacionamento.'],
    hint: 'As informações ficam vinculadas à sua barbearia, separadas das outras contas.'
  },
  {
    tab: 'accounting', icon: Wallet, eyebrow: 'CONTROLE DOS RESULTADOS',
    title: 'Entenda o financeiro da barbearia',
    description: 'Acompanhe o que sua equipe realmente faturou e veja os relatórios por período.',
    actions: ['Selecione o mês que deseja analisar.', 'Consulte as receitas de atendimentos concluídos e as vendas de produtos.', 'Nos planos que incluem gestão financeira, acompanhe comissões, despesas, custos e resultado.'],
    hint: 'Conclua os atendimentos e registre as vendas para manter os números atualizados.'
  },
  {
    tab: 'whatsapp-ai', icon: MessageCircle, eyebrow: 'ATENDIMENTO AUTOMATIZADO',
    title: 'Conecte seu WhatsApp à IA',
    description: 'Vincule o WhatsApp da barbearia à atendente virtual, usando a área exclusiva de conexão.',
    actions: ['Abra “IA WhatsApp” e selecione QR Code ou Código pelo número.', 'No celular principal, entre em WhatsApp → Aparelhos conectados e autorize o vínculo.', 'Volte ao sistema e clique em “Verificar conexão” para confirmar que a sessão está ativa.'],
    hint: 'A conexão da IA é diferente das notificações de agendamentos no celular. O QR Code é uma alternativa caso o pareamento por código falhe.'
  },
  {
    tab: 'notifications', icon: Bell, eyebrow: 'NÃO PERCA AGENDAMENTOS',
    title: 'Ative os avisos no seu celular',
    description: 'Instale o AgendaKopcode como aplicativo e ative alertas no aparelho que vai receber os agendamentos.',
    actions: ['Selecione iPhone ou Android no tutorial ilustrado dessa página.', 'Instale o site na Tela de Início seguindo o passo a passo.', 'Abra o aplicativo instalado, toque em “Ativar notificações” e permita os avisos.'],
    hint: 'Cada barbeiro deve ativar as notificações no próprio celular, usando seu acesso.'
  },
  {
    tab: 'plan', icon: Sparkles, eyebrow: 'ESCOLHA OS RECURSOS',
    title: 'Conheça os planos da Kopcode',
    description: 'Entenda os recursos e limites de cada plano antes de decidir qual combina mais com sua equipe.',
    actions: ['Confira o período de teste e o status do seu plano atual.', 'Compare os recursos dos planos Inicial, Intermediário e Premium.', 'Quando desejar contratar, escolha um plano e siga para o pagamento seguro pelo Mercado Pago.'],
    hint: 'A liberação do plano depende da confirmação do pagamento pelo sistema.'
  },
  {
    tab: 'settings', icon: Link2, eyebrow: 'PRONTO PARA DIVULGAR',
    title: 'Seu link de agendamento está pronto!',
    description: 'Este é o endereço que você vai enviar aos clientes. Eles podem escolher serviço, profissional, dia e horário disponíveis.',
    actions: ['Copie o link abaixo e coloque na bio do Instagram.', 'Envie o endereço nos grupos e conversas de WhatsApp.', 'Abra a página pública para conferir a aparência e os serviços antes de divulgar.'],
    hint: 'Importante: para receber agendamentos, mantenha pelo menos um profissional e um serviço ativos.'
  }
]

const storageKey = (shopId: string, userId: string) => 'agenda-kopcode-guide-v1:' + shopId + ':' + userId

type Props = {
  shopId: string
  shopName: string
  shopSlug: string
  userId: string
  currentTab: OnboardingTab
  onNavigate: (tab: OnboardingTab) => void
  reopenToken: number
  barberCount: number
  serviceCount: number
  productCount: number
}

export default function OnboardingAssistant({
  shopId, shopName, shopSlug, userId, currentTab, onNavigate, reopenToken,
  barberCount, serviceCount, productCount
}: Props) {
  const [phase, setPhase] = useState<'hidden' | 'welcome' | 'tour'>('hidden')
  const [index, setIndex] = useState(0)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [actionIndex, setActionIndex] = useState(0)
  const [minimized, setMinimized] = useState(false)
  const previousOpenToken = useRef(reopenToken)
  const welcomeButtonRef = useRef<HTMLButtonElement>(null)
  const tourTitleRef = useRef<HTMLHeadingElement>(null)
  const publicLink = window.location.origin + '/b/' + shopSlug
  const step = guideSteps[index]
  const StepIcon = step.icon

  const remember = (status: 'skipped' | 'in_progress' | 'completed', stepIndex: number, instructionIndex = 0) => {
    try {
      window.localStorage.setItem(storageKey(shopId, userId), JSON.stringify({ status, step: stepIndex, instruction: instructionIndex }))
    } catch { /* Guia ainda funciona sem armazenamento local. */ }
  }

  useEffect(() => {
    let saved: { status?: string, step?: number, instruction?: number } | null = null
    try {
      saved = JSON.parse(window.localStorage.getItem(storageKey(shopId, userId)) || 'null')
    } catch { /* Primeiro acesso no dispositivo. */ }
    const savedIndex = typeof saved?.step === 'number' ? Math.min(guideSteps.length - 1, Math.max(0, Math.floor(saved.step))) : 0
    setIndex(savedIndex)
    setActionIndex(typeof saved?.instruction === 'number' ? Math.min(guideSteps[savedIndex].actions.length - 1, Math.max(0, Math.floor(saved.instruction))) : 0)
    setMinimized(saved?.status === 'in_progress')
    setCopied(false)
    setCopyError(false)
    setPhase(saved?.status === 'in_progress' ? 'tour' : saved?.status === 'completed' || saved?.status === 'skipped' ? 'hidden' : 'welcome')
  }, [shopId, userId])

  useEffect(() => {
    if (previousOpenToken.current === reopenToken) return
    previousOpenToken.current = reopenToken
    setIndex(0)
    setActionIndex(0)
    setMinimized(false)
    setCopied(false)
    setCopyError(false)
    setPhase('welcome')
  }, [reopenToken])

  useEffect(() => {
    if (phase === 'welcome') {
      welcomeButtonRef.current?.focus()
      return
    }
    if (phase !== 'tour') return
    const nextTab = guideSteps[index].tab
    if (currentTab !== nextTab) onNavigate(nextTab)
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(
        index === guideSteps.length - 1
          ? '.content-section .settings-share'
          : '.dashboard-area .content-section .page-intro, .dashboard-area .content-section .welcome-row'
      )
      target?.classList.add('ak-guide-highlight')
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      tourTitleRef.current?.focus({ preventScroll: true })
    }, 140)
    return () => {
      window.clearTimeout(timer)
      document.querySelectorAll('.ak-guide-highlight').forEach(el => el.classList.remove('ak-guide-highlight'))
    }
  }, [phase, index])

  useEffect(() => {
    if (phase === 'hidden') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (phase === 'welcome') {
        remember('skipped', 0)
      } else {
        remember('in_progress', index, actionIndex)
      }
      setPhase('hidden')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, index, actionIndex, shopId, userId])

  const start = () => {
    remember('in_progress', 0)
    setIndex(0)
    setActionIndex(0)
    setMinimized(false)
    setCopied(false)
    setCopyError(false)
    setPhase('tour')
    onNavigate(guideSteps[0].tab)
  }

  const skip = () => {
    remember('skipped', index, actionIndex)
    setPhase('hidden')
  }

  const pause = () => {
    remember('in_progress', index, actionIndex)
    setPhase('hidden')
  }

  const moveTo = (nextIndex: number) => {
    const safeIndex = Math.min(guideSteps.length - 1, Math.max(0, nextIndex))
    remember('in_progress', safeIndex)
    setIndex(safeIndex)
    setActionIndex(0)
    setMinimized(false)
    setCopied(false)
    setCopyError(false)
    onNavigate(guideSteps[safeIndex].tab)
  }

  const finish = () => {
    remember('completed', guideSteps.length - 1)
    setPhase('hidden')
    onNavigate('settings')
  }

  const changeInstruction = (next: number) => {
    const safe = Math.min(step.actions.length - 1, Math.max(0, next))
    setActionIndex(safe)
    remember('in_progress', index, safe)
  }

  const goBack = () => {
    if (actionIndex > 0) {
      changeInstruction(actionIndex - 1)
      return
    }
    if (index > 0) {
      const previous = index - 1
      const lastInstruction = guideSteps[previous].actions.length - 1
      setIndex(previous)
      setActionIndex(lastInstruction)
      remember('in_progress', previous, lastInstruction)
      onNavigate(guideSteps[previous].tab)
    }
  }

  const goNext = () => {
    if (actionIndex < step.actions.length - 1) {
      changeInstruction(actionIndex + 1)
    } else if (index === guideSteps.length - 1) {
      finish()
    } else {
      moveTo(index + 1)
    }
  }

  const showInPanel = () => {
    // Libera a tela para a pessoa realmente testar a função enquanto aprende.
    setMinimized(true)
    onNavigate(step.tab)
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(
        index === guideSteps.length - 1
          ? '.dashboard-area .settings-share'
          : '.dashboard-area .content-section .page-intro, .dashboard-area .content-section .welcome-row'
      )
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      target?.classList.add('ak-guide-highlight')
    }, 180)
  }

  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(publicLink)
      setCopied(true)
      setCopyError(false)
    } catch {
      setCopyError(true)
      setCopied(false)
    }
  }

  if (phase === 'hidden') return null

  if (phase === 'welcome') return (
    <div className="ak-guide-welcome-overlay">
      <section className="ak-guide-welcome" role="dialog" aria-modal="false" aria-labelledby="ak-guide-welcome-title" aria-describedby="ak-guide-welcome-description">
        <button className="ak-guide-close" type="button" onClick={skip} aria-label="Não preciso de tutorial"><X size={19} /></button>
        <div className="ak-guide-welcome-intro">
          <div className="ak-guide-sparks"><span className="ak-guide-brand-mark"><Scissors size={25} /></span><span className="ak-guide-robot"><Sparkles size={20} /></span></div>
          <span className="ak-guide-kicker"><span className="ak-guide-pulse" /> SEU PRIMEIRO ACESSO</span>
          <h2 id="ak-guide-welcome-title">Sua barbearia começa <em>aqui.</em></h2>
          <p id="ak-guide-welcome-description" className="ak-guide-welcome-speech">Olá! Sou o <strong>assistente da Kopcode</strong> e vou te ajudar a configurar sua barbearia, começar a receber seus agendamentos e manter tudo em ordem.</p>
          <p className="ak-guide-welcome-support">Vou te mostrar o sistema por dentro, passo a passo. Você pode voltar, pausar ou pular o guia quando quiser.</p>
          <div className="ak-guide-welcome-actions">
            <button ref={welcomeButtonRef} type="button" className="ak-guide-primary" onClick={start}>Ver o tutorial <ArrowRight size={18} /></button>
            <button type="button" className="ak-guide-secondary" onClick={skip}>Não preciso de tutorial</button>
          </div>
          <div className="ak-guide-trust"><ShieldCheck size={15} /> O guia não altera seus dados nem faz cadastros sozinho.</div>
        </div>
        <aside className="ak-guide-welcome-preview" aria-label="O que você vai aprender">
          <div className="ak-guide-preview-top"><span><Sparkles size={15}/> ASSISTENTE KOPCODE</span><span>{guideSteps.length} ETAPAS</span></div>
          <div className="ak-guide-preview-heading"><span className="ak-guide-preview-icon"><Store size={23}/></span><div><small>Seu espaço de trabalho</small><strong>{shopName}</strong></div><CheckCircle2 size={20}/></div>
          <div className="ak-guide-preview-label">VAMOS ORGANIZAR JUNTOS</div>
          <div className="ak-guide-preview-list">
            <div><span><Package size={17}/></span><div><strong>Produtos e estoque</strong><small>Cadastre e gerencie seus itens</small></div><Check size={15}/></div>
            <div><span><Users size={17}/></span><div><strong>Profissionais e serviços</strong><small>Prepare a equipe e os horários</small></div><Check size={15}/></div>
            <div><span><Settings size={17}/></span><div><strong>Sua identidade</strong><small>Logo, capa, cores e contato</small></div><Check size={15}/></div>
            <div><span><MessageCircle size={17}/></span><div><strong>WhatsApp e notificações</strong><small>Conecte e acompanhe os avisos</small></div><Check size={15}/></div>
            <div><span><Link2 size={17}/></span><div><strong>Seu link de agendamento</strong><small>Pronto para divulgar aos clientes</small></div><Check size={15}/></div>
          </div>
          <div className="ak-guide-preview-stats"><div><strong>{barberCount}</strong><small>Profissionais</small></div><div><strong>{serviceCount}</strong><small>Serviços</small></div><div><strong>{productCount}</strong><small>Produtos</small></div></div>
        </aside>
      </section>
    </div>
  )

  if (minimized) return (
    <aside className="ak-guide-mini" role="complementary" aria-label="Assistente Kopcode minimizado">
      <div className="ak-guide-mini-symbol"><Sparkles size={19} /></div>
      <div className="ak-guide-mini-description">
        <span>GUIA • {index + 1}/{guideSteps.length} • INSTRUÇÃO {actionIndex + 1}/{step.actions.length}</span>
        <strong>{step.title}</strong>
      </div>
      <button type="button" className="ak-guide-mini-open" onClick={() => setMinimized(false)}>Continuar <ChevronUp size={15} /></button>
      <button type="button" className="ak-guide-mini-close" onClick={pause} aria-label="Pausar e fechar tutorial"><X size={17} /></button>
    </aside>
  )

  return (
    <aside className="ak-guide-tour" role="complementary" aria-label="Assistente Kopcode: guia do sistema">
      <div className="ak-guide-tour-accent" />
      <div className="ak-guide-tour-head">
        <div className="ak-guide-avatar"><Sparkles size={19}/></div>
        <div><span>ASSISTENTE KOPCODE</span><strong>Aprenda praticando, passo a passo</strong></div>
        <button type="button" className="ak-guide-tour-minimize" aria-label="Minimizar guia para usar o sistema" title="Minimizar" onClick={() => setMinimized(true)}><ChevronDown size={19}/></button>
        <button type="button" className="ak-guide-tour-close" aria-label="Pausar tutorial" title="Pausar tutorial" onClick={pause}><X size={19}/></button>
      </div>
      <div className="ak-guide-progress-head"><span>Etapa {index + 1} de {guideSteps.length}</span><span>Instrução {actionIndex + 1} de {step.actions.length}</span></div>
      <div className="ak-guide-progress-bar" role="progressbar" aria-label="Progresso do tutorial" aria-valuenow={index * 3 + actionIndex + 1} aria-valuemin={0} aria-valuemax={guideSteps.reduce((total, guideStep) => total + guideStep.actions.length, 0)}><span style={{ width: ((index + (actionIndex + 1) / step.actions.length) / guideSteps.length * 100) + '%' }} /></div>
      <div className="ak-guide-tour-body">
        <div className="ak-guide-step-type"><span className="ak-guide-step-icon"><StepIcon size={22}/></span><div><small>{step.eyebrow}</small><span><Store size={12}/> {step.tab === 'overview' ? 'Visão geral' : step.tab === 'settings' && index === guideSteps.length - 1 ? 'Link de agendamento' : 'Painel da barbearia'}</span></div></div>
        <h2 id="ak-guide-step-title" ref={tourTitleRef} tabIndex={-1}>{step.title}</h2>
        <p className="ak-guide-step-description">{step.description}</p>
        <div className="ak-guide-lesson" aria-live="polite" aria-atomic="true">
          <div className="ak-guide-lesson-label"><span>FAÇA AGORA</span><span>{actionIndex + 1} / {step.actions.length}</span></div>
          <p><span className="ak-guide-lesson-number">{actionIndex + 1}</span>{step.actions[actionIndex]}</p>
        </div>
        <div className="ak-guide-lesson-dots" role="group" aria-label="Instruções desta etapa">
          {step.actions.map((_, i) => <button key={i} type="button" aria-label={'Ver instrução ' + (i + 1)} aria-current={i === actionIndex ? 'step' : undefined} className={i === actionIndex ? 'active' : ''} onClick={() => changeInstruction(i)} />)}
        </div>
        <button type="button" className="ak-guide-show-panel" onClick={showInPanel}><MousePointerClick size={16}/> Ver no sistema <span>Minimiza o guia</span><ArrowRight size={15}/></button>
        {index === guideSteps.length - 1 && <div className="ak-guide-public-link"><label htmlFor="ak-guide-public-input">LINK DA SUA BARBEARIA</label><div><input id="ak-guide-public-input" value={publicLink} readOnly onFocus={event => event.currentTarget.select()} /><button type="button" onClick={() => void copyPublicLink()} title="Copiar link">{copied ? <Check size={17}/> : <Copy size={17}/>}</button></div><div className="ak-guide-public-actions"><button type="button" onClick={() => void copyPublicLink()}>{copied ? 'Link copiado!' : 'Copiar link'} <Copy size={14}/></button><a href={publicLink} target="_blank" rel="noopener noreferrer">Ver página <ExternalLink size={14}/></a><a href={'https://wa.me/?text=' + encodeURIComponent('Agende seu horário na ' + shopName + ': ' + publicLink)} target="_blank" rel="noopener noreferrer">WhatsApp <MessageCircle size={14}/></a></div>{copyError && <small>Não foi possível copiar automaticamente. Selecione o endereço acima e copie.</small>}</div>}
        <details className="ak-guide-tip"><summary><HelpCircle size={15}/> Uma dica para você <ChevronDown size={15}/></summary><p>{step.hint}</p></details>
      </div>
      <div className="ak-guide-footer">
        <div className="ak-guide-footer-buttons">
          <button className="ak-guide-back" type="button" disabled={index === 0 && actionIndex === 0} onClick={goBack}><ArrowLeft size={17}/> Voltar</button>
          <button className="ak-guide-next" type="button" onClick={goNext}>{index === guideSteps.length - 1 && actionIndex === step.actions.length - 1 ? 'Concluir' : actionIndex === step.actions.length - 1 ? 'Próxima área' : 'Próxima dica'} {index === guideSteps.length - 1 && actionIndex === step.actions.length - 1 ? <CheckCircle2 size={17}/> : <ArrowRight size={17}/>}</button>
        </div>
        <button className="ak-guide-skip" type="button" onClick={skip}>Encerrar tutorial</button>
        <span className="ak-guide-footer-meta"><Clock3 size={12}/> Pode minimizar e continuar aprendendo enquanto usa a página.</span>
      </div>
    </aside>
  )
}
