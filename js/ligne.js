// Profils en ligne. Le nom et le code donnent, par dérivation lente (PBKDF2) :
// - l'adresse du profil dans la base, impossible à lister ;
// - la clé qui chiffre son contenu. La base ne voit ni nom, ni code, ni progression.
import { BASE_EN_LIGNE } from './config.js';

export const EN_LIGNE = BASE_EN_LIGNE !== '';
export const codeValide = (c) => /^\d{6}$/.test(c);

const hex = (o) => [...o].map((x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const enBase64 = (o) => {
  let s = '';
  for (const x of o) s += String.fromCharCode(x);
  return btoa(s);
};
const deBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Majuscules, accents et espaces ne comptent pas : "Léa" et "lea" sont le même nom.
const nomSimple = (nom) => nom.normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toLowerCase();

export async function deriver(nom, code) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(`${code}:${nomSimple(nom)}`), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('soit-epsilon'), iterations: 600000 }, base, 512));
  return { id: hex(bits.slice(0, 32)), cle: hex(bits.slice(32)) };
}

const cleAES = (lien) => crypto.subtle.importKey('raw', deHex(lien.cle), 'AES-GCM', false, ['encrypt', 'decrypt']);
const url = (lien) => `${BASE_EN_LIGNE}/profils/${lien.id}.json`;

async function requete(lien, options) {
  const r = await fetch(url(lien), { cache: 'no-store', signal: AbortSignal.timeout(12000), ...options });
  if (!r.ok) throw new Error(`Base en ligne : ${r.status}`);
  return r.json();
}

// null : rien à cette adresse. { fin: 'supprime' | 'deplace' } : le profil n'y est plus.
export async function lire(lien) {
  const brut = await requete(lien);
  if (brut === null) return null;
  if (brut === 'supprime' || brut === 'deplace') return { fin: brut };
  const [iv, corps] = brut.split('.').map(deBase64);
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await cleAES(lien), corps);
  return JSON.parse(new TextDecoder().decode(clair));
}
export async function ecrire(lien, contenu) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clair = new TextEncoder().encode(JSON.stringify(contenu));
  const corps = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cleAES(lien), clair));
  const body = JSON.stringify(`${enBase64(iv)}.${enBase64(corps)}`);
  // keepalive : l'envoi se termine même si l'on ferme le jeu (limité à 64 Ko par le navigateur).
  await requete(lien, { method: 'PUT', body, keepalive: body.length < 60000 });
}
export const fermer = (lien, fin) => requete(lien, { method: 'PUT', body: JSON.stringify(fin) });
