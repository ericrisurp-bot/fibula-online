# Invocação da noite pela fogueira

## Objetivo

Permitir que jogadores preparados iniciem uma noite/horda antes do ciclo natural, usando a fogueira. A invocação substitui a espera pelo próximo anoitecer, mas não acelera a simulação do jogo.

## Solo

- O jogador precisa ter **5 carvões** na mochila.
- A interação com a fogueira só oferece a invocação quando a fogueira existe, não está produzindo e o jogador está nos primeiros **30 segundos do dia**.
- Ao confirmar, os 5 carvões são consumidos imediatamente.
- Começa uma preparação de **10 segundos**. Não existe contador numérico na tela.
- Durante a preparação, o relógio dia/noite já existente no topo percorre visualmente o restante do dia em velocidade acelerada.
- Ao concluir os 10 segundos, o motor inicia a noite e a horda normalmente. A noite usa o fluxo normal de contagem e ranking.
- Receber dano não cancela a preparação. Morrer encerra a partida normalmente; não há reembolso nem cancelamento.
- Se a fogueira estiver em produção, a invocação é bloqueada.

## Duo

- Os dois mundos Duo começam no mesmo marco de dia, em vez de sortear fases iniciais diferentes por seed.
- Apenas o líder (host) pode solicitar a invocação.
- O custo é **10 madeiras** da mochila do líder. O convidado não paga o custo.
- O líder precisa estar nos primeiros 30 segundos do dia e com a fogueira sem produção.
- O servidor valida a identidade autenticada, a partida ativa, o participante vivo e o papel de host.
- O servidor grava um único horário de início para a contagem: 10 segundos após a solicitação, usando o relógio do banco.
- O evento Realtime é somente um aviso. Os dois clientes consultam o estado persistido do servidor e usam o mesmo horário e o mesmo elapsed do dia para iniciar a preparação.
- Se o aviso Realtime se perder, o heartbeat e a consulta de estado permitem recuperar o horário persistido.
- A contagem não é cancelada por dano. A horda começa nos dois mundos quando o horário do servidor é alcançado.

## Relógio e simulação

- Não é criado relógio, contador, modal ou texto de contagem regressiva adicional.
- Somente o valor visual enviado ao componente `DayNightDial` é acelerado.
- O tempo de produção da fogueira, refinaria e tecelaria, crescimento de recursos, refeições, combate, movimento e demais sistemas continua recebendo o `dt` normal do motor.
- A preparação usa o mesmo motor de fase dia/noite; ao terminar, chama o início normal da noite/horda.

## Jabuticabeira

- Ao iniciar a invocação, a tentativa de nascimento da jabuticabeira daquele ciclo é marcada como verificada/cancelada.
- A noite invocada não faz nova tentativa no pôr do sol nem na transição natural para a noite.
- Uma jabuticabeira que já estava no mapa permanece no lugar e pode ser coletada normalmente.
- Não são alterados chance natural, quantidade de golpes, drops ou regras da jabuticabeira em ciclos sem invocação.
- Árvores comuns não são afetadas.

## Limites e observações técnicas

- O mundo de cada jogador Duo continua independente; somente a autorização e o instante da invocação são compartilhados.
- O RPC do Duo impede convidados de iniciar a invocação e impede solicitações fora de uma partida ativa. A validação de custo e da condição local da fogueira é feita pelo motor do cliente do líder, porque o inventário e a produção do mundo não são armazenados no servidor de coordenação.
- O servidor não recebe inventário, posições, estado de combate ou snapshot do mundo.
