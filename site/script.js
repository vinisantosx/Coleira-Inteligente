import { AREA_PADRAO, SEM_SINAL_SEGUNDOS } from './firebase-config.js';
import { PET_ID, PET_NOME, PET_PADRAO, trocarPet } from './pet-atual.js';
import { listarMeusPets, acompanharPareamento, desparear, coleiraLocal, atualizarNomeLocal, ESPECIES } from './pets.js';
import { abrirCadastroPet, abrirParear, abrirWifi, renderPassos, abrirPasseio } from './cadastro.js';
import {
  configurado, abrirFirestore, PERFIL_PADRAO, perfilLocal, salvarPerfilLocal, avistamentosLocais,
  adicionarAvistamentoLocal, CHAVE_PERFIL, CHAVE_AVISTAMENTOS, telefoneWhatsApp, telefoneBonito, urlPaginaQR, reduzirFoto, fotoSegura
} from './perfil-dados.js';
import {
  iniciarEncontros, ouvirEncontros, criarEncontro, atualizarEncontro, responder, linkRota, ESTADO_PET, ONDE_FICA, STATUS
} from './encontros.js';
import { montarComunidade } from './comunidade-ui.js';
import { pedirLocalizacao } from './localizacao.js';
import { FASES_DEMO, planoDemo, passosDemo, casaDemo } from './demo.js';
import { contar, moverSuave, destacar } from './movimento.js';
import { registrarServiceWorker, acompanharInstalacao, instalar, corDaBarra } from './pwa.js';
import { lerLayout, aplicarLayout, salvarLayout, LAYOUT_PADRAO, lerTutor, salvarTutor, enviarTrocaSenha, lerFicha, salvarFicha, idade } from './ajustes.js';
import { exigirLogin, sair, emailAtual, dadosConta, reenviarVerificacao, pedirNovaSenha } from './conta.js';
import { analisar, graficoRepouso, graficoAtividade, historicoExemplo, dataLocal, diasAtras } from './saude.js';
import {
  MAX_CANTOS, ehPoligono, limiteArea, escalaArea, areaM2, completar, normalizarArea, paraFirestore, mesmaArea,
  retangulo, meioDoLado, validarArea
} from './area.js';
import {
  SELOS, iniciarSelos, calcularSelos, reconhecimentosDe, selosDe, seloChip, seloMedalha, reconhecer, retirarReconhecimento,
  reconhecimentosQueDei, idReconhecimento, aoMudarSelos, meuUidSelos, simularSelosRecebidos, ACHADOR_SIMULACAO
} from './selos.js';

const $ = (id) => document.getElementById(id);

// ============================================================ estado da página
// pets, coleira e primeiros passos (declarados cedo: renderEstado e aplicarPerfil usam)
let conexao = null;              // abrirFirestore() quando há Firebase; null na simulação
let emailConta = '';
let meusPets = [];
let pareamento = { codigo: null, pendente: false, pareada: false };
let areaSalva = false;           // pets/{pet}/config/area existe (ou, na simulação, salva neste navegador)
let janelaWifi = null;
const CHAVE_AREA = 'coleira-area-' + PET_ID;
const CHAVE_QR_FEITO = 'vitalar-qr-' + PET_ID, CHAVE_PASSOS_FORA = 'vitalar-passos-fora-' + PET_ID;
const lerLocal = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravarLocal = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ok */ } };
let area = normalizarArea(carregarAreaLocal(), AREA_PADRAO);   // área salva (a que vale para os alertas)
let areaEditada = null;                                   // rascunho enquanto o tutor edita
let pilhaDesfazer = [];                                   // versões anteriores do rascunho
let movendoCasa = false;
let desenho = null;                                       // cantos marcados no "Desenhar ponto a ponto"
let ultimoEstado = null;
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let passeio = null;              // modo passeio: { ate: Date, em: Date } (ver "modo passeio")
let passeioAcabouEm = null;      // para explicar o alarme quando o tempo acabou com o pet fora
let anterior = { fora: null, coleiraNoPet: null };
// Troca de área: por 2 min o site calcula dentro/fora pela área nova e não dispara alerta,
// enquanto a coleira (que busca a área a cada 30 s) se atualiza. Evita "saiu" + "voltou" falsos.
const GRACA_AREA_MS = 120000;
let gracaAreaAte = 0;
let areaLida = false;                 // já veio a área do Firebase (antes disso não há alerta de saída)
let casaAutomatica = false;           // a casa já foi marcada sozinha pela posição da coleira
let posicaoMostrada = false;          // 1ª posição: o marcador vai direto, sem "andar" desde a casa
let alertasLocais = [];
const historicoBpm = [];
const trilha = [];
let db = null, fs = null;
let perfil = configurado ? { ...PERFIL_PADRAO } : perfilLocal();   // nome, foto, telefone, recado, perdido
let formSujo = false, fotoNova;                                    // edição do perfil ainda não salva
let idsAvistados = null;                                           // avistamentos já vistos (para avisar só os novos)
const nomePet = () => perfil.nome || PET_NOME;
let reconhecido = { fora: false, coleira: false };              // alertas que o tutor já viu ("Entendi" / "Pet encontrado")
let saida = null;                                                 // ponto e hora em que o pet saiu da área segura
let encontros = [];                                               // avisos de quem achou o pet pelo QR
let comunidade = null;                                            // rede do bairro (montada depois do login)
let layout = lerLayout();                                         // aparência escolhida em Configurações
let diasSaude = {};                                                // resumos diários: { 'AAAA-MM-DD': {...} }
let analiseSaude = null;
const CHAVE_SAUDE = 'coleira-saude-' + PET_ID;


const areaAtual = () => areaEditada || area;
const temPendencia = () => !mesmaArea(areaAtual(), area);

// ============================================================ mapa
const map = L.map('map', { zoomControl: true }).setView([area.lat, area.lng], 17);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap'
}).addTo(map);

// a área segura desenhada num mapa: círculo ou contorno (polígono)
const estiloArea = () => {
  const c = corTema('--grama');
  return { color: c, weight: 2, dashArray: '6 6', fillColor: c, fillOpacity: 0.1, interactive: false };
};
function criarForma(mapa) {
  const grupo = L.layerGroup().addTo(mapa);
  let camada = null;
  return {
    desenhar(a) {
      grupo.clearLayers();
      camada = ehPoligono(a)
        ? L.polygon(a.pontos.map((p) => [p.lat, p.lng]), estiloArea())
        : L.circle([a.lat, a.lng], { ...estiloArea(), radius: a.raio });
      grupo.addLayer(camada);
    },
    // contorno sendo desenhado: só a prévia dos cantos marcados (o antigo some para não confundir)
    previa(pontos) {
      grupo.clearLayers();
      camada = null;
      if (pontos.length >= 3) {
        camada = L.polygon(pontos.map((p) => [p.lat, p.lng]), { ...estiloArea(), color: corTema('--azul'), fillColor: corTema('--azul'), weight: 0 });
        grupo.addLayer(camada);
      }
    },
    estilo() { camada?.setStyle(estiloArea()); },
    limites() { return camada ? camada.getBounds() : L.latLngBounds([]); }
  };
}
const formaArea = criarForma(map);
formaArea.desenhar(area);
const camadaCantos = L.layerGroup().addTo(map);     // cantos arrastáveis e "+" do contorno
const linhaDesenho = L.polyline([], { color: corTema('--azul'), weight: 2, dashArray: '4 6', interactive: false }).addTo(map);

const iconeCasa = (editando) => L.divIcon({
  className: '',
  html: `<div class="mk-casa ${editando ? 'editando' : ''}"><svg><use href="#i-casa"/></svg></div>`,
  iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14]
});
const marcadorCasa = L.marker([area.lat, area.lng], { icon: iconeCasa(false), draggable: true, keyboard: false })
  .addTo(map).bindPopup('<b>Casa</b>');
marcadorCasa.dragging.disable();

const iconePet = (fora) => L.divIcon({
  className: '',
  html: `<div class="mk-pet ${fora ? 'fora' : ''}">${fotoSegura(perfil.foto)
    ? `<img src="${fotoSegura(perfil.foto)}" alt="">`
    : mascote() ? `<svg viewBox="0 0 120 120"><use href="#${mascote()}"/></svg>` : (nomePet() || '?').charAt(0).toUpperCase()}</div>`,
  iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -20]
});
const marcadorPet = L.marker([area.lat, area.lng], { icon: iconePet(false), zIndexOffset: 1000 }).addTo(map);
const camadaPatas = L.layerGroup().addTo(map);   // caminho recente
const camadaAchados = L.layerGroup().addTo(map);

// minimapa do Início: só para olhar (clicar abre o mapa completo)
const mapaMini = L.map('mapaMini', {
  zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
  boxZoom: false, keyboard: false, touchZoom: false, tap: false
}).setView([area.lat, area.lng], 17);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mapaMini);
const formaMini = criarForma(mapaMini);
formaMini.desenhar(area);
const miniCasa = L.marker([area.lat, area.lng], { icon: iconeCasa(false), interactive: false, keyboard: false }).addTo(mapaMini);
const miniPatas = L.layerGroup().addTo(mapaMini);
const miniPet = L.marker([area.lat, area.lng], { icon: iconePet(false), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(mapaMini);
let ultimoMini = [null, false];
new ResizeObserver(() => desenharBpm()).observe($('graficoBpm'));
// o Início pode estar escondido: quando ele volta a aparecer, enquadra de novo
new ResizeObserver(() => { mapaMini.invalidateSize(); atualizarMini(...ultimoMini); }).observe($('mapaMini'));
function atualizarMini(ponto, fora) {
  ultimoMini = [ponto, fora];
  if (!$('mapaMini').clientWidth) return;
  const a = areaAtual();
  formaMini.desenhar(a);
  miniCasa.setLatLng([a.lat, a.lng]);
  if (ponto) { miniPet.setIcon(iconePet(fora)); moverSuave(miniPet, [ponto.lat, ponto.lng]); }
  const limites = formaMini.limites();
  if (ponto) limites.extend([ponto.lat, ponto.lng]);
  mapaMini.fitBounds(limites.pad(0.25), { animate: false, maxZoom: 18 });
}

const fmtArea = (m2) => m2 >= 10000 ? (m2 / 10000).toFixed(1).replace('.', ',') + ' ha' : Math.round(m2) + ' m²';

function desenharArea() {
  const a = areaAtual(), poli = ehPoligono(a);
  if (desenho) formaArea.previa(desenho); else formaArea.desenhar(a);
  desenharCantos(a);
  marcadorCasa.setLatLng([a.lat, a.lng]);
  atualizarMini(saida || (ultimoEstado?.lat ? ultimoEstado : null), document.body.dataset.estado === 'fora');
  document.querySelector(`input[name="formaArea"][value="${poli || desenho ? 'poligono' : 'circulo'}"]`).checked = true;
  $('grupoRaio').hidden = poli || !!desenho;
  $('grupoContorno').hidden = !poli && !desenho;
  $('infoContorno').textContent = desenho
    ? `${desenho.length} ${desenho.length === 1 ? 'canto marcado' : 'cantos marcados'}`
    : poli ? `${a.pontos.length} cantos, ${fmtArea(areaM2(a))}` : '';
  if (!poli) {
    const r = $('raio'), raio = Math.min(+r.max, Math.max(+r.min, a.raio));
    r.value = raio;
    $('raioValor').textContent = a.raio + ' m';
    r.style.setProperty('--pct', ((raio - r.min) / (r.max - r.min)) * 100 + '%');
  }
  atualizarControlesArea();
  if (ultimoEstado) renderEstado(ultimoEstado, false);
}

// ============================================================ utilitários
const fmtHora = (d) => d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-';
function haQuanto(d) {
  if (!d) return '-';
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  return fmtHora(d);
}
const linkMapa = (lat, lng) => `https://maps.google.com/?q=${lat},${lng}`;
const linkZap = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
const paraData = (v) => !v ? null : (v.toDate ? v.toDate() : new Date(v));
const usar = (el, id) => el.setAttribute('href', '#' + id);

function carregarAreaLocal() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_AREA)
      || (PET_ID === PET_PADRAO ? localStorage.getItem('coleira-area') : null));   // instalações antigas
  } catch { return null; }
}
function salvarAreaLocal(a) {
  try { localStorage.setItem(CHAVE_AREA, JSON.stringify(a)); } catch { /* sem armazenamento */ }
}

// ============================================================ aviso flutuante com "Desfazer"
let timerAviso = null, acaoAviso = null;
function mostrarAviso(texto, rotuloAcao, acao, ms = 8000) {
  $('avisoTexto').textContent = texto;
  $('avisoAcao').hidden = !acao;
  $('avisoAcao').textContent = rotuloAcao || '';
  acaoAviso = acao;
  $('aviso').hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { $('aviso').hidden = true; acaoAviso = null; }, ms);
}
$('avisoAcao').addEventListener('click', () => {
  const fn = acaoAviso;
  $('aviso').hidden = true; acaoAviso = null; clearTimeout(timerAviso);
  if (fn) fn();
});

// ============================================================ painel
function renderEstado(e, novo = true) {
  ultimoEstado = e;
  if (meusPets.length) atualizarColeira();
  document.body.classList.remove('carregando');
  const a = areaAtual();
  const temPosicao = e.gpsFix !== false && e.lat && e.lng;
  let dist = temPosicao ? Math.round(map.distance([a.lat, a.lng], [e.lat, e.lng])) : null;
  // Quem decide "fora" é a coleira (com margem e confirmação contra o erro do GPS).
  // Sem esse dado, o site calcula pela área salva.
  const foraCalc = temPosicao && limiteArea(area, e.lat, e.lng) > 0;
  const emAjuste = Date.now() < gracaAreaAte;
  const usaColeira = typeof e.dentroArea === 'boolean' && !emAjuste;
  const fora = (usaColeira ? !e.dentroArea : foraCalc) && (temPosicao || !!saida);
  marcarCasaPelaColeira(e, temPosicao);
  // Modo demonstração: a pulseira está no estande, no Wi-Fi, então a posição (simulada)
  // continua chegando fora da área. Uma coleira normal fora de casa fica sem internet.
  const aoVivo = !!e.demo && temPosicao;
  renderDemo(e);
  // Modo passeio: saída combinada com o tutor (a coleira confirmou o passeio e ele ainda vale).
  // Acabou o tempo com o pet fora: vira alarme, como na coleira.
  const emPasseioFora = fora && !!e.emPasseio && passeioAtivo();
  const foraAlarme = fora && !emPasseioFora;
  cuidarFimPasseio(e, fora);

  // Sem conectividade móvel: fora da área não há posição ao vivo.
  // Guardamos só o ponto em que ele saiu e mostramos esse "último ponto registrado".
  if (fora) {
    if (!saida) saida = { lat: e.lat, lng: e.lng, dist, em: e.atualizadoEm || new Date() };
    if (!aoVivo) dist = saida.dist;
  } else {
    saida = null;
    reconhecido.fora = false;
  }
  if (e.coleiraNoPet) reconhecido.coleira = false;
  const ponto = aoVivo ? { lat: e.lat, lng: e.lng } : saida || (temPosicao ? { lat: e.lat, lng: e.lng } : null);

  // distância + régua (meio da régua = limite da área)
  contar($('distancia'), dist != null ? dist : 'sem GPS', { sufixo: ' m' });
  const lim = ponto ? limiteArea(a, ponto.lat, ponto.lng) : null;
  $('distanciaLegenda').textContent = !ehPoligono(a) ? `da casa (limite de ${a.raio} m)`
    : lim == null ? 'da casa (contorno do terreno)'
    : lim > 0 ? `da casa, ${Math.round(lim)} m além do contorno` : `da casa, ${Math.round(-lim)} m antes do contorno`;
  // régua: o meio é o limite da área; as pontas, uma "meia largura" para dentro e para fora
  const esc = Math.max(1, escalaArea(a));
  $('reguaPreench').style.width = lim != null ? (50 + Math.max(-1, Math.min(1, lim / esc)) * 50) + '%' : '0';

  // batimentos
  const bpm = e.coleiraNoPet ? (e.batimentos || 0) : 0;
  const bpmAntes = $('batimentos').dataset.valor;
  contar($('batimentos'), !e.coleiraNoPet ? '--' : bpm || '...', { ms: 400 });
  if (bpm && bpmAntes && Number(bpmAntes) !== bpm) destacar($('batimentos'), 'tique');
  $('bpmUnidade').textContent = !e.coleiraNoPet ? 'sem leitura' : bpm ? (e.bpmSimulado ? 'bpm, fictício' : 'bpm') : 'medindo';
  // sensor de batimentos em troca: a coleira manda um valor fictício (não vale como saúde)
  if (e.bpmSimulado) { $('bpmNormal').textContent = 'Valor fictício: sensor em troca'; $('bpmNormal').classList.remove('alerta'); }
  $('cartaoBpm').classList.toggle('ativo', bpm > 0);
  if (bpm > 0) $('cartaoBpm').style.setProperty('--batida', (60 / bpm).toFixed(2) + 's');
  if (novo) { historicoBpm.push(bpm || null); if (historicoBpm.length > 60) historicoBpm.shift(); }
  desenharBpm();

  // coleira
  if ($('coleira').textContent !== (e.coleiraNoPet ? 'No pet' : 'Removida') && $('coleira').textContent !== '-') destacar($('cartaoColeira'), 'trocou');
  $('coleira').textContent = e.coleiraNoPet ? 'No pet' : 'Removida';
  $('coleira').className = 'sinal-valor pequeno ' + (e.coleiraNoPet ? 'ok' : 'ruim');
  $('cartaoColeira').classList.toggle('removida', !e.coleiraNoPet);
  usar($('iconeColeira'), e.coleiraNoPet ? 'i-check' : 'i-x');

  // bateria em forma de osso (sem bateria, ligada no USB: osso cheio e "USB")
  const bat = e.usb ? 100 : Math.max(0, Math.min(100, e.bateria ?? 0));
  contar($('bateria'), e.usb ? 'USB' : e.bateria != null ? bat : '-', { sufixo: '%' });
  $('bateria').className = bat <= 15 ? 'ruim' : '';
  $('ossoPreench').setAttribute('width', (120 * bat) / 100);
  $('ossoPreench').style.fill = bat <= 15 ? 'var(--vermelho)' : bat <= 35 ? 'var(--ambar)' : 'var(--menta)';

  // gps
  const sats = e.gpsFix === false ? 0 : e.satelites || 0;
  const nivel = sats >= 9 ? 4 : sats >= 6 ? 3 : sats >= 4 ? 2 : sats >= 1 ? 1 : 0;
  [...$('barrasGps').children].forEach((b, i) => b.classList.toggle('on', i < nivel));
  $('gps').textContent = e.gpsFix === false ? 'Procurando satélites' : `${sats || '?'} satélites`;
  $('gps').className = 'sinal-valor pequeno ' + (e.gpsFix === false ? 'atencao' : '');
  $('latitude').textContent = ponto ? ponto.lat.toFixed(6) : '-';
  $('longitude').textContent = ponto ? ponto.lng.toFixed(6) : '-';
  $('atualizado').textContent = haQuanto(e.atualizadoEm);

  // mapa: dentro da área, a posição sincronizada; fora, o último ponto registrado
  if (ponto) {
    marcadorPet.setIcon(iconePet(foraAlarme));
    if (posicaoMostrada) moverSuave(marcadorPet, [ponto.lat, ponto.lng]);
    else { marcadorPet.setLatLng([ponto.lat, ponto.lng]); posicaoMostrada = true; }
    marcadorPet.bindPopup(emPasseioFora
      ? `<b>${escHtml(nomePet())}</b> saiu para passear às ${fmtHora(saida.em)}.<br>${aoVivo ? 'Posição simulada ao vivo (demonstração).' : 'Ponto em que ele saiu.'}`
      : fora
      ? `<b>${escHtml(nomePet())}</b> saiu da área segura às ${fmtHora(saida.em)}.<br>${aoVivo ? 'Posição simulada ao vivo (demonstração).' : 'Último ponto registrado pela coleira.'}`
      : `<b>${escHtml(nomePet())}</b> está dentro da área segura${e.demo ? ' (posição simulada)' : ''}`);
    if (novo && (!fora || aoVivo)) adicionarPegada(e.lat, e.lng);
  }
  atualizarMini(ponto, foraAlarme);

  atualizarStatus(e, foraAlarme, dist, emPasseioFora);
  if (novo) verificarMudancas(e, foraAlarme);
  renderBotaoPasseio(fora);
  if (novo && Date.now() - ultimoRenderSaude > 3000) renderSaude();
}

