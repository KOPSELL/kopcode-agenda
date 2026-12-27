import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, RefreshCw, X, MessageCircle, CheckCircle2, UserRound, ArrowUpRight } from 'lucide-react'
import { dateShift, makeAgendaGrid, minuteLabel, nationalPhone, statusLabel } from './agendaGridModel'
import type { AgendaStatus, GridAppointment, GridBarber, GridDay, GridService } from './agendaGridModel'
import './agenda-grid.css'
import { AgendaFullscreenPanel } from './AgendaFullscreenPanel'

const formatTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', {hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'}).format(new Date(iso))
const formatDate = (date: string) => new Intl.DateTimeFormat('pt-BR', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'}).format(new Date(date + 'T12:00:00Z'))
const money = (value: number) => new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format(value)

export function AgendaGrid({ date, today, onDate, config, barbers, services, appointments, loading, error, onReload, onBook, onStatus, onEdit }: {
  date: string; today: string; onDate: (date: string) => void; config?: GridDay
  barbers: GridBarber[]; services: GridService[]; appointments: GridAppointment[]
  loading: boolean; error: string; onReload: () => void
  onBook: (barberId: string, time: string, serviceId: string) => void
  onStatus?: (appointment: GridAppointment, status: AgendaStatus) => void
  onEdit?: (appointment: GridAppointment) => void
}) {
  const [professional, setProfessional] = useState('')
  const [detailId, setDetailId] = useState('')
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(timer) }, [])
  const filter = barbers.some(b => b.id === professional) ? professional : ''
  const displayBarbers = useMemo(() => filter ? barbers.filter(b => b.id === filter) : barbers, [barbers, filter])
  const grid = useMemo(() => makeAgendaGrid(date, config, displayBarbers, services, appointments, now), [date, config, displayBarbers, services, appointments, now])
  const detail = appointments.find(a => a.id === detailId)
  const detailService = detail && services.find(s => s.id === detail.service_id)
  const activeAppointments = grid.valid.filter(a => grid.columns.some(b => b.id === a.barber_id))
  const completed = activeAppointments.filter(a => a.status === 'completed').length
  const changeDay = (newDate: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(newDate)) { setDetailId(''); setNow(Date.now()); onDate(newDate) } }
  useEffect(() => {
    if (!detailId) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setDetailId('') }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [detailId])
  const changeStatus = (status: AgendaStatus) => {
    if (!detail || !onStatus) return
    if (status === 'cancelled' && !window.confirm('Cancelar o agendamento de ' + detail.client_name + '?')) return
    if (status === 'no_show' && !window.confirm('Marcar como não compareceu?')) return
    onStatus(detail, status)
    setDetailId('')
  }

  return <AgendaFullscreenPanel className="panel agenda-grid-panel" label="Grade diária de agendamentos">{fullscreenToggle => <>
    <div className="agenda-grid-toolbar">
      <div className="agenda-day-heading"><span className="agenda-day-icon"><CalendarDays size={22}/></span><div><h3>{formatDate(date)}</h3><p>{date === today ? 'Hoje' : 'Agenda do dia'}</p></div></div>
      {fullscreenToggle}
      <div className="agenda-day-controls">
        <button type="button" className="btn btn-outline agenda-nav-button" aria-label="Dia anterior" onClick={() => changeDay(dateShift(date, -1))}><ChevronLeft size={18}/></button>
        <input aria-label="Escolher dia" type="date" value={date} onChange={e => changeDay(e.target.value)}/>
        <button type="button" className="btn btn-outline agenda-nav-button" aria-label="Próximo dia" onClick={() => changeDay(dateShift(date, 1))}><ChevronRight size={18}/></button>
        <button type="button" className="btn btn-outline agenda-today" onClick={() => changeDay(today)}>Hoje</button>
        <button type="button" className="btn btn-outline agenda-nav-button" aria-label="Atualizar agenda" title="Atualizar agenda" onClick={onReload}><RefreshCw size={17}/></button>
      </div>
    </div>
    {barbers.length > 1 && <label className="agenda-professional-filter">Profissional<select value={filter} onChange={e => setProfessional(e.target.value)}><option value="">Toda a equipe</option>{barbers.map(b => <option key={b.id} value={b.id}>{b.name}{b.active ? '' : ' (inativo)'}</option>)}</select></label>}
    {loading ? <div className="agenda-grid-empty" role="status"><RefreshCw size={24} className="spin"/><strong>Carregando horários...</strong></div>
      : error ? <div className="agenda-grid-empty" role="alert"><strong>{error}</strong><button type="button" className="btn btn-outline" onClick={onReload}><RefreshCw size={17}/> Tentar novamente</button></div>
      : <>
        <div className="agenda-grid-stats">
          <div><span><span className="agenda-indicator agenda-indicator-free"/> Horários livres</span><strong>{grid.free}</strong></div>
          <div><span><span className="agenda-indicator agenda-indicator-booked"/> Agendamentos</span><strong>{activeAppointments.length}</strong></div>
          <div><span><span className="agenda-indicator agenda-indicator-done"/> Concluídos</span><strong>{completed}</strong></div>
        </div>
        <div className="agenda-grid-meta"><div className="agenda-grid-legend"><span><i className="agenda-indicator agenda-indicator-free"/> Livre</span><span><i className="agenda-indicator agenda-indicator-booked"/> Confirmado</span><span><i className="agenda-indicator agenda-indicator-pending"/> Pendente</span><span><i className="agenda-indicator agenda-indicator-done"/> Concluído</span><span><i className="agenda-indicator agenda-indicator-blocked"/> Indisponível</span></div><span className="agenda-grid-guide">Toque em um horário livre para agendar.</span></div>
        {grid.isClosed && <div className="agenda-closed-message"><Clock3 size={18}/> A barbearia está fechada nesta data.{activeAppointments.length > 0 && ' Os atendimentos registrados permanecem visíveis.'}</div>}
        {!grid.columns.length || !grid.rows.length ? <div className="agenda-grid-empty"><CalendarDays size={28}/><strong>{!grid.columns.length ? 'Nenhum profissional ativo nesta seleção' : 'Sem expediente neste dia'}</strong><span>{!grid.columns.length ? 'Cadastre ou selecione um profissional ativo.' : 'Escolha outra data para consultar as vagas.'}</span></div>
          : <div className="agenda-grid-scroll" role="region" aria-label="Grade de horários por profissional" tabIndex={0}>
            <table className="agenda-grid-table">
              <thead><tr><th scope="col" className="agenda-grid-hour"><Clock3 size={14}/> Hora</th>{grid.columns.map((barber, column) => {
                const free = grid.rows.filter(r => r.cells[column].kind === 'free').length
                return <th scope="col" key={barber.id}><div className="agenda-barber-heading"><span className="agenda-barber-icon">{barber.photo_url ? <img src={barber.photo_url} alt=""/> : <UserRound size={18}/>}</span><span><strong>{barber.name}</strong><small>{barber.active ? free + (free === 1 ? ' vaga' : ' vagas') : 'Inativo'}</small></span></div></th>
              })}</tr></thead>
              <tbody>{grid.rows.map((row, rowIndex) => <tr key={row.minute}><th scope="row" className="agenda-grid-hour">{minuteLabel(row.minute)}</th>{row.cells.map((cell, column) => {
                const barber = grid.columns[column]
                if (cell.kind === 'occupied') return <td key={barber.id} className="agenda-grid-td"><div className="agenda-grid-bookings">{cell.bookings.map(a => {
                  const previous = grid.rows[rowIndex - 1]?.cells[column]
                  const continuation = previous?.kind === 'occupied' && previous.bookings.some(b => b.id === a.id)
                  const service = services.find(s => s.id === a.service_id)
                  return <button type="button" key={a.id} className={'agenda-grid-booking agenda-booking-' + a.status + (continuation ? ' agenda-booking-continuation' : '')} onClick={() => setDetailId(a.id)} aria-label={a.client_name + ', ' + statusLabel[a.status] + ', ' + formatTime(a.starts_at) + ' até ' + formatTime(a.ends_at)}>
                    <span className="agenda-booking-top"><strong>{continuation ? '↳ ' : ''}{a.client_name}</strong>{!continuation && <ArrowUpRight size={14}/>}</span>
                    {!continuation && <><span className="agenda-booking-service">{service?.name || 'Serviço'} · {formatTime(a.starts_at)}–{formatTime(a.ends_at)}</span><span className="agenda-booking-status">{statusLabel[a.status]}</span></>}
                    {continuation && <span className="agenda-booking-service">Até {formatTime(a.ends_at)}</span>}
                  </button>
                })}</div></td>
                if (cell.kind === 'free') return <td key={barber.id} className="agenda-grid-td"><button type="button" className="agenda-grid-free" aria-label={'Agendar ' + minuteLabel(row.minute) + ' com ' + barber.name} onClick={() => onBook(barber.id, minuteLabel(row.minute), cell.serviceId)}><Plus size={18}/><span>Livre</span></button></td>
                return <td key={barber.id} className="agenda-grid-td"><div className="agenda-grid-blocked"><span>—</span> {cell.reason}</div></td>
              })}</tr>)}</tbody>
            </table>
          </div>}
        {grid.columns.length > 1 && <p className="agenda-grid-hint">No celular, deslize a grade para o lado ou escolha um profissional acima.</p>}
        <p className="agenda-grid-hint">Cada horário livre indica um possível início de atendimento, conforme a duração dos serviços. Horários passados, pausas e intervalos sem tempo suficiente não podem ser reservados. Cancelados permanecem no histórico.</p>
      </>}
    {detail && <div className="completion-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDetailId('') }}>
      <section className="completion-modal agenda-detail-modal" role="dialog" aria-modal="true" aria-labelledby="agenda-detail-title">
        <div className="panel-title"><div><span className={'status-pill status-' + detail.status}>{statusLabel[detail.status]}</span><h2 id="agenda-detail-title">{detail.client_name}</h2><p>{formatTime(detail.starts_at)}–{formatTime(detail.ends_at)} · {formatDate(date)}</p></div><button autoFocus type="button" className="icon-button" aria-label="Fechar detalhes" onClick={() => setDetailId('')}><X size={20}/></button></div>
        <dl className="agenda-detail-list"><div><dt>Profissional</dt><dd>{barbers.find(b => b.id === detail.barber_id)?.name || '—'}</dd></div><div><dt>Serviço</dt><dd>{detailService?.name || '—'}</dd></div><div><dt>Valor</dt><dd>{money(Math.max(0, Number(detail.price_at_booking ?? detailService?.price ?? 0) - Number(detail.discount_amount || 0)))}</dd></div><div><dt>WhatsApp</dt><dd>{detail.client_phone ? <a href={'https://wa.me/55' + nationalPhone(detail.client_phone)} target="_blank" rel="noopener noreferrer"><MessageCircle size={15}/> {detail.client_phone}</a> : 'Não informado'}</dd></div>{detail.notes && <div className="agenda-detail-notes"><dt>Observações</dt><dd>{detail.notes}</dd></div>}</dl>
        {(detail.status === 'pending' || detail.status === 'confirmed') && onStatus && <div className="agenda-detail-actions">
          {detail.status === 'pending' && <button className="btn btn-outline" type="button" onClick={() => changeStatus('confirmed')}><CheckCircle2 size={16}/> Confirmar</button>}
          <button className="btn btn-primary" type="button" onClick={() => changeStatus('completed')}><CheckCircle2 size={17}/> Concluir / cobrar</button>
          <button className="btn btn-outline" type="button" onClick={() => changeStatus('no_show')}>Não compareceu</button>
          <button className="btn btn-outline agenda-cancel" type="button" onClick={() => changeStatus('cancelled')}>Cancelar agendamento</button>
        </div>}
        {(detail.status === 'pending' || detail.status === 'confirmed') && onEdit && <button className="btn btn-primary" type="button" onClick={() => { setDetailId(''); onEdit(detail) }}>Editar agendamento</button>}
      </section>
    </div>}
  </>}</AgendaFullscreenPanel>
}
