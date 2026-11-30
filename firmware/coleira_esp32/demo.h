#pragma once
// ===================== MODO DEMONSTRACAO (exposicao) =====================
// Liga com #define MODO_DEMO no config.h. So a POSICAO e simulada: o GPS de verdade e
// trocado por uma rota calculada a partir da area segura salva no site. Todo o resto
// e o codigo real: margem, confirmacao de leituras, poligono, envio ao Firebase,
// alertas, Telegram, LED e modo perdido. O sensor de batimentos continua medindo de verdade.
//
// Comandos (qualquer um deles):
//   Monitor Serial:  demo sair | demo voltar | demo passeio | demo casa | demo gps | demo
//   Botao BOOT:      toque curto = sair / voltar;  segurar 2 s = passeio
//   App (painel):    cartao "Modo demonstracao" (grava pets/{pet}/config/demo)
//
// Sem MODO_DEMO nada disto e compilado: uma coleira de verdade nunca aceita posicao falsa.

#ifdef MODO_DEMO

#ifndef DEMO_VELOCIDADE_MS
#define DEMO_VELOCIDADE_MS   2.5    // "passo" do pet simulado (2,5 m/s = trote)
#endif
#ifndef DEMO_FORA_M
#define DEMO_FORA_M         60.0    // ate onde ele vai alem do limite da area
#endif
#ifndef DEMO_CONSULTA_MS
#define DEMO_CONSULTA_MS   3000UL   // de quanto em quanto tempo le os comandos do app
#endif
#ifndef PINO_BOTAO_DEMO
#define PINO_BOTAO_DEMO        0    // botao BOOT da placa (-1 desliga)
#endif

enum FaseDemo : uint8_t { DEMO_CASA = 1, DEMO_SAINDO, DEMO_FORA, DEMO_VOLTANDO, DEMO_PASSEIO, DEMO_GPS };
enum PedidoDemo : int8_t { PEDIDO_NADA = -1, PEDIDO_CASA, PEDIDO_SAIR, PEDIDO_VOLTAR, PEDIDO_PASSEIO, PEDIDO_GPS };

const char *nomeFaseDemo(uint8_t f) {
  switch (f) {
    case DEMO_CASA: return "casa";       case DEMO_SAINDO: return "saindo";
    case DEMO_FORA: return "fora";       case DEMO_VOLTANDO: return "voltando";
    case DEMO_PASSEIO: return "passeio"; case DEMO_GPS: return "gps";
    default: return "";
  }
}
int8_t pedidoPorNome(const String &s) {
  if (s == "casa") return PEDIDO_CASA;
  if (s == "sair") return PEDIDO_SAIR;
  if (s == "voltar") return PEDIDO_VOLTAR;
  if (s == "passeio") return PEDIDO_PASSEIO;
  if (s == "gps") return PEDIDO_GPS;
  return PEDIDO_NADA;
}

volatile int8_t demoPedido = PEDIDO_NADA;   // escrito pela rede/serial/botao, lido no nucleo 1

// estado da simulacao (so o nucleo 1 mexe)
static uint8_t demoFase = DEMO_CASA, demoFaseFim = DEMO_CASA;
static double dLat = 0, dLng = 0;          // posicao simulada
static bool dPos = false;
static double rLat[8], rLng[8];             // rota: pontos a percorrer
static uint8_t rN = 0, rI = 0;
static double casaLat = 0, casaLng = 0;     // de onde a simulacao parte

// metros (x leste, y norte) a partir de (lat0, lng0) -> lat/lng
static void deMetros(double lat0, double lng0, double x, double y, double &lat, double &lng) {
  const double R = 6371000.0, r = PI / 180.0;
  lat = lat0 + y / (R * r);
  lng = lng0 + x / (R * r * cos(lat0 * r));
}

// ponto de partida: a casa marcada no site (ou o meio do contorno, se a casa ficou fora dele)
static void casaDaArea(const Area &a, double &lat, double &lng) {
  lat = a.lat; lng = a.lng;
  if (a.n < 3 || distanciaAoLimite(a, a.lat, a.lng, nullptr) < 0) return;
  double sl = 0, sg = 0;
  for (uint8_t i = 0; i < a.n; i++) { sl += a.plat[i]; sg += a.plng[i]; }
  lat = sl / a.n; lng = sg / a.n;
}

