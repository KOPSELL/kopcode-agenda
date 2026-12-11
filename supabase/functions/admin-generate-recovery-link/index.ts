import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': 'https://agenda.kopcode.com.br',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405)
  if (req.headers.get('origin') && req.headers.get('origin') !== 'https://agenda.kopcode.com.br')
    return json({ error: 'Origem não permitida' }, 403)
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Faça login na central administrativa.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
  const adminKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !publicKey || !adminKey) return json({ error: 'Configuração de autenticação indisponível' }, 503)

  try {
    const payload = await req.json()
    const email = String(payload?.email || '').trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return json({ error: 'Informe um e-mail válido' }, 400)

    const userClient = createClient(url, publicKey, {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: identity, error: identityError } = await userClient.auth.getUser(token)
    if (identityError || !identity.user) return json({ error: 'Sessão inválida ou expirada' }, 401)

    // A autorização, a existência do usuário e o limite de solicitações
    // são verificados e auditados no PostgreSQL; a chave secreta nunca chega ao navegador.
    const { data: allowed, error: permissionError } = await userClient.rpc(
      'kopcode_admin_authorize_recovery_link', { p_email: email }
    )
    if (permissionError || allowed !== true)
      return json({ error: permissionError?.message || 'Operação não autorizada' },
        permissionError?.code === '42501' ? 403 : 400)

    const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error: generateError } = await admin.auth.admin.generateLink({
      type: 'recovery', email,
    })
    const tokenHash = data?.properties?.hashed_token
    if (generateError || !tokenHash) return json({ error: 'Não foi possível criar o link de recuperação' }, 502)

    const link = new URL('https://agenda.kopcode.com.br/recuperar-senha')
    // Use a URL fragment: the recovery credential is not sent in HTTP requests or Referer headers.
    link.hash = new URLSearchParams({ token_hash: tokenHash, type: 'recovery' }).toString()
    return json({ link: link.toString() })
  } catch {
    return json({ error: 'Não foi possível gerar o link. Tente novamente.' }, 500)
  }
})
