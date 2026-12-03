"""
Vitalar - case para peitoral (protótipo). Modelo paramétrico, unidades em mm.

Gera as peças para imprimir (STL), dois GLB para visualizar e um relatório de checagem:
  out/01_case_base.stl            corpo principal (abre para cima)
  out/02_case_tampa.stl           tampa com LED, QR e rebaixo de vedação (já virada para imprimir)
  out/03_bandeja_isolante.stl     separa a bateria da ESP32
  out/04_sensor_base.stl          cápsula do MAX30102 (janela encosta na pele)
  out/05_sensor_tampa.stl
  out/06_clipe_alca_x4.stl        grampo que prende o cabo na borda de qualquer alça
  out/case_detalhe.glb            case com os componentes, para conferir as posições
  out/peitoral_montado.glb        conjunto no peitoral (dorso + sensor no peito)

Eixos da case: X = ao longo da coluna do pet (+X aponta para a cabeça), Y = para os lados, Z = para cima.

Para mudar medidas, edite os parâmetros abaixo e rode:
  pip install manifold3d trimesh numpy
  python peitoral.py
"""
import json
import math
import os

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold, set_circular_segments

set_circular_segments(64)
AQUI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(AQUI, "out")
os.makedirs(OUT, exist_ok=True)

# ---------------- parâmetros ----------------
FOLGA = 0.4
FURO_PILOTO = 1.8         # parafuso M2 x 8 auto-atarraxante (rosca direto no plástico)
FURO_PASSANTE = 2.4

# fixação: tira de velcro ou a própria alça do peitoral passa pelas abas
TIRA_MAX = 25.0           # aceita tiras de 15 a 25 mm
RASGO_X, RASGO_Y = 3.6, TIRA_MAX + 2.0
ABA_C, ABA_E = 10.0, 3.0
ABA_Y = RASGO_Y + 9.0

# alça do peitoral onde vão os clipes do cabo
ALCA_E = 2.0              # espessura da fita (nylon típico: 1,5 a 2,2 mm)

# case principal
CAV_X, CAV_Y, CAV_H = 68.0, 33.0, 22.0
PISO = 2.4
CORPO_X, CORPO_Y, RAIO_CANTO = 80.0, 44.0, 7.0
TAMPA_E = 2.4
ALT_CORPO = PISO + CAV_H

# cápsula do sensor (MAX30102)
S_CAV_X, S_CAV_Y, S_CAV_H = 23.0, 18.0, 6.0
S_PISO = 1.2
S_X, S_Y, S_R = 34.0, 29.0, 5.0
S_TAMPA_E = 1.6
JANELA = (9.0, 6.0)

# componentes (envelopes medidos dos módulos comuns no Brasil)
BAT_DIM = (40.0, 30.0, 8.0)         # LiPo 803040, 1000 mAh
TP_DIM = (17.0, 28.0, 5.0)          # TP4056 USB-C (girado: USB na parede +Y)
ESP_DIM = (52.0, 28.5)              # ESP32 DevKit V1 (30 pinos), sem barra de pinos
GPS_DIM = (36.0, 24.5)              # placa NEO-6M (GY-GPS6MV2)
PATCH_DIM = (25.0, 25.0, 4.0)       # antena cerâmica do GPS
LED_D = 5.0


# ---------------- primitivas ----------------
def rrect(w, h, r, altura, z0=0.0):
    r = min(r, w / 2 - 0.01, h / 2 - 0.01)
    cs = CrossSection.square([w - 2 * r, h - 2 * r], center=True).offset(r, JoinType.Round)
    return Manifold.extrude(cs, altura).translate([0, 0, z0])


def box(x0, x1, y0, y1, z0, z1):
    return Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])


def cyl(r, h, x=0, y=0, z=0, r2=None):
    return Manifold.cylinder(h, r, r if r2 is None else r2).translate([x, y, z])


def abas(comp_corpo):
    """Abas nas pontas (X) com rasgo para a tira passar."""
    partes = []
    for s in (-1, 1):
        cx = s * (comp_corpo / 2 + ABA_C / 2 - 1.0)
        aba = rrect(ABA_C + 8.0, ABA_Y, 3.0, ABA_E).translate([cx - s * 3, 0, 0])
        partes.append(aba)
    return partes


def rasgos(comp_corpo):
    return [rrect(RASGO_X, RASGO_Y, 1.2, ABA_E + 2, -1).translate([s * (comp_corpo / 2 + ABA_C / 2), 0, 0])
            for s in (-1, 1)]


def cantos(cx, cy, off):
    return [(sx * (cx / 2 + off), sy * (cy / 2 + off)) for sx in (-1, 1) for sy in (-1, 1)]


# ======================================================
# LAYOUT INTERNO (de baixo para cima)
#  1. bateria + carregador + chave no piso
#  2. bandeja isolante
#  3. ESP32 (deslocada para a USB encostar na parede +X)
#  4. placa do GPS por cima da ESP32, antena logo abaixo da tampa (o dorso fica virado para o céu)
# ======================================================
BAT = dict(x0=-30, x1=-30 + BAT_DIM[0], y0=-BAT_DIM[1] / 2, y1=BAT_DIM[1] / 2, z0=PISO, z1=PISO + BAT_DIM[2])
TP = dict(x0=16, x1=16 + TP_DIM[0], y0=-12.5, y1=-12.5 + TP_DIM[1], z0=PISO, z1=PISO + TP_DIM[2])
CH = dict(x0=-34, x1=-30.4, y0=-4.3, y1=4.3, z0=PISO, z1=PISO + 3.5)        # chave SS12D00
BANDEJA_Z = PISO + 8.3
ESP_DX = CAV_X / 2 - ESP_DIM[0] / 2 - 0.5     # USB da ESP a 0,5 mm da parede
ESP_X0, ESP_X1 = ESP_DX - ESP_DIM[0] / 2, ESP_DX + ESP_DIM[0] / 2
EZ = BANDEJA_Z + 1.2                          # sobre a bandeja (1,2 mm)
GZ = EZ + 6.0 + 0.8
GPS = dict(x0=-34, x1=-34 + GPS_DIM[0], y0=-GPS_DIM[1] / 2, y1=GPS_DIM[1] / 2, z0=GZ, z1=GZ + 1.6)
PATCH = dict(x0=9, x1=9 + PATCH_DIM[0], y0=-12.5, y1=12.5, z0=ALT_CORPO - 4.9, z1=ALT_CORPO - 0.9)
LED_X, LED_Y = 3.0, 0.0
QR_X = -17.0

# ======================================================
# CASE - BASE
# ======================================================
base = rrect(CORPO_X, CORPO_Y, RAIO_CANTO, ALT_CORPO)
for a in abas(CORPO_X):
    base = base + a
cavidade = box(-CAV_X / 2, CAV_X / 2, -CAV_Y / 2, CAV_Y / 2, PISO, ALT_CORPO + 1)
base = base - cavidade
for r in rasgos(CORPO_X):
    base = base - r

FUROS = cantos(CAV_X, CAV_Y, 2.3)
for (x, y) in FUROS:
    base = base - cyl(FURO_PILOTO / 2, 13, x, y, ALT_CORPO - 12.5)

# USB-C do carregador (parede +Y): recarga da bateria
usb_tp_x = (TP["x0"] + TP["x1"]) / 2
usb_tp_z = PISO + 1.6 + 1.7
base = base - rrect(9.6, 4.0, 1.4, 20).rotate([-90, 0, 0]).translate([usb_tp_x, CAV_Y / 2 - 1, usb_tp_z])
base = base - rrect(13.0, 7.5, 3.0, 10).rotate([-90, 0, 0]).translate([usb_tp_x, CORPO_Y / 2 - 3.0, usb_tp_z])

# USB da ESP32 (parede +X): gravar o firmware e ligar no notebook no modo demonstração
usb_esp_z = EZ + 1.6 + 1.6
base = base - rrect(4.4, 9.8, 1.4, 20).rotate([0, 90, 0]).translate([CAV_X / 2 - 1, 0, usb_esp_z])
base = base - rrect(8.5, 12.5, 3.0, 10).rotate([0, 90, 0]).translate([CORPO_X / 2 - 4.6, 0, usb_esp_z])

