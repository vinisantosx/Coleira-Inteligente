# Vitalar: saúde, localização, segurança e cuidado do pet

<img src="site/icones/icone.svg" alt="Logo do Vitalar: plaquinha de coleira com batimento e pata" width="96" />

**Vitalar** (vital + lar) é um projeto IoT de coleira inteligente: acompanha a saúde do pet, confere se ele está em casa, na área segura, e ajuda quem o encontrar a devolvê-lo.

Coleira com ESP32, GPS NEO-6M, sensor MAX30102 (batimentos e detecção de coleira no pet) e LED de alerta.
O foco desta versão é **monitorar os sinais do pet e conferir se ele está na zona segura**. A coleira sincroniza pelo Wi-Fi de casa com o Firebase (Firestore): batimentos, saúde comparada com o normal dele, coleira no pet, bateria e posição dentro da área.

**Sem localização em tempo real fora da área.** A coleira não tem chip de dados. Quando o pet sai da área, ela registra o ponto e a hora da saída, envia esse aviso e o LED passa a piscar. A partir daí, o diferencial é o **QR da coleira**: quem encontrar o pet escaneia, conta como ele está, envia a localização exata do próprio celular e conversa com o tutor pelo site. Rastreamento em tempo real (4G/LTE-M) fica como melhoria futura.

```
ESP32 (coleira) ──Wi-Fi──> Firestore <──> Site do tutor (Leaflet)
  sinais vitais,              ^
  área segura, saída          └── Página do QR (celular de quem achou o pet):
                                   localização exata, estado do pet, foto, conversa
```

## Pastas

| Pasta | Conteúdo |
|---|---|
| `modelo3d/` | Versão coleira: STLs, `coleira.py` e `coleira_montada.glb`. Versão peitoral (protótipo atual): `modelo3d/peitoral/` com `peitoral.py`, STLs em `out/` e visualizador em `visualizador/` |
| `firmware/coleira_esp32/` | Código da ESP32 (`coleira_esp32.ino`, `provisionamento.h` (Wi-Fi pelo celular e pareamento), `demo.h` (modo demonstração), `telegram.h`, `certificados.h` e o modelo `config.exemplo.h`) |
| `PILOTO.md` | Plano do piloto com tutores reais: questionário de entrada, métricas e o que coletar no app |
| `site/` | Painel do tutor (`index.html`, `script.js`), página do QR (`perdido.html`), rede do bairro para vizinhos (`bairro.html`), login (`conta.js`), dados (`perfil-dados.js`, `encontros.js`, `comunidade.js`, `comunidade-ui.js`) e `firestore.rules` |

## 1. Site: rodar já, sem coleira

1. Abra a pasta `site/` no VS Code e rode com a extensão **Live Server**. Como o `script.js` é um módulo, abrir o `index.html` com dois cliques não funciona.
2. Sem o Firebase configurado, o site entra em **modo simulação**. Use os botões "Simular fora da área", "Remover / colocar coleira" e "Iniciar fuga simulada".
3. Para mudar a casa, clique em "Mover a casa" e depois no mapa, ou arraste a casinha. Escolha o formato da área segura e clique em "Salvar área segura":
   - **Círculo:** a casa no centro e um raio (de 10 a 500 m). Rápido, mas num condomínio ou numa casa pequena o círculo pode incluir a rua ou o vizinho.
   - **Contorno do terreno:** o site começa com um retângulo em volta da casa. Arraste os cantos até o muro, toque no **+** no meio de um lado para criar um canto e toque num canto para removê-lo. Também dá para **Desenhar ponto a ponto**, tocando em cada canto do terreno (de 3 a 16 cantos). O site não deixa salvar um contorno que cruza a si mesmo e avisa quando a casa ficou fora dele ou quando a área está mais estreita que o erro do GPS.
   - **Desfazer** (ou Ctrl+Z) volta uma alteração por vez, e **Cancelar** descarta todas as alterações.
   - Os alertas só passam a usar a nova área depois de salvar.
   - Depois de salvar, um aviso com **Desfazer** fica alguns segundos na tela e restaura a área anterior.

## 2. Firebase (com login e regras de segurança)

1. Use o projeto que vocês já criaram (ou crie um em console.firebase.google.com), com o **Firestore Database** ativado.
2. Em *Authentication > Sign-in method*, ative **E-mail/senha** (tutores e vizinhos) e **Anônimo** (coleira e quem escaneia o QR, sem pedir dados).
3. Em *Firestore > Regras*, cole o conteúdo de `site/firestore.rules` e publique.
4. Em *Configurações do projeto > Seus apps*, copie o `firebaseConfig` para `site/firebase-config.js`.
5. Pronto: cada tutor cria a própria conta e cadastra os próprios pets pelo site (veja "Começar a usar"). Nada de `PET_ID` no código: o id de cada pet é sorteado no cadastro (ex.: `thor-7qgp`).

## Começar a usar (primeiros passos)

Quem abre o site pela primeira vez passa por seis passos. A lista aparece no Início e mostra o que falta; dá para parar e continuar depois.

1. **Criar conta:** e-mail e senha.
2. **Cadastrar o pet:** nome e espécie. Um tutor pode ter vários pets; troque pela lista abaixo do nome do pet, no menu lateral, ou em *Configurações > Coleira e pets*.
3. **Parear a coleira:** digite o código dela (ex.: `K7M2-Q9XP`). Ele vem numa etiqueta com a coleira e aparece também na página de configuração do Wi-Fi.
4. **Conectar a coleira ao Wi-Fi:** sem Wi-Fi salvo, a coleira cria a rede **Vitalar-XXXX** (LED piscando devagar). No celular, entre nela com a senha = código sem o traço; a página de configuração abre sozinha (ou acesse `192.168.4.1`). Escolha o Wi-Fi de casa (**2,4 GHz**) e salve. O site avisa quando a coleira aparecer.
5. **Desenhar a área segura:** no mapa, "Usar minha localização" marca a casa; depois desenhe o contorno do terreno.
6. **Imprimir o QR:** sai em 22 × 22 mm (tampa da coleira) e num cartão maior.

