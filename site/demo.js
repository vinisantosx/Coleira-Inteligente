// Modo demonstração (exposição): as mesmas contas do firmware (demo.h).
// A pulseira de verdade calcula a rota sozinha; aqui a conta serve ao simulador da
// Área de testes, para ensaiar a apresentação sem o hardware.
import { limiteArea, ehPoligono } from './area.js';

export const VELOCIDADE_DEMO = 2.5;   // m/s, o mesmo DEMO_VELOCIDADE_MS do firmware
export const FORA_DEMO = 60;          // m além do limite, o mesmo DEMO_FORA_M

export const FASES_DEMO = {
  casa: 'Em casa, dentro da área segura.',
  saindo: 'Saindo da área... o alerta chega em alguns segundos.',
  fora: 'Fora da área, parado. Ligue o modo perdido ou mande voltar.',
  voltando: 'Voltando para casa...',
  passeio: 'Passeando pelo quarteirão (cerca de 2 minutos).',
  gps: 'Usando o GPS de verdade da pulseira.'
};
export const ACOES_DEMO = ['sair', 'voltar', 'passeio', 'casa', 'gps'];

const R = 6371000, r = Math.PI / 180;
const paraMetros = (lat0, lng0, lat, lng) => [(lng - lng0) * r * R * Math.cos(lat0 * r), (lat - lat0) * r * R];
const deMetros = (lat0, lng0, x, y) => [lat0 + y / (R * r), lng0 + x / (R * r * Math.cos(lat0 * r))];

// ponto de partida: a casa marcada no site (ou o meio do contorno, se a casa ficou fora dele)
export function casaDemo(a) {
  if (!ehPoligono(a) || limiteArea(a, a.lat, a.lng) < 0) return [a.lat, a.lng];
  const n = a.pontos.length;
  return [a.pontos.reduce((s, p) => s + p.lat, 0) / n, a.pontos.reduce((s, p) => s + p.lng, 0) / n];
}

// direção de saída: para o lado mais perto do contorno (círculo: nordeste)
function direcao(a, [hl, hg]) {
  let u = [Math.SQRT1_2, Math.SQRT1_2];
  if (!ehPoligono(a)) return u;
  let melhor = Infinity;
  a.pontos.forEach((p, i) => {
    const q = a.pontos[(i + a.pontos.length - 1) % a.pontos.length];
    const [xi, yi] = paraMetros(hl, hg, p.lat, p.lng), [xj, yj] = paraMetros(hl, hg, q.lat, q.lng);
    const mx = (xi + xj) / 2, my = (yi + yj) / 2, d = Math.hypot(mx, my);
    if (d > 1 && d < melhor) { melhor = d; u = [mx / d, my / d]; }
  });
  return u;
}

function pontoAlem(a, [hl, hg], [ux, uy], extra) {
  let p = [hl, hg];
  for (let s = 0; s < 3000; s += 2) {
    p = deMetros(hl, hg, ux * s, uy * s);
    if (limiteArea(a, p[0], p[1]) > extra) break;
  }
  return p;
}

// O que cada comando faz: pontos a percorrer, a fase enquanto anda e a fase ao chegar.
export function planoDemo(a, acao) {
  const casa = casaDemo(a), u = direcao(a, casa), alem = pontoAlem(a, casa, u, FORA_DEMO);
  if (acao === 'sair') return { pontos: [alem], fase: 'saindo', fim: 'fora' };
  if (acao === 'voltar') return { pontos: [casa], fase: 'voltando', fim: 'casa' };
  if (acao === 'casa') return { pontos: [], salto: casa, fase: 'casa', fim: 'casa' };
  if (acao === 'passeio') {
    const [ux, uy] = u, [px, py] = [-uy, ux];
    const [x, y] = paraMetros(casa[0], casa[1], alem[0], alem[1]);
    const pts = [alem, deMetros(casa[0], casa[1], x + ux * 50, y + uy * 50),
      deMetros(casa[0], casa[1], x + ux * 50 + px * 60, y + uy * 50 + py * 60)];
    const lado = deMetros(casa[0], casa[1], x + px * 60, y + py * 60);
    if (limiteArea(a, lado[0], lado[1]) > 0) pts.push(lado);
    pts.push(alem, casa);
    return { pontos: pts, fase: 'passeio', fim: 'casa' };
  }
  return null;
}

// a rota em posições de 1 em 1 segundo, andando a VELOCIDADE_DEMO
export function passosDemo(de, pontos, v = VELOCIDADE_DEMO) {
  const out = [];
  let [lat, lng] = de;
  for (const [tl, tg] of pontos) {
    for (;;) {
      const [x, y] = paraMetros(lat, lng, tl, tg), d = Math.hypot(x, y);
      if (d <= v) { lat = tl; lng = tg; out.push([lat, lng]); break; }
      [lat, lng] = deMetros(lat, lng, (x * v) / d, (y * v) / d);
      out.push([lat, lng]);
    }
  }
  return out;
}
