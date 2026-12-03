// Localização do celular/computador, com um aviso antes do pedido do navegador.
//
// Por que um aviso próprio: o navegador só mostra o pedido UMA vez. Se a pessoa nega
// sem entender, o site fica bloqueado até ela mexer nas configurações. O aviso explica
// para que serve, e o pedido do navegador só aparece quando ela toca em "Permitir".
//
// Também resolve as falhas mais comuns:
//  - página aberta por http:// num endereço de rede (ex.: 192.168.0.10:5500): o navegador
//    bloqueia a localização; só funciona em https:// ou em localhost / 127.0.0.1;
//  - computador sem GPS e com a localização do Windows/macOS desligada;
//  - GPS do celular demorando: tenta de novo com a precisão normal (Wi-Fi / rede).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function estadoPermissao() {
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    return p ? p.state : 'prompt';          // 'granted' | 'prompt' | 'denied'
  } catch { return 'prompt'; }
}

function lerUmaVez(opcoes) {
  return new Promise((ok, erro) => navigator.geolocation.getCurrentPosition(ok, erro, opcoes));
}

// 1ª tentativa: GPS (preciso). Se demorar ou falhar, 2ª: Wi-Fi/rede (aceita posição de até 5 min).
async function lerPosicao() {
  try {
    return await lerUmaVez({ enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  } catch (e) {
    if (e.code === 1) throw e;              // negado: tentar de novo não adianta
    return await lerUmaVez({ enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 });
  }
}

function sistema() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS X/i.test(ua)) return 'mac';
  return 'outro';
}

function comoDesbloquear() {
  const s = sistema();
  const site = '<li>Toque no <b>cadeado</b> (ou no ícone de ajustes) ao lado do endereço do site, abra <b>Permissões</b> e mude <b>Localização</b> para <b>Permitir</b>. Depois recarregue a página.</li>';
  if (s === 'android') return site + '<li>No Android, confira também se a <b>Localização</b> está ligada no painel rápido do celular.</li>';
  if (s === 'ios') return '<li>No iPhone: <b>Ajustes &gt; Privacidade e Segurança &gt; Serviços de Localização</b>: ligue, e em <b>Safari</b> (ou no seu navegador) escolha <b>Ao Usar o App</b>.</li>' + site;
  if (s === 'windows') return site + '<li>No Windows: <b>Configurações &gt; Privacidade e segurança &gt; Localização</b>: ligue <b>Serviços de localização</b> e <b>Permitir que aplicativos da área de trabalho acessem sua localização</b>.</li>';
  if (s === 'mac') return site + '<li>No Mac: <b>Ajustes do Sistema &gt; Privacidade e Segurança &gt; Serviços de Localização</b>: ligue para o seu navegador.</li>';
  return site;
}

function mensagemErro(e) {
  if (e?.code === 1) return 'A localização está bloqueada para este site.';
  if (e?.code === 3) return 'O aparelho demorou demais para achar a posição.';
  return 'O aparelho não conseguiu informar a posição.';
}