# chave liga/desliga (parede -X) com rebaixo para o dedo não ligar sem querer
ch_z = PISO + 1.75
base = base - box(-CORPO_X / 2 - 1, -CAV_X / 2 + 0.5, -3.2, 3.2, ch_z - 1.4, ch_z + 1.4)
base = base - box(-CORPO_X / 2 - 1, -CAV_X / 2 - 1.5, -6.0, 6.0, ch_z - 3.5, ch_z + 3.5)

# saída do cabo do sensor (parede -Y, baixa, entre a bateria e o carregador)
CABO_X, CABO_Z = 13.0, PISO + 3.0
base = base - cyl(2.0, 20).rotate([90, 0, 0]).translate([CABO_X, -CAV_Y / 2 + 1, CABO_Z])
# alívio de tensão: dois furinhos no piso para uma abraçadeira de 2,5 mm
for dx in (-3.5, 3.5):
    base = base - box(CABO_X + dx - 1.4, CABO_X + dx + 1.4, -CAV_Y / 2 + 1.0, -CAV_Y / 2 + 2.6, -1, PISO + 1)

# nome "Vitalar" gravado na lateral esquerda (-Y), lido de fora
from matplotlib.font_manager import FontProperties
from matplotlib.textpath import TextPath
from manifold3d import FillRule
NOME_ALT, NOME_X0, NOME_Z0, GRAVA = 8.5, -27.0, 12.5, 0.6
_tp = TextPath((0, 0), "Vitalar", size=NOME_ALT, prop=FontProperties(family="DejaVu Sans", weight="bold"))
_pol = [np.asarray(p)[:-1].tolist() for p in _tp.to_polygons() if len(p) > 3]
NOME = Manifold.extrude(CrossSection(_pol, FillRule.EvenOdd), GRAVA + 1.5).rotate([90, 0, 0]) \
    .translate([NOME_X0, -CORPO_Y / 2 + GRAVA, NOME_Z0])
base = base - NOME
NOME_LARG = float(_tp.get_extents().x1)

# ======================================================
# CASE - TAMPA (com rebaixo de vedação nos lados longos)
# ======================================================
tampa = rrect(CORPO_X, CORPO_Y, RAIO_CANTO, TAMPA_E)
LABIO_E, LABIO_H = 1.2, 1.6
for s in (-1, 1):
    y_out = s * (CAV_Y / 2 - FOLGA / 2)
    y_in = y_out - s * LABIO_E
    tampa = tampa + box(-CAV_X / 2 + 1.0, CAV_X / 2 - 1.0, min(y_in, y_out), max(y_in, y_out), -LABIO_H, 0.01)
for (x, y) in FUROS:
    tampa = tampa - cyl(FURO_PASSANTE / 2, TAMPA_E + 2, x, y, -1)
    tampa = tampa - cyl(1.2, 1.01, x, y, TAMPA_E - 1.0, r2=2.3)      # escareado
tampa = tampa - cyl(LED_D / 2 + 0.1, TAMPA_E + 2, LED_X, LED_Y, -1)
tampa = tampa - cyl(3.2, 1.0, LED_X, LED_Y, -0.01)                    # colar do LED
tampa = tampa - rrect(22.4, 22.4, 1.5, 1, TAMPA_E - 0.6).translate([QR_X, 0, 0])   # adesivo QR 22 x 22
# logo Vitalar gravada (a plaquinha com o batimento e a patinha, igual ao ícone do app)
LOGO_X, LOGO_ESC = 18.0, 0.35     # centro em X e mm por unidade do SVG


def logo_svg(u, v):
    """Ponto do SVG da marca (viewBox 100 x 100) para a tampa: o topo da plaquinha aponta para +Y."""
    return LOGO_X + (u - 50) * LOGO_ESC, -(v - 50) * LOGO_ESC


def anel(u, v, r, meia_espessura, z0, h):
    x, y = logo_svg(u, v)
    return cyl((r + meia_espessura) * LOGO_ESC, h, x, y, z0) - cyl((r - meia_espessura) * LOGO_ESC, h + 2, x, y, z0 - 1)


def traco(pts, meia, z0, h):
    m = Manifold()
    for (u0, v0), (u1, v1) in zip(pts, pts[1:]):
        a, b = logo_svg(u0, v0), logo_svg(u1, v1)
        m = m + Manifold.hull(cyl(meia * LOGO_ESC, h, a[0], a[1], z0) + cyl(meia * LOGO_ESC, h, b[0], b[1], z0))
    return m


def logo(z0, h):
    m = anel(50, 56, 30, 1.6, z0, h)                    # contorno da plaquinha
    m = m + anel(50, 21, 8, 2.0, z0, h)                 # argola
    m = m + anel(50, 31.5, 3.6, 1.0, z0, h)             # furo da plaquinha
    m = m + traco([(25, 51), (37, 51), (41.5, 43), (47, 59), (52.5, 39.5), (57, 51), (75, 51)], 2.1, z0, h)   # batimento
    x, y = logo_svg(50, 77.5)
    m = m + cyl(1.0, h, 0, 0, z0).scale([5 * LOGO_ESC, 4.2 * LOGO_ESC, 1]).translate([x, y, 0])            # almofada da pata
    for (u, v) in [(43.6, 71.8), (47.8, 68.8), (52.2, 68.8), (56.4, 71.8)]:
        x, y = logo_svg(u, v)
        m = m + cyl(2.1 * LOGO_ESC, h, x, y, z0)
    return m


LOGO = logo(TAMPA_E - GRAVA, GRAVA + 1)
tampa = tampa - LOGO
# seta gravada indicando a cabeça do pet (+X)
seta = Manifold.hull(cyl(0.6, 1, 34.5, 0, TAMPA_E - 0.5) + cyl(0.6, 1, 30.5, 3.5, TAMPA_E - 0.5)) + \
    Manifold.hull(cyl(0.6, 1, 34.5, 0, TAMPA_E - 0.5) + cyl(0.6, 1, 30.5, -3.5, TAMPA_E - 0.5))
tampa = tampa - seta

# ======================================================
# BANDEJA ISOLANTE
# ======================================================
bandeja = rrect(CAV_X - 1.0, CAV_Y - 1.0, 1.0, 1.2)
bandeja = bandeja - box(10.5, 15.5, -16, -7, -1, 3)      # fios do cabo e do carregador
bandeja = bandeja - box(-33, -29, -6, 6, -1, 3)          # fios da chave
# a ESP32 apoia direto na bandeja; uma fita dupla-face fina segura no lugar

# ======================================================
# CÁPSULA DO SENSOR
# ======================================================
S_ALT = S_PISO + S_CAV_H
sbase = rrect(S_X, S_Y, S_R, S_ALT)
for a in abas(S_X):
    sbase = sbase + a
sbase = sbase - box(-S_CAV_X / 2, S_CAV_X / 2, -S_CAV_Y / 2, S_CAV_Y / 2, S_PISO, S_ALT + 1)
for r in rasgos(S_X):
    sbase = sbase - r
sbase = sbase - rrect(JANELA[0], JANELA[1], 1.0, S_PISO + 2, -1)
FUROS_S = cantos(S_CAV_X, S_CAV_Y, 2.3)
for (x, y) in FUROS_S:
    sbase = sbase - cyl(FURO_PILOTO / 2, 6.5, x, y, S_ALT - 6.0)
sbase = sbase - cyl(1.9, 10, 0, 0, 0).rotate([0, 90, 0]).translate([S_CAV_X / 2 - 1, 0, S_PISO + 4.0])

stampa = rrect(S_X, S_Y, S_R, S_TAMPA_E)
for (x, y) in FUROS_S:
    stampa = stampa - cyl(FURO_PASSANTE / 2, S_TAMPA_E + 2, x, y, -1)
    stampa = stampa - cyl(1.2, 0.81, x, y, S_TAMPA_E - 0.8, r2=2.1)