Os passos 3 e 4 funcionam em qualquer ordem: se o código for digitado antes, ele fica guardado e o pareamento termina sozinho quando a coleira se conectar.

**Como o pareamento é seguro** (regras do Firestore, testadas no emulador):
- a coleira entra com uma conta anônima só dela e registra o próprio UID em `pareamento/{codigo}`;
- só o dono do pet reivindica o código, e só uma vez; um código já pareado não pode ser pego por outra pessoa;
- ninguém lista os códigos: só lê quem já sabe o código exato;
- a coleira só grava os dados do pet dela; ao desfazer o pareamento (*Configurações > Coleira e pets*), ela perde o acesso na hora, percebe e volta a aguardar um novo pareamento.

Limite conhecido do protótipo: quem tiver o código impresso pode tentar parear primeiro. Por isso a etiqueta vai **dentro da caixa**, e não na coleira. Num produto, o código seria assinado na fábrica.

### Quem pode ver o quê

| Dado | Onde | Quem lê | Quem grava |
|---|---|---|---|
| Dono e coleira vinculada | `acesso/{pet}` | tutor | tutor |
| Estado da coleira (posição, batimentos, bateria) | `pets/{pet}` | tutor e coleira | coleira (e tutor pela área de testes) |
| Área segura, saúde, alertas | `pets/{pet}/config`, `/saude`, `/alertas` | tutor e coleira | coleira e tutor |
| Encontros pelo QR | `pets/{pet}/encontros` | tutor e quem criou | quem achou cria; tutor e quem achou conversam |
| Perfil do QR (nome, foto, recado, telefone, perdido) | `perfis/{pet}` | qualquer pessoa, só pelo id (não dá para listar) | tutor; a coleira só muda `perdido` |
| Rede do bairro | `vizinhos`, `bairro`, `denuncias` | ver "Rede de alerta do bairro" | |
| Selos de boa ação | `reconhecimentos` | qualquer pessoa logada (sem local nem contato) | só o dono do pet, por uma ajuda real |
| Modo passeio | `pets/{pet}/config/passeio` | tutor e coleira | só o tutor (`ate`, no máximo 4 h, e `em`) |
| Comando do modo demonstração | `pets/{pet}/config/demo` | tutor e coleira | só o tutor (`acao` + horário do servidor) |
| Pareamento da coleira | `pareamento/{codigo}` | quem sabe o código (não dá para listar) | a coleira grava o UID dela; o dono do pet reivindica uma vez |

A posição da coleira em casa revela o endereço, por isso ela nunca é pública. As regras foram testadas no emulador do Firebase com 186 casos (estranho, quem achou o pet, vizinho, coleira antiga, campos extras, área desenhada, fraude nos selos, pareamento nas duas ordens e tentativas de roubar um código, comandos do modo demonstração, modo passeio), e o site foi testado de ponta a ponta contra os emuladores.

**Testar com os emuladores (opcional):** `npx firebase emulators:start --only firestore,auth` (Firestore na porta 8089, Auth na 9099) e abra o site em `localhost` com `?emulador` no endereço.

## Modo pet perdido

1. No painel, em **Perfil e QR da coleira**, coloque a foto, o WhatsApp do tutor e um recado para quem encontrar o pet (cuidados, remédios, temperamento). Depois clique em **Salvar perfil**.
2. Clique em **Baixar QR**, imprima com 22 × 22 mm e cole no rebaixo da tampa. Gere o QR pelo site **publicado**: aberto pelo Live Server, ele aponta para um endereço que só existe no seu computador.
3. Se o pet sumir, clique em **Ativar modo perdido** e confirme. A partir daí:
   - o LED da coleira pisca em dupla, sem parar (fora da área ele já pisca sozinho);
   - a página do QR (`perdido.html`) mostra "Estou perdido!" e pede ajuda;
   - o botão **Pedir ajuda no WhatsApp** monta uma mensagem com a última posição e o link da página do QR, para mandar a vizinhos e grupos do bairro.
4. Quem escaneia o QR informa como o pet está (bem, assustado, machucado), onde ele vai ficar (comigo, no local, levei a um lugar), uma mensagem, nome, telefone e uma foto opcional. Ao tocar em **Avisar o tutor**, a página pega a **localização exata do celular** e cria um *encontro*.
5. **O status do pet muda para "Pet encontrado"** no painel (menu, faixa do topo, cartão do modo perdido e Início), com nome, telefone, hora, estado do pet e onde ele está de quem confirmou. Quem escanear o QR depois vê "Já me encontraram! Meu tutor foi avisado". O painel avisa na hora (som e notificação) e mostra o cartão do encontro no Início e em Pet perdido: ponto exato no mapa com o círculo de precisão, **Traçar rota até lá**, WhatsApp e ligação, estado do pet, foto e uma **conversa** com quem encontrou (respostas rápidas como "Estou a caminho!"). A pessoa vê as respostas na própria página do QR e pode atualizar a localização se mudar de lugar.
6. Quando estiver com o pet, clique em **Já estou com ele** (faixa do topo, cartão ou modo perdido). Os encontros são encerrados, o modo perdido desliga, o alerta do bairro é encerrado, o aviso some de todas as telas e a página do QR agradece. O histórico de alertas registra quem encontrou.

Fora da área, o painel mostra o aviso "saiu da área segura" com a hora e o **último ponto registrado**, além dos atalhos **Ativar modo perdido**, **Pedir ajuda no WhatsApp** e **Ocultar aviso** (esconde o aviso até a próxima saída).

No modo simulação, abra o painel e a `perdido.html` em duas abas do mesmo navegador: uma conversa com a outra. O botão "Alguém encontrou o pet", na área de testes, simula um encontro. Na simulação, quando o pet sai da área, a coleira para de sincronizar (como faria sem Wi-Fi) até ele voltar.