// Primeiro uso: sem área salva, a casa é marcada sozinha na posição da coleira
// (GPS firme, 5+ satélites). O tutor pode ajustar depois em "Área segura".
function marcarCasaPelaColeira(e, temPosicao) {
  if (casaAutomatica || areaSalva || !areaLida && db || !temPosicao || e.demo) return;
  if (e.gpsFix === false || (e.satelites || 0) < 5) return;
  casaAutomatica = true;
  const nova = completar({ lat: +(+e.lat).toFixed(6), lng: +(+e.lng).toFixed(6), raio: AREA_PADRAO.raio });
  gravarArea(nova).then(() => {
    if (!db) { area = normalizarArea(nova, AREA_PADRAO); desenharArea(); }
    map.setView([nova.lat, nova.lng], 18);
    mostrarAviso(`Casa marcada sozinha onde a coleira está (raio de ${nova.raio} m). Ajuste em "Área segura" se quiser.`, null, null, 7000);
  }).catch((err) => { casaAutomatica = false; console.error('casa automática', err); });
}

// rastro de patinhas: as últimas posições do pet
function adicionarPegada(lat, lng) {
  const ult = trilha[trilha.length - 1];
  if (ult && map.distance([ult.lat, ult.lng], [lat, lng]) < 3) return;
  let rumo = 0;
  if (ult) {
    const dy = lat - ult.lat, dx = (lng - ult.lng) * Math.cos((lat * Math.PI) / 180);
    rumo = (Math.atan2(dx, dy) * 180) / Math.PI;
  }
  trilha.forEach((p) => { p.nova = false; });
  trilha.push({ lat, lng, rumo });
  if (trilha.length > 30) trilha.shift();
  if (trilha.length > 1) trilha[trilha.length - 2].nova = true;   // a pegada que acabou de aparecer
  desenharPatas(camadaPatas);
  desenharPatas(miniPatas);
}
// cada pegada aponta para onde o pet andou; as mais antigas vão sumindo
function desenharPatas(camada) {
  camada.clearLayers();
  trilha.slice(0, -1).forEach((p, i, lista) => {
    const opac = 0.25 + 0.7 * ((i + 1) / lista.length);
    const lado = i % 2 ? 4 : -4;
    const nova = i === lista.length - 1 && p.nova;
    L.marker([p.lat, p.lng], {
      interactive: false, keyboard: false,
      icon: L.divIcon({
        className: 'mk-pata' + (nova ? ' nova' : ''), iconSize: [16, 16], iconAnchor: [8, 8],
        html: `<svg style="opacity:${opac};transform:rotate(${p.rumo}deg) translateX(${lado}px)"><use href="#i-pata"/></svg>`
      })
    }).addTo(camada);
  });
}

// a coleira envia quando algo muda e um "estou viva" a cada 5 min: sem sinal = mais de 7 min calada
const LIMITE_SEM_SINAL_S = Math.max(SEM_SINAL_SEGUNDOS || 0, 420);
const semSinal = (e) => e?.atualizadoEm && (Date.now() - e.atualizadoEm.getTime()) / 1000 > LIMITE_SEM_SINAL_S;

const ICONE_ESTADO = { dentro: 'i-casa', passeio: 'i-pata', fora: 'i-corre', 'sem-sinal': 'i-relogio', aguardando: 'i-mapa', encontrado: 'i-check', perdido: 'i-megafone' };

// encontro ainda não encerrado = alguém confirmou pelo QR que está com o pet / viu o pet
const encontroAtivo = () => encontros.find((x) => x.status !== 'resolvido') || null;
const quemAchou = (enc) => enc?.achador?.nome?.trim() || 'Uma pessoa';

function atualizarStatus(e, fora, dist, emPasseioFora = false) {
  e = e || { coleiraNoPet: true };
  const enc = encontroAtivo();
  let estado, etiqueta, texto;
  if (enc) {
    estado = 'encontrado'; etiqueta = 'Pet encontrado';
    texto = `${nomePet()} foi encontrado por ${quemAchou(enc)} às ${fmtHora(enc.criadoEm)}`
      + (enc.estadoPet ? ` (${(ESTADO_PET[enc.estadoPet] || '').toLowerCase()})` : '')
      + `. ${enc.status === 'a_caminho' ? 'Você avisou que está a caminho.' : 'O ponto exato está no mapa.'}`;
  } else if (emPasseioFora) {
    estado = 'passeio'; etiqueta = 'Em passeio';
    texto = `Saiu para passear às ${fmtHora(saida?.em)}. Os alertas de saída estão pausados até ${fmtHoraCurta(passeio.ate)}`
      + `. Se ${nomePet()} não voltar até lá, o alerta dispara.`;
  } else if (fora && !perfil.perdido && saidaNoPasseio()) {
    estado = 'fora'; etiqueta = 'Fora da área';
    texto = `O passeio acabou às ${fmtHoraCurta(passeio?.ate || passeioAcabouEm)} e ${nomePet()} ainda não voltou para a área segura.`;
  } else if (fora) {
    estado = 'fora'; etiqueta = 'Fora da área';
    texto = e.demo
      ? `Saiu às ${fmtHora(saida?.em)} e está a ${dist} m de casa. Demonstração: a posição simulada segue ao vivo no mapa.`
      : `Saiu às ${fmtHora(saida?.em)}, a ${dist} m de casa. Longe do Wi-Fi a coleira não envia a posição; o mapa mostra o último ponto.`;
  } else if (semSinal(e)) {
    estado = 'sem-sinal'; etiqueta = 'Fora do Wi-Fi';
    texto = `Sem sincronizar desde ${fmtHora(e.atualizadoEm)}. A coleira guarda os dados e envia quando voltar ao Wi-Fi.`;
  } else if (dist == null) {
    estado = 'aguardando'; etiqueta = 'Procurando GPS';
    texto = 'Coleira ligada, esperando o sinal do GPS.';
  } else {
    estado = 'dentro'; etiqueta = 'Em casa';
    texto = `${nomePet()} está dentro da área segura.`;
    const p = textoPasseioEmCasa(e);
    if (p) { etiqueta = p.etiqueta; texto = p.texto; estado = p.estado || estado; }
  }
  if (perfil.perdido && !enc) {
    etiqueta = 'Modo perdido';
    texto = `A página do QR está pedindo ajuda a quem encontrar ${nomePet()}.`
      + (saida ? ` Saiu da área às ${fmtHora(saida.em)}.` : '');
  }
  const estadoAntes = document.body.dataset.estado;
  const rotuloAntes = $('etiquetaEstado').textContent;
  document.body.dataset.estado = estado;
  $('etiquetaEstado').textContent = etiqueta;
  usar($('iconeEstado'), ICONE_ESTADO[perfil.perdido && !enc ? 'perdido' : estado] || 'i-mapa');
  if (estadoAntes !== 'aguardando' && rotuloAntes !== etiqueta) destacar(document.querySelector('.estado'), 'trocou');
  $('estadoMenu').textContent = etiqueta;
  $('status').textContent = texto;

  const ponto = saida || (e.lat && e.lng ? { lat: e.lat, lng: e.lng } : null);
  const pedidoAjuda = (inicio) => linkZap(inicio + (ponto ? ` Último ponto registrado: ${linkMapa(ponto.lat, ponto.lng)} ` : ' ')
    + `Se encontrar, escaneie o QR da coleira ou abra: ${urlPaginaQR()}`);

  $('bannerMapa').hidden = !ponto;
  $('bannerMapa').lastChild.textContent = 'Abrir no Google Maps';
  if (ponto) $('bannerMapa').href = linkMapa(ponto.lat, ponto.lng);
  $('bannerZapTexto').textContent = 'Pedir ajuda no WhatsApp';

  $('banner').classList.remove('encontrado');
  if (enc) {
    const tel = telefoneWhatsApp(enc.achador?.telefone);
    $('banner').hidden = false;
    $('banner').classList.remove('coleira', 'perdido');
    $('banner').classList.add('encontrado');
    usar($('bannerIcone'), 'i-check');
    $('bannerTitulo').textContent = `${nomePet()} foi encontrado!`;
    $('bannerTexto').textContent = [
      `${quemAchou(enc)}${enc.achador?.telefone ? ', ' + telefoneBonito(enc.achador.telefone) + ',' : ''} confirmou pelo QR às ${fmtHora(enc.criadoEm)}.`,
      [ESTADO_PET[enc.estadoPet], ONDE_FICA[enc.ondeFica]].filter(Boolean).join('. ') + '.'
    ].filter(Boolean).join(' ');
    $('bannerMapa').hidden = !(enc.lat && enc.lng);
    if (enc.lat && enc.lng) $('bannerMapa').href = linkRota(enc.lat, enc.lng);
    $('bannerMapa').lastChild.textContent = 'Traçar rota até lá';
    $('bannerZap').hidden = tel.length < 12;
    $('bannerZap').href = `https://wa.me/${tel}?text=${encodeURIComponent(`Olá! Sou o tutor de ${nomePet()}. Obrigado por avisar!`)}`;
    $('bannerZapTexto').textContent = `Falar com ${quemAchou(enc).split(' ')[0]}`;
    $('btnEncontradoBanner').hidden = false;
    $('btnEncontradoBanner').lastChild.textContent = 'Já estou com ele';
    $('btnPerdidoBanner').hidden = true;
    $('btnEntendi').hidden = true;
    return;
  }
  $('bannerZap').hidden = false;
  $('btnEncontradoBanner').lastChild.textContent = 'Marcar como encontrado';

  if (perfil.perdido) {
    const desde = perfil.perdidoDesde ? fmtHora(new Date(perfil.perdidoDesde)) : 'agora';
    $('banner').hidden = false;
    $('banner').classList.remove('coleira');
    $('banner').classList.add('perdido');
    usar($('bannerIcone'), 'i-megafone');
    $('bannerTitulo').textContent = 'Modo pet perdido ativo';
    $('bannerTexto').textContent = `Ativo desde ${desde}. Você recebe um aviso aqui quando alguém escanear o QR.`;
    $('bannerZap').href = pedidoAjuda(`${nomePet()} está perdido!`);
    $('btnEncontradoBanner').hidden = false;
    $('btnPerdidoBanner').hidden = true;
    $('btnEntendi').hidden = true;
    return;
  }
  $('banner').classList.remove('perdido');
  $('btnEncontradoBanner').hidden = true;

  const problema = fora && !reconhecido.fora ? 'fora' : !e.coleiraNoPet && !reconhecido.coleira ? 'coleira' : null;
  $('banner').hidden = !problema;
  if (problema) {
    const msg = problema === 'fora'
      ? 'O LED da coleira está piscando. Quem encontrar pode avisar você pelo QR.'
      : `A coleira de ${nomePet()} foi removida.`;
    $('banner').classList.toggle('coleira', problema === 'coleira');
    usar($('bannerIcone'), problema === 'fora' ? 'i-corre' : 'i-tag');
    $('bannerTitulo').textContent = problema === 'fora' ? `${nomePet()} saiu da área segura` : 'Coleira removida';
    $('bannerTexto').textContent = msg;
    $('bannerZap').href = pedidoAjuda(problema === 'fora' ? `${nomePet()} fugiu de casa!` : `A coleira de ${nomePet()} foi removida.`);
    $('btnPerdidoBanner').hidden = problema !== 'fora';
    $('btnEntendi').hidden = false;
    $('banner').dataset.problema = problema;
  }
}

function desenharBpm() {
  const cv = $('graficoBpm'), ctx = cv.getContext('2d');
  if (!cv.clientWidth) return;            // Início escondido: desenha quando aparecer
  const dpr = devicePixelRatio || 1;
  const w = (cv.width = Math.max(1, cv.clientWidth * dpr)), h = (cv.height = 44 * dpr);
  ctx.clearRect(0, 0, w, h);
  const vals = historicoBpm.filter(Boolean);
  if (vals.length < 2) return;
  const min = Math.min(...vals) - 8, max = Math.max(...vals) + 8;
  const ponto = (v, i) => [(i / 59) * w, h - ((v - min) / (max - min)) * (h - 8) - 4];
  // segmentos contínuos (sem leitura = falha na linha)
  let seg = [];
  const fechar = () => {
    if (seg.length > 1) {
      ctx.beginPath(); seg.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = '#262b2e'; ctx.lineWidth = 1.5 * dpr; ctx.lineJoin = 'round'; ctx.stroke();
    }
    seg = [];
  };
  historicoBpm.forEach((v, i) => (v ? seg.push(ponto(v, i)) : fechar()));
  fechar();
}

// ============================================================ alertas
const TIPO = {
  saiu_area: ['grave', 'i-corre'], coleira_removida: ['grave', 'i-tag'], bateria_baixa: ['aviso', 'i-bateria'],
  voltou_area: ['bom', 'i-casa'], coleira_colocada: ['bom', 'i-check'],
  saiu_passeio: ['achado', 'i-pata'], voltou_passeio: ['bom', 'i-casa'],
  avistamento: ['achado', 'i-olho'], batimento_alto: ['aviso', 'i-coracao'], batimento_baixo: ['aviso', 'i-coracao'], modo_perdido: ['grave', 'i-megafone'], pet_encontrado: ['bom', 'i-check']
};
const chaveAlerta = (a) => a.id || `${a.data?.getTime?.()}|${a.lat}|${a.mensagem}`;
const NS = 'http://www.w3.org/2000/svg';
function iconeSvg(id) {
  const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#' + id); s.append(u); return s;
}

const alertasVistos = new Set();
let alertasCarregados = false;
function renderAlertas(lista) {
  const ul = $('alertas');
  ul.replaceChildren();
  if (!lista.length) {
    const li = document.createElement('li'); li.className = 'vazio';
    li.append(iconeSvg('i-pata'), document.createTextNode('Nenhum alerta por enquanto.'));
    ul.append(li);
  } else lista.forEach((a, i) => {
    const [classe, icone] = TIPO[a.tipo] || ['', 'i-sino'];
    const li = document.createElement('li');
    li.className = classe;
    const chave = `${a.tipo}|${a.data?.getTime?.() || ''}|${a.mensagem}`;
    if (alertasCarregados && !alertasVistos.has(chave)) li.classList.add('chegou');   // alerta novo entra deslizando
    alertasVistos.add(chave);
    const ic = document.createElement('span'); ic.className = 'icone'; ic.append(iconeSvg(icone));
    const msg = document.createElement('span'); msg.className = 'msg'; msg.textContent = a.mensagem;
    if (a.lat && a.lng) {
      const link = document.createElement('a');
      link.href = linkMapa(a.lat, a.lng); link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Ver no mapa';
      msg.append(' ', link);
    }
    if (a.contatoNome || a.contatoTelefone) msg.append(linhaContato(a));
    const t = document.createElement('time');
    t.textContent = a.data ? a.data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-';
    li.append(ic, msg, t);
    ul.append(li);
  });
  // os 3 mais recentes também aparecem no Início
  $('alertasResumo').replaceChildren(...[...ul.children].slice(0, 3).map((li) => {
    return li.cloneNode(true);
  }));
  alertasCarregados = true;
  ultimaLista = lista;
  atualizarSelo();
  verificarAvistamentos(lista);
}