# ======================================================
# CLIPE DE ALÇA: grampo em U que morde a borda da fita (serve em qualquer largura)
# perfil desenhado em XY e extrudado em Z (imprime deitado, sem suporte)
# ======================================================
CL_W, CL_L, CL_P = 8.0, 10.0, 1.6
VAO = ALCA_E - 0.4                    # aperta a fita
y1 = CL_P
y2 = y1 + VAO
y3 = y2 + CL_P
clipe = box(0, CL_L, 0, y1, 0, CL_W) + box(0, CL_L, y2, y3, 0, CL_W) + box(CL_L, CL_L + CL_P, 0, y3, 0, CL_W)
clipe = clipe + box(0, 1.2, y1 - 0.01, y1 + 0.3, 0, CL_W) + box(0, 1.2, y2 - 0.3, y2 + 0.01, 0, CL_W)  # dentinhos
TUBO_R = 1.85                         # cabo de 4 vias de até 3,6 mm
tubo_c = (CL_L / 2 + 0.8, y3 + TUBO_R + 0.9)
clipe = clipe + cyl(TUBO_R + 1.3, CL_W, tubo_c[0], tubo_c[1])
clipe = clipe - cyl(TUBO_R, CL_W + 2, tubo_c[0], tubo_c[1], -1)
clipe = clipe - box(tubo_c[0] - 1.1, tubo_c[0] + 1.1, tubo_c[1], tubo_c[1] + 10, -1, CL_W + 1)


# ======================================================
# EXPORTAÇÃO
# ======================================================
def to_tm(m, cor=None):
    mesh = m.to_mesh()
    v = np.asarray(mesh.vert_properties)[:, :3]
    f = np.asarray(mesh.tri_verts)
    t = trimesh.Trimesh(v, f, process=True)
    if cor is not None:
        t.visual.face_colors = np.tile(np.array(cor, dtype=np.uint8), (len(t.faces), 1))
    return t


pecas = {
    "01_case_base": base,
    "02_case_tampa": tampa.mirror([0, 0, 1]).translate([0, 0, TAMPA_E]),     # face com o QR para baixo
    "03_bandeja_isolante": bandeja,
    "04_sensor_base": sbase,
    "05_sensor_tampa": stampa.mirror([0, 0, 1]).translate([0, 0, S_TAMPA_E]),
    "06_clipe_alca_x4": clipe,
}
info = {}
for nome, m in pecas.items():
    bb = m.bounding_box()
    m = m.translate([0, 0, -bb[2]])          # apoia na mesa (z = 0)
    t = to_tm(m)
    t.export(os.path.join(OUT, nome + ".stl"))
    info[nome] = dict(estanque=bool(t.is_watertight), volume_cm3=round(t.volume / 1000, 2),
                      massa_petg_g=round(t.volume / 1000 * 1.27, 1),
                      dimensoes_mm=[round(float(d), 1) for d in t.extents])

# ======================================================
# COMPONENTES (para checar encaixe e para o GLB)
# ======================================================
C = dict(
    case=(46, 125, 87, 255), tampa=(234, 241, 236, 255), bandeja=(207, 224, 58, 255),
    bateria=(70, 110, 170, 255), pcb=(31, 112, 62, 255), pcb_azul=(37, 99, 166, 255),
    chip=(30, 30, 30, 255), metal=(190, 196, 200, 255), antena=(222, 205, 160, 255),
    led=(220, 50, 40, 255), qr=(20, 20, 20, 255), chave=(60, 60, 60, 255),
)


def bx(d):
    return box(d["x0"], d["x1"], d["y0"], d["y1"], d["z0"], d["z1"])


comp = {
    "bateria": (rrect(BAT_DIM[0], BAT_DIM[1], 2, BAT_DIM[2] - 0.4).translate([(BAT["x0"] + BAT["x1"]) / 2, 0, PISO]), C["bateria"]),
    "carregador_placa": (box(TP["x0"], TP["x1"], TP["y0"], TP["y1"], PISO, PISO + 1.6), C["pcb_azul"]),
    "carregador_usb": (box(usb_tp_x - 4.5, usb_tp_x + 4.5, TP["y1"] - 7.3, TP["y1"] + 0.3, PISO + 1.6, PISO + 4.8), C["metal"]),
    "chave": (box(CH["x0"], CH["x1"], CH["y0"], CH["y1"], CH["z0"], CH["z1"]) +
              box(-CORPO_X / 2 + 2.6, CH["x0"], -0.8, 0.8, ch_z - 0.8, ch_z + 0.8), C["chave"]),
    "bandeja": (bandeja.translate([0, 0, BANDEJA_Z]), C["bandeja"]),
    "esp32_placa": (box(ESP_X0, ESP_X1, -ESP_DIM[1] / 2, ESP_DIM[1] / 2, EZ, EZ + 1.6), C["chip"]),
    "esp32_modulo": (box(ESP_X0, ESP_X0 + 18, -9, 9, EZ + 1.6, EZ + 4.8), C["metal"]),
    "esp32_usb": (box(ESP_X1 - 5.0, CAV_X / 2 - 0.1, -4, 4, EZ + 1.6, EZ + 4.6), C["metal"]),
    "gps_placa": (bx(GPS), C["pcb_azul"]),
    "gps_modulo": (box(-24, -8, -8, 8, GZ + 1.6, GZ + 4.0) + cyl(3.0, 3.2, -29, 7, GZ + 1.6), C["metal"]),
    "gps_antena": (box(PATCH["x0"], PATCH["x1"], PATCH["y0"], PATCH["y1"], PATCH["z0"], PATCH["z1"]), C["antena"]),
    "led": (cyl(LED_D / 2, 5.6, LED_X, LED_Y, ALT_CORPO - 3.6) + Manifold.sphere(LED_D / 2).translate([LED_X, LED_Y, ALT_CORPO + 2.0])
            + cyl(2.9, 1.0, LED_X, LED_Y, ALT_CORPO - 4.0), C["led"]),
}
casca = base + tampa.translate([0, 0, ALT_CORPO])

scomp = {
    "max30102_placa": (box(-10.5, 10.5, -8, 8, S_PISO, S_PISO + 1.6), C["pcb"]),
    "max30102_ci": (box(-2.8, 2.8, -1.65, 1.65, S_PISO - 1.0, S_PISO), C["chip"]),
}
scasca = sbase + stampa.translate([0, 0, S_ALT])

# ---------- checagem de interferências ----------
rel = {"pecas": info, "colisoes": [], "folgas_mm": {}}
nomes = list(comp)
for k in nomes:
    if k == "led":
        continue  # o LED atravessa a tampa de propósito
    v = (comp[k][0] ^ casca).volume()
    if v > 0.05:
        rel["colisoes"].append(f"{k} x carcaça: {v:.2f} mm3")
for i, a in enumerate(nomes):
    for b in nomes[i + 1:]:
        if a.split("_")[0] == b.split("_")[0]:
            continue
        v = (comp[a][0] ^ comp[b][0]).volume()
        if v > 0.05:
            rel["colisoes"].append(f"{a} x {b}: {v:.2f} mm3")
led_v = (comp["led"][0] ^ (casca - cyl(LED_D / 2 + 0.1, 40, LED_X, LED_Y, -5) - cyl(3.2, 1.0, LED_X, LED_Y, ALT_CORPO))).volume()
if led_v > 0.05:
    rel["colisoes"].append(f"led x carcaça: {led_v:.2f} mm3")
for k in scomp:
    v = (scomp[k][0] ^ scasca).volume()
    if v > 0.05:
        rel["colisoes"].append(f"{k} x cápsula: {v:.2f} mm3")

# folgas que importam
rel["folgas_mm"] = {
    "antena_gps_ate_tampa": round(ALT_CORPO - PATCH["z1"], 2),
    "conector_gps_ate_tampa": round(ALT_CORPO - (GZ + 1.6 + 3.2), 2),
    "esp32_ate_placa_gps": round(GZ - (EZ + 4.8), 2),
    "bateria_ate_bandeja": round(BANDEJA_Z - BAT["z1"], 2),
    "usb_esp32_ate_parede": round(CAV_X / 2 - ESP_X1, 2),
    "parede_espessura_lados": round((CORPO_Y - CAV_Y) / 2, 2),
    "parede_espessura_pontas": round((CORPO_X - CAV_X) / 2, 2),
}
rel["dimensoes_case_montada_mm"] = [CORPO_X + 2 * (ABA_C + 2), CORPO_Y, round(ALT_CORPO + TAMPA_E, 1)]
print(json.dumps(rel, indent=1, ensure_ascii=False))
json.dump(rel, open(os.path.join(OUT, "checagem.json"), "w"), indent=1, ensure_ascii=False)

