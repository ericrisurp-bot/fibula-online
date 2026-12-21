# Sistema de equipamentos e núcleos

> **Atualização de 20/12/2026:** as estações Bigorna, Alfaiataria e Joalheria foram removidas. Revelar núcleos e criar arma, armadura e acessório agora são feitos direto pelo Baú, no lobby (ações Revelar e Criar no menu do item). As regras de receita, materiais e atributos abaixo continuam valendo; onde o texto citar essas estações, leia "Baú". Só a Cozinha continua como estação.

**Status:** especificação de design para revisão. Este documento não autoriza implementar regras que estejam marcadas como pendentes.

## 1. Objetivo

O sistema de fabricação deve ser orientado por materiais, estruturas de equipamento e núcleos encontrados por drop. O núcleo é a fonte dos atributos e dos multiplicadores; a estrutura (armadura, arma ou acessório) determina quais atributos pode aproveitar.

O sistema deve permitir escolhas reais: o jogador compara os atributos do núcleo com a finalidade do equipamento e decide onde utilizá-lo.

## 2. Vocabulário

- **Atributo:** um dos atributos formais já existentes no jogo.
- **Núcleo fechado:** item obtido por drop que guarda somente a raridade, sem categoria, modelo, peça, atributos ou potência sorteados.
- **Núcleo revelado:** resultado da revelação na Joalheria, com categoria, tipo, atributos e potências.
- **Estrutura:** peça fabricada que recebe um núcleo.
- **Compatibilidade:** relação entre os atributos do núcleo e os atributos aceitos pela estrutura/material.
- **Potência:** percentual sorteado dentro da faixa permitida para a raridade.
- **SURP:** condição de potência máxima (100% da referência da própria raridade). Não é uma raridade adicional.
- **Efeito especial:** comportamento próprio de uma arma/classe (por exemplo, empurrão ou perfuração); não deve ser confundido com atributo formal.

## 3. Atributos formais existentes

A matriz deve partir dos atributos já registrados em `src/game/attributes.ts`:

1. `vida`
2. `forca`
3. `armadura`
4. `resistenciaMagica`
5. `inteligencia`
6. `destreza`
7. `velocidadeMovimento`
8. `velocidadeAtaque`
9. `alcanceAtaque`
10. `esquiva`
11. `areaAtaque`

Não criar atributos formais novos como parte desta especificação. Dano e efeitos especiais de arma não devem ser apresentados como se fossem automaticamente atributos formais.

> Atenção: a existência de um atributo em `attributes.ts` não prova que todos os seus efeitos estejam implementados no combate. Antes de implementar bônus, auditar o caminho real de cálculo e confirmar o efeito funcional de cada atributo.

## 4. Separação dos núcleos por categoria

### 4.1 Núcleos de armadura

A categoria de armadura é defensiva e de mobilidade. O núcleo é específico por peça e contém todos os atributos permitidos para aquela peça, reunindo a união dos atributos definidos para couro e bronze:

| Peça | Atributos do núcleo |
|---|---|
| Capacete | Armadura, Vida, Mobilidade |
| Peitoral | Armadura, Vida, Mobilidade |
| Calça | Vida, Mobilidade |
| Bota | Mobilidade |
| Luva | Armadura, Esquiva, Mobilidade |

**Não pode carregar força, resistência mágica nem velocidade de ataque.** A compatibilidade com o tipo de armadura continua sendo validada pela tabela de atributos da peça e do material.

Os identificadores internos do núcleo são traduzidos para os identificadores de armadura da seguinte forma:

| Núcleo | Armadura |
|---|---|
| `leggings` | `calca` |
| `velocidadeMovimento` | `mobilidade` |
| Demais identificadores | Sem alteração |

O tipo de equipamento do núcleo revelado é definido somente na revelação da Joalheria; a peça e o tipo/material da armadura são escolhidos na fabricação. A lista de atributos do núcleo é derivada de `ARMOR_PIECE_ATTRIBUTES`, pela união dos atributos de couro e bronze para a peça correspondente.