// selo de alertas não lidos no menu
let ultimaLista = [];
let vistoAte = (() => { try { return +localStorage.getItem('coleira-alertas-vistos') || Date.now(); } catch { return Date.now(); } })();
function atualizarSelo() {
  if (secaoAtual === 'alertas') marcarAlertasLidos();
  const n = ultimaLista.filter((a) => a.data && a.data.getTime() > vistoAte).length;
  const antes = $('seloAlertas').textContent;
  $('seloAlertas').hidden = !n;
  $('seloAlertas').textContent = n > 9 ? '9+' : n;
  if (n && String(antes) !== $('seloAlertas').textContent) destacar($('seloAlertas'), 'pulou');
}
function marcarAlertasLidos() {
  const maisNovo = Math.max(Date.now(), ...ultimaLista.map((a) => a.data?.getTime() || 0));
  vistoAte = maisNovo;
  try { localStorage.setItem('coleira-alertas-vistos', String(maisNovo)); } catch { /* ok */ }
  $('seloAlertas').hidden = true;
}

function linhaContato(a) {
  const c = document.createElement('span'); c.className = 'contato';
  c.textContent = 'Contato: ' + [a.contatoNome, telefoneBonito(a.contatoTelefone)].filter(Boolean).join(', ');
  const tel = telefoneWhatsApp(a.contatoTelefone);
  if (tel.length >= 12) {
    const z = document.createElement('a');
    z.href = `https://wa.me/${tel}`; z.target = '_blank'; z.rel = 'noopener'; z.textContent = 'Chamar no WhatsApp';
    c.append(' ', z);
  }
  return c;
}