Coleções: `perfis/{pet}` (perfil público e o campo `perdido`), `encontros/{id}` (pet, lat, lng, precisao, achador {nome, telefone}, mensagem, estadoPet, ondeFica, foto, status aberto/a_caminho/resolvido, respostas [{de, texto, em}]) e avisos do tipo `avistamento` em `alertas`. Atualize as regras com o novo `site/firestore.rules`.

**Privacidade:** a página do QR é pública e mostra o telefone cadastrado. Coloque só o número que você aceita divulgar. Nome e telefone de quem encontrou ficam visíveis apenas para o tutor.

## Modo passeio

Para sair com o pet sem disparar o alerta de saída. No Início, toque em **Sair para passear** e escolha o tempo máximo (30 min, 1, 2 ou 3 horas).

1. **Ligue ainda em casa.** Longe do Wi-Fi a coleira não fica sabendo do passeio. Ela confere a cada 30 s, e o app só mostra **Pode sair** depois que ela confirmar.
2. **Durante o passeio:**
   - a saída fica registrada no histórico ("saiu para passear");
   - não há alarme, notificação, Telegram nem WhatsApp;
   - o LED dá uma piscada calma a cada 3 s, em vez do pisca rápido de "estou fora".
3. **O passeio acaba sozinho:**
   - quando o pet volta para a área segura;
   - quando o tempo acaba;
   - quando o modo perdido é ligado.

   Se o tempo acabar com o pet ainda fora, vira uma saída normal: alerta, LED de "estou fora" e banner no app. Um passeio esquecido nunca esconde uma fuga.

Segurança:
- O passeio fica em `pets/{pet}/config/passeio`, que só o tutor lê e grava e a coleira só lê.
- Ele nunca aparece na página do QR, então ninguém de fora fica sabendo que a casa está vazia.
- As regras do Firestore só aceitam até 4 horas.
- A coleira só considera o passeio com o relógio sincronizado. Sem hora certa, os alertas continuam normais.

## App no celular (PWA)

O site pode ser instalado como app, sem loja:

- **Android e computador (Chrome ou Edge):** botão **Instalar app** na barra lateral e em Configurações.
- **iPhone (Safari):** Compartilhar > Adicionar à Tela de Início (o passo a passo aparece em Configurações).

Instalado, ele abre pela tela inicial em tela cheia, com o ícone do Vitalar (a plaquinha com batimento), e tem atalhos para Mapa, Pet perdido e Rede do bairro (toque longo no ícone, no Android). Sem internet, abre com os últimos dados salvos e mostra "Sem internet" até a conexão voltar.

Arquivos: `site/manifest.webmanifest` (nome, cores, ícones), `site/sw.js` (guarda o site para abrir offline: arquivos do site pela rede primeiro, bibliotecas e mapa pela cópia salva; dados do Firebase nunca passam por ele), `site/pwa.js` (instalação e aviso de versão nova) e `site/icones/`. Com Firebase, os dados ficam guardados no aparelho pelo próprio Firestore (`persistentLocalCache`). Ao publicar uma versão nova, o app mostra "Há uma versão nova do site. Atualizar".

Para testar localmente sem o service worker, abra com `?semsw` no endereço. Próximo passo: notificações push com o app fechado (Firebase Cloud Messaging + Cloud Functions, plano Blaze).

## Configurações

No menu **Configurações** o tutor edita:

- **Pet:** foto, nome, espécie (cão, gato ou outro), raça, porte, cor e sinais, cuidados importantes e recado. Isso aparece na página do QR, para quem encontrar confirmar que é o pet certo. Em **Só você vê** ficam nascimento (o site calcula a idade), peso, sexo, castrado, microchip e veterinário, guardados em `pets/{pet}/config/ficha`.
- **Você:** nome, WhatsApp e se o WhatsApp aparece ou não na página do QR. Com Firebase, mostra o e-mail da conta e envia o link para trocar a senha. Fica em `tutores/{uid}`, que só o próprio tutor lê.
- **Aparência:** quatro paletas (Parque, Lavanda, que é a da primeira versão, Céu e Caramelo), o que mostrar quando não há foto (mascote cão ou gato pela espécie, ou a inicial), topo colorido na cor do estado, fundo com patinhas, títulos com letra arredondada, texto maior e reduzir animações. Muda na hora, fica salvo no navegador e, com Firebase, na conta (vale em outro aparelho).

Depois de atualizar o site, publique de novo o `site/firestore.rules` no Firebase: ele inclui `tutores` e os campos novos do perfil.

## Rede de alerta do bairro

Vizinhos que ajudam a trazer pets de volta. Fica no menu **Rede do bairro** do painel e em `bairro.html`, para quem não tem a coleira (o link vai no rodapé da página do QR e no botão **Convidar vizinhos**).

- **Entrar na rede:** apelido, bairro, região aproximada (pela localização do celular ou pela área segura) e raio de alerta de 1 a 3 km. Só é preciso aceitar as regras: não pedir dinheiro, não expor endereços e só publicar alertas verdadeiros.
- **Alerta do bairro:** ao ativar o modo perdido, o alerta é publicado sozinho (dá para desligar) para os vizinhos num raio de até 3 km. Ele mostra foto, nome, descrição e um círculo de ~1 km, nunca o endereço nem a posição da coleira.
- **Estou procurando:** o vizinho avisa que está ajudando; o tutor vê os apelidos.
- **Vi este pet:** envia a localização exata de onde viu e uma nota. **Só o tutor vê o ponto**, no mapa da rede, com rota.
- **Está comigo:** abre a página do QR do pet e segue o fluxo do encontro (status "Pet encontrado").
- **Compartilhar:** mensagem pronta para o WhatsApp do bairro, com o link público do QR.
- **Encerramento automático:** quando o tutor marca que está com o pet, o alerta sai da lista e entra no contador "pets que voltaram para casa".
- **Segurança:** dicas contra golpes (nunca pagar adiantado, pedir foto na hora, entrega em lugar público) e botão **Denunciar**, que grava em `denuncias` para moderação pelo console.

