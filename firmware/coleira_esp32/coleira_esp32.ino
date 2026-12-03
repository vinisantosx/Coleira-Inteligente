/*
  Vitalar - coleira inteligente para pet - firmware ESP32
  ------------------------------------------------
  Nucleo 1 (loop):  GPS NEO-6M, MAX30102 (batimentos + presenca), LED de alerta, bateria
  Nucleo 0 (tarefa): Wi-Fi, envio ao Firestore (REST), leitura da area segura, alertas WhatsApp

  Bibliotecas (Gerenciador de Bibliotecas da Arduino IDE):
    - UniversalTelegramBot        (Brian Lough)  -> bot do Telegram (telegram.h)
    - TinyGPSPlus                 (Mikal Hart)
    - SparkFun MAX3010x Pulse and Proximity Sensor Library
    - ArduinoJson  v7             (Benoit Blanchon)
  Placa: "ESP32 Dev Module" (pacote esp32 da Espressif 2.x ou 3.x)

  Estrutura no Firestore:
    pareamento/{codigo}  <- a coleira registra o UID; o tutor digita o codigo no site
    pets/{PET_ID}        <- estado atual (escrito pela coleira, so quando muda + a cada 5 min)
    config/area          <- casa, raio e, se desenhada, o poligono (escrito pelo site)
    perfis/{PET_ID}      <- campo "perdido" (modo pet perdido, ligado pelo site)
    saude/{PET_ID}_{data} <- resumo do dia: distancia, minutos ativos, batimento em repouso

  Saude comparada com o proprio pet:
    - "repouso" = coleira no pet e quase parado por alguns minutos (pelo GPS)
    - a cada dia com pelo menos 30 min de repouso medido, a coleira atualiza o
      "normal" do pet (media movel de ~7 dias, guardada na memoria flash)
    - depois de 3 dias aprendendo, avisa quando o batimento em repouso foge do normal dele
    alertas/{auto}       <- historico de eventos (escrito pela coleira)
    config/passeio       <- modo passeio: {ate, em}, ligado pelo tutor antes de sair com o pet
    config/demo          <- comandos do modo demonstracao (so com #define MODO_DEMO, ver demo.h)
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <TinyGPSPlus.h>
#include <ArduinoJson.h>
#include "MAX30105.h"
#include "heartRate.h"
#include "time.h"
#include <Preferences.h>
#include "config.h"

// --- Montagem provisoria (dez/2026): sem MAX30102 (queimou) e sem bateria (USB do notebook) ---
// Presenca pelo HC-SR04 (so na bancada, nunca no animal) e batimento ficticio.
// Quando chegarem o sensor novo e a bateria, acrescente  #define MONTAGEM_FINAL  no config.h.
#ifndef MONTAGEM_FINAL
  #ifndef PRESENCA_ULTRASSOM
  #define PRESENCA_ULTRASSOM
  #endif
  #ifndef ALIMENTACAO_USB
  #define ALIMENTACAO_USB
  #endif
#endif
#include "certificados.h"
#include "provisionamento.h"
void conferirPareamento();   // definida mais abaixo
// A IDE do Arduino cria sozinha os prototipos das funcoes e os coloca no topo do arquivo,
// antes destes tipos; declarar os nomes aqui evita o erro "'Leitura' does not name a type".
struct Leitura;
enum MotivoEnvio : uint8_t;

// --- Modo demonstracao (exposicao): veja demo.h ---
// Na exposicao a pulseira fica no USB do notebook e tudo responde em segundos.
// Gasta mais gravacoes no Firebase, mas so durante as horas do evento.
#ifdef MODO_DEMO
  #if !defined(ALIMENTACAO_USB) && !defined(DEMO_COM_BATERIA)
  #define ALIMENTACAO_USB
  #endif
  #ifndef ENVIO_MIN_MS
  #define ENVIO_MIN_MS            3000UL
  #endif
  #ifndef ENVIO_MIN_FORA_MS
  #define ENVIO_MIN_FORA_MS       3000UL
  #endif
  #ifndef MOVER_ENVIO_M
  #define MOVER_ENVIO_M              8.0
  #endif
  #ifndef INTERVALO_AREA_MS
  #define INTERVALO_AREA_MS      20000UL
  #endif
  #ifndef INTERVALO_PERDIDO_MS
  #define INTERVALO_PERDIDO_MS    8000UL
  #endif
  #ifndef INTERVALO_PASSEIO_MS
  #define INTERVALO_PASSEIO_MS    5000UL
  #endif
  #ifndef DEMO_AVISA_SENSOR
  #define DEMO_AVISA_SENSOR          0   // tirar o dedo do sensor nao vira alerta (muitos visitantes)
  #endif
#endif

// --- Ritmo de envio (economiza a cota do Firebase: ~400 a 500 gravacoes por dia por coleira) ---
// O estado vai para o Firebase so quando algo muda, mais um "estou viva" a cada 5 min.
// Para mudar, defina no config.h. (INTERVALO_ENVIO_MS e INTERVALO_CONFIG_MS antigos sao ignorados.)
#ifndef INTERVALO_VIVA_MS
#define INTERVALO_VIVA_MS     300000UL   // "estou viva": estado ao menos a cada 5 min
#endif
#ifndef MOVER_ENVIO_M
#define MOVER_ENVIO_M             30.0   // andou 30 m desde o ultimo envio
#endif
#ifndef ENVIO_MIN_MS
#define ENVIO_MIN_MS           30000UL   // em casa, andando: no maximo 1 envio a cada 30 s
#endif
#ifndef ENVIO_MIN_FORA_MS
#define ENVIO_MIN_FORA_MS      15000UL   // fora da area ou modo perdido: a cada 15 s se estiver andando
#endif
#ifndef INTERVALO_AREA_MS
#define INTERVALO_AREA_MS      30000UL   // busca a area segura a cada 30 s (troca de casa vale logo)
#endif
#ifndef INTERVALO_PERDIDO_MS
#define INTERVALO_PERDIDO_MS   60000UL   // confere o modo pet perdido a cada 1 min
#endif
#ifndef INTERVALO_RESUMO_MS
#define INTERVALO_RESUMO_MS  1800000UL   // resumo de saude do dia a cada 30 min (e na virada do dia)
#endif
#ifndef INTERVALO_PASSEIO_MS
#define INTERVALO_PASSEIO_MS   30000UL   // confere o modo passeio a cada 30 s (o site espera a coleira confirmar)
#endif

// ------------------------------------------------ estado compartilhado
struct Estado {
  double lat = 0, lng = 0;
  bool   gpsFix = false;
  int    satelites = 0;
  int    bpm = 0;
  bool   coleiraNoPet = false;
  bool   dentroArea = true;
  double distancia = 0;
  int    bateriaPct = 100;
  bool   perdido = false;      // modo pet perdido ligado pelo tutor no site
  int    bpmRepouso = 0;       // media dos ultimos minutos em repouso
  bool   emRepouso = false;
  int8_t saudeAlerta = 0;      // 1 = acima do normal, -1 = abaixo, 0 = normal
  float  precisaoM = 0;        // precisao aproximada do GPS (HDOP x 5 m)
  float  velocidadeKmh = 0;
  unsigned long fixEm = 0;     // millis() da ultima posicao valida
  uint8_t demoFase = 0;        // modo demonstracao: 0 = desligado (ver demo.h)
  bool   usb = false;          // alimentada pelo USB, sem bateria (ALIMENTACAO_USB)
  uint32_t passeioAte = 0;     // modo passeio: ate quando (hora UTC em segundos); 0 = desligado
  bool   emPasseio = false;    // passeio valendo agora (a coleira confirma isso ao site)
};
struct Dia {                   // acumulado do dia (vai para saude/{PET_ID}_{data})
  char   data[11] = "";        // "AAAA-MM-DD" na hora local; vazio ate o NTP sincronizar
  double distanciaM = 0;
  int    minutosAtivos = 0;
  double bpmRepousoSoma = 0;
  int    bpmRepousoN = 0, bpmRepousoMin = 0, bpmRepousoMax = 0;
};
struct Base { float media = 0, var = 0; int dias = 0; };   // o "normal" do pet
#define AREA_MAX_PONTOS 16   // o mesmo limite das regras do Firestore e do site
// Area segura: circulo (casa + raio) ou poligono desenhado no site (3 a 16 cantos).
// "escala" ~ meia largura da area, usada para nao deixar a margem maior que a propria area.
struct Area {
  double lat = CASA_LAT_PADRAO, lng = CASA_LNG_PADRAO, raio = RAIO_PADRAO_M;
  uint8_t n = 0;                               // 0 = circulo
  double plat[AREA_MAX_PONTOS], plng[AREA_MAX_PONTOS];
  double escala = RAIO_PADRAO_M;
};

enum TipoEvento : uint8_t { SAIU_AREA, VOLTOU_AREA, COLEIRA_REMOVIDA, COLEIRA_COLOCADA, BATERIA_BAIXA,
                           BATIMENTO_ALTO, BATIMENTO_BAIXO, SAIU_PASSEIO, VOLTOU_PASSEIO };
struct Evento { TipoEvento tipo; double lat, lng; };

Estado estado;
Area area;
// A area so vale depois de vir do site: antes disso (ou com a casa padrao do firmware)
// a coleira nao decide "saiu/voltou", para nao mandar alerta falso.
bool areaDefinida = false;
// O tutor trocou a area: a coleira reavalia dentro/fora em silencio, sem alerta.
bool areaTrocada = false;
Dia dia;
Base base;
Preferences prefs;
SemaphoreHandle_t trava;
QueueHandle_t filaEventos;

TinyGPSPlus gps;
HardwareSerial SerialGPS(2);
MAX30105 sensor;
bool sensorOk = false;
volatile long ultimoIR = 0;
volatile int8_t perdidoMudouPeloSite = -1;   // 1 ligou, 0 desligou, -1 nada (avisa o Telegram)

// ------------------------------------------------ modo passeio
// O tutor liga no site antes de sair com o pet (pets/{pet}/config/passeio = {ate, em}).
// Saindo da area com o passeio valendo, a saida e registrada sem alarme. O passeio acaba
// quando o pet volta para a area, quando o tempo acaba ou quando o modo perdido e ligado.
// Se o tempo acabar com o pet ainda fora, vira uma saida normal: alerta e LED de "estou fora".
bool saiuEmPasseio = false;                  // nucleo 1: a saida atual aconteceu durante um passeio
double saidaLat = 0, saidaLng = 0;           // onde ele saiu (vai no alerta se o passeio acabar fora)
volatile bool passeioTerminou = false;       // nucleo 1 -> 0: voltou para casa, esquecer este passeio

bool passeioValendo(const Estado &e) {
  time_t agora = time(nullptr);
  return agora > 1700000000 && e.passeioAte > (uint32_t)agora && !e.perdido;   // sem hora certa: alertas normais
}

// ------------------------------------------------ batimentos
const byte N_MEDIA = 6;
byte leituras[N_MEDIA];
byte posLeitura = 0, qtdLeituras = 0;
unsigned long ultimoBatimento = 0;
int bpmMedio = 0;
double somaBpmMin = 0;   // media do batimento dentro de cada minuto
int nBpmMin = 0;

// ------------------------------------------------ util
double distanciaMetros(double lat1, double lng1, double lat2, double lng2) {
  const double R = 6371000.0, r = PI / 180.0;
  double dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  double a = sin(dLat / 2) * sin(dLat / 2) + cos(lat1 * r) * cos(lat2 * r) * sin(dLng / 2) * sin(dLng / 2);
  return 2 * R * atan2(sqrt(a), sqrt(1 - a));
}

String urlEncode(const String &s) {
  String o; char hex[4];
  for (size_t i = 0; i < s.length(); i++) {
    unsigned char c = s[i];
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') o += (char)c;
    else { snprintf(hex, sizeof(hex), "%%%02X", c); o += hex; }
  }
  return o;
}

String agoraISO() {
  time_t t = time(nullptr);
  if (t < 1700000000) return "";                // NTP ainda nao sincronizou
  struct tm tmUTC; gmtime_r(&t, &tmUTC);
  char buf[25]; strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &tmUTC);
  return String(buf);
}

void enviarEvento(TipoEvento tipo, double lat, double lng) {
  Evento e{tipo, lat, lng};
  xQueueSend(filaEventos, &e, 0);
}

// ================================================= NUCLEO 1
void lerBateria() {
#ifdef ALIMENTACAO_USB
  // sem bateria (USB do notebook): o pino fica solto e daria leituras aleatorias
  static bool feito = false;
  if (!feito) {
    xSemaphoreTake(trava, portMAX_DELAY);
    estado.bateriaPct = 100; estado.usb = true;
    xSemaphoreGive(trava);
    feito = true;
  }
  return;
#endif
  static unsigned long ult = 0;
  if (millis() - ult < 5000) return;
  ult = millis();
  uint32_t mv = analogReadMilliVolts(PINO_BATERIA) * 2;   // divisor 1:2
  int pct = constrain(map((long)mv, 3300, 4150, 0, 100), 0, 100);
  static bool avisou = false;
  xSemaphoreTake(trava, portMAX_DELAY);
  estado.bateriaPct = pct;
  double la = estado.lat, ln = estado.lng;
  xSemaphoreGive(trava);
  if (pct <= BATERIA_BAIXA_PCT && !avisou) { avisou = true; enviarEvento(BATERIA_BAIXA, la, ln); }
  if (pct > BATERIA_BAIXA_PCT + 10) avisou = false;
}

// ------------------------------------------------ presenca por ultrassom (provisorio)
// Enquanto o MAX30102 nao chega: um HC-SR04 diz se a coleira esta no pet (algo encostado
// no sensor) e o batimento e FICTICIO. Uso so na bancada: o HC-SR04 emite em 40 kHz, som
// que caes e gatos escutam, e o pelo absorve o eco. Nunca coloque no animal.
#ifdef PRESENCA_ULTRASSOM
#ifndef PINO_TRIG
#define PINO_TRIG        26
#endif
#ifndef PINO_ECHO
#define PINO_ECHO        27     // HC-SR04 de 5 V: o ECHO passa por um divisor 1k/2k
#endif
#ifndef PRESENCA_ATE_CM
#define PRESENCA_ATE_CM  8      // algo a ate 8 cm do sensor = coleira no pet
#endif
#ifndef BPM_SIMULADO
#define BPM_SIMULADO
#endif
volatile float ultimaDistanciaCm = -1;

float medirDistanciaCm() {
  digitalWrite(PINO_TRIG, LOW);  delayMicroseconds(2);
  digitalWrite(PINO_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PINO_TRIG, LOW);
  unsigned long us = pulseIn(PINO_ECHO, HIGH, 25000UL);   // ate ~4 m; sem eco = 0
  return us ? us / 58.0f : -1;
}
#endif

#ifdef BPM_SIMULADO
// Batimento ficticio, so para a tela do app e do Telegram (marcado como "ficticio").
// Nunca entra no aprendizado de saude nem gera alerta de batimento.
int bpmFicticio() {
  static float v = 0;
  static unsigned long ult = 0;
  if (v == 0) v = 80 + (esp_random() % 16);
  if (millis() - ult >= 2000) {
    ult = millis();
    v += ((int)(esp_random() % 61) - 30) / 10.0f;   // passo de -3 a +3 bpm
    v += (88 - v) * 0.05f;                         // volta devagar para perto de 88
    v = constrain(v, 65.0f, 120.0f);
  }
  return (int)lroundf(v);
}
#endif

void lerSensorCardiaco() {
#ifdef PRESENCA_ULTRASSOM
  static unsigned long ultMedida = 0;
  if (millis() - ultMedida < 200) return;          // 5 medidas por segundo
  ultMedida = millis();
  float cm = medirDistanciaCm();
  ultimaDistanciaCm = cm;
  bool agora = cm >= 0 && cm <= PRESENCA_ATE_CM;
#else
  if (!sensorOk) return;
  long ir = sensor.getIR();
  ultimoIR = ir;
  bool agora = ir > LIMIAR_PRESENCA_IR;            // IR alto = sensor encostado no pet
#endif

  // presenca: debounce para evitar alarme falso
  static bool noPet = false;
  static unsigned long desde = 0;
  if (agora != noPet) {
    if (desde == 0) desde = millis();
    unsigned long espera = agora ? 3000 : 8000;    // remover exige 8 s seguidos
    if (millis() - desde > espera) {
      noPet = agora; desde = 0;
      xSemaphoreTake(trava, portMAX_DELAY);
      estado.coleiraNoPet = noPet;
      double la = estado.lat, ln = estado.lng;
      xSemaphoreGive(trava);
#if !defined(MODO_DEMO) || DEMO_AVISA_SENSOR
      enviarEvento(noPet ? COLEIRA_COLOCADA : COLEIRA_REMOVIDA, la, ln);
#else
      (void)la; (void)ln;
#endif
    }
  } else desde = 0;

#ifdef PRESENCA_ULTRASSOM
  bpmMedio = noPet ? bpmFicticio() : 0;
#else
  if (agora && checkForBeat(ir)) {
    unsigned long d = millis() - ultimoBatimento;
    ultimoBatimento = millis();
    float bpm = 60.0 / (d / 1000.0);
    if (bpm > 30 && bpm < 250) {                    // faixa plausivel para caes e gatos
      leituras[posLeitura++] = (byte)bpm; posLeitura %= N_MEDIA;
      if (qtdLeituras < N_MEDIA) qtdLeituras++;
      int soma = 0; for (byte i = 0; i < qtdLeituras; i++) soma += leituras[i];
      bpmMedio = soma / qtdLeituras;
    }
  }
  if (!agora || millis() - ultimoBatimento > 6000) { bpmMedio = 0; qtdLeituras = 0; }
#endif

  static unsigned long ultPub = 0;
  if (millis() - ultPub > 500) {
    ultPub = millis();
    xSemaphoreTake(trava, portMAX_DELAY);
    estado.bpm = bpmMedio;
#ifndef BPM_SIMULADO
    if (bpmMedio > 0) { somaBpmMin += bpmMedio; nBpmMin++; }   // ficticio nao ensina o "normal dele"
#endif
    xSemaphoreGive(trava);
  }
}

// ------------------------------------------------ saude: roda uma vez por minuto
void avaliarMinuto() {
  static unsigned long ult = 0;
  if (millis() - ult < 60000) return;
  ult = millis();
  static double latAnt = 0, lngAnt = 0;
  static bool temAnt = false;
  static int minutosParado = 0;
  static float janela[10];
  static byte nJan = 0, posJan = 0;

  xSemaphoreTake(trava, portMAX_DELAY);
  bool fix = estado.gpsFix, noPet = estado.coleiraNoPet;
  double la = estado.lat, ln = estado.lng;
  Base b = base;
  int bpmMin = nBpmMin >= 20 ? (int)lround(somaBpmMin / nBpmMin) : 0;   // >= 10 s de leitura no minuto
  somaBpmMin = 0; nBpmMin = 0;
  xSemaphoreGive(trava);

  // quanto o pet andou neste minuto (sem GPS, ex.: dentro de casa, conta como parado)
  double movido = 0;
  if (fix) {
    if (temAnt) movido = distanciaMetros(latAnt, lngAnt, la, ln);
    latAnt = la; lngAnt = ln; temAnt = true;
  } else temAnt = false;
  if (movido > 2000) movido = 0;                        // salto do GPS, nao foi o pet
  bool ativo = movido > MOVIMENTO_ATIVO_M;
  if (movido > MOVIMENTO_RUIDO_M) minutosParado = 0; else minutosParado++;
  bool repouso = noPet && minutosParado >= MINUTOS_PARA_REPOUSO;

  if (repouso && bpmMin > 0) {
    janela[posJan] = bpmMin; posJan = (posJan + 1) % 10;
    if (nJan < 10) nJan++;
  } else if (!repouso) { nJan = 0; posJan = 0; }        // compara so repouso continuo
  float mediaJan = 0;
  for (byte i = 0; i < nJan; i++) mediaJan += janela[i];
  if (nJan) mediaJan /= nJan;

  int8_t alerta = 0;
  bool podeAvaliar = b.dias >= DIAS_PARA_APRENDER && nJan >= 8;
  if (podeAvaliar) {
    float limite = max(max(0.20f * b.media, 3.0f * sqrtf(b.var)), 12.0f);
    if (mediaJan > b.media + limite) alerta = 1;
    else if (mediaJan < b.media - limite) alerta = -1;
  }

  xSemaphoreTake(trava, portMAX_DELAY);
  if (movido > MOVIMENTO_RUIDO_M) dia.distanciaM += movido;
  if (ativo) dia.minutosAtivos++;
  if (repouso && bpmMin > 0) {
    dia.bpmRepousoSoma += bpmMin; dia.bpmRepousoN++;
    if (!dia.bpmRepousoMin || bpmMin < dia.bpmRepousoMin) dia.bpmRepousoMin = bpmMin;
    if (bpmMin > dia.bpmRepousoMax) dia.bpmRepousoMax = bpmMin;
  }
  estado.emRepouso = repouso;
  estado.bpmRepouso = nJan ? (int)lround(mediaJan) : 0;
  int8_t antes = estado.saudeAlerta;
  if (podeAvaliar) estado.saudeAlerta = alerta;         // so muda com 8+ minutos de repouso medido
  xSemaphoreGive(trava);

  if (podeAvaliar && alerta != 0 && antes != alerta) enviarEvento(alerta > 0 ? BATIMENTO_ALTO : BATIMENTO_BAIXO, la, ln);
}

// --- Area segura: protecao contra a imprecisao do GPS ---
// Valores padrao; para mudar, defina no config.h (nao precisa mexer aqui).
#ifndef MARGEM_AREA_M
#define MARGEM_AREA_M        10.0   // so "saiu" alem de raio + 10 m; so "voltou" aquem de raio - 10 m
#endif
#ifndef CONFIRMA_LEITURAS
#define CONFIRMA_LEITURAS       5   // leituras boas seguidas (1 por segundo) para confirmar a troca
#endif
#ifndef GPS_SATS_MIN
#define GPS_SATS_MIN            5   // menos satelites que isso: leitura nao decide nada
#endif
#ifndef GPS_HDOP_MAX
#define GPS_HDOP_MAX          2.5   // HDOP acima disso (~12 m de erro): leitura nao decide nada
#endif

// Distancia ate o limite da area, com sinal: positiva = fora, negativa = dentro.
// Hoje a area e um circulo; uma area desenhada (poligono) so precisa trocar esta funcao.
// Projecao local em metros (plana): erro desprezivel para areas de algumas centenas de metros.
static void paraMetros(double lat0, double lng0, double lat, double lng, double &x, double &y) {
  const double R = 6371000.0, r = PI / 180.0;
  x = (lng - lng0) * r * R * cos(lat0 * r);
  y = (lat - lat0) * r * R;
}

// Distancia do ponto (px, py) ao segmento (ax, ay)-(bx, by), tudo em metros.
static double distSegmento(double px, double py, double ax, double ay, double bx, double by) {
  double dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  double t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  double cx = ax + t * dx - px, cy = ay + t * dy - py;
  return sqrt(cx * cx + cy * cy);
}

double distanciaAoLimite(const Area &a, double lat, double lng, double *distCentro) {
  double d = distanciaMetros(a.lat, a.lng, lat, lng);
  if (distCentro) *distCentro = d;
  if (a.n < 3) return d - a.raio;                       // circulo

  // Poligono: "ponto dentro" pelo teste do raio (conta quantos lados a linha cruza)
  // e distancia ate o lado mais proximo. Negativa = dentro, positiva = fora.
  double px, py; paraMetros(a.lat, a.lng, lat, lng, px, py);
  bool dentro = false; double menor = 1e12;
  for (uint8_t i = 0, j = a.n - 1; i < a.n; j = i++) {
    double xi, yi, xj, yj;
    paraMetros(a.lat, a.lng, a.plat[i], a.plng[i], xi, yi);
    paraMetros(a.lat, a.lng, a.plat[j], a.plng[j], xj, yj);
    if (((yi > py) != (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) dentro = !dentro;
    double ds = distSegmento(px, py, xi, yi, xj, yj);
    if (ds < menor) menor = ds;
  }
  return dentro ? -menor : menor;
}

// Meia largura do poligono (area / perimetro x 2): num quadrado de 40 m da 20 m.
double escalaPoligono(const Area &a) {
  double area2 = 0, perim = 0;
  for (uint8_t i = 0, j = a.n - 1; i < a.n; j = i++) {
    double xi, yi, xj, yj;
    paraMetros(a.lat, a.lng, a.plat[i], a.plng[i], xi, yi);
    paraMetros(a.lat, a.lng, a.plat[j], a.plng[j], xj, yj);
    area2 += xj * yi - xi * yj;                 // 2 x area (formula do laco)
    perim += sqrt((xi - xj) * (xi - xj) + (yi - yj) * (yi - yj));
  }
  return perim > 0 ? fabs(area2) / perim : 0;
}

// Uma leitura so decide se o GPS esta confiavel: posicao recente, satelites e HDOP bons.
bool leituraConfiavel() {
  if (!gps.location.isValid() || gps.location.age() >= 5000) return false;
  if (!gps.satellites.isValid() || (int)gps.satellites.value() < GPS_SATS_MIN) return false;
  if (!gps.hdop.isValid() || gps.hdop.hdop() > GPS_HDOP_MAX) return false;
  return true;
}

// Uma leitura de posicao, venha do GPS ou do modo demonstracao.
struct Leitura {
  bool fix = false, boa = false;   // boa = confiavel para decidir dentro/fora
  double lat = 0, lng = 0;
  int sats = 0;
  float precisao = 0, kmh = 0;
};
Leitura leituraDoGPS() {
  Leitura l;
  l.fix = gps.location.isValid() && gps.location.age() < 5000;
  l.sats = gps.satellites.isValid() ? gps.satellites.value() : 0;
  if (!l.fix) return l;
  l.lat = gps.location.lat();
  l.lng = gps.location.lng();
  l.precisao = gps.hdop.isValid() ? gps.hdop.hdop() * 5.0f : 0;
  l.kmh = gps.speed.isValid() ? gps.speed.kmph() : 0;
  l.boa = leituraConfiavel();
  return l;
}

#include "demo.h"

void lerGPS() {
  while (SerialGPS.available()) gps.encode(SerialGPS.read());
#ifdef MODO_DEMO
  lerBotaoDemo();
#endif
  static unsigned long ult = 0;
  static int seguidas = 0;              // leituras boas seguidas apontando para o outro estado
  static double latTroca = 0, lngTroca = 0;   // primeiro ponto da sequencia (onde cruzou o limite)
  if (millis() - ult < 1000) return;
  ult = millis();

  xSemaphoreTake(trava, portMAX_DELAY);
  Area a = area;
  xSemaphoreGive(trava);
  Leitura l = leituraDoGPS();
#ifdef MODO_DEMO
  demoPasso(a, l);                      // troca pela posicao simulada (menos na fase "gps")
#endif

  xSemaphoreTake(trava, portMAX_DELAY);
#ifdef MODO_DEMO
  estado.demoFase = demoFase;
#endif
  estado.gpsFix = l.fix;
  estado.satelites = l.sats;
  if (!l.fix) { xSemaphoreGive(trava); return; }

  // A posicao sempre atualiza o mapa, mesmo com GPS fraco.
  estado.lat = l.lat;
  estado.lng = l.lng;
  estado.fixEm = millis();
  estado.precisaoM = l.precisao;
  estado.velocidadeKmh = l.kmh;
  double limite = distanciaAoLimite(a, estado.lat, estado.lng, &estado.distancia);

  // Sem area do site ainda: so mostra a posicao, nao decide nada.
  if (!areaDefinida) { seguidas = 0; xSemaphoreGive(trava); return; }
  // Area nova (tutor salvou outra casa): ajusta dentro/fora direto, sem alerta.
  if (areaTrocada && l.boa) {
    areaTrocada = false;
    seguidas = 0;
    bool dentroAgora = limite <= 0;
    if (dentroAgora != estado.dentroArea) {
      estado.dentroArea = dentroAgora;
      if (dentroAgora) saiuEmPasseio = false;
      Serial.printf("[area] area nova: agora %s (sem alerta)\n", dentroAgora ? "DENTRO" : "FORA");
    }
    xSemaphoreGive(trava);
    return;
  }

  // 3) Leitura ruim nao decide nada: nao conta e nem zera a sequencia.
  if (!l.boa) { xSemaphoreGive(trava); return; }

  // 1) Margem: a faixa entre (limite - margem) e (limite + margem) nao muda o estado.
  //    Em areas pequenas a margem encolhe (no maximo 1/3 do raio) para "voltou" continuar possivel.
  double margem = min((double)MARGEM_AREA_M, a.escala / 3.0);
  bool apontaFora   = estado.dentroArea  && limite >  margem;
  bool apontaDentro = !estado.dentroArea && limite < -margem;

  if (!apontaFora && !apontaDentro) { seguidas = 0; xSemaphoreGive(trava); return; }

  // 2) Confirmacao: precisa de CONFIRMA_LEITURAS leituras boas seguidas do mesmo lado.
  if (seguidas == 0) { latTroca = estado.lat; lngTroca = estado.lng; }
  if (++seguidas < CONFIRMA_LEITURAS) { xSemaphoreGive(trava); return; }

  seguidas = 0;
  estado.dentroArea = apontaDentro;
  double la = latTroca, ln = lngTroca;
  TipoEvento tipo;
  if (apontaDentro) {
    tipo = saiuEmPasseio ? VOLTOU_PASSEIO : VOLTOU_AREA;
    if (saiuEmPasseio) { estado.passeioAte = 0; estado.emPasseio = false; passeioTerminou = true; }   // voltou: fim do passeio
    saiuEmPasseio = false;
  } else {
    saiuEmPasseio = passeioValendo(estado);
    saidaLat = la; saidaLng = ln;
    tipo = saiuEmPasseio ? SAIU_PASSEIO : SAIU_AREA;
  }
  xSemaphoreGive(trava);
  Serial.printf("[area] %s%s (%.0f m do limite, margem %.0f m)\n", apontaDentro ? "voltou" : "saiu",
                (tipo == SAIU_PASSEIO || tipo == VOLTOU_PASSEIO) ? " (passeio)" : "", limite, margem);
  enviarEvento(tipo, la, ln);
}

// Roda 1x por segundo: mantem "emPasseio" em dia e, se o passeio acabou com o pet fora, vira alerta.
void cuidarPasseio() {
  static unsigned long ult = 0;
  if (millis() - ult < 1000) return;
  ult = millis();
  xSemaphoreTake(trava, portMAX_DELAY);
  bool vale = passeioValendo(estado), fora = !estado.dentroArea;
  estado.emPasseio = vale;
  bool virouFuga = saiuEmPasseio && fora && !vale;
  if (virouFuga) saiuEmPasseio = false;
  double la = saidaLat, ln = saidaLng;
  xSemaphoreGive(trava);
  if (virouFuga) {
    Serial.println("[passeio] acabou (tempo ou modo perdido) e o pet nao voltou: alerta de saida");
    enviarEvento(SAIU_AREA, la, ln);    // fora de casa fica na fila ate achar o Wi-Fi
  }
}

void atualizarLED() {
  xSemaphoreTake(trava, portMAX_DELAY);
  bool fora = !estado.dentroArea, fix = estado.gpsFix, perdido = estado.perdido;
  xSemaphoreGive(trava);
  unsigned long t = millis();
  bool ligado;
  unsigned long c = t % 700;
  if (emConfiguracao)            ligado = (t / 1000) % 2;                       // devagar: rede Vitalar-XXXX aberta
  else if (aguardandoPareamento) ligado = (t % 2000) < 80 || ((t % 2000) > 240 && (t % 2000) < 320);  // 2 piscadas: falta parear
  else if (perdido)   ligado = c < 70 || (c > 140 && c < 210); // pisca-pisca duplo sem parar: modo perdido
  else if (fora && saiuEmPasseio) ligado = (t % 3000) < 60;    // passeio: uma piscada calma a cada 3 s
  else if (fora) ligado = (t / 150) % 2;               // pisca rapido: "estou fora de casa"
  else if (!fix) ligado = (t % 2000) < 40;             // procurando satelites
  else           ligado = (t % 5000) < 40;             // ok, em casa
  digitalWrite(PINO_LED, ligado);
}

// ================================================= NUCLEO 0 (rede)
bool conectarWiFi() {
  static int falhas = 0;
  if (pedirPortal) { pedirPortal = false; abrirPortal(5 * 60000UL); }
  if (WiFi.status() == WL_CONNECTED) return true;
  // sem Wi-Fi salvo: abre a rede de configuracao ate alguem configurar
  if (!wifiSsid.length()) { abrirPortal(0); return false; }
  // ligou e nunca conseguiu conectar (senha trocada, roteador novo): abre a configuracao por 5 min
  if (!jaConectou && falhas >= 6) { falhas = 0; abrirPortal(5 * 60000UL); }
  WiFi.mode(WIFI_STA);
  WiFi.begin(wifiSsid.c_str(), wifiSenha.c_str());
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) vTaskDelay(pdMS_TO_TICKS(250));
  if (WiFi.status() == WL_CONNECTED) {
    jaConectou = true;
    falhas = 0;
    configTime(FUSO_HORARIO_S, 0, "pool.ntp.org", "time.google.com");   // localtime = hora do Brasil
    Serial.printf("[wifi] conectado, IP %s\n", WiFi.localIP().toString().c_str());
    return true;
  }
  falhas++;
  Serial.printf("[wifi] falhou ao conectar em %s (%d)\n", wifiSsid.c_str(), falhas);
  return false;
}

String urlFirestore(const String &caminho) {
  return "https://firestore.googleapis.com/v1/projects/" FIREBASE_PROJECT_ID
         "/databases/(default)/documents/" + caminho + "?key=" FIREBASE_API_KEY;
}

// ================================================= login da coleira (Firebase Auth anonimo)
// A coleira cria uma conta anonima so dela na primeira vez e guarda o refresh token
// na memoria (NVS). O UID aparece no Monitor Serial: cole no site, em
// "Area de testes > Vincular a coleira". As regras do Firestore so deixam ESTE UID
// gravar os dados do pet. Nada de senha do tutor dentro da coleira.
String idToken, uidColeira;
unsigned long tokenExpira = 0;
bool avisouPermissao = false;
Preferences prefsAuth;

bool horaCerta() {                 // conferir certificado exige a data certa (NTP)
  for (int i = 0; i < 40 && time(nullptr) < 1700000000; i++) vTaskDelay(pdMS_TO_TICKS(250));
  return time(nullptr) >= 1700000000;
}

int postAuth(const String &url, const char *tipo, const String &corpo, String &resp) {
  WiFiClientSecure cli;
  cli.setCACert(GOOGLE_RAIZES);    // so aceita o Google de verdade
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(cli, url)) return -1;
  http.addHeader("Content-Type", tipo);
  int cod = http.POST(corpo);
  if (cod > 0) resp = http.getString();
  http.end();
  return cod;
}

bool garantirToken() {
  if (idToken.length() && (long)(tokenExpira - millis()) > 300000L) return true;   // vale por mais 5 min
  if (!horaCerta()) { Serial.println("[auth] aguardando a hora (NTP)"); return false; }
  prefsAuth.begin("auth", false);
  String refresh = prefsAuth.getString("refresh", "");
  String resp;
  JsonDocument d;
  bool nova = false;
  if (refresh.length()) {
    int cod = postAuth("https://securetoken.googleapis.com/v1/token?key=" FIREBASE_API_KEY,
                       "application/x-www-form-urlencoded", "grant_type=refresh_token&refresh_token=" + refresh, resp);
    if (cod == 200 && !deserializeJson(d, resp)) {
      idToken = d["id_token"].as<String>();
      uidColeira = d["user_id"].as<String>();
      prefsAuth.putString("refresh", d["refresh_token"].as<String>());
      tokenExpira = millis() + d["expires_in"].as<String>().toInt() * 1000UL;
    } else if (cod == 400) {       // conta apagada ou token revogado: cria outra
      prefsAuth.remove("refresh");
      refresh = "";
    } else {
      Serial.printf("[auth] erro %d ao renovar o token\n", cod);
    }
  }
  if (!refresh.length()) {
    int cod = postAuth("https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" FIREBASE_API_KEY,
                       "application/json", "{\"returnSecureToken\":true}", resp);
    if (cod == 200 && !deserializeJson(d, resp)) {
      idToken = d["idToken"].as<String>();
      uidColeira = d["localId"].as<String>();
      prefsAuth.putString("refresh", d["refreshToken"].as<String>());
      tokenExpira = millis() + d["expiresIn"].as<String>().toInt() * 1000UL;
      nova = true;
    } else {
      Serial.printf("[auth] erro %d ao criar a conta da coleira. Ative o login Anonimo no Firebase.\n", cod);
    }
  }
  prefsAuth.end();
  if (idToken.length()) {
    static String mostrado;
    if (nova || mostrado != uidColeira) {
      Serial.println("==============================================================");
      Serial.printf("[auth] UID DA COLEIRA: %s\n", uidColeira.c_str());
      Serial.printf("[auth] Para parear, digite o codigo %s no site (Primeiros passos)\n", codigoPareamento.c_str());
      Serial.println("==============================================================");
      mostrado = uidColeira;
    }
  }
  return idToken.length() > 0;
}

int requisicao(const char *metodo, const String &url, const String &corpo, String *resposta = nullptr) {
  WiFiClientSecure cli;
  cli.setCACert(GOOGLE_RAIZES);    // confere o certificado do Google (nada de setInsecure)
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(cli, url)) return -1;
  http.addHeader("Content-Type", "application/json");
  if (idToken.length()) http.addHeader("Authorization", "Bearer " + idToken);
  int cod = corpo.length() ? http.sendRequest(metodo, corpo) : http.sendRequest(metodo);
  if (resposta && cod > 0) *resposta = http.getString();
  http.end();
  if (cod == 403 && !avisouPermissao) {
    avisouPermissao = true;
    Serial.printf("[auth] Firestore recusou (403). A coleira ja foi vinculada no site? UID: %s\n", uidColeira.c_str());
  }
  if (cod == 401) tokenExpira = 0;   // token vencido: renova na proxima volta
  return cod;
}

double lerNumero(JsonVariantConst f) {
  if (f["doubleValue"].is<double>()) return f["doubleValue"].as<double>();
  if (f["integerValue"].is<const char *>()) return atof(f["integerValue"].as<const char *>());
  return NAN;
}

// Le o documento config/area no formato REST do Firestore. Falso = documento invalido (mantem a area atual).
bool lerAreaFirestore(const String &resp, Area &nova) {
  JsonDocument doc;
  if (deserializeJson(doc, resp)) return false;
  JsonObjectConst f = doc["fields"];
  double la = lerNumero(f["lat"]), ln = lerNumero(f["lng"]), r = lerNumero(f["raio"]);
  if (isnan(la) || isnan(ln) || isnan(r) || r < 5) return false;

  nova = Area(); nova.lat = la; nova.lng = ln; nova.raio = r; nova.escala = r;
  // Poligono desenhado no site: pontos = [{lat, lng}, ...]. Qualquer ponto invalido -> usa o circulo.
  const char *forma = f["forma"]["stringValue"] | "circulo";
  JsonArrayConst pts = f["pontos"]["arrayValue"]["values"];
  if (!strcmp(forma, "poligono") && pts.size() >= 3 && pts.size() <= AREA_MAX_PONTOS) {
    uint8_t n = 0; bool ok = true;
    for (JsonVariantConst p : pts) {
      double pla = lerNumero(p["mapValue"]["fields"]["lat"]), pln = lerNumero(p["mapValue"]["fields"]["lng"]);
      if (isnan(pla) || isnan(pln) || distanciaMetros(la, ln, pla, pln) > 5000) { ok = false; break; }
      nova.plat[n] = pla; nova.plng[n] = pln; n++;
    }
    if (ok) { nova.n = n; nova.escala = escalaPoligono(nova); }
    else Serial.println("[area] poligono invalido; usando o circulo");
  }
  return true;
}

void buscarArea() {
  String resp;
  int cod = requisicao("GET", urlFirestore("pets/" + petId + "/config/area"), "", &resp);
  if (cod == 404) {
    static bool avisou = false;
    if (!avisou) Serial.println("[area] nenhuma area salva no site ainda: sem alertas de saida ate o tutor marcar a casa");
    avisou = true;
    return;
  }
  if (cod != 200) { Serial.printf("[area] GET %d (usando a area atual)\n", cod); return; }
  Area nova;
  if (!lerAreaFirestore(resp, nova)) return;
  xSemaphoreTake(trava, portMAX_DELAY);
  bool mudou = !areaDefinida || nova.lat != area.lat || nova.lng != area.lng || nova.raio != area.raio || nova.n != area.n || nova.escala != area.escala;
  for (int i = 0; !mudou && i < nova.n; i++) mudou = nova.plat[i] != area.plat[i] || nova.plng[i] != area.plng[i];
  area = nova;
  if (mudou) areaTrocada = true;
  areaDefinida = true;
  xSemaphoreGive(trava);
  if (!mudou) return;                     // mesma area: nao repete a mensagem a cada 30 s
  if (nova.n) Serial.printf("[area] poligono com %d cantos, casa %.6f, %.6f (meia largura %.0f m)\n", nova.n, nova.lat, nova.lng, nova.escala);
  else Serial.printf("[area] circulo: casa %.6f, %.6f raio %.0f m\n", nova.lat, nova.lng, nova.raio);
}

// modo pet perdido: o tutor liga/desliga no site (perfis/{PET_ID}.perdido)
void buscarModoPerdido() {
  String resp;
  // mask.fieldPaths: o Firestore devolve so o campo "perdido" (sem a foto do pet)
  int cod = requisicao("GET", urlFirestore("perfis/" + petId) + "&mask.fieldPaths=perdido&mask.fieldPaths=nome", "", &resp);
  if (cod == 404) return;                                   // perfil ainda nao criado
  if (cod != 200) { Serial.printf("[perdido] GET %d\n", cod); return; }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) return;
  bool perdido = doc["fields"]["perdido"]["booleanValue"] | false;
  const char *nome = doc["fields"]["nome"]["stringValue"] | "";
  if (strlen(nome) && petNome != nome) { petNome = nome; if (petDaMemoria) salvarMemoria("nome", petNome); }
  xSemaphoreTake(trava, portMAX_DELAY);
  bool mudou = perdido != estado.perdido;
  estado.perdido = perdido;
  xSemaphoreGive(trava);
  if (mudou) {
    Serial.printf("[perdido] modo pet perdido %s\n", perdido ? "LIGADO" : "desligado");
    perdidoMudouPeloSite = perdido ? 1 : 0;
  }
}

int publicarEstado(const Estado &e) {
  JsonDocument doc;
  JsonObject f = doc["fields"].to<JsonObject>();
  f["nome"]["stringValue"] = petNome;
  f["lat"]["doubleValue"] = e.lat;
  f["lng"]["doubleValue"] = e.lng;
  f["gpsFix"]["booleanValue"] = e.gpsFix;
  f["satelites"]["integerValue"] = String(e.satelites);
  f["batimentos"]["integerValue"] = String(e.bpm);
  f["coleiraNoPet"]["booleanValue"] = e.coleiraNoPet;
  f["dentroArea"]["booleanValue"] = e.dentroArea;
  f["distancia"]["doubleValue"] = round(e.distancia);
  f["bateria"]["integerValue"] = String(e.bateriaPct);
  f["modoPerdido"]["booleanValue"] = e.perdido;
  f["bpmRepouso"]["integerValue"] = String(e.bpmRepouso);
  f["emRepouso"]["booleanValue"] = e.emRepouso;
  f["saudeAlerta"]["stringValue"] = e.saudeAlerta > 0 ? "alto" : e.saudeAlerta < 0 ? "baixo" : "";
  xSemaphoreTake(trava, portMAX_DELAY);
  Base b = base;
  xSemaphoreGive(trava);
  f["baseRepouso"]["integerValue"] = String((int)lround(b.media));
  f["baseDesvio"]["doubleValue"] = round(sqrtf(b.var) * 10) / 10.0;
  f["baseDias"]["integerValue"] = String(b.dias);
  if (e.usb) f["usb"]["booleanValue"] = true;
  if (e.emPasseio) {                                           // confirma ao site: "pode sair"
    f["emPasseio"]["booleanValue"] = true;
    time_t ate = e.passeioAte; struct tm u; gmtime_r(&ate, &u);
    char b[25]; strftime(b, sizeof(b), "%Y-%m-%dT%H:%M:%SZ", &u);
    f["passeioAte"]["timestampValue"] = b;
  }                 // sem bateria: o site mostra "USB"
#ifdef BPM_SIMULADO
  f["bpmSimulado"]["booleanValue"] = true;                     // o site mostra "ficticio"
#endif
#ifdef MODO_DEMO
  f["demo"]["booleanValue"] = true;                            // o site mostra "posicao simulada"
  f["demoFase"]["stringValue"] = nomeFaseDemo(e.demoFase);
#endif
  String iso = agoraISO();
  if (iso.length()) f["atualizadoEm"]["timestampValue"] = iso;
  String corpo; serializeJson(doc, corpo);
  int cod = requisicao("PATCH", urlFirestore("pets/" + petId), corpo);
  Serial.printf("[envio] %d  lat %.6f lng %.6f  bpm %d  noPet %d  dentro %d  bat %d%%\n",
                cod, e.lat, e.lng, e.bpm, e.coleiraNoPet, e.dentroArea, e.bateriaPct);
  if (cod == 403) conferirPareamento();     // o tutor desfez o pareamento?
  return cod;
}

const char *textoEvento(TipoEvento t) {
  switch (t) {
    case SAIU_AREA:        return "saiu da area segura";
    case VOLTOU_AREA:      return "voltou para a area segura";
    case COLEIRA_REMOVIDA: return "esta sem a coleira (coleira removida)";
    case COLEIRA_COLOCADA: return "esta com a coleira de novo";
    case BATIMENTO_ALTO:   return "esta com o batimento em repouso acima do normal dele";
    case BATIMENTO_BAIXO:  return "esta com o batimento em repouso abaixo do normal dele";
    case SAIU_PASSEIO:     return "saiu para passear (alertas de saida pausados)";
    case VOLTOU_PASSEIO:   return "voltou do passeio";
    default:               return "esta com a bateria da coleira baixa";
  }
}
const char *codigoEvento(TipoEvento t) {
  const char *c[] = {"saiu_area", "voltou_area", "coleira_removida", "coleira_colocada", "bateria_baixa",
                     "batimento_alto", "batimento_baixo", "saiu_passeio", "voltou_passeio"};
  return c[t];
}

#if TELEGRAM_ATIVO
#include "telegram.h"
#endif

void tratarEvento(const Evento &ev) {
  JsonDocument doc;
  JsonObject f = doc["fields"].to<JsonObject>();
  f["pet"]["stringValue"] = petId;
  f["tipo"]["stringValue"] = codigoEvento(ev.tipo);
#ifdef MODO_DEMO
  f["mensagem"]["stringValue"] = petNome + " " + textoEvento(ev.tipo) + " (demonstracao)";
#else
  f["mensagem"]["stringValue"] = petNome + " " + textoEvento(ev.tipo);
#endif
  f["lat"]["doubleValue"] = ev.lat;
  f["lng"]["doubleValue"] = ev.lng;
  String iso = agoraISO();
  if (iso.length()) f["criadoEm"]["timestampValue"] = iso;
  String corpo; serializeJson(doc, corpo);
  int cod = requisicao("POST", urlFirestore("pets/" + petId + "/alertas"), corpo);
  Serial.printf("[alerta] %s -> %d\n", codigoEvento(ev.tipo), cod);

#if TELEGRAM_ATIVO
  alertaTelegram(ev.tipo, ev.lat, ev.lng);
#endif

#if WHATSAPP_ATIVO
  if (ev.tipo == SAIU_AREA || ev.tipo == COLEIRA_REMOVIDA || ev.tipo == BATERIA_BAIXA ||
      ev.tipo == BATIMENTO_ALTO || ev.tipo == BATIMENTO_BAIXO) {
    String msg = String("Alerta da coleira: ") + petNome + " " + textoEvento(ev.tipo) + ".";
    if (ev.lat != 0) msg += "\nLocalizacao: https://maps.google.com/?q=" + String(ev.lat, 6) + "," + String(ev.lng, 6);
    String url = "https://api.callmebot.com/whatsapp.php?phone=" + urlEncode(WHATSAPP_TELEFONE) +
                 "&text=" + urlEncode(msg) + "&apikey=" CALLMEBOT_APIKEY;
    int c = requisicao("GET", url, "");
    Serial.printf("[whatsapp] %d\n", c);
  }
#endif
}

// ------------------------------------------------ saude: resumo do dia e o "normal" do pet
String dataLocal() {
  time_t t = time(nullptr);
  if (t < 1700000000) return "";
  struct tm l; localtime_r(&t, &l);
  char b[11]; strftime(b, sizeof(b), "%Y-%m-%d", &l);
  return String(b);
}

void carregarBase() {
  prefs.begin("saude", false);
  base.media = prefs.getFloat("media", 0);
  base.var = prefs.getFloat("var", 0);
  base.dias = prefs.getInt("dias", 0);
  Serial.printf("[saude] normal do pet: %.0f bpm (desvio %.1f, %d dias)\n", base.media, sqrtf(base.var), base.dias);
}

// fecha um dia: se teve repouso suficiente, ajusta o normal do pet (media movel de ~7 dias)
void aprenderDia(const Dia &d) {
  if (d.bpmRepousoN < MIN_MINUTOS_REPOUSO_DIA) {
    Serial.printf("[saude] %s: so %d min de repouso medido, nao entra no aprendizado\n", d.data, d.bpmRepousoN);
    return;
  }
  float m = d.bpmRepousoSoma / d.bpmRepousoN;
  xSemaphoreTake(trava, portMAX_DELAY);
  if (base.dias == 0) { base.media = m; base.var = 25; }
  else {
    float a = 1.0f / min(base.dias + 1, 7);
    float delta = m - base.media;
    base.media += a * delta;
    base.var = (1 - a) * (base.var + a * delta * delta);
  }
  base.dias++;
  Base b = base;
  xSemaphoreGive(trava);
  prefs.putFloat("media", b.media);
  prefs.putFloat("var", b.var);
  prefs.putInt("dias", b.dias);
  Serial.printf("[saude] dia %s: repouso %.0f bpm -> normal agora %.0f bpm (%d dias)\n", d.data, m, b.media, b.dias);
}

String urlDia(const char *data) { return urlFirestore("pets/" + petId + "/saude/" + data); }

void publicarDia(const Dia &d) {
  if (!d.data[0]) return;
  JsonDocument doc;
  JsonObject f = doc["fields"].to<JsonObject>();
  f["pet"]["stringValue"] = petId;
  f["data"]["stringValue"] = d.data;
  f["distanciaM"]["integerValue"] = String((long)lround(d.distanciaM));
  f["minutosAtivos"]["integerValue"] = String(d.minutosAtivos);
  f["bpmRepousoSoma"]["integerValue"] = String((long)lround(d.bpmRepousoSoma));
  f["bpmRepousoN"]["integerValue"] = String(d.bpmRepousoN);
  f["bpmRepousoMin"]["integerValue"] = String(d.bpmRepousoMin);
  f["bpmRepousoMax"]["integerValue"] = String(d.bpmRepousoMax);
  String iso = agoraISO();
  if (iso.length()) f["atualizadoEm"]["timestampValue"] = iso;
  String corpo; serializeJson(doc, corpo);
  int cod = requisicao("PATCH", urlDia(d.data), corpo);
  Serial.printf("[saude] %s: %.0f m, %d min ativos, repouso %d min -> %d\n", d.data, d.distanciaM, d.minutosAtivos, d.bpmRepousoN, cod);
}

// se a coleira reiniciou no meio do dia, continua somando de onde parou
void retomarDia(const String &data) {
  String resp;
  if (requisicao("GET", urlDia(data.c_str()), "", &resp) != 200) return;
  JsonDocument doc;
  if (deserializeJson(doc, resp)) return;
  JsonObjectConst f = doc["fields"];
  auto num = [&](const char *k) { double v = lerNumero(f[k]); return isnan(v) ? 0.0 : v; };
  xSemaphoreTake(trava, portMAX_DELAY);
  dia.distanciaM += num("distanciaM");
  dia.minutosAtivos += (int)num("minutosAtivos");
  dia.bpmRepousoSoma += num("bpmRepousoSoma");
  dia.bpmRepousoN += (int)num("bpmRepousoN");
  int mn = (int)num("bpmRepousoMin"), mx = (int)num("bpmRepousoMax");
  if (mn && (!dia.bpmRepousoMin || mn < dia.bpmRepousoMin)) dia.bpmRepousoMin = mn;
  if (mx > dia.bpmRepousoMax) dia.bpmRepousoMax = mx;
  xSemaphoreGive(trava);
  Serial.printf("[saude] retomando %s do Firebase\n", data.c_str());
}

void cuidarDoDia() {
  static unsigned long ultEnvio = 0;
  String hoje = dataLocal();
  if (!hoje.length()) return;
  xSemaphoreTake(trava, portMAX_DELAY);
  bool vazio = !dia.data[0];
  bool virou = !vazio && hoje != dia.data;
  Dia anterior = dia;
  if (vazio) strncpy(dia.data, hoje.c_str(), sizeof(dia.data));
  if (virou) { dia = Dia(); strncpy(dia.data, hoje.c_str(), sizeof(dia.data)); }
  xSemaphoreGive(trava);

  if (vazio) retomarDia(hoje);
  if (virou) { publicarDia(anterior); aprenderDia(anterior); }
  if (virou || ultEnvio == 0 || millis() - ultEnvio > INTERVALO_RESUMO_MS) {
    xSemaphoreTake(trava, portMAX_DELAY);
    Dia copia = dia;
    xSemaphoreGive(trava);
    publicarDia(copia);
    ultEnvio = millis();
  }
}

// ------------------------------------------------ pareamento (pareamento/{codigo})
// A coleira registra o proprio UID; o tutor reivindica o codigo no site e grava o pet.
// As regras do Firestore conferem quem pode escrever o que (ver site/firestore.rules).
String urlPareamento() { return urlFirestore("pareamento/" + codigoPareamento); }

// true quando a coleira ja sabe de qual pet ela e
bool cuidarPareamento() {
  static unsigned long ult = 0;
  static bool avisouConflito = false;
  if (petId.length()) { aguardandoPareamento = false; return true; }
  aguardandoPareamento = true;
  if (ult && millis() - ult < 15000) return false;
  ult = millis();
  String resp, iso = agoraISO();
  int cod = requisicao("GET", urlPareamento(), "", &resp);
  if (cod == 404) {                                   // primeira vez: registra o UID da coleira
    String corpo = "{\"fields\":{\"uid\":{\"stringValue\":\"" + uidColeira + "\"},\"criadoEm\":{\"timestampValue\":\"" + iso + "\"}}}";
    cod = requisicao("PATCH", urlPareamento() + "&currentDocument.exists=false", corpo);
    Serial.printf("[pareamento] codigo %s registrado (%d). Digite-o no site.\n", codigoPareamento.c_str(), cod);
    return false;
  }
  if (cod != 200) { Serial.printf("[pareamento] GET %d\n", cod); return false; }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) return false;
  const char *uid = doc["fields"]["uid"]["stringValue"] | "";
  const char *pet = doc["fields"]["pet"]["stringValue"] | "";
  if (!strlen(uid)) {                                 // o tutor digitou o codigo antes: completa com o UID
    String corpo = "{\"fields\":{\"uid\":{\"stringValue\":\"" + uidColeira + "\"},\"vistoEm\":{\"timestampValue\":\"" + iso + "\"}}}";
    cod = requisicao("PATCH", urlPareamento() + "&updateMask.fieldPaths=uid&updateMask.fieldPaths=vistoEm", corpo);
    Serial.printf("[pareamento] UID enviado para a reserva do tutor (%d)\n", cod);
    return false;
  }
  if (uidColeira != uid) {
    if (!avisouConflito) Serial.println("[pareamento] este codigo esta ligado a outra conta de coleira. No site, desfaca o pareamento e tente de novo.");
    avisouConflito = true;
    return false;
  }
  if (!strlen(pet)) { Serial.printf("[pareamento] aguardando o tutor digitar %s no site\n", codigoPareamento.c_str()); return false; }
  petId = pet;
  petDaMemoria = true;
  salvarMemoria("pet", petId);
  aguardandoPareamento = false;
  Serial.printf("[pareamento] PAREADA com o pet %s\n", petId.c_str());
  return true;
}

// Firestore recusou: se o tutor desfez o pareamento, a coleira esquece o pet e volta a esperar
void conferirPareamento() {
  static unsigned long ult = 0;
  if (!petDaMemoria || (ult && millis() - ult < 60000)) return;
  ult = millis();
  String resp;
  int cod = requisicao("GET", urlPareamento(), "", &resp);
  JsonDocument doc;
  bool aindaMeu = cod == 200 && !deserializeJson(doc, resp) && petId == (doc["fields"]["pet"]["stringValue"] | "");
  if (cod == 404 || (cod == 200 && !aindaMeu)) {
    Serial.println("[pareamento] o tutor desfez o pareamento: voltando a aguardar um novo");
    salvarMemoria("pet", ""); salvarMemoria("nome", "");
    petId = ""; petDaMemoria = false;
  }
}

// "2026-11-30T15:30:00.123Z" -> segundos UTC (0 se invalido)
uint32_t lerHoraISO(const char *s) {
  int a, m, d, h, mi, se;
  if (!s || sscanf(s, "%4d-%2d-%2dT%2d:%2d:%2d", &a, &m, &d, &h, &mi, &se) != 6) return 0;
  a -= m <= 2;                                   // dias desde 1970 (algoritmo de Howard Hinnant)
  long era = (a >= 0 ? a : a - 399) / 400;
  unsigned yoe = (unsigned)(a - era * 400);
  unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  long dias = era * 146097 + (long)doe - 719468;
  return (uint32_t)(dias * 86400L + h * 3600L + mi * 60L + se);
}

// Modo passeio: le pets/{pet}/config/passeio. Um passeio que ja terminou (o pet voltou) nao vale de novo.
void buscarPasseio() {
  static String ultimoEm, encerradoEm;
  static String petVisto;
  if (petVisto != petId) { petVisto = petId; ultimoEm = ""; encerradoEm = ""; }
  if (passeioTerminou) { encerradoEm = ultimoEm; passeioTerminou = false; }
  String resp;
  int cod = requisicao("GET", urlFirestore("pets/" + petId + "/config/passeio"), "", &resp);
  uint32_t ate = 0;
  if (cod == 200) {
    JsonDocument doc;
    if (deserializeJson(doc, resp)) return;
    ultimoEm = doc["fields"]["em"]["timestampValue"] | "";
    if (ultimoEm != encerradoEm) ate = lerHoraISO(doc["fields"]["ate"]["timestampValue"] | "");
  } else if (cod != 404) return;               // erro de rede: mantem o que sabia
  xSemaphoreTake(trava, portMAX_DELAY);
  bool mudou = estado.passeioAte != ate;
  estado.passeioAte = ate;
  xSemaphoreGive(trava);
  if (mudou) Serial.printf("[passeio] %s\n", ate ? "ligado pelo site" : "desligado");
}

#ifdef MODO_DEMO
// Comando do app (pets/{pet}/config/demo = {acao, em}). So vale o que chegar depois que a
// pulseira ligou: o ultimo comando antigo e ignorado para nao repetir uma "saida" de ontem.
void buscarPedidoDemo() {
  static String ultimoEm;
  static bool sincronizado = false;
  static String petVisto;
  if (petVisto != petId) { petVisto = petId; sincronizado = false; ultimoEm = ""; }
  String resp;
  int cod = requisicao("GET", urlFirestore("pets/" + petId + "/config/demo"), "", &resp);
  if (cod == 404) { sincronizado = true; return; }
  if (cod != 200) return;
  JsonDocument doc;
  if (deserializeJson(doc, resp)) return;
  String acao = doc["fields"]["acao"]["stringValue"] | "";
  String em = doc["fields"]["em"]["timestampValue"] | "";
  if (!sincronizado) { sincronizado = true; ultimoEm = em; return; }
  if (em == ultimoEm) return;
  ultimoEm = em;
  int8_t p = pedidoPorNome(acao);
  if (p == PEDIDO_NADA) return;
  demoPedido = p;
  Serial.printf("[demo] pedido do app: %s\n", acao.c_str());
}
#endif

// Decide se o estado vai para o Firebase agora. Mudancas importantes vao na hora;
// movimento vai com intervalo minimo; sem nada novo, so o "estou viva".
enum MotivoEnvio : uint8_t { NAO_ENVIA, ENVIO_PRIMEIRO, ENVIO_AREA, ENVIO_COLEIRA, ENVIO_PERDIDO, ENVIO_SAUDE,
                             ENVIO_BATERIA, ENVIO_GPS, ENVIO_ANDOU, ENVIO_VIVA, ENVIO_DEMO, ENVIO_PASSEIO };
MotivoEnvio motivoEnvio(const Estado &e, const Estado &ult, bool jaEnviou, unsigned long desde) {
  if (!jaEnviou) return ENVIO_PRIMEIRO;
  if (e.dentroArea != ult.dentroArea) return ENVIO_AREA;
  if (e.coleiraNoPet != ult.coleiraNoPet) return ENVIO_COLEIRA;
  if (e.perdido != ult.perdido) return ENVIO_PERDIDO;
  if (e.saudeAlerta != ult.saudeAlerta) return ENVIO_SAUDE;
  if (e.demoFase != ult.demoFase) return ENVIO_DEMO;     // so muda no modo demonstracao
  if (e.emPasseio != ult.emPasseio || (e.emPasseio && e.passeioAte != ult.passeioAte)) return ENVIO_PASSEIO;
  bool agitado = !e.dentroArea || e.perdido;
  unsigned long minimo = agitado ? ENVIO_MIN_FORA_MS : ENVIO_MIN_MS;
  if (desde >= minimo) {
    if (ult.bateriaPct - e.bateriaPct >= 5 || (e.bateriaPct <= BATERIA_BAIXA_PCT && ult.bateriaPct > BATERIA_BAIXA_PCT)) return ENVIO_BATERIA;
    if (e.gpsFix != ult.gpsFix) return ENVIO_GPS;
    if (e.gpsFix && ult.gpsFix && distanciaMetros(ult.lat, ult.lng, e.lat, e.lng) >= MOVER_ENVIO_M) return ENVIO_ANDOU;
  }
  if (desde >= INTERVALO_VIVA_MS) return ENVIO_VIVA;
  return NAO_ENVIA;
}

void tarefaRede(void *) {
  unsigned long ultEnvio = 0, ultArea = 0, ultPerdido = 0, ultPasseio = 0;
#ifdef MODO_DEMO
  unsigned long ultDemo = 0;
#endif
  bool primeira = true, jaEnviou = false;
  Estado enviado;                       // o que o Firebase tem agora (para comparar)
  String petAtual;
  for (;;) {
    if (!conectarWiFi()) { vTaskDelay(pdMS_TO_TICKS(5000)); continue; }
    if (!garantirToken()) { vTaskDelay(pdMS_TO_TICKS(10000)); continue; }
    if (!cuidarPareamento()) { vTaskDelay(pdMS_TO_TICKS(1000)); continue; }
    if (petAtual != petId) { petAtual = petId; primeira = true; jaEnviou = false; }   // pareou com um pet (novo)

#if TELEGRAM_ATIVO
    static bool telegramPronto = false;
    if (!telegramPronto) { iniciarTelegram(); telegramPronto = true; }
#endif

    if (primeira || millis() - ultArea > INTERVALO_AREA_MS) { buscarArea(); ultArea = millis(); }
    if (primeira || millis() - ultPerdido > INTERVALO_PERDIDO_MS) { buscarModoPerdido(); ultPerdido = millis(); }
    if (primeira || passeioTerminou || millis() - ultPasseio > INTERVALO_PASSEIO_MS) { buscarPasseio(); ultPasseio = millis(); }
#ifdef MODO_DEMO
    if (primeira || millis() - ultDemo > DEMO_CONSULTA_MS) { buscarPedidoDemo(); ultDemo = millis(); }
#endif

    Evento ev;
    while (xQueueReceive(filaEventos, &ev, 0) == pdTRUE) tratarEvento(ev);

    cuidarDoDia();

#if TELEGRAM_ATIVO
    if (perdidoMudouPeloSite >= 0) { avisarPerdidoPeloSite(perdidoMudouPeloSite == 1); perdidoMudouPeloSite = -1; }
    cuidarTelegram();     // le os comandos do bot
#endif

    xSemaphoreTake(trava, portMAX_DELAY);
    Estado copia = estado;
    xSemaphoreGive(trava);
    // Sem chip de dados: a coleira so sincroniza pelo Wi-Fi. Se o pet sair da area, o evento
    // SAIU_AREA (com o ponto da saida) fica na fila e e enviado assim que houver Wi-Fi.
    MotivoEnvio m = motivoEnvio(copia, enviado, jaEnviou, millis() - ultEnvio);
    if (m != NAO_ENVIA) {
      int cod = publicarEstado(copia);
      if (cod == 200) { enviado = copia; jaEnviou = true; }
      ultEnvio = millis();               // mesmo com erro: tenta de novo so depois do intervalo
    }
    primeira = false;
    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

// ================================================= setup / loop
void setup() {
  Serial.begin(115200);
  pinMode(PINO_LED, OUTPUT);
  analogSetPinAttenuation(PINO_BATERIA, ADC_11db);

  carregarProvisionamento();
  trava = xSemaphoreCreateMutex();
  filaEventos = xQueueCreate(10, sizeof(Evento));
  carregarBase();

  SerialGPS.begin(9600, SERIAL_8N1, PINO_GPS_RX, PINO_GPS_TX);
  Serial.printf("[gps] lendo o TX do GPS no GPIO%d (o teste que funcionou usou o GPIO16)\n", PINO_GPS_RX);

#ifdef PRESENCA_ULTRASSOM
  pinMode(PINO_TRIG, OUTPUT);
  pinMode(PINO_ECHO, INPUT);
  Serial.printf("[presenca] ultrassom no lugar do MAX30102 (TRIG %d, ECHO %d): no pet = algo a ate %d cm\n",
                PINO_TRIG, PINO_ECHO, (int)PRESENCA_ATE_CM);
  Serial.println("[presenca] batimentos FICTICIOS: nao entram no aprendizado de saude nem geram alerta");
#else
  Wire.begin(PINO_SDA, PINO_SCL);
  sensorOk = sensor.begin(Wire, I2C_SPEED_FAST);
  if (sensorOk) {
    sensor.setup();                    // configuracao padrao da SparkFun (IR + vermelho)
    sensor.setPulseAmplitudeRed(0x0A); // vermelho fraco: so indica que esta ligado
    sensor.setPulseAmplitudeGreen(0);
    Serial.println("[max30102] ok");
  } else {
    Serial.println("[max30102] NAO encontrado - confira SDA/SCL e alimentacao");
  }
#endif

#ifdef MODO_DEMO
  Serial.println("[demo] MODO DEMONSTRACAO: a posicao e simulada a partir da area do site.");
  Serial.println("[demo] comandos: demo sair | demo voltar | demo passeio | demo casa | demo gps (ou o botao BOOT)");
#endif
  // pisca 3x: ligou
  for (int i = 0; i < 3; i++) { digitalWrite(PINO_LED, 1); delay(120); digitalWrite(PINO_LED, 0); delay(120); }

  xTaskCreatePinnedToCore(tarefaRede, "rede", 16384, nullptr, 1, nullptr, 0);   // TLS do Firebase + Telegram
}

void loop() {
  lerComandoSerial();
  lerGPS();
  lerSensorCardiaco();
  lerBateria();
  avaliarMinuto();
  cuidarPasseio();
  atualizarLED();

  // depuracao: mostra o IR para calibrar LIMIAR_PRESENCA_IR
  static unsigned long ult = 0;
#ifdef PRESENCA_ULTRASSOM
  if (millis() - ult > 2000) {
    ult = millis();
    Serial.printf("[debug] distancia %.1f cm  noPet %d  bpm %d (ficticio)  sats %d  fix %d  gps %lu bytes, %lu frases ok, %lu com erro\n", ultimaDistanciaCm,
                  (int)estado.coleiraNoPet, bpmMedio, (int)gps.satellites.value(), gps.location.isValid(),
                  (unsigned long)gps.charsProcessed(), (unsigned long)gps.passedChecksum(), (unsigned long)gps.failedChecksum());
  }
#else
  if (millis() - ult > 2000 && sensorOk) {
    ult = millis();
#ifdef MODO_DEMO
    Serial.printf("[debug] IR %ld  bpm %d  demo %s\n", ultimoIR, bpmMedio, nomeFaseDemo(demoFase));
#else
    Serial.printf("[debug] IR %ld  sats %d  fix %d\n", ultimoIR, (int)gps.satellites.value(), gps.location.isValid());
#endif
  }
#endif
}