// direcao de saida: para o lado mais perto do contorno (circulo: nordeste)
static void direcaoSaida(const Area &a, double hLat, double hLng, double &ux, double &uy) {
  ux = 0.7071; uy = 0.7071;
  if (a.n < 3) return;
  double melhor = 1e12;
  for (uint8_t i = 0, j = a.n - 1; i < a.n; j = i++) {
    double xi, yi, xj, yj;
    paraMetros(hLat, hLng, a.plat[i], a.plng[i], xi, yi);
    paraMetros(hLat, hLng, a.plat[j], a.plng[j], xj, yj);
    double mx = (xi + xj) / 2, my = (yi + yj) / 2, d = sqrt(mx * mx + my * my);
    if (d > 1 && d < melhor) { melhor = d; ux = mx / d; uy = my / d; }
  }
}

// anda de (hLat, hLng) na direcao (ux, uy) ate ficar "extra" metros alem do limite
static void pontoAlem(const Area &a, double hLat, double hLng, double ux, double uy, double extra,
                      double &lat, double &lng, double &s) {
  for (s = 0; s < 3000; s += 2) {
    deMetros(hLat, hLng, ux * s, uy * s, lat, lng);
    if (distanciaAoLimite(a, lat, lng, nullptr) > extra) return;
  }
}

static void novaRota(uint8_t fase, uint8_t fim) { demoFase = fase; demoFaseFim = fim; rI = 0; }

static void aplicarPedidoDemo(const Area &a, int8_t p) {
  double hLat, hLng, ux, uy, s, aLat, aLng;
  casaDaArea(a, hLat, hLng);
  casaLat = hLat; casaLng = hLng;
  if (!dPos) { dLat = hLat; dLng = hLng; dPos = true; }
  direcaoSaida(a, hLat, hLng, ux, uy);
  pontoAlem(a, hLat, hLng, ux, uy, DEMO_FORA_M, aLat, aLng, s);

  switch (p) {
    case PEDIDO_CASA:
      dLat = hLat; dLng = hLng; rN = 0; novaRota(DEMO_CASA, DEMO_CASA);
      Serial.println("[demo] de volta ao ponto de partida (casa)");
      break;
    case PEDIDO_SAIR:
      rLat[0] = aLat; rLng[0] = aLng; rN = 1; novaRota(DEMO_SAINDO, DEMO_FORA);
      Serial.printf("[demo] saindo da area: vai ate %.0f m alem do limite\n", (double)DEMO_FORA_M);
      break;
    case PEDIDO_VOLTAR:
      rLat[0] = hLat; rLng[0] = hLng; rN = 1; novaRota(DEMO_VOLTANDO, DEMO_CASA);
      Serial.println("[demo] voltando para casa");
      break;
    case PEDIDO_PASSEIO: {
      // casa -> saida -> 50 m adiante -> 60 m para o lado -> volta pela saida -> casa (~2 min)
      double px = -uy, py = ux, x, y;          // perpendicular
      paraMetros(hLat, hLng, aLat, aLng, x, y);
      uint8_t n = 0;
      rLat[n] = aLat; rLng[n] = aLng; n++;
      deMetros(hLat, hLng, x + ux * 50, y + uy * 50, rLat[n], rLng[n]); n++;
      deMetros(hLat, hLng, x + ux * 50 + px * 60, y + uy * 50 + py * 60, rLat[n], rLng[n]); n++;
      double cl, cg; deMetros(hLat, hLng, x + px * 60, y + py * 60, cl, cg);
      if (distanciaAoLimite(a, cl, cg, nullptr) > 0) { rLat[n] = cl; rLng[n] = cg; n++; }   // so se ficar fora
      rLat[n] = aLat; rLng[n] = aLng; n++;
      rLat[n] = hLat; rLng[n] = hLng; n++;
      rN = n; novaRota(DEMO_PASSEIO, DEMO_CASA);
      Serial.println("[demo] passeio pelo quarteirao");
      break;
    }
    case PEDIDO_GPS:
      rN = 0; novaRota(DEMO_GPS, DEMO_GPS);
      Serial.println("[demo] usando o GPS de verdade (perto de uma janela ajuda)");
      break;
  }
}

