// Fluxo de cadastro: cadastrar o pet, parear a coleira, Wi-Fi da coleira e a lista de primeiros passos.
import { ESPECIES, cadastrarPet, parearCodigo, normalizarCodigo, senhaDaRede } from './pets.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- cadastrar pet (tela cheia)
// obrigatorio: primeira vez (não dá para fechar). Resolve com o id do pet criado ou null.
export function abrirCadastroPet({ c, obrigatorio = false, email = '' }) {
  return new Promise((resolver) => {
    const fundo = document.createElement('div');
    fundo.className = 'login-fundo';
    fundo.innerHTML = `
      <form class="login-cartao cadastro-pet" novalidate>
        <p class="login-marca">Vitalar</p>
        <p class="passo-de">${obrigatorio ? 'Passo 2 de 6' : 'Novo pet'}</p>
        <h1>${obrigatorio ? 'Cadastre seu pet' : 'Adicionar outro pet'}</h1>
        ${obrigatorio && email ? `<p class="dica">Conta criada: ${esc(email)}. Agora conte quem é o seu pet.</p>` : ''}
        <label class="campo">Nome do pet <input name="nome" maxlength="40" autocomplete="off" required placeholder="Ex.: Thor"></label>
        <fieldset class="escolha especie">
          <legend>Espécie</legend>
          ${Object.entries(ESPECIES).map(([v, t], i) => `<label><input type="radio" name="especie" value="${v}" ${i === 0 ? 'checked' : ''}><span>${t}</span></label>`).join('')}
        </fieldset>
        <button class="botao primario grande" type="submit">Cadastrar pet</button>
        ${obrigatorio ? '' : '<button class="botao" type="button" data-cancelar>Cancelar</button>'}
        <p class="qr-status" role="status"></p>
      </form>`;
    document.body.append(fundo);
    const form = fundo.querySelector('form'), st = form.querySelector('.qr-status');
    form.nome.focus();
    const fechar = (v) => { fundo.remove(); resolver(v); };
    form.querySelector('[data-cancelar]')?.addEventListener('click', () => fechar(null));
    fundo.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !obrigatorio) fechar(null); });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = form.nome.value.trim();
      if (!nome) { st.textContent = 'Digite o nome do pet.'; st.className = 'qr-status erro'; form.nome.focus(); return; }
      const botao = form.querySelector('[type=submit]');
      botao.disabled = true; st.textContent = 'Cadastrando...'; st.className = 'qr-status';
      try { fechar(await cadastrarPet(c, { nome, especie: form.especie.value })); }
      catch (err) { console.error(err); st.textContent = 'Não foi possível cadastrar: ' + err.message; st.className = 'qr-status erro'; botao.disabled = false; }
    });
  });
}

// ---------------------------------------------------------------- diálogos
function dialogo(html) {
  const d = document.createElement('dialog');
  d.className = 'dialogo dialogo-passo';
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', () => d.close()));
  d.showModal();
  return d;
}

// Parear a coleira: digitar o código impresso. aoParear(resultado) quando der certo.
export function abrirParear({ c, pet, nomePet, aoParear }) {
  const d = dialogo(`
    <form class="passo-form" novalidate>
      <h2>Parear a coleira de ${esc(nomePet)}</h2>
      <p>Digite o código da coleira. Ele está na etiqueta que vem com ela (dentro da caixa) e também aparece na página de configuração do Wi-Fi da coleira.</p>
      <label class="campo">Código da coleira
        <input name="codigo" class="campo-codigo" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7M2-Q9XP" required>
      </label>
      <p class="dica">8 letras e números. O código não usa 0, O, 1, I nem L, para não confundir.</p>
      <p class="qr-status" role="status"></p>
      <div class="dialogo-acoes">
        <button type="button" class="botao" data-fechar>Fechar</button>
        <button type="submit" class="botao primario">Parear</button>
      </div>
    </form>`);
  const form = d.querySelector('form'), campo = form.codigo, st = form.querySelector('.qr-status');
  campo.addEventListener('input', () => {
    const s = campo.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    campo.value = s.length > 4 ? s.slice(0, 4) + '-' + s.slice(4) : s;
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!normalizarCodigo(campo.value)) {
      st.textContent = 'Confira o código: são 8 letras e números, como K7M2-Q9XP.'; st.className = 'qr-status erro'; campo.focus(); return;
    }
    const botao = form.querySelector('[type=submit]');
    botao.disabled = true; st.textContent = 'Conferindo...'; st.className = 'qr-status';
    try {
      const r = await parearCodigo(c, pet, campo.value);
      st.textContent = r.mensagem; st.className = 'qr-status ok';
      aoParear?.(r);
      botao.hidden = true;
      form.querySelector('[data-fechar]').textContent = r.estado === 'pareada' ? 'Concluir' : 'Entendi';
    } catch (err) {
      console.error(err);
      st.textContent = err.message.includes('permission') ? 'Não foi possível parear (permissão negada). Confira se você é o tutor deste pet.' : err.message;
      st.className = 'qr-status erro';
      botao.disabled = false;
    }
  });
  campo.focus();
  return d;
}

