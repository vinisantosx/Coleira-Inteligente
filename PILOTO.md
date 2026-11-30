# Plano do piloto do Vitalar

**Objetivo:** antes de investir em placa própria, homologação e produção, descobrir com tutores reais se o Vitalar resolve um problema que eles têm, se funciona bem fora do laboratório e quanto pagariam por ele.

| | |
|---|---|
| Participantes | 20 a 30 tutores (cerca de 15 coleiras e o restante só com a plaquinha QR) |
| Duração | 6 semanas: 1 de instalação, 4 de uso e 1 de encerramento |
| Onde | 1 ou 2 bairros, para a rede do bairro ter vizinhos suficientes |
| Custo principal | coleiras do protótipo, plaquinhas impressas e o plano do Firebase |
| Resultado | um relatório com as métricas abaixo e a decisão: seguir, ajustar ou parar |

## 1. Perguntas que o piloto precisa responder

1. **Problema:** o tutor se preocupa de verdade com fuga e com a saúde do pet, a ponto de usar uma coleira todo dia?
2. **Funcionamento:** os alertas chegam na hora certa, sem alarmes falsos demais? Quanto dura a bateria no dia a dia?
3. **Rede do bairro:** vizinhos entram, ajudam e voltam? Os selos motivam?
4. **Preço:** quanto o tutor pagaria pela coleira, pela plaquinha e por um plano premium?
5. **Prioridade:** o que mais faz falta (alcance fora de casa, bateria, tamanho, saúde)?

## 2. Quem participa

**Critérios para entrar:**
- cão ou gato que sai de casa, que já fugiu alguma vez ou que mora em casa com portão;
- Wi-Fi em casa e celular com internet;
- tutor maior de 18 anos que aceita o termo de consentimento (veja a seção 7);
- mistura de perfis: casa e apartamento, cães grandes e pequenos, pelo menos 3 gatos, pelo menos 3 pets idosos (para a parte de saúde).

**Quem fica de fora nesta fase:** pets com problema cardíaco em tratamento (o sensor não substitui o acompanhamento veterinário) e animais muito pequenos para o tamanho atual da coleira.

**Recrutamento:** clínica veterinária parceira, pet shop do bairro, grupos de tutores e a própria plaquinha QR.

## 3. Questionário de entrada

Leva cerca de 5 minutos e é respondido antes de receber a coleira. Pode ser um formulário (Google Forms ou similar) com o link no convite.

### Sobre o tutor
1. Idade: 18–24 / 25–34 / 35–44 / 45–59 / 60+
2. Mora em: casa com quintal / casa sem quintal / apartamento / condomínio de casas / sítio ou chácara
3. Quantas pessoas cuidam do pet? 1 / 2 / 3 ou mais
4. Celular: Android / iPhone
5. Tem Wi-Fi em casa que alcança o quintal ou a área do pet? Sim / Não / Não sei

### Sobre o pet
6. Espécie: cão / gato / outro
7. Porte: mini (até 5 kg) / pequeno (5–10 kg) / médio (10–25 kg) / grande (25 kg ou mais)
8. Idade: filhote (até 1 ano) / adulto (1–7) / idoso (8+)
9. Usa coleira o tempo todo? Sim / Só para passear / Não usa
10. Tem microchip? Sim / Não / Não sei
11. Tem alguma doença em acompanhamento? Não / Sim. Qual?

### Fugas e perdas
12. O pet já fugiu ou se perdeu? Nunca / 1 vez / 2 a 3 vezes / mais de 3 vezes
13. Se sim, quanto tempo levou para encontrar? Menos de 1 h / 1 a 6 h / 6 a 24 h / mais de 1 dia / não encontrou
14. Como encontrou? Procurou sozinho / vizinhos avisaram / redes sociais / plaquinha com telefone / outro
15. De 0 a 10, quanto você se preocupa com o pet fugir?

### Saúde
16. Com que frequência vai ao veterinário? Só quando adoece / 1 vez por ano / 2 ou mais vezes por ano
17. Já percebeu tarde demais que o pet estava doente? Sim / Não / Não sei
18. De 0 a 10, quanto vale para você acompanhar atividade, sono e batimentos do pet?

