import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('subscription changes are restricted in migration', () => {
  const sql = read('supabase/migrations/202611260001_security_commercial_finance.sql')
  assert.match(sql, /security_subscription_no_update/)
  assert.match(sql, /revoke all on public\.shop_subscriptions from public, anon, authenticated/)
  assert.match(sql, /grant select on public\.shop_subscriptions to authenticated/)
})
test('checkout uses server-side guard and owner validation', () => {
  const sql = read('supabase/migrations/202611260001_security_commercial_finance.sql')
  assert.match(sql, /appointments_guard_finance/)
  assert.match(sql, /bs\.owner_id = auth\.uid\(\)/)
  assert.match(sql, /for update of a/)
  assert.match(sql, /status is distinct from 'confirmed'/)
})
test('public booking uses bounded validated inputs and pending confirmation', () => {
  const sql = read('supabase/migrations/202611260002_security_booking_crm.sql')
  assert.match(sql, /pg_advisory_xact_lock/)
  assert.match(sql, /'pending', nullif/)
  assert.match(sql, /loyalty_one_credit_per_appointment/)
  assert.match(read('src/App.tsx'), /Agendamento solicitado!/)
})
test('identity controls and defensive browser headers remain present', () => {
  const sql = read('supabase/migrations/202611260003_security_identity_permissions.sql')
  assert.match(sql, /barbers_guard_identity/)
  assert.match(sql, /security_membership_no_update/)
  const cfg = JSON.parse(read('vercel.json'))
  const headers = cfg.headers.flatMap(x => x.headers)
  assert.ok(headers.some(x => x.key === 'Content-Security-Policy' && x.value.includes("frame-ancestors 'none'")))
  assert.match(read('.gitignore'), /^\.env\.\*$/m)
})
