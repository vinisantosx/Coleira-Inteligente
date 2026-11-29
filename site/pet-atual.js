// Qual pet este painel está mostrando.
// Um tutor pode ter vários pets: o escolhido fica salvo neste navegador e trocar de pet
// recarrega a página (assim cada módulo já nasce com o pet certo, sem misturar dados).
// Ordem: ?pet= no endereço > último pet usado neste navegador > pet padrão do firebase-config.js.
import { PET_ID as PET_PADRAO, PET_NOME as NOME_PADRAO } from './firebase-config.js';

export const CHAVE_PET = 'vitalar-pet';
export const idPetValido = (id) => typeof id === 'string' && /^[a-z0-9_-]{2,40}$/.test(id);

function escolher() {
  try {
    const daUrl = new URLSearchParams(location.search).get('pet');
    if (idPetValido(daUrl)) return daUrl;
    const salvo = localStorage.getItem(CHAVE_PET);
    if (idPetValido(salvo)) return salvo;
  } catch { /* sem armazenamento: usa o padrão */ }
  return PET_PADRAO;
}

export const PET_ID = escolher();
// nome provisório até o perfil carregar (o pet padrão mantém o nome do config)
export const PET_NOME = PET_ID === PET_PADRAO ? NOME_PADRAO : 'Seu pet';
export { PET_PADRAO };

export function trocarPet(id) {
  if (!idPetValido(id)) return;
  try { localStorage.setItem(CHAVE_PET, id); } catch { /* ok */ }
  const u = new URL(location.href);
  u.searchParams.delete('pet');
  // mesmo endereço (só o #seção muda): atribuir location.href não recarrega, então recarrega à mão
  if (u.href.split('#')[0] === location.href.split('#')[0]) location.reload();
  else location.href = u.href;
}
