import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chooseTargets, pushSubscriptions, uuid } from "./targeting.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://agenda.kopcode.com.br",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-agenda-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

// OneSignal can answer HTTP 200 even when the targeted accounts are invalid.
function deliveryResult(result: any, recipients: string[]) {
  const invalid = result?.errors?.invalid_subscription_ids ?? result?.errors?.invalid_player_ids ?? result?.errors?.invalid_aliases?.external_id;
  const rejected = Array.isArray(invalid) ? recipients.filter(id => invalid.includes(id)).length : 0;
  const accepted = typeof result?.id === "string" && result.id.length > 0
    ? Math.max(0, recipients.length - rejected) : 0;
  const hasErrors = Boolean(result?.errors && Object.keys(result.errors).length);
  return { accepted, rejected, hasErrors, success: accepted === recipients.length && !hasErrors };
}

// At most one test per account/device per two-minute window (OneSignal idempotency).
async function testKey(userId: string, subscriptionId: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
    `agenda-push-test:${userId}:${subscriptionId}:${Math.floor(Date.now() / 120000)}`,
  ))).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const webhookSecret = Deno.env.get("AGENDA_WEBHOOK_SECRET");
  const suppliedSecret = req.headers.get("x-agenda-webhook-secret");
  const isWebhook = Boolean(webhookSecret && suppliedSecret && suppliedSecret === webhookSecret);
  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!isWebhook && !token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const oneSignalApiKey = Deno.env.get("ONESIGNAL_REST_API_KEY");
  const oneSignalAppId = "6f5236f9-abb1-41d6-ba45-99c7870e1d50";

  if (!supabaseUrl || !serviceRoleKey || !oneSignalApiKey) {
    return new Response("Missing server configuration", { status: 500, headers: corsHeaders });
  }

  try {
    const payload = await req.json();
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Browser calls can only verify or test their own authenticated subscription.
    // They cannot submit appointment webhook events or choose another account.
    if (!isWebhook) {
      if (!["status", "test", "configure"].includes(payload?.action)) return json({ error: "Unauthorized" }, 401);
      const { data: auth, error: authError } = await supabase.auth.getUser(token!);
      if (authError || !auth?.user) return json({ error: "Sessão inválida" }, 401);
      const userId = auth.user.id;
      const subscriptionId = payload?.subscription_id;
      if (typeof subscriptionId !== "string" || !uuid.test(subscriptionId)) {
        return json({ verified: false, reason: "subscription_pending" });
      }
      const requestedShop = payload?.barbershop_id;
      if ((requestedShop != null && (typeof requestedShop !== "string" || !uuid.test(requestedShop))) ||
          (payload.action === "configure" && !requestedShop)) return json({ verified: false, reason: "invalid_scope" });
      // Old clients can still check their current account without a shop ID.
      let ownerQuery = supabase.from("barbershops").select("id").eq("owner_id", userId);
      let staffQuery = supabase.from("barbers").select("id,barbershop_id,notifications_enabled").eq("user_id", userId).eq("active", true);
      if (requestedShop) { ownerQuery = ownerQuery.eq("id", requestedShop); staffQuery = staffQuery.eq("barbershop_id", requestedShop); }
      const [owned, professional] = await Promise.all([
        ownerQuery.limit(1).maybeSingle(),staffQuery.limit(1).maybeSingle(),
      ]);
      if (owned.error || professional.error) throw owned.error || professional.error;
      if (!owned.data && !professional.data) return json({ error: "Acesso restrito à equipe" }, 403);
      if (!owned.data && professional.data?.notifications_enabled === false) {
        return json({ verified: false, reason: "disabled_by_shop" });
      }
      const headers = { "Authorization": `Key ${oneSignalApiKey}`, "Content-Type": "application/json" };
      const lookup = await fetch(`https://api.onesignal.com/apps/${oneSignalAppId}/users/by/external_id/${encodeURIComponent(userId)}`, { headers });
      if (lookup.status === 404) return json({ verified: false, reason: "account_not_linked" });
      if (!lookup.ok) {
        console.warn("OneSignal status lookup failed", lookup.status);
        return json({ verified: false, reason: "provider_unavailable" });
      }
      const account = await lookup.json();
      const subscription = Array.isArray(account?.subscriptions)
        ? account.subscriptions.find((item: any) => item.id === subscriptionId && /push/i.test(String(item.type))) : null;
      if (account?.identity?.external_id !== userId || !subscription) {
        return json({ verified: false, reason: "account_not_linked" });
      }
      if (subscription.enabled !== true || !subscription.token) {
        return json({ verified: false, reason: "subscription_pending" });
      }
      const shopId = owned.data?.id || professional.data?.barbershop_id;
      let scopeBarberId: string | null = professional.data?.id || null;
      let scopeConfigured = !owned.data;
      if (owned.data) {
        if (payload.action === "configure") {
          const choice = payload?.barber_id;
          if (choice !== null && (typeof choice !== "string" || !uuid.test(choice))) return json({ verified: false, reason: "invalid_scope" });
          if (choice !== null) {
            const selected = await supabase.from("barbers").select("id").eq("id", choice).eq("barbershop_id", shopId).eq("active", true).maybeSingle();
            if (selected.error) throw selected.error;
            if (!selected.data) return json({ verified: false, reason: "invalid_scope" });
          }
          const saved = await supabase.from("agenda_push_device_preferences").upsert({
            barbershop_id: shopId, user_id: userId, subscription_id: subscriptionId, barber_id: choice, updated_at: new Date().toISOString(),
          }, { onConflict: "barbershop_id,user_id,subscription_id" });
          if (saved.error) throw saved.error;
          scopeBarberId = choice;
          scopeConfigured = true;
        } else {
          const pref = await supabase.from("agenda_push_device_preferences").select("barber_id").eq("barbershop_id", shopId).eq("user_id", userId).eq("subscription_id", subscriptionId).maybeSingle();
          if (pref.error) throw pref.error;
          scopeBarberId = pref.data?.barber_id ?? null;
          scopeConfigured = Boolean(pref.data);
        }
      } else if (payload.action === "configure" && payload?.barber_id !== scopeBarberId) {
        // A professional account is always restricted to its own bookings.
        return json({ verified: false, reason: "invalid_scope" });
      }
      const scope = { barber_id: scopeBarberId, scope_configured: scopeConfigured };
      if (payload.action !== "test") return json({ verified: true, ...scope });
      const test = await fetch("https://api.onesignal.com/notifications", {
        method: "POST", headers,
        body: JSON.stringify({
          app_id: oneSignalAppId,
          include_subscription_ids: [subscriptionId],
          target_channel: "push",
          headings: { en: "Teste AgendaKopcode", pt: "Teste AgendaKopcode" },
          contents: { en: "Seu aparelho está conectado à agenda!", pt: "Seu aparelho está conectado à agenda!" },
          url: "https://agenda.kopcode.com.br/",
          idempotency_key: await testKey(userId, subscriptionId),
        }),
      });
      const testResult = await test.json().catch(() => ({}));
      if (!test.ok || !deliveryResult(testResult, [subscriptionId]).success) {
        console.warn("OneSignal test rejected", test.status);
        return json({ verified: true, ...scope, testAccepted: false, reason: "test_rejected" });
      }
      return json({ verified: true, ...scope, testAccepted: true });
    }

    const appointmentId = payload?.record?.id;
    const barbershopId = payload?.record?.barbershop_id;
    if (!appointmentId || !barbershopId) return json({ error: "Missing appointment identifiers" }, 400);

    // Always re-read trusted data from Supabase; never trust names or owner IDs
    // supplied in the database webhook body.
    const { data: appointment, error: appointmentError } = await supabase
      .from("appointments")
      .select("id, barbershop_id, client_name, starts_at, status, service_id, barber_id")
      .eq("id", appointmentId)
      .eq("barbershop_id", barbershopId)
      .maybeSingle();

    if (appointmentError) throw appointmentError;
    if (!appointment || !["pending", "confirmed"].includes(appointment.status)) {
      return new Response(JSON.stringify({ skipped: "Appointment missing or inactive" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: shop, error: shopError } = await supabase
      .from("barbershops")
      .select("id, name, owner_id")
      .eq("id", appointment.barbershop_id)
      .maybeSingle();

    if (shopError) throw shopError;
    if (!shop?.owner_id) {
      return new Response(JSON.stringify({ skipped: "Shop owner not found" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const [{ data: service, error: serviceError }, { data: barber, error: barberError }] = await Promise.all([
      supabase.from("services").select("name").eq("id", appointment.service_id).eq("barbershop_id", shop.id).maybeSingle(),
      supabase.from("barbers").select("name,user_id,active,notifications_enabled").eq("id", appointment.barber_id).eq("barbershop_id", shop.id).maybeSingle(),
    ]);

    if (serviceError || barberError) throw serviceError || barberError;

    const date = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
    }).format(new Date(appointment.starts_at));

    // Resolve the live subscriptions on each eligible account; never send via
    // the broad owner's external_id alias after per-device filters exist.
    const headers = { "Authorization": `Key ${oneSignalApiKey}`, "Content-Type": "application/json" };
    const loadIds = async (userId: string) => {
      const lookup = await fetch(`https://api.onesignal.com/apps/${oneSignalAppId}/users/by/external_id/${encodeURIComponent(userId)}`, { headers, signal: AbortSignal.timeout(8000) });
      if (lookup.status === 404) return [];
      if (!lookup.ok) throw new Error("OneSignal recipient lookup failed: " + lookup.status);
      return pushSubscriptions(await lookup.json(), userId);
    };
    const staffUser = barber?.active && barber?.user_id && barber.notifications_enabled !== false ? barber.user_id : null;
    const [ownerIds,staffIds,prefs] = await Promise.all([
      loadIds(shop.owner_id),
      staffUser && staffUser !== shop.owner_id ? loadIds(staffUser) : Promise.resolve([]),
      supabase.from("agenda_push_device_preferences").select("subscription_id,barber_id").eq("barbershop_id",shop.id).eq("user_id",shop.owner_id),
    ]);
    if (prefs.error) throw prefs.error;
    const targets = chooseTargets(ownerIds,staffIds,prefs.data || [],appointment.barber_id,staffUser===shop.owner_id);
    const barberHasLogin = Boolean(barber?.user_id);
    if (!targets.length) return json({ success: true, skipped: "No eligible push subscriptions", recipients_count: 0 });
    const response = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Key ${oneSignalApiKey}`,
      },
      body: JSON.stringify({
        app_id: oneSignalAppId,
        headings: { en: "New appointment", pt: "Novo agendamento" },
        contents: {
          en: `${appointment.client_name} booked ${service?.name || "a service"} on ${date} with ${barber?.name || "your professional"}.`,
          pt: `${appointment.client_name} marcou ${service?.name || "um serviço"} em ${date} com ${barber?.name || "seu profissional"}.`,
        },
        include_subscription_ids: targets,
        target_channel: "push",
        url: "https://agenda.kopcode.com.br/",
        idempotency_key: appointment.id,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OneSignal API error", response.status);
      return json({ success: false, error: "OneSignal rejected notification" }, 502);
    }

    const delivery = deliveryResult(result, targets);
    if (!delivery.success || !barberHasLogin) {
      console.warn("Agenda push targeting", { appointmentId, intended: targets.length, ...delivery, barberHasLogin });
    }
    // "Accepted" is not a delivery confirmation: OS permission/network still matter.
    return json({ success: delivery.success, recipients_count: targets.length,
      accepted_count: delivery.accepted, rejected_count: delivery.rejected,
      barber_has_login: barberHasLogin, provider_message_id: result?.id || null,
    }, delivery.accepted === 0 ? 422 : 200);
  } catch (error) {
    console.error("Notification function failed", error);
    return new Response("Internal server error", { status: 500, headers: corsHeaders });
  }
});