Como a privacidade é garantida (nas regras, não só na tela):

| Coleção | O que guarda | Quem lê |
|---|---|---|
| `vizinhos/{uid}` | apelido, bairro, quadrícula de ~1 km (`celula`), raio | só o próprio vizinho |
| `bairro/{pet}` | alerta: nome, foto, descrição, bairro, quadrícula, status | vizinhos da rede e o tutor |
| `bairro/{pet}/ajudantes/{uid}` | apelido de quem está procurando | vizinhos e o tutor |
| `bairro/{pet}/avistamentos/{id}` | ponto exato, nota | só o tutor e quem enviou |
| `denuncias/{id}` | motivo | ninguém pelo app (só o console) |

Só o dono de um pet com coleira pode publicar o alerta desse pet, e só um alerta por pet. A rede exige conta com e-mail (logins anônimos não veem nada). Os pets que estão em casa nunca aparecem.

Na simulação, a rede já vem com dois pets perdidos de exemplo. O botão **Vizinhos ajudando na busca** (área de testes) simula vizinhos procurando e um avistamento do seu pet.

## Selos de boa ação

Quem ajuda a recuperar um pet ganha um reconhecimento visível na plataforma. Quem dá o selo é o **tutor do pet**, nunca a própria pessoa:

- **Pelo QR:** depois de marcar o pet como encontrado, o encontro mostra **"Devolveu {pet}"** ou **"Ajudou a encontrar"**. Quem avisou pelo QR vê o selo na própria página do QR.
- **Na rede do bairro:** no alerta do pet (ativo ou recém-encerrado), cada vizinho que procurou junto ou disse onde viu aparece com um botão **Agradecer**.

| Selo | Como ganhar |
|---|---|
| Olhar Atento | Ajudar uma família a procurar o pet |
| Anjo dos Pets | Encontrar e devolver um pet |
| Guardião dos Animais | Ajudar 3 famílias diferentes |
| Protetor do Bairro | Ajudar 10 famílias diferentes |

O selo principal aparece ao lado do apelido nos alertas da rede do bairro, nos avistamentos e no encontro pelo QR. Cada pessoa vê os seus selos e o progresso em **Configurações > Seus selos de boa ação**.

**Contra fraude** (garantido pelas regras do Firestore, não só pelo app):
- Só o dono do pet reconhece alguém, e só por uma ajuda que existe: o encontro pelo QR, o avistamento ou o "estou procurando" daquele pet, feito por aquela pessoa.
- "Devolveu" só vale depois que o encontro foi encerrado (o pet voltou).
- Um reconhecimento por ajuda, sem edição, e ninguém reconhece a si mesmo.
- Os selos maiores contam **famílias diferentes**, então um tutor sozinho não consegue "fabricar" um Guardião.
- O reconhecimento não guarda local, telefone nem mensagem. O tutor pode retirar o que deu, e quem recebeu pode recusar.
- Quem avisou pelo QR sem conta e depois cria uma conta no mesmo celular mantém a identidade, e com ela os selos.

Na simulação, a **Área de testes** tem "Simular selos recebidos", e os vizinhos de exemplo já têm selos.

## Saúde comparada com o próprio pet

A coleira aprende como é o batimento em repouso **daquele** pet, em vez de usar limites fixos.

- **Repouso:** a coleira está no pet e ele ficou quase parado por 3 minutos, pelo GPS. Sem GPS, como dentro de casa, ela considera que ele está parado.
- **Minuto ativo:** um minuto em que ele andou mais de 25 m.
- **Distância:** a soma dos deslocamentos maiores que 8 m por minuto. Abaixo disso é tremida do GPS.
- **Resumo do dia:** a cada 5 minutos a coleira envia o resumo para `saude/{pet}_{AAAA-MM-DD}`.
- **Aprendizado:** à meia-noite, se o dia teve pelo menos 30 minutos de repouso medido, a média entra no "normal" do pet. É uma média móvel de cerca de 7 dias, guardada na memória da ESP32, então não se perde ao desligar.
- **Alerta:** depois de 3 dias aprendendo, a coleira avisa (site e WhatsApp) quando o batimento em repouso fica, por 8 a 10 minutos, mais de 20% acima ou abaixo do normal. A margem é maior se o pet costuma variar muito.

No site, a seção **Saúde e atividade** mostra:
- o batimento em repouso de agora contra a faixa normal dele;
- a atividade de hoje contra um dia normal;
- os gráficos dos últimos 14 dias, com os dias mais parados em laranja;
- um resumo em linguagem simples do que mudou.

Para testar sem hardware, use a área de testes: "Gerar 14 dias de histórico" e "Batimento fora do normal". Na simulação, cada segundo conta como 1 minuto da coleira, para acelerar a demonstração.

**Limitações:**
- É acompanhamento de tendência, não diagnóstico: o sensor é óptico e o pelo atrapalha a leitura.
- Sem acelerômetro, o repouso é deduzido pelo GPS. Um MPU6050 deixaria a detecção de repouso, sono e brincadeira muito mais precisa.

## Bot do Telegram (reaproveitado do projeto anterior)

O bot do projeto anterior (ESP32 + GPS + UniversalTelegramBot) agora faz parte da coleira, no arquivo `firmware/coleira_esp32/telegram.h`. Ele usa os mesmos dados que o site e funciona enquanto a coleira está no Wi-Fi.

| Botão / comando | O que faz |
|---|---|
| 📍 Localização · `/localizacao` | Pino da última posição registrada + link, precisão do GPS, distância de casa e se está dentro ou fora da área. |
| 🐾 Status · `/status` | Coleira no pet, batimentos, bateria, GPS, Wi-Fi |
| ❤️ Saúde · `/saude` | Batimento em repouso x normal dele, atividade do dia |
| 🚨 Pet perdido · `/perdido` | Liga o modo pet perdido: LED, site e página do QR |
| 🏠 Pet encontrado · `/encontrado` | Desliga o modo perdido |