### 4.2 Núcleos de armas

A categoria de armas é ofensiva. A matriz aprovada permite:

- Força
- Inteligência
- Destreza

Velocidade de ataque está banida da geração de novos núcleos. Os conjuntos atuais são definidos por modelo: Espada = Força; Arco = Força e Destreza; Cajado e Bastão da Natureza = Inteligência. Núcleos antigos que contenham velocidade de ataque continuam válidos e legíveis, mas esse atributo fica inativo.

Armas existentes na especificação:

- Espada
- Arco
- Cajado
- Bastão da Natureza

Os efeitos especiais devem respeitar a identidade e as capacidades reais de cada arma. Exemplos já existentes/conceituais incluem empurrão da espada, perfuração do arco, explosão mágica do cajado e efeitos de natureza do bastão. Esses efeitos não autorizam criar atributos formais novos.

**Alcance das armas:** permanece fixo nos valores atuais. Não conceder bônus de fabricação ao alcance nem permitir que um acessório aumente indiretamente o alcance de ataque enquanto essa regra estiver vigente.

### 4.3 Núcleos de acessórios

Acessórios são estruturas sem bônus intrínseco: **somente o núcleo concede atributos**.

Existem três vagas, uma de cada tipo: **Colar, Pulseira e Cinto**. Anel e amuleto ficam fora da especificação. **O tipo final vem de `core.equipmentType` do núcleo** (`colar`, `pulseira` ou `cinto`); não existe escolha de tipo durante a fabricação. Um núcleo sem esse tipo válido não pode fabricar acessório.

Cada núcleo comum contém dois atributos e cada núcleo SURP contém quatro. O conjunto válido é: Força, Inteligência, Destreza, Vida, Armadura, Mobilidade e Esquiva. Velocidade de ataque e resistência mágica ficam fora do conjunto.

**Chaves de atributo:** o núcleo fornece `forca`, `inteligencia`, `destreza`, `vida`, `armadura`, `velocidadeMovimento` e `esquiva`. Na persistência de acessórios, a chave `velocidadeMovimento` é convertida para `mobilidade`. As chaves finais armazenadas são `forca`, `inteligencia`, `destreza`, `vida`, `armadura`, `mobilidade` e `esquiva`; não persistir `velocidadeMovimento`.

**Regras v2 — valor fixo:** os bônus são valores fixos em unidades finais, não multiplicadores nem percentuais do atributo total do personagem. Vida é em HP; Armadura em pontos (X pontos = X%); Esquiva em fração (0,008 = 0,8%); Mobilidade é bruta; Força, Inteligência e Destreza são pontos. A referência Lendário 1★ com roll máximo é: Vida 12, Armadura 0,8, Esquiva 0,008, Mobilidade 2 e 10 pontos para cada atributo primário.

A raridade usa as frações Normal 0,2; Comum 0,4; Incomum 0,6; Raro 0,8; Lendário 1,0. O roll de cada atributo fica entre 0,5 e 1,0; SURP equivale a 1,0. **O valor armazenado é o valor de 1★ já multiplicado pela fração da raridade e pelo roll**: referência × fração × roll. Na leitura, cada estrela acima da primeira aplica +25%: 1★ = 1,00×; 2★ = 1,25×; 3★ = 1,50×; 4★ = 1,75×. Não gravar no banco o valor multiplicado pelas estrelas.

**Receita progressiva:** Linho ou Couro refinado podem ser usados como alça. A quantidade aumenta um por raridade, com degrau Normal=0, Comum=1, Incomum=2, Raro=3 e Lendário=4.

| Raridade | Degrau | Barras de bronze | Alça (linho ou couro refinado) |
|---|---:|---:|---:|
| Normal | 0 | 3 | 8 |
| Comum | 1 | 4 | 9 |
| Incomum | 2 | 5 | 10 |
| Raro | 3 | 6 | 11 |
| Lendário | 4 | 7 | 12 |

