#pragma once
// ===================== CONFIGURACAO DA COLEIRA (modelo) =====================
// Copie este arquivo para config.h e preencha o Firebase (e o Telegram, se usar).
// O config.h nunca vai para o GitHub: ele tem chaves.

// --- Wi-Fi e pet: NAO precisam mais ficar aqui ---
// A coleira cria a rede "Vitalar-XXXX" para configurar o Wi-Fi pelo celular e e pareada
// com o pet digitando o codigo dela no site (Primeiros passos). Veja o README.
// Instalacao antiga: se definir WIFI_SSID/WIFI_SENHA/PET_ID/PET_NOME aqui, eles valem
// enquanto a coleira nao tiver nada salvo na memoria.
// #define WIFI_SSID   "NOME_DA_REDE"
// #define WIFI_SENHA  "SENHA_DA_REDE"
// #define PET_ID      "rex"
// #define PET_NOME    "Rex"

// --- Firebase (mesmo projeto usado no site: Configuracoes do projeto > Geral) ---
#define FIREBASE_PROJECT_ID  "seu-projeto-id"
#define FIREBASE_API_KEY     "SUA_API_KEY"

// --- Area segura padrao (antes de o tutor salvar uma no site) ---
#define CASA_LAT_PADRAO   -12.249644
#define CASA_LNG_PADRAO   -38.963241
#define RAIO_PADRAO_M      50.0

// --- Telegram (opcional) ---
// 1) No Telegram, fale com @BotFather -> /newbot. O token tem o formato 1234567890:AAH...
// 2) Grave a coleira e mande /start para o bot: ele responde com o seu ID.
// 3) Coloque o ID em TELEGRAM_IDS (varios separados por virgula: tutor, familia...)
#define TELEGRAM_ATIVO        0
#define TELEGRAM_TOKEN        "1234567890:COLE_O_TOKEN_COMPLETO_AQUI"
#define TELEGRAM_IDS          "SEU_CHAT_ID"
#define INTERVALO_TELEGRAM_MS 2000

// --- WhatsApp via CallMeBot (opcional) ---
#define WHATSAPP_ATIVO      0
#define WHATSAPP_TELEFONE   "+5571999999999"
#define CALLMEBOT_APIKEY    "123456"

// --- Pinos (ESP32 DevKit V1) ---
#define PINO_GPS_RX    16   // recebe do TX do GPS
#define PINO_GPS_TX    17   // envia para o RX do GPS
#define PINO_SDA       21   // MAX30102
#define PINO_SCL       22
#define PINO_LED       25
#define PINO_BATERIA   34   // divisor 100k/100k

// --- Sensor de presenca provisorio (sem MAX30102) ---
// Um HC-SR04 no lugar do MAX30102: algo a ate PRESENCA_ATE_CM do sensor = "coleira no pet".
// Os batimentos passam a ser FICTICIOS: o app e o Telegram mostram "ficticio", e eles nao
// entram no aprendizado de saude nem geram alerta. SO NA BANCADA: o HC-SR04 emite 40 kHz,
// som que caes e gatos escutam, e o pelo absorve o eco. Nunca coloque no animal.
// HC-SR04 de 5 V: VCC no VIN da ESP32 e ECHO por um divisor (1k do ECHO ao pino, 2k do pino ao GND).
// #define PRESENCA_ULTRASSOM   (hoje ja vem ligado no .ino; defina MONTAGEM_FINAL para usar o MAX30102 e a bateria)
// #define PINO_TRIG          26
// #define PINO_ECHO          27
// #define PRESENCA_ATE_CM     8

// --- Ajustes ---
#define LIMIAR_PRESENCA_IR   30000  // IR acima disso = coleira encostada no pet (ajuste com o monitor serial)
#define BATERIA_BAIXA_PCT       15

// Ritmo de envio (opcional; os padroes ficam no firmware e economizam a cota do Firebase):
// #define INTERVALO_VIVA_MS     300000  // "estou viva" a cada 5 min
// #define MOVER_ENVIO_M             30  // envia quando andou 30 m
// #define ENVIO_MIN_MS           30000  // em casa: no maximo 1 envio a cada 30 s
// #define ENVIO_MIN_FORA_MS      15000  // fora da area ou modo perdido: a cada 15 s
// #define INTERVALO_AREA_MS     300000  // busca a area segura a cada 5 min
// #define INTERVALO_PERDIDO_MS   60000  // confere o modo perdido a cada 1 min
// #define INTERVALO_RESUMO_MS  1800000  // resumo de saude do dia a cada 30 min
// #define INTERVALO_PASSEIO_MS   30000  // confere o modo passeio a cada 30 s (o site espera a confirmacao)

// --- Saude comparada com o proprio pet ---
#define FUSO_HORARIO_S        (-3 * 3600)  // Bahia/Brasilia: UTC-3
#define MOVIMENTO_RUIDO_M             8    // ate isso por minuto e "tremida" do GPS
#define MOVIMENTO_ATIVO_M            25    // acima disso por minuto = minuto ativo (~1,5 km/h)
#define MINUTOS_PARA_REPOUSO          3    // parado ha 3 min = repouso
#define MIN_MINUTOS_REPOUSO_DIA      30    // dia so entra no aprendizado com 30+ min de repouso medido
#define DIAS_PARA_APRENDER            3    // dias de repouso medidos antes de comparar (o mesmo do site)

// --- Modo demonstracao (exposicao) ---
// Para apresentar a pulseira ligada no USB do notebook, dentro de um salao (sem sinal de GPS).
// So a POSICAO e simulada, a partir da area segura salva no site; batimentos, LED, alertas,
// Telegram e envio ao Firebase sao reais. Comandos: Monitor Serial ("demo sair", "demo voltar",
// "demo passeio", "demo casa", "demo gps"), botao BOOT (toque = sair/voltar, segurar 2 s = passeio)
// ou o cartao "Modo demonstracao" no app. NUNCA deixe ligado numa coleira de uso real.
// #define MODO_DEMO
// #define DEMO_VELOCIDADE_MS   2.5   // passo do pet simulado (m/s)
// #define DEMO_FORA_M         60.0   // ate onde ele vai alem do limite
// #define PINO_BOTAO_DEMO        0   // botao BOOT; -1 desliga
// #define DEMO_COM_BATERIA            // com bateria de verdade (sem isto, o modo demo assume USB)
// Sem bateria fora do modo demo (bancada, USB): mostra "USB" no app em vez da porcentagem
// #define ALIMENTACAO_USB
