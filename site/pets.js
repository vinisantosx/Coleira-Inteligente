// Pets do tutor e pareamento da coleira.
//
// Firestore:
//   acesso/{pet}         { dono, coleira }        <- "meus pets" = consulta por dono
//   perfis/{pet}         { nome, especie, ... }   <- nome e espécie do pet (público pelo QR)
//   pareamento/{codigo}  { uid?, pet?, dono? }    <- código impresso com a coleira (ex.: K7M2-Q9XP)
//
// Pareamento nas duas ordens (as regras do Firestore conferem cada passo):
//   coleira liga antes  -> ela grava { uid }; o tutor digita o código e grava { pet, dono } -> pareada
//   tutor digita antes  -> grava { pet, dono } (reserva); a coleira completa com { uid } -> pareada
// "Pareada" = o site grava acesso/{pet}.coleira = uid. Só então a coleira pode gravar os dados do pet.
//
// Sem Firebase (simulação), tudo fica no navegador.
import { PET_PADRAO, idPetValido } from './pet-atual.js';
import { PET_NOME as NOME_PADRAO } from './firebase-config.js';

const CHAVE_PETS = 'vitalar-pets';
const CHAVE_COLEIRA = (pet) => 'vitalar-coleira-' + pet;
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // o mesmo do firmware (sem 0/O, 1/I/L)
export const ESPECIES = { cao: 'Cão', gato: 'Gato', outro: 'Outro' };

// ---------------------------------------------------------------- código
// Aceita "k7m2q9xp", "K7M2 Q9XP", "k7m2-q9xp"... e devolve "K7M2-Q9XP" (ou null se não serve)
export function normalizarCodigo(texto) {
  const s = String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length !== 8 || [...s].some((c) => !ALFABETO.includes(c))) return null;
  return s.slice(0, 4) + '-' + s.slice(4);
}
export const senhaDaRede = (codigo) => (codigo || '').replace('-', '');

// ---------------------------------------------------------------- id de pet novo
function slug(nome) {
  return String(nome || 'pet').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'pet';
}
export function novoIdPet(nome) {
  // 8 caracteres sorteados sem viés: o id abre o perfil público, então não pode ser fácil de adivinhar
  const alfabeto = 'abcdefghjkmnpqrstuvwxyz23456789', sorte = [];
  while (sorte.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && sorte.length < 8) sorte.push(alfabeto[b % 31]);
  return `${slug(nome)}-${sorte.join('')}`;
}

// ---------------------------------------------------------------- simulação
function petsLocais() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_PETS));
    if (Array.isArray(l) && l.length) return l.filter((p) => idPetValido(p.id));
  } catch { /* usa o padrão */ }
  return [{ id: PET_PADRAO, nome: NOME_PADRAO, especie: 'cao' }];
}
function gravarPetsLocais(l) { try { localStorage.setItem(CHAVE_PETS, JSON.stringify(l)); } catch { /* ok */ } }
export function atualizarNomeLocal(id, nome, especie) {
  const l = petsLocais(), p = l.find((x) => x.id === id);
  if (p && (p.nome !== nome || (especie && p.especie !== especie))) { p.nome = nome; if (especie) p.especie = especie; gravarPetsLocais(l); }
}

