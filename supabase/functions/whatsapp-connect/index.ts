
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://agenda.kopcode.com.br",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const WEBHOOK_URL =
  "https://kopcode-n8n.hfgdld.easypanel.host/webhook/agenda-kopcode-whatsapp-ia";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const extractQr = (payload: any): string | null => {
  const value =
    payload?.qrcode?.base64 ||
    payload?.base64 ||
    payload?.data?.qrcode?.base64 ||
    payload?.data?.base64 ||
    null;

  if (typeof value !== "string" || !value.trim()) return null;

  return value.startsWith("data:image/")
    ? value
    : `data:image/png;base64,${value}`;
};

const normalizeNumber = (value: unknown): string | null => {
  const raw = String(value ?? "").replace(/\D/g, "");
  const digits = raw.startsWith("55") && (raw.length === 12 || raw.length === 13)
    ? raw.slice(2) : raw;
  return digits.length === 10 || digits.length === 11 ? "55" + digits : null;
};

const extractPairingCode = (payload: any): string | null => {
  const code = payload?.pairingCode ??
    payload?.qrcode?.pairingCode ??
    payload?.data?.pairingCode ??
    payload?.data?.qrcode?.pairingCode ??
    null;
  if (typeof code !== "string") return null;
  const normalized = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return /^[A-Z0-9]{8}$/.test(normalized) ? normalized : null;
};

// Somente owner/ownerJid prova qual conta foi vinculada. O campo "number"
// da configuração pode conter apenas o número digitado para parear.
const extractLinkedNumber = (payload: any, instanceName: string): string | null => {
  const records = Array.isArray(payload) ? payload :
    Array.isArray(payload?.instances) ? payload.instances :
    Array.isArray(payload?.data) ? payload.data : [];
  const item = records.find((record: any) => {
    const name = record?.instance?.instanceName ?? record?.instance?.name ??
      record?.instanceName ?? record?.name;
    return name === instanceName;
  });
  const owner = item?.instance?.ownerJid ?? item?.instance?.owner ??
    item?.ownerJid ?? item?.owner;
  if (typeof owner !== "string" || !owner.trim()) return null;
  const numberPart = owner.split("@")[0].split(":")[0];
  return normalizeNumber(numberPart);
};