// pins azuis com o "olho": onde alguém encontrou o pet pela página do QR
function desenharAchados(lista) {
  camadaAchados.clearLayers();
  lista.filter((a) => a.tipo === 'avistamento' && a.lat && a.lng).slice(0, 15).forEach((a) => {
    const novo = idsAvistados && !idsAvistados.has(chaveAlerta(a));
    const pop = document.createElement('div');
    const b = document.createElement('b'); b.textContent = a.mensagem;
    const quando = document.createElement('div'); quando.textContent = a.data ? a.data.toLocaleString('pt-BR') : '';
    pop.append(b, quando);
    if (a.precisao) { const p = document.createElement('div'); p.textContent = `Precisão de ~${a.precisao} m`; pop.append(p); }
    if (a.contatoNome || a.contatoTelefone) pop.append(linhaContato(a));
    L.marker([a.lat, a.lng], {
      zIndexOffset: 900,
      icon: L.divIcon({ className: '', html: `<div class="mk-achado ${novo ? 'novo' : ''}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -9] })
    }).bindPopup(pop).addTo(camadaAchados);
  });
}

function verificarAvistamentos(lista) {
  const avs = lista.filter((a) => a.tipo === 'avistamento');
  if (idsAvistados) {
    const novo = avs.find((a) => !idsAvistados.has(chaveAlerta(a)));
    if (novo) {
      avisar(`${novo.mensagem}`);
      const temPos = novo.lat && novo.lng;
      if (temPos) map.flyTo([novo.lat, novo.lng], 18);
      mostrarAviso(`Alguém encontrou ${nomePet()}!`, temPos ? 'Ver no mapa' : null,
        temPos ? () => { irPara('mapa', true); setTimeout(() => map.flyTo([novo.lat, novo.lng], 18), 120); } : null, 12000);
    }
  }
  idsAvistados = new Set(avs.map(chaveAlerta));
}

function renderAlertasLocais() {
  const avs = avistamentosLocais().map((a) => ({ ...a, data: new Date(a.data) }));
  renderAlertas([...alertasLocais, ...avs].sort((x, y) => y.data - x.data));
}

function verificarMudancas(e, fora) {
  // sem área do Firebase ainda, ou logo depois de trocar a área: só registra, sem alerta
  const silencio = !areaLida || Date.now() < gracaAreaAte;
  if (!silencio && anterior.fora === false && fora) avisar(`${nomePet()} saiu da área segura!`);
  if (anterior.coleiraNoPet === true && !e.coleiraNoPet) avisar(`A coleira de ${nomePet()} foi removida!`);
  anterior = { fora, coleiraNoPet: e.coleiraNoPet };
}

let audio = null;
function avisar(texto) {
  try {
    audio = audio || new AudioContext();
    [0, 0.18].forEach((t) => {           // "au-au": dois bipes
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.value = 660;
      g.gain.setValueAtTime(0.18, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.15);
      o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.16);
    });
  } catch { /* sem som */ }
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('Vitalar', { body: texto });
  }
}

$('btnNotificar').addEventListener('click', async () => {
  if (!('Notification' in window)) { $('btnNotificar').textContent = 'Navegador sem notificações'; return; }
  const p = await Notification.requestPermission();
  $('btnNotificar').textContent = p === 'granted' ? 'Notificações ativas' : 'Notificações bloqueadas';
  try { audio = audio || new AudioContext(); } catch { /* ok */ }
});

// ============================================================ editar a área segura (com desfazer)
function editar(nova) {
  const atual = areaAtual();
  if (mesmaArea(nova, atual)) return;
  pilhaDesfazer.push({ ...atual });
  if (pilhaDesfazer.length > 50) pilhaDesfazer.shift();
  areaEditada = nova;
  desenharArea();
}

function desfazer() {
  if (desenho) {                                     // desenhando: desfaz o último canto marcado
    if (desenho.length) { desenho.pop(); desenharArea(); }
    else definirDesenho(false);
    return;
  }
  if (!pilhaDesfazer.length) return;
  areaEditada = pilhaDesfazer.pop();
  if (!pilhaDesfazer.length && mesmaArea(areaEditada, area)) areaEditada = null;
  desenharArea();
  mostrarAviso('Alteração desfeita', null, null, 2500);
}

function cancelarEdicao() {
  if (desenho) definirDesenho(false);
  pilhaDesfazer = [];
  areaEditada = null;
  definirMovendo(false);
  desenharArea();
  mostrarAviso('Edição cancelada. A área salva foi mantida.', null, null, 3000);
}

function definirMovendo(ligado) {
  if (ligado && desenho) definirDesenho(false);
  movendoCasa = ligado;
  $('btnMoverCasa').classList.toggle('ativo', ligado);
  $('btnMoverCasa').querySelector('span').textContent = ligado ? 'Pronto' : 'Mover a casa';
  $('map').classList.toggle('movendo', ligado);
  $('dicaMapa').hidden = !ligado;
  if (ligado) $('dicaMapa').textContent = 'Clique no mapa ou arraste o marcador da casa até o lugar certo.';
  marcadorCasa.setIcon(iconeCasa(ligado));
  ligado ? marcadorCasa.dragging.enable() : marcadorCasa.dragging.disable();
  ligado ? marcadorCasa.closePopup() : null;
  atualizarControlesArea();
}

function atualizarControlesArea() {
  const n = pilhaDesfazer.length, pend = temPendencia(), a = areaAtual();
  const { erro, avisos } = desenho ? { erro: null, avisos: [] } : validarArea(a);
  $('btnDesfazer').disabled = !n && !desenho;
  $('contDesfazer').hidden = n < 2 || !!desenho;
  $('contDesfazer').textContent = n;
  $('btnCancelar').disabled = !pend && !movendoCasa && !desenho;
  $('btnSalvarArea').disabled = !pend || !!erro || !!desenho;
  const dica = $('dicaArea');
  if (desenho) {
    dica.className = 'dica pendente';
    dica.textContent = 'Desenhando. Toque em "Concluir contorno" (ou no primeiro canto) para terminar.';
  } else if (pend) {
    dica.className = 'dica pendente';
    dica.textContent = 'Não salvo. Os alertas usam a área anterior até você salvar.';
  } else if (!dica.classList.contains('salvo')) {
    dica.className = 'dica';
    dica.textContent = ehPoligono(a)
      ? 'Arraste os cantos até o muro. O + no meio de um lado cria outro canto; tocar num canto o remove.'
      : 'O círculo verde é a área em que o pet pode ficar sem gerar alerta.';
  }
  const lista = $('avisosArea');
  lista.replaceChildren(...[erro, ...avisos].filter(Boolean).map((t) => {
    const li = document.createElement('li');
    li.textContent = t;
    if (t === erro) li.className = 'erro';
    return li;
  }));
  lista.hidden = !lista.children.length;
}

// ---------------------------------------------------------------- contorno do terreno
const iconeCanto = (classe, texto = '') => L.divIcon({
  className: '', html: `<div class="alvo-mapa"><div class="${classe}">${texto}</div></div>`,
  iconSize: [32, 32], iconAnchor: [16, 16]
});

function desenharCantos(a) {
  camadaCantos.clearLayers();
  linhaDesenho.setLatLngs(desenho ? desenho.map((p) => [p.lat, p.lng]) : []);
  if (desenho) {
    desenho.forEach((p, i) => {
      const m = L.marker([p.lat, p.lng], {
        icon: iconeCanto(i === 0 && desenho.length >= 3 ? 'mk-canto primeiro' : 'mk-canto novo'),
        keyboard: false, title: i === 0 ? 'Primeiro canto: toque para fechar o contorno' : `Canto ${i + 1}`
      }).addTo(camadaCantos);
      if (i === 0) m.on('click', concluirDesenho);
    });
    return;
  }
  if (!ehPoligono(a)) return;

  a.pontos.forEach((p, i) => {
    const m = L.marker([p.lat, p.lng], {
      icon: iconeCanto('mk-canto'), draggable: true, keyboard: false, zIndexOffset: 500,
      title: 'Arraste para mover este canto. Toque para remover.'
    }).addTo(camadaCantos);
    const comCanto = (ll) => a.pontos.map((q, k) => (k === i ? { lat: +ll.lat.toFixed(7), lng: +ll.lng.toFixed(7) } : q));
    m.on('drag', (ev) => formaArea.desenhar({ ...a, pontos: comCanto(ev.target.getLatLng()) }));
    m.on('dragend', (ev) => editar(completar({ ...a, pontos: comCanto(ev.target.getLatLng()) })));
    m.on('click', () => {
      if (a.pontos.length <= 3) { mostrarAviso('O contorno precisa de pelo menos 3 cantos.', null, null, 3000); return; }
      editar(completar({ ...a, pontos: a.pontos.filter((_, k) => k !== i) }));
    });
  });

  if (a.pontos.length >= MAX_CANTOS) return;
  a.pontos.forEach((_, i) => {
    const meio = meioDoLado(a, i);
    const m = L.marker([meio.lat, meio.lng], {
      icon: iconeCanto('mk-meio', '+'), draggable: true, keyboard: false, zIndexOffset: 400,
      title: 'Toque ou arraste para criar um canto aqui'
    }).addTo(camadaCantos);
    const comNovo = (ll) => [...a.pontos.slice(0, i + 1), { lat: +ll.lat.toFixed(7), lng: +ll.lng.toFixed(7) }, ...a.pontos.slice(i + 1)];
    m.on('drag', (ev) => formaArea.desenhar({ ...a, pontos: comNovo(ev.target.getLatLng()) }));
    m.on('dragend', (ev) => editar(completar({ ...a, pontos: comNovo(ev.target.getLatLng()) })));
    m.on('click', () => editar(completar({ ...a, pontos: comNovo(meio) })));
  });
}

function definirDesenho(ligado) {
  if (ligado && movendoCasa) definirMovendo(false);
  desenho = ligado ? [] : null;
  $('btnDesenhar').classList.toggle('ativo', ligado);
  $('btnDesenhar').querySelector('span').textContent = ligado ? 'Concluir contorno' : 'Desenhar ponto a ponto';
  $('map').classList.toggle('desenhando', ligado);
  $('dicaMapa').hidden = !ligado;
  if (ligado) $('dicaMapa').textContent = 'Toque no mapa em cada canto do terreno, seguindo o muro.';
  desenharArea();
}

function concluirDesenho() {
  if (!desenho) return;
  if (desenho.length < 3) { mostrarAviso('Marque pelo menos 3 cantos para fechar o contorno.', null, null, 3000); return; }
  const pontos = desenho;
  definirDesenho(false);
  editar(completar({ ...areaAtual(), forma: 'poligono', pontos }));
}

// Começa com um retângulo em volta da casa, do tamanho aproximado da área atual.
function comecarRetangulo() {
  const a = areaAtual(), meia = Math.max(10, Math.round((ehPoligono(a) ? escalaArea(a) : a.raio) * 0.7));
  editar(completar({ ...a, forma: 'poligono', pontos: retangulo(a, meia) }));
  map.fitBounds(formaArea.limites().pad(0.4), { maxZoom: 19 });
}

document.querySelectorAll('input[name="formaArea"]').forEach((radio) => radio.addEventListener('change', () => {
  if (desenho) definirDesenho(false);
  const a = areaAtual();
  if (radio.value === 'poligono') {
    if (a.pontos?.length >= 3) editar(completar({ ...a, forma: 'poligono' }));
    else {
      comecarRetangulo();
      mostrarAviso('Comecei com um retângulo em volta da casa. Arraste os cantos até o muro.', null, null, 6000);
    }
  } else {
    // círculo com a mesma área do contorno (arredondado de 5 em 5 m)
    const raio = Math.max(10, Math.min(500, Math.round(Math.sqrt(areaM2(a) / Math.PI) / 5) * 5));
    editar(completar({ ...a, forma: 'circulo', raio }));
  }
}));
$('btnDesenhar').addEventListener('click', () => (desenho ? concluirDesenho() : definirDesenho(true)));
$('btnRetangulo').addEventListener('click', () => { if (desenho) definirDesenho(false); comecarRetangulo(); });

$('btnMoverCasa').addEventListener('click', () => definirMovendo(!movendoCasa));
$('btnDesfazer').addEventListener('click', desfazer);
$('btnCancelar').addEventListener('click', cancelarEdicao);

map.on('click', (ev) => {
  if (desenho) {
    if (desenho.length >= MAX_CANTOS) { mostrarAviso(`Use no máximo ${MAX_CANTOS} cantos.`, null, null, 3000); return; }
    desenho.push({ lat: +ev.latlng.lat.toFixed(7), lng: +ev.latlng.lng.toFixed(7) });
    desenharArea();
    return;
  }
  if (!movendoCasa) return;
  editar({ ...areaAtual(), lat: +ev.latlng.lat.toFixed(6), lng: +ev.latlng.lng.toFixed(6) });
});
marcadorCasa.on('drag', (ev) => { if (!ehPoligono(areaAtual())) formaArea.desenhar({ ...areaAtual(), lat: ev.latlng.lat, lng: ev.latlng.lng }); });
marcadorCasa.on('dragend', (ev) => {
  const p = ev.target.getLatLng();
  editar({ ...areaAtual(), lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });
});

// o raio vira um passo de desfazer por arraste (não um por pixel)
let arrastandoRaio = false;
$('raio').addEventListener('input', () => {
  const raio = +$('raio').value;
  if (!arrastandoRaio) { pilhaDesfazer.push({ ...areaAtual() }); arrastandoRaio = true; }
  areaEditada = { ...areaAtual(), raio };
  desenharArea();
});
$('raio').addEventListener('change', () => {
  arrastandoRaio = false;
  const topo = pilhaDesfazer[pilhaDesfazer.length - 1];
  if (topo && mesmaArea(topo, areaAtual())) pilhaDesfazer.pop();   // voltou ao mesmo valor
  if (!pilhaDesfazer.length && mesmaArea(areaAtual(), area)) areaEditada = null;
  desenharArea();
});

document.addEventListener('keydown', (ev) => {
  const alvo = ev.target.tagName;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey && alvo !== 'TEXTAREA' && !(alvo === 'INPUT' && ev.target.type === 'text')) {
    if (pilhaDesfazer.length) { ev.preventDefault(); desfazer(); }
  }
  if (ev.key === 'Escape' && movendoCasa) definirMovendo(false);
  if (ev.key === 'Escape' && desenho) definirDesenho(false);
  if (ev.key === 'Enter' && desenho && alvo !== 'INPUT' && alvo !== 'TEXTAREA' && alvo !== 'BUTTON') concluirDesenho();
});

async function gravarArea(a) {
  gracaAreaAte = Date.now() + GRACA_AREA_MS;
  saida = null;
  const doc = paraFirestore(a);
  if (db) await fs.setDoc(fs.doc(db, 'pets', PET_ID, 'config', 'area'), { ...doc, atualizadoEm: fs.serverTimestamp() });
  else salvarAreaLocal(doc);
  areaSalva = true;
  renderPassosPainel();
}

$('btnSalvarArea').addEventListener('click', async () => {
  if (!temPendencia()) return;
  if (desenho || validarArea(areaAtual()).erro) return;
  const nova = completar(areaAtual()), antiga = completar(area);
  $('btnSalvarArea').disabled = true;
  try {
    await gravarArea(nova);
    area = nova; areaEditada = null; pilhaDesfazer = [];
    definirMovendo(false);
    const dica = $('dicaArea');
    dica.className = 'dica salvo';
    dica.textContent = db ? 'Área salva. A coleira passa a usar a nova área em até 1 minuto.' : 'Área salva neste navegador (modo simulação).';
    setTimeout(() => { dica.classList.remove('salvo'); atualizarControlesArea(); }, 6000);
    desenharArea();
    mostrarAviso('Área segura salva', 'Desfazer', async () => {
      try {
        await gravarArea(antiga);
        area = antiga; areaEditada = null; pilhaDesfazer = [];
        desenharArea();
        mostrarAviso('A área anterior foi restaurada', null, null, 3000);
      } catch (err) { mostrarAviso('Não foi possível desfazer: ' + err.message, null, null, 5000); }
    });
  } catch (err) {
    console.error(err);
    $('dicaArea').className = 'dica pendente';
    $('dicaArea').textContent = 'Não foi possível salvar: ' + err.message;
    atualizarControlesArea();
  }
});

// ============================================================ simulador
// Faz o papel da coleira: sem Firebase atualiza só a página;
// com Firebase grava em pets/{PET_ID} e alertas, como o firmware.
const sim = { lat: area.lat + 0.00005, lng: area.lng - 0.00015, coleiraNoPet: true, bateria: 86, dentro: true, rota: null,
  demo: false, demoFase: 'casa', demoFim: 'casa' };   // demo: finge a pulseira da exposição (posição ao vivo, USB)
let ultimoEnvioSim = 0;

function rotaFuga() {
  // sai de casa, vai até ~70 m além do limite da área e volta
  const pts = [], n = 40, alcance = (area.raio + 70) / 111320;
  for (let i = 0; i <= n; i++) {
    const t = i / n, ida = t < 0.5 ? t * 2 : (1 - t) * 2;
    pts.push([area.lat - alcance * ida + 0.00008 * Math.sin(i), area.lng - alcance * 0.7 * ida * ida + 0.00005 * Math.cos(i)]);
  }
  return pts;
}

async function passoSimulador(forcar = false) {
  if (sim.rota) {
    [sim.lat, sim.lng] = sim.rota.shift();
    if (!sim.rota.length) { sim.rota = null; marcarPasseio(false); if (sim.demo) sim.demoFase = sim.demoFim; }
  }
  const dist = map.distance([area.lat, area.lng], [sim.lat, sim.lng]);
  const dentro = limiteArea(area, sim.lat, sim.lng) <= 0;
  const base = dentro ? 92 : 138;

  // saúde (simulação acelerada: cada segundo conta como 1 minuto da coleira)
  const hoje = diaDeHoje(true);
  const mov = sim.ultPos ? map.distance(sim.ultPos, [sim.lat, sim.lng]) : 0;
  sim.ultPos = [sim.lat, sim.lng];
  if (mov > 1) { hoje.distanciaM += Math.round(mov); hoje.minutosAtivos += 1; sim.parado = 0; } else sim.parado = (sim.parado || 0) + 1;
  const repouso = sim.coleiraNoPet && sim.parado >= 3;
  let bpm = sim.coleiraNoPet ? Math.round(base + (Math.random() - 0.5) * 10) : 0;
  if (repouso) {
    bpm = sim.coracao > 0 ? Math.round(118 + Math.random() * 6) : Math.round(86 + Math.random() * 6);
    sim.janela = [...(sim.janela || []), bpm].slice(-8);
    if (sim.parado % 4 === 0) { hoje.bpmRepousoSoma += bpm; hoje.bpmRepousoN += 1; }
  } else sim.janela = [];
  if (sim.coracao > 0) sim.coracao--;
  const bpmRepouso = sim.janela.length >= 3 ? Math.round(sim.janela.reduce((a, b) => a + b, 0) / sim.janela.length) : 0;

  const estado = {
    nome: nomePet(), lat: sim.lat, lng: sim.lng, gpsFix: true, satelites: 8,
    batimentos: bpm,
    coleiraNoPet: sim.coleiraNoPet, dentroArea: dentro, distancia: Math.round(dist),
    bateria: Math.round(sim.bateria), atualizadoEm: new Date(),
    bpmRepouso, emRepouso: repouso, saudeAlerta: sim.coracao > 0 && bpmRepouso > 105 ? 'alto' : '',
    ...(sim.demo ? { demo: true, demoFase: sim.demoFase, usb: true, bateria: 100 } : {})
  };
  if (estado.saudeAlerta && !sim.avisouCoracao) {
    sim.avisouCoracao = true;
    await registrarAlerta('batimento_alto', `${nomePet()} está com o batimento em repouso acima do normal dele`);
  }
  if (!sim.coracao) sim.avisouCoracao = false;
  await salvarDiaSim(hoje);
  sim.bateria = Math.max(5, sim.bateria - 0.01);

  const passeioVale = passeioAtivo() && sim.passeioEncerrado !== passeio.em.getTime();
  if (dentro !== sim.dentro) {
    sim.dentro = dentro;
    if (!dentro) sim.saiuEmPasseio = passeioVale;
    const tipo = dentro ? (sim.saiuEmPasseio ? 'voltou_passeio' : 'voltou_area') : (sim.saiuEmPasseio ? 'saiu_passeio' : 'saiu_area');
    const texto = { voltou_passeio: 'voltou do passeio', voltou_area: 'voltou para a área segura',
      saiu_passeio: 'saiu para passear (alertas de saída pausados)', saiu_area: 'saiu da área segura' }[tipo];
    if (dentro && sim.saiuEmPasseio) { sim.passeioEncerrado = passeio?.em?.getTime(); sim.saiuEmPasseio = false; }
    await registrarAlerta(tipo, `${nomePet()} ${texto}`);
  } else if (!dentro && sim.saiuEmPasseio && !passeioVale) {
    sim.saiuEmPasseio = false;          // o passeio acabou com o pet fora: vira saída normal
    await registrarAlerta('saiu_area', `${nomePet()} saiu da área segura`);
  }
  estado.emPasseio = passeioAtivo() && sim.passeioEncerrado !== passeio.em.getTime();
  if (estado.emPasseio) estado.passeioAte = passeio.ate;
  if (estado.emPasseio !== sim.emPasseioEnviado) { sim.emPasseioEnviado = estado.emPasseio; forcar = true; }

  // fora da área a coleira está longe do Wi-Fi de casa: só o registro da saída chega
  if (!dentro && !sim.demo && !forcar) {
    if (sim.saidaEnviada) return;
    sim.saidaEnviada = true;
    forcar = true;
  } else sim.saidaEnviada = false;

  if (db) {
    const intervalo = sim.demo ? 3000 : 10000;
    if (forcar || Date.now() - ultimoEnvioSim > intervalo) {
      ultimoEnvioSim = Date.now();
      await fs.setDoc(fs.doc(db, 'pets', PET_ID), { ...estado, atualizadoEm: fs.serverTimestamp() });
    }
  } else {
    renderEstado(estado);
  }
}

let ultimoSalvoSaude = 0;
async function salvarDiaSim(hoje, forcar = false) {
  if (!forcar && Date.now() - ultimoSalvoSaude < (db ? 10000 : 3000)) return;
  ultimoSalvoSaude = Date.now();
  if (db) await fs.setDoc(fs.doc(db, 'pets', PET_ID, 'saude', hoje.data), { pet: PET_ID, ...hoje, atualizadoEm: fs.serverTimestamp() });
  else { try { localStorage.setItem(CHAVE_SAUDE, JSON.stringify(diasSaude)); } catch { /* ok */ } renderSaude(); }
}

async function registrarAlerta(tipo, mensagem, pos = sim) {
  const a = { pet: PET_ID, tipo, mensagem, lat: pos?.lat ?? null, lng: pos?.lng ?? null };
  if (db) {
    await fs.addDoc(fs.collection(db, 'pets', PET_ID, 'alertas'), { ...a, criadoEm: fs.serverTimestamp() });
  } else {
    alertasLocais.unshift({ ...a, data: new Date() });
    alertasLocais = alertasLocais.slice(0, 30);
    renderAlertasLocais();
  }
}

async function simularAvistamento() {
  const dados = {
    lat: +(sim.lat + 0.00012).toFixed(6), lng: +(sim.lng + 0.00009).toFixed(6), precisao: 12,
    achador: { nome: 'Ana (simulação)', telefone: '71988887777' },
    mensagem: 'Está aqui comigo na padaria da esquina.', estadoPet: 'assustado', ondeFica: 'comigo', foto: ''
  };
  const id = await criarEncontro(dados);
  const a = {
    pet: PET_ID, tipo: 'avistamento', encontroId: id, mensagem: `Alguém encontrou ${nomePet()}: "${dados.mensagem}"`,
    lat: dados.lat, lng: dados.lng, precisao: dados.precisao,
    contatoNome: dados.achador.nome, contatoTelefone: dados.achador.telefone
  };
  if (db) await fs.addDoc(fs.collection(db, 'pets', PET_ID, 'alertas'), { ...a, criadoEm: fs.serverTimestamp() });
  else { adicionarAvistamentoLocal({ ...a, data: new Date().toISOString() }); renderAlertasLocais(); }
}

let timerSim = null;
function ligarSimulador() {
  if (!timerSim) timerSim = setInterval(() => passoSimulador().catch(console.error), 1000);
}
// ============================================================ modo passeio
// O tutor liga antes de sair com o pet: a coleira registra a saída sem alarme. Fica num
// documento privado (pets/{pet}/config/passeio), nunca na página do QR: ninguém de fora
// fica sabendo que a casa está vazia. Acaba sozinho quando o pet volta, quando o tempo
// acaba (aí vira alarme se ele ainda estiver fora) ou quando o modo perdido é ligado.
const CHAVE_PASSEIO = 'vitalar-passeio-' + PET_ID;
const passeioAtivo = () => !!passeio && passeio.ate > new Date() && !perfil.perdido;
const fmtHoraCurta = (d) => d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-';
const chaveConfirmou = () => passeio ? CHAVE_PASSEIO + '-ok-' + passeio.em.getTime() : '';

function definirPasseio(p) {
  const antes = passeio;
  passeio = p && p.ate && p.em ? { ate: p.ate, em: p.em } : null;
  if (antes && passeio === null && antes.ate <= new Date()) passeioAcabouEm = antes.ate;
  if (passeio) passeioAcabouEm = null;
  if (ultimoEstado) renderEstado(ultimoEstado, false); else renderBotaoPasseio(false);
}
function lerPasseioLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE_PASSEIO));
    return d ? { ate: new Date(d.ate), em: new Date(d.em) } : null;
  } catch { return null; }
}

async function comecarPasseio(minutos) {
  const ate = new Date(Date.now() + minutos * 60e3);
  if (db) await fs.setDoc(fs.doc(db, 'pets', PET_ID, 'config', 'passeio'), { ate, em: fs.serverTimestamp() });
  else {
    const p = { ate, em: new Date() };
    try { localStorage.setItem(CHAVE_PASSEIO, JSON.stringify(p)); } catch { /* ok */ }
    definirPasseio(p);
  }
}
async function encerrarPasseio() {
  try { Object.keys(localStorage).filter((k) => k.startsWith(CHAVE_PASSEIO + '-ok-')).forEach((k) => localStorage.removeItem(k)); } catch { /* ok */ }
  if (db) await fs.deleteDoc(fs.doc(db, 'pets', PET_ID, 'config', 'passeio'));
  else { try { localStorage.removeItem(CHAVE_PASSEIO); } catch { /* ok */ } definirPasseio(null); }
}

// O pet saiu durante um passeio que já acabou (o tempo venceu com ele fora)?
function saidaNoPasseio() {
  const fim = passeio?.ate || passeioAcabouEm;
  return !!fim && !passeioAtivo() && !!saida?.em && saida.em >= (passeio?.em || 0) && saida.em < fim;
}

// Com o passeio ligado e o pet em casa: a coleira já confirmou? (fora de casa ela fica sem internet)
function textoPasseioEmCasa(e) {
  if (!passeioAtivo()) return null;
  const ate = fmtHoraCurta(passeio.ate);
  if (e.emPasseio) return { estado: 'passeio', etiqueta: 'Pode sair', texto: `A coleira confirmou o passeio. Pode sair com ${nomePet()}: os alertas de saída estão pausados até ${ate}.` };
  if (semSinal(e)) return { etiqueta: 'Em casa', texto: `A coleira está sem sinal e não sabe do passeio. Se ${nomePet()} sair assim, o alerta dispara.` };
  if (Date.now() - passeio.em.getTime() < 90e3) return { etiqueta: 'Confirmando passeio', texto: `Esperando a coleira confirmar o passeio (até 30 s). Espere antes de sair com ${nomePet()}.` };
  return { etiqueta: 'Em casa', texto: 'A coleira ainda não confirmou o passeio. Confira se ela está no Wi-Fi. Enquanto isso, os alertas de saída continuam valendo.' };
}

// A coleira encerra o passeio quando o pet volta. O site percebe e apaga o pedido.
function cuidarFimPasseio(e, fora) {
  if (!passeioAtivo()) return;
  if (e.emPasseio) { try { localStorage.setItem(chaveConfirmou(), '1'); } catch { /* ok */ } return; }
  let confirmou = false;
  try { confirmou = localStorage.getItem(chaveConfirmou()) === '1'; } catch { /* ok */ }
  if (confirmou && !fora && !semSinal(e)) {
    try { localStorage.removeItem(chaveConfirmou()); } catch { /* ok */ }
    encerrarPasseio().then(() => mostrarAviso(`${nomePet()} voltou do passeio. Os alertas de saída estão valendo de novo.`, null, null, 6000))
      .catch(console.error);
  }
}

function renderBotaoPasseio(fora) {
  const b = $('btnPasseioModo');
  b.hidden = !!perfil.perdido;
  const ativo = passeioAtivo();
  b.classList.toggle('ativo', ativo);
  b.querySelector('span').textContent = ativo ? `Encerrar passeio (até ${fmtHoraCurta(passeio.ate)})` : 'Sair para passear';
  b.dataset.fora = fora ? '1' : '';
}
$('btnPasseioModo').addEventListener('click', async () => {
  const b = $('btnPasseioModo');
  if (passeioAtivo()) {
    if (b.dataset.fora && !confirm(`${nomePet()} ainda está fora da área segura. Ao encerrar o passeio, o alerta de saída volta a valer. Encerrar?`)) return;
    try { await encerrarPasseio(); mostrarAviso('Passeio encerrado. Os alertas de saída estão valendo de novo.', null, null, 5000); }
    catch (err) { console.error(err); mostrarAviso('Não foi possível encerrar o passeio: ' + err.message, null, null, 6000); }
    return;
  }
  abrirPasseio({ nomePet: nomePet(), aoComecar: comecarPasseio });
});
if (!db) definirPasseio(lerPasseioLocal());

function marcarSimDemo() {
  $('btnSimDemo').classList.toggle('ativo', sim.demo);
  $('btnSimDemo').querySelector('span').textContent = sim.demo ? 'Desligar a pulseira simulada' : 'Simular pulseira em modo demonstração';
}

// ============================================================ modo demonstração (exposição)
// A pulseira gravada com MODO_DEMO avisa "demo: true" no estado. O cartão manda os comandos:
// com o Firebase, grava pets/{pet}/config/demo e a pulseira lê em até 3 s;
// com a pulseira simulada (Área de testes), o próprio simulador anda a mesma rota.
let demoUltimaFase = '';
function renderDemo(e) {
  const ativo = !!e?.demo;
  $('cartaoDemo').hidden = !ativo;
  $('seloDemoMapa').hidden = !ativo;
  document.body.classList.toggle('em-demo', ativo);
  if (!ativo) return;
  const fase = e.demoFase || 'casa';
  $('demoFase').textContent = FASES_DEMO[fase] || '-';
  $('demoFase').dataset.fase = fase;
  $('cartaoDemo').querySelector('[data-demo="gps"]').hidden = sim.demo;   // a simulação não tem GPS
  $('cartaoDemo').querySelectorAll('[data-demo]').forEach((b) => b.classList.toggle('ativo',
    (b.dataset.demo === 'sair' && (fase === 'saindo' || fase === 'fora')) || (b.dataset.demo === 'voltar' && fase === 'voltando')
    || (b.dataset.demo === 'passeio' && fase === 'passeio') || (b.dataset.demo === 'gps' && fase === 'gps')));
  if (fase !== demoUltimaFase) { if (demoUltimaFase) $('demoAviso').textContent = ''; demoUltimaFase = fase; }
}

async function enviarDemo(acao) {
  const aviso = $('demoAviso');
  if (sim.demo) {
    const plano = planoDemo(areaAtual(), acao);
    if (!plano) return;
    if (plano.salto) { [sim.lat, sim.lng] = plano.salto; sim.rota = null; }
    else sim.rota = plano.pontos.length ? passosDemo([sim.lat, sim.lng], plano.pontos) : null;
    sim.demoFase = plano.fase; sim.demoFim = plano.fim;
    if (!sim.rota) sim.demoFase = plano.fim;
    aviso.textContent = '';
    ligarSimulador();
    passoSimulador(true).catch(console.error);
    return;
  }
  if (!db) { aviso.textContent = 'Sem o Firebase, use "Simular pulseira em modo demonstração" na Área de testes.'; aviso.className = 'qr-status erro'; return; }
  aviso.textContent = 'Comando enviado. A pulseira responde em até 3 segundos.'; aviso.className = 'qr-status espera';
  try {
    await fs.setDoc(fs.doc(db, 'pets', PET_ID, 'config', 'demo'), { acao, em: fs.serverTimestamp() });
  } catch (err) {
    console.error(err);
    aviso.textContent = 'Não foi possível enviar: ' + err.message; aviso.className = 'qr-status erro';
  }
}
document.querySelectorAll('#cartaoDemo [data-demo]').forEach((b) => b.addEventListener('click', () => enviarDemo(b.dataset.demo)));

function marcarPasseio(ligado) {
  $('btnPasseio').classList.toggle('ativo', ligado);
  $('btnPasseio').querySelector('span').textContent = ligado ? 'Parar fuga simulada' : 'Iniciar fuga simulada';
}

document.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', async () => {
  ligarSimulador();
  const acao = b.dataset.sim;
  if (acao === 'dentro') { sim.rota = null; sim.lat = area.lat + 0.00005; sim.lng = area.lng - 0.00015; sim.demoFase = 'casa'; }
  if (acao === 'fora') {
    sim.rota = null;
    const d = (area.raio + 40) / 111320;
    sim.lat = area.lat - d * 0.6; sim.lng = area.lng - d * 0.9;
    sim.demoFase = 'fora';
  }
  if (acao === 'demo') {
    sim.demo = !sim.demo;
    if (sim.demo) { [sim.lat, sim.lng] = casaDemo(areaAtual()); sim.rota = null; sim.demoFase = 'casa'; sim.coleiraNoPet = true; }
    marcarSimDemo();
    mostrarAviso(sim.demo ? 'Pulseira simulada em modo demonstração. Os comandos estão no Início.' : 'Modo demonstração simulado desligado.',
      sim.demo ? 'Ir para o Início' : null, sim.demo ? () => irPara('inicio', true) : null, 6000);
    if (!sim.demo && ultimoEstado) renderEstado({ ...ultimoEstado, demo: false, demoFase: '', usb: false }, false);
  }
  if (acao === 'coleira') {
    sim.coleiraNoPet = !sim.coleiraNoPet;
    await registrarAlerta(sim.coleiraNoPet ? 'coleira_colocada' : 'coleira_removida',
      sim.coleiraNoPet ? `${nomePet()} está com a coleira de novo` : `${nomePet()} está sem a coleira (coleira removida)`);
  }
  if (acao === 'passeio') { sim.rota = sim.rota ? null : rotaFuga(); }
  if (acao === 'achado') await simularAvistamento();
  if (acao === 'coracao') {
    sim.rota = null; sim.lat = area.lat + 0.00005; sim.lng = area.lng - 0.00015; sim.ultPos = [sim.lat, sim.lng];
    sim.coleiraNoPet = true; sim.parado = 3; sim.coracao = 25;
    mostrarAviso('Simulando batimento acima do normal em repouso por ~25 s', 'Ver saúde', () => irPara('saude', true), 6000);
  }
  if (acao === 'historico') await gerarHistoricoExemplo();
  if (acao === 'selos') {
    if (simularSelosRecebidos(3, true)) mostrarAviso('Três famílias agradeceram você (uma pela devolução).', 'Ver selos', () => irPara('ajustes', true), 7000);
    else mostrarAviso('Com o Firebase configurado, os selos vêm de agradecimentos reais de outros tutores.', null, null, 6000);
    return;
  }
  if (acao === 'vizinhos') {
    if (!comunidade?.membro()) { mostrarAviso('Primeiro entre na rede do bairro.', 'Abrir a rede', () => irPara('comunidade', true), 6000); return; }
    if (!comunidade.alertaAtivo()) { mostrarAviso(`Ative o modo perdido e publique o alerta de ${nomePet()} no bairro.`, 'Abrir a rede', () => irPara('comunidade', true), 6000); return; }
    if (comunidade.simularVizinhos()) mostrarAviso('Dois vizinhos começaram a procurar e um avistou o pet.', 'Ver', () => irPara('comunidade', true), 7000);
    else mostrarAviso('Com o Firebase configurado, use uma segunda conta para testar os vizinhos.', null, null, 6000);
    return;
  }
  marcarPasseio(!!sim.rota);
  passoSimulador(true).catch(console.error);
}));

// ============================================================ aparência (Configurações)
function corTema(nome) { return getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || '#2e7d57'; }
// mascote que aparece quando o pet não tem foto
function mascote() {
  const m = layout.mascote === 'auto'
    ? ({ gato: 'gato', outro: 'inicial' }[perfil.especie] || 'cao')
    : layout.mascote;
  return m === 'inicial' ? null : 'i-' + m;
}
function svgMascote() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 120 120'); svg.setAttribute('class', 'mascote');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#' + mascote());
  svg.append(u);
  return svg;
}
window.addEventListener('layout-mudou', (ev) => {
  layout = ev.detail;
  const c = corTema('--grama');
  corDaBarra(c);
  formaArea.estilo();
  formaMini.estilo();
  aplicarPerfil();
});

function preencherLayout() {
  const f = $('formLayout');
  f.querySelector(`input[name="tema"][value="${layout.tema}"]`).checked = true;
  f.querySelector(`input[name="mascote"][value="${layout.mascote}"]`).checked = true;
  ['topo', 'patas', 'titulos', 'texto', 'movimento'].forEach((k) => {
    const cx = f.querySelector(`input[name="${k}"]`);
    cx.checked = layout[k] === cx.value;
  });
  f.querySelector('.letra').textContent = (nomePet() || '?').charAt(0).toUpperCase();
}
const DESLIGADO = { topo: 'suave', patas: 'nao', titulos: 'sistema', texto: 'normal', movimento: 'normal' };
$('formLayout').addEventListener('change', async () => {
  const f = $('formLayout');
  const novo = { ...layout };
  novo.tema = f.querySelector('input[name="tema"]:checked')?.value || 'parque';
  novo.mascote = f.querySelector('input[name="mascote"]:checked')?.value || 'auto';
  ['topo', 'patas', 'titulos', 'texto', 'movimento'].forEach((k) => {
    const cx = f.querySelector(`input[name="${k}"]`);
    novo[k] = cx.checked ? cx.value : DESLIGADO[k];
  });
  aplicarLayout(novo);
  try { await salvarLayout(novo); $('dicaLayout').textContent = 'Salvo.'; $('dicaLayout').className = 'dica salvo'; }
  catch (err) { $('dicaLayout').textContent = 'Aplicado aqui, mas não foi possível salvar na conta: ' + err.message; $('dicaLayout').className = 'dica erro'; }
});
$('btnLayoutPadrao').addEventListener('click', async () => {
  aplicarLayout({ ...LAYOUT_PADRAO });
  preencherLayout();
  try { await salvarLayout(LAYOUT_PADRAO); $('dicaLayout').textContent = 'Aparência padrão de volta.'; $('dicaLayout').className = 'dica salvo'; } catch { /* aplicado aqui */ }
});

// ============================================================ dados do tutor (Configurações)
let tutor = {};
async function carregarTutor() {
  try { tutor = await lerTutor(); } catch (err) { console.error(err); tutor = {}; }
  layout = lerLayout(); preencherLayout();
  $('tutorNome').value = tutor.nome || '';
  $('perfilTel').value = telefoneBonito(tutor.telefone || perfil.telefone || '');
  $('tutorMostrarTel').checked = tutor.mostrarTelefone ?? true;
  $('linhaConta').hidden = !tutor.email;
  $('tutorEmail').textContent = tutor.email || '';
}
['tutorNome', 'perfilTel', 'tutorMostrarTel'].forEach((id) => $(id).addEventListener('input', () => {
  $('dicaTutor').className = 'dica'; $('dicaTutor').textContent = 'Alterações não salvas';
}));
$('formTutor').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const tel = $('perfilTel').value.replace(/\D/g, '');
  if (tel && tel.length < 10) {
    $('dicaTutor').className = 'dica erro'; $('dicaTutor').textContent = 'Confira o telefone: use DDD + número.';
    $('perfilTel').focus(); return;
  }
  $('btnSalvarTutor').disabled = true;
  try {
    tutor = { ...tutor, ...(await salvarTutor({ nome: $('tutorNome').value.trim(), telefone: tel, mostrarTelefone: $('tutorMostrarTel').checked })) };
    // a página do QR mostra o WhatsApp só se o tutor permitir
    await gravarPerfil({ telefone: $('tutorMostrarTel').checked ? tel : '' });
    $('dicaTutor').className = 'dica salvo';
    $('dicaTutor').textContent = $('tutorMostrarTel').checked ? 'Salvo. O WhatsApp aparece na página do QR.' : 'Salvo. O WhatsApp não aparece na página do QR.';
    aplicarPerfil();
  } catch (err) {
    console.error(err);
    $('dicaTutor').className = 'dica erro'; $('dicaTutor').textContent = 'Não foi possível salvar: ' + err.message;
  }
  $('btnSalvarTutor').disabled = false;
});
$('btnTrocarSenha').addEventListener('click', async () => {
  try { const e = await enviarTrocaSenha(); $('dicaTutor').className = 'dica salvo'; $('dicaTutor').textContent = `Enviamos um link para ${e} criar uma nova senha.`; }
  catch (err) { $('dicaTutor').className = 'dica erro'; $('dicaTutor').textContent = err.message; }
});

// ============================================================ perfil, QR e modo perdido
function aplicarPerfil() {
  const enc = encontroAtivo();
  if (meusPets.length) {
    if (!conexao) atualizarNomeLocal(PET_ID, nomePet(), perfil.especie);
    const p = meusPets.find((x) => x.id === PET_ID);
    if (p) p.nome = nomePet();
    montarTrocaPet();
    renderPassosPainel();
  }
  $('nomePet').textContent = nomePet();
  document.title = `${nomePet()} | Vitalar`;
  document.body.dataset.perdido = String(!!perfil.perdido && !enc);
  document.body.dataset.encontrado = String(!!enc);
  $('nomePetMenu').textContent = nomePet();
  $('pontoPerdido').hidden = !perfil.perdido && !enc;
  ['btnPerdido', 'btnPerdido2'].forEach((id) => {
    $(id).querySelector('span').textContent = enc ? 'Já estou com ele' : perfil.perdido ? 'Marcar como encontrado' : 'Ativar modo perdido';
    usar($(id).querySelector('use'), enc || perfil.perdido ? 'i-check' : 'i-megafone');
  });
  if (enc) {
    $('mpTitulo').textContent = `${nomePet()} foi encontrado!`;
    $('mpTexto').textContent = `${quemAchou(enc)}${enc.achador?.telefone ? ' (' + telefoneBonito(enc.achador.telefone) + ')' : ''} confirmou pelo QR às ${fmtHora(enc.criadoEm)}`
      + `${enc.lat ? ' e enviou a localização exata' : ''}. Quando buscar ${nomePet()}, toque em "Já estou com ele".`;
  } else {
    $('mpTitulo').textContent = perfil.perdido ? 'Modo pet perdido ativo' : 'Modo pet perdido desligado';
    $('mpTexto').textContent = perfil.perdido
      ? `Ativo desde ${perfil.perdidoDesde ? fmtHora(new Date(perfil.perdidoDesde)) : 'agora'}. O LED pisca sem parar e a página do QR pede ajuda.`
      : 'Se o pet sumir: o LED da coleira pisca sem parar e a página do QR pede ajuda a quem encontrar.';
  }
  if (!formSujo) preencherPerfil();
  document.querySelectorAll('[data-nome-pet]').forEach((el) => { el.textContent = nomePet(); });
  // avatar: foto do perfil ou a inicial do nome
  document.querySelectorAll('[data-avatar]').forEach((el) => {
    el.replaceChildren();
    if (perfil.foto) { const img = document.createElement('img'); img.src = perfil.foto; img.alt = ''; el.append(img); }
    else if (mascote()) el.append(svgMascote());
    else el.textContent = (nomePet() || '?').charAt(0).toUpperCase();
  });
  marcadorPet.setIcon(iconePet(document.body.dataset.estado === 'fora'));
  miniPet.setIcon(iconePet(document.body.dataset.estado === 'fora'));
  if (ultimoEstado) renderEstado(ultimoEstado, false);
  else atualizarStatus(null, false, null);
  comunidade?.atualizarPet();
}

function preencherPerfil() {
  $('perfilNome').value = perfil.nome || PET_NOME;
  $('perfilRecado').value = perfil.recado || '';
  $('perfilRaca').value = perfil.raca || '';
  $('perfilCor').value = perfil.cor || '';
  $('perfilPorte').value = perfil.porte || '';
  $('perfilCuidados').value = perfil.cuidados || '';
  const esp = document.querySelector(`#formPerfil input[name="especie"][value="${perfil.especie || 'cao'}"]`);
  if (esp) esp.checked = true;
  mostrarFoto(perfil.foto);
}
let ficha = {};
async function carregarFicha() {
  try { ficha = await lerFicha(); } catch (err) { console.error(err); ficha = {}; }
  $('fichaNascimento').value = ficha.nascimento || '';
  $('fichaPeso').value = ficha.peso ?? '';
  $('fichaSexo').value = ficha.sexo || '';
  $('fichaCastrado').checked = !!ficha.castrado;
  $('fichaMicrochip').value = ficha.microchip || '';
  $('fichaVet').value = ficha.veterinario || '';
  $('fichaVetTel').value = ficha.vetTelefone || '';
}

function mostrarFoto(url) {
  $('perfilFotoPrev').hidden = !url;
  if (url) $('perfilFotoPrev').src = url;
  document.querySelector('.foto-escolher .foto-padrao').style.display = url ? 'none' : '';
  if (mascote()) $('mascoteForm').setAttribute('href', '#' + mascote());
}

function marcarPerfilSujo() {
  formSujo = true;
  $('dicaPerfil').className = 'dica';
  $('dicaPerfil').textContent = 'Alterações não salvas';
}
['perfilNome', 'perfilRecado', 'perfilRaca', 'perfilCor', 'perfilPorte', 'perfilCuidados', 'fichaNascimento', 'fichaPeso', 'fichaSexo',
  'fichaCastrado', 'fichaMicrochip', 'fichaVet', 'fichaVetTel'].forEach((id) => $(id).addEventListener('input', marcarPerfilSujo));
document.querySelectorAll('#formPerfil input[name="especie"]').forEach((r) => r.addEventListener('change', () => {
  marcarPerfilSujo();
  if (layout.mascote === 'auto') { perfil = { ...perfil, especie: r.value }; mostrarFoto(fotoNova !== undefined ? fotoNova : perfil.foto); }
}));

$('perfilFoto').addEventListener('change', async () => {
  const arq = $('perfilFoto').files[0];
  if (!arq) return;
  try {
    fotoNova = await reduzirFoto(arq);
    mostrarFoto(fotoNova);
    marcarPerfilSujo();
  } catch (err) {
    $('dicaPerfil').textContent = err.message;
  }
  $('perfilFoto').value = '';
});

async function gravarPerfil(campos) {
  if (db) await fs.setDoc(fs.doc(db, 'perfis', PET_ID), { ...campos, atualizadoEm: fs.serverTimestamp() }, { merge: true });
  else if (!salvarPerfilLocal({ ...perfil, ...campos })) throw new Error('o navegador não deixou salvar (armazenamento cheio ou bloqueado)');
  perfil = { ...perfil, ...campos };
}

$('formPerfil').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const peso = $('fichaPeso').value === '' ? null : Number($('fichaPeso').value);
  if (peso != null && !(peso > 0 && peso < 120)) {
    $('dicaPerfil').className = 'dica erro'; $('dicaPerfil').textContent = 'Confira o peso (em kg).'; $('fichaPeso').focus(); return;
  }
  const campos = {
    nome: $('perfilNome').value.trim() || PET_NOME,
    especie: document.querySelector('#formPerfil input[name="especie"]:checked')?.value || 'cao',
    raca: $('perfilRaca').value.trim(),
    cor: $('perfilCor').value.trim(),
    porte: $('perfilPorte').value,
    cuidados: $('perfilCuidados').value.trim(),
    recado: $('perfilRecado').value.trim(),
    foto: fotoNova !== undefined ? fotoNova : perfil.foto || ''
  };
  $('btnSalvarPerfil').disabled = true;
  try {
    await gravarPerfil(campos);
    ficha = await salvarFicha({
      nascimento: $('fichaNascimento').value, peso, sexo: $('fichaSexo').value, castrado: $('fichaCastrado').checked,
      microchip: $('fichaMicrochip').value.replace(/\D/g, ''), veterinario: $('fichaVet').value.trim(), vetTelefone: $('fichaVetTel').value.replace(/\D/g, '')
    });
    formSujo = false; fotoNova = undefined;
    $('dicaPerfil').className = 'dica salvo';
    $('dicaPerfil').textContent = (db ? 'Salvo. A página do QR já mostra os novos dados.' : 'Salvo neste navegador (modo simulação).')
      + (ficha.nascimento && idade(ficha.nascimento) ? ` ${nomePet()} tem ${idade(ficha.nascimento)}.` : '');
    aplicarPerfil();
  } catch (err) {
    console.error(err);
    $('dicaPerfil').className = 'dica';
    $('dicaPerfil').textContent = 'Não foi possível salvar: ' + err.message;
  }
  $('btnSalvarPerfil').disabled = false;
});

function desenharQR() {
  const url = urlPaginaQR();
  $('qrAbrir').href = url;
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (local) {
    $('qrDica').className = 'dica qr-dica atencao';
    $('qrDica').textContent = 'Este QR aponta para o seu computador. Gere o QR pelo site publicado (GitHub Pages).';
  }
  if (typeof qrcode !== 'function') {
    $('qrDica').textContent = 'O gerador de QR não carregou. Confira a internet e recarregue a página.';
    return;
  }
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), margem = 3, px = 10, cv = $('qrCanvas'), ctx = cv.getContext('2d');
  cv.width = cv.height = (n + margem * 2) * px;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) ctx.fillRect((c + margem) * px, (r + margem) * px, px, px);
  }
  $('qrBaixar').href = cv.toDataURL('image/png');
  $('qrBaixar').download = `qr-coleira-${PET_ID}.png`;
}

// enc: o encontro que levou o pet de volta (para registrar quem encontrou)
async function definirPerdido(valor, enc = null) {
  const campos = { perdido: valor, perdidoDesde: valor ? new Date() : null, encontrado: null };
  if (db) {
    await fs.setDoc(fs.doc(db, 'perfis', PET_ID), { perdido: valor, perdidoDesde: valor ? fs.serverTimestamp() : null, encontrado: null }, { merge: true });
    perfil = { ...perfil, ...campos };
  } else {
    await gravarPerfil(campos);
  }
  aplicarPerfil();
  if (valor && passeio) await encerrarPasseio().catch(console.error);   // perdido cancela o passeio
  const pos = enc?.lat ? enc : ultimoEstado?.lat ? ultimoEstado : null;
  await registrarAlerta(valor ? 'modo_perdido' : 'pet_encontrado',
    valor ? `Modo pet perdido ativado para ${nomePet()}`
      : enc ? `${nomePet()} foi encontrado por ${quemAchou(enc)} e já está com você. Modo perdido desativado`
        : `${nomePet()} foi encontrado. Modo perdido desativado`, pos);
  sincronizarAlertaBairro?.(valor);
}

async function ativarPerdido() {
  try {
    await definirPerdido(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    mostrarAviso('Modo pet perdido ativado', 'Desfazer', () => definirPerdido(false).catch(falhaPerdido));
  } catch (err) { falhaPerdido(err); }
}

// O tutor está com o pet: encerra os encontros abertos, desliga o modo perdido e some com os avisos.
async function marcarEncontrado() {
  try {
    reconhecido = { fora: true, coleira: true };   // o tutor está com o pet: não insistir no aviso
    if (timerSim) { sim.rota = null; sim.lat = area.lat + 0.00005; sim.lng = area.lng - 0.00015; sim.coleiraNoPet = true; marcarPasseio(false); }
    const abertos = encontros.filter((x) => x.status !== 'resolvido');
    const estavaPerdido = !!perfil.perdido;
    for (const enc of abertos) {
      await atualizarEncontro(enc.id, { status: 'resolvido' });
      await responder(enc.id, 'tutor', `Já estou com ${nomePet()}. Muito obrigado pela ajuda!`);
    }
    if (estavaPerdido || perfil.encontrado) await definirPerdido(false, abertos[0]);
    else { aplicarPerfil(); }
    if (abertos.length) {
      mostrarAviso(`${nomePet()} marcado como encontrado. Que tal agradecer quem ajudou?`, 'Agradecer', () => irPara('perdido', true), 8000);
    } else {
      mostrarAviso(`${nomePet()} marcado como encontrado.`, estavaPerdido ? 'Desfazer' : null,
        estavaPerdido ? () => definirPerdido(true).catch(falhaPerdido) : null);
    }
  } catch (err) { falhaPerdido(err); }
}
function falhaPerdido(err) { console.error(err); mostrarAviso('Não foi possível mudar o modo perdido: ' + err.message, null, null, 6000); }

function alternarPerdido() {
  if (perfil.perdido || encontroAtivo()) return marcarEncontrado();
  const d = $('dlgPerdido');
  if (typeof d.showModal === 'function') d.showModal(); else ativarPerdido();
}
$('btnPerdido').addEventListener('click', alternarPerdido);
$('btnPerdido2').addEventListener('click', alternarPerdido);
$('dlgPerdido').addEventListener('close', () => { if ($('dlgPerdido').returnValue === 'ativar') ativarPerdido(); });
$('btnEncontradoBanner').addEventListener('click', marcarEncontrado);

// modo simulação: a página do QR aberta em outra aba do mesmo navegador conversa por aqui
window.addEventListener('storage', (ev) => {
  if (db) return;
  if (ev.key === CHAVE_AVISTAMENTOS) renderAlertasLocais();
  if (ev.key === CHAVE_PERFIL) { perfil = perfilLocal(); aplicarPerfil(); }
});

// ============================================================ saúde e atividade
const vazioDia = (data) => ({ data, minutosAtivos: 0, distanciaM: 0, bpmRepousoSoma: 0, bpmRepousoN: 0 });
function diaDeHoje(criar = false) {
  const hoje = dataLocal();
  if (!diasSaude[hoje] && criar) diasSaude[hoje] = vazioDia(hoje);
  return diasSaude[hoje] || vazioDia(hoje);
}
const numero = (v) => (v == null || v === '' ? 0 : +v);
function normalizarDia(x) {
  return {
    data: x.data, minutosAtivos: numero(x.minutosAtivos), distanciaM: numero(x.distanciaM),
    bpmRepousoSoma: numero(x.bpmRepousoSoma), bpmRepousoN: numero(x.bpmRepousoN)
  };
}

function carregarSaudeLocal() {
  try { diasSaude = JSON.parse(localStorage.getItem(CHAVE_SAUDE)) || {}; } catch { diasSaude = {}; }
  if (!Object.keys(diasSaude).length) {
    historicoExemplo().forEach((d) => { diasSaude[d.data] = d; });
    const h = vazioDia(dataLocal());
    Object.assign(h, { minutosAtivos: 18, distanciaM: 820, bpmRepousoSoma: 88 * 25, bpmRepousoN: 25 });
    diasSaude[h.data] = h;
  }
}

async function gerarHistoricoExemplo() {
  const lista = historicoExemplo();
  if (db) {
    await Promise.all(lista.map((d) => fs.setDoc(fs.doc(db, 'pets', PET_ID, 'saude', d.data), { pet: PET_ID, ...d, exemplo: true })));
  } else {
    lista.forEach((d) => { diasSaude[d.data] = d; });
    try { localStorage.setItem(CHAVE_SAUDE, JSON.stringify(diasSaude)); } catch { /* ok */ }
    renderSaude();
  }
  mostrarAviso('Histórico de exemplo dos últimos 13 dias criado', 'Ver saúde', () => irPara('saude', true), 6000);
}

const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`);
const CHIP = { aprendendo: 'Aprendendo', 'sem-dados': 'Sem repouso hoje', normal: 'Normal dele', alto: 'Acima do normal', baixo: 'Abaixo do normal' };
const ICONE_PERCEBIDO = { bom: 'i-check', aviso: 'i-sino', alerta: 'i-coracao', info: 'i-pata' };
let ultimoRenderSaude = 0;

function renderSaude() {
  ultimoRenderSaude = Date.now();
  const hoje = diaDeHoje();
  const an = analisar({ dias: Object.values(diasSaude), hoje, estado: ultimoEstado, nome: nomePet() });
  analiseSaude = an;
  const problema = an.statusBpm === 'alto' || an.statusBpm === 'baixo';

  // batimento em repouso x faixa normal
  $('cartaoSaudeBpm').className = 'cartao saude-bpm ' + an.statusBpm;
  $('sChip').className = 'chip ' + an.statusBpm;
  $('sChip').textContent = CHIP[an.statusBpm];
  $('sRepouso').textContent = an.referencia != null ? Math.round(an.referencia) : '--';
  $('sRepousoRotulo').textContent = an.agora ? 'bpm em repouso (última sincronização)' : an.repousoHoje ? 'bpm em repouso hoje' : 'bpm';
  const media = an.media || 90, lim = an.limite || 18;
  const lo = media - lim * 2, hi = media + lim * 2, pos = (v) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  $('sFaixaNormal').style.left = (an.faixa ? pos(an.faixa[0]) : 25) + '%';
  $('sFaixaNormal').style.width = (an.faixa ? pos(an.faixa[1]) - pos(an.faixa[0]) : 50) + '%';
  $('sFaixaMarca').hidden = an.referencia == null;
  if (an.referencia != null) $('sFaixaMarca').style.left = pos(an.referencia) + '%';
  $('sFaixaMin').textContent = an.faixa && !an.aprendendo ? an.faixa[0] : '';
  $('sFaixaMax').textContent = an.faixa && !an.aprendendo ? an.faixa[1] : '';
  $('sFaixaTexto').textContent = an.aprendendo ? 'normal ainda em aprendizado' : `normal de ${nomePet()}`;
  $('sBase').textContent = an.aprendendo
    ? `Aprendendo: ${an.nDias || 0} de 3 dias com repouso suficiente.`
    : `Normal aprendido ${an.fonte === 'coleira' ? 'pela coleira' : 'pelo histórico'} em ${an.nDias} dias: cerca de ${Math.round(an.media)} bpm em repouso.`;

  // atividade de hoje
  const pct = an.pctHoje;
  $('sMinHoje').textContent = hoje.minutosAtivos || 0;
  $('sDistHoje').textContent = fmtDist(hoje.distanciaM || 0);
  $('sNormalAtiv').textContent = an.normalMin ? `${Math.round(an.normalMin)} min, ${fmtDist(an.normalDist || 0)}` : 'ainda sem histórico';
  $('sPctHoje').textContent = pct != null ? `${Math.round(pct * 100)}%` : '-';
  $('sAnel').setAttribute('stroke-dasharray', `${Math.min(1, pct || 0) * 100} 100`);
  $('sAnel').classList.toggle('completo', (pct || 0) >= 1);

  // o que a coleira percebeu
  $('sInsights').replaceChildren(...an.insights.map((it, i) => {
    const li = document.createElement('li'); li.className = it.tipo; li.style.animationDelay = i * 50 + 'ms';
    const ic = document.createElement('span'); ic.append(iconeSvg(ICONE_PERCEBIDO[it.tipo] || 'i-pata'));
    const p = document.createElement('p'); p.textContent = it.texto;
    li.append(ic, p); return li;
  }));

  // Início e menu
  $('bpmNormal').textContent = ultimoEstado?.bpmSimulado ? 'Valor fictício: sensor em troca'
    : problema ? `Repouso ${an.statusBpm === 'alto' ? 'acima' : 'abaixo'} do normal dele`
    : an.aprendendo ? 'Aprendendo o normal dele' : `Normal dele em repouso: ${an.faixa[0]}–${an.faixa[1]} bpm`;
  $('bpmNormal').classList.toggle('alerta', problema);
  $('pontoSaude').hidden = !problema;

  desenharGraficosSaude();
}

function desenharGraficosSaude() {
  if (!analiseSaude) return;
  const hoje = diaDeHoje();
  const dias = Object.values(diasSaude).filter((d) => d.data < hoje.data).sort((a, b) => (a.data < b.data ? -1 : 1));
  graficoRepouso($('gRepouso').querySelector('svg'), dias, hoje, analiseSaude);
  graficoAtividade($('gAtividade').querySelector('svg'), dias, hoje, analiseSaude);
}
const roSaude = new ResizeObserver(() => desenharGraficosSaude());
roSaude.observe($('gRepouso'));
roSaude.observe($('gAtividade'));

// ============================================================ banner: "Entendi" e atalho para o modo perdido
$('btnEntendi').addEventListener('click', () => {
  const p = $('banner').dataset.problema;
  if (p) reconhecido[p] = true;
  if (ultimoEstado) renderEstado(ultimoEstado, false); else $('banner').hidden = true;
});
$('btnPerdidoBanner').addEventListener('click', () => alternarPerdido());

// ============================================================ encontros pelo QR
const fmtTempo = (d) => (d ? `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${fmtHora(d)}` : '-');
function el(tag, cls, texto) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto != null) e.textContent = texto;
  return e;
}
function botaoLink(texto, href, icone, cls = 'pilula leve') {
  const a = el('a', cls); a.href = href; a.target = '_blank'; a.rel = 'noopener';
  if (icone) a.append(iconeSvg(icone));
  a.append(document.createTextNode(texto));
  return a;
}

const encontrosVistos = new Set();
function cartaoEncontro(enc, compacto) {
  const c = el('article', 'encontro ' + enc.status + (encontrosVistos.has(enc.id) ? '' : ' chegou'));
  c.dataset.id = enc.id;

  const topo = el('div', 'encontro-topo');
  const tit = el('div');
  tit.append(el('strong', null, enc.status === 'resolvido' ? `${nomePet()} foi recuperado` : `Alguém encontrou ${nomePet()}!`),
    el('small', null, `Aviso enviado pelo QR em ${fmtTempo(enc.criadoEm)}`));
  topo.append(tit, el('span', 'encontro-status ' + enc.status, STATUS[enc.status] || STATUS.aberto));
  c.append(topo);

  const corpo = el('div', 'encontro-corpo');
  if (fotoSegura(enc.foto)) { const img = el('img', 'encontro-foto'); img.src = fotoSegura(enc.foto); img.alt = `Foto enviada por quem encontrou ${nomePet()}`; corpo.append(img); }
  const info = el('div', 'encontro-info');
  const chips = el('div', 'encontro-chips');
  if (enc.estadoPet) chips.append(el('span', 'chip ' + (enc.estadoPet === 'machucado' ? 'alto' : ''), ESTADO_PET[enc.estadoPet] || enc.estadoPet));
  if (enc.ondeFica) chips.append(el('span', 'chip', ONDE_FICA[enc.ondeFica] || enc.ondeFica));
  info.append(chips);

  // localização exata do celular de quem encontrou
  const local = el('p', 'encontro-local');
  if (enc.lat && enc.lng) {
    local.append(iconeSvg('i-mapa'), document.createTextNode(
      `Localização exata enviada ${enc.mapaEm ? 'às ' + fmtHora(enc.mapaEm) : ''}${enc.precisao ? `, precisão de ~${enc.precisao} m` : ''}`));
  } else {
    local.append(document.createTextNode('Quem encontrou não compartilhou a localização.'));
  }
  info.append(local);

  const quem = el('p', 'encontro-quem');
  const nome = enc.achador?.nome || 'Pessoa que encontrou';
  quem.append(el('b', null, nome));
  if (enc.achador?.telefone) quem.append(document.createTextNode(', ' + telefoneBonito(enc.achador.telefone)));
  const autor = autorEncontro(enc);
  if (autor && selosAchadores[autor]?.principal) quem.insertAdjacentHTML('beforeend', seloChip(selosAchadores[autor]));
  info.append(quem);
  corpo.append(info);
  c.append(corpo);
  if (enc.status === 'resolvido' && autor) c.append(blocoReconhecer(enc, nome, autor));

  const acoes = el('div', 'encontro-acoes');
  if (enc.lat && enc.lng) {
    const ver = el('button', 'pilula'); ver.type = 'button';
    ver.append(iconeSvg('i-mapa'), document.createTextNode('Ver no mapa'));
    ver.addEventListener('click', () => { irPara('mapa', true); setTimeout(() => map.flyTo([enc.lat, enc.lng], 18), 150); });
    acoes.append(ver, botaoLink('Traçar rota até lá', linkRota(enc.lat, enc.lng), 'i-corre', 'pilula primario'));
  }
  const tel = telefoneWhatsApp(enc.achador?.telefone);
  if (tel.length >= 12) {
    acoes.append(botaoLink('WhatsApp', `https://wa.me/${tel}?text=${encodeURIComponent(`Olá! Sou o tutor de ${nomePet()}. Obrigado por avisar!`)}`, 'i-zap'));
    acoes.append(botaoLink('Ligar', `tel:+${tel}`, null));
  }
  c.append(acoes);

  if (compacto && enc.status === 'resolvido') return c;

  // conversa com quem encontrou (aparece na página do QR, no celular da pessoa)
  const conversa = el('ul', 'encontro-conversa');
  const msgs = [...(enc.mensagem ? [{ de: 'achador', texto: enc.mensagem, em: enc.criadoEm }] : []), ...enc.respostas];
  msgs.forEach((m) => {
    const li = el('li', m.de === 'tutor' ? 'tutor' : 'achador');
    li.append(el('strong', null, m.de === 'tutor' ? 'Você' : nome), el('span', null, m.texto), el('time', null, m.em ? fmtHora(m.em) : ''));
    conversa.append(li);
  });
  if (msgs.length) c.append(conversa);

  if (enc.status !== 'resolvido') {
    const rapidas = el('div', 'encontro-rapidas');
    [['Estou a caminho!', 'a_caminho'], ['Pode ficar com ele mais um pouco?', null], ['Muito obrigado!', null]].forEach(([t, st]) => {
      const b = el('button', 'pilula leve', t); b.type = 'button';
      b.addEventListener('click', () => enviarResposta(enc.id, t, st));
      rapidas.append(b);
    });
    c.append(rapidas);

    const form = el('form', 'encontro-responder');
    const inp = el('input'); inp.maxLength = 400; inp.placeholder = 'Responder a quem encontrou...';
    inp.setAttribute('aria-label', 'Resposta para quem encontrou o pet'); inp.dataset.resposta = enc.id;
    const env = el('button'); env.type = 'submit'; env.setAttribute('aria-label', 'Enviar resposta'); env.append(iconeSvg('i-enviar'));
    form.append(inp, env);
    form.addEventListener('submit', (ev) => { ev.preventDefault(); if (inp.value.trim()) enviarResposta(enc.id, inp.value.trim()); });
    c.append(form);

    const ok = el('button', 'pilula ok-btn'); ok.type = 'button';
    ok.append(iconeSvg('i-check'), document.createTextNode(`${nomePet()} está comigo: encerrar`));
    ok.addEventListener('click', () => petRecuperado(enc.id));
    c.append(ok);
  }
  return c;
}

