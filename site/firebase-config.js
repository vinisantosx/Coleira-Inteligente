// =============================================================
// Configuracao do Firebase e do pet
// Cole aqui o firebaseConfig do seu projeto (Console do Firebase >
// Configuracoes do projeto > Seus apps > SDK). Enquanto apiKey estiver
// como "COLE_AQUI", o site roda em MODO SIMULACAO (sem coleira).
// =============================================================
export const firebaseConfig = {
  apiKey: "AIzaSyBazAI8i1-mYeY45QlL-yxZSbJrUkpQI0M",
  authDomain: "vitalar-9e1f6.firebaseapp.com",
  databaseURL: "https://vitalar-9e1f6-default-rtdb.firebaseio.com",
  projectId: "vitalar-9e1f6",
  storageBucket: "vitalar-9e1f6.firebasestorage.app",
  messagingSenderId: "1054116022322",
  appId: "1:1054116022322:web:7f0e8a305089615da6d42b",
  measurementId: "G-35G1FLNFRF"
};
// Deve ser igual ao PET_ID do firmware (config.h)
export const PET_ID = "rex";
export const PET_NOME = "Rex";

// Area segura usada ate o tutor salvar outra pelo site
export const AREA_PADRAO = { lat: -12.249644, lng: -38.963241, raio: 50 };

// Se a coleira ficar este tempo sem enviar dados, o site avisa "sem sinal"
export const SEM_SINAL_SEGUNDOS = 60;
