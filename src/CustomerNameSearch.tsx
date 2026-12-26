import { useEffect, useId, useState } from 'react'
import { CheckCircle2, Search, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'
import { matchCustomers, normalizeName } from './agendaGridModel'
import type { BookingCustomer } from './agendaGridModel'

export function CustomerNameSearch({ name, selectedId, customers, shopId, onName, onSelect }: {
  name: string; selectedId: string; customers: BookingCustomer[]; shopId?: string
  onName: (value: string) => void; onSelect: (customer: BookingCustomer) => void
}) {
  const id = useId()
  const [focus, setFocus] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [remote, setRemote] = useState<{ query: string; rows: BookingCustomer[] }>({ query: '', rows: [] })
  const query = normalizeName(name)
  const selected = Boolean(selectedId)
  useEffect(() => {
    if (!shopId || !focus || selected || query.length < 2) return
    let active = true
    // Locally match accents immediately; query the shop's CRM as a fallback for larger customer lists.
    const timeout = window.setTimeout(async () => {
      const term = name.trim().replace(/[%_\\]/g, '').slice(0, 100)
      if (term.length < 2) return
      const { data, error } = await supabase.from('crm_customers').select('id,full_name,phone')
        .eq('barbershop_id', shopId).ilike('full_name', '%' + term + '%').order('full_name').limit(20)
      if (active && !error) setRemote({ query, rows: (data || []) as BookingCustomer[] })
    }, 220)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [name, query, shopId, focus, selected])
  const matches = matchCustomers([...customers, ...(remote.query === query ? remote.rows : [])], name)
  const expanded = focus && !selected && query.length >= 2
  const choose = (customer: BookingCustomer) => { onSelect(customer); setFocus(false); setCursor(-1) }

  return <div className="agenda-customer-search">
    <label htmlFor={id}>Nome do cliente</label>
    <div className="agenda-name-input"><Search size={18}/><input id={id} required minLength={2} maxLength={100} autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-expanded={expanded && matches.length > 0}
      aria-controls={expanded && matches.length ? id + '-results' : undefined}
      aria-activedescendant={expanded && cursor >= 0 && matches[cursor] ? id + '-option-' + cursor : undefined}
      value={name} placeholder="Digite o nome para buscar ou cadastrar"
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      onChange={e => { setCursor(-1); setFocus(true); onName(e.target.value) }}
      onKeyDown={e => {
        if (e.key === 'Escape') { setFocus(false); setCursor(-1) }
        if (!expanded || !matches.length) return
        if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(i => (i + 1) % matches.length) }
        if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(i => i <= 0 ? matches.length - 1 : i - 1) }
        if (e.key === 'Enter' && cursor >= 0 && matches[cursor]) { e.preventDefault(); choose(matches[cursor]) }
      }}/></div>
    {selected ? <small className="agenda-customer-selected"><CheckCircle2 size={14}/> Cliente cadastrado selecionado</small> : expanded && matches.length > 0 ? <div className="agenda-customer-results" role="listbox" id={id + '-results'} aria-label="Clientes cadastrados">
      {matches.map((customer, index) => <button type="button" key={customer.id} id={id + '-option-' + index} role="option" aria-selected={index === cursor} className={index === cursor ? 'is-current' : ''} onPointerDown={e => e.preventDefault()} onClick={() => choose(customer)}><UserRound size={17}/><span><strong>{customer.full_name}</strong><small>{customer.phone || 'Sem WhatsApp cadastrado'}</small></span><span className="agenda-customer-use">Usar</span></button>)}
    </div> : <small>Digite o nome para buscar clientes já cadastrados. Se for novo, continue preenchendo.</small>}
  </div>
}