A coleira também manda para todos os IDs autorizados os alertas de saída da área (com o último ponto registrado), coleira removida, bateria baixa e batimento fora do normal. Alertas gerados sem Wi-Fi ficam na fila e são enviados quando a coleira volta a conectar.

**Configuração (no `config.h`):**
1. No @BotFather, pegue o token **completo**, no formato `1234567890:AAH...`, e coloque em `TELEGRAM_TOKEN`.
2. Grave a coleira e mande `/start` para o bot: ele responde "Você não possui permissão. Seu ID é ...".
3. Coloque esse ID em `TELEGRAM_IDS`. Para mais de uma pessoa, separe os IDs por vírgula. Grave de novo.

**Biblioteca:** UniversalTelegramBot (Brian Lough), pelo Gerenciador de Bibliotecas. Ela usa o ArduinoJson; com a versão 7 aparecem avisos de "deprecated" na compilação, que podem ser ignorados.

O WhatsApp (CallMeBot) agora vem desligado (`WHATSAPP_ATIVO 0`), porque o Telegram já cobre os alertas. Dá para ligar os dois.

## 3. Firmware (Arduino IDE)

Segurança da coleira: ela entra no Firebase com uma conta anônima própria (o UID aparece no Monitor Serial para vincular no site) e confere o certificado do Google (`certificados.h`) e do Telegram em todas as conexões. Assim, ninguém na mesma rede Wi-Fi consegue se passar pelo servidor e roubar o acesso. Para trocar de coleira, cole o UID da nova; a antiga perde o acesso na hora.

1. Instale a placa **esp32** (Espressif) e escolha "ESP32 Dev Module".
2. Pelo Gerenciador de Bibliotecas, instale **UniversalTelegramBot**, **TinyGPSPlus**, **SparkFun MAX3010x Pulse and Proximity Sensor Library** e **ArduinoJson** (v7).
3. Copie `config.exemplo.h` para `config.h` e preencha `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` (os mesmos do site) e, se usar, o Telegram. **Wi-Fi e pet não vão mais no código:** são configurados pelo celular e pelo pareamento.
   - Coleira antiga: se o seu `config.h` ainda tiver `WIFI_SSID`, `WIFI_SENHA`, `PET_ID` e `PET_NOME`, eles continuam valendo enquanto a memória da coleira estiver vazia. Para usar o fluxo novo, apague (ou comente) essas quatro linhas.
   - Monitor Serial: `codigo` mostra o código e a rede; `config` abre a rede de configuração por 5 min; `esquecer` apaga Wi-Fi e pet (o código continua o mesmo).
4. Grave e abra o Monitor Serial (115200). A linha `[debug] IR ...` mostra o valor do sensor. Anote o valor com a coleira no pet e fora dele e ajuste `LIMIAR_PRESENCA_IR` entre os dois.

Como funciona: o núcleo 1 lê o GPS, o MAX30102 e a bateria e controla o LED. O núcleo 0 cuida do Wi-Fi e dos envios. Assim, as requisições HTTPS não atrapalham a leitura dos batimentos.

### Ligações

O protótipo atual é alimentado só pelo USB do notebook, sem bateria. Esquema completo, com as cores de fio sugeridas: abra `firmware/esquema/index.html` no navegador.

| ESP32 | Liga em | Observação |
|---|---|---|
| micro-USB | porta USB do notebook | alimenta tudo e grava o firmware (cabo de dados, sem hub) |
| 3V3 | GPS VCC e MAX30102 VIN | 3,3 V para os dois módulos |
| GND | GPS GND, MAX30102 GND e LED (−) | todos os GND juntos |
| GPIO16 (RX2) | GPS TX | cruzado: TX de um no RX do outro |
| GPIO17 (TX2) | GPS RX | |
| GPIO21 (SDA) | MAX30102 SDA | pelo cabo de 4 vias até a cápsula |
| GPIO22 (SCL) | MAX30102 SCL | pelo cabo de 4 vias até a cápsula |
| GPIO25 | resistor 220 Ω → LED (+) | LED (−) no GND |
| GPIO34 e VIN | nada | ficam livres sem bateria |

**No `config.h`, descomente `#define ALIMENTACAO_USB`.** Sem bateria, o pino 34 fica solto e daria leituras aleatórias, com alertas falsos de bateria baixa. Com essa linha, a placa não lê a bateria e o app mostra "USB". No modo demonstração (`MODO_DEMO`) isso já vem ligado.

Se um dia usar bateria, entram o TP4056 (LiPo em B+/B−), uma chave entre OUT+ e o VIN e um divisor 100 kΩ/100 kΩ no pino 34, e a linha `ALIMENTACAO_USB` sai do `config.h`. Nessa versão, nunca ligue o USB da ESP32 com a chave ligada: o USB carregaria a LiPo pelo VIN sem controle de carga.

**LED:** pisca devagar (1 s aceso, 1 s apagado) = rede de configuração aberta; duas piscadas a cada 2 s = conectada, falta parear; pisca-pisca duplo sem parar = modo pet perdido; rápido = fora da área.

### Quanto a coleira grava (cota do Firebase)

O plano grátis do Firebase tem 20.000 gravações e 50.000 leituras por dia. Antes, a coleira gravava o estado a cada 10 s (8.640 por dia) e só cabiam duas coleiras. Agora ela grava só quando algo muda:

| Envia na hora | Envia com intervalo mínimo | Sem novidade |
|---|---|---|
| saiu/voltou da área, coleira tirada/colocada, modo perdido, alerta de saúde | andou 30 m (a cada 30 s em casa; 15 s fora da área ou no modo perdido), bateria caiu 5 pontos, GPS perdeu/achou sinal | "estou viva" a cada 5 min |

