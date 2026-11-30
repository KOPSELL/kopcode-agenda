import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
})
const clean = (value: unknown, max = 100) =>
  String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max)

const normalizeBrazilianPhone = (value: unknown): string | null => {
  let digits = String(value ?? '').replace(/\D/g, '')
  // Some booking forms save DDD + local number, others save 55 + DDD + local.
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2)
  }
  // Brazilian DDD (2 digits) and 8/9-digit local number.
  if (!/^[1-9][0-9][0-9]{8,9}$/.test(digits)) return null
  return '55' + digits
}

const dateTime = (value: string, timezone: string) => {
  let tz = timezone || 'America/Sao_Paulo'
  try { new Intl.DateTimeFormat('pt-BR', {timeZone:tz}).format(new Date()) }
  catch { tz = 'America/Sao_Paulo' }
  const d = new Date(value)
  return {
    date: new Intl.DateTimeFormat('pt-BR', {timeZone:tz,day:'2-digit',month:'2-digit',year:'numeric'}).format(d),
    time: new Intl.DateTimeFormat('pt-BR', {timeZone:tz,hour:'2-digit',minute:'2-digit',hour12:false}).format(d),
  }
}

type Job = {
  appointment_id: string
  starts_at: string
  shop_id: string
  shop_name: string
  shop_slug: string
  timezone: string
  instance: string
  client_name: string
  phone: string
  barber_name: string
  service_name: string
  address?: string | null
  booking_status?: string
}

const locationInfo = (address: unknown) => {
  const location = clean(address, 180)
  if (!location) return ''
  const map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(location)
  return '\n📍 Endereço: ' + location + '\n🗺️ Ver endereço no mapa: ' + map
}