// Botao BOOT: toque curto alterna sair/voltar; segurar 2 s = passeio
static void lerBotaoDemo() {
#if PINO_BOTAO_DEMO >= 0
  static bool iniciado = false, apertado = false, longo = false;
  static unsigned long desde = 0;
  if (!iniciado) { pinMode(PINO_BOTAO_DEMO, INPUT_PULLUP); iniciado = true; }
  bool agora = digitalRead(PINO_BOTAO_DEMO) == LOW;
  if (agora && !apertado) { apertado = true; longo = false; desde = millis(); }
  if (agora && apertado && !longo && millis() - desde > 2000) { longo = true; demoPedido = PEDIDO_PASSEIO; }
  if (!agora && apertado) {
    apertado = false;
    if (!longo && millis() - desde > 40)
      demoPedido = (demoFase == DEMO_FORA || demoFase == DEMO_SAINDO) ? PEDIDO_VOLTAR : PEDIDO_SAIR;
  }
#endif
}

// Troca a leitura do GPS pela posicao simulada (menos na fase "gps"). Roda 1x por segundo.
void demoPasso(const Area &a, Leitura &l) {
  int8_t p = demoPedido;
  if (p != PEDIDO_NADA) { demoPedido = PEDIDO_NADA; aplicarPedidoDemo(a, p); }

  double hLat, hLng;
  casaDaArea(a, hLat, hLng);
  // a area mudou no site com o pet "em casa": acompanha a casa nova
  if (!dPos || (demoFase == DEMO_CASA && distanciaMetros(hLat, hLng, casaLat, casaLng) > 1)) {
    dLat = hLat; dLng = hLng; dPos = true;
  }
  casaLat = hLat; casaLng = hLng;
  if (demoFase == DEMO_GPS) return;

  // anda ate o proximo ponto da rota
  double andou = 0, resta = DEMO_VELOCIDADE_MS;
  while (rI < rN && resta > 0) {
    double d = distanciaMetros(dLat, dLng, rLat[rI], rLng[rI]);
    if (d <= resta) { dLat = rLat[rI]; dLng = rLng[rI]; rI++; resta -= d; andou += d; }
    else {
      double x, y; paraMetros(dLat, dLng, rLat[rI], rLng[rI], x, y);
      deMetros(dLat, dLng, x * resta / d, y * resta / d, dLat, dLng);
      andou += resta; resta = 0;
    }
  }
  if (rN && rI >= rN && demoFase != demoFaseFim) {
    demoFase = demoFaseFim; rN = 0;
    Serial.printf("[demo] chegou: %s\n", nomeFaseDemo(demoFase));
  }

  l.fix = true; l.boa = true;              // GPS "perfeito": 10 satelites, ~4 m de precisao
  l.lat = dLat; l.lng = dLng;
  l.sats = 10; l.precisao = 4;
  l.kmh = andou * 3.6;
}

// Monitor Serial: "demo sair", "demo voltar", ...
bool comandoDemo(const String &linha) {
  String arg = linha.substring(4); arg.trim();
  if (!arg.length()) {
    Serial.printf("[demo] fase: %s. Comandos: demo sair | voltar | passeio | casa | gps\n", nomeFaseDemo(demoFase));
    return true;
  }
  int8_t p = pedidoPorNome(arg);
  if (p == PEDIDO_NADA) { Serial.println("[demo] comando desconhecido. Use: demo sair | voltar | passeio | casa | gps"); return false; }
  demoPedido = p;
  return true;
}

#else   // sem MODO_DEMO

bool comandoDemo(const String &) {
  Serial.println("[demo] modo demonstracao desligado. Para a exposicao: #define MODO_DEMO no config.h");
  return false;
}

#endif