### Tecnologia e preço
19. Já usou rastreador, AirTag ou plaquinha com QR no pet? Não / Plaquinha comum / Bluetooth (AirTag e parecidos) / GPS com chip / outro
20. Quanto pagaria por uma coleira que avisa quando o pet sai de casa e acompanha a saúde? Até R$ 100 / R$ 100–200 / R$ 200–350 / R$ 350–500 / mais de R$ 500
21. Pagaria uma mensalidade por recursos extras (histórico longo, relatório para o veterinário, vários tutores)? Não / Até R$ 10 / R$ 10–20 / R$ 20–30 / mais de R$ 30
22. Pagaria uma plaquinha QR (sem eletrônica) que avisa você quando alguém encontra o pet? Não / Até R$ 30 / R$ 30–60 / mais de R$ 60
23. Toparia ajudar a procurar pets perdidos perto de casa? Sim / Talvez / Não
24. O que mais preocupa você em usar uma coleira inteligente? (aberta)

## 4. Métricas

Cada métrica tem uma meta de sucesso. Se a maioria ficar abaixo, o piloto mostra o que precisa mudar antes de produzir.

### Uso
| Métrica | Como medir | Meta |
|---|---|---|
| Ativação: conta criada até a área desenhada | primeiros passos concluídos | ≥ 80% em até 3 dias |
| Tempo de instalação | do cadastro ao primeiro sinal da coleira | mediana ≤ 15 min |
| Uso semanal | tutores que abrem o app na semana | ≥ 70% na semana 4 |
| Coleira no pet | horas com a coleira no pet ÷ horas do dia | ≥ 70% |
| Desistência | tutores que param antes da semana 4 | ≤ 20% |

### Funcionamento
| Métrica | Como medir | Meta |
|---|---|---|
| Alarmes falsos | saídas marcadas como "alarme falso" ÷ todas as saídas | ≤ 10% |
| Atraso do alerta | da saída real à notificação | mediana ≤ 60 s |
| Duração da bateria | tempo entre cargas | ≥ 24 h (protótipo); meta do produto: 7 dias |
| Coleira sem sinal | tempo sem sinal ÷ tempo total, com o pet em casa | ≤ 5% |
| Passeios sem alarme | passeios em que a saída não gerou alarme | ≥ 95% |
| Leituras de batimento válidas | leituras dentro da faixa ÷ tentativas | registrar (sem meta: é a linha de base) |

### Rede do bairro
| Métrica | Como medir | Meta |
|---|---|---|
| Vizinhos por alerta | ajudantes que tocam "Vou ajudar" | ≥ 3 |
| Tempo até a primeira ajuda | do alerta ao primeiro ajudante ou avistamento | ≤ 15 min |
| Pets encontrados | alertas encerrados como "encontrado" | registrar todos os casos |
| Leituras do QR | aberturas da página do QR | registrar |
| Selos dados | agradecimentos ÷ alertas encerrados | ≥ 50% |

### Valor percebido (questionário de saída)
| Métrica | Meta |
|---|---|
| NPS ("de 0 a 10, recomendaria o Vitalar?") | ≥ 40 |
| "Ficaria muito decepcionado se o Vitalar sumisse" | ≥ 40% dos tutores |
| Disposição a pagar a coleira (mediana) | ≥ custo de produção + margem |
| Quem quer comprar ao fim do piloto | ≥ 30% |

## 5. O que coletar no app

O app já grava boa parte do que o piloto precisa. A coluna "Status" separa o que já existe do que falta construir antes de começar.

### Já registrado
| Dado | Onde fica | Para qual métrica |
|---|---|---|
| Saídas e voltas da área (com hora e ponto) | `pets/{pet}/alertas` (`saiu_area`, `voltou_area`) | alarmes, atraso, frequência de fugas |
| Passeios | `alertas` (`saiu_passeio`, `voltou_passeio`) e `config/passeio` | passeios sem alarme |
| Coleira removida ou colocada | `alertas` (`coleira_removida`, `coleira_colocada`) e `coleiraNoPet` | coleira no pet |
| Bateria, satélites, precisão do GPS | `pets/{pet}` (`bateria`, `satelites`, `precisao`, `atualizadoEm`) | bateria, sinal |
| Batimento e saúde do dia | `pets/{pet}` e `pets/{pet}/saude/{dia}` | leituras válidas, linha de base |
| Modo perdido e encontros pelo QR | `perfis/{pet}`, `pets/{pet}/encontros` | leituras do QR, pets encontrados |
| Ajudantes e avistamentos | `bairro/{pet}/ajudantes`, `bairro/{pet}/avistamentos` | vizinhos por alerta, tempo até a ajuda |
| Selos | `reconhecimentos` | selos dados |
| Pareamento | `pareamento/{codigo}` | tempo de instalação |