Além disso, busca a área segura a cada 5 min, confere o modo perdido a cada 1 min e envia o resumo de saúde a cada 30 min. Num dia simulado (testado no código do firmware), a coleira faz **cerca de 300 gravações de estado** (uns 360 no total com saúde e alertas), o que dá umas **50 coleiras no plano grátis**. O site considera "sem sinal" depois de 7 min sem notícias. Os intervalos podem ser mudados no `config.h` (veja `config.exemplo.h`).

### Como a coleira decide que o pet saiu da área

A cada segundo, o núcleo 1 lê o GPS e calcula a distância até o limite da área segura: no círculo, a distância até a casa menos o raio; no contorno, o teste de "ponto dentro do polígono" (quantos lados uma linha a partir do pet cruza) e a distância até o lado mais próximo. Enquanto o pet anda dentro, a posição só atualiza o mapa (envio a cada 10 s pelo Wi-Fi). O aviso sai apenas quando o estado muda, com três proteções contra a imprecisão do GPS (5 a 15 m):

- **Margem:** "saiu" só conta a mais de 10 m além do limite e "voltou" só a mais de 10 m para dentro. Parado perto da borda, o pet não gera avisos em sequência. Em áreas pequenas a margem encolhe (no máximo 1/3 da "meia largura" da área: o raio, no círculo; 2 × área ÷ perímetro, no contorno).
- **Confirmação:** são precisas 5 leituras boas seguidas do mesmo lado (cerca de 5 s). O ponto enviado no aviso é o da primeira delas, onde o pet cruzou o limite.
- **Leituras ruins não decidem:** com menos de 5 satélites ou HDOP acima de 2,5 (erro de ~12 m ou mais), a posição aparece no mapa mas não muda o estado.

Para ajustar, defina no `config.h` (são opcionais): `MARGEM_AREA_M`, `CONFIRMA_LEITURAS`, `GPS_SATS_MIN` e `GPS_HDOP_MAX`. Dica: deixe a área **dentro do alcance do Wi-Fi**, para o aviso ser enviado enquanto ainda há sinal.

**Limite do GPS:** o contorno resolve o "círculo que pega a rua", mas não deixa o GPS mais preciso. Com lados de menos de ~20 m (um quintal pequeno), nenhum formato distingue com segurança dentro de fora. Nesses casos, combine com outro sinal de proximidade, como "a coleira perdeu o Wi-Fi de casa".

Formato salvo em `pets/{pet}/config/area`: `{ forma: 'circulo' | 'poligono', lat, lng, raio, pontos: [{ lat, lng }, ...] }`. No contorno, `lat`/`lng` é a casa e `raio` é o círculo que cobre o contorno (usado como reserva por firmwares antigos). As regras do Firestore aceitam de 3 a 16 cantos: acima de ~18 a regra estoura o limite de 1000 operações por verificação. **Publique o `site/firestore.rules` atualizado no console do Firebase**, senão o contorno não salva.

LED: pisca rápido quando o pet está fora da área (para quem encontrar o pet), uma piscada calma a cada 3 s quando ele está fora em passeio, uma piscada curta a cada 2 s enquanto procura satélites e a cada 5 s quando está tudo bem.

WhatsApp (CallMeBot): salve o número do CallMeBot nos contatos (o número atual está em callmebot.com) e mande "I allow callmebot to send me messages". A resposta traz a apikey.

## Modo demonstração (exposição)

Para apresentar a pulseira ligada no USB do notebook, dentro de um salão. Lá dentro o GPS não pega sinal e, mesmo que pegasse, a pulseira fica parada no estande. No modo demonstração **só a posição é simulada**: o firmware troca o GPS por uma rota calculada a partir da área segura salva no site. Todo o resto é o código de verdade: margem, confirmação de 5 leituras, círculo ou contorno, envio ao Firebase, alertas, Telegram, LED e modo perdido. O sensor de batimentos mede de verdade (o visitante põe o dedo).

**Ligar:** no `config.h`, descomente `#define MODO_DEMO` e grave. O Monitor Serial mostra `[demo] MODO DEMONSTRACAO`. Sem bateria, o app mostra "USB" no lugar da porcentagem.

| Comando | Monitor Serial | Botão BOOT | App (cartão no Início) | O que acontece |
|---|---|---|---|---|
| Sair | `demo sair` | toque curto | Sair da área | anda até 60 m além do limite; alerta em ~10 a 25 s |
| Voltar | `demo voltar` | toque curto (de novo) | Voltar para casa | volta e o alerta se encerra |
| Passeio | `demo passeio` | segurar 2 s | Passeio pelo quarteirão | sai, dá uma volta e volta (~2,5 min) |
| Recomeçar | `demo casa` | | Recomeçar em casa | volta na hora para o ponto de partida |
| GPS de verdade | `demo gps` | | Usar o GPS de verdade | perto de uma janela |

Pelo app, o comando vai para `pets/{pet}/config/demo` e a pulseira lê a cada 3 s. Um comando antigo, gravado antes de a pulseira ligar, é ignorado. No modo demonstração a pulseira envia o estado a cada poucos segundos (gasta mais gravações, só durante o evento), não transforma "tirou o dedo do sensor" em alerta (muitos visitantes) e marca as mensagens com "(demonstração)". O app mostra o selo "Posição simulada" no mapa e segue a posição ao vivo mesmo fora da área, coisa que uma coleira normal não faz, porque longe de casa ela fica sem Wi-Fi.

Sem `MODO_DEMO` nada disso é compilado: uma coleira de uso real nunca aceita posição falsa, nem pelo app.

**Ensaiar sem o hardware:** *Área de testes > Simular pulseira em modo demonstração*. O cartão aparece no Início e anda a mesma rota.

**Antes do evento:** configure o Firebase no `site/firebase-config.js`, publique o `firestore.rules` atualizado, desenhe a área em volta do local do evento e leve um roteador próprio ou use o celular como roteador. O Wi-Fi de eventos costuma ter página de login, e o ESP32 não passa por ela.

**Roteiro de 3 minutos:** (1) app com a área desenhada em volta do evento; (2) o visitante põe o dedo no sensor e vê o batimento; (3) *Sair da área*: alerta no app e no Telegram, LED piscando rápido; (4) ativar o modo perdido e mostrar a página do QR no celular do visitante; (5) *Voltar para casa*: o alerta se encerra.