async function enviarResposta(id, texto, novoStatus) {
  try {
    await responder(id, 'tutor', texto);
    if (novoStatus) await atualizarEncontro(id, { status: novoStatus });
  } catch (err) { mostrarAviso('Não foi possível responder: ' + err.message, null, null, 5000); }
}

function petRecuperado() { return marcarEncontrado(); }

// ============================================================ selos de boa ação
// O tutor agradece quem achou o pet; as regras do Firestore conferem que a pessoa é a autora do encontro.
const autorEncontro = (enc) => enc.autor || (db ? null : ACHADOR_SIMULACAO);
const selosAchadores = {};            // uid -> resumo dos selos (de quem avisou pelo QR)
let reconhecimentosDados = new Map(); // id -> tipo ('devolveu' | 'ajudou') que este tutor já deu
let pedidosSelos = new Set();

async function carregarReconhecimentosDados() {
  try { reconhecimentosDados = new Map((await reconhecimentosQueDei(PET_ID)).map((r) => [r.id, r.tipo])); }
  catch (err) { console.error('selos', err); }
  renderEncontros();
}
function pedirSelosAchadores() {
  const uids = [...new Set(encontros.map(autorEncontro).filter(Boolean))].filter((u) => !pedidosSelos.has(u));
  if (!uids.length) return;
  uids.forEach((u) => pedidosSelos.add(u));
  selosDe(uids).then((r) => { Object.assign(selosAchadores, r); renderEncontros(); }).catch((err) => console.error('selos', err));
}