Fórmulas: barras de bronze = 3 + degrau; alça = 8 + degrau. Núcleo, barras e alça devem ter a mesma raridade. Material Normal não recebe sufixo; as demais raridades usam `item:raridade`. A alça não altera bônus: somente o núcleo determina os atributos.

**Estrelas e metal:** Bronze limita em 2★. Ferro permanece preparado como futuro, com teto de 4★, mas não integra a receita atual.

Os bônus de vários acessórios no mesmo atributo são **aditivos**. Os tetos globais continuam valendo: redução de Armadura limitada a 60% e Esquiva limitada a 35%.

Se a classe não utiliza um atributo (por exemplo, Força para o Mago), esse atributo não soma e aparece riscado, seguindo a regra visual de atributos inativos das armas. A peça fabricada guarda o nome de quem a criou em `crafted_by`, como armas e armaduras.

Explosão, cura, sangramento e perfuração estão fora desta etapa.

**Servidor (J3) — já aplicado no Supabase `fibula-online` pela migration `20261117154440_fibula_acessorios_fabricados`:** a tabela `fibula_accessories` contém `id`, `user_id`, `type`, `rarity`, `metal`, `stars`, `surp`, `attributes`, `lining`, `created_at` e `crafted_by`. As RPCs existentes são `fibula_craft_accessory(p_lining text, p_core_item_id text)` → `{accessory, inventory}` e `fibula_delete_accessory(p_accessory_id uuid)` → `boolean`. O arquivo SQL dessa versão foi restaurado nesta PR porque estava ausente da `main`; não reaplicar no projeto que já registra essa migration.

**Regra A — SUBSTITUÍDA:** a antiga regra de multiplicar o atributo total do personagem foi descartada e não deve ser usada. Aplicam-se exclusivamente as regras de valor fixo acima. Esta definição também substitui as menções antigas a multiplicação pelo atributo total que ainda constem nas seções 6 e 11 deste documento.
## 5. Quantidade de atributos por núcleo

- Núcleos de armadura: todos os atributos permitidos para a peça indicada pelo próprio núcleo; a quantidade varia conforme a peça. A geração comum sorteia cada atributo entre 50% e menos de 100% da referência; SURP mantém todos os atributos em 100%.
- Núcleos de acessório: dois atributos na geração comum e quatro no SURP.
- Núcleos de arma: quantidade fixa por modelo, independentemente de SURP — Espada 1, Arco 2, Cajado 1. O Bastão da Natureza usa o conjunto de Inteligência do Cajado.
- SURP continua significando que todos os atributos gerados naquele núcleo estão no máximo da raridade; portanto, Espada e Cajado têm um único atributo e esse único atributo precisa estar no máximo.
- Núcleos antigos preservam seus atributos originais e continuam legíveis, inclusive velocidade de ataque inativa.
- O núcleo SURP preserva exatamente os atributos e as respectivas potências durante a fabricação.
- Não substituir, sortear novamente, reduzir ou recalcular os atributos/potências de um núcleo SURP na fabricação.
- A quantidade de atributos é uma propriedade distinta da raridade e da potência.

A regra de dois atributos comuns e quatro atributos SURP aplica-se somente a acessórios. Núcleos de armadura seguem a lista completa de atributos permitidos pela peça; não reduzir essa lista para dois ou quatro.

## 6. Raridade e multiplicadores de referência

Progressão aprovada:

| Raridade | Multiplicador de referência | Percentual de referência |
|---|---:|---:|
| Normal | 0,2 | 20% |
| Comum | 0,4 | 40% |
| Incomum | 0,6 | 60% |
| Raro | 0,8 | 80% |
| Lendário | 1,0 | 100% |

A progressão mantém a proporção de 1:5 entre Normal e Lendário.

Os valores são referências de bônus/multiplicador, não multiplicadores do atributo total por si só. Para núcleos de armadura, o roll do núcleo é a média de `valor / referência da raridade` entre todos os atributos da peça, limitado ao intervalo de 0,5 a 1,0; SURP equivale a 1,0. Esse mesmo roll é a origem do roll do forro. Esta regra pode ser revista em etapa futura. A fórmula de aplicação dos atributos do núcleo continua sujeita às regras específicas de armadura. Para acessórios, está aprovada a incidência sobre o atributo total do personagem; a regra de acúmulo entre acessórios continua pendente.