## 4. Impressão e montagem

### Versão peitoral (protótipo atual)

A eletrônica vai numa case de 104 × 44 × 27 mm presa no **dorso do peitoral**, atrás da argola D: o GPS fica virado para o céu e o puxão da guia não bate na case. O MAX30102 vai numa cápsula por dentro do peitoral, encostado no peito, ligado por um cabo de 4 vias preso na borda das alças com 4 clipes.

- **Arquivos para imprimir:** `modelo3d/peitoral/out/` (6 STLs, já na posição de impressão; imprima 4 clipes). Medidas de cada peça em `modelo3d/peitoral/MEDIDAS.md`.
- **Já fatiado para a Ender 3 V2** (bico 0,4 mm, perfil oficial da Creality no PrusaSlicer): `modelo3d/peitoral/gcode/`. `00_mesa_completa.gcode` imprime tudo de uma vez (6 h 21 min, 59,8 g de PETG); os outros reimprimem uma peça só. PETG a 240 °C, mesa a 70 °C, 0,2 mm, 4 perímetros, 25% giroide, borda de 3 mm, sem suporte. Copie para o microSD. O perfil usado está em `gcode/perfil_ender3v2_petg.ini`.
- **Onde cada peça encaixa:** `out/montagem.3mf` (tudo no lugar) e `out/montagem_explodida.3mf` (camadas afastadas), com as peças, os componentes, parafusos, velcro e cabo, cada um com nome. Abrem no Cura, no PrusaSlicer e no Visualizador 3D do Windows.
- **Logo e nome:** a logo do Vitalar fica gravada na tampa (22 × 27 mm, 0,6 mm de fundo), ao lado do LED, e o nome "Vitalar" vai gravado na lateral esquerda da base. Dá para pintar o fundo da gravação com caneta permanente.
- **Novidades em relação à versão coleira:** abertura para a USB da ESP32 (gravar o firmware e ligar no notebook no modo demonstração), saída do cabo pela lateral com alívio de tensão por abraçadeira, aba de vedação nos lados longos da tampa, logo gravada na tampa com uma seta apontando para a cabeça do pet e clipe em U que serve em alça de qualquer largura.
- **Fixação:** tira de velcro de 20 a 25 mm pelas abas da case, por baixo da fita do peitoral que corre no dorso; outra tira pelas abas da cápsula, em volta da parte do peito.
- **Antes de imprimir:** a ESP32 e o GPS precisam estar **sem barra de pinos** (fios soldados direto); a bateria 803040 deve ter até 8,3 mm; o clipe aperta fitas de 2 mm (`ALCA_E`).
- **Visualizador:** abra `modelo3d/peitoral/visualizador/index.html` pelo Live Server para ver o conjunto no peitoral e a case aberta em camadas.
- **Mudar medidas:** edite o topo de `modelo3d/peitoral/peitoral.py` e rode `pip install manifold3d trimesh numpy` e `python peitoral.py`. Ele gera os STLs de novo e grava a checagem de colisões em `out/checagem.json`.

### Versão coleira (anterior)

Veja o visualizador 3D (lista de materiais, ligações e passo a passo). Resumo: PETG, camada de 0,2 mm, 4 perímetros, 25% de preenchimento, sem suporte. Imprima 4 clipes de cabo.
Para mudar medidas (fita mais larga, outra bateria), edite os parâmetros no topo de `modelo3d/coleira.py` e rode `pip install manifold3d trimesh` e depois `python coleira.py`.

## Limitações do protótipo

- **Sem tempo real fora da área (decisão de projeto):** a coleira só sincroniza pelo Wi-Fi. Fora da área, o site mostra o último ponto registrado e a ajuda vem pelo QR. Melhoria futura: módulo 4G/LTE-M (por exemplo, SIM7080G) ou LoRa para rastrear em tempo real.
- **Bateria:** com 1000 mAh, a autonomia estimada fica entre 8 e 10 h com o GPS sempre ligado.
- **Batimentos:** o sensor é óptico e falha em pelo denso. A leitura é uma estimativa.
- **Tamanho:** o módulo principal (80 × 44 × 27 mm, ~120 g) serve para cães médios e grandes. Para gatos e cães pequenos, use um ESP32-C3 SuperMini e uma bateria menor.
- **Segurança:** login, regras por dono e certificados já estão no projeto. Ainda faltam, para uso aberto ao público: limite de envios por pessoa (App Check ou Cloud Functions, plano Blaze), moderação ativa das denúncias e notificação push com o site fechado (Cloud Messaging). Hoje o aviso de pet perdido perto chega enquanto o site está aberto.

## Conta, privacidade e termos

A tela de entrada (`site/conta.js`) aparece no painel e na rede do bairro, com três abas: **Entrar**, **Criar conta** e **Esqueci a senha**.

- **Criar conta:** pede nome, e-mail, senha e senha repetida. A senha precisa ter pelo menos 8 caracteres, com letras e números, não pode ser muito usada nem conter o e-mail, e um medidor mostra a força dela. Também é preciso aceitar os Termos de uso e a Política de privacidade e declarar ter 18 anos ou mais. O Firebase envia um e-mail de confirmação.
- **Aceite registrado:** fica em `contas/{uid}` (nome, versão dos termos, versão da privacidade e data do servidor). Só a própria pessoa lê e grava.
- **Termos atualizados:** as versões ficam em `site/politicas.js`. Ao mudar `termos.html` ou `privacidade.html` de forma importante, troque a data lá. Na próxima entrada, todos precisam aceitar de novo antes de usar o app.
- **Proteções:** 30 s de espera depois de 5 senhas erradas; "Esqueci a senha" dá a mesma resposta exista ou não a conta (ninguém descobre e-mails cadastrados); com "Manter conectado" desmarcado, a sessão vale só naquela aba.
- **Configurações > Conta e privacidade:** mostra o e-mail (confirmado ou não), a versão dos termos aceita e os botões para reenviar a confirmação, trocar a senha e sair.
- **Sem o Firebase configurado,** a mesma tela aparece em **modo de teste**: a conta fica só no navegador (a senha é guardada com resumo e sal, nunca em texto) e há o botão "Explorar sem conta". Para os testes automáticos, `?semlogin` pula a tela; isso não vale com o Firebase.
- **Páginas `privacidade.html` e `termos.html`:** são um ponto de partida baseado na LGPD. **Antes de publicar para o público, preencha o e-mail de contato (marcado em amarelo) e revise o texto com um advogado.**