function blocoReconhecer(enc, nome, autor) {
  const caixa = el('div', 'reconhecer');
  const id = idReconhecimento(PET_ID, 'encontro', enc.id), dado = reconhecimentosDados.get(id);
  if (dado) {
    const linha = el('div', 'bz-linha');
    const ok = el('span', 'bz-agradecido');
    ok.append(iconeSvg('i-check'), document.createTextNode(dado === 'devolveu'
      ? `Você agradeceu: ${nome} devolveu ${nomePet()}`
      : `Você agradeceu: ${nome} ajudou`));
    const desfazer = el('button', 'link-botao', 'Desfazer'); desfazer.type = 'button';
    desfazer.addEventListener('click', async () => {
      try { await retirarReconhecimento(id, autor); reconhecimentosDados.delete(id); delete selosAchadores[autor]; pedidosSelos.delete(autor); }
      catch (err) { mostrarAviso('Não foi possível desfazer: ' + err.message, null, null, 6000); }
      pedirSelosAchadores(); renderEncontros();
    });
    linha.append(ok, desfazer);
    caixa.append(linha);
    return caixa;
  }
  caixa.append(el('p', null, `Agradeça ${nome}. O agradecimento vira um selo de boa ação que os vizinhos veem na plataforma.`));
  const linha = el('div', 'bz-linha');
  const opcao = (tipo, texto, icone) => {
    const b = el('button', 'pilula ' + (tipo === 'devolveu' ? 'primario' : 'leve')); b.type = 'button';
    b.append(iconeSvg(icone), document.createTextNode(texto));
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await reconhecer({ pet: PET_ID, origem: 'encontro', origemId: enc.id, para: autor, tipo });
        reconhecimentosDados.set(id, tipo);
        delete selosAchadores[autor]; pedidosSelos.delete(autor);
        mostrarAviso(tipo === 'devolveu' ? `${nome} ganhou o selo Anjo dos Pets. Obrigado por agradecer!` : `Agradecimento enviado para ${nome}.`, null, null, 5000);
      } catch (err) { console.error(err); mostrarAviso('Não foi possível agradecer: ' + err.message, null, null, 6000); b.disabled = false; }
      pedirSelosAchadores(); renderEncontros();
    });
    return b;
  };
  linha.append(opcao('devolveu', `Devolveu ${nomePet()}`, 'i-selo-anjo'), opcao('ajudou', 'Ajudou a encontrar', 'i-coracao'));
  caixa.append(linha);
  return caixa;
}

