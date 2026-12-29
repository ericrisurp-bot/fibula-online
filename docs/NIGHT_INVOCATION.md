# Invocação da noite pela fogueira

## Objetivo

Permitir que jogadores preparados iniciem uma noite/horda antes do ciclo natural, usando a fogueira, sem acelerar a simulação do jogo.

## Solo

- Custo de **5 carvões** da mochila, consumidos ao iniciar.
- Exige fogueira existente, sem produção ativa, e solicitação nos primeiros **30 segundos do dia**.
- A preparação dura **10 segundos**. Não há contador numérico; somente o relógio dia/noite existente acelera visualmente.
- A simulação, produção, crescimento, refeições, combate e demais sistemas continuam recebendo o `dt` normal.
- Dano não cancela a preparação. Morrer encerra a partida normalmente, sem reembolso.
- O motor conta `nightInvocations` uma vez por noite invocada e envia o total no encerramento Solo por `p_night_invocations`, inclusive zero.
- O servidor tolera até **50 segundos adicionais por invocação** ao validar o tempo de noites sobrevividas e abates. O cliente novo sempre envia o parâmetro; omiti-lo pode causar rejeição do resultado.

## Duo

- Os dois mundos começam no mesmo marco de dia.
- Somente o líder (host), vivo e em partida ativa, solicita a invocação. O convidado nunca chama o RPC.
- Custo de **10 madeiras** da mochila do líder.
- A fogueira deve existir, estar sem produção, e o pedido deve ocorrer nos primeiros 30 segundos do dia.
- O cliente do líder chama `fibula_duo_request_night_invocation(p_match_id, p_day_elapsed_seconds)`. O servidor valida identidade, papel, vida, partida ativa e janela de 30 segundos.
- O servidor persiste `invocation_started_at`, `invocation_starts_at` (10 segundos após o pedido), `invocation_night_number`, `invocation_day_elapsed_seconds` e `server_now`. Pedidos repetidos na mesma noite retornam `duplicate: true` com o mesmo horário.
- Ambos os clientes consultam `fibula_duo_get_session_state` e usam o mesmo marco de dia e o horário do servidor, compensando a latência por `server_now`.
- Realtime é apenas aviso. Heartbeat e consulta de estado recuperam avisos perdidos, desconexões e respostas RPC perdidas.
- No parser, os campos novos são opcionais para manter compatibilidade com respostas antigas.

## Jabuticabeira

- Ao iniciar a invocação, a tentativa de nascimento daquele ciclo é marcada como verificada/cancelada.
- Uma jabuticabeira que já existe permanece no mapa e pode ser coletada.
- Chance natural, nascimento em ciclos não invocados, golpes e drops não são alterados.

## Limites e responsabilidade do cliente

- O servidor Duo não recebe inventário, posições ou snapshot do mundo. Portanto, **custo e condição da fogueira são conferidos somente pelo cliente do líder**; o RPC valida autorização e janela de tempo.
- No Solo, custo e condição local da fogueira também são verificados pelo motor do cliente.
- Nenhuma migration faz parte deste PR: o contrato de banco já foi aplicado separadamente.