## Segurança (checklist do MVP)

Proteções que já estão no código:
- **Regras do Firestore** negam tudo o que não está liberado, validam cada campo e usam o horário do servidor. Os testes cobrem estranhos, outros tutores e coleiras de outros pets.
- **Fotos só embutidas** (`data:image/...;base64`): um link externo deixaria quem envia descobrir o IP de quem abre.
- **Selos:** cada pessoa vê os próprios selos. Os dos outros, só quem está na rede do bairro.
- **Política de segurança de conteúdo (CSP)** nas três páginas: só roda script do próprio site, do Leaflet e do Firebase. **Se mudar o script de aparência no topo do `index.html` ou do `bairro.html`, gere de novo o hash `sha256-...` da CSP**, senão a aparência para de carregar.
- **Sem script de terceiros sem verificação:** o Leaflet tem verificação de integridade e o gerador de QR é servido daqui (`site/qrcode.js`).
- **Id do pet com 8 caracteres sorteados,** difícil de adivinhar.
- **Firmware:** confere o certificado do Google e do Telegram (nada de `setInsecure`) e só obedece aos IDs do Telegram autorizados.

Configurações que só você pode fazer, fora do código:
- [ ] Tirar o `config.h` do Git: `git rm --cached firmware/coleira_esp32/config.h`.
- [ ] No Google Cloud, restringir a chave de API do site aos domínios do site e às APIs do Firebase. A coleira precisa de uma chave própria, sem restrição de domínio.
- [ ] Em Authentication, deixar só os domínios usados, ligar a proteção contra enumeração de e-mails e exigir senha forte.
- [ ] No GitHub, ligar o *secret scanning* com *push protection* e proteger a branch `main`.
- [ ] Antes de abrir ao público: App Check, alerta de orçamento no Google Cloud e criptografia da memória do ESP32.

## Melhorias futuras para comercialização

O que falta para o Vitalar sair do protótipo e ser vendido. Antes de investir nestes pontos, o [plano do piloto](PILOTO.md) testa com tutores reais se o produto resolve o problema e quanto eles pagariam.

### Posicionamento
- **Vender pelo diferencial, não como "mais um rastreador":** aviso na hora da fuga, rede de vizinhos, plaquinha QR, saúde comparada com o próprio pet e nenhuma mensalidade obrigatória.
- **Ser honesto sobre o alcance:** sem chip de dados, a coleira não rastreia o pet ao vivo longe de casa. A comunicação do produto precisa deixar isso claro.

### Alcance fora de casa
- **Versão premium com LTE-M/NB-IoT** (por exemplo, Nordic nRF9151 ou SIM7080G), com mensalidade para cobrir o chip de dados.
- **Integração com as redes de achados do Google (Find Hub) e da Apple (Find My):** o celular de qualquer pessoa por perto informa onde está a coleira. Exige entrar nos programas de certificação dessas empresas.

### Hardware de produto
- **Placa própria (PCB):** ESP32-C3/S3 em módulo, GPS u-blox MAX-M10S, acelerômetro (LIS2DW12 ou BMI270) e carregador USB-C. Meta de tamanho: cerca de 50 × 30 × 15 mm e 30 a 35 g.
- **Bateria de vários dias:** desligar o GPS em casa quando a coleira estiver no Wi-Fi e parada, com o acelerômetro acordando o GPS se o pet se mexer.
- **Caixa resistente:** à prova d'água (meta IP67), que aguente mordida e impacto, sem cantos que machuquem o pet.
- **Sensor de batimento confiável através do pelo,** ou trocar por medição por movimento durante o sono.
- **Atualização do firmware pelo ar (OTA) e diagnóstico remoto.**

### Regulamentação e jurídico
- **Homologação na Anatel:** obrigatória para vender qualquer produto com Wi-Fi ou Bluetooth no Brasil. Usar módulos com certificado ajuda, mas o produto final passa pelo processo.
- **LGPD:** política de privacidade, consentimento, exclusão de conta pelo próprio app e prazo para apagar dados. Localização é dado pessoal sensível.
- **Código de Defesa do Consumidor:** garantia, troca, manual em português e suporte ao cliente.
- **Saúde do pet:** comunicar como "acompanhamento" e "alerta para levar ao veterinário", nunca como diagnóstico.
- **Marca e patentes:** registrar a marca "Vitalar" no INPI e checar patentes antes de lançar.

### Software e operação
- **Notificação push com o app fechado** (Firebase Cloud Messaging) e aviso de coleira sem sinal ou com bateria baixa.
- **Proteção contra abuso:** App Check, limites por pessoa e moderação das denúncias (Cloud Functions, plano Blaze).
- **Ambientes separados de teste e de produção,** com testes automáticos rodando a cada mudança (CI).
- **Vários tutores por pet, histórico longo e relatório em PDF para o veterinário** (base do plano premium).
- **Custos de nuvem por coleira acompanhados** (gravações e leituras do Firestore) para o preço cobrir a operação.

### Negócio
- **Custo de produção por coleira** comparado com o preço que o piloto mostrar que o tutor aceita.
- **Plaquinha QR como produto de entrada:** sem rádio, não precisa de homologação e pode ser vendida antes da coleira.
- **Parcerias B2B:** clínicas veterinárias, creches e hotéis, planos de saúde pet e ONGs de adoção.
