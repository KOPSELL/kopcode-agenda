# Repescagem e lista de espera

A aba Repescagem concentra os indicadores do lembrete de retorno existente e a nova fila por cancelamento. A lista começa desativada para cada barbearia; o proprietário pode ativar/desativar no painel. Desativar encerra os pedidos pendentes.

1. No link público, após selecionar serviço, profissional e uma data sem vagas, o cliente pode consentir em receber um único aviso. A solicitação é por data e número, até 30 dias no futuro. O dispositivo pode consultar e retirar sua própria solicitação.
2. Um cancelamento futuro cria uma oportunidade. O cron verifica a cada minuto, respeitando expediente, pausa, profissional, serviço, duração e fila por ordem de inscrição. O envio usa a instância Evolution já cadastrada, sem alterar QR, pareamento, n8n ou lembretes existentes.
3. O aviso contém o horário e um link que abre o serviço, profissional e data já selecionados. Não bloqueia a vaga: o cliente precisa confirmar a reserva normal. O banco garante que não haja reservas simultâneas. Depois de 10 minutos o próximo cliente compatível é considerado se a vaga continuar livre.
4. O banco só atribui um horário recuperado à oferta compatível com telefone, estabelecimento, profissional, data, hora e serviço. Faturamento mostra apenas cortes avulsos concluídos (valor menos desconto). Aceite da API não é confirmação de entrega.

## Implantação

Aplicar as migrações de espera e endurecimento dos RPCs no projeto Agenda. Publicar a função `agenda-waitlist` com `verify_jwt=false`; ela valida o segredo dedicado do cron através do RPC existente antes de executar qualquer ação. O cron usa o segredo de Vault já configurado, e a função usa as credenciais Evolution/Supabase já configuradas no servidor. Nunca colocar as chaves no frontend.

Para verificar a autenticação e configuração, invocar o endpoint pelo mesmo cron autenticado com o corpo `{"dry_run":true}`. A resposta esperada é 200, `{"ready":true}`; nenhum cliente é selecionado ou avisado. Não testar enviando mensagens a clientes sem autorização.

## Testes locais

```sh
npm run build
node --test tests/agenda-waitlist-edge.test.mjs
npm install --no-save --no-package-lock @electric-sql/pglite@0.6.4
node tests/agenda-waitlist.integration.mjs
```

O teste de integração usa Postgres WASM isolado, dados fictícios e o SQL real das migrações (sem cron externo). Ele verifica autorização, consentimento, isolamento, seleção por período, ordem, vencimento, ausência de ofertas simultâneas e atribuição de faturamento.
