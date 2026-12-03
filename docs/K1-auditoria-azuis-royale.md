# K1 — Auditoria de azuis Royale

Auditoria estática de `src/style.css` e das classes raiz dos componentes, sobre a `main` usada como base desta PR.

## Regra única de superfície

- **Moldura e faixa de cabeçalho:** `--rl-border` na moldura; `--rl-bg` no cabeçalho/faixa quando houver.
- **Superfície principal:** `--rl-panel`.
- **Superfícies internas secundárias:** `--rl-panel-soft`.
- **Cartões/slots de conteúdo:** `--rl-card`, texto `--rl-card-fg`, moldura `--rl-border`.
- Não criar cores: usar os tokens já definidos no tema Royale.

Tokens usados: `--rl-bg: #344d77`, `--rl-panel: #5d7fc8`, `--rl-panel-soft: #4a68a8`, `--rl-border: #1f3a6e`, `--rl-card: #eef5ff`.

## Inventário por tela

| Tela/modal | Classe raiz / superfície analisada | Fundo da superfície principal (antes) | Moldura (antes) | Origem antes | Divergência? |
|---|---|---|---|---|---|
| Lobby | `.lobby-screen` / cenário do lobby | `#222322` (carvão; cenário noturno) | Sem moldura azul | Cores fixas do cenário, intencionalmente fora do tema Royale | Não — não é superfície azul |
| Troca do Duo | `.duo-trade-dialog` | `--rl-bg` = `#344d77` | `--rl-border` = `#1f3a6e` | Tokens | **Sim** — usava o token escuro como superfície dominante; estações usam `--rl-panel` |
| Configurações / Menu do jogador | `.lobby-menu-dialog` | `#5d7fc8` | `#1f3a6e` | Hex fixo, embora os valores coincidissem com tokens | **Sim** — azul fixo em vez de tokens |
| Baú | `.side-page.bau-side` / `.bau-side-panel` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não. O portal de ação do Baú (`.bau-action-dialog`) é branco `#fffdf8`, não uma superfície azul |
| Amigos | `.side-page.friends-side` / `.friends-side-panel`; modal `.lobby-friends-modal` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Social | Não há página Social separada: o acesso Social abre a área Amigos | Mesmas superfícies de Amigos | Mesma moldura de Amigos | Tokens | Não — alias da página Amigos |
| Joalheria | `.jewelry-page` / `.jewelry-selection-zone`, `.jewelry-chest-zone` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Tecelagem / Alfaiataria | `.tailor-page` / `.forge-zone`, `.tailor-selection-zone` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Bigorna / Forja | `.forge-page` / `.forge-zone` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Cozinha | `.station-page-no-header:has(.cooking-kitchen)` / `.cooking-ingredient-workbench` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Notificações Duo | `.duo-notice-dialog` | Gradiente fixo `#1b3555 → #101f35` | `#6f91b8` | Cores fixas | **Sim** — fundo e moldura azuis fora dos tokens |
| Classes | `.side-page.classes-page` / `.side-page-panel` | `--rl-panel` = `#5d7fc8` | `--rl-border` = `#1f3a6e` | Tokens | Não |
| Perfil | `.lobby-profile-modal` (claro) e `.player-profile-modal` (carvão) | Gradiente branco `#fff → #f5f7fb` ou carvão `#262e28 → #181d1b` | Cinza translúcido, não azul | Cores fixas de temas próprios | Não — nenhuma superfície azul divergente |

## Correções aplicadas

| Área | Antes | Depois |
|---|---|---|
| Troca — janela principal | `--rl-bg` (`#344d77`) | `--rl-panel` (`#5d7fc8`) |
| Troca — cabeçalho | Sem faixa de superfície própria | `--rl-bg` (`#344d77`) |
| Troca — painéis internos | Mistura de `--rl-panel` e azuis `rgba(...)` fixos | `--rl-panel-soft` para painéis; `--rl-card` para slots; molduras `--rl-border` |
| Notificações Duo | Gradiente azul fixo e moldura `#6f91b8` | `--rl-panel`, moldura `--rl-border`, botões `--rl-bg` |
| Configurações | Hex fixos iguais aos tokens | `--rl-panel`, `--rl-border`, `--rl-card` e `--rl-bg` por variável |

Nenhuma regra de layout, dimensão, espaçamento ou posicionamento foi alterada deliberadamente.

## Capturas 360 px — antes/depois

**Não anexadas nesta PR.** A auditoria foi feita pela leitura do CSS no GitHub; o ambiente disponível nesta execução não forneceu navegador/preview do projeto para capturar a interface real em viewport de 360 px. Não substituí as capturas reais por mockups. As cores antes/depois acima são os valores efetivos encontrados e os valores aplicados no CSS.

## Validação solicitada

Não foi possível executar localmente nesta sessão: o ambiente não conseguiu resolver/acessar `github.com` para obter o checkout do repositório. Portanto, não há saída real para colar e os comandos permanecem **não executados**:

- `tsc -b` — não executado
- `npm run build` — não executado
- `npm run test:engine` — não executado
- `npm run test:audio` — não executado

Nenhuma alteração em banco, migrations, RPCs ou dados.
