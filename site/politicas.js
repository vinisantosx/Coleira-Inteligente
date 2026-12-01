// Versões dos Termos de uso e da Política de privacidade.
// Ao mudar o texto de termos.html ou privacidade.html de forma relevante, troque a data aqui:
// na próxima entrada, todo mundo vê "Atualizamos os termos" e precisa aceitar de novo.
export const POLITICAS = { termos: '2026-12-01', privacidade: '2026-12-01' };

export const LINK_TERMOS = 'termos.html';
export const LINK_PRIVACIDADE = 'privacidade.html';

// Regras de senha: o Firebase só exige 6 caracteres; aqui pedimos mais.
const COMUNS = new Set(['12345678', '123456789', '1234567890', '87654321', '12341234', '11111111', '00000000',
  'password', 'password1', 'senha123', 'senha1234', 'qwerty123', 'abcd1234', 'iloveyou', 'pet12345', 'vitalar1', 'vitalar123']);

// Devolve o que falta na senha (lista vazia = senha boa) e uma nota de 0 a 4 para o medidor.
export function avaliarSenha(senha, email = '') {
  const faltas = [];
  if (senha.length < 8) faltas.push('pelo menos 8 caracteres');
  if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha)) faltas.push('letras e números');
  const s = senha.toLowerCase(), usuario = String(email).toLowerCase().split('@')[0];
  if (COMUNS.has(s)) faltas.push('não ser uma senha muito usada');
  if (usuario.length >= 4 && s.includes(usuario)) faltas.push('não conter o seu e-mail');
  let nota = 0;
  if (senha.length >= 8) nota++;
  if (senha.length >= 12) nota++;
  if (/[a-zà-ÿ]/.test(senha) && /[A-ZÀ-Ý]/.test(senha)) nota++;
  if (/\d/.test(senha) && /[^A-Za-zÀ-ÿ0-9]/.test(senha)) nota++;
  if (faltas.length) nota = Math.min(nota, 1);
  return { faltas, nota };
}