## 7. Variação de potência: piso de 50% e teto de 100%

Todo atributo ou efeito gerado por equipamento/núcleo pode alcançar de 50% a 100% do valor de referência da respectiva raridade.

- 50% é o piso absoluto.
- 100% é o teto.
- Nunca gerar valor abaixo de 50% da referência.
- A faixa vale para armas, armaduras, acessórios, atributos e efeitos.
- SURP significa atingir 100% da referência da própria raridade.

Exemplo ilustrativo com referência de dano igual a 10:

| Potência sorteada | Resultado |
|---:|---:|
| 50% | 5 |
| 57% | 5,7 |
| 69% | 6,9 |
| 80% | 8 |
| 90% | 9 |
| 100% | 10 — SURP |

Exemplo com núcleo de armadura Normal, cuja referência é 0,2:

| Potência relativa | Multiplicador resultante |
|---:|---:|
| 50% | 0,10 |
| 60% | 0,12 |
| 80% | 0,16 |
| 100% | 0,20 — SURP |

A potência pode variar dentro da faixa, não apenas em intervalos de dez pontos. Não definir arredondamento, distribuição probabilística ou se os atributos de um mesmo núcleo compartilham a mesma rolagem sem aprovação adicional.

## 8. Compatibilidade parcial

**Regra aprovada: compatibilidade parcial.**

Um núcleo pode ser utilizado em estruturas/materiais diferentes. Entretanto:

- Somente atributos compatíveis produzem efeito.
- Atributos incompatíveis permanecem no núcleo, mas ficam inativos naquela fabricação.
- Não converter atributo incompatível em outro.
- Não sortear atributo substituto.
- Não alterar a potência original do atributo.
- A compatibilidade deve ser validada no momento da fabricação/equipamento.

Exemplo: um núcleo com Vida e Armadura aplicado a uma estrutura de linho só pode ativar os atributos que a combinação efetivamente aceita. O atributo incompatível não se transforma em movimento ou esquiva.

## 9. Tipos e refinamentos de armadura

As armaduras têm dois tipos de estrutura, definidos pelo material-base da peça:

- **Tipo 1 — Couro:** o couro bruto é o material-base da peça. Este tipo oferece menos armadura que o Tipo 2.
- **Tipo 2 — Bronze:** o bronze é o material-base metálico da peça. Este tipo oferece mais armadura que o Tipo 1.

O couro bruto não é forro nem revestimento: ele constitui a estrutura-base do Tipo 1. Bronze e couro não concedem bônus próprios adicionais além da diferença de armadura entre os dois tipos descrita acima. Não atribuir mobilidade extra ao Tipo 1.

### 9.1 Forro e costura

Os refinamentos são aplicáveis aos dois tipos de armadura. A peça tem, na especificação conceitual, um slot de material-base, um slot de forro e um slot de costura. Para forro e costura, as opções de material são:

| Material de refinamento | Atributos aproveitados |
|---|---|
| Algodão | Vida |
| Linho | Velocidade de movimento e esquiva |
| Couro refinado | Armadura e resistência |

O material determina quais atributos do núcleo são aproveitados; ele não cria atributos nem altera os atributos ou as potências originais do núcleo. O núcleo continua sendo a fonte dos atributos e das potências. Armaduras não recebem força nem velocidade de ataque.

A armadura é fabricada na **Alfaiataria**.

### 9.2 Produção implementada na Tecelaria

**Correção de status:** a produção de couro refinado não é mais futura. Ela já está implementada no motor da partida, junto com a produção de linho. A Tecelaria mantém uma fila única de lotes prontos: trabalha um lote por vez e respeita a ordem em que cada lote ficou pronto após os depósitos. Depósitos intercalados de algodão e couro permanecem intercalados na fila.

A Tecelaria aceita dois insumos:

| Insumo | Lote consumido | Produto garantido | Tempo por lote | Chance de matéria-prima superior |
|---|---:|---:|---:|---|
| Algodão | 3 | 1 Linho | 3 segundos | 3% por unidade consumida |
| Couro de lobo | 3 | 1 Couro refinado | 5 segundos | 3% por unidade consumida |

- A raridade do material de entrada é preservada no produto processado garantido.
- Cada uma das três unidades consumidas faz uma tentativa independente de 3% para devolver uma unidade adicional da própria matéria-prima na raridade imediatamente superior: algodão gera algodão superior; couro de lobo gera couro de lobo superior. Nunca gera linho superior nem couro refinado superior como bônus.
- Algodão e couro têm contadores independentes e persistentes entre partidas, cada um de 0 a 44: a cada 45 algodões processados (15 lotes), o 15º lote entrega seu 1 linho normalmente e mais 1 algodão de raridade imediatamente superior; a cada 45 couros de lobo processados (15 lotes), o 15º lote entrega seu 1 couro refinado normalmente e mais 1 couro de lobo de raridade imediatamente superior. Após cada recompensa, apenas o contador daquele material volta a zero. Exemplo com insumo Normal: 1 linho Normal + 1 algodão Comum; ou 1 couro refinado Normal + 1 couro de lobo Comum. Um material nunca avança o contador do outro.
- A raridade superior é calculada a partir da raridade do lote que completa o marco: Normal → Comum → Incomum → Raro → Lendário. Matérias-primas Lendárias não geram uma raridade acima de Lendário.
- O produto processado garantido e a matéria-prima superior garantida no marco de 45 unidades precisam caber no reservatório antes do lote avançar; se não couberem, a produção aguarda sem consumir os insumos. Bônus aleatórios de 3% que não couberem são descartados.
- A Tecelaria trabalha uma única matéria-prima por vez; não há produção simultânea de linho e couro refinado.
- Cada lote completo entra na fila no momento em que fica disponível após um depósito; depósitos intercalados preservam essa ordem, inclusive quando a mesma matéria-prima é depositada novamente depois da outra.
- O algodão leva 3 segundos por lote e o couro de lobo leva 5 segundos por lote.
- A matéria da vez só processa quando existe uma pilha com pelo menos três unidades.
- Se não houver espaço para armazenar o produto base e a recompensa superior garantida do marco, a produção fica parada sem consumir materiais.
- Algodão e couro de lobo são abastecidos a partir da mochila, estando o jogador dentro do raio de interação da Tecelaria.

**Capacidades atuais:**

| Reservatório | Slots | Limite por slot | Capacidade total |
|---|---:|---:|---:|
| Algodão | 4 | 9 | 36 |
| Couro de lobo | 4 | 9 | 36 |
| Saída compartilhada (linho, couro refinado e matérias-primas superiores) | 10 | 5 | 50 |

A saída é compartilhada pelo linho, couro refinado e matérias-primas superiores devolvidas pelos bônus (algodão e couro de lobo). A fila serializa a produção; uma saída cheia pausa a matéria que está na vez sem consumir seus materiais.

### 9.3 Refinaria — produção implementada

A Refinaria transforma pedra em estanho. A madeira é consumida como combustível do processo.

| Insumo | Lote consumido | Produto garantido | Tempo por lote |
|---|---:|---:|---:|
| Pedra | 5 | 1 Estanho | 10 segundos |
| Madeira | 2 | — | — |