const buildMessage = (job: Job, kind: 'booking' | 'reminder') => {
  const first = clean(job.client_name).split(' ')[0] || 'cliente'
  const shop = clean(job.shop_name) || 'nossa barbearia'
  const service = clean(job.service_name) || 'serviço'
  const barber = clean(job.barber_name) || 'profissional'
  const dt = dateTime(job.starts_at, job.timezone)
  const link = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(job.shop_slug || ''))
    ? 'https://agenda.kopcode.com.br/b/' + encodeURIComponent(job.shop_slug)
    : ''
  const details = '\n\n✂️ Serviço: ' + service +
    '\n👤 Profissional: ' + barber +
    '\n📅 Data: ' + dt.date +
    '\n⏰ Horário: ' + dt.time
  const place = locationInfo(job.address)
  if (kind === 'booking') {
    const greeting = job.booking_status === 'confirmed'
      ? 'Obrigado por escolher a *' + shop + '*! 💈 Seu agendamento está confirmado.'
      : 'Obrigado por escolher a *' + shop + '*! 💈 Recebemos seu pedido de agendamento. A equipe ainda confirmará a reserva.'
    return 'Olá, ' + first + '! 👋\n\n' + greeting + details + place +
      (link ? '\n\n📲 Acompanhe sua reserva:\n' + link : '') +
      '\n\nAgradecemos a preferência!'
  }
  return 'Olá, ' + first + '! 💈\n\nPassando para lembrar do seu horário na *' +
    shop + '*.' + details + place +
    (link ? '\n\nSe precisar conferir sua reserva:\n' + link : '') +
    '\n\nTe esperamos!'
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({error:'Method not allowed'},405)
  const url = Deno.env.get('SUPABASE_URL') || ''
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const evo = (Deno.env.get('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
  const api = Deno.env.get('EVOLUTION_API_KEY') || ''
  if (!url || !key || !evo || !api) return json({error:'Server integration not configured'},503)

  const token = req.headers.get('x-agenda-cron-token') || ''
  if (token.length < 25) return json({error:'Unauthorized'},401)
  const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const auth = await db.rpc('agenda_reminder_is_authorized',{p_token:token})
  if (auth.error || auth.data !== true) return json({error:'Unauthorized'},401)

  const body = await req.json().catch(() => ({})) as {dry_run?:boolean; diagnostic?:boolean; appointment_id?:string}
  if (body.dry_run === true) return json({ok:true,authorized:true,dry_run:true,features:['new-booking-thanks','appointment-reminder']})

  // Read-only delivery diagnosis, guarded by the same server-only cron token.
  // Never return full numbers, message bodies, Evolution credentials or WhatsApp JIDs.
  if (body.diagnostic === true) {
    const appointmentId = String(body.appointment_id || '')
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(appointmentId))
      return json({error:'Invalid appointment ID'},400)
    const {data:a,error:aError} = await db.from('appointments')
      .select('id,barbershop_id,client_phone,created_at')
      .eq('id',appointmentId).maybeSingle()
    if (aError || !a) return json({error:'Appointment not found'},404)
    const {data:conn} = await db.from('whatsapp_connections')
      .select('instance_name,active').eq('barbershop_id',a.barbershop_id).maybeSingle()
    const number = normalizeBrazilianPhone(a.client_phone)
    if (!conn?.instance_name || !number) return json({
      ok:true,appointment_id:a.id,has_connection:Boolean(conn),valid_phone:Boolean(number)})
    const instance=encodeURIComponent(conn.instance_name)
    const headers={apikey:api,'Content-Type':'application/json'}
    const [stateResp,lookupResp,historyResp]=await Promise.all([
      fetch(evo+'/instance/connectionState/'+instance,{headers,signal:AbortSignal.timeout(7000)}),
      fetch(evo+'/instance/fetchInstances?instanceName='+instance,{headers,signal:AbortSignal.timeout(7000)}),
      fetch(evo+'/chat/findMessages/'+instance,{method:'POST',headers,
        body:JSON.stringify({where:{key:{remoteJid:number+'@s.whatsapp.net'}},page:1,limit:20}),
        signal:AbortSignal.timeout(12000)})
    ])
    const [state,found,history]=await Promise.all([
      stateResp.json().catch(()=>({})),
      lookupResp.json().catch(()=>({})),
      historyResp.json().catch(()=>({}))
    ])
    const items=Array.isArray(found)?found:(Array.isArray(found?.instances)?found.instances:[])
    const inst=items.find((x:any)=>
      [x?.instance?.instanceName,x?.instanceName,x?.name].includes(conn.instance_name))
    const owner=String(inst?.instance?.ownerJid||inst?.ownerJid||inst?.instance?.owner||inst?.owner||'')
      .split('@')[0].split(':')[0].replace(/\D/g,'')
    const phoneSuffix=number.slice(-4), ownerSuffix=owner.slice(-4)
    const records=Array.isArray(history)?history:
      Array.isArray(history?.messages?.records)?history.messages.records:
      Array.isArray(history?.records)?history.records:[]
    const sentRecords=records.filter((m:any)=>
      m?.key?.fromMe===true && String(m?.key?.remoteJid||'').startsWith(number+'@'))
      .slice(0,12)
    return json({
      ok:true,appointment_id:a.id,
      recipient_ends:phoneSuffix,
      owner_ends:ownerSuffix||null,
      recipient_is_connected_number:ownerSuffix ? ownerSuffix===phoneSuffix : null,
      state:state?.instance?.state||state?.state||'unknown',
      connection_active:conn.active,
      instance_info_ok:lookupResp.ok,
      history_http_status:historyResp.status,
      matching_outgoing_messages:sentRecords.length,
      delivery_states:sentRecords.map((m:any)=>({
        status:String(m?.status||'unknown').slice(0,40),
        updates:Array.isArray(m?.MessageUpdate)
          ? m.MessageUpdate.map((u:any)=>String(u?.status||'').slice(0,40)).slice(-5):[],
        timestamp:String(m?.messageTimestamp||'').slice(0,20)
      }))
    })
  }

  const send = async (job: Job,kind:'booking'|'reminder') => {
    const phone = normalizeBrazilianPhone(job.phone)
    if (!phone) throw new Error('Invalid Brazilian customer phone')
    if (!/^ak-[a-f0-9]{20}$/.test(String(job.instance || ''))) throw new Error('Invalid shop instance')
    const headers = {apikey:api,'Content-Type':'application/json'}
    const instance = encodeURIComponent(job.instance)
    const stateRes = await fetch(evo+'/instance/connectionState/'+instance,
      {headers,signal:AbortSignal.timeout(7000)})
    const state = await stateRes.json().catch(() => ({}))
    if (!stateRes.ok || (state?.instance?.state || state?.state) !== 'open')
      throw new Error('WhatsApp disconnected')
    const response = await fetch(evo+'/message/sendText/'+instance,{
      method:'POST',headers,
      body:JSON.stringify({number:phone,text:buildMessage(job,kind)}),
      signal:AbortSignal.timeout(12000)
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || payload?.error) throw new Error('Evolution sendText HTTP '+response.status)
  }

  const processJobs = async (kind: 'booking' | 'reminder') => {
    const claimed = await db.rpc(kind === 'booking' ? 'agenda_booking_claim_due' : 'agenda_reminder_claim_due',
      {p_limit:4})
    if (claimed.error) {
      console.error('Unable to claim '+kind+' notifications', claimed.error.message)
      return {claimed:0,sent:0,failed:0,error:'claim_failed'}
    }
    const jobs=(Array.isArray(claimed.data)?claimed.data:[]) as Job[]
    let sent=0,failed=0
    for (const job of jobs) {
      let success=false,reason='Unknown sending error'
      try {
        await send(job,kind)
        success=true;sent++
      } catch (err) {
        reason=err instanceof Error?clean(err.message,150):'Unexpected send failure'
        failed++
        console.error('WhatsApp '+kind+' notification failed',reason)
      }
      const endRpc=kind==='booking'?'agenda_booking_finish':'agenda_reminder_finish'
      const finishArgs=kind==='booking'
        ? {p_appointment_id:job.appointment_id,p_success:success,p_error:success?null:reason}
        : {p_appointment_id:job.appointment_id,p_starts_at:job.starts_at,
           p_success:success,p_error:success?null:reason}
      const finished=await db.rpc(endRpc,finishArgs)
      if (finished.error) console.error('Unable to finalize '+kind+' dispatch')
    }
    return {claimed:jobs.length,sent,failed}
  }

  // Each queue runs independently; a failure in one never blocks the other.
  const [booking,reminder]=await Promise.all([
    processJobs('booking'),processJobs('reminder')
  ])
  return json({ok:!booking.error&&!reminder.error,booking,reminder})
})