# ---------- medidas de cada peça (geradas dos parâmetros, para não desatualizar) ----------
def f(v):
    return f"{v:.1f}".replace(".", ",").replace(",0", "")


def d(*v):
    return " × ".join(f(x) for x in v)


lb = LOGO.bounding_box()
MEDIDAS = [
    ("01_case_base", "Case: base", [
        ("Medida externa", d(CORPO_X, CORPO_Y, ALT_CORPO) + f" mm ({f(CORPO_X + 2 * (ABA_C + 2))} mm com as abas)"),
        ("Espaço interno", d(CAV_X, CAV_Y, CAV_H) + " mm"),
        ("Piso e paredes", f"piso {f(PISO)} mm; paredes {f((CORPO_Y - CAV_Y) / 2)} mm nos lados e {f((CORPO_X - CAV_X) / 2)} mm nas pontas"),
        ("Rasgos da tira", d(RASGO_X, RASGO_Y) + f" mm, centros a {f(CORPO_X + ABA_C)} mm (tira de até {f(TIRA_MAX)} mm)"),
        ("Abertura USB-C do carregador", d(9.6, 4.0) + " mm na lateral direita, rebaixo " + d(13.0, 7.5) + " mm"),
        ("Abertura USB da ESP32", d(9.8, 4.4) + " mm na ponta da frente, rebaixo " + d(12.5, 8.5) + " mm"),
        ("Chave liga/desliga", d(6.4, 2.8) + " mm na ponta de trás, rebaixo " + d(12.0, 7.0) + " mm"),
        ("Saída do cabo", f"Ø {f(4.0)} mm na lateral esquerda + 2 rasgos para abraçadeira de 2,5 mm"),
        ("Furos da tampa", f"4 × Ø {f(FURO_PILOTO)} mm, {f(12.5)} mm de fundo (M2 auto-atarraxante)"),
        ("Nome gravado", d(NOME_LARG, 6.6) + f" mm, {f(GRAVA)} mm de fundo, lateral esquerda"),
    ]),
    ("02_case_tampa", "Case: tampa", [
        ("Medida externa", d(CORPO_X, CORPO_Y, TAMPA_E) + f" mm (+ {f(LABIO_H)} mm da aba de vedação)"),
        ("Aba de vedação", f"2 × {d(CAV_X - 2, LABIO_E, LABIO_H)} mm, nos lados longos"),
        ("Logo gravada", d(lb[3] - lb[0], lb[4] - lb[1]) + f" mm, {f(GRAVA)} mm de fundo, ao lado do LED"),
        ("Rebaixo do QR", d(22.4, 22.4, 0.6) + " mm (adesivo de 22 × 22 mm)"),
        ("Furo do LED", f"Ø {f(LED_D + 0.2)} mm, colar Ø {f(6.4)} × 1 mm por baixo"),
        ("Furos dos parafusos", f"4 × Ø {f(FURO_PASSANTE)} mm, escareados Ø {f(4.6)} mm"),
        ("Seta para a cabeça", "gravada na ponta da frente, 4 × 7 mm"),
    ]),
    ("03_bandeja_isolante", "Bandeja isolante", [
        ("Medida externa", d(CAV_X - 1, CAV_Y - 1, 1.2) + " mm"),
        ("Altura de montagem", f"{f(BANDEJA_Z)} mm acima do fundo da case ({f(BANDEJA_Z - BAT['z1'])} mm acima da bateria)"),
        ("Recortes para fios", d(5, 9) + " mm (cabo e carregador), " + d(4, 12) + " mm (chave), " + d(6, 5) + " mm"),
    ]),
    ("04_sensor_base", "Cápsula do sensor: base", [
        ("Medida externa", d(S_X, S_Y, S_ALT) + f" mm ({f(S_X + 2 * (ABA_C + 2))} mm com as abas)"),
        ("Espaço interno", d(S_CAV_X, S_CAV_Y, S_CAV_H) + " mm"),
        ("Janela do sensor", d(*JANELA) + f" mm no piso de {f(S_PISO)} mm"),
        ("Rasgos da tira", d(RASGO_X, RASGO_Y) + f" mm, centros a {f(S_X + ABA_C)} mm"),
        ("Entrada do cabo", f"Ø {f(3.8)} mm na ponta"),
        ("Furos da tampa", f"4 × Ø {f(FURO_PILOTO)} mm (M2 × 6)"),
    ]),
    ("05_sensor_tampa", "Cápsula do sensor: tampa", [
        ("Medida externa", d(S_X, S_Y, S_TAMPA_E) + " mm"),
        ("Furos dos parafusos", f"4 × Ø {f(FURO_PASSANTE)} mm, escareados Ø {f(4.2)} mm"),
    ]),
    ("06_clipe_alca_x4", "Clipe de alça (imprima 4)", [
        ("Medida externa", d(*info["06_clipe_alca_x4"]["dimensoes_mm"]) + " mm"),
        ("Vão do grampo", f"{f(VAO)} mm (aperta fita de {f(ALCA_E)} mm), {f(CL_L)} mm de profundidade"),
        ("Passagem do cabo", f"Ø {f(2 * TUBO_R)} mm, abertura de encaixe de {f(2.2)} mm"),
    ]),
]
linhas = ["# Medidas das peças (case para peitoral)", "",
          "Gerado por `peitoral.py`. Massa em PETG (1,27 g/cm³). Medidas em mm.", ""]
for (arq, nome, itens) in MEDIDAS:
    i = info[arq]
    linhas += [f"## {nome} (`{arq}.stl`)", "",
               f"Caixa envolvente na mesa: **{d(*i['dimensoes_mm'])} mm** · volume {f(i['volume_cm3'])} cm³ · massa {f(i['massa_petg_g'])} g", "",
               "| Medida | Valor |", "|---|---|"] + [f"| {a} | {b} |" for (a, b) in itens] + [""]
open(os.path.join(AQUI, "MEDIDAS.md"), "w", encoding="utf-8").write("\n".join(linhas))
json.dump([dict(arquivo=a, nome=n, caixa=info[a]["dimensoes_mm"], massa=info[a]["massa_petg_g"], itens=it) for (a, n, it) in MEDIDAS],
          open(os.path.join(OUT, "medidas.json"), "w"), indent=1, ensure_ascii=False)

# ======================================================
# MONTAGEM COMPLETA: todas as peças encaixadas, com números (os mesmos do guia)
#   montagem.glb / montagem.3mf            tudo no lugar
#   montagem_explodida.glb / .3mf          camadas afastadas, para ver onde cada uma entra
# ======================================================
POD = np.array([45.0, -100.0, 0.0])           # cápsula ao lado, ligada pelo cabo
PARAF = (90, 90, 95, 255)
TINTA = (31, 77, 54, 255)
VELCRO = (45, 45, 48, 255)


def bezier(p, n):
    p = [np.array(q, dtype=float) for q in p]
    return [((1 - t) ** 3) * p[0] + 3 * ((1 - t) ** 2) * t * p[1] + 3 * (1 - t) * t * t * p[2] + (t ** 3) * p[3]
            for t in np.linspace(0, 1, n)]


def tubo(pts, r, cor):
    t = trimesh.util.concatenate([trimesh.creation.cylinder(radius=r, segment=[pts[i], pts[i + 1]], sections=12)
                                  for i in range(len(pts) - 1)])
    t.visual.face_colors = np.tile(np.array(cor, dtype=np.uint8), (len(t.faces), 1))
    return t


def parafuso(x, y, z_topo, comp_mm):
    return cyl(1.0, comp_mm, x, y, z_topo - comp_mm) + cyl(1.0, 1.0, x, y, z_topo - 1.0, r2=1.9)


# cabo: sai da lateral esquerda da case e entra pela ponta da cápsula
ent = POD + np.array([S_X / 2 + 0.5, 0, S_PISO + 4.0])
CABO_PTS = bezier([(CABO_X, -CORPO_Y / 2 - 0.5, CABO_Z), (CABO_X, -62, CABO_Z), (ent[0] + 40, ent[1], ent[2]), tuple(ent)], 48)