- A raridade da primeira pilha de pedra elegível é preservada no estanho garantido.
- Cada uma das cinco pedras consumidas faz uma tentativa independente de 3% para produzir uma pedra de raridade imediatamente superior à pedra de entrada. Esse bônus não produz estanho adicional.
- A progressão de raridade da pedra é Normal → Comum → Incomum → Raro → Lendário. A pedra Normal usa o ID-base `stone`; as demais usam seus IDs com raridade.
- A Refinaria mantém um contador persistente de 0 a 44 pedras processadas, salvo entre partidas. A cada 45 pedras acumuladas, garante mais uma pedra de raridade imediatamente superior, além do estanho garantido daquele lote; após a recompensa, o contador volta a zero. Exemplo: 10 pedras em uma partida + 35 na seguinte completam o marco.
- No lote que completa as 45 pedras, o jogador recebe 1 estanho garantido e 1 pedra superior garantida; a garantia não substitui o estanho.
- O estanho garantido e a pedra superior do marco de 45 pedras precisam caber no reservatório antes do lote avançar. Se faltar espaço para qualquer uma dessas recompensas garantidas, a produção para sem consumir pedra ou madeira.
- Pedras superiores geradas pela chance aleatória de 3% que não couberem no reservatório são descartadas; o estanho e a pedra superior garantida nunca são perdidos.
- Ao refinar Lendário, não existe uma raridade superior; portanto, não é gerada pedra acima de Lendário.
- A produção exige uma pilha com pelo menos cinco pedras e estoque de pelo menos duas madeiras.

**Capacidades atuais:**

| Reservatório | Slots | Limite por slot | Capacidade total |
|---|---:|---:|---:|
| Pedra | 3 | 5 | 15 |
| Madeira | — | — | 6 |
| Saída (estanho + pedras superiores) | 10 | 5 | 50 |

Pedra e madeira podem ser abastecidas pela mochila. A entrega de materiais pela carroça também é aceita conforme a proximidade da carroça e as regras de entrega do motor. A retirada do estanho transfere o que couber na mochila e mantém o excedente na Refinaria.

### 9.4 Custos de construção atuais

Os custos abaixo refletem a implementação atual e distinguem a construção durante a partida da construção das máquinas no acampamento permanente.

| Estrutura | Contexto | Madeira | Pedra | Algodão |
|---|---|---:|---:|---:|
| Refinaria | Durante a partida | 20 | 15 | — |
| Refinaria | Acampamento permanente | 5 | 15 | 5 |
| Tecelaria | Durante a partida | 15 | 8 | 8 |
| Tecelaria | Acampamento permanente | 10 | 5 | 10 |

Esses custos são valores do código atual, não uma proposta de balanceamento. O raio de interação é de 100 unidades para a Refinaria e 104 para a Tecelaria.

## 10. Regras de fabricação e troca

Fluxo conceitual:

1. O jogador obtém um núcleo fechado por drop; o item armazena somente a raridade.
2. Núcleos fechados são agrupados no Baú por raridade, sem composição interna.
3. Na Joalheria, o jogador seleciona o núcleo e cinco algodões da mesma raridade.
4. Somente após confirmar a revelação o servidor sorteia categoria, modelo/tipo, atributos, potências e SURP.
5. O núcleo revelado permanece no Baú e passa a seguir as regras de compatibilidade e fabricação correspondentes.
6. Ao trocar/remover equipamento, retirar os efeitos da peça anterior antes de aplicar os da nova. Não permitir acúmulo indevido de bônus antigos.

## 11. Regras de balanceamento que devem ser preservadas

- Armaduras não recebem força nem velocidade de ataque.
- Velocidade de ataque está banida de todos os pools de geração de novos núcleos; núcleos antigos que a contenham continuam válidos, mas o atributo fica inativo.
- Inteligência e destreza podem aparecer em núcleos de armas e de acessórios.
- Atributos defensivos/de mobilidade da categoria de armadura também podem aparecer em acessórios.
- Acessórios não possuem atributos próprios: o núcleo é a fonte dos efeitos.
- Acessórios multiplicam o atributo total do personagem.
- Alcance das armas permanece fixo e não recebe bônus.
- Bônus de equipamento não devem ser multiplicados pelos multiplicadores de progressão de classe de forma acidental; o mesmo equipamento precisa respeitar o balanceamento entre classes, exceto quando a regra de multiplicação total dos acessórios for explicitamente aplicada.
- Remover corretamente os efeitos de um equipamento quando ele for substituído.

## 12. Pendências que exigem aprovação antes de implementar

