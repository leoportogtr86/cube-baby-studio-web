# Cube Baby Studio Web

**Site no GitHub Pages:** [Abrir Cube Baby Studio Web](https://leoportogtr86.github.io/cube-baby-studio-web/)

Versão web 0.3.0: editor artístico, biblioteca local, IR Studio, MIDI Lab, NAM Studio e conexão USB com leituras e envio temporário opcional. O app macOS permanece independente. Não há gravação persistente ou firmware na web.

## Executar localmente

Requer Node.js 22+ e Python 3.9+. Não há pacotes npm a instalar.

```sh
npm run check
npm run dev
```

Abra **http://localhost:4173**. O servidor expõe somente `dist/`, sem acesso aos backups físicos do projeto nativo. Para outra porta: `python3 scripts/serve.py --port 4174`.

`npm run build` gera arquivos estáticos em `dist/`, adequados a hospedagem HTTPS. Não abra `index.html` por `file://`: os módulos, o armazenamento e Web MIDI precisam de uma origem web. O site não tem backend nem sincronização de timbres.

## Usar

- **Editor:** selecione o alvo A/B/C e um dos cinco blocos, ou mostre os 13 controles. Sliders, teclado e números exatos editam o rascunho; o envio opcional à RAM transmite novos movimentos quando habilitado. Os valores são brutos do perfil upstream; bytes desconhecidos são preservados. A seleção de slot não muda o preset físico ativo.
- **Biblioteca:** salve, edite metadados, busque, duplique, exclua, importe e exporte JSON. Importar cria novos IDs e preserva os registros existentes. Abrir um preset pede confirmação antes de substituir o rascunho do slot.
- **IR Studio:** importe RIFF/WAVE PCM 8/16/24/32 bits ou Float32, mono ou estéreo, até 20 MB. A conversão faz média dos canais e resampling com filtro sinc para 48 kHz, recorta a janela de 512 amostras e completa com zeros. Exporte WAV Float32 ou ouça a resposta de impulso. Não é uma simulação do som da guitarra, nem promessa de equivalência ao resampler AVFoundation.
- **MIDI Lab:** registra os últimos 1000 eventos da conexão USB e exporta JSONL. Simulação não gera mensagens físicas falsas.
- **Ajustes:** exporte o banco físico preservado, peça persistência de armazenamento e retorne à demonstração local.

Para USB, use inicialmente Chrome ou Edge desktop. Clique **Conectar USB**, conceda acesso MIDI com SysEx, selecione explicitamente entrada e saída e inicie **Identificar e ler banco**. A sessão exige `SINCO-CubeBaby`, aguarda 80 ms e lê os 48 bytes do banco. IR é lido em blocos de até 113 bytes até completar 4096 bytes. Só o setor completo fica disponível para exportação. O perfil upstream descreve oito alvos IR; a evidência nativa local cobre leitura do IR 1.

Timeout, desconexão e identidade desconhecida encerram a sessão. Não há repetição automática. Outras respostas não satisfazem um pedido com endereço ou tamanho diferente. Uma operação por vez. Nenhum método público permite enviar SysEx arbitrário.

Web MIDI depende do navegador, da permissão e dos endpoints disponibilizados pelo sistema. Safari não oferece Web MIDI nativo; as funções locais continuam disponíveis. Conectividade móvel não foi validada. Os testes automatizados não acessam hardware.

## Arquivos e armazenamento

Presets usam o esquema 1 do app nativo: `preset` ou `presets`, UUID, datas numéricas em segundos desde 2001-01-01, parâmetros indexados por offset e `devicePayload` Base64. O perfil usa o commit auditado ou `simulated`. Campos JSON adicionais e payloads de perfis desconhecidos são preservados na biblioteca; perfis desconhecidos não são aplicados ao rascunho. Metadados são independentes dos bytes do dispositivo.

A biblioteca usa transações IndexedDB, inclusive entre abas. O rascunho é salvo em localStorage com origem separada por slot. Biblioteca inválida não é silenciosamente substituída. Limites: arquivo de 20 MB, 10.000 presets, payload de 1 MB por preset.

O service worker guarda os arquivos da interface para reabertura offline depois da primeira carga e instalação bem-sucedida. Mudanças ficam aguardando o fechamento das abas antigas; não há atualização forçada durante sessão MIDI. As bibliotecas pertencem à origem: localhost e o site hospedado têm coleções separadas. Limpar dados do navegador pode apagar tudo; mantenha exportações.

Backups USB exportados seguem o esquema do app nativo, com perfil, bytes e slot de IR em base 1. O banco exportado é o snapshot da leitura física, separado do rascunho editado. Isso não constitui um ensaio de restauração ou gravação.

## Organização e verificação

- `src/protocol.mjs`: codec puro, perfil, edição local, plano IR de leitura.
- `src/session.mjs`: sessão Web MIDI com correlação de resposta, exclusão de operações, geração de conexão e timeouts.
- `src/library.mjs`: esquema de presets e persistência transacional.
- `src/audio.mjs`: WAV, conversão e exportação independentes de plataforma.
- `src/app.mjs`: apresentação e composição dos adaptadores.
- `tests/`: testes Node, fixtures rastreadas e transporte MIDI falso; não enviam ao pedal.

`npm test` executa testes de equivalência byte a byte, corrupção, preservação de dados, restrição de comandos, desconexão, timeout, esquema JSON e áudio. Ver [estado e limitações](../docs/STATUS.md) e [decisão arquitetural](../docs/adr/005-web-readonly.md) no repositório principal. A cópia de avisos MIT é distribuída no build. A licença do Studio continua a definir pelo proprietário.

## Intercâmbio com o Swift

No checkout completo, com macOS e Swift 6, execute:

```sh
npm run check:native
```

Em uma sessão gerenciada que bloqueia o sandbox interno SwiftPM, use
`CUBE_SWIFT_DISABLE_SANDBOX=1 npm run check:native`. O comando cria apenas dados
sintéticos temporários, chama a biblioteca real `PresetLibrary` por Swift Testing
e verifica os dois percursos: Web → Swift → Web e Swift → Web → Swift. A pasta
temporária é removida ao terminar, inclusive em falha. Não acessa MIDI nem a
biblioteca pessoal do app.

O ensaio cobre arquivos individuais e bibliotecas, preservação dos registros
existentes, novos UUIDs na importação, datas Foundation, Unicode, parâmetros
extras, payloads desconhecidos e edição de um parâmetro sem alterar os outros
bytes. O teste Swift é opt-in para manter `swift test` independente do Node.

Na 0.1.1, os limites de metadados contam grafemas, como `String.count` do Swift.
Nome aceita 120, categoria 80 e notas 10.000 caracteres visíveis. Duplicação não
corta emojis ou sequências de acentos combinados. As versões Unicode dos motores
podem diferir para caracteres recém-introduzidos; o ensaio cobre emojis, seletores
de apresentação e acentos combinados utilizados nos testes.

## Visual artístico e modulação por efeito

A 0.2.0 usa ilustrações originais em nanquim/guache, papel texturizado, fontes
editoriais auto-hospedadas e seletores de pedais. As artes não são controles
físicos; selecionar um pedal abre seus controles HTML acessíveis. O inspetor
preserva teclado e valores exatos para os parâmetros numéricos.

Na modulação, escolha **Chorus**, **Phaser** ou **Desligado**, com sete posições
de ajuste quando ligado. Arte, nome e título do inspetor acompanham a escolha.
Internamente continuam sendo um único byte: 0–6, 9–15 e 7–8, respectivamente.
A interface preserva os dois valores desligados e valores desconhecidos até
uma escolha explícita. O último ajuste de cada efeito é lembrado por slot durante
a sessão; não é um parâmetro extra do pedal nem uma unidade física inferida.

Todas as ilustrações e fontes entram no cache offline do build. Créditos e
licenças estão em `assets/ARTWORK.md`, `assets/fonts/SOURCES.json` e nos avisos.

## Envio temporário ao pedal — 0.3.0

Conecte USB e leia o banco. No Editor, selecione o mesmo A/B/C ativo fisicamente
no pedal e habilite **Enviar ajustes ao pedal · RAM**. Mova novamente um controle:
valores editados antes da ativação não são enviados. O modo não persiste entre
conexões e desliga ao mudar slot, abrir um preset, recarregar o banco ou falhar.
Desligar descarta ajustes pendentes; não desfaz mensagens já transmitidas.

Movimentos rápidos são consolidados por parâmetro; os envios são serializados.
Cada ajuste identifica novamente o pedal e aguarda 80 ms antes do comando RAM
limitado ao slot e parâmetro documentados. Leituras ficam indisponíveis durante
o envio para evitar concorrência. O MIDI Lab registra o ACK bruto, que informa
recebimento e não comprova efeito sonoro. Timeout encerra a sessão e descarta a
fila, sem repetição automática. Não existe envio arbitrário, banco persistente,
IR persistente ou firmware neste fluxo. B/C e resultado audível precisam de ensaio
físico. A identidade não determina a versão de firmware.

## NAM Studio — 0.3.0

**Processamento de áudio no computador. O modelo não é enviado à Cube Baby.**
Abra um arquivo `.nam` local (até 20 MB), escolha WAV ou entrada de áudio e clique
**Iniciar NAM**. O modelo é carregado pelo motor real WASM/AudioWorklet antes de
conectar áudio; arquiteturas incompatíveis apresentam erro, sem sucesso simulado.
A2 foi exercitado com fixture sintética de silêncio, não com timbre comercial.
Não há garantia de suporte universal aos modelos NAM.

Entrada ao vivo solicita permissão de microfone/interface somente ao iniciar.
**Parar** libera a entrada e encerra o grafo; fechar a página também encerra.
Comece com saída baixa. O seletor lista entradas fornecidas pelo navegador.
Arquivos e áudio permanecem no navegador; não há upload, persistência do modelo
ou encaminhamento ao MIDI. NAM não inclui automaticamente os efeitos ou IR da
Cube Baby. Latência e som em interface física ainda não foram medidos.
O runtime versionado e suas licenças estão em `assets/nam/`.


[Visitar o site publicado](https://cube-baby-studio-web.leoporto.chatgpt.site)

## Sobre esta cópia

Exportação do código da versão 4 do site. Este repositório não altera nem republica o site hospedado e não inclui credenciais nem dados de produção.
