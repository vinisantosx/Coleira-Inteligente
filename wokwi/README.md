# Vitalar no Wokwi

Simulação da coleira (ESP32 + HC-SR04 + LED + GPS simulado).

1. Abra https://wokwi.com/projects/new/esp32
2. Troque o conteúdo de `diagram.json` e de `sketch.ino` pelos desta pasta.
3. Clique em ▶. No sensor ultrassônico, mude a distância (≤ 8 cm = coleira no pet).
4. No Monitor Serial aparecem presença, batimento fictício, posição e os alertas de saída/volta.

O Wokwi não tem o módulo GPS NEO-6M; a posição é simulada em volta da casa.
O firmware completo (Wi-Fi, Firebase, Telegram) está em `firmware/coleira_esp32`.