Esta documentação não resolve por suposição os seguintes pontos:

1. Valores numéricos de armadura do Tipo 1 (Couro) e do Tipo 2 (Bronze).
2. Confirmação da quantidade exata de slots de forro e costura. A estrutura conceitual descrita nesta seção prevê um slot de forro e um slot de costura, além do slot de material-base; não ampliar nem reduzir essa quantidade sem aprovação.
3. Revisar futuramente o balanceamento das receitas e capacidades da Refinaria e da Tecelaria, se houver decisão de design; os valores atualmente implementados estão documentados na seção 9.
4. Fórmula exata de aplicação dos atributos dos núcleos de armadura e de armas.
5. Matriz individual de atributos/efeitos por espada, arco, cajado e bastão da Natureza.
6. Se `areaAtaque` pode aparecer em núcleos de armas e/ou acessórios.
7. Se `alcanceAtaque` fica totalmente fora de qualquer núcleo/acessório (a regra atual mantém o alcance das armas fixo).
8. Fórmula exata de aplicação dos multiplicadores de núcleos de armadura e de armas.
9. Acúmulo de dois ou mais acessórios que multiplicam o mesmo atributo: aditivo ou multiplicativo.
10. Distribuição probabilística dentro da faixa de 50% a 100%, incluindo arredondamento e se cada atributo recebe rolagem independente.
11. Como efeitos especiais (empurrão, perfuração, explosão, veneno, cura etc.) são escalados e quais armas podem receber cada efeito.
12. Se um núcleo SURP tem alguma chance específica de produzir equipamento SURP além de preservar os quatro atributos/potências do núcleo. Não assumir chance de 80% ou 100% sem aprovação explícita.
13. Quais atributos formais já possuem efeito real no combate e quais exigem implementação própria. A auditoria do código deve preceder qualquer alteração de gameplay.
14. Auditoria futura dos efeitos extras dos acessórios: dano de explosão, cura, sangramento e perfuração. Esta etapa não implementa nem altera esses efeitos.

## 13. Limites desta etapa

Esta etapa é documental. Não implementar geração de drops, inventário de núcleos, fabricação, slots, fórmulas de combate, balanceamento numérico adicional ou alterações de persistência.

A implementação deverá ocorrer em etapas próprias, após aprovação das pendências e auditoria dos pontos de integração do código.


## 14. Assinatura de quem fabricou

Armas e armaduras guardam no servidor o nome de quem realizou a fabricação, no campo `crafted_by` de cada equipamento. A assinatura é definida no momento da fabricação e acompanha a peça persistida. Ela aparece somente como o nome, de forma discreta, nos respectivos modais de detalhes; quando não houver nome válido, nada é exibido. A assinatura não altera atributos, raridade, fabricação, inventário ou equipamento.


## 15. Joalheria — etapa J1

A Joalheria usa uma única lista do Baú, sem abas ou faixa separada de núcleos. O cenário fica no topo; abaixo ficam a zona escura **Materiais selecionados** e a zona **Baú**, no mesmo padrão visual e proporcional da Bigorna.

### 15.1 Revelação de núcleos fechados

- Núcleos fechados são agrupados por raridade na lista do Baú e podem ser selecionados individualmente por grupo.
- O drop sorteia somente a raridade. O núcleo fechado não contém categoria, modelo, tipo de peça, atributos, valores, potência ou SURP.
- O Baú agrupa todos os núcleos fechados da mesma raridade em um único identificador opaco, sem composição interna.
- Depois da confirmação da revelação, o servidor sorteia categoria, modelo da arma ou tipo de peça, atributos, valores e SURP. O resultado é então persistido como núcleo revelado.
- Ao selecionar um núcleo fechado, o slot **Núcleo fechado 1/1** é preenchido e aparece o slot **Algodão ×5**.
- Somente algodão da mesma raridade do núcleo pode ser selecionado. O slot mostra a quantidade selecionada no formato X/5; clicar no slot devolve a seleção ao Baú.
- A revelação exige cinco algodões da mesma raridade, Baú carregado e conexão ativa.
- A operação continua usando exclusivamente a RPC `fibula_core_reveal`, por meio do fluxo `revealCoreFromChest`. A implementação da RPC passa a aceitar o identificador opaco `core:<raridade>:closed`; o contrato de entrada/saída e o custo de cinco algodões permanecem iguais. IDs fechados antigos continuam aceitos para compatibilidade.
- Após a revelação, o núcleo revelado permanece no Baú e seus atributos são exibidos no cartão de atributos da Joalheria.

