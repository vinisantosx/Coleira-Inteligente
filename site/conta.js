// Tela de entrada do Vitalar: entrar, criar conta e recuperar a senha.
// Usada pelo painel do tutor e pela página da rede do bairro.
//
// Com o Firebase: login por e-mail e senha (Firebase Auth), aceite dos Termos e da Política de
// privacidade registrado em contas/{uid} com a versão aceita, e confirmação do e-mail.
// Sem o Firebase (simulação): a mesma tela num "modo de teste", com a conta guardada só neste
// navegador, para ver e apresentar o fluxo. Nunca use uma senha real nesse modo.
import { configurado, abrirFirestore } from './perfil-dados.js';
import { POLITICAS, LINK_TERMOS, LINK_PRIVACIDADE, avaliarSenha } from './politicas.js';

const ERROS = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'Esse e-mail não parece válido.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/credential-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/weak-password': 'Essa senha é fraca demais. Use pelo menos 8 caracteres, com letras e números.',
  'auth/password-does-not-meet-requirements': 'A senha não atende às regras do site. Use pelo menos 8 caracteres, com letras e números.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/operation-not-allowed': 'Login por e-mail não está ativado no Firebase (Authentication > Sign-in method).',
  'auth/requires-recent-login': 'Por segurança, entre de novo antes de fazer isso.'
};
const msgErro = (err) => ERROS[err?.code] || ('Não foi possível concluir: ' + (err?.message || err));
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const MAX_FALHAS = 5, ESPERA_MS = 30000;   // depois de 5 senhas erradas, 30 s de espera

// ------------------------------------------------------------------ modo de teste (sem Firebase)
const CHAVE_CONTAS_TESTE = 'vitalar-contas-teste', CHAVE_SESSAO_TESTE = 'vitalar-sessao-teste';
const lerTeste = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravarTeste = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ok */ } };
async function resumo(senha, sal) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sal + ':' + senha));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}
function usuarioTeste() {
  const s = lerTeste(CHAVE_SESSAO_TESTE, null);
  if (!s) return null;
  if (s === 'convidado') return { uid: 'convidado', email: '', nome: 'Convidado', convidado: true, simulado: true, emailVerified: false };
  const c = lerTeste(CHAVE_CONTAS_TESTE, {})[s];
  return c ? { uid: 'teste-' + s, email: s, nome: c.nome, simulado: true, emailVerified: true, termos: c.termos, aceitouEm: c.aceitouEm } : null;
}

// ------------------------------------------------------------------ aceite dos termos (Firebase)
async function lerAceite(c, uid) {
  const snap = await c.fs.getDoc(c.fs.doc(c.db, 'contas', uid));
  return snap.exists() ? snap.data() : null;
}
async function gravarAceite(c, uid, nome, anterior) {
  const dados = { nome: String(nome || '').slice(0, 40), termos: POLITICAS.termos, privacidade: POLITICAS.privacidade,
    aceitouEm: c.fs.serverTimestamp(), criadoEm: anterior?.criadoEm || c.fs.serverTimestamp() };
  await c.fs.setDoc(c.fs.doc(c.db, 'contas', uid), dados);
}
const aceiteEmDia = (a) => !!a && a.termos === POLITICAS.termos && a.privacidade === POLITICAS.privacidade;

