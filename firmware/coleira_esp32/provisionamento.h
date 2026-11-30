#pragma once
// ===================== CONFIGURACAO PELO CELULAR E PAREAMENTO =====================
// Nada de senha do Wi-Fi nem id do pet compilados no firmware:
//
//  1) Codigo da coleira: na primeira vez que liga, a coleira sorteia um codigo como K7M2-Q9XP
//     e guarda para sempre (memoria "fabrica"). Ele aparece no Monitor Serial e na pagina de
//     configuracao; imprima numa etiqueta DENTRO da caixa (quem tem o codigo pode parear).
//  2) Wi-Fi: sem rede salva (ou sem conseguir conectar logo depois de ligar), a coleira cria a
//     rede "Vitalar-XXXX" (senha = codigo sem o traco). No celular, entre nela: a pagina de
//     configuracao abre sozinha (ou acesse 192.168.4.1). Escolha o Wi-Fi de casa (2,4 GHz).
//  3) Pareamento: o tutor digita o codigo no site. A coleira registra o proprio UID em
//     pareamento/{codigo}; quando o tutor reivindica o codigo, ela descobre o pet e guarda.
//     Funciona nas duas ordens (codigo no site antes ou depois de a coleira ligar).
//
// Compatibilidade: se o config.h ainda tiver WIFI_SSID / PET_ID, eles valem enquanto a
// memoria estiver vazia (instalacao antiga continua funcionando).
// No Monitor Serial: "config" abre a rede de configuracao; "esquecer" apaga Wi-Fi e pet.

#include <WebServer.h>
#include <DNSServer.h>

String wifiSsid, wifiSenha, petId, petNome, codigoPareamento;
bool petDaMemoria = false;                 // o pet veio do pareamento (e nao do config.h)
volatile bool emConfiguracao = false;      // LED: pisca devagar (rede Vitalar-XXXX aberta)
volatile bool aguardandoPareamento = false;// LED: duas piscadas a cada 2 s
volatile bool pedirPortal = false;         // "config" no Monitor Serial
bool jaConectou = false;                   // conectou ao Wi-Fi alguma vez desde que ligou

// sem 0/O, 1/I/L: nada de confundir ao digitar
static const char ALFABETO[] = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

bool codigoValido(const String &c) {
  if (c.length() != 9 || c[4] != '-') return false;
  for (int i = 0; i < 9; i++) if (i != 4 && !strchr(ALFABETO, c[i])) return false;
  return true;
}
String gerarCodigo() {
  String c;
  for (int i = 0; i < 8; i++) {
    if (i == 4) c += '-';
    c += ALFABETO[esp_random() % (sizeof(ALFABETO) - 1)];
  }
  return c;
}
String senhaRede() { String s = codigoPareamento; s.replace("-", ""); return s; }
String nomeRede() {
  char b[16];
  snprintf(b, sizeof b, "Vitalar-%04X", (unsigned)(ESP.getEfuseMac() & 0xFFFF));
  return String(b);
}

void salvarMemoria(const char *chave, const String &valor) {
  Preferences p;
  p.begin("vitalar", false);
  if (valor.length()) p.putString(chave, valor); else p.remove(chave);
  p.end();
}

void carregarProvisionamento() {
  Preferences p;
  p.begin("fabrica", false);                 // "esquecer" nao apaga o codigo
  codigoPareamento = p.getString("codigo", "");
  if (!codigoValido(codigoPareamento)) { codigoPareamento = gerarCodigo(); p.putString("codigo", codigoPareamento); }
  p.end();

  p.begin("vitalar", true);
  wifiSsid = p.getString("ssid", "");
  wifiSenha = p.getString("senha", "");
  petId = p.getString("pet", "");
  petNome = p.getString("nome", "");
  p.end();
  petDaMemoria = petId.length() > 0;

#ifdef WIFI_SSID
  if (!wifiSsid.length() && strcmp(WIFI_SSID, "NOME_DA_REDE") != 0) { wifiSsid = WIFI_SSID; wifiSenha = WIFI_SENHA; }
#endif
#ifdef PET_ID
  if (!petId.length()) petId = PET_ID;
#endif
#ifdef PET_NOME
  if (!petNome.length()) petNome = PET_NOME;
#endif
  if (!petNome.length()) petNome = "seu pet";

  Serial.println("==============================================================");
  Serial.printf("[vitalar] CODIGO DA COLEIRA: %s\n", codigoPareamento.c_str());
  Serial.printf("[vitalar] rede de configuracao: %s  senha: %s\n", nomeRede().c_str(), senhaRede().c_str());
  Serial.printf("[vitalar] Wi-Fi: %s  pet: %s\n", wifiSsid.length() ? wifiSsid.c_str() : "(nenhum)",
                petId.length() ? petId.c_str() : "(aguardando pareamento)");
  Serial.println("==============================================================");
}

void esquecerTudo() {
  Preferences p;
  p.begin("vitalar", false);
  p.clear();
  p.end();
  Serial.println("[vitalar] Wi-Fi e pet apagados. Reiniciando...");
  delay(500);
  ESP.restart();
}

// ------------------------------------------------ portal (rede temporaria da coleira)
String escapar(const String &s) {
  String o;
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') o += "&amp;"; else if (c == '<') o += "&lt;"; else if (c == '>') o += "&gt;";
    else if (c == '"') o += "&quot;"; else if (c == '\'') o += "&#39;"; else o += c;
  }
  return o;
}

