// Un joueur = un profil, avec sa propre progression et sa propre partie en cours.
// Tout reste sur l'appareil. Les clés sont préfixées, car tous les sites
// d'un même compte github.io partagent le même espace de stockage.
import { estValide } from './regles.js';

const PREFIXE = 'soit-epsilon:';
const CLE_LISTE = `${PREFIXE}profils`;
const CLE_SESSION = `${PREFIXE}session`;
export const cleEtat = (id) => `${PREFIXE}progression:${id}`;
const cleLien = (id) => `${PREFIXE}lien:${id}`;
const CLE_RESTER = `${PREFIXE}rester`;
const clePartie = (id) => `${PREFIXE}partie:${id}`;

function lire(cle) {
  try {
    return JSON.parse(localStorage.getItem(cle));
  } catch {
    return null;
  }
}
function ecrire(cle, valeur) {
  try {
    if (valeur === null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, JSON.stringify(valeur));
    return true;
  } catch {
    return false;
  }
}

const ids = () => {
  const l = lire(CLE_LISTE);
  return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
};
export function chargerEtat(id) {
  const e = lire(cleEtat(id));
  return estValide(e) ? e : null;
}
// Les profils de l'appareil : [{ id, etat }].
export const profils = () => ids().map((id) => ({ id, etat: chargerEtat(id) })).filter((p) => p.etat);

// Renvoie l'identifiant du nouveau profil, ou null si l'appareil refuse d'enregistrer.
export function creerProfil(etat) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return ecrire(cleEtat(id), etat) && ecrire(CLE_LISTE, [...ids(), id]) ? id : null;
}
export function supprimerProfil(id) {
  ecrire(CLE_LISTE, ids().filter((x) => x !== id));
  ecrire(cleEtat(id), null);
  ecrire(clePartie(id), null);
  ecrire(cleLien(id), null);
  if (lire(CLE_RESTER) === id) ecrire(CLE_RESTER, null);
}
export const enregistrerEtat = (id, etat) => ecrire(cleEtat(id), etat);
export const chargerPartie = (id) => lire(clePartie(id));
export const enregistrerPartie = (id, partie) => ecrire(clePartie(id), partie);

// Ce qui relie un profil à son nom et son code : { uid, id, cle, epoque, perime }.
// Le code lui-même n'est jamais enregistré.
export const chargerLien = (id) => lire(cleLien(id));
export const enregistrerLien = (id, lien) => ecrire(cleLien(id), lien);
// Le profil ouvert sans redemander le code ("rester connecté").
export const resterConnecte = () => lire(CLE_RESTER);
export const choisirRester = (id) => ecrire(CLE_RESTER, id);

// Le joueur choisi, gardé tant que l'application reste ouverte (même si la page se recharge).
export const joueurSession = () => {
  try { return sessionStorage.getItem(CLE_SESSION); } catch { return null; }
};
export const retenirJoueur = (id) => {
  try { if (id) sessionStorage.setItem(CLE_SESSION, id); else sessionStorage.removeItem(CLE_SESSION); } catch { /* sans gravité : on redemandera */ }
};

export function demanderPersistance() {
  navigator.storage?.persist?.().catch(() => {});
}

// Sur téléphone : feuille de partage ("Enregistrer dans Fichiers"). Ailleurs : téléchargement.
// Renvoie false si l'utilisateur annule.
export async function exporter(etat, jour) {
  const texte = JSON.stringify(etat, null, 1);
  const joueur = etat.nom.normalize('NFD').replace(/[^a-z0-9]+/gi, '').toLowerCase();
  const nom = `${['soit-epsilon', joueur, jour].filter(Boolean).join('-')}.json`;
  const fichier = new File([texte], nom, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(fichier);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

export async function lireFichier(fichier) {
  try {
    const e = JSON.parse(await fichier.text());
    return estValide(e) ? e : null;
  } catch {
    return null;
  }
}