// Abre o aviso e devolve { lat, lng, precisao, origem: 'aparelho' | 'coleira' }.
// Se a pessoa fechar, rejeita com Error('cancelado').
// opcoes.motivo:  frase curta "para que serve" (aparece no aviso)
// opcoes.coleira: () => ({ lat, lng }) | null; oferece "Usar a posição da coleira"
export function pedirLocalizacao(opcoes = {}) {
  const { titulo = 'Usar a sua localização', motivo = 'O site usa a sua posição só neste momento e não guarda o histórico.', coleira = null } = opcoes;
  return new Promise(async (resolver, rejeitar) => {
    const posColeira = typeof coleira === 'function' ? coleira() : null;
    const seguro = window.isSecureContext;
    const temGeo = 'geolocation' in navigator;
    const estado = seguro && temGeo ? await estadoPermissao() : 'denied';

    // Já permitido antes: a janela abre mostrando "procurando" (com a opção de usar a
    // posição da coleira), em vez de ficar alguns segundos sem nenhum sinal na tela.
    abrir(null, estado === 'granted');

    function paraResultado(p) {
      return { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), precisao: Math.round(p.coords.accuracy), origem: 'aparelho' };
    }

    function abrir(erroInicial, automatico = false) {
      const d = document.createElement('dialog');
      d.className = 'dialogo dialogo-passo dialogo-local';
      d.setAttribute('aria-labelledby', 'dlgLocalTitulo');
      d.innerHTML = `
        <div class="passo-form">
          <h2 id="dlgLocalTitulo">${esc(titulo)}</h2>
          <p data-texto></p>
          <ul data-ajuda hidden></ul>
          <p class="qr-status" data-status role="status"></p>
          <div class="dialogo-acoes">
            <button type="button" class="botao" data-fechar>Agora não</button>
            ${posColeira ? '<button type="button" class="botao" data-coleira>Usar a posição da coleira</button>' : ''}
            <button type="button" class="botao primario" data-permitir>Permitir localização</button>
          </div>
        </div>`;
      document.body.append(d);
      const texto = d.querySelector('[data-texto]'), ajuda = d.querySelector('[data-ajuda]'),
        st = d.querySelector('[data-status]'), btn = d.querySelector('[data-permitir]');
      let resolvido = false;
      const fim = (r) => { resolvido = true; d.close(); resolver(r); };

      function mostrarBloqueio(titulo2, itens) {
        texto.innerHTML = titulo2;
        ajuda.innerHTML = itens; ajuda.hidden = false;
      }

      if (!temGeo) {
        mostrarBloqueio('Este navegador não informa a localização.', '<li>Abra o site no Chrome, Edge, Firefox ou Safari atualizados.</li>');
        btn.hidden = true;
      } else if (!seguro) {
        mostrarBloqueio('O navegador só libera a localização em páginas seguras, e esta foi aberta por um endereço <b>http://</b> da rede local.',
          `<li>No computador, abra por <b>http://localhost:5500</b> ou <b>http://127.0.0.1:5500</b> (Live Server).</li>
           <li>No celular, use o endereço publicado (<b>https://</b>, por exemplo o do GitHub Pages ou do Firebase Hosting).</li>`);
        btn.hidden = true;
      } else if (estado === 'denied') {
        mostrarBloqueio('A localização está <b>bloqueada</b> para este site. Para liberar:', comoDesbloquear());
        btn.textContent = 'Tentar de novo';
      } else if (automatico) {
        texto.textContent = motivo;
      } else {
        texto.textContent = motivo + ' Ao tocar em "Permitir localização", o navegador vai perguntar: escolha "Permitir".';
      }
      if (erroInicial) {
        st.textContent = mensagemErro(erroInicial); st.className = 'qr-status erro';
        if (erroInicial.code !== 1) { ajuda.innerHTML = comoDesbloquear(); ajuda.hidden = false; }
      }

      btn.addEventListener('click', async () => {
        btn.disabled = true;
        st.textContent = 'Procurando a sua posição… (pode levar até 30 segundos)'; st.className = 'qr-status';
        try {
          const limite = new Promise((_, n) => setTimeout(() => n({ code: 3 }), 35000));
          const p = await Promise.race([lerPosicao(), limite]);
          if (!resolvido) fim(paraResultado(p));
        }
        catch (e) {
          if (resolvido || !d.isConnected) return;
          btn.disabled = false; btn.textContent = 'Tentar de novo';
          st.textContent = e.code === 1 ? (posColeira ? 'Enquanto isso, você pode usar a posição da coleira.' : '')
            : mensagemErro(e) + (posColeira ? ' Você pode usar a posição da coleira.' : '');
          st.className = 'qr-status erro';
          if (e.code === 1) mostrarBloqueio('A localização está <b>bloqueada</b> para este site. Para liberar:', comoDesbloquear());
          else { ajuda.innerHTML = comoDesbloquear() + '<li>Ao ar livre ou perto de uma janela, o celular acha a posição mais rápido.</li>'; ajuda.hidden = false; }
        }
      });
      d.querySelector('[data-coleira]')?.addEventListener('click', () => fim({ ...posColeira, precisao: null, origem: 'coleira' }));
      d.querySelector('[data-fechar]').addEventListener('click', () => d.close());
      d.addEventListener('close', () => { d.remove(); if (!resolvido) rejeitar(new Error('cancelado')); });
      d.showModal();
      (btn.hidden ? d.querySelector('[data-fechar]') : btn).focus();
      if (automatico && !btn.hidden) btn.click();
    }
  });
}