const maskPhone = (phone: string | null): string | null =>
  phone ? "••••" + phone.slice(-4) : null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Método não permitido." }, 405);
  }

  const supabaseUrl =
    Deno.env.get("SUPABASE_URL") ||
    Deno.env.get("PROJECT_URL");

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    Deno.env.get("SERVICE_ROLE_KEY");

  const evolutionUrl =
    Deno.env.get("EVOLUTION_API_URL")?.replace(/\/+$/, "");

  const evolutionKey = Deno.env.get("EVOLUTION_API_KEY");

  if (
    !supabaseUrl ||
    !anonKey ||
    !serviceKey ||
    !evolutionUrl ||
    !evolutionKey
  ) {
    return json({
      error: "Confira os Secrets da integração no Supabase.",
    }, 500);
  }

  try {
    // 1. Autenticar o proprietário
    const token = (req.headers.get("Authorization") || "")
      .replace(/^Bearer\s+/i, "");

    if (!token) {
      return json({ error: "Faça login novamente." }, 401);
    }

    const caller = createClient(supabaseUrl, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: auth, error: authError } =
      await caller.auth.getUser(token);

    if (authError || !auth.user) {
      return json({ error: "Sessão inválida." }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const barbershopId = String(body?.barbershop_id || "");
    const mode = body?.mode || "qr";
    if (!["qr", "pairing", "status"].includes(mode)) {
      return json({ error: "Método de conexão inválido." }, 400);
    }
    const phone = mode === "pairing" || mode === "status"
      ? normalizeNumber(body?.phone) : null;
    if (mode === "pairing" && !phone) {
      return json({ error: "Informe um WhatsApp válido com DDD (10 ou 11 dígitos)." }, 400);
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(barbershopId)
    ) {
      return json({ error: "Barbearia inválida." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 2. Validar a propriedade da barbearia
    const { data: shop, error: shopError } = await admin
      .from("barbershops")
      .select("id,owner_id,name")
      .eq("id", barbershopId)
      .maybeSingle();

    if (shopError) throw shopError;

    if (!shop || shop.owner_id !== auth.user.id) {
      return json({
        error: "Esta barbearia não pertence à sua conta.",
      }, 403);
    }

    // 3. Localizar a instância própria
    const { data: existing, error: existingError } = await admin
      .from("whatsapp_connections")
      .select("id,instance_name")
      .eq("barbershop_id", barbershopId)
      .maybeSingle();

    if (existingError) throw existingError;
    if (mode === "status" && !existing) {
      return json({ success: true, connected: false, message: "Nenhum WhatsApp vinculado a esta barbearia." });
    }

    const instanceName =
      existing?.instance_name ||
      `ak-${barbershopId.replace(/-/g, "").slice(0, 20)}`;

    const headers = {
      "Content-Type": "application/json",
      apikey: evolutionKey,
    };

    const evolutionRequest = async (
      path: string,
      method = "GET",
      payload?: unknown,
    ) => {
      const response = await fetch(evolutionUrl + path, {
        method,
        headers,
        ...(payload !== undefined
          ? { body: JSON.stringify(payload) }
          : {}),
      });

      const data = await response.json().catch(() => ({}));

      return {
        ok: response.ok,
        status: response.status,
        data,
      };
    };

    // 4. Criar a instância somente quando necessário
    let createdQr: string | null = null;
    let createdPairingCode: string | null = null;

    if (!existing) {
      const created = await evolutionRequest(
        "/instance/create",
        "POST",
        {
          instanceName,
          integration: "WHATSAPP-BAILEYS",
          // Evolution pode gerar o código na criação ao passar o número.
          qrcode: true,
          ...(phone ? { number: phone } : {}),
        },
      );

      if (created.ok) {
        createdQr = extractQr(created.data);
        createdPairingCode = extractPairingCode(created.data);
      } else {
        // Verificar se a instância já existia na Evolution.
        const lookup = await evolutionRequest(
          "/instance/fetchInstances?instanceName=" +
            encodeURIComponent(instanceName),
        );

        const records = Array.isArray(lookup.data)
          ? lookup.data
          : Array.isArray(lookup.data?.instances)
            ? lookup.data.instances
            : [];

        const found = lookup.ok && records.some((item: any) =>
          item?.name === instanceName ||
          item?.instanceName === instanceName ||
          item?.instance?.instanceName === instanceName
        );

        if (!found) {
          console.error(
            "Evolution create failed:",
            created.status,
            JSON.stringify(created.data).slice(0, 400),
          );

          return json({
            error: "Não foi possível criar a instância na Evolution.",
          }, 502);
        }
      }
    }

    // 5. Atualizar o webhook para o workflow NOVO
    const webhook = await evolutionRequest(
      "/webhook/set/" + encodeURIComponent(instanceName),
      "POST",
      {
        webhook: {
          enabled: true,
          url: WEBHOOK_URL,
          webhookByEvents: false,
          webhookBase64: false,
          events: [
            "MESSAGES_UPSERT",
            "CONNECTION_UPDATE",
          ],
        },
      },
    );

    if (!webhook.ok) {
      console.error(
        "Evolution webhook failed:",
        webhook.status,
        JSON.stringify(webhook.data).slice(0, 400),
      );

      return json({
        error: "Não foi possível configurar o webhook novo.",
      }, 502);
    }

    // 6. Verificar o estado atual
    const connectionState = await evolutionRequest(
      "/instance/connectionState/" +
        encodeURIComponent(instanceName),
    );

    const state =
      connectionState.data?.instance?.state ||
      connectionState.data?.state ||
      "";

    if (!connectionState.ok) {
      console.error("Evolution connectionState failed",connectionState.status);
      return json({error:"Não foi possível consultar a conexão na Evolution. Verifique se o servidor está disponível."},502);
    }
    const alreadyConnected = state === "open";

    // Estado "open" não é suficiente para afirmar que o número digitado foi
    // conectado. A sessão pode pertencer a um WhatsApp anterior da barbearia.
    let linkedNumber: string | null = null;
    if (alreadyConnected) {
      const lookup = await evolutionRequest(
        "/instance/fetchInstances?instanceName=" + encodeURIComponent(instanceName),
      );
      if (lookup.ok) linkedNumber = extractLinkedNumber(lookup.data, instanceName);
    }
    const linkedNumberMasked = maskPhone(linkedNumber);
    const otherNumberConnected = Boolean(phone && linkedNumber && phone !== linkedNumber);
    const verifiedConnection = alreadyConnected && Boolean(linkedNumber);

    if (mode === "status") {
      return json({
        success: true,
        barbershop_id: barbershopId,
        instance_name: instanceName,
        connected: verifiedConnection && !otherNumberConnected,
        connection_state: state || "unknown",
        other_number_connected: otherNumberConnected,
        linked_number_masked: linkedNumberMasked,
        number_matches: phone ? linkedNumber === phone : null,
        message: otherNumberConnected
          ? "Esta instância já está conectada a outro WhatsApp (" + linkedNumberMasked + "). O número digitado ainda NÃO foi vinculado. Desvincule a sessão antiga antes de conectar outro número."
          : verifiedConnection
            ? "A Evolution informa sessão ativa para o número final " + linkedNumber?.slice(-4) + ". Confirme em Aparelhos conectados no celular."
            : alreadyConnected
              ? "A Evolution indica sessão aberta, mas não foi possível verificar o número conectado. Confira no WhatsApp e no Evolution Manager."
              : "Ainda não conectado. Autorize a conexão pelo celular e verifique novamente.",
      });
    }

    if (alreadyConnected && otherNumberConnected) {
      return json({
        error: "Já existe um WhatsApp conectado nesta barbearia (final " + linkedNumber?.slice(-4) + "). O número informado ainda NÃO foi conectado. Desvincule o antigo no WhatsApp ou no Evolution Manager antes de gerar um novo código.",
        connected: false,
        linked_number_masked: linkedNumberMasked,
        other_number_connected: true,
      }, 409);
    }
    if (alreadyConnected && !linkedNumber) {
      return json({
        error: "A Evolution indica sessão ativa, mas não informou o número vinculado. Não é seguro afirmar que o número digitado conectou. Verifique a sessão no Evolution Manager e no WhatsApp.",
        connected: false,
      }, 409);
    }

    // 7. Obter QR Code ou código da instância, sem reconectar uma sessão ativa.
    // Em "connecting", a Evolution pode devolver o mesmo código anterior:
    // um novo GET não renova necessariamente a sessão de pareamento.
    let qr = createdQr;
    let pairingCode: string | null = createdPairingCode;

    if (!alreadyConnected) {
      const connect = await evolutionRequest(
        "/instance/connect/" +
          encodeURIComponent(instanceName) +
          (mode === "pairing" ? "?number=" + encodeURIComponent(phone!) : ""),
      );

      if (!connect.ok) {
        console.error(
          "Evolution connect failed:",
          connect.status,
        );

        return json({
          error: mode === "pairing"
            ? "Não foi possível solicitar o código de conexão. Tente novamente ou use o QR Code."
            : "Não foi possível solicitar o QR Code.",
        }, 502);
      }

      qr = extractQr(connect.data) || qr;
      pairingCode = extractPairingCode(connect.data) || pairingCode;
      if (mode === "pairing") {
        console.info("Evolution pairing diagnostics",{
          instance:instanceName,
          state,
          createdCode:Boolean(createdPairingCode),
          connectCode:Boolean(extractPairingCode(connect.data)),
          httpStatus:connect.status,
        });
      }
    }

    // 8. Registrar a associação com a barbearia
    let saveError;

    if (existing) {
      const result = await admin
        .from("whatsapp_connections")
        .update({
          active: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .eq("barbershop_id", barbershopId);

      saveError = result.error;
    } else {
      const result = await admin
        .from("whatsapp_connections")
        .insert({
          barbershop_id: barbershopId,
          instance_name: instanceName,
          active: true,
        });

      saveError = result.error;
    }

    if (saveError) throw saveError;

    // 9. Retornar dados ao AgendaKopcode
    // A Evolution 2.3.7 pode não gerar o código em certas sessões "connecting".
    // Não apague a instância: preserve o QR Code como alternativa.
    if (mode === "pairing" && !alreadyConnected && !pairingCode) {
      return json({
        error: "A Evolution não retornou um código de pareamento. Tente novamente ou utilize o QR Code.",
        instance_name: instanceName,
      }, 502);
    }
    return json({
      success: true,
      barbershop_id: barbershopId,
      barbershop_name: shop.name,
      instance_name: instanceName,
      connected: verifiedConnection,
      connection_state: state || "unknown",
      linked_number_masked: linkedNumberMasked,
      number_matches: phone ? linkedNumber === phone : null,
      qrcode: mode === "qr" ? qr : null,
      pairing_code: mode === "pairing" ? pairingCode : null,
      webhook_url: WEBHOOK_URL,
      message: verifiedConnection
        ? "Já existia um WhatsApp conectado a esta barbearia (final " + linkedNumber?.slice(-4) + ")."
        : mode === "pairing"
          ? "Digite o código de pareamento no WhatsApp e verifique a conexão."
          : qr
            ? "Leia o QR Code para conectar o WhatsApp."
            : "Instância preparada, mas o QR Code ainda não está disponível. Tente novamente.",
    });

  } catch (error) {
    console.error("whatsapp-connect:", error);

    return json({
      error: "Falha ao configurar o WhatsApp. Consulte os logs da função.",
    }, 500);
  }
});