// cartão "Seus selos" (Configurações): o que a própria pessoa ganhou ajudando outros pets
let selosVistos = null;
async function renderMeusSelos() {
  const uid = meuUidSelos();
  if (!uid) return;
  let lista = [];
  try { lista = (await reconhecimentosDe([uid]))[uid] || []; } catch (err) { console.error('selos', err); }
  const info = calcularSelos(lista);
  const novos = selosVistos ? info.conquistados.filter((x) => !selosVistos.includes(x)) : [];
  selosVistos = info.conquistados;
  $('listaSelos').innerHTML = SELOS.map((s) => seloMedalha(s, info.tem[s.id],
    info.tem[s.id] ? s.criterio : s.comoGanhar)).join('');
  novos.forEach((id) => $('listaSelos').querySelector('.selo-' + id)?.classList.add('chegou'));
  const p = $('progressoSelos');
  if (!info.ajudas) {
    p.innerHTML = 'Você ainda não recebeu agradecimentos. Entre na <a href="#comunidade" data-ir="comunidade">rede do bairro</a> para ajudar quando um pet sumir perto de você.';
  } else {
    const prox = info.proximo;
    const pct = prox ? Math.round((info.familias / prox.selo.meta) * 100) : 100;
    p.innerHTML = `${info.ajudas} ${info.ajudas === 1 ? 'agradecimento' : 'agradecimentos'} de ${info.familias} ${info.familias === 1 ? 'família' : 'famílias'}.`
      + (info.principal ? ` Os vizinhos veem você como <b>${info.principal.nome}</b>.` : '')
      + (prox ? `<br>Próximo selo: ${prox.selo.nome} (falta${prox.falta === 1 ? '' : 'm'} ${prox.falta} ${prox.falta === 1 ? 'família' : 'famílias'}).<div class="selo-barra"><span style="width:${pct}%"></span></div>` : '<br>Você tem todos os selos. Obrigado!');
  }
  p.querySelector('[data-ir]')?.addEventListener('click', (ev) => { ev.preventDefault(); irPara('comunidade', true); });
  novos.forEach((id) => mostrarAviso(`Você ganhou o selo ${SELOS.find((s) => s.id === id).nome}!`, 'Ver', () => irPara('ajustes', true), 6000));
}
aoMudarSelos(() => { pedidosSelos = new Set(); Object.keys(selosAchadores).forEach((k) => delete selosAchadores[k]); carregarReconhecimentosDados(); pedirSelosAchadores(); renderMeusSelos(); });

function renderEncontros() {
  pedirSelosAchadores();
  // guarda o que o tutor estava digitando para não perder ao atualizar
  const rascunhos = {};
  document.querySelectorAll('input[data-resposta]').forEach((i) => { if (i.value) rascunhos[i.dataset.resposta] = i.value; });
  const foco = document.activeElement?.dataset?.resposta;

  const abertos = encontros.filter((e) => e.status !== 'resolvido');
  $('encontrosInicio').hidden = !abertos.length;
  $('listaEncontrosInicio').replaceChildren(...abertos.slice(0, 2).map((e) => cartaoEncontro(e, false)));
  $('listaEncontros').replaceChildren(...(encontros.length
    ? encontros.slice(0, 10).map((e) => cartaoEncontro(e, true))
    : [el('p', 'dica', 'Nenhum encontro registrado. Quando alguém escanear o QR e avisar, aparece aqui com o ponto exato no mapa.')]));

  document.querySelectorAll('input[data-resposta]').forEach((i) => {
    if (rascunhos[i.dataset.resposta]) i.value = rascunhos[i.dataset.resposta];
    if (foco && i.dataset.resposta === foco && !document.activeElement?.dataset?.resposta) i.focus();
  });
  encontros.forEach((e) => encontrosVistos.add(e.id));
  desenharEncontrosNoMapa();
  aplicarPerfil();           // o status do pet muda para "Pet encontrado" (ou volta) junto com os encontros
}