def clipe_em(i):
    a, b = CABO_PTS[i], CABO_PTS[i + 1]
    tg = (b - a) / np.linalg.norm(b - a)
    cima = np.array([0, 0, 1.0]) - tg * tg[2]
    cima /= np.linalg.norm(cima)
    M = np.eye(4)
    M[:3, 0] = np.cross(cima, tg)
    M[:3, 1] = cima          # o U do grampo fica para baixo do cabo (é onde entra a borda da alça)
    M[:3, 2] = tg
    M[:3, 3] = a
    t = to_tm(clipe.translate([-tubo_c[0], -tubo_c[1], -CL_W / 2]), C["bandeja"])
    t.apply_transform(M)
    return t


def tira_case(comp_corpo, z_fundo):
    """Tira de velcro: passa por baixo do corpo, sobe pelos rasgos e dobra por cima das abas."""
    m = Manifold()
    xr = comp_corpo / 2 + ABA_C / 2
    m = m + box(-xr - 1, xr + 1, -12.5, 12.5, z_fundo - 1.6, z_fundo)
    for s_ in (-1, 1):
        m = m + box(s_ * xr - 0.8, s_ * xr + 0.8, -12.5, 12.5, z_fundo - 1.6, ABA_E + 1.6)
        x0, x1 = sorted([s_ * xr, s_ * (xr + 9)])
        m = m + box(x0, x1, -12.5, 12.5, ABA_E, ABA_E + 1.6)
    return m


Z_T = ALT_CORPO                    # topo da base = fundo da tampa
LOGO_TINTA = (LOGO ^ box(-100, 100, -100, 100, TAMPA_E - GRAVA, TAMPA_E - 0.25)).translate([0, 0, Z_T])
NOME_TINTA = NOME ^ box(-100, 100, -CORPO_Y / 2 + 0.25, -CORPO_Y / 2 + GRAVA, -10, 40)

# (id, número no guia, nome, peça, cor, deslocamento na vista explodida)
MONTAGEM = [
    ("p1_case_base", "1", "Case: base", to_tm(base, C["case"]), (0, 0, 0)),
    ("p2_case_tampa", "2", "Case: tampa (logo gravada)", to_tm(tampa.translate([0, 0, Z_T]), C["tampa"]), (0, 0, 78)),
    ("p2_logo", "2", "Logo gravada (pinte o fundo, opcional)", to_tm(LOGO_TINTA, TINTA), (0, 0, 78)),
    ("p1_nome", "1", "Nome gravado na lateral", to_tm(NOME_TINTA, TINTA), (0, 0, 0)),
    ("p3_bandeja", "3", "Bandeja isolante", to_tm(comp["bandeja"][0], C["bandeja"]), (0, 0, 16)),
    ("c4_bateria", "C4", "Bateria LiPo 803040", to_tm(comp["bateria"][0], C["bateria"]), (0, 0, 0)),
    ("c5_carregador", "C5", "Carregador TP4056 USB-C", to_tm(comp["carregador_placa"][0] + comp["carregador_usb"][0], C["pcb_azul"]), (0, 0, 0)),
    ("c6_chave", "C6", "Chave liga/desliga", to_tm(comp["chave"][0], C["chave"]), (0, 0, 0)),
    ("c1_esp32", "C1", "ESP32 DevKit (USB na ponta)", to_tm(comp["esp32_placa"][0], C["chip"]), (0, 0, 30)),
    ("c1_esp32_modulo", "C1", "ESP32 DevKit (USB na ponta)", to_tm(comp["esp32_modulo"][0] + comp["esp32_usb"][0], C["metal"]), (0, 0, 30)),
    ("c2_gps", "C2", "GPS NEO-6M", to_tm(comp["gps_placa"][0], C["pcb_azul"]), (0, 0, 46)),
    ("c2_gps_modulo", "C2", "GPS NEO-6M", to_tm(comp["gps_modulo"][0], C["metal"]), (0, 0, 46)),
    ("c3_antena", "C3", "Antena do GPS (colada sob a tampa)", to_tm(comp["gps_antena"][0], C["antena"]), (0, 0, 62)),
    ("c7_led", "C7", "LED 5 mm", to_tm(comp["led"][0], C["led"]), (0, 0, 78)),
    ("qr", "QR", "Adesivo QR 22 mm", to_tm(box(QR_X - 11, QR_X + 11, -11, 11, Z_T + TAMPA_E - 0.6, Z_T + TAMPA_E - 0.15), C["qr"]), (0, 0, 78)),
    ("m_parafusos_case", "M2", "4 parafusos M2 × 8", to_tm(sum([parafuso(x, y, Z_T + TAMPA_E, 8) for (x, y) in FUROS], Manifold()), PARAF), (0, 0, 96)),
    ("v_velcro_case", "V", "Tira de velcro da case", to_tm(tira_case(CORPO_X, 0), VELCRO), (0, 0, -14)),
    ("p4_capsula_base", "4", "Cápsula do sensor: base", to_tm(sbase.translate(POD), C["case"]), (0, 0, 0)),
    ("c8_max30102", "C8", "MAX30102 (sensor virado para a janela)", to_tm((scomp["max30102_placa"][0] + scomp["max30102_ci"][0]).translate(POD), C["pcb"]), (0, 0, 10)),
    ("p5_capsula_tampa", "5", "Cápsula do sensor: tampa", to_tm(stampa.translate([0, 0, S_ALT]).translate(POD), C["tampa"]), (0, 0, 20)),
    ("m_parafusos_capsula", "M2", "4 parafusos M2 × 6", to_tm(sum([parafuso(x, y, S_ALT + S_TAMPA_E, 6) for (x, y) in FUROS_S], Manifold()).translate(POD), PARAF), (0, 0, 32)),
    ("v_velcro_capsula", "V", "Tira de velcro da cápsula", to_tm(tira_case(S_X, 0).translate(POD), VELCRO), (0, 0, -14)),
]
cabo_m = tubo(CABO_PTS, 1.7, (25, 25, 25, 255))
MONTAGEM.append(("cabo", "Cabo", "Cabo de 4 vias (VIN, GND, SDA, SCL)", cabo_m, (0, 0, 0)))
for n, i in enumerate([10, 19, 28, 37]):
    MONTAGEM.append((f"p6_clipe_{n + 1}", "6", "Clipe de alça (morde a borda da fita)", clipe_em(i), (0, 0, 0)))

# ------------------------------------------------------
# MONTAGEM ATUAL (protótipo de bancada): USB do notebook, sem bateria, HC-SR04 no lugar do MAX30102
#   sai: bateria, carregador, chave, cápsula com o MAX30102, clipes
#   entra: espuma de 8 mm no lugar da bateria (segura a bandeja na altura da abertura USB),
#          divisor R1/R2 do ECHO com termorretrátil, cabo USB, HC-SR04 na bancada
# ------------------------------------------------------
ESPUMA = rrect(BAT_DIM[0], BAT_DIM[1], 1.5, BANDEJA_Z - PISO - 0.1).translate([(BAT["x0"] + BAT["x1"]) / 2, 0, PISO])


def resistor_em(y):
    zc = PISO + 1.9
    luva = cyl(1.8, 15, 0, 0, 0).rotate([0, 90, 0]).translate([17.0, y, zc])   # termorretrátil
    return luva


DIVISOR = resistor_em(-9.0) + resistor_em(-4.5)
HC = POD + np.array([0.0, 0.0, 0.0])
HC_PLACA = box(HC[0] - 10, HC[0] + 10, HC[1] - 22.5, HC[1] + 22.5, 0, 1.6)
HC_TRANSD = cyl(8.0, 12, HC[0], HC[1] - 13, 1.6) + cyl(8.0, 12, HC[0], HC[1] + 13, 1.6)
HC_PINOS = box(HC[0] + 8.0, HC[0] + 10.5, HC[1] - 5.1, HC[1] + 5.1, 1.6, 4.1)
ent_hc = HC + np.array([12.5, 0.0, 2.8])
CABO_HC = bezier([(CABO_X, -CORPO_Y / 2 - 0.5, CABO_Z), (CABO_X, -62, CABO_Z), (ent_hc[0] + 40, ent_hc[1], ent_hc[2]), tuple(ent_hc)], 48)
usb_z = EZ + 1.6 + 1.6
PLUGUE = box(CORPO_X / 2 - 4.4, CORPO_X / 2 + 12, -5.5, 5.5, usb_z - 3.6, usb_z + 3.6)
CABO_USB = bezier([(CORPO_X / 2 + 12, 0, usb_z), (CORPO_X / 2 + 40, 0, usb_z), (CORPO_X / 2 + 55, 25, usb_z - 4), (CORPO_X / 2 + 70, 45, 0.0)], 32)

