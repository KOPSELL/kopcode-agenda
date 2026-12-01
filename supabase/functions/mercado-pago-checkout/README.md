# Mercado Pago no AgendaKopcode — ativação de pagamentos reais

## O que foi integrado
- Checkout Pro do Mercado Pago via POST `/checkout/preferences` com preço calculado exclusivamente pelo servidor.
- Botões na aba **Planos**: Inicial (R$ 39,90), Intermediário (R$ 49,90), Premium (R$ 59,90).
- Cada pagamento aprovado libera **30 dias de acesso**, sem cobrança recorrente automática.
- Edge Function `mercado-pago-checkout`: autentica o proprietário, cria pedido, redireciona ao checkout e consulta pedidos.
- Edge Function `mercado-pago-webhook`: confere assinatura HMAC; depois consulta diretamente `/v1/payments/{id}` e valida status, referência externa, valor, moeda, produção.
- RPC `agenda_mp_credit_verified_payment`: somente service_role pode creditar, com verificação de idempotência e atualização atômica da assinatura.
- RLS: proprietários podem **ler** planos/ordens próprias, mas não editar status, preços ou liberar acesso manualmente.

## Configurar no Supabase (necessário antes de vender)
No Dashboard do projeto KOPCODE → Edge Functions → Secrets, adicionar:
- `MERCADO_PAGO_ACCESS_TOKEN` = token de **produção** (inicia com `APP_USR-`).
- `MERCADO_PAGO_WEBHOOK_SECRET` = chave secreta das notificações do Mercado Pago, obtida na aplicação do integrador em Webhooks.

**Não** adicionar essas chaves ao frontend, ao GitHub, ao banco de dados ou a conversas.

## Configurar no Mercado Pago
- Abrir [Suas integrações](https://www.mercadopago.com.br/developers/panel/app).
- Selecionar a aplicação de cobrança e ir a Webhooks.
- Configurar em modo produtivo a URL:
  `https://hfxakwkmitmjvmzzyytq.supabase.co/functions/v1/mercado-pago-webhook`
- Habilitar o tópico **Pagamentos (payment)** e salvar.
- Copiar a chave secreta produzida na configuração de Webhooks para o secret `MERCADO_PAGO_WEBHOOK_SECRET`.

## Testar
1. Abrir `https://agenda.kopcode.com.br`, fazer login como proprietário e acessar a aba **Planos**.
2. Clicar **Pagar R$ 39,90 pelo Mercado Pago** (ou outro plano) e concluir uma compra real de valor baixo com conta de comprador distinta da conta recebedora, seguindo as regras do Mercado Pago.
3. De volta ao site, usar **Verificar pagamento**.
4. Conferir `agenda_payment_orders` e `shop_subscriptions` no Supabase. Somente pagamentos com status **approved** e valor exato creditam a assinatura.
5. Conferir também a transação no painel Mercado Pago. O retorno HTTP do site, isoladamente, não é confirmação de dinheiro recebido.

**Sem token de produção / webhook secret, a função rejeita o checkout com erro claro (503).**

## Limitações
- Trata-se de **pagamento avulso de 30 dias**, não uma assinatura com débito automático mensal.
- A ativação por callback depende das credenciais reais e de um teste efetivo de pagamento.
- O segredo HMAC do webhook deve corresponder exatamente à configuração de produção no Mercado Pago.