// pins azuis: o ponto exato de onde a pessoa avisou pelo QR
function desenharEncontrosNoMapa() {
  camadaAchados.clearLayers();
  encontros.filter((e) => e.lat && e.lng).slice(0, 15).forEach((enc) => {
    const pop = el('div', 'pop-encontro');
    pop.append(el('b', null, enc.status === 'resolvido' ? 'Encontro encerrado' : `Alguém encontrou ${nomePet()}`),
      el('div', null, fmtTempo(enc.criadoEm)),
      el('div', null, [ESTADO_PET[enc.estadoPet], ONDE_FICA[enc.ondeFica]].filter(Boolean).join('. ')));
    if (enc.precisao) pop.append(el('div', null, `Precisão de ~${enc.precisao} m`));
    const rota = el('a', null, 'Traçar rota até lá'); rota.href = linkRota(enc.lat, enc.lng); rota.target = '_blank'; rota.rel = 'noopener';
    pop.append(rota);
    L.marker([enc.lat, enc.lng], {
      zIndexOffset: 900, opacity: enc.status === 'resolvido' ? 0.55 : 1,
      icon: L.divIcon({ className: '', html: `<div class="mk-achado ${enc.status !== 'resolvido' ? 'novo' : ''}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -9] })
    }).bindPopup(pop).addTo(camadaAchados);
    if (enc.precisao && enc.status !== 'resolvido') {
      L.circle([enc.lat, enc.lng], { radius: enc.precisao, color: '#1d5a96', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(camadaAchados);
    }
  });
}

// ============================================================ conta e vínculo da coleira
function mostrarConta(email) {
  $('contaLateral').hidden = false;
  $('contaEmail').textContent = email;
  renderConta();
}
$('btnSair').addEventListener('click', () => sair());
$('btnSair2').addEventListener('click', () => sair());

// Cartão "Conta e privacidade" (Configurações): quem está logado, e-mail confirmado, termos aceitos.
async function renderConta() {
  let d = null;
  try { d = await dadosConta(); } catch (err) { console.error('conta', err); }
  $('cartaoConta').hidden = !d;
  if (!d) return;
  $('contaNome').textContent = d.convidado ? 'Convidado (modo de teste, sem conta)' : (d.nome || '-') + (d.simulado ? ' (modo de teste)' : '');
  $('contaEmail2').textContent = d.email || '-';
  const v = $('contaVerificado');
  v.hidden = !d.email || d.simulado;
  v.textContent = d.emailVerified ? 'confirmado' : 'não confirmado';
  v.className = 'etiqueta-mini ' + (d.emailVerified ? 'ok' : 'atencao');
  $('contaTermos').textContent = d.termos
    ? `versão de ${d.termos.split('-').reverse().join('/')}` + (d.aceitouEm ? `, aceita em ${d.aceitouEm.toLocaleDateString('pt-BR')}` : '')
    : '-';
  $('btnReenviarEmail').hidden = d.simulado || !d.email || d.emailVerified;
  $('btnNovaSenha').hidden = d.simulado || !d.email;
  if (!d.simulado && d.email && !d.emailVerified && !sessionStorage.getItem('vitalar-aviso-email')) {
    sessionStorage.setItem('vitalar-aviso-email', '1');
    mostrarAviso('Confirme o seu e-mail: enviamos um link quando você criou a conta.', 'Ver', () => irPara('ajustes', true), 8000);
  }
}
async function acaoConta(botao, fazer, ok) {
  botao.disabled = true;
  try { await fazer(); $('contaAviso').textContent = ok; $('contaAviso').className = 'qr-status ok'; }
  catch (err) { console.error(err); $('contaAviso').textContent = 'Não foi possível: ' + err.message; $('contaAviso').className = 'qr-status erro'; }
  finally { botao.disabled = false; }
}
$('btnReenviarEmail').addEventListener('click', (ev) => acaoConta(ev.currentTarget, reenviarVerificacao,
  'Enviamos de novo o link de confirmação. Confira também o spam.'));
$('btnNovaSenha').addEventListener('click', (ev) => acaoConta(ev.currentTarget, pedirNovaSenha,
  'Enviamos para o seu e-mail um link para criar uma nova senha.'));

function mostrarVinculo(uid) {
  $('cartaoVincular').hidden = false;
  $('uidColeira').value = uid || '';
  $('statusVincular').textContent = uid ? 'Coleira vinculada. Só ela (e você) gravam os dados do pet.' : 'Nenhuma coleira vinculada ainda.';
  $('statusVincular').className = 'qr-status ' + (uid ? 'ok' : '');
}
$('formVincular').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const uid = $('uidColeira').value.trim();
  if (uid && !/^[A-Za-z0-9]{20,128}$/.test(uid)) {
    $('statusVincular').textContent = 'Esse UID não parece certo. Copie a linha "UID DA COLEIRA" do Monitor Serial.';
    $('statusVincular').className = 'qr-status erro';
    return;
  }
  try {
    await fs.updateDoc(fs.doc(db, 'acesso', PET_ID), { coleira: uid || null });
    mostrarVinculo(uid);
  } catch (err) {
    $('statusVincular').textContent = 'Não foi possível vincular: ' + err.message;
    $('statusVincular').className = 'qr-status erro';
  }
});

// ============================================================ pets, coleira e primeiros passos

async function iniciarPetsSimulacao() {
  meusPets = await listarMeusPets(null);
  if (!meusPets.some((p) => p.id === PET_ID)) { trocarPet(meusPets[0].id); return; }
  const cod = coleiraLocal(PET_ID);
  pareamento = { codigo: cod, pendente: false, pareada: !!cod };
  areaSalva = !!carregarAreaLocal() && !!lerLocal(CHAVE_AREA);
  montarTrocaPet();
  atualizarColeira();
}

function montarTrocaPet() {
  const sel = $('trocaPet');
  sel.replaceChildren(...meusPets.map((p) => new Option(p.id === PET_ID ? `${nomePet()} (este)` : p.nome, p.id, false, p.id === PET_ID)),
    new Option('+ Adicionar outro pet', '__novo'));
  $('grupoTrocaPet').hidden = meusPets.length < 2;
  const onde = conexao ? 'nesta conta' : 'neste navegador';
  $('textoPets').textContent = meusPets.length === 1
    ? `Você tem 1 pet ${onde}: ${nomePet()}.`
    : `Você tem ${meusPets.length} pets ${onde}: ${meusPets.map((p) => (p.id === PET_ID ? nomePet() : p.nome)).join(', ')}. Para trocar, use a lista abaixo do nome do pet, no menu lateral.`;
}
$('trocaPet').addEventListener('change', async (ev) => {
  const v = ev.target.value;
  if (v === '__novo') { ev.target.value = PET_ID; return novoPet(); }
  if (v !== PET_ID) trocarPet(v);
});
async function novoPet() {
  const id = await abrirCadastroPet({ c: conexao });
  if (id) trocarPet(id);
}
$('btnNovoPet').addEventListener('click', novoPet);

// "último sinal" sem segundos (a lista de passos não precisa redesenhar a cada envio)
function sinalHa(d) {
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  return s < 60 ? 'agora há pouco' : s < 3600 ? `há ${Math.round(s / 60)} min` : `às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}
const coleiraOnline = () => pareamento.pareada && !!ultimoEstado?.atualizadoEm && !semSinal(ultimoEstado);

function atualizarColeira() {
  const online = coleiraOnline();
  $('textoColeira').textContent = pareamento.pareada
    ? (online ? `Coleira pareada e conectada${pareamento.codigo ? ` (código ${pareamento.codigo})` : ''}.`
      : `Coleira pareada${pareamento.codigo ? ` (código ${pareamento.codigo})` : ''}, mas sem sinal agora. Confira o Wi-Fi dela.`)
    : pareamento.pendente ? `Código ${pareamento.codigo} guardado. Falta a coleira se conectar ao Wi-Fi para terminar o pareamento.`
    : 'Nenhuma coleira pareada com este pet.';
  $('btnDesparear').hidden = !pareamento.pareada && !pareamento.pendente;
  $('btnParear').hidden = pareamento.pareada;
  if (janelaWifi && online) janelaWifi.atualizar(`Coleira conectada! Último sinal ${sinalHa(ultimoEstado.atualizadoEm)}.`, true);
  renderPassosPainel();
}

function abrirParearPainel() {
  abrirParear({
    c: conexao, pet: PET_ID, nomePet: nomePet(),
    aoParear: (r) => {
      pareamento = { codigo: r.codigo, pendente: r.estado !== 'pareada', pareada: r.estado === 'pareada' || pareamento.pareada };
      if (!conexao) mostrarAviso('Simulação: a coleira de teste já está "conectada".', null, null, 4000);
      atualizarColeira();
    }
  });
}
function abrirWifiPainel() {
  janelaWifi = abrirWifi({ codigo: pareamento.codigo });
  janelaWifi.dialogo.addEventListener('close', () => { janelaWifi = null; });
  if (!pareamento.pareada && !pareamento.pendente) janelaWifi.atualizar('Dica: digite o código da coleira em "Parear coleira" antes ou depois deste passo.', false);
  atualizarColeira();
}
$('btnParear').addEventListener('click', abrirParearPainel);
$('btnWifi').addEventListener('click', abrirWifiPainel);
$('btnDesparear').addEventListener('click', async () => {
  if (!confirm(`Desfazer o pareamento da coleira com ${nomePet()}? Ela para de enviar dados até ser pareada de novo.`)) return;
  try {
    await desparear(conexao, PET_ID);
    pareamento = { codigo: null, pendente: false, pareada: false };
    mostrarVinculo(null);
    atualizarColeira();
    mostrarAviso('Pareamento desfeito.', null, null, 4000);
  } catch (err) { mostrarAviso('Não foi possível desfazer: ' + err.message, null, null, 6000); }
});
$('btnMostrarPassos').addEventListener('click', () => { gravarLocal(CHAVE_PASSOS_FORA, null); renderPassosPainel(true); irPara('inicio', true); });

// Imprime o QR em dois tamanhos: 22 mm (tampa da coleira) e um cartão maior
function imprimirQR() {
  const cv = $('qrCanvas');
  if (!cv.width || typeof qrcode !== 'function') { mostrarAviso('O QR ainda não foi gerado. Confira a internet e recarregue.', null, null, 5000); return; }
  const img = cv.toDataURL('image/png'), nome = nomePet().replace(/[<>&"]/g, '');
  const w = window.open('', '_blank', 'width=720,height=900');
  if (!w) { mostrarAviso('O navegador bloqueou a janela de impressão. Use "Baixar QR code".', null, null, 6000); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>QR de ${nome}</title>
    <style>body{font:14px system-ui,sans-serif;color:#22302a;margin:24px}h1{font-size:18px;margin:0 0 4px}
    .linha{display:flex;gap:40px;align-items:flex-start;margin-top:24px}.peq img{width:22mm;height:22mm}
    .cartao{border:1px dashed #999;border-radius:12px;padding:16px;width:70mm;text-align:center}.cartao img{width:45mm;height:45mm}
    small{color:#5f6e67}@media print{.nao{display:none}}</style>
    <h1>QR da coleira de ${nome}</h1><p class="nao">Imprima em tamanho real (100%, sem "ajustar à página").</p>
    <div class="linha"><div class="peq"><img src="${img}" alt=""><br><small>22 × 22 mm: tampa da coleira</small></div>
    <div class="cartao"><b>Encontrou ${nome}?</b><br><img src="${img}" alt=""><br>Aponte a câmera do celular para avisar o tutor.<br><small>Vitalar</small></div></div>
    <script>onload=()=>setTimeout(()=>print(),300)<\/script>`);
  w.document.close();
  gravarLocal(CHAVE_QR_FEITO, '1');
  renderPassosPainel();
}

let assinaturaPassos = '';
function renderPassosPainel(forcar = false) {
  const el = $('cartaoPassos');
  if (!el) return;
  const online = coleiraOnline(), qrFeito = !!lerLocal(CHAVE_QR_FEITO);
  const especie = ESPECIES[perfil.especie] || '';
  const passos = [
    { id: 'conta', titulo: conexao ? 'Criar sua conta' : 'Conta (modo demonstração)', feito: true,
      detalhe: conexao ? emailConta : 'Sem Firebase configurado: os dados ficam neste navegador.' },
    { id: 'pet', titulo: `Cadastrar ${nomePet()}`, feito: true, detalhe: especie,
      acao: { texto: 'Editar', fn: () => { irPara('ajustes', true); $('perfilNome')?.focus(); } } },
    { id: 'parear', titulo: 'Parear a coleira', feito: pareamento.pareada,
      detalhe: pareamento.pareada ? 'Coleira ligada a este pet.' : pareamento.pendente ? `Código ${pareamento.codigo} guardado: termina quando a coleira se conectar.` : 'Digite o código que vem com a coleira.',
      acao: pareamento.pareada ? null : { texto: pareamento.pendente ? 'Trocar código' : 'Digitar código', fn: abrirParearPainel } },
    { id: 'wifi', titulo: 'Conectar a coleira ao Wi-Fi', feito: online,
      detalhe: online ? `Último sinal ${sinalHa(ultimoEstado.atualizadoEm)}.` : 'Pelo celular, numa rede que a própria coleira cria.',
      acao: online ? null : { texto: 'Ver como', fn: abrirWifiPainel } },
    { id: 'area', titulo: 'Desenhar a área segura', feito: areaSalva,
      detalhe: areaSalva ? 'A coleira avisa quando o pet sair dela.' : 'Marque a casa e o contorno do terreno no mapa.',
      acao: areaSalva ? null : { texto: 'Desenhar', fn: () => irPara('mapa', true) } },
    { id: 'qr', titulo: 'Imprimir o QR da coleira', feito: qrFeito,
      detalhe: 'Quem achar o pet escaneia e avisa você, sem ver o seu endereço.',
      acao: { texto: qrFeito ? 'Imprimir de novo' : 'Imprimir', fn: imprimirQR } }
  ];
  const assinatura = JSON.stringify(passos.map((p) => [p.feito, p.detalhe, p.titulo])) + lerLocal(CHAVE_PASSOS_FORA);
  if (!forcar && assinatura === assinaturaPassos) return;
  assinaturaPassos = assinatura;
  el.hidden = !!lerLocal(CHAVE_PASSOS_FORA);
  if (el.hidden) return;
  renderPassos(el, passos, {
    aoEsconder: () => {
      gravarLocal(CHAVE_PASSOS_FORA, '1');
      el.hidden = true;
      mostrarAviso('Lista escondida. Para ver de novo: Configurações > Mostrar primeiros passos.', null, null, 5000);
    }
  });
}

// Mapa: usar a localização do celular como casa (bom para o primeiro uso).
// Antes do pedido do navegador, um aviso explica para que serve; se o aparelho não
// conseguir a posição, dá para usar a última posição enviada pela coleira.
function posicaoDaColeira() {
  const e = ultimoEstado;
  return e && e.gpsFix !== false && e.lat && e.lng ? { lat: e.lat, lng: e.lng } : null;
}
$('btnCasaAqui').addEventListener('click', async () => {
  const b = $('btnCasaAqui');
  b.disabled = true;
  let pos;
  try {
    pos = await pedirLocalizacao({
      titulo: 'Marcar a casa onde você está',
      motivo: `O site usa a sua posição só agora, para colocar o centro da área segura de ${nomePet()}. Ela não é guardada em nenhum outro lugar.`,
      coleira: posicaoDaColeira,
    });
  } catch (err) {
    if (err.message !== 'cancelado') mostrarAviso('Não foi possível pegar a localização: ' + err.message, null, null, 5000);
    return;
  } finally { b.disabled = false; }
  const { lat, lng } = pos;
  const a = areaAtual();
  // no contorno, leva o desenho junto com a casa
  const pontos = ehPoligono(a) ? a.pontos.map((q) => ({ lat: +(q.lat + lat - a.lat).toFixed(7), lng: +(q.lng + lng - a.lng).toFixed(7) })) : a.pontos;
  editar(completar({ ...a, lat, lng, ...(pontos ? { pontos } : {}) }));
  map.setView([lat, lng], 18);
  mostrarAviso(pos.origem === 'coleira'
    ? 'Casa marcada na posição da coleira. Ajuste e salve.'
    : `Casa marcada onde você está (precisão de ~${pos.precisao} m). Ajuste e salve.`, null, null, 6000);
});

// ============================================================ rede do bairro
const CHAVE_DESC = 'bz-desc-' + PET_ID;
async function iniciarComunidadePainel() {
  try {
    comunidade = await montarComunidade($('comunidade'), {
      pet: {
        id: PET_ID,
        nome: nomePet,
        foto: () => perfil.foto || '',
        perdido: () => !!perfil.perdido,
        posicao: () => saida || (ultimoEstado?.lat ? ultimoEstado : areaAtual()),
        descricao: () => { try { return localStorage.getItem(CHAVE_DESC) || ''; } catch { return ''; } },
        salvarDescricao: (d) => { try { if (d != null) localStorage.setItem(CHAVE_DESC, d); } catch { /* ok */ } }
      },
      area: areaAtual(),
      avisar: (texto, confirmacao) => {
        if (!confirmacao) avisar(texto);
        mostrarAviso(texto, confirmacao ? null : 'Ver', confirmacao ? null : () => irPara('comunidade', true), 8000);
      },
      aoContar: (n) => { $('seloBairro').hidden = !n; $('seloBairro').textContent = n; }
    });
  } catch (err) {
    console.error(err);
    $('comunidade').innerHTML = '';
    const p = document.createElement('p'); p.className = 'dica erro';
    p.textContent = 'Não foi possível abrir a rede do bairro: ' + err.message;
    $('comunidade').append(p);
  }
}
// modo perdido ligado/desligado: publica (se o tutor marcou) ou encerra o alerta do bairro
function sincronizarAlertaBairro(perdido) {
  comunidade?.sincronizarPerdido(perdido).catch((err) => console.error('bairro', err));
}

// ============================================================ app instalável (PWA)
registrarServiceWorker((confirmar) => mostrarAviso('Há uma versão nova do site.', 'Atualizar', confirmar, 600000));
corDaBarra(corTema('--grama'));
acompanharInstalacao(({ instalado, podeInstalar, ios }) => {
  $('btnInstalar').hidden = !podeInstalar;
  $('btnInstalar2').hidden = !podeInstalar;
  $('appIOS').hidden = !ios;
  $('cartaoApp').classList.toggle('instalado', instalado);
  $('appTexto').textContent = instalado
    ? 'Você está usando o app instalado. Ele abre pela tela inicial e mostra os últimos dados mesmo sem internet.'
    : ios ? 'No iPhone a instalação é pelo Safari, em três toques:'
      : podeInstalar ? 'Instale para abrir pela tela inicial, em tela cheia, e ver os últimos dados mesmo sem internet.'
        : 'Abra este site no Chrome (Android ou computador) ou no Safari (iPhone) para instalar como app.';
});
const pedirInstalacao = async () => { if (await instalar()) mostrarAviso('App instalado. Ele está na sua tela inicial.', null, null, 6000); };
$('btnInstalar').addEventListener('click', pedirInstalacao);
$('btnInstalar2').addEventListener('click', pedirInstalacao);

// sem internet: o app continua aberto com os últimos dados e avisa
var conexaoAntes = null;   // var: definirConexao pode rodar antes desta linha
window.addEventListener('offline', () => {
  const el = document.querySelector('[data-conexao]');
  if (el.title && el.title !== 'Sem internet') conexaoAntes = [el.title, [...el.classList].find((c) => c !== 'conexao' && c !== 'compacta')];
  definirConexao('Sem internet', 'erro');
  mostrarAviso('Sem internet. Mostrando os últimos dados salvos.', null, null, 6000);
});
setTimeout(() => { if (!navigator.onLine) window.dispatchEvent(new Event('offline')); }, 0);
window.addEventListener('online', () => {
  if (conexaoAntes) definirConexao(...conexaoAntes);
  mostrarAviso('Internet de volta.', null, null, 3000);
});

// ============================================================ navegação (barra lateral)
const SECOES = ['inicio', 'mapa', 'saude', 'alertas', 'perdido', 'comunidade', 'ajustes', 'testes'];
let secaoAtual = null, mapaJaAberto = false;

function irPara(sec, novaEntrada = false) {
  if (!SECOES.includes(sec)) sec = 'inicio';
  if (location.hash.slice(1) !== sec) {
    if (novaEntrada) { location.hash = sec; return; }              // o hashchange chama de novo
    history.replaceState(null, '', '#' + sec);
  }
  const mudou = secaoAtual !== sec;
  secaoAtual = sec;
  SECOES.forEach((s) => { $('sec-' + s).hidden = s !== sec; });
  document.querySelectorAll('.nav-item').forEach((a) => {
    const ativo = a.dataset.secao === sec;
    a.classList.toggle('ativo', ativo);
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('tituloMovel').textContent = $('sec-' + sec).dataset.titulo;
  fecharMenu();
  if (sec === 'mapa') {
    requestAnimationFrame(() => {
      map.invalidateSize();
      if (!mapaJaAberto) {
        // primeira vez: enquadra a área inteira (e o pet), em qualquer tamanho de tela
        mapaJaAberto = true;
        const limites = formaArea.limites();
        if (ultimoEstado?.lat) limites.extend([ultimoEstado.lat, ultimoEstado.lng]);
        if (limites.isValid()) map.fitBounds(limites.pad(0.15), { maxZoom: 19, animate: false });
      }
    });
  } else {
    if (movendoCasa) definirMovendo(false);
    if (desenho) definirDesenho(false);
  }
  if (sec === 'alertas') marcarAlertasLidos();
  if (mudou) {
    window.scrollTo({ top: 0 });
    $('sec-' + sec).focus({ preventScroll: true });
    $('aviso').hidden = true; acaoAviso = null;     // o aviso flutuante não acompanha a troca de tela
  }
}
window.addEventListener('hashchange', () => irPara(location.hash.slice(1)));

function abrirMenu() {
  document.body.classList.add('menu-aberto');
  $('fundoMenu').hidden = false;
  $('btnMenu').setAttribute('aria-expanded', 'true');
  document.querySelector('.nav-item.ativo, .nav-item')?.focus();
}
function fecharMenu() {
  if (!document.body.classList.contains('menu-aberto')) return;
  document.body.classList.remove('menu-aberto');
  $('fundoMenu').hidden = true;
  $('btnMenu').setAttribute('aria-expanded', 'false');
}
$('btnMenu').addEventListener('click', abrirMenu);
$('fundoMenu').addEventListener('click', fecharMenu);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharMenu(); });

// ============================================================ conexão
function definirConexao(texto, classe) {
  // sem internet o selo continua dizendo isso; o estado real volta quando a conexão voltar
  if (!navigator.onLine && texto !== 'Sem internet') { conexaoAntes = [texto, classe]; texto = 'Sem internet'; classe = 'erro'; }
  document.querySelectorAll('[data-conexao]').forEach((el) => {
    el.className = 'conexao ' + classe + (el.classList.contains('compacta') ? ' compacta' : '');
    el.title = texto;
    el.querySelector('[data-conexao-texto]').textContent = texto;
  });
}

// Garante que esta conta é a dona do pet. Na primeira vez, registra o dono.

async function conectarFirebase() {
  const c = await abrirFirestore();
  definirConexao('Entrar', 'simulacao');
  const user = await exigirLogin({
    titulo: 'Entrar no Vitalar',
    texto: 'Acompanhe a saúde do seu pet e saiba na hora se ele saiu de casa.'
  });
  // pets desta conta: nenhum -> cadastro; pet escolhido não é desta conta -> o primeiro dela
  let meus;
  try { meus = await listarMeusPets(c); }
  catch (err) {
    console.error(err);
    definirConexao('Sem acesso', 'erro');
    $('status').textContent = 'Não foi possível ler os seus pets: ' + err.message + '. Publique as regras novas (site/firestore.rules) no Firebase.';
    mostrarConta(user.email);
    return;
  }
  if (!meus.length) {
    const id = await abrirCadastroPet({ c, obrigatorio: true, email: user.email });
    if (id) trocarPet(id);
    return;
  }
  if (!meus.some((p) => p.id === PET_ID)) { trocarPet(meus[0].id); return; }
  conexao = c;
  fs = c.fs; db = c.db;
  emailConta = user.email;
  meusPets = meus;
  const acesso = meus.find((p) => p.id === PET_ID);
  pareamento = { ...pareamento, pareada: !!acesso.coleira };
  mostrarConta(user.email);
  mostrarVinculo(acesso.coleira);
  montarTrocaPet();
  acompanharPareamento(c, PET_ID, acesso.coleira, (p) => { pareamento = p; atualizarColeira(); });
  carregarTutor(); carregarFicha();
  iniciarEncontros().then(() => ouvirEncontros((lista) => { encontros = lista; renderEncontros(); }));
  iniciarSelos().then(() => { carregarReconhecimentosDados(); renderMeusSelos(); });
  iniciarComunidadePainel();

  fs.onSnapshot(fs.doc(db, 'perfis', PET_ID), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    perfil = { ...PERFIL_PADRAO, ...d, perdidoDesde: paraData(d.perdidoDesde) };
    aplicarPerfil();
  }, (err) => console.error('perfil', err));

  fs.onSnapshot(fs.doc(db, 'pets', PET_ID), (snap) => {
    definirConexao('Sincronizado', 'ao-vivo');
    if (!snap.exists()) { $('status').textContent = 'Nenhum dado da coleira ainda. Ligue a coleira ou use a área de testes.'; return; }
    const d = snap.data();
    renderEstado({ ...d, atualizadoEm: paraData(d.atualizadoEm) || new Date() });
  }, (err) => {
    console.error(err);
    definirConexao('Erro no Firebase', 'erro');
    $('status').textContent = 'Erro ao ler o Firebase: ' + err.message;
  });

  fs.onSnapshot(fs.doc(db, 'pets', PET_ID, 'config', 'passeio'), (snap) => {
    const d = snap.exists() ? snap.data() : null;
    definirPasseio(d ? { ate: paraData(d.ate), em: paraData(d.em) || new Date() } : null);
  }, (err) => console.error('passeio', err));

  fs.onSnapshot(fs.doc(db, 'pets', PET_ID, 'config', 'area'), (snap) => {
    const areaSalvaAntes = areaSalva;
    areaSalva = snap.exists();
    renderPassosPainel();
    if (!snap.exists()) { areaLida = true; if (ultimoEstado) renderEstado(ultimoEstado, false); return; }
    const d = snap.data();
    const nova = normalizarArea(d, AREA_PADRAO);
    if (areaLida && areaSalvaAntes && !mesmaArea(nova, area)) { gracaAreaAte = Date.now() + GRACA_AREA_MS; saida = null; }
    area = nova;
    areaLida = true;
    desenharArea();                 // um rascunho em andamento continua sendo mostrado
    if (ultimoEstado) renderEstado(ultimoEstado, false);   // distância e dentro/fora já com a área nova
  });

  // resumos diários dos últimos 14 dias (id = AAAA-MM-DD: dá para filtrar pelo id, sem índice extra)
  const qSaude = fs.query(fs.collection(db, 'pets', PET_ID, 'saude'),
    fs.where(fs.documentId(), '>=', dataLocal(diasAtras(14))));
  fs.onSnapshot(qSaude, (snap) => {
    diasSaude = {};
    snap.docs.forEach((d) => { const x = d.data(); if (x.data) diasSaude[x.data] = normalizarDia(x); });
    renderSaude();
  }, (err) => console.error('saude', err));

  const q = fs.query(fs.collection(db, 'pets', PET_ID, 'alertas'), fs.orderBy('criadoEm', 'desc'), fs.limit(40));
  fs.onSnapshot(q, (snap) => {
    const lista = snap.docs.map((d) => ({ ...d.data(), id: d.id, data: paraData(d.data().criadoEm) }))
      .filter((a) => !a.pet || a.pet === PET_ID);
    renderAlertas(lista);
  });
}

// atualiza "há X s" e detecta coleira sem sinal
setInterval(() => { if (ultimoEstado) renderEstado(ultimoEstado, false); }, 5000);
new ResizeObserver(() => { map.invalidateSize(); desenharBpm(); }).observe($('map'));

if (!configurado) {
  carregarSaudeLocal();
  carregarTutor(); carregarFicha();
  iniciarEncontros().then(() => ouvirEncontros((lista) => { encontros = lista; renderEncontros(); }));
  iniciarSelos().then(() => { carregarReconhecimentosDados(); renderMeusSelos(); });
  iniciarComunidadePainel();
}
irPara(location.hash.slice(1) || 'inicio');
aplicarPerfil();
desenharQR();
renderSaude();
if (!configurado) renderAlertasLocais(); else renderAlertas([]);
desenharArea();
if (configurado) {
  conectarFirebase().catch((err) => {
    console.error(err);
    definirConexao('Sem Firebase: simulação', 'erro');
    db = null; carregarSaudeLocal(); renderSaude(); ligarSimulador();
  });
} else {
  definirConexao('Modo simulação', 'simulacao');
  iniciarPetsSimulacao();
  ligarSimulador();
  // modo de teste da tela de entrada (sem Firebase). "?semlogin" pula, para os testes automáticos.
  if (!new URLSearchParams(location.search).has('semlogin')) {
    exigirLogin({ titulo: 'Entrar no Vitalar', texto: 'Acompanhe a saúde do seu pet e saiba na hora se ele saiu de casa.' })
      .then((u) => { mostrarConta(u.convidado ? 'Convidado' : u.email); })
      .catch((err) => console.error('entrada', err));
  }
}