# a espuma e o divisor não podem invadir a carcaça, a bandeja nem a ESP32
for nome_, m_ in (("espuma", ESPUMA), ("divisor", DIVISOR)):
    for alvo, outra in (("carcaça", casca), ("bandeja", comp["bandeja"][0]), ("esp32", comp["esp32_placa"][0] + comp["esp32_modulo"][0])):
        v_ = (m_ ^ outra).volume()
        if v_ > 0.05:
            rel["colisoes"].append(f"{nome_} x {alvo}: {v_:.2f} mm3")
            print("COLISÃO", nome_, alvo, v_)

FORA_ATUAL = {"c4_bateria", "c5_carregador", "c6_chave", "p4_capsula_base", "c8_max30102", "p5_capsula_tampa",
              "m_parafusos_capsula", "v_velcro_capsula", "cabo"}
MONTAGEM_ATUAL = [x for x in MONTAGEM if x[0] not in FORA_ATUAL and not x[0].startswith("p6_clipe")]
MONTAGEM_ATUAL += [
    ("c4_espuma", "E", "Espuma 8 mm no lugar da bateria", to_tm(ESPUMA, (226, 214, 160, 255)), (0, 0, 0)),
    ("c5_divisor", "R", "Divisor do ECHO (R1 1 kΩ e R2 2 kΩ, com termorretrátil)", to_tm(DIVISOR, (30, 30, 30, 255)), (0, 0, 0)),
    ("c9_usb", "USB", "Cabo USB para o notebook", to_tm(PLUGUE, (70, 70, 75, 255)), (0, 0, 30)),
    ("c9_usb_cabo", "USB", "Cabo USB para o notebook", tubo(CABO_USB, 2.0, (70, 70, 75, 255)), (0, 0, 30)),
    ("c8_hcsr04", "HC", "HC-SR04 na bancada (provisório, fora da coleira)", to_tm(HC_PLACA + HC_PINOS, C["pcb_azul"]), (0, 0, 0)),
    ("c8_hcsr04_transd", "HC", "HC-SR04 na bancada (provisório, fora da coleira)", to_tm(HC_TRANSD, C["metal"]), (0, 0, 0)),
    ("cabo", "Cabo", "Cabo de 4 vias (VCC, TRIG, ECHO, GND)", tubo(CABO_HC, 1.7, (25, 25, 25, 255)), (0, 0, 0)),
]

# ------------------------------------------------------
# MONTAGEM ATUAL, opção "ESP32 sobre os próprios pinos" (DevKit V1 de 30 pinos que já vem com a barra soldada)
#   sem espuma; bandeja no piso; a ESP32 fica em pé sobre os pinos, em cima da bandeja (que isola)
#   fios do HC-SR04 e R2: soldados na lateral dos pinos, por baixo da placa
#   fios do GPS e do LED: soldados na ponta dos pinos que sobra por cima da placa
#   fileira do lado do furo do cabo (-Y): EN, 36, 39, 34, 35, 32, 33, 25, 26, 27, 14, 12, 13, GND, VIN
#   fileira oposta (+Y):                  23, 22, TX0, RX0, 21, 19, 18, 5, 17, 16, 4, 2, 15, GND, 3V3
# ------------------------------------------------------
FIO_R = 0.45                         # fio 26-28 AWG com isolamento (~0,9 mm)
PINO_ABAIXO = 8.5                    # barra de plástico (2,5 mm) + pino exposto (6 mm), medido do fundo da placa
PINO_ACIMA = 1.5                     # ponta que sobra por cima da placa
PINO_LADO = 0.64
BANDEJA_PISO_Z = PISO                # bandeja direto no piso
EZ_A = BANDEJA_PISO_Z + 1.2 + PINO_ABAIXO          # fundo da ESP32 apoiada nos pinos
DZ = EZ_A - EZ                                       # quanto a ESP32 sobe em relação ao projeto original
TOPO_PLACA = EZ_A + 1.6
TOPO_PINO = TOPO_PLACA + PINO_ACIMA
FILA = 12.7                          # as fileiras ficam a 12,7 mm do centro da placa


def pino_x(i):                       # i = 0 junto da antena, 14 junto da USB
    return ESP_X0 + 9.0 + 2.54 * i


def fio(pts, r=FIO_R):
    pts = [np.array(p, dtype=float) for p in pts]
    m = Manifold()
    for a_, b_ in zip(pts, pts[1:]):
        m = m + Manifold.hull(Manifold.sphere(r, 12).translate(a_.tolist()) + Manifold.sphere(r, 12).translate(b_.tolist()))
    return m


# barras de pinos: pinos quadrados do topo da bandeja até 1,5 mm acima da placa, e a barrinha de plástico
PINOS = Manifold()
BARRAS = Manifold()
for lado in (-1, 1):
    for i_ in range(15):
        h_ = PINO_LADO / 2
        PINOS = PINOS + box(pino_x(i_) - h_, pino_x(i_) + h_, lado * FILA - h_, lado * FILA + h_, BANDEJA_PISO_Z + 1.22, TOPO_PINO)
    BARRAS = BARRAS + box(pino_x(0) - 1.27, pino_x(14) + 1.27, lado * FILA - 1.27, lado * FILA + 1.27, EZ_A - 2.5, EZ_A - 0.02)
BANDEJA_A = comp["bandeja"][0].translate([0, 0, BANDEJA_PISO_Z - BANDEJA_Z])
ESP_A = comp["esp32_placa"][0].translate([0, 0, DZ])
ESP_MOD_A = (comp["esp32_modulo"][0] + comp["esp32_usb"][0]).translate([0, 0, DZ])

Y_LADO = FILA + PINO_LADO / 2 + FIO_R + 0.02   # fio encostado na lateral do pino
YC = CAV_Y / 2 - 1.15                          # vão entre a borda da ESP32 e a parede
FIOS = []
# --- HC-SR04: entra pelo furo (5 mm acima do piso, já no vão sob a placa) e vai direto à lateral dos pinos
xs_furo = {"trig": 12.1, "echo": 12.7, "gnd": 13.3, "vcc": 13.9}
zs = {"trig": 6.4, "echo": 7.2, "gnd": 8.0, "vcc": 8.8}
alvos = {"trig": 8, "echo": 9, "gnd": 13, "vcc": 14}
cores_f = {"trig": (127, 119, 221, 255), "echo": (55, 138, 221, 255), "gnd": (60, 60, 58, 255), "vcc": (226, 75, 74, 255)}
nomes_f = {"trig": "Fio TRIG: HC-SR04 → GPIO26 (lateral do pino, por baixo)", "echo": "Fio ECHO: HC-SR04 → R1 (fora da case) → GPIO27 (por baixo)",
           "gnd": "Fio GND: HC-SR04 → GND do lado do furo (por baixo)", "vcc": "Fio VCC: HC-SR04 → VIN, 5 V do USB (por baixo)"}
for k in ("trig", "echo", "gnd", "vcc"):
    x_ = pino_x(alvos[k])
    pts = [(xs_furo[k], -CORPO_Y / 2 + 0.6, CABO_Z), (xs_furo[k], -CAV_Y / 2 - 0.2, CABO_Z), (xs_furo[k], -14.9, zs[k]),
           (x_, -14.9, zs[k]), (x_, -Y_LADO, zs[k])]
    FIOS.append((f"f_hc_{k}", nomes_f[k], fio(pts), cores_f[k]))
