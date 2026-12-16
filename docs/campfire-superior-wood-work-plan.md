# Plano de trabalho — recompensa de madeira superior da fogueira

## Objetivo

Fazer a fogueira seguir o mesmo padrão de recompensa de raridade da Refinaria e da Tecelaria, tanto na produção manual quanto na automação pela carroça/burrinho.

## Regras de recompensa

- Cada unidade de madeira efetivamente processada tem 3% de chance de gerar uma unidade da raridade imediatamente superior à madeira consumida.
- A cada 45 madeiras processadas, garantir uma unidade de madeira da raridade imediatamente superior.
- O contador da fogueira é independente dos contadores da Refinaria e da Tecelaria.
- O progresso deve persistir entre partidas e não pode ser duplicado ou reiniciado ao pausar, retomar ou alternar entre modos.
- Não criar raridade para carvão; o carvão continua normal.

## Entrega e inventários

- Produção manual: entregar carvão e as madeiras superiores pelo fluxo de saída/coleta da fogueira, sem perda de recompensas.
- Produção automática: devolver carvão e madeiras superiores juntos à carroça.
- Validar a capacidade para o lote completo antes de concluir a entrega. Se não houver espaço, preservar o lote e o progresso sem consumir ou descartar recompensas.
- Manter o tempo atual de processamento e o comportamento de alimentação contínua já implementado.

## Verificações obrigatórias

- Chance de 3% aplicada por unidade realmente processada.
- Garantia correta no 45º material e continuidade do contador.
- Madeira de saída sempre na raridade imediatamente superior à madeira de entrada.
- Fluxo manual e fluxo da carroça produzem os mesmos resultados de raridade.
- Pausa, retomada, falta de madeira e falta de espaço não duplicam nem perdem itens.
- Carvão permanece sem raridade.
- Testes de fumaça/regressão para os dois caminhos e build, quando disponíveis.

## Fora do escopo

- Alterar o tempo atual da fogueira.
- Criar raridade para carvão.
- Modificar as regras de recompensa da Refinaria ou da Tecelaria.