### 15.2 Núcleos revelados no Baú

- Núcleos revelados de **acessório** podem ser selecionados. O slot mostra o núcleo e o cartão exibe seus atributos.
- A seleção de um núcleo de acessório também mostra a área **Receita do acessório**, com o texto **Receita em definição** e o botão **Fabricar · Em breve** desabilitado.
- Núcleos revelados de **arma** e **armadura** são apenas informativos e inertes na Joalheria, com indicação de destino **Bigorna** e **Alfaiataria**, respectivamente.
- Algodão só é selecionável quando existe um núcleo fechado selecionado e a raridade coincide. Os demais materiais permanecem inertes.

### 15.3 Limites da etapa J1

A fabricação de acessórios **ainda não existe**. J1 não define receitas, materiais, quantidades, tipos de acessório, atributos adicionais, prévia de fabricação, RPC, tabela ou chamada de fabricação. Esses detalhes ficam para a etapa J2. A Bigorna e a Alfaiataria não são alteradas por esta etapa.


## 16. Detalhe de núcleos revelados — D1

Todos os núcleos nas grades dos Baús das abas de produção (Bigorna, Alfaiataria e Joalheria), abertos ou fechados, usam a janela de ações do Baú do Lobby. Ao tocar no item, a janela oferece **Usar**, **Propriedades** e **Excluir**. Usar seleciona o núcleo na estação quando ele é compatível com aquela produção; quando não for compatível, a opção permanece desabilitada, mas Propriedades e Excluir continuam disponíveis. Propriedades abre os atributos no próprio painel de ações. Para núcleos fechados, Propriedades informa: “Núcleo fechado. Os atributos aparecem depois de revelar na Joalheria.” Não existe mais botão ⓘ separado.

No Baú do Lobby, o clique continua abrindo a janela de ações já existente, sem mudar o comportamento dos outros itens; em núcleos, a opção Detalhes apresenta as mesmas propriedades ou o aviso de núcleo fechado. Quando um núcleo entra no slot de materiais selecionados de uma estação, um cartão compacto e rolável continua mostrando os dados sem substituir os controles da receita.

- **Armas:** modelo (Espada, Arco, Cajado ou Bastão da Natureza), raridade, SURP quando existente e todos os atributos do núcleo. Os valores mantêm o formato já usado pela Joalheria (valor × WEAPON_CORE_POINTS_PER_VALUE, com uma casa decimal e vírgula). Atributos incompatíveis com o modelo aparecem riscados e identificados como “não conta nesta arma”. O detalhe informa que dano e efeito da arma são sorteados na fabricação.
- **Armaduras:** peça, raridade, SURP quando existente e prévia dos atributos a 1★, usando `armorAttributeValue` e o mesmo roll por atributo do painel de fabricação. A Bigorna apresenta Bronze; a Alfaiataria apresenta Couro; Joalheria e Baú do Lobby apresentam as duas opções.
- **Acessórios:** raridade, SURP quando existente e atributos no mesmo formato atualmente exibido pela Joalheria. D1 não define nem altera uma conversão de atributo de acessório.
- **Núcleos fechados:** não exibem atributos; a opção Propriedades mostra o aviso de que os atributos aparecem depois de revelar na Joalheria.

A interface não apresenta classificações “bom”, “médio” ou “ruim”. SURP é a única indicação de qualidade exibida. D1 é somente informativo: não altera valores, fórmulas, compatibilidade, receitas, custos, raridades, revelação, fabricação, persistência ou regras de jogo.