# R2 (2 kΩ, 1/8 W) por baixo, de pino a pino entre o 27 e o GND, por fora da fileira
x27, xg = pino_x(9), pino_x(13)
R2_Y, R2_Z = -14.05, 5.2
R2_CORPO = cyl(0.9, 3.4, 0, 0, 0).rotate([0, 90, 0]).translate([(x27 + xg) / 2 - 1.7, R2_Y, R2_Z])
R2_PERNAS = fio([(x27, -(FILA + PINO_LADO / 2 + 0.27), R2_Z), (x27 + 0.4, R2_Y, R2_Z), (xg - 0.4, R2_Y, R2_Z), (xg, -(FILA + PINO_LADO / 2 + 0.27), R2_Z)], 0.25)
# --- GPS: conector na ponta da frente da placa do GPS (VCC, RX, TX, GND) → ponta dos pinos por cima da ESP32
GPS_PINO_X = GPS["x1"] - 1.4
gps_fios = [("vcc", 3.81, 14, 18.6, (226, 75, 74, 255), "Fio VCC do GPS → 3V3 (ponta do pino, por cima)"),
            ("rx", 1.27, 8, 16.2, (29, 158, 117, 255), "Fio RX do GPS → GPIO17 / TX2 (ponta do pino, por cima)"),
            ("tx", -1.27, 9, 17.0, (186, 117, 23, 255), "Fio TX do GPS → GPIO16 / RX2 (ponta do pino, por cima)"),
            ("gnd", -3.81, 13, 17.8, (60, 60, 58, 255), "Fio GND do GPS → GND do lado oposto (ponta do pino, por cima)")]
for n_, (k, yg, alvo, zl, cor, nome) in enumerate(gps_fios):
    xr = GPS_PINO_X + 0.9 * n_
    zt = GPS["z1"] + 0.6 + 0.9 * n_
    x_ = pino_x(alvo)
    pts = [(GPS_PINO_X, yg, GPS["z1"] + 0.5), (GPS_PINO_X, yg, zt), (GPS_PINO_X, GPS["y1"] + 0.95, zt), (xr, GPS["y1"] + 0.95, zt),
           (xr, GPS["y1"] + 0.95, zl), (xr, YC, zl), (x_, YC, zl), (x_, FILA, zl), (x_, FILA, TOPO_PINO + FIO_R + 0.02)]
    FIOS.append((f"f_gps_{k}", nome, fio(pts), cor))
# --- LED na tampa: pernas descem no vão entre o GPS e a antena até a ponta dos pinos 25 e GND (lado do furo)
LED_PERNA_Z = ALT_CORPO - 6.5
LED_RES = cyl(0.9, 3.4, LED_X + 0.6, LED_Y - 1.3, LED_PERNA_Z - 3.6)
FIOS.append(("f_led_mais", "Fio do LED (+), com resistor de 220 Ω → GPIO25 (ponta do pino, por cima)",
             fio([(LED_X + 0.6, LED_Y - 1.3, ALT_CORPO - 3.7), (LED_X + 0.6, LED_Y - 1.3, 16.6), (pino_x(7), -9.0, 16.6),
                  (pino_x(7), -FILA, 16.6), (pino_x(7), -FILA, TOPO_PINO + FIO_R + 0.02)]), (216, 90, 48, 255)))
FIOS.append(("f_led_menos", "Fio do LED (−) → GND do lado do furo (ponta do pino, por cima)",
             fio([(LED_X - 0.5, LED_Y + 1.3, ALT_CORPO - 3.7), (LED_X - 0.5, LED_Y + 1.3, 17.4), (LED_X - 0.5, -10.5, 17.4),
                  (pino_x(13), -10.5, 17.4), (pino_x(13), -FILA, 17.4), (pino_x(13), -FILA, TOPO_PINO + FIO_R + 0.02)]), (60, 60, 58, 255)))

# nenhum fio pode atravessar carcaça, bandeja, ESP32, pinos, GPS ou antena (fora o próprio pino onde é soldado)
obst = {"carcaça": casca, "bandeja": BANDEJA_A, "gps": comp["gps_placa"][0] + comp["gps_modulo"][0], "antena": comp["gps_antena"][0],
        "esp32": ESP_A + ESP_MOD_A, "pinos": PINOS, "barras": BARRAS}
for ident, nome, m_, cor in FIOS + [("r2", "R2", R2_CORPO, None), ("led_res", "resistor do LED", LED_RES, None)]:
    for alvo, o_ in obst.items():
        v_ = (m_ ^ o_).volume()
        if v_ > 0.02:
            rel["colisoes"].append(f"{ident} x {alvo}: {v_:.2f} mm3")
            print("COLISÃO", ident, alvo, round(v_, 2))
for nome_, m_ in (("pinos", PINOS), ("barras", BARRAS)):
    for alvo, o_ in (("carcaça", casca), ("bandeja", BANDEJA_A), ("gps", comp["gps_placa"][0]), ("esp32_modulo", ESP_MOD_A)):
        v_ = (m_ ^ o_).volume()
        if v_ > 0.02:
            rel["colisoes"].append(f"{nome_} x {alvo}: {v_:.2f} mm3")
            print("COLISÃO", nome_, alvo, round(v_, 2))
for alvo, o_ in (("esp32 x gps", (ESP_MOD_A ^ comp["gps_placa"][0]).volume()),):
    if o_ > 0.02:
        rel["colisoes"].append(f"{alvo}: {o_:.2f}")
rel["folgas_mm"]["esp32_sobre_pinos_ate_gps"] = round(GPS["z0"] - (TOPO_PLACA + 3.2), 2)
rel["folgas_mm"]["usb_esp32_desloca_mm"] = round(DZ, 2)

# o R1 sai da case: fica no fio do ECHO logo antes do furo (lado de fora), com termorretrátil
R1_FORA = cyl(1.15, 6.3, 0, 0, 0).rotate([90, 0, 0]).translate([CABO_X, -CORPO_Y / 2 - 9.5, CABO_Z])
SUBST = {"p3_bandeja", "c1_esp32", "c1_esp32_modulo", "c4_espuma", "c5_divisor", "c9_usb", "c9_usb_cabo"}
MONTAGEM_ATUAL = [x for x in MONTAGEM_ATUAL if x[0] not in SUBST]
MONTAGEM_ATUAL += [
    ("p3_bandeja", "3", "Bandeja isolante, direto no piso", to_tm(BANDEJA_A, C["bandeja"]), (0, 0, 0)),
    ("c1_esp32", "C1", "ESP32 DevKit, em pé sobre os próprios pinos", to_tm(ESP_A, C["chip"]), (0, 0, 30)),
    ("c1_esp32_modulo", "C1", "ESP32 DevKit, em pé sobre os próprios pinos", to_tm(ESP_MOD_A, C["metal"]), (0, 0, 30)),
    ("c1_esp32_pinos", "C1", "Pinos da ESP32 (por baixo: HC-SR04 e R2; ponta de cima: GPS e LED)", to_tm(PINOS, (200, 168, 80, 255)), (0, 0, 30)),
    ("c1_esp32_barras", "C1", "Barra de plástico dos pinos", to_tm(BARRAS, (25, 25, 25, 255)), (0, 0, 30)),
    ("c9_usb", "USB", "Cabo USB para o notebook", to_tm(PLUGUE.translate([0, 0, DZ]), (70, 70, 75, 255)), (0, 0, 30)),
    ("c9_usb_cabo", "USB", "Cabo USB para o notebook", tubo([p + np.array([0, 0, DZ]) for p in CABO_USB], 2.0, (70, 70, 75, 255)), (0, 0, 30)),
]
MONTAGEM_ATUAL += [(i, "F", n, to_tm(m_, c), (0, 0, 0)) for (i, n, m_, c) in FIOS]
MONTAGEM_ATUAL += [
    ("r2", "R", "R2 2 kΩ (1/8 W) por baixo, entre os pinos 27 e GND", to_tm(R2_CORPO + R2_PERNAS, (40, 40, 40, 255)), (0, 0, 0)),
    ("led_res", "R", "Resistor 220 Ω na perna + do LED (termorretrátil)", to_tm(LED_RES, (40, 40, 40, 255)), (0, 0, 0)),
    ("r1", "R", "R1 1 kΩ no fio do ECHO, antes do furo (termorretrátil)", to_tm(R1_FORA, (40, 40, 40, 255)), (0, 0, 0)),
]

