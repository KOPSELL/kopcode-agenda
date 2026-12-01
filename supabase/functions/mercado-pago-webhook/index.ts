import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const verifySignature=async (req:Request,secret:string,dataId:string)=>{
 const signature=req.headers.get("x-signature")||"";
 const requestId=req.headers.get("x-request-id")||"";
 const parts=Object.fromEntries(signature.split(",").map(x=>x.trim().split("=").map(x=>x.trim())));
 const ts=parts.ts||"",sig=parts.v1||"";
 if(!requestId||!/^\d{10,13}$/.test(ts)||!/^[a-f0-9]{64}$/i.test(sig))return false;
 // Reject stale requests as defense against replay; Mercado Pago timestamps may be milliseconds.
 const timestamp=Number(ts.length===13?ts:ts+"000");
 if(!Number.isFinite(timestamp)||Math.abs(Date.now()-timestamp)>15*60_000)return false;
 const message="id:"+dataId.toLowerCase()+";request-id:"+requestId+";ts:"+ts+";";
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),
    {name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const binary=Uint8Array.from(sig.match(/.{2}/g)!,x=>parseInt(x,16));
 return await crypto.subtle.verify("HMAC",key,binary,new TextEncoder().encode(message));
};
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const secret=Deno.env.get("MERCADO_PAGO_WEBHOOK_SECRET")||"";
 const mp=Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN")||"";
 const supa=Deno.env.get("SUPABASE_URL")||"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!secret||!mp||!supa||!service)return json({error:"Webhook not configured"},503);
 const url=new URL(req.url);
 let body:any=null;
 try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
 const type=String(body?.type||url.searchParams.get("type")||"");
 if(type!=="payment")return json({accepted:true,ignored:true});
 const paymentId=String(url.searchParams.get("data.id")||body?.data?.id||"");
 if(!/^\d{1,24}$/.test(paymentId))return json({error:"Invalid payment ID"},400);
 // The webhook is NEVER a payment approval: always verify HMAC and independently read Mercado Pago.
 if(!(await verifySignature(req,secret,paymentId)))return json({error:"Invalid signature"},401);
 const response=await fetch("https://api.mercadopago.com/v1/payments/"+paymentId,{
   headers:{Authorization:"Bearer "+mp},signal:AbortSignal.timeout(12000)
 });
 if(!response.ok)return json({error:"Unable to confirm payment"},502);
 const payment=await response.json();
 if(payment.status!=="approved")return json({accepted:true,status:String(payment.status).slice(0,24)});
 const orderId=String(payment.external_reference||"");
 if(!uuid.test(orderId))return json({accepted:true,ignored:true});
 const db=createClient(supa,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:order}=await db.from("agenda_payment_orders")
   .select("id,amount_cents,mode,status,provider_id,payment_id").eq("id",orderId).maybeSingle();
 if(!order || order.mode!=="live" || payment.live_mode!==true ||
   String(payment.currency_id)!=="BRL" ||
   Math.round(Number(payment.transaction_amount)*100)!==Number(order.amount_cents))
   return json({error:"Payment verification failed"},403);
 const {data:credited,error:creditError}=await db.rpc("agenda_mp_credit_verified_payment",{
    p_order_id:order.id,p_payment_id:String(payment.id),
    p_amount_cents:order.amount_cents,p_currency:"BRL",p_live_mode:true
 });
 if(creditError||credited!==true){
   console.error("Verified payment could not activate plan",creditError?.message||"credit_rejected");
   return json({error:"Unable to credit verified payment"},500);
 }
 return json({accepted:true,credited:true});
});
