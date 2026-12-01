# Trava de orientação (O1)

O app Android usa `@capacitor/screen-orientation@^7.0.4`, compatível com a linha Capacitor 7. O plugin é registrado pelo Capacitor durante `npx cap sync android`.

## Comportamento

- Todas as páginas do lobby (incluindo Arsenal, Baú, Social, Status, Ranking e estações) solicitam `portrait`.
- Ao montar a partida, `landscapeMode` ligado solicita `landscape`; desligado solicita `portrait`.
- Ao voltar ao lobby após morte, abandono ou término, solicita `portrait`, mesmo que a preferência horizontal continue salva para a próxima partida.
- A preferência fica no armazenamento local do aparelho e começa desligada.
- O aviso `.lobby-orientation-guard` só aparece no Android nativo, dentro do lobby, depois da tentativa de trava, se a trava falhar ou se o aparelho continuar em paisagem. Não aparece durante a partida nem na Web/desktop.
- Falhas na Web ou durante a partida geram apenas `console.warn`; a API Web não garante a trava. Navegadores podem bloquear `screen.orientation.lock()` conforme plataforma, contexto e fullscreen.

## Pontos de chamada

- `src/App.tsx`: um `useLayoutEffect` dependente de `showStart` e `landscapeMode` escolhe `lockPortrait()` ou `lockLandscape()`. Isso atende início solo/Duo e retorno ao lobby por morte/abandono.
- `toggleLandscapeMode`: alterna e persiste a preferência; a aplicação da trava fica centralizada no efeito.
- `fullscreenchange`: só trata saída de tela cheia no navegador; não destrava nem altera a preferência no Android.
- `src/game/screenOrientation.ts`: centraliza a implementação, com adaptador injetável para o smoke test sem carregar o proxy nativo no Node.

## Distribuição e validação

**É necessário gerar e instalar um NOVO APK** para incluir o plugin nativo. APKs anteriores não terão o plugin registrado. A Web continua sem lock garantido e depende de `screen.orientation.lock()` quando o navegador oferece suporte.

A `main` não contém `package-lock.json`; por isso não há lockfile existente para atualizar neste PR. O fluxo Android executa `npm install` antes de `npx cap sync android`. O smoke test é `node tools/screen-orientation-smoke-test.mjs`.
