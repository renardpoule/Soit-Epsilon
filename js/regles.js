// Règles du jeu, sans interface ni stockage : tout est testable avec Node.
// Les dates sont des chaînes "AAAA-MM-JJ" (heure locale), donc comparables avec < et >.

export const EXAMENS = { analyse: '2027-01-25', algebre: '2027-01-28' };
export const INTERVALLES = [1, 1, 3, 7, 14];
export const NIVEAU_SU = 2;
export const TAILLE_PARTIE = 10;
export const TAILLE_BOSS = 5;
export const NOUVELLES_MIN = 1;
export const NOUVELLES_MAX = 40;
// Chapitres désactivés au départ (pas encore relus).
const DESACTIVES = ['algebre-3', 'algebre-4', 'algebre-5', 'algebre-6', 'algebre-7'];

/* ---------- Dates ---------- */

export function dateLocale(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const enUTC = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export function plusJours(s, n) {
  return new Date(enUTC(s) + n * 86400000).toISOString().slice(0, 10);
}
export function ecart(a, b) {
  return Math.round((enUTC(b) - enUTC(a)) / 86400000);
}
const lundi = (s) => plusJours(s, -((new Date(enUTC(s)).getUTCDay() + 6) % 7));

/* ---------- État ---------- */

export const cleChapitre = (c) => `${c.matiere}-${c.chapitre}`;

// depart : "prevu" suit le champ etat_initial des cartes et les chapitres désactivés ci-dessus,
// "zero" part de cartes toutes nouvelles et de tous les chapitres activés.
export function etatNeuf(aujourdhui, nom = 'Joueur', depart = 'prevu') {
  return {
    v: 1,
    nom,
    depart,
    debut: aujourdhui,
    cartes: {},
    jours: [],
    boss: {},
    signalees: [],
    sauvegarde: null,
    reglages: { nouvelles: 10, chapitres: {} },
  };
}

export const examenPasse = (matiere, jour) => jour >= EXAMENS[matiere];

// Prochain passage dans `n` jours, au plus tard la veille de l'examen.
// null : plus aucun jour possible avant l'examen.
export function prochaine(matiere, n, jour) {
  const veille = plusJours(EXAMENS[matiere], -1);
  if (jour >= veille) return null;
  const cible = plusJours(jour, n);
  return cible < veille ? cible : veille;
}

const initial = (etat, carte) => (etat.depart === 'zero' ? 'nouveau' : carte.etat_initial);

// Progression d'une carte : { n: niveau, du: prochain passage, vu: première vue, d: dernière vue }.
export function suivi(etat, carte) {
  const s = etat.cartes[carte.id];
  if (s) return s;
  if (initial(etat, carte) === 'su') {
    return { n: 2, du: prochaine(carte.matiere, INTERVALLES[2], etat.debut), vu: null, d: null };
  }
  return { n: 0, du: initial(etat, carte) === 'a_revoir' ? etat.debut : null, vu: null, d: null };
}

export const estActif = (etat, cle) => etat.reglages.chapitres[cle] ?? (etat.depart === 'zero' || !DESACTIVES.includes(cle));
const enJeu = (etat, c, jour) => estActif(etat, cleChapitre(c)) && !examenPasse(c.matiere, jour);
const estDue = (s, jour) => s.du !== null && s.du <= jour;

// `t` : instant de la note, pour départager deux appareils (voir fusionner).
function ranger(etat, carte, s, t) {
  if (t) s.t = t;
  etat.cartes[carte.id] = s;
}

// Note une carte du mode 1 : "rate", "presque" ou "su".
// Une carte revue avant sa date peut descendre, mais pas monter : sinon il suffirait
// de rejouer dix fois la même carte le même jour pour la croire sue.
export function noter(etat, carte, note, jour, t) {
  const s = { ...suivi(etat, carte) };
  const enAvance = s.vu !== null && !estDue(s, jour);
  if (note === 'rate') {
    s.n = 0;
    s.du = prochaine(carte.matiere, 1, jour);
  } else if (note === 'presque') {
    s.du = prochaine(carte.matiere, 1, jour);
  } else if (!enAvance) {
    s.n = Math.min(4, s.n + 1);
    s.du = prochaine(carte.matiere, INTERVALLES[s.n], jour);
  }
  s.vu ??= jour;
  s.d = jour;
  ranger(etat, carte, s, t);
}

// Énoncé à vérifier manqué : la carte redescend au niveau 0 du mode 1.
export function redescendre(etat, carte, jour, t) {
  const s = { ...suivi(etat, carte) };
  if (!estDue(s, jour)) s.du = prochaine(carte.matiere, 1, jour);
  s.n = 0;
  ranger(etat, carte, s, t);
}

/* ---------- Choix des cartes ---------- */

const rangMatiere = { analyse: 0, algebre: 1 };
const ordreNouvelles = (a, b) =>
  a.priorite - b.priorite || rangMatiere[a.matiere] - rangMatiere[b.matiere] || a.chapitre - b.chapitre;

export function melanger(liste, alea = Math.random) {
  const t = [...liste];
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

// Ce qui attend aujourd'hui.
export function menu(cartes, etat, jour) {
  const jeu = cartes.filter((c) => enJeu(etat, c, jour));
  const premieres = [];
  const revisions = [];
  const nouvelles = [];
  for (const c of jeu) {
    const s = suivi(etat, c);
    if (s.vu === null && initial(etat, c) === 'nouveau') {
      nouvelles.push(c);
    } else if (estDue(s, jour)) {
      (s.vu === null && initial(etat, c) === 'a_revoir' ? premieres : revisions).push(c);
    }
  }
  premieres.sort(ordreNouvelles);
  nouvelles.sort(ordreNouvelles);
  const vuesAujourdhui = cartes.filter(
    (c) => initial(etat, c) === 'nouveau' && etat.cartes[c.id]?.vu === jour,
  ).length;
  const quota = Math.max(0, etat.reglages.nouvelles - vuesAujourdhui);
  return { premieres, revisions, nouvelles: nouvelles.slice(0, quota), resteNouvelles: nouvelles.length, quota };
}

const verifiables = (cartes, etat, jour) =>
  cartes.filter((c) => enJeu(etat, c, jour) && suivi(etat, c).vu !== null);

export const nbVerifiables = (cartes, etat, jour) => verifiables(cartes, etat, jour).length;

const itemCarte = (c) => ({ t: 'carte', id: c.id });
const itemVerif = (c, alea, piege = alea() < 0.5) => ({ t: 'verif', id: c.id, piege });

// Partie normale : 10 passages, dont 2 énoncés à vérifier dès que des cartes ont déjà été vues.
export function composerPartie(cartes, etat, jour, alea = Math.random) {
  const m = menu(cartes, etat, jour);
  const revisions = melanger(m.revisions, alea).sort((a, b) => {
    const x = suivi(etat, a);
    const y = suivi(etat, b);
    return x.du < y.du ? -1 : x.du > y.du ? 1 : x.n - y.n;
  });
  const vues = verifiables(cartes, etat, jour);
  const place = TAILLE_PARTIE - Math.min(2, vues.length);

  // 1. Les cartes "à revoir" de départ passent avant tout.
  const choix = m.premieres.slice(0, place);
  // 2. Révisions et nouvelles se partagent le reste : jusqu'à 5 nouvelles par partie,
  //    pour que les révisions ne bloquent jamais la découverte du programme.
  if (m.premieres.length < place) {
    const reste = place - choix.length;
    const nb = Math.min(m.nouvelles.length, reste, Math.max(5, reste - revisions.length));
    const nouvelles = m.nouvelles.slice(0, nb);
    const rev = revisions.slice(0, reste - nb);
    while (nouvelles.length || rev.length) {
      const p = rev.length / (rev.length + nouvelles.length);
      choix.push(alea() < p ? rev.shift() : nouvelles.shift());
    }
  }
  // 3. S'il reste de la place : entraînement sur des cartes déjà vues, les moins bien sues d'abord.
  if (choix.length < place) {
    const rienDeDu = choix.length === 0;
    const pris = new Set(choix.map((c) => c.id));
    const extra = melanger(vues, alea)
      .filter((c) => !pris.has(c.id) && (rienDeDu || suivi(etat, c).d !== jour))
      .sort((a, b) => {
        const x = suivi(etat, a);
        const y = suivi(etat, b);
        return (x.d === jour) - (y.d === jour) || x.n - y.n;
      });
    choix.push(...extra.slice(0, place - choix.length));
  }

  const items = choix.map(itemCarte);
  // Énoncés à vérifier : de préférence des cartes qui ne sont pas dans la partie.
  const pris = new Set(choix.map((c) => c.id));
  const candidats = melanger(vues.filter((c) => !pris.has(c.id)), alea).slice(0, TAILLE_PARTIE - place);
  candidats.forEach((c, k) => {
    const pos = 4 + 5 * k;
    if (items.length >= pos) items.splice(pos, 0, itemVerif(c, alea));
  });
  return items;
}

export function composerErreurs(cartes, etat, jour, alea = Math.random) {
  return melanger(verifiables(cartes, etat, jour), alea)
    .slice(0, TAILLE_PARTIE)
    .map((c) => itemVerif(c, alea));
}

/* ---------- Boss ---------- */

export function bossDebloque(cartes, etat, cle) {
  return cartes.every((c) => cleChapitre(c) !== cle || suivi(etat, c).n >= NIVEAU_SU);
}

export function composerBoss(cartes, etat, cle, alea = Math.random) {
  const duChapitre = melanger(cartes.filter((c) => cleChapitre(c) === cle), alea);
  const items = duChapitre.slice(0, TAILLE_BOSS).map(itemCarte);
  // Petit chapitre : ses pièges, puis des cartes déjà vues ailleurs.
  for (const c of duChapitre) {
    if (items.length < TAILLE_BOSS && suivi(etat, c).vu !== null) items.push(itemVerif(c, alea, true));
  }
  const ailleurs = melanger(
    cartes.filter((c) => cleChapitre(c) !== cle && suivi(etat, c).vu !== null),
    alea,
  );
  while (items.length < TAILLE_BOSS && ailleurs.length) items.push(itemCarte(ailleurs.pop()));
  return items;
}

/* ---------- Série de jours ---------- */

// Un jour manqué par semaine (lundi à dimanche) est couvert par le joker.
export function serie(jours, jour) {
  const joues = new Set(jours);
  const premier = [...joues].sort()[0];
  const semaines = new Set();
  let attente = [];
  let total = 0;
  let jokerCetteSemaine = false;
  if (premier) {
    for (let j = joues.has(jour) ? jour : plusJours(jour, -1); j >= premier; j = plusJours(j, -1)) {
      if (joues.has(j)) {
        total++;
        if (attente.some((x) => lundi(x) === lundi(jour))) jokerCetteSemaine = true;
        attente = [];
      } else {
        const s = lundi(j);
        if (semaines.has(s)) break;
        semaines.add(s);
        attente.push(j);
      }
    }
  }
  return { total, jokerUtilise: jokerCetteSemaine, joueAujourdhui: joues.has(jour) };
}

/* ---------- Prévision ---------- */

function dernieresVues(cartes, etat, jour, parJour, toutes) {
  const jeu = cartes.filter((c) => !examenPasse(c.matiere, jour) && (toutes || estActif(etat, cleChapitre(c))));
  const fin = {};
  const pousser = (c, d) => {
    if (!fin[c.matiere] || d > fin[c.matiere]) fin[c.matiere] = d;
  };
  const deja = cartes.filter((c) => initial(etat, c) === 'nouveau' && etat.cartes[c.id]?.vu === jour).length;
  const q0 = Math.max(0, parJour - deja);
  const nouvelles = [];
  for (const c of jeu) {
    const s = suivi(etat, c);
    if (s.vu !== null) continue;
    if (initial(etat, c) === 'nouveau') nouvelles.push(c);
    else pousser(c, s.du && s.du > jour ? s.du : jour);
  }
  nouvelles.sort(ordreNouvelles).forEach((c, i) => {
    pousser(c, plusJours(jour, i < q0 ? 0 : 1 + Math.floor((i - q0) / parJour)));
  });
  return fin;
}

// Date à laquelle chaque carte aura été vue une fois, et matières en retard sur leur examen.
export function prevision(cartes, etat, jour, toutes = false) {
  const enRetard = (fin) => Object.keys(fin).filter((m) => fin[m] >= EXAMENS[m]);
  const fin = dernieresVues(cartes, etat, jour, etat.reglages.nouvelles, toutes);
  const retard = enRetard(fin);
  let conseil = null;
  if (retard.length) {
    for (let q = etat.reglages.nouvelles + 1; q <= NOUVELLES_MAX && !conseil; q++) {
      if (!enRetard(dernieresVues(cartes, etat, jour, q, toutes)).length) conseil = q;
    }
  }
  return { date: Object.values(fin).sort().pop() ?? null, fin, retard, conseil };
}

/* ---------- Un profil sur plusieurs appareils ---------- */

// Texte identique pour deux objets de même contenu, quel que soit l'ordre des clés.
export const canon = (x) => JSON.stringify(x, (_, v) =>
  (v !== null && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

const plusRecent = (a, b, ta = 0, tb = 0) => (ta !== tb ? (ta > tb ? a : b) : canon(a) >= canon(b) ? a : b);

// Réunit deux versions d'un même profil, sans rien perdre : pour chaque carte, la note la plus
// récente ; tous les jours joués ; tous les boss. L'ordre des deux versions ne change rien.
export function fusionner(a, b) {
  const r = structuredClone(plusRecent(a, b, a.maj, b.maj)); // nom, réglages, signalements
  r.debut = a.debut < b.debut ? a.debut : b.debut;
  r.jours = [...new Set([...a.jours, ...b.jours])].sort();
  r.cartes = {};
  for (const id of Object.keys({ ...a.cartes, ...b.cartes }).sort()) {
    const x = a.cartes[id];
    const y = b.cartes[id];
    r.cartes[id] = structuredClone(x && y ? plusRecent(x, y, x.t, y.t) : x ?? y);
  }
  r.boss = {};
  for (const k of Object.keys({ ...a.boss, ...b.boss }).sort()) {
    r.boss[k] = [a.boss[k], b.boss[k]].filter(Boolean).sort().pop();
  }
  return r;
}

/* ---------- Sauvegarde ---------- */

const estDate = (x) => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const NOM_MAX = 20;
export const nomValide = (x) => typeof x === 'string' && x === x.trim() && x.length > 0 && x.length <= NOM_MAX;

// Vérifie qu'un objet lu dans un fichier est bien une progression utilisable.
export function estValide(e) {
  return (
    estObjet(e) && e.v === 1 && estDate(e.debut) &&
    (e.maj === undefined || Number.isFinite(e.maj)) &&
    nomValide(e.nom) && ['prevu', 'zero'].includes(e.depart) &&
    estObjet(e.cartes) &&
    Object.values(e.cartes).every(
      (s) => estObjet(s) && Number.isInteger(s.n) && s.n >= 0 && s.n <= 4 &&
        [s.du, s.vu, s.d].every((x) => x === null || estDate(x)) &&
        (s.t === undefined || Number.isFinite(s.t)),
    ) &&
    Array.isArray(e.jours) && e.jours.every(estDate) &&
    estObjet(e.boss) && Object.values(e.boss).every(estDate) &&
    Array.isArray(e.signalees) && e.signalees.every((x) => typeof x === 'string') &&
    (e.sauvegarde === null || estDate(e.sauvegarde)) &&
    estObjet(e.reglages) &&
    Number.isInteger(e.reglages.nouvelles) &&
    e.reglages.nouvelles >= NOUVELLES_MIN && e.reglages.nouvelles <= NOUVELLES_MAX &&
    estObjet(e.reglages.chapitres) &&
    Object.values(e.reglages.chapitres).every((x) => typeof x === 'boolean')
  );
}
