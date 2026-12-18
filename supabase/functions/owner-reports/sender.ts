// Server only. The report job must resolve both records from the database.
type Owner = { shopId: string; role: string; verifiedPhone: string; reportsEnabled: boolean }
type Report = { shopId: string; text: string }

export async function sendOwnerReport(owner: Owner, report: Report) {
  if (!owner.shopId || owner.shopId !== report.shopId || owner.role !== 'owner' ||
      owner.reportsEnabled !== true || !report.text.trim()) {
    throw new Error('Relat�rio n�o autorizado')
  }
  const number = owner.verifiedPhone.replace(/^\+/, '')
  if (!/^55[1-9]\d9?\d{8}$/.test(number)) throw new Error('Telefone do propriet�rio inv�lido')
  const base = new URL(Deno.env.get('EVOLUTION_API_URL') || '')
  const key = Deno.env.get('AGENDA_REPORT_BOT_KEY')
  if (base.protocol !== 'https:' || !key) throw new Error('Configure o BOT de relat�rios')
  const response = await fetch(new URL('/message/sendText/BOT', base), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ number, text: report.text })
  })
  if (!response.ok) throw new Error('Evolution HTTP ' + response.status)
  const result = await response.json()
  if (result.error || !result.key?.id) throw new Error('Envio sem confirma��o da Evolution')
  return result.key.id
}