// ------------------------------------------------------------------ a tela
const ICONES = {
  casa: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  cadeado: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  olho: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>'
};
const icone = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES[n]}</svg>`;
const linksPoliticas = `<a href="${LINK_TERMOS}" target="_blank" rel="noopener">Termos de uso</a> e a <a href="${LINK_PRIVACIDADE}" target="_blank" rel="noopener">Política de privacidade</a>`;

function montarTela({ titulo, texto, teste }) {
  const el = document.createElement('div');
  el.className = 'entrada';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'entradaTitulo');
  el.innerHTML = `
    <aside class="entrada-marca">
      <img src="icones/icone.svg" alt="" width="56" height="56">
      <p class="entrada-nome">Vitalar</p>
      <p class="entrada-lema">Saúde, localização e cuidado do seu pet.</p>
      <ul class="entrada-promessas">
        <li>${icone('casa')}<span>Ninguém de fora vê onde você mora.</span></li>
        <li>${icone('cadeado')}<span>Posição e saúde do pet: só você e a coleira acessam.</span></li>
        <li>${icone('qr')}<span>Você escolhe o que aparece na página do QR.</span></li>
      </ul>
    </aside>
    <div class="entrada-corpo">
      <div class="entrada-caixa">
        <h1 id="entradaTitulo"></h1>
        <p class="entrada-texto"></p>
        <p class="entrada-teste" ${teste ? '' : 'hidden'}><b>Modo de teste.</b> O Firebase não está configurado: a conta fica só neste navegador. Não use uma senha real.</p>

        <div class="entrada-abas" role="tablist" aria-label="Entrar ou criar conta">
          <button type="button" role="tab" id="abaEntrar" aria-controls="formEntrar" aria-selected="true" data-aba="entrar">Entrar</button>
          <button type="button" role="tab" id="abaCriar" aria-controls="formCriar" aria-selected="false" data-aba="criar" tabindex="-1">Criar conta</button>
        </div>

        <form class="entrada-form" id="formEntrar" data-form="entrar" role="tabpanel" aria-labelledby="abaEntrar" novalidate>
          <label class="campo">E-mail <input name="email" type="email" autocomplete="username" inputmode="email" required></label>
          <label class="campo">Senha
            <span class="senha-caixa"><input name="senha" type="password" autocomplete="current-password" required>
            <button type="button" class="ver-senha" aria-label="Mostrar a senha" aria-pressed="false">${icone('olho')}</button></span>
          </label>
          <label class="marcar"><input type="checkbox" name="manter" checked> Manter conectado neste aparelho</label>
          <p class="qr-status" role="status"></p>
          <button class="botao primario grande" type="submit">Entrar</button>
          <button type="button" class="link" data-ir="esqueci">Esqueci a senha</button>
        </form>

        <form class="entrada-form" id="formCriar" data-form="criar" role="tabpanel" aria-labelledby="abaCriar" novalidate hidden>
          <label class="campo">Como quer ser chamado <input name="nome" type="text" autocomplete="nickname" maxlength="40" required></label>
          <label class="campo">E-mail <input name="email" type="email" autocomplete="email" inputmode="email" required></label>
          <label class="campo">Senha
            <span class="senha-caixa"><input name="senha" type="password" autocomplete="new-password" aria-describedby="regrasSenha" required>
            <button type="button" class="ver-senha" aria-label="Mostrar a senha" aria-pressed="false">${icone('olho')}</button></span>
          </label>
          <div class="medidor" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
          <p class="dica regras-senha" id="regrasSenha">Pelo menos 8 caracteres, com letras e números. Use uma senha que você não usa em outros sites.</p>
          <label class="campo">Repita a senha <input name="senha2" type="password" autocomplete="new-password" required></label>
          <label class="marcar aceite"><input type="checkbox" name="aceite" required>
            <span>Li e aceito os ${linksPoliticas}, e declaro ter 18 anos ou mais.</span></label>
          <p class="qr-status" role="status"></p>
          <button class="botao primario grande" type="submit">Criar conta</button>
        </form>

        <form class="entrada-form" data-form="esqueci" novalidate hidden>
          <h2>Criar uma nova senha</h2>
          <p class="dica">Digite o e-mail da sua conta. Se ele estiver cadastrado, você recebe um link para criar uma nova senha.</p>
          <label class="campo">E-mail <input name="email" type="email" autocomplete="email" inputmode="email" required></label>
          <p class="qr-status" role="status"></p>
          <button class="botao primario grande" type="submit">Enviar o link</button>
          <button type="button" class="link" data-ir="entrar">Voltar para entrar</button>
        </form>

        <form class="entrada-form" data-form="aceite" novalidate hidden>
          <h2>Atualizamos os termos</h2>
          <p>Para continuar usando o Vitalar, leia e aceite a versão atual dos ${linksPoliticas}.</p>
          <label class="marcar aceite"><input type="checkbox" name="aceite" required><span>Li e aceito a versão atual, e declaro ter 18 anos ou mais.</span></label>
          <p class="qr-status" role="status"></p>
          <button class="botao primario grande" type="submit">Aceitar e continuar</button>
          <button type="button" class="link" data-acao="sair">Sair da conta</button>
        </form>

        <div class="entrada-convidado" ${teste ? '' : 'hidden'}>
          <button type="button" class="botao" data-acao="convidado">Explorar sem conta</button>
        </div>
        <p class="entrada-rodape"><a href="${LINK_PRIVACIDADE}" target="_blank" rel="noopener">Privacidade</a><span aria-hidden="true">·</span><a href="${LINK_TERMOS}" target="_blank" rel="noopener">Termos de uso</a></p>
      </div>
    </div>`;
  el.querySelector('h1').textContent = titulo;
  el.querySelector('.entrada-texto').textContent = texto;
  return el;
}

function ligarComportamentos(tela) {
  const abas = tela.querySelectorAll('[role=tab]');
  const forms = Object.fromEntries([...tela.querySelectorAll('form')].map((f) => [f.dataset.form, f]));
  const mostrar = (nome) => {
    Object.entries(forms).forEach(([n, f]) => { f.hidden = n !== nome; });
    tela.querySelector('.entrada-abas').hidden = !(nome === 'entrar' || nome === 'criar');
    abas.forEach((a) => {
      const sel = a.dataset.aba === nome;
      a.setAttribute('aria-selected', String(sel));
      a.tabIndex = sel ? 0 : -1;
    });
    const primeiro = forms[nome]?.querySelector('input:not([type=checkbox])');
    if (primeiro) setTimeout(() => primeiro.focus(), 0);
  };
  abas.forEach((a) => {
    a.addEventListener('click', () => mostrar(a.dataset.aba));
    a.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      const outra = [...abas].find((b) => b !== a);
      outra.focus(); mostrar(outra.dataset.aba);
    });
  });
  tela.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => {
    const de = b.closest('form'), para = forms[b.dataset.ir];
    if (de.email && para.email && !para.email.value) para.email.value = de.email.value;
    mostrar(b.dataset.ir);
  }));
  tela.querySelectorAll('.ver-senha').forEach((b) => b.addEventListener('click', () => {
    const campo = b.parentElement.querySelector('input');
    const ver = campo.type === 'password';
    campo.type = ver ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(ver));
    b.setAttribute('aria-label', ver ? 'Esconder a senha' : 'Mostrar a senha');
  }));
  // medidor de força da senha
  const criar = forms.criar, barras = tela.querySelectorAll('.medidor i');
  const medir = () => {
    const { faltas, nota } = avaliarSenha(criar.senha.value, criar.email.value);
    barras.forEach((b, i) => { b.className = i < (criar.senha.value ? Math.max(nota, 1) : 0) ? 'n' + nota : ''; });
    const r = tela.querySelector('.regras-senha');
    r.textContent = !criar.senha.value ? 'Pelo menos 8 caracteres, com letras e números. Use uma senha que você não usa em outros sites.'
      : faltas.length ? 'Falta: ' + faltas.join(', ') + '.' : ['Senha aceita.', 'Senha aceita.', 'Senha boa.', 'Senha forte.', 'Senha muito forte.'][nota];
    r.classList.toggle('ok', !faltas.length);
  };
  criar.senha.addEventListener('input', medir);
  criar.email.addEventListener('input', medir);
  // ao corrigir um campo, a mensagem de erro antiga sai
  Object.values(forms).forEach((f) => f.addEventListener('input', () => {
    const st = f.querySelector('.qr-status');
    if (st.classList.contains('erro')) { st.textContent = ''; st.className = 'qr-status'; }
  }));
  setTimeout(() => forms.entrar.email.focus(), 0);
  return { forms, mostrar };
}

const status = (form, texto, tipo = '') => { const st = form.querySelector('.qr-status'); st.textContent = texto; st.className = 'qr-status ' + tipo; };

// Confere o formulário de criar conta. Devolve o erro (texto) ou ''.
function conferirCadastro(f) {
  const nome = f.nome.value.trim(), email = f.email.value.trim();
  if (nome.length < 2) return ['nome', 'Diga como quer ser chamado (pelo menos 2 letras).'];
  if (!emailValido(email)) return ['email', 'Esse e-mail não parece válido.'];
  const { faltas } = avaliarSenha(f.senha.value, email);
  if (faltas.length) return ['senha', 'A senha precisa de: ' + faltas.join(', ') + '.'];
  if (f.senha.value !== f.senha2.value) return ['senha2', 'As duas senhas não são iguais.'];
  if (!f.aceite.checked) return ['aceite', 'Para criar a conta, aceite os Termos de uso e a Política de privacidade.'];
  return null;
}

// Mostra a tela de entrada até alguém entrar e aceitar os termos em dia. Resolve com o usuário.
export async function exigirLogin({ titulo = 'Entrar no Vitalar', texto = '' } = {}) {
  if (!configurado) return exigirLoginTeste({ titulo, texto });
  const c = await abrirFirestore();
  const { au, auth } = c;
  await auth.authStateReady();
  const atual = auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
  if (atual) {
    const aceite = await lerAceite(c, atual.uid).catch(() => null);
    if (aceiteEmDia(aceite)) return comoUsuario(atual, aceite);
  }

  return new Promise((resolver) => {
    const tela = montarTela({ titulo, texto, teste: false });
    document.body.append(tela);
    document.body.classList.add('com-entrada');
    const { forms, mostrar } = ligarComportamentos(tela);
    let falhas = 0, bloqueadoAte = 0;

    const concluir = async (user, aceite) => {
      tela.remove();
      document.body.classList.remove('com-entrada');
      resolver(comoUsuario(user, aceite));
    };
    // depois de entrar: aceite em dia? se não, pede o aceite antes de liberar
    const depoisDeEntrar = async (user, nomeNovo) => {
      let aceite = await lerAceite(c, user.uid).catch(() => null);
      if (nomeNovo != null) { await gravarAceite(c, user.uid, nomeNovo, aceite); aceite = await lerAceite(c, user.uid); }
      if (aceiteEmDia(aceite)) return concluir(user, aceite);
      mostrar('aceite');
      const f = forms.aceite;
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        if (!f.aceite.checked) { status(f, 'Marque a caixa para aceitar.', 'erro'); return; }
        status(f, 'Salvando...');
        try { await gravarAceite(c, user.uid, aceite?.nome || '', aceite); concluir(user, await lerAceite(c, user.uid)); }
        catch (err) { status(f, msgErro(err), 'erro'); }
      };
    };
    if (atual) depoisDeEntrar(atual, null);

    tela.querySelector('[data-acao=sair]').addEventListener('click', () => sair());

    forms.entrar.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = forms.entrar, email = f.email.value.trim(), botao = f.querySelector('[type=submit]');
      if (Date.now() < bloqueadoAte) { status(f, `Muitas tentativas. Tente de novo em ${Math.ceil((bloqueadoAte - Date.now()) / 1000)} s.`, 'erro'); return; }
      if (!emailValido(email) || !f.senha.value) { status(f, 'Preencha o e-mail e a senha.', 'erro'); return; }
      botao.disabled = true; status(f, 'Entrando...');
      try {
        await au.setPersistence(auth, f.manter.checked ? au.browserLocalPersistence : au.browserSessionPersistence);
        const r = await au.signInWithEmailAndPassword(auth, email, f.senha.value);
        f.senha.value = '';
        await depoisDeEntrar(r.user, null);
      } catch (err) {
        if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(err.code) && ++falhas >= MAX_FALHAS) {
          falhas = 0; bloqueadoAte = Date.now() + ESPERA_MS;
        }
        status(f, msgErro(err), 'erro');
      } finally { botao.disabled = false; }
    });

    forms.criar.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = forms.criar, botao = f.querySelector('[type=submit]');
      const erro = conferirCadastro(f);
      if (erro) { status(f, erro[1], 'erro'); (f[erro[0]]?.focus || (() => {})).call(f[erro[0]]); return; }
      botao.disabled = true; status(f, 'Criando a conta...');
      const email = f.email.value.trim(), senha = f.senha.value;
      try {
        // Quem já usou o site sem conta (ex.: avisou pelo QR) mantém a mesma identidade ao criar a conta:
        // assim os selos de boa ação que ganhou continuam com a pessoa.
        const r = auth.currentUser?.isAnonymous
          ? await au.linkWithCredential(auth.currentUser, au.EmailAuthProvider.credential(email, senha))
          : await au.createUserWithEmailAndPassword(auth, email, senha);
        f.senha.value = ''; f.senha2.value = '';
        au.sendEmailVerification(r.user).catch((e) => console.warn('verificação de e-mail', e));
        await depoisDeEntrar(r.user, f.nome.value.trim());
      } catch (err) { status(f, msgErro(err), 'erro'); }
      finally { botao.disabled = false; }
    });

    forms.esqueci.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = forms.esqueci, email = f.email.value.trim();
      if (!emailValido(email)) { status(f, 'Digite um e-mail válido.', 'erro'); return; }
      try { await au.sendPasswordResetEmail(auth, email); }
      catch (err) { if (err.code !== 'auth/user-not-found') { status(f, msgErro(err), 'erro'); return; } }
      // mesma resposta exista ou não a conta: ninguém descobre quais e-mails estão cadastrados
      status(f, 'Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também o spam.', 'ok');
    });
  });
}

function comoUsuario(user, aceite) {
  return { uid: user.uid, email: user.email || '', nome: aceite?.nome || '', emailVerified: !!user.emailVerified,
    termos: aceite?.termos || '', aceitouEm: aceite?.aceitouEm?.toDate?.() || null, simulado: false };
}

// ------------------------------------------------------------------ modo de teste
function exigirLoginTeste({ titulo, texto }) {
  const ja = usuarioTeste();
  if (ja) return Promise.resolve(ja);
  return new Promise((resolver) => {
    const tela = montarTela({ titulo, texto, teste: true });
    document.body.append(tela);
    document.body.classList.add('com-entrada');
    const { forms } = ligarComportamentos(tela);
    tela.querySelector('[data-acao=sair]').hidden = true;
    const concluir = (sessao) => { gravarTeste(CHAVE_SESSAO_TESTE, sessao); tela.remove(); document.body.classList.remove('com-entrada'); resolver(usuarioTeste()); };

    tela.querySelector('[data-acao=convidado]').addEventListener('click', () => concluir('convidado'));
    forms.entrar.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = forms.entrar, email = f.email.value.trim().toLowerCase();
      const conta = lerTeste(CHAVE_CONTAS_TESTE, {})[email];
      if (!conta || conta.hash !== await resumo(f.senha.value, conta.sal)) { status(f, 'E-mail ou senha incorretos.', 'erro'); return; }
      concluir(email);
    });
    forms.criar.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = forms.criar, erro = conferirCadastro(f);
      if (erro) { status(f, erro[1], 'erro'); f[erro[0]]?.focus?.(); return; }
      const email = f.email.value.trim().toLowerCase(), contas = lerTeste(CHAVE_CONTAS_TESTE, {});
      if (contas[email]) { status(f, ERROS['auth/email-already-in-use'], 'erro'); return; }
      const sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
      contas[email] = { nome: f.nome.value.trim().slice(0, 40), sal, hash: await resumo(f.senha.value, sal),
        termos: POLITICAS.termos, privacidade: POLITICAS.privacidade, aceitouEm: new Date().toISOString() };
      gravarTeste(CHAVE_CONTAS_TESTE, contas);
      concluir(email);
    });
    forms.esqueci.addEventListener('submit', (ev) => {
      ev.preventDefault();
      status(forms.esqueci, 'No modo de teste não há envio de e-mail. Crie a conta de novo com outro e-mail.', 'erro');
    });
  });
}

// ------------------------------------------------------------------ conta (para o painel)
export async function sair() {
  if (!configurado) { gravarTeste(CHAVE_SESSAO_TESTE, null); location.reload(); return; }
  const { au, auth } = await abrirFirestore();
  await au.signOut(auth);
  location.reload();
}

export async function emailAtual() {
  if (!configurado) return usuarioTeste()?.email || '';
  const { auth } = await abrirFirestore();
  return auth.currentUser?.email || '';
}

// Situação da conta para o cartão "Conta e privacidade"
export async function dadosConta() {
  if (!configurado) {
    const u = usuarioTeste();
    return u ? { ...u, aceitouEm: u.aceitouEm ? new Date(u.aceitouEm) : null } : null;
  }
  const c = await abrirFirestore();
  const user = c.auth.currentUser;
  if (!user || user.isAnonymous) return null;
  await user.reload().catch(() => {});
  return comoUsuario(user, await lerAceite(c, user.uid).catch(() => null));
}

export async function reenviarVerificacao() {
  const { au, auth } = await abrirFirestore();
  await au.sendEmailVerification(auth.currentUser);
}

export async function pedirNovaSenha() {
  const { au, auth } = await abrirFirestore();
  await au.sendPasswordResetEmail(auth, auth.currentUser.email);
}
