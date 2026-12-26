import { useEffect, useState, useCallback } from 'react'
import { supabase } from './lib/supabase'
import { dateShift, dayStart } from './agendaGridModel'
import type { GridAppointment } from './agendaGridModel'

const columns = 'id,client_name,client_phone,starts_at,ends_at,status,barber_id,service_id,notes,price_at_booking,payment_method,discount_amount,discount_reason'
type Snapshot = { key: string; rows: GridAppointment[]; error: string; loading: boolean }

export function useAgendaDay(shopId: string | undefined, date: string, enabled: boolean, revision: unknown, barberId?: string) {
  const key = enabled && shopId && date ? shopId + ':' + date + ':' + (barberId || 'all') : ''
  const [snapshot, setSnapshot] = useState<Snapshot>({ key: '', rows: [], error: '', loading: true })
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => { setSnapshot(current => ({...current, loading: true})); setRefresh(n => n + 1) }, [])
  useEffect(() => {
    if (!key || !shopId) return
    let active = true
    let fetching = false
    const load = async () => {
      if (fetching) return
      fetching = true
      setSnapshot(current => current.key === key && !current.error ? current : { key, rows: [], error: '', loading: true })
      try {
        const rows: GridAppointment[] = []
        // Restrict by shop and overlapping day; do not rely on the 1,000 historical rows in the dashboard.
        const pageSize = 200
        for (let offset = 0; ; offset += pageSize) {
          let query = supabase.from('appointments').select(columns).eq('barbershop_id', shopId)
            .lt('starts_at', new Date(dayStart(dateShift(date, 1))).toISOString())
            .gt('ends_at', new Date(dayStart(date)).toISOString())
          if (barberId) query = query.eq('barber_id', barberId)
          const { data, error } = await query.order('starts_at').order('id').range(offset, offset + pageSize - 1)
          if (!active) return
          if (error) throw error
          rows.push(...(data || []) as GridAppointment[])
          if (!data || data.length < pageSize) break
        }
        if (active) setSnapshot({ key, rows, error: '', loading: false })
      } catch {
        if (active) setSnapshot({ key, rows: [], error: 'Não foi possível consultar a agenda deste dia. Atualize para tentar novamente.', loading: false })
      } finally { fetching = false }
    }
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 30000)
    const onFocus = () => { if (!document.hidden) void load() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus) }
  }, [key, shopId, date, barberId, revision, refresh])
  const current = snapshot.key === key && !!key
  return { rows: current ? snapshot.rows : [], error: current ? snapshot.error : '', loading: !current || snapshot.loading, reload }
}