### Falta construir antes do piloto
| Dado | Como coletar | Status |
|---|---|---|
| "Foi alarme falso?" | dois botões no alerta de saída: "Ele saiu mesmo" / "Alarme falso" (com o motivo: GPS, Wi-Fi, estava no colo...) | a fazer |
| Hora real da fuga | campo opcional no alerta ("a que horas ele saiu?") para comparar com a hora do alerta | a fazer |
| Aberturas do app | um registro por dia de uso (`piloto/{uid}/uso/{dia}`) | a fazer |
| Leituras do QR | contador de aberturas da página do QR (sem guardar nada de quem abriu) | a fazer |
| Recargas da bateria | a coleira registra quando a bateria sobe mais de 20% (`alertas`: `carregou`) | a fazer |
| Grupo do piloto | campo `piloto: true` no perfil, para separar os dados do piloto dos de teste | a fazer |
| Feedback rápido | uma pergunta por semana no app ("Como foi a semana com o Vitalar?" de 1 a 5 e um comentário) | a fazer |

### O que **não** coletar
- Trajeto contínuo do pet fora de casa: a coleira não tem isso, e o piloto não precisa.
- Endereço do tutor: a área segura basta, e a rede do bairro já esconde a casa.
- Qualquer dado de quem abre o QR além do que a pessoa envia por vontade própria.

## 6. Cronograma

| Semana | O que acontece |
|---|---|
| 0 | construir os itens "a fazer", testar com 2 tutores conhecidos, imprimir plaquinhas, montar coleiras |
| 1 | questionário de entrada, entrega das coleiras, instalação acompanhada (presencial ou por vídeo) |
| 2 a 5 | uso normal; pergunta semanal no app; 1 simulação de pet perdido por bairro (com o tutor avisado) |
| 6 | questionário de saída, entrevista de 15 min com 8 a 10 tutores, recolher as coleiras, relatório |

**Entrevista de saída (roteiro curto):**
1. Conte a vez que o Vitalar mais ajudou e a vez que mais atrapalhou.
2. O que você mudaria primeiro?
3. Se custasse R$ X (mostrar 3 preços), você compraria? Por quê?
4. Indicaria para quem? O que diria para essa pessoa?

## 7. Cuidados e consentimento (LGPD)

- **Termo de consentimento:** em linguagem simples, dizendo o que é coletado (seção 5), para quê, por quanto tempo e como pedir a exclusão.
- **Retenção:** apagar os dados do piloto até 90 dias depois do fim, guardando só os números agregados.
- **Acesso:** só a equipe do projeto vê os dados individuais. O relatório usa apelidos, nunca nomes ou endereços.
- **Saúde do pet:** deixar claro que os batimentos são uma estimativa e não substituem o veterinário.
- **Equipamento:** as coleiras do piloto são protótipos emprestados, não vendidos. Mesmo assim, confirme com um especialista se o uso no teste já exige homologação da Anatel. Usar módulos ESP32 com certificado da Anatel reduz o risco.
- **Bem-estar do animal:** o tutor pode tirar a coleira quando quiser. Qualquer sinal de incômodo (coceira, ferida, peso) encerra o uso para aquele pet.

## 8. Decisão ao fim do piloto

| Resultado | Decisão |
|---|---|
| Metas de uso e de valor atingidas e preço aceito cobre o custo | seguir: placa própria, Anatel, pré-venda |
| Uso bom, mas o preço não fecha | reduzir custo (plaquinha QR primeiro, B2B com clínicas) ou mudar o modelo |
| Alarmes falsos ou bateria fora da meta | ajustar o hardware e repetir um piloto menor |
| Tutores não usam no dia a dia | rever o problema: entrevistar quem desistiu antes de qualquer investimento |
