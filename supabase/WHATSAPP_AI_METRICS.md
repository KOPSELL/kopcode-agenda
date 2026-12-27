# Indicadores da atendente WhatsApp

O painel do proprietário usa `whatsapp_ai_dashboard(p_shop,p_days)` e faz
contagem de números distintos por período, sem mostrar telefones ou mensagens
privadas. O cadastro da instância é persistente; a sessão ao vivo continua
dependendo da verificação da Evolution.

- **Clientes processados / mensagens processadas:** controle já existente
  `whatsapp_ai_daily_consume`, que o n8n deve chamar uma vez por mensagem
  recebida, com o ID original e telefone. A admissão no fluxo não significa que a
  IA respondeu.
- **Clientes respondidos / respostas aceitas:** registre somente após o envio
  de uma resposta realmente gerada pela IA e aceito pela Evolution (a API
  devolve um ID de mensagem). Não se trata de confirmação de entrega ou leitura.
- **Falhas:** registre quando a resposta não pôde ser gerada/enviada. Não
  registre lembretes automáticos ou mensagens manuais como resposta da IA.

## Conectar o registro de respostas no n8n

No fluxo ativo `agenda-kopcode-whatsapp-ia`, adicione um nó HTTP Request após
o nó que envia a resposta da IA pelo WhatsApp, verificando se a API confirmou o
envio. Use a credencial Supabase de servidor que já está configurada no n8n
(nunca a chave de serviço no navegador). Não altere o webhook da instância, nem
o comportamento de atendimento.

- Método POST
- URL: `https://hfxakwkmitmjvmzzyytq.supabase.co/rest/v1/rpc/whatsapp_ai_log_reply`
- Cabeçalhos: `apikey`, `Authorization: Bearer ...`, `Content-Type: application/json`
- JSON abaixo: associe os campos ao contexto verificado da instância no fluxo.
  O ID é o da mensagem **recebida**, para impedir contagem dupla em tentativas
  repetidas. Não derive identidade de texto da IA.

```json
{
  "p_barbershop_id": "<uuid da barbearia identificada>",
  "p_instance": "<nome da instância verificada>",
  "p_phone": "<telefone do remetente>",
  "p_message_id": "<ID da mensagem recebida no webhook>",
  "p_outcome": "sent"
}
```

No ramo de erro use `p_outcome: "error"`; uma tentativa posterior bem-sucedida
substitui esse erro sem duplicar o atendimento. A função é restrita a
`service_role` e recusa instância não vinculada. Verifique o retorno booleano.
Falha no registro não deve impedir o envio do atendimento nem causar um novo envio.

O histórico não é inventado: enquanto o fluxo não emitir registros de resposta,
o painel apresenta "—". As entradas antigas só aparecem se foram registradas
pelo controle de uso existente.

## Repescagem

A lista usa somente clientes que autorizaram o lembrete no agendamento, tiveram
o atendimento concluído há pelo menos 30 dias, não têm novo agendamento
válido e não têm confirmação de aceitação do lembrete para aquele atendimento.
A quantidade geral do CRM é informativa e não equivale a consentimento de contato.
O painel não dispara mensagens nem altera os jobs de repescagem existentes.