// ---------------------------------------------------------------- pets do tutor
// c = conexão do abrirFirestore() ou null (simulação)
export async function listarMeusPets(c) {
  if (!c) return petsLocais();
  const uid = c.auth.currentUser?.uid;
  if (!uid) return [];
  const q = c.fs.query(c.fs.collection(c.db, 'acesso'), c.fs.where('dono', '==', uid), c.fs.limit(30));
  const snap = await c.fs.getDocs(q);
  const pets = await Promise.all(snap.docs.map(async (d) => {
    let perfil = {};
    try { const p = await c.fs.getDoc(c.fs.doc(c.db, 'perfis', d.id)); if (p.exists()) perfil = p.data(); } catch { /* sem perfil */ }
    return { id: d.id, nome: perfil.nome || d.id, especie: perfil.especie || 'cao', coleira: d.data().coleira || null };
  }));
  return pets.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function cadastrarPet(c, { nome, especie }) {
  nome = String(nome || '').trim().slice(0, 40);
  if (!nome) throw new Error('Digite o nome do pet.');
  if (!ESPECIES[especie]) especie = 'cao';
  const id = novoIdPet(nome);
  if (!c) {
    gravarPetsLocais([...petsLocais(), { id, nome, especie }]);
    try { localStorage.setItem('coleira-perfil-' + id, JSON.stringify({ nome, especie, perdido: false })); } catch { /* ok */ }
    return id;
  }
  const { fs, db, auth } = c;
  // acesso primeiro: as regras do perfil conferem que você é o dono
  await fs.setDoc(fs.doc(db, 'acesso', id), { dono: auth.currentUser.uid, coleira: null, criadoEm: fs.serverTimestamp() });
  await fs.setDoc(fs.doc(db, 'perfis', id), { nome, especie, perdido: false, atualizadoEm: fs.serverTimestamp() });
  return id;
}

// ---------------------------------------------------------------- pareamento
export function coleiraLocal(pet) { try { return localStorage.getItem(CHAVE_COLEIRA(pet)); } catch { return null; } }

// Devolve { estado: 'pareada' | 'reservado', mensagem }
export async function parearCodigo(c, pet, texto) {
  const codigo = normalizarCodigo(texto);
  if (!codigo) throw new Error('O código tem 8 letras e números, como K7M2-Q9XP (sem 0, O, 1, I ou L).');
  if (!c) {
    try { localStorage.setItem(CHAVE_COLEIRA(pet), codigo); } catch { /* ok */ }
    return { estado: 'pareada', codigo, mensagem: 'Coleira pareada (simulação).' };
  }
  const { fs, db, auth } = c;
  const uid = auth.currentUser.uid;
  const ref = fs.doc(db, 'pareamento', codigo);
  const snap = await fs.getDoc(ref);
  if (!snap.exists()) {
    // a coleira ainda não ligou: reserva o código para este pet
    await fs.setDoc(ref, { pet, dono: uid, criadoEm: fs.serverTimestamp() });
    return { estado: 'reservado', codigo, mensagem: 'Código guardado. Assim que a coleira se conectar ao Wi-Fi, o pareamento termina sozinho.' };
  }
  const d = snap.data();
  if (d.pet && (d.pet !== pet || d.dono !== uid)) {
    throw new Error(d.dono === uid
      ? 'Este código já está pareado com outro pet seu. Desfaça o pareamento nele primeiro.'
      : 'Este código já está em uso por outra pessoa. Confira se digitou certo.');
  }
  if (!d.pet) await fs.updateDoc(ref, { pet, dono: uid, pareadoEm: fs.serverTimestamp() });
  if (d.uid) {
    await fs.updateDoc(fs.doc(db, 'acesso', pet), { coleira: d.uid });
    return { estado: 'pareada', codigo, mensagem: 'Coleira pareada.' };
  }
  return { estado: 'reservado', codigo, mensagem: 'Código guardado. Assim que a coleira se conectar ao Wi-Fi, o pareamento termina sozinho.' };
}

// Acompanha reservas deste pet: quando a coleira completa com o uid, grava acesso.coleira.
// aoMudar({ codigo, pendente, pareada }) é chamada a cada mudança. Devolve a função para parar.
export function acompanharPareamento(c, pet, coleiraAtual, aoMudar) {
  if (!c) { const cod = coleiraLocal(pet); aoMudar({ codigo: cod, pendente: false, pareada: !!cod }); return () => {}; }
  const { fs, db, auth } = c;
  const q = fs.query(fs.collection(db, 'pareamento'), fs.where('dono', '==', auth.currentUser.uid), fs.where('pet', '==', pet), fs.limit(5));
  let atual = coleiraAtual;
  return fs.onSnapshot(q, async (snap) => {
    const docs = snap.docs.map((d) => ({ codigo: d.id, ...d.data() }));
    const comUid = docs.find((d) => d.uid);
    if (comUid && comUid.uid !== atual) {
      try { await fs.updateDoc(fs.doc(db, 'acesso', pet), { coleira: comUid.uid }); atual = comUid.uid; }
      catch (err) { console.error('pareamento', err); }
    }
    aoMudar({ codigo: (comUid || docs[0])?.codigo || null, pendente: !comUid && docs.length > 0, pareada: !!atual });
  }, (err) => console.error('pareamento', err));
}

export async function desparear(c, pet) {
  if (!c) { try { localStorage.removeItem(CHAVE_COLEIRA(pet)); } catch { /* ok */ } return; }
  const { fs, db, auth } = c;
  const q = fs.query(fs.collection(db, 'pareamento'), fs.where('dono', '==', auth.currentUser.uid), fs.where('pet', '==', pet), fs.limit(10));
  const snap = await fs.getDocs(q);
  await Promise.all(snap.docs.map((d) => fs.deleteDoc(d.ref)));
  await fs.updateDoc(fs.doc(db, 'acesso', pet), { coleira: null });
}
