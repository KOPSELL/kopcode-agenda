# AgendaKopcode — mensagens automáticas de agendamento

## Fluxo atual

A rotina do Supabase chama \`appointment-whatsapp-reminder\` a cada minuto (pg_cron + pg_net).
A função utiliza a Evolution API conectada à barbearia; este fluxo **não depende de um node agendador no n8n**.

- **Novo agendamento**: trigger \`trg_agenda_booking_whatsapp\` insere um registro único em \`agenda_reminders_private.booking_dispatch\`. O próximo ciclo envia agradecimento, detalhes do agendamento, status correto e, se preenchido, \`barbershops.address\` com uma pesquisa no Google Maps. Para \`pending\`, a mensagem deixa claro que o horário ainda precisa de confirmação; para \`confirmed\`, indica confirmação.
- **Lembrete**: a rotina \`agenda_reminder_claim_due\` segue enviando entre 60 e 10 minutos antes, somente para agendamentos \`confirmed\`.
- **Telefone**: aceita DDD + 8/9 dígitos, com ou sem código 55.
- **Isolamento**: a instância Evolution deve pertencer à mesma \`barbershop_id\`.
- **Falhas**: tentativas registradas com estado \`pending\` / \`processing\` / \`sent\` / \`dead\`, sem disparar para agendamentos anteriores à ativação do trigger. Remessas ao WhatsApp são tentadas mais de uma vez, e podem falhar se a instância ficar offline ou o número estiver incorreto.

## Diagnóstico (SQL no Supabase)

\`\`\`sql
select d.created_at, d.status,d.attempts,d.last_error
from agenda_reminders_private.booking_dispatch d
order by d.created_at desc limit 20;

select d.starts_at,d.status,d.attempts,d.last_error
from agenda_reminders_private.dispatch d
order by d.starts_at desc limit 20;

select jobid, jobname, schedule, active
from cron.job where jobname='agenda-lembrete-corte-1min';
\`\`\`

Para testes, crie agendamentos fictícios válidos em ambiente de testes e utilize um WhatsApp de teste. Verificar resposta HTTP 200 da rotina **não garante entrega no aparelho**; confirme no WhatsApp e na Evolution API. Não envie mensagens de teste para clientes reais.
