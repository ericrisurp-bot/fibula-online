# Plano de correções — ações do burrinho e da carroça

Esta branch reúne todas as correções abaixo em uma única pull request. A PR deve permanecer aberta em Draft até que todas as etapas estejam implementadas e verificadas.

## Escopo desta PR

- [ ] **1. Armazenamento com B**
  - Continuar guardando normalmente os itens da mochila do jogador.
  - Não transferir automaticamente os itens da carroça enquanto ela estiver trabalhando (indicador roxo).
  - Permitir a transferência automática da carroça quando estiver parada (vermelho) ou se movimentando (verde).
  - Não bloquear transferências manuais feitas pela interface dos inventários.

- [ ] **2. Alimentação contínua da fogueira**
  - Remover o limite artificial de reserva de 15 madeiras.
  - Processar lotes sucessivos enquanto houver madeira suficiente e espaço para receber o carvão.
  - Preservar o tempo atual de cada lote.
  - Parar por falta de madeira suficiente, falta de espaço ou comando explícito do jogador.
  - Preservar corretamente o lote em andamento ao pausar e retomar.

- [ ] **3. Integração dos três inventários**
  - Com jogador e burrinho próximos ao baú, abrir baú, mochila e carroça ao apertar X.
  - Ao retirar item do baú, tentar primeiro a carroça; se não couber, tentar a mochila.
  - Se nenhum destino tiver espaço, manter o item no baú.
  - Ao retirar item da carroça, transferir para a mochila.
  - Com o burrinho fora do alcance, manter o comportamento atual de baú para mochila.

- [ ] **4. Indicador de status**
  - Não desenhar a bolinha de status sobre a bandeira quando o burrinho estiver visível.
  - Mostrar a bolinha junto ao indicador de direção na borda da tela somente quando o burrinho estiver fora da visão.
  - Preservar os estados vermelho, verde e roxo.
  - Ajustar o brilho roxo para a mesma intensidade visual da sinalização da bandeirinha.

- [ ] **5. Relincho ao iniciar o trabalho**
  - Garantir o efeito visual e sonoro quando a automação começar efetivamente.
  - Garantir o efeito no início de uma retomada, se ela iniciar uma nova operação.
  - Não repetir o relincho a cada lote.
  - Reutilizar os efeitos existentes, evitando duplicação.

## Fora do escopo

- **Raridade da madeira na fogueira:** não implementar nesta PR.
- **Raridade do carvão:** não implementar. Todo carvão produzido permanece normal.
- Qualquer outra alteração de balanceamento ou de tempo de produção da fogueira.

## Validação

- [ ] Testes direcionados para cada correção.
- [ ] Teste integrado com automação da fogueira, comando B, inventários e indicadores.
- [ ] Registrar explicitamente testes não executados ou pendentes; não presumir aprovação de CI.

## Estratégia

Implementar em etapas pequenas, mantendo esta mesma branch e esta mesma PR. Não abrir PRs separadas para os itens deste plano. Manter a PR em Draft até a conclusão e validação de todo o escopo.
