import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const allowedOrigin = "https://agenda.kopcode.com.br";
const cors = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const result = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status,headers:cors});
const prices = {
  inicio: {title:"Inicial",cents:3990},
  premium: {title:"Intermediário",cents:4990},
  definitivo: {title:"Premium",cents:5990},
} as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const verifyPayment = async (
  db: ReturnType<typeof createClient>, token:string, order:any, paymentId:string
) => {
  if (!/^\d{1,24}$/.test(paymentId)) return {credited:false,reason:"invalid_payment_id"};
  const r=await fetch("https://api.mercadopago.com/v1/payments/"+encodeURIComponent(paymentId),{
    headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(12000)
  });
  if (!r.ok) return {credited:false,reason:"payment_not_found"};
  const payment=await r.json();
  if (payment.status!=="approved") return {credited:false,reason:"not_approved",status:payment.status};
  if (String(payment.external_reference)!==String(order.id)
    || payment.currency_id!=="BRL"
    || Math.round(Number(payment.transaction_amount)*100)!==Number(order.amount_cents)
    || payment.live_mode!==true) return {credited:false,reason:"payment_mismatch"};
  const {data,error}=await db.rpc("agenda_mp_credit_verified_payment",{
    p_order_id:order.id,p_payment_id:String(payment.id),
    p_amount_cents:Number(order.amount_cents),p_currency:"BRL",p_live_mode:true
  });
  return {credited:data===true && !error,reason:error?"activation_error":null};
};

Deno.serve(async (req) => {
  if (req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  if (req.method!=="POST") return result({error:"Método não permitido"},405);
  const supa=Deno.env.get("SUPABASE_URL")||"";
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  const mp=Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN")||"";
  if (!supa||!anon||!service) return result({error:"Configuração do servidor incompleta"},503);
  if (!mp || !mp.startsWith("APP_USR-")) return result({error:"Pagamento ainda não disponível. Configure o Access Token de produção do Mercado Pago nos Secrets do Supabase."},503);
  const jwt=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if (!jwt) return result({error:"Entre na sua conta"},401);
  const client=createClient(supa,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:user,error:userError}=await client.auth.getUser(jwt);
  if (userError||!user?.user) return result({error:"Sessão inválida"},401);
  const db=createClient(supa,service,{auth:{persistSession:false,autoRefreshToken:false}});
  let body:any;
  try{body=await req.json()}catch{return result({error:"JSON inválido"},400)}
  const shopId=String(body?.barbershop_id||"");
  if(!uuid.test(shopId))return result({error:"Barbearia inválida"},400);
  const {data:shop,error:shopError}=await db.from("barbershops")
    .select("id,owner_id,name").eq("id",shopId).maybeSingle();
  if(shopError||!shop||shop.owner_id!==user.user.id) return result({error:"Acesso negado à barbearia"},403);
  const action=body?.action==="status"?"status":"create";
  if (action==="status") {
    const orderId=String(body?.order_id||"");
    if(!uuid.test(orderId))return result({error:"Pedido inválido"},400);
    const {data:order}=await db.from("agenda_payment_orders").select("*")
      .eq("id",orderId).eq("barbershop_id",shopId).maybeSingle();
    if(!order)return result({error:"Pedido não encontrado"},404);
    let verified=null;
    const paymentId=String(body?.payment_id||"");
    if(order.status!=="approved" && /^\d{1,24}$/.test(paymentId))
      verified=await verifyPayment(db,mp,order,paymentId);
    const {data:updated}=await db.from("agenda_payment_orders")
      .select("status,credited_at,plan_code,amount_cents").eq("id",orderId).maybeSingle();
    return result({success:true,order_id:orderId,status:updated?.status||order.status,
      credited_at:updated?.credited_at||null,plan_code:updated?.plan_code||order.plan_code,
      verified:verified?.credited===true});
  }
  const plan=String(body?.plan_code||"");
  if (!(plan in prices))return result({error:"Plano inválido"},400);
  const chosen=prices[plan as keyof typeof prices];
  const {data:order,error:orderError}=await db.from("agenda_payment_orders").insert({
    barbershop_id:shopId,plan_code:plan,amount_cents:chosen.cents,mode:"live",status:"pending"
  }).select("id").single();
  if(orderError||!order)return result({error:"Não foi possível criar o pedido"},500);
  const preference={
    items:[{id:"agenda-"+plan,title:"AgendaKopcode · Plano "+chosen.title,
      quantity:1,currency_id:"BRL",unit_price:chosen.cents/100}],
    external_reference:order.id,
    back_urls:{
      success:allowedOrigin+"/?pagamento=sucesso&pedido="+order.id,
      pending:allowedOrigin+"/?pagamento=pendente&pedido="+order.id,
      failure:allowedOrigin+"/?pagamento=falha&pedido="+order.id
    },
    auto_return:"approved",
    notification_url:supa+"/functions/v1/mercado-pago-webhook",
    statement_descriptor:"KOPCODE"
  };
  try{
    const resp=await fetch("https://api.mercadopago.com/checkout/preferences",{
      method:"POST",headers:{
        Authorization:"Bearer "+mp,
        "Content-Type":"application/json",
        "X-Idempotency-Key":order.id
      },body:JSON.stringify(preference),signal:AbortSignal.timeout(15000)
    });
    const payload=await resp.json().catch(()=>({}));
    if(!resp.ok||typeof payload.init_point!=="string"
      ||!payload.init_point.startsWith("https://"))
      throw new Error("Mercado Pago recusou a criação da preferência (HTTP "+resp.status+").");
    const save=await db.from("agenda_payment_orders").update({
      provider_id:String(payload.id),checkout_url:payload.init_point,updated_at:new Date().toISOString()
    }).eq("id",order.id);
    if(save.error)throw save.error;
    return result({success:true,order_id:order.id,checkout_url:payload.init_point});
  }catch(e){
    await db.from("agenda_payment_orders").update({
      status:"failed",last_error:"checkout_creation_failed",updated_at:new Date().toISOString()
    }).eq("id",order.id);
    console.error("Mercado Pago preference creation error", e instanceof Error?e.message:"unknown");
    return result({error:"Não foi possível abrir o checkout do Mercado Pago. Verifique as credenciais de produção e tente novamente."},502);
  }
});
