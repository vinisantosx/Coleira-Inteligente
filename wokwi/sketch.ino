// Vitalar - simulação no Wokwi (https://wokwi.com/projects/new/esp32)
// Cole diagram.json e este sketch. Mostra a lógica da coleira sem Wi-Fi/Firebase:
//  - presença pelo HC-SR04 (mude a distância no sensor: <= 8 cm = coleira no pet)
//  - batimento fictício enquanto o MAX30102 não está instalado
//  - GPS simulado: o pet anda em volta da casa e sai da área segura (raio de 50 m)
//  - LED: 1 piscada a cada 2 s = em casa; pisca rápido = fora da área
// O Wokwi não tem o módulo NEO-6M, por isso a posição é simulada.
#include <math.h>
const int TRIG = 26, ECHO = 27, LED = 25;
const double CASA_LAT = -12.125996, CASA_LNG = -38.808147, RAIO_M = 50;

float distanciaCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 25000UL);
  return us ? us / 58.0 : -1;
}
double distM(double la1, double lo1, double la2, double lo2) {
  const double R = 6371000, k = M_PI / 180;
  double dla = (la2 - la1) * k, dlo = (lo2 - lo1) * k;
  double a = sin(dla / 2) * sin(dla / 2) + cos(la1 * k) * cos(la2 * k) * sin(dlo / 2) * sin(dlo / 2);
  return 2 * R * atan2(sqrt(a), sqrt(1 - a));
}
bool dentro = true;
void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT); pinMode(LED, OUTPUT);
  Serial.println("[vitalar] simulacao Wokwi: HC-SR04 + LED + GPS simulado");
}
void loop() {
  static unsigned long ult = 0;
  unsigned long t = millis();
  if (t - ult >= 2000) {
    ult = t;
    float cm = distanciaCm();
    bool noPet = cm >= 0 && cm <= 8;
    int bpm = noPet ? 70 + (int)(10 * sin(t / 9000.0)) : 0;
    double ang = t / 20000.0, r = 30 + 40 * (0.5 + 0.5 * sin(t / 30000.0));     // anda entre 30 e 70 m da casa
    double lat = CASA_LAT + (r * cos(ang)) / 111320.0;
    double lng = CASA_LNG + (r * sin(ang)) / (111320.0 * cos(CASA_LAT * M_PI / 180));
    double d = distM(CASA_LAT, CASA_LNG, lat, lng);
    bool agora = d <= RAIO_M;
    if (agora != dentro) { dentro = agora; Serial.printf("[alerta] %s\n", dentro ? "voltou para a area segura" : "saiu da area segura"); }
    Serial.printf("[debug] distancia %.1f cm  noPet %d  bpm %d (ficticio)  lat %.6f lng %.6f  %.0f m da casa  %s\n",
                  cm, noPet, bpm, lat, lng, d, dentro ? "DENTRO" : "FORA");
  }
  digitalWrite(LED, dentro ? (t % 2000) < 80 : (t / 150) % 2);
}
