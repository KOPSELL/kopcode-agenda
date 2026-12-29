export type AgendaStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show'
export type GridAppointment = {
  id: string; client_name: string; client_phone: string; starts_at: string; ends_at: string
  status: AgendaStatus; barber_id: string; service_id: string; notes?: string | null
  price_at_booking?: number | null; discount_amount?: number | null
  payment_method?: 'dinheiro' | 'credito' | 'debito' | 'pix' | 'outro' | null; discount_reason?: string | null
}
export type GridBarber = { id: string; name: string; active: boolean; photo_url?: string | null }
export type GridService = { id: string; name: string; duration_minutes: number; price: number; active: boolean }
export type GridDay = { enabled: boolean; start: string; end: string; closedDates?: string[]; breakEnabled?: boolean; breakStart?: string; breakEnd?: string }
export const statusLabel: Record<AgendaStatus, string> = {
  pending: 'Pendente', confirmed: 'Confirmado', completed: 'Concluído', cancelled: 'Cancelado', no_show: 'Não compareceu',
}
export const dateShift = (date: string, increment: number) => {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + increment)
  return d.toISOString().slice(0, 10)
}
export const dayStart = (date: string) => new Date(date + 'T00:00:00-03:00').getTime()
export const minuteLabel = (minutes: number) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
const minuteOf = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m }
export const overlaps = (a: GridAppointment, start: number, end: number) => a.status !== 'cancelled' && start < Date.parse(a.ends_at) && end > Date.parse(a.starts_at)

export type GridCell =
  | { kind: 'occupied'; bookings: GridAppointment[] }
  | { kind: 'free'; serviceId: string }
  | { kind: 'blocked'; reason: string }

export function makeAgendaGrid(date: string, config: GridDay | undefined, barbers: GridBarber[], services: GridService[], appointments: GridAppointment[], now: number) {
  const base = dayStart(date)
  const valid = appointments.filter(a => a.status !== 'cancelled')
  const columns = barbers.filter(b => b.active || valid.some(a => a.barber_id === b.id))
  const open = minuteOf(config?.start || '08:00')
  const close = minuteOf(config?.end || '18:00')
  const pauseStart = minuteOf(config?.breakStart || '12:00')
  const pauseEnd = minuteOf(config?.breakEnd || '13:30')
  const isClosed = !config?.enabled || !!config.closedDates?.includes(date) || !(open < close)
  const pause = Boolean(config?.breakEnabled && pauseStart < pauseEnd)
  const appointmentMinute = (value: string, round: (n: number) => number) => Math.max(0, Math.min(1440, round((Date.parse(value) - base) / 60000)))
  const relevant = valid.filter(a => columns.some(b => b.id === a.barber_id))
  const starts = relevant.map(a => appointmentMinute(a.starts_at, Math.floor))
  const ends = relevant.map(a => appointmentMinute(a.ends_at, Math.ceil))
  const from = isClosed ? Math.min(...starts) : Math.min(open, ...starts)
  const to = isClosed ? Math.max(...ends) : Math.max(close, ...ends)
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return { rows: [], columns, isClosed, valid, free: 0 }
  const boundaries = new Set<number>()
  const add = (m: number) => { if (Number.isFinite(m) && m >= from && m <= to) boundaries.add(m) }
  add(from); add(to); add(open); add(close)
  if (pause) { add(pauseStart); add(pauseEnd) }
  starts.forEach(add); ends.forEach(add)
  for (let m = Math.ceil(from / 30) * 30; m < to; m += 30) add(m)
  const times = [...boundaries].sort((a, b) => a - b)
  const activeServices = services.filter(s => s.active && Number.isFinite(Number(s.duration_minutes)) && Number(s.duration_minutes) > 0)
  const byBarber = new Map(columns.map(b => [b.id, valid.filter(a => a.barber_id === b.id)]))
  const rows = times.slice(0, -1).map((minute, index) => {
    const endMinute = times[index + 1]
    const start = base + minute * 60000
    const end = base + endMinute * 60000
    const cells = columns.map((barber): GridCell => {
      const bookings = byBarber.get(barber.id) || []
      const occupied = bookings.filter(a => overlaps(a, start, end))
      if (occupied.length) return { kind: 'occupied', bookings: occupied }
      if (!barber.active) return { kind: 'blocked', reason: 'Inativo' }
      if (isClosed || minute < open || minute >= close) return { kind: 'blocked', reason: 'Fechado' }
      if (pause && minute >= pauseStart && minute < pauseEnd) return { kind: 'blocked', reason: 'Intervalo' }
      if (start <= now) return { kind: 'blocked', reason: 'Passou' }
      if (!activeServices.length) return { kind: 'blocked', reason: 'Sem serviços' }
      // A vaga existe somente quando pelo menos um serviço ativo cabe por inteiro.
      const service = activeServices.find(s => {
        const finish = minute + Number(s.duration_minutes)
        return finish <= close && (!pause || finish <= pauseStart || minute >= pauseEnd)
          && !bookings.some(a => overlaps(a, start, base + finish * 60000))
      })
      return service ? { kind: 'free', serviceId: service.id } : { kind: 'blocked', reason: 'Sem tempo' }
    })
    return { minute, endMinute, cells }
  })
  return { rows, columns, isClosed, valid, free: rows.reduce((total, row) => total + row.cells.filter(c => c.kind === 'free').length, 0) }
}

export type BookingCustomer = { id: string; full_name: string; phone: string; has_account?: boolean; account_code?: string | null }
export const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim()
export const nationalPhone = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return /^55\d{10,11}$/.test(digits) ? digits.slice(2) : digits
}
export function matchCustomers(customers: BookingCustomer[], query: string, limit = 8) {
  const q = normalizeName(query)
  if (q.length < 2) return []
  const unique = [...new Map(customers.map(c => [c.id, c])).values()]
  return unique.filter(c => normalizeName(c.full_name).includes(q))
    .sort((a, b) => Number(normalizeName(b.full_name).startsWith(q)) - Number(normalizeName(a.full_name).startsWith(q)) || a.full_name.localeCompare(b.full_name, 'pt-BR'))
    .slice(0, limit)
}