static const char PAGINA_TOPO[] =
  "<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
  "<title>Vitalar: configurar a coleira</title><style>"
  "body{font:16px/1.45 system-ui,sans-serif;margin:0;background:#eef4ef;color:#22302a}"
  "main{max-width:440px;margin:auto;padding:20px}h1{font-size:1.35rem;margin:.2em 0}"
  ".cartao{background:#fff;border-radius:16px;padding:18px;margin:14px 0;box-shadow:0 1px 3px #0002}"
  "label{display:block;font-weight:600;margin:12px 0 4px}select,input{width:100%;box-sizing:border-box;font:inherit;padding:11px;border:1px solid #b9c8bf;border-radius:10px}"
  "button{margin-top:16px;width:100%;padding:13px;border:0;border-radius:12px;background:#2e7d57;color:#fff;font:600 1rem system-ui}"
  ".codigo{font:700 1.6rem ui-monospace,monospace;letter-spacing:.08em;color:#2e7d57}.dica{color:#5f6e67;font-size:.9rem}"
  "</style><main><p class=dica>Vitalar</p>";

String paginaInicio() {
  int n = WiFi.scanNetworks();
  String opcoes;
  for (int i = 0; i < n && i < 25; i++) {
    String s = WiFi.SSID(i);
    if (!s.length() || opcoes.indexOf(">" + escapar(s) + " (") >= 0) continue;     // sem nome ou repetida
    opcoes += "<option value=\"" + escapar(s) + "\">" + escapar(s) + " (" + String(WiFi.RSSI(i)) + " dBm)</option>";
  }
  String h = PAGINA_TOPO;
  h += "<h1>Configurar o Wi-Fi da coleira</h1>"
       "<div class=cartao><p>Código desta coleira:</p><p class=codigo>" + codigoPareamento + "</p>"
       "<p class=dica>No site do Vitalar, em <b>Primeiros passos &gt; Parear a coleira</b>, digite este código.</p></div>"
       "<form class=cartao method=post action=/salvar>"
       "<label for=rede>Wi-Fi da sua casa</label><select id=rede name=ssid>" + opcoes +
       "<option value=\"\">Outra rede (digitar o nome)</option></select>"
       "<label for=outra>Nome da rede (se não apareceu acima)</label><input id=outra name=outra maxlength=32 autocomplete=off>"
       "<label for=senha>Senha do Wi-Fi</label><input id=senha name=senha type=password maxlength=63 autocomplete=off>"
       "<p class=dica>A coleira só funciona em redes de 2,4 GHz. Se o roteador separa 2,4 e 5 GHz, escolha a de 2,4.</p>"
       "<button>Salvar e conectar</button></form></main>";
  return h;
}

void abrirPortal(unsigned long duracaoMs) {
  WebServer servidor(80);
  DNSServer dns;
  bool salvo = false;
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(nomeRede().c_str(), senhaRede().c_str());
  delay(300);
  dns.start(53, "*", WiFi.softAPIP());                 // qualquer endereco -> a pagina da coleira
  auto inicio = [&]() { servidor.send(200, "text/html; charset=utf-8", paginaInicio()); };
  servidor.on("/", HTTP_GET, inicio);
  servidor.on("/salvar", HTTP_POST, [&]() {
    String ssid = servidor.arg("ssid");
    if (!ssid.length()) ssid = servidor.arg("outra");
    ssid.trim();
    String senha = servidor.arg("senha");
    String h = PAGINA_TOPO;
    if (!ssid.length() || ssid.length() > 32 || (senha.length() && (senha.length() < 8 || senha.length() > 63))) {
      h += "<h1>Confira os dados</h1><div class=cartao><p>Escolha uma rede e digite a senha (8 a 63 caracteres; deixe vazia só em rede aberta).</p>"
           "<p><a href=/>Voltar</a></p></div></main>";
      servidor.send(400, "text/html; charset=utf-8", h);
      return;
    }
    salvarMemoria("ssid", ssid);
    salvarMemoria("senha", senha);
    h += "<h1>Pronto!</h1><div class=cartao><p>A coleira vai reiniciar e se conectar a <b>" + escapar(ssid) + "</b>.</p>"
         "<p>Volte para o Wi-Fi normal do celular e acompanhe no site do Vitalar: ele avisa quando a coleira aparecer.</p>"
         "<p class=dica>Se o LED voltar a piscar devagar, a senha não funcionou: entre de novo nesta rede e corrija.</p></div></main>";
    servidor.send(200, "text/html; charset=utf-8", h);
    salvo = true;
  });
  // celulares testam a internet ao entrar na rede: responder com a pagina abre o portal sozinho
  servidor.onNotFound([&]() { servidor.sendHeader("Location", "http://192.168.4.1/", true); servidor.send(302, "text/plain", ""); });
  servidor.begin();
  emConfiguracao = true;
  Serial.printf("[config] rede %s aberta (senha %s) por %lu min\n", nomeRede().c_str(), senhaRede().c_str(), duracaoMs / 60000);

  unsigned long t0 = millis();
  while (!salvo && (duracaoMs == 0 || millis() - t0 < duracaoMs)) {
    dns.processNextRequest();
    servidor.handleClient();
    delay(5);
  }
  if (salvo) { delay(1500); ESP.restart(); }        // reinicia ja com a rede nova
  servidor.stop();
  dns.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  emConfiguracao = false;
  Serial.println("[config] rede de configuracao fechada; tentando o Wi-Fi salvo");
}

bool comandoDemo(const String &linha);   // demo.h

// le comandos do Monitor Serial (nucleo 1)
void lerComandoSerial() {
  static String linha;
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\n' && c != '\r') { if (linha.length() < 20) linha += c; continue; }
    linha.trim();
    if (linha == "config") pedirPortal = true;
    else if (linha == "esquecer") esquecerTudo();
    else if (linha.startsWith("demo")) comandoDemo(linha);
    else if (linha == "codigo") Serial.printf("[vitalar] codigo %s, rede %s\n", codigoPareamento.c_str(), nomeRede().c_str());
    linha = "";
  }
}