// Wi-Fi da coleira pelo celular. Devolve { atualizar(texto, ok) } para o painel mostrar quando ela aparecer.
export function abrirWifi({ codigo }) {
  const senha = codigo ? `<b class="codigo-inline">${esc(senhaDaRede(codigo))}</b>` : 'o código da coleira sem o traço';
  const d = dialogo(`
    <div class="passo-form">
      <h2>Conectar a coleira ao Wi-Fi</h2>
      <ol class="passos-wifi">
        <li><b>Ligue a coleira.</b> Sem Wi-Fi configurado, o LED pisca devagar (1 segundo aceso, 1 apagado).</li>
        <li><b>No celular, abra o Wi-Fi</b> e entre na rede <b>Vitalar-…</b> (o final muda de coleira para coleira). Senha: ${senha}.</li>
        <li><b>A página de configuração abre sozinha.</b> Se não abrir, acesse <b>192.168.4.1</b> no navegador.</li>
        <li><b>Escolha o Wi-Fi da sua casa</b>, digite a senha e toque em <b>Salvar e conectar</b>.</li>
        <li><b>Volte para o Wi-Fi normal</b> do celular. Esta tela avisa quando a coleira aparecer.</li>
      </ol>
      <p class="dica">A coleira só usa redes de <b>2,4 GHz</b>. Se o roteador tem uma rede "5G" separada, escolha a outra.
        Se o LED voltar a piscar devagar, a senha não funcionou: repita os passos.</p>
      <p class="qr-status espera" role="status" data-status>Esperando a coleira se conectar...</p>
      <div class="dialogo-acoes"><button type="button" class="botao primario" data-fechar>Fechar</button></div>
    </div>`);
  const st = d.querySelector('[data-status]');
  return {
    dialogo: d,
    atualizar(texto, ok) {
      if (!d.isConnected) return;
      st.textContent = texto; st.className = 'qr-status ' + (ok ? 'ok' : 'espera');
      if (ok) d.querySelector('[data-fechar]').textContent = 'Concluir';
    }
  };
}

// ---------------------------------------------------------------- lista de primeiros passos
// passos: [{ id, titulo, feito, detalhe, acao: { texto, fn } }]
export function renderPassos(el, passos, { aoEsconder } = {}) {
  const feitos = passos.filter((p) => p.feito).length, total = passos.length;
  const proximo = passos.find((p) => !p.feito);
  el.innerHTML = `
    <div class="passos-topo">
      <div>
        <h2><svg class="h-icone" aria-hidden="true"><use href="#i-check"/></svg>Primeiros passos</h2>
        <p class="dica">${feitos === total ? 'Tudo pronto! A coleira já está cuidando do seu pet.' : `${feitos} de ${total} concluídos. Faltam poucos minutos para a coleira começar a cuidar do seu pet.`}</p>
      </div>
      <button type="button" class="link-botao" data-esconder>${feitos === total ? 'Fechar' : 'Esconder'}</button>
    </div>
    <div class="passos-barra" aria-hidden="true"><span style="width:${(feitos / total) * 100}%"></span></div>
    <ol class="passos-lista">${passos.map((p, i) => `
      <li class="${p.feito ? 'feito' : ''} ${p === proximo ? 'proximo' : ''}">
        <span class="passo-n" aria-hidden="true">${p.feito ? '<svg><use href="#i-check"/></svg>' : i + 1}</span>
        <div class="passo-texto"><b>${esc(p.titulo)}</b>${p.detalhe ? `<small>${esc(p.detalhe)}</small>` : ''}</div>
        ${p.acao ? `<button type="button" class="botao ${p === proximo ? 'primario' : ''}" data-passo="${p.id}">${esc(p.acao.texto)}</button>` : ''}
        <span class="sr-only">${p.feito ? 'concluído' : 'pendente'}</span>
      </li>`).join('')}
    </ol>`;
  el.querySelectorAll('[data-passo]').forEach((b) => b.addEventListener('click', () => passos.find((p) => p.id === b.dataset.passo)?.acao.fn()));
  el.querySelector('[data-esconder]').addEventListener('click', () => aoEsconder?.());
}

// Modo passeio: escolher por quanto tempo os alertas de saída ficam pausados.
// aoComecar(minutos) grava o passeio; o diálogo fecha quando der certo.
export const DURACOES_PASSEIO = [[30, '30 min'], [60, '1 hora'], [120, '2 horas'], [180, '3 horas']];
export function abrirPasseio({ nomePet, aoComecar }) {
  const d = dialogo(`
    <form class="passo-form" novalidate>
      <h2>Sair para passear com ${esc(nomePet)}</h2>
      <p>Os alertas de saída ficam pausados enquanto vocês passeiam. O passeio acaba sozinho quando ${esc(nomePet)} voltar para a área segura.</p>
      <fieldset class="forma-area">
        <legend>Por quanto tempo, no máximo?</legend>
        <div class="escolha">${DURACOES_PASSEIO.map(([m, t]) =>
          `<label><input type="radio" name="minutos" value="${m}" ${m === 60 ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      </fieldset>
      <p class="dica">Se o tempo acabar e ${esc(nomePet)} ainda estiver fora, o alerta de saída dispara normalmente. Ligue ainda em casa: longe do Wi-Fi a coleira não fica sabendo do passeio.</p>
      <p class="qr-status" role="status"></p>
      <div class="dialogo-acoes">
        <button type="button" class="botao" data-fechar>Cancelar</button>
        <button type="submit" class="botao primario">Começar o passeio</button>
      </div>
    </form>`);
  const form = d.querySelector('form'), st = form.querySelector('.qr-status');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = form.querySelector('[type=submit]');
    botao.disabled = true; st.textContent = 'Ligando...'; st.className = 'qr-status';
    try { await aoComecar(Number(form.minutos.value)); d.close(); }
    catch (err) { console.error(err); st.textContent = 'Não foi possível ligar o passeio: ' + err.message; st.className = 'qr-status erro'; botao.disabled = false; }
  });
  return d;
}