for lista, base_nome in ((MONTAGEM_ATUAL, "montagem"), (MONTAGEM, "montagem_versao_final")):
    for sufixo, fator in (("", 0.0), ("_explodida", 1.0)):
        cena = trimesh.Scene()
        for (ident, num, nome, t, off) in lista:
            t = t.copy()
            t.apply_translation(np.array(off) * fator)
            t.metadata["name"] = f"{num} - {nome}"
            cena.add_geometry(t, node_name=ident, geom_name=ident)
        cena.export(os.path.join(OUT, f"{base_nome}{sufixo}.glb"))
        try:
            cena.export(os.path.join(OUT, f"{base_nome}{sufixo}.3mf"))
        except Exception as e:      # 3MF depende do lxml/networkx
            print("3MF não gerado:", e)
    # legenda usada pelo visualizador
    json.dump([dict(id=i, num=n, nome=nm, sobe=list(o)) for (i, n, nm, t, o) in lista],
              open(os.path.join(OUT, f"{base_nome}_legenda.json"), "w"), indent=1, ensure_ascii=False)
json.dump(rel, open(os.path.join(OUT, "checagem.json"), "w"), indent=1, ensure_ascii=False)

# ======================================================
# GLB 2: no peitoral (pet simplificado, colete, alças, argola D, cabo e clipes)
# ======================================================
RX, RY, RZ = 230.0, 85.0, 100.0           # tronco de um cão médio (~58 cm de peito)
COLETE_E = 6.0
COLETE_X = (-40.0, 110.0)
CASE_X = 25.0                             # atrás da argola D, longe do puxão da guia
SENSOR_X = 75.0                           # no peito, onde o pelo é mais fino
AZUL = (37, 84, 200, 255)
AZUL_ESC = (24, 58, 150, 255)


def elipsoide(rx, ry, rz):
    return Manifold.sphere(1.0, 96).scale([rx, ry, rz])


pet = elipsoide(RX, RY, RZ)
colete = (elipsoide(RX + COLETE_E, RY + COLETE_E, RZ + COLETE_E) - elipsoide(RX - 0.5, RY - 0.5, RZ - 0.5)) \
    ^ box(COLETE_X[0], COLETE_X[1], -300, 300, -300, 300)
# abertura no forro do peito para a cápsula encostar na pele
colete = colete - box(SENSOR_X - S_X / 2 - 2, SENSOR_X + S_X / 2 + 2, -S_Y / 2 - 2, S_Y / 2 + 2, -RZ - 30, -RZ + 3)
alcas = Manifold()
for xc in (COLETE_X[0] + 12, COLETE_X[1] - 12):
    alcas = alcas + ((elipsoide(RX + COLETE_E + 2.0, RY + COLETE_E + 2.0, RZ + COLETE_E + 2.0) -
                      elipsoide(RX + COLETE_E - 0.2, RY + COLETE_E - 0.2, RZ + COLETE_E - 0.2))
                     ^ box(xc - 10, xc + 10, -300, 300, -300, 300))
alcas = alcas - box(SENSOR_X - S_X / 2 - 2, SENSOR_X + S_X / 2 + 2, -S_Y / 2 - 2, S_Y / 2 + 2, -RZ - 30, -RZ + 3)


def topo(x):
    return RZ * math.sqrt(max(0.0, 1 - (x / RX) ** 2))


z_case = topo(CASE_X) + COLETE_E + 2.0     # sobre a tira de velcro
tira = box(CASE_X - CORPO_X / 2 - ABA_C - 6, CASE_X + CORPO_X / 2 + ABA_C + 6, -12.5, 12.5, z_case - 2.0, z_case)
argola = trimesh.creation.torus(major_radius=12, minor_radius=1.8)
argola.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [0, 1, 0]))
x_arg = COLETE_X[1] - 22
argola.apply_translation([x_arg, 0, topo(x_arg) + COLETE_E + 12])
argola.visual.face_colors = np.tile(np.array(C["metal"], dtype=np.uint8), (len(argola.faces), 1))

p = trimesh.Scene()
p.add_geometry(to_tm(pet, (226, 205, 170, 255)), node_name="pet", geom_name="pet")
p.add_geometry(to_tm(colete, AZUL), node_name="peitoral", geom_name="peitoral")
p.add_geometry(to_tm(alcas, AZUL_ESC), node_name="alcas", geom_name="alcas")
p.add_geometry(to_tm(tira, (40, 40, 40, 255)), node_name="tira_velcro", geom_name="tira_velcro")
p.add_geometry(argola, node_name="argola_d", geom_name="argola_d")
T = [CASE_X, 0, z_case]
p.add_geometry(to_tm(base.translate(T), C["case"]), node_name="case_base", geom_name="case_base")
p.add_geometry(to_tm(tampa.translate([0, 0, ALT_CORPO]).translate(T), C["tampa"]), node_name="case_tampa", geom_name="case_tampa")
p.add_geometry(to_tm(box(QR_X - 11, QR_X + 11, -11, 11, ALT_CORPO + TAMPA_E - 0.6, ALT_CORPO + TAMPA_E - 0.15).translate(T), C["qr"]),
               node_name="etiqueta_qr", geom_name="etiqueta_qr")
p.add_geometry(to_tm(comp["led"][0].translate(T), C["led"]), node_name="led", geom_name="led")
p.add_geometry(to_tm(LOGO_TINTA.translate(T), TINTA), node_name="logo", geom_name="logo")

# cápsula do sensor de cabeça para baixo: janela para cima, contra a pele do peito
sensor = (sbase + stampa.translate([0, 0, S_ALT])).mirror([0, 0, 1]).translate([SENSOR_X, 0, -RZ * math.sqrt(1 - (SENSOR_X / RX) ** 2) + 0.2])
p.add_geometry(to_tm(sensor, C["case"]), node_name="sensor", geom_name="sensor")


def ponto_lateral(x, ang, folga):
    """Ponto na superfície externa do colete; ang=0 no dorso, ang=90 no lado -Y, ang=180 no peito."""
    a = math.radians(ang)
    k = math.sqrt(max(0.0, 1 - (x / RX) ** 2))
    return np.array([x, -(RY * k + folga) * math.sin(a), (RZ * k + folga) * math.cos(a)])


# cabo: sai da parede -Y da case, desce pelo lado esquerdo junto à alça traseira e entra na cápsula
x_cabo0 = CASE_X + CABO_X
pts = [np.array([x_cabo0, -CORPO_Y / 2 - 1.5, z_case + CABO_Z])]
for i in range(0, 61):
    ang = 25 + i * (150 / 60)
    x = x_cabo0 + (SENSOR_X + S_X / 2 + 4 - x_cabo0) * (i / 60) ** 1.5
    pts.append(ponto_lateral(x, ang, COLETE_E + 2.0))
pts.append(np.array([SENSOR_X + S_X / 2 + 2, 0, pts[-1][2]]))
segs = [trimesh.creation.cylinder(radius=1.7, segment=[pts[i], pts[i + 1]], sections=10) for i in range(len(pts) - 1)]
cabo = trimesh.util.concatenate(segs)
cabo.visual.face_colors = np.tile(np.array((25, 25, 25, 255), dtype=np.uint8), (len(cabo.faces), 1))
p.add_geometry(cabo, node_name="cabo", geom_name="cabo")

clipe_tm = to_tm(clipe.translate([-tubo_c[0], -tubo_c[1], -CL_W / 2]), (207, 224, 58, 255))
for n, idx in enumerate([12, 26, 40, 52]):
    a, b = pts[idx], pts[idx + 1]
    tg = (b - a) / np.linalg.norm(b - a)
    k = math.sqrt(max(0.0, 1 - (a[0] / RX) ** 2))
    nrm = np.array([0, a[1] / (RY * k) ** 2, a[2] / (RZ * k) ** 2])
    nrm = nrm - tg * nrm.dot(tg)
    nrm = nrm / np.linalg.norm(nrm)
    lado = np.cross(nrm, tg)
    M = np.eye(4)
    M[:3, 0] = lado          # comprimento do grampo atravessa a borda da alça
    M[:3, 1] = nrm           # grampo por baixo do cabo
    M[:3, 2] = tg            # largura do grampo ao longo do cabo
    M[:3, 3] = a
    t = clipe_tm.copy()
    t.apply_transform(M)
    p.add_geometry(t, node_name=f"clipe_{n}", geom_name=f"clipe_{n}")
p.export(os.path.join(OUT, "peitoral_montado.glb"))
print("GLB ok")
