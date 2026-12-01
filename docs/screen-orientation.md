# Trava de orientação (O1)

O app Android usa `@capacitor/screen-orientation@^7.0.4`, compatível com a linha Capacitor 7. O plugin é registrado automaticamente pelo Capacitor durante `npx cap sync android`; a preparação customizada em `tools/prepare-android.mjs` não precisa editar o Manifesto para esse plugin.

## Comportamento

- Todas as páginas do lobby (incluindo Arsenal, Baú, Social, Status, Ranking e estações) solicitam `portrait`.
- Ao montar a partida, `landscapeMode` ligado solicita `landscape`; desligado solicita `portrait`.
- Ao voltar ao lobby após morte, abandono ou término, solicita `portrait`, mesmo que a preferência horizontal continue salva para a próxima partida.
- A preferência fica no armazenamento local do aparelho e começa desligada.
- O overlay de orientação cobre a tela do lobby enquanto a trava portrait é aplicada e permanece visível quando a trava falha.
- No navegador, o botão existente solicita tela cheia quando suportada e usa `screen.orientation.lock()`. O aviso de lobby deitado continua sendo o fallback quando o navegador não consegue travar a orientação.

## Pontos de chamada

- `src/App.tsx`: um `useLayoutEffect` dependente de `showStart` e `landscapeMode` escolhe `lockPortrait()` ou `lockLandscape()`. Isso atende início solo/Duo e retorno ao lobby por morte/abandono.
- `toggleLandscapeMode`: apenas alterna e persiste a preferência; a aplicação da trava fica centralizada no efeito.
- `fullscreenchange`: só trata saída de tela cheia no navegador; não destrava nem altera a preferência no Android.
- `src/game/screenOrientation.ts`: única implementação dos quatro métodos de orientação; falhas geram `console.warn`.

## Distribuição e validação

**É necessário gerar e instalar um NOVO APK** para incluir o plugin nativo. Um APK antigo não terá o plugin registrado. No navegador não há trava nativa; permanece a API Web e o aviso visual de orientação.

A `main` atual não contém `package-lock.json`; por isso não há lockfile existente para atualizar neste PR. O fluxo Android executa `npm install` antes de `npx cap sync android`. O smoke test manual do módulo é `node --experimental-strip-types tools/screen-orientation-smoke-test.mjs`.
