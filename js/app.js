import * as R from './regles.js';
import * as S from './stockage.js';
import { rendre, ajuster } from './maths.js';
import { VERSION } from './version.js';

const TITRES = {
  'analyse-1': 'Ensembles et fonctions',
  'analyse-2': 'Nombres réels',
  'analyse-3': 'Suites',
  'analyse-4': 'Limites et continuité',
  'analyse-5': 'Dérivation',
  'analyse-6': 'Intégration',
  'analyse-7': 'Fonctions usuelles',
  'analyse-8': 'Convexité',
  'algebre-1': 'Corps, complexes, systèmes',
  'algebre-2': 'Espaces vectoriels',
  'algebre-3': 'Applications linéaires',
  'algebre-4': 'Matrices',
  'algebre-5': 'Déterminant',
  'algebre-6': 'Diagonalisation',
  'algebre-7': 'Espaces euclidiens',
};
const MATIERES = { analyse: 'Analyse', algebre: 'Algèbre' };
const NOTES = { rate: 'Raté', presque: 'Presque', su: 'Su' };

const $ = (s) => document.querySelector(s);
const haut = $('#haut');
const vue = $('#vue');
const bas = $('#bas');
const dialogue = $('#dialogue');

let cartes = [];
let parId = new Map();
let joueur = null; // identifiant du profil en cours
let etat = null; // sa progression
let partie = null; // { type, cle, date, items, i, etape, fautes, reponse }
let ecran = 'accueil';
let bossVise = null;
let majEnAttente = false;
let stockageOK = true;

const jour = () => R.dateLocale();
const pluriel = (n, un, des = `${un}s`) => `${n} ${n > 1 ? des : un}`;
function dateFr(s, long = false) {
  const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const t = d.toLocaleDateString('fr-FR', { weekday: long ? 'long' : undefined, day: 'numeric', month: 'long' });
  return t.replace(/\b1 (?=\p{L})/u, '1er ');
}
const echapper = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function sauver() {
  if (!joueur) return;
  const a = S.enregistrerEtat(joueur, etat);
  const b = S.enregistrerPartie(joueur, partie);
  stockageOK = a && b;
}

/* ---------- Dessins à la craie ---------- */

// Un trait par carte, d'autant plus haut que la carte est sue. Un point : jamais vue.
function traits(liste, pas, hauteur) {
  const h = [0.2, 0.36, 0.58, 0.79, 1];
  let d = '';
  let sus = '';
  let points = '';
  liste.forEach((c, i) => {
    const s = R.suivi(etat, c);
    const x = i * pas + pas / 2;
    // Petite irrégularité, fixe pour chaque carte.
    const k = ((i * 7919) % 13) / 13 - 0.5;
    if (s.vu === null && s.n === 0) {
      points += `<circle cx="${x.toFixed(1)}" cy="${hauteur - 1.5}" r="${Math.min(1.3, pas / 3)}"/>`;
      return;
    }
    const y = hauteur - 1 - h[s.n] * (hauteur - 3);
    const trait = `M${(x + k).toFixed(1)} ${(hauteur - 1).toFixed(1)}L${(x + k + pas * 0.12).toFixed(1)} ${(y + k).toFixed(1)}`;
    if (s.n >= R.NIVEAU_SU) sus += trait;
    else d += trait;
  });
  const l = liste.length * pas;
  const e = Math.min(2.6, pas * 0.6);
  return `<svg class="traits" viewBox="0 0 ${l} ${hauteur}" style="--l:${l}px" aria-hidden="true">
    <g class="t-points">${points}</g><path class="t-encours" stroke-width="${e}" d="${d}"/><path class="t-sus" stroke-width="${e}" d="${sus}"/></svg>`;
}
const nbSues = (liste) => liste.filter((c) => R.suivi(etat, c).n >= R.NIVEAU_SU).length;

/* ---------- Écrans hors partie ---------- */

const ONGLETS = [['accueil', 'Jouer'], ['progression', 'Progression'], ['reglages', 'Réglages']];
const onglets = () => `<nav class="onglets" aria-label="Écrans">${ONGLETS.map(
  ([id, nom]) => `<button data-a="aller" data-v="${id}"${ecran === id ? ' aria-current="page"' : ''}>${nom}</button>`,
).join('')}</nav>`;

function compteARebours(m) {
  const n = R.ecart(jour(), R.EXAMENS[m]);
  if (n < 0) return 'passé';
  if (n === 0) return 'aujourd\'hui';
  return n === 1 ? 'demain' : `dans ${n} jours`;
}

function textePrevision() {
  const p = R.prevision(cartes, etat, jour());
  const tout = R.prevision(cartes, etat, jour(), true);
  const off = cartes.filter((c) => !R.estActif(etat, R.cleChapitre(c)) && !R.examenPasse(c.matiere, jour()));
  const resteOff = off.some((c) => R.suivi(etat, c).vu === null);
  let t = p.date === null
    ? '<p>Toutes les cartes de tes chapitres activés ont été vues au moins une fois.</p>'
    : `<p>À ${pluriel(etat.reglages.nouvelles, 'nouvelle carte', 'nouvelles cartes')} par jour, tu auras tout vu une première fois le <strong>${dateFr(p.date, true)}</strong>.</p>`;
  if (resteOff) {
    t += `<p class="discret">Sans compter ${pluriel(off.length, 'carte')} dans tes chapitres désactivés. Avec elles : le ${dateFr(tout.date, true)}.</p>`;
  }
  const q = p.retard.length ? p : tout;
  if (q.retard.length) {
    const quoi = q.retard.map((m) => `l'examen d'${MATIERES[m].toLowerCase()}`).join(' et ');
    t = `<p class="alerte">${q === p ? 'C\'est trop tard' : 'Avec les chapitres désactivés, ce serait trop tard'} pour ${quoi}. ${
      q.conseil ? `Il faut ${q.conseil} nouvelles cartes par jour.` : 'Même au maximum de nouvelles cartes par jour, il en restera.'
    }</p>${t}`;
  }
  return t;
}

function voirAccueil() {
  const m = R.menu(cartes, etat, jour());
  const aRevoir = m.premieres.length + m.revisions.length;
  const s = R.serie(etat.jours, jour());
  const finis = Object.keys(MATIERES).every((x) => R.examenPasse(x, jour()));
  const verifs = R.nbVerifiables(cartes, etat, jour());
  const boulot = [
    aRevoir && `${aRevoir} à revoir`,
    m.nouvelles.length && pluriel(m.nouvelles.length, 'nouvelle'),
  ].filter(Boolean).join(', ');

  haut.innerHTML = '';
  vue.innerHTML = `
    <div class="rang"><h1 class="titre">Soit ${rendre('$\\varepsilon > 0$')}</h1>
      <button class="lien joueur" data-a="aller" data-v="profils" aria-label="Changer de joueur, ${echapper(etat.nom)} joue">${echapper(etat.nom)}</button></div>
    <p class="serie">${s.total ? `<span><strong>${pluriel(s.total, 'jour')}</strong> d'affilée</span>` : 'Une partie, et ta série commence.'}${
      s.total ? `<span class="discret">${s.jokerUtilise ? 'Joker de la semaine utilisé' : 'Joker de la semaine disponible'}</span>` : ''}</p>
    ${stockageOK ? '' : '<p class="alerte">Ta progression ne peut pas être enregistrée : le stockage du navigateur est plein ou bloqué. Exporte-la depuis les réglages.</p>'}
    ${Object.keys(MATIERES).map((mat) => {
      const liste = cartes.filter((c) => c.matiere === mat);
      return `<button class="matiere ${mat}" data-a="aller" data-v="progression">
        <span class="tete"><span class="nom">${MATIERES[mat]}</span><span>${dateFr(R.EXAMENS[mat], true)}, ${compteARebours(mat)}</span></span>
        ${traits(liste, 2.8, 34)}
        <span class="compte">${nbSues(liste)} sues sur ${liste.length}</span></button>`;
    }).join('')}
    <div class="note">${finis ? '<p>Les deux examens sont passés.</p>' : textePrevision()}</div>`;
  const reprise = partie && `Reprendre (${Math.min(partie.i + 1, partie.items.length)} sur ${partie.items.length})`;
  bas.innerHTML = `
    <p class="menu">${finis ? '' : boulot ? `Aujourd'hui : ${boulot}.` : verifs ? 'Tout est fait pour aujourd\'hui. Tu peux continuer pour t\'entraîner.' : 'Rien à jouer aujourd\'hui avec ces chapitres.'}${verifs || finis ? '' : '<br><span class="discret">"Trouve l\'erreur" s\'ouvre dès ta première carte vue.</span>'}</p>
    <div class="boutons">
      <button class="second" data-a="erreurs" ${verifs ? '' : 'disabled'}>Trouve l'erreur</button>
      <button class="principal" data-a="${partie ? 'reprendre' : 'jouer'}" ${partie || boulot || verifs ? '' : 'disabled'}>${reprise || 'Jouer'}</button>
    </div>${onglets()}`;
}

function voirProgression() {
  haut.innerHTML = '';
  vue.innerHTML = `<h1 class="titre">Progression</h1>
    <p class="discret">Un trait par carte : plus il est haut, mieux tu la sais. En couleur, les cartes sues (niveau 2 et plus). Un point : pas encore vue.</p>
    ${Object.keys(MATIERES).map((mat) => {
      const liste = cartes.filter((c) => c.matiere === mat);
      const chapitres = [...new Set(liste.map((c) => c.chapitre))].sort((a, b) => a - b);
      const reste = liste.length - nbSues(liste);
      return `<section class="${mat}"><header class="tete"><h2>${MATIERES[mat]}</h2><p>${dateFr(R.EXAMENS[mat], true)}, ${compteARebours(mat)}<br>${
        reste ? `encore ${pluriel(reste, 'carte')} à savoir` : 'tout est su'}</p></header>
        <ul class="chapitres">${chapitres.map((n) => ligneChapitre(mat, n, liste)).join('')}</ul></section>`;
    }).join('')}`;
  bas.innerHTML = onglets();
}
function ligneChapitre(mat, n, toutes) {
  const cle = `${mat}-${n}`;
  const liste = toutes.filter((c) => c.chapitre === n);
  const sues = nbSues(liste);
  const actif = R.estActif(etat, cle);
  const boss = etat.boss[cle];
  const ouvert = R.bossDebloque(cartes, etat, cle);
  const manque = liste.length - sues;
  return `<li class="${actif ? '' : 'inactif'}">
    <div class="rang"><h3><span class="num">${n}</span> ${TITRES[cle] ?? `Chapitre ${n}`}</h3>
      <button class="bascule" role="switch" aria-checked="${actif}" data-a="chapitre" data-v="${cle}" aria-label="Chapitre ${n} d'${MATIERES[mat].toLowerCase()} activé"><span></span></button></div>
    <div class="rang">${traits(liste, 12, 26)}<span class="compte">${sues} / ${liste.length}</span></div>
    <div class="rang boss">${boss ? `<span class="cqfd">C.Q.F.D. ∎</span><span>boss vaincu le ${dateFr(boss)}</span>` : ''}
      ${ouvert ? `<button class="lien" data-a="viser" data-v="${cle}">${boss ? 'Le rejouer' : 'Affronter le boss'}</button>`
        : boss ? '' : `<span>Boss : encore ${pluriel(manque, 'carte')} à savoir</span>`}</div></li>`;
}

function voirBoss() {
  const [mat, n] = bossVise.split('-');
  haut.innerHTML = '<button class="quitter" data-a="aller" data-v="progression" aria-label="Retour">✕</button>';
  vue.innerHTML = `<div class="centre ${mat}"><p class="sur">${MATIERES[mat]}, chapitre ${n}</p>
    <h1 class="titre">Boss</h1><p class="grand">${TITRES[bossVise] ?? ''}</p>
    <p>5 cartes du chapitre d'affilée, sans aucune erreur.<br>"Presque" compte comme une erreur.</p></div>`;
  bas.innerHTML = '<div class="boutons"><button class="principal" data-a="boss">Commencer</button></div>';
}

function voirReglages() {
  const sig = etat.signalees.map((id) => parId.get(id)).filter(Boolean);
  haut.innerHTML = '';
  vue.innerHTML = `<h1 class="titre">Réglages</h1>
    <section><h2>Profil</h2>
      <p><strong>${echapper(etat.nom)}</strong>. Les réglages et la sauvegarde ci-dessous sont ceux de ce profil.</p>
      <div class="boutons"><button class="second" data-a="renommer">Renommer</button><button class="second" data-a="aller" data-v="profils">Changer</button></div>
      <button class="lien" data-a="supprimer">Supprimer ce profil</button></section>
    <section><h2>Nouvelles cartes par jour</h2>
      <div class="pas"><button data-a="nouvelles" data-v="-1" aria-label="Une de moins" ${etat.reglages.nouvelles <= R.NOUVELLES_MIN ? 'disabled' : ''}>−</button>
      <output>${etat.reglages.nouvelles}</output>
      <button data-a="nouvelles" data-v="1" aria-label="Une de plus" ${etat.reglages.nouvelles >= R.NOUVELLES_MAX ? 'disabled' : ''}>+</button></div>
      ${textePrevision()}</section>
    <section><h2>Sauvegarde</h2>
      <p>Ta progression reste sur cet appareil. Safari peut effacer les données d'un site peu utilisé : exporte-la de temps en temps. Le même fichier sert à passer du téléphone à l'ordinateur.</p>
      <p class="discret">${etat.sauvegarde ? `Dernier export le ${dateFr(etat.sauvegarde)}.` : 'Pas encore exportée.'}</p>
      <div class="boutons"><button class="second" data-a="importer">Importer</button><button class="second" data-a="exporter">Exporter</button></div>
      <input type="file" id="fichier" accept=".json,application/json" hidden></section>
    <section><h2>Cartes signalées</h2>
      ${sig.length ? `<ul class="signalees">${sig.map((c) => `<li><span class="enonce">${rendre(c.question)}<small>${c.id}, ${refTexte(c)}</small></span>
        <button class="lien" data-a="oublier" data-v="${c.id}">Retirer</button></li>`).join('')}</ul>
        <button class="second" data-a="copier">Copier la liste</button>`
        : '<p>Aucune. Le bouton "Signaler cette carte" est sous chaque réponse.</p>'}</section>
    <p class="discret">Version ${VERSION}</p>`;
  bas.innerHTML = onglets();
}

/* ---------- Profils ---------- */

function voirProfils() {
  haut.innerHTML = joueur ? '<button class="quitter" data-a="aller" data-v="accueil" aria-label="Retour">✕</button>' : '';
  vue.innerHTML = `<h1 class="titre">Qui joue ?</h1>
    <ul class="profils">${S.profils().map(({ id, etat: e }) => {
      const s = R.serie(e.jours, jour());
      const sues = cartes.filter((c) => R.suivi(e, c).n >= R.NIVEAU_SU).length;
      return `<li><button data-a="entrer" data-v="${id}"${id === joueur ? ' aria-current="true"' : ''}><span class="nom">${echapper(e.nom)}</span>
        <span class="discret">${pluriel(sues, 'carte sue', 'cartes sues')}<br>${s.total ? `${pluriel(s.total, 'jour')} d'affilée` : 'pas de série en cours'}</span></button></li>`;
    }).join('')}</ul>`;
  bas.innerHTML = '<div class="boutons"><button class="second" data-a="aller" data-v="nouveau">Nouveau profil</button></div>';
}

function voirNouveau() {
  const compte = (x) => cartes.filter((c) => c.etat_initial === x).length;
  haut.innerHTML = S.profils().length ? '<button class="quitter" data-a="aller" data-v="profils" aria-label="Retour">✕</button>' : '';
  vue.innerHTML = `<h1 class="titre">Nouveau profil</h1>
    <p>Chaque profil a sa progression, sa série et ses réglages. Tout reste sur cet appareil.</p>
    <section><label for="nom">Ton prénom ou ton pseudo</label>
      <input id="nom" type="text" maxlength="${R.NOM_MAX}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">
      <p class="alerte" id="souci" role="alert"></p></section>
    <section class="departs"><h2>D'où pars-tu ?</h2>
      <button class="second" data-a="creer" data-v="zero">De zéro<span>Toutes les cartes sont nouvelles, tous les chapitres sont activés.</span></button>
      <button class="second" data-a="creer" data-v="prevu">Départ préparé<span>${compte('su')} cartes déjà sues, ${compte('a_revoir')} à revoir en premier, algèbre 3 à 7 désactivés.</span></button></section>
    <p><button class="lien" data-a="importer">Importer une sauvegarde</button></p>
    <input type="file" id="fichier" accept=".json,application/json" hidden>`;
  bas.innerHTML = '';
}

const nomPris = (nom, sauf = null) =>
  S.profils().some((p) => p.id !== sauf && p.etat.nom.toLowerCase() === nom.toLowerCase());
// Le problème du nom, ou une chaîne vide s'il convient.
const souciNom = (nom, sauf) =>
  (!nom ? 'Écris d\'abord un nom.' : nomPris(nom, sauf) ? 'Ce nom est déjà pris sur cet appareil.' : '');

// Une partie interrompue se reprend le jour même.
function lirePartie(id) {
  const p = S.chargerPartie(id);
  return p && p.date === jour() && p.items?.every((it) => parId.has(it.id)) ? p : null;
}
function entrer(id) {
  const e = S.chargerEtat(id);
  if (!e) return aller('profils');
  joueur = id;
  etat = e;
  bilan = null;
  bossVise = null;
  partie = lirePartie(id);
  S.retenirJoueur(id);
  aller('accueil');
}
function ajouterProfil(e) {
  const id = S.creerProfil(e);
  if (!id) return informer('Le navigateur refuse d\'enregistrer sur cet appareil (navigation privée ou stockage plein).');
  S.demanderPersistance();
  entrer(id);
}
function quitterProfil() {
  joueur = null;
  etat = null;
  partie = null;
  aller(S.profils().length ? 'profils' : 'nouveau');
}

/* ---------- Partie ---------- */

const refTexte = (c) => `${MATIERES[c.matiere].toLowerCase()}, chap. ${c.chapitre}, ${c.ref}`.replace(/, Chapitre \d+$/, '');

function commencer(type, items, cle = null) {
  if (!items.length) return aller('accueil');
  partie = { type, cle, date: jour(), items, i: 0, etape: '', fautes: [] };
  presenter();
}
// Prépare l'item courant, ou termine la partie.
function presenter() {
  const it = partie.items[partie.i];
  if (!it) return finir();
  partie.etape = it.t === 'carte' ? 'recto' : 'enonce';
  delete partie.reponse;
  sauver();
  aller('partie');
}
function etape(e) {
  partie.etape = e;
  sauver();
  afficher(true);
}

function barre() {
  return `<div class="barre"><button class="quitter" data-a="pause" aria-label="Quitter la partie">✕</button>
    <div class="marques" role="img" aria-label="Carte ${partie.i + 1} sur ${partie.items.length}">${partie.items.map(
      (it, k) => `<i class="${it.r ?? ''}${k === partie.i ? ' ici' : ''}"></i>`).join('')}</div></div>`;
}
const pied = (c) => `<p class="ref">${refTexte(c)}<button class="lien" data-a="signaler" data-v="${c.id}" aria-pressed="${etat.signalees.includes(c.id)}">${
  etat.signalees.includes(c.id) ? 'Carte signalée' : 'Signaler cette carte'}</button></p>`;
const bouton = (a, v, texte, classe = 'second') => `<button class="${classe}" data-a="${a}" data-v="${v}">${texte}</button>`;

function voirPartie() {
  const it = partie.items[partie.i];
  const c = parId.get(it.id);
  const question = `<h1 class="question enonce">${rendre(c.question)}</h1>`;
  haut.innerHTML = barre();
  vue.className = `jeu ${partie.etape}`;
  switch (partie.etape) {
    case 'recto': // La question, rien d'autre.
      vue.innerHTML = question;
      bas.innerHTML = `<div class="boutons">${bouton('retourner', '', 'Voir la réponse', 'principal')}</div>`;
      break;
    case 'verso':
      vue.innerHTML = `${question}<div class="reponse enonce ecrit">${rendre(c.reponse)}</div>${pied(c)}`;
      bas.innerHTML = `<div class="boutons notes">${Object.entries(NOTES).map(([v, t]) => bouton('noter', v, t, v)).join('')}</div>`;
      break;
    case 'enonce':
      vue.innerHTML = `<p class="sur">Juste ou piégé ?</p>${question}<div class="reponse enonce">${rendre(it.piege ? c.piege.texte : c.reponse)}</div>`;
      bas.innerHTML = `<div class="boutons">${bouton('juger', 'piege', 'Piégé')}${bouton('juger', 'juste', 'Juste')}</div>`;
      break;
    case 'cherche':
      vue.innerHTML = `<p class="sur">Piégé, oui. Où est l'erreur ?</p>${question}<div class="reponse enonce">${rendre(c.piege.texte)}</div>`;
      bas.innerHTML = `<div class="boutons">${bouton('verite', '', 'Voir l\'erreur', 'principal')}</div>`;
      break;
    case 'verite': {
      const { reponse } = partie;
      const bon = (reponse === 'piege') === it.piege;
      let verdict = it.piege ? 'Non, il était piégé.' : 'Non, il était juste.';
      let ton = 'mauvais';
      if (reponse === 'abandon') [verdict, ton] = [it.piege ? 'Cet énoncé était piégé.' : 'Cet énoncé était juste.', ''];
      else if (bon) [verdict, ton] = it.piege ? ['Tu avais trouvé ?', ''] : ['Oui, il est juste.', 'bon'];
      vue.innerHTML = `<p class="sur ${ton}">${verdict}</p>${question}
        ${it.piege ? `<div class="erreur enonce"><h2>L'erreur</h2>${rendre(c.piege.erreur)}</div><h2>Le vrai énoncé</h2>` : ''}
        <div class="reponse enonce vrai">${rendre(c.reponse)}</div>${pied(c)}
        ${it.piege ? `<div class="version enonce"><h2>La version piégée</h2>${rendre(c.piege.texte)}</div>` : ''}`;
      bas.innerHTML = `<div class="boutons notes">${it.piege && reponse === 'piege'
        ? bouton('trouve', 'non', 'Pas trouvée', 'rate') + bouton('trouve', 'oui', 'Trouvée', 'su')
        : bouton('suite', '', reponse === 'abandon' ? 'Quitter' : 'Continuer', 'principal')}</div>`;
      break;
    }
  }
}

function resultat(r) {
  const it = partie.items[partie.i];
  it.r = r;
  if (r !== 'su') partie.fautes.push(it.id);
  // Un boss s'arrête à la première erreur. En partie normale, une carte ratée repasse à la fin.
  if (partie.type === 'boss' && r !== 'su') {
    partie.perdu = true;
    partie.i = partie.items.length;
  } else {
    if (partie.type === 'normale' && r === 'rate') partie.items.push({ t: 'carte', id: it.id, encore: true });
    partie.i++;
  }
}

function finir() {
  const j = jour();
  if (!etat.jours.includes(j)) etat.jours.push(j);
  if (partie.type === 'boss' && !partie.perdu) etat.boss[partie.cle] = j;
  bilan = partie;
  partie = null;
  sauver();
  aller('fin');
}
let bilan = null;

function voirFin() {
  const b = bilan;
  const n = (r) => b.items.filter((it) => it.r === r && !it.encore).length;
  const s = R.serie(etat.jours, jour());
  const fautes = [...new Set(b.fautes)].map((id) => parId.get(id));
  let tete;
  if (b.type === 'boss') {
    const [mat, num] = b.cle.split('-');
    const reussies = b.items.filter((it) => it.r === 'su').length;
    tete = b.perdu
      ? `<div class="centre ${mat}"><h1 class="titre">Pas cette fois</h1><p>${pluriel(reussies, 'carte')} sur 5. Il se rejoue quand tout le chapitre est au moins au niveau 2.</p></div>`
      : `<div class="centre ${mat}"><p class="tampon">C.Q.F.D. ∎</p><p class="grand">Boss du chapitre ${num} vaincu</p><p>${TITRES[b.cle] ?? ''}, ${MATIERES[mat].toLowerCase()}</p></div>`;
  } else {
    const mots = b.type === 'erreur' ? [['su', 'bien jugés'], ['rate', 'manqués']] : [['su', 'su'], ['presque', 'presque'], ['rate', 'raté']];
    tete = `<h1 class="titre">Partie finie</h1><p class="bilan">${mots.map(([r, t]) => `<span class="${r}"><strong>${n(r)}</strong> ${t}</span>`).join('')}</p>`;
  }
  haut.innerHTML = '';
  vue.innerHTML = `${tete}
    <p><strong>${pluriel(s.total, 'jour')}</strong> d'affilée</p>
    ${fautes.length ? `<section><h2>À reprendre</h2><ul class="fautes">${fautes.map((c) => `<li><h3 class="enonce">${rendre(c.question)}</h3><div class="enonce">${rendre(c.reponse)}</div></li>`).join('')}</ul></section>` : ''}`;
  const suite = b.type === 'erreur' ? ['erreurs', 'Encore 10 énoncés'] : ['jouer', 'Encore une partie'];
  bas.innerHTML = `<div class="boutons">${bouton('aller', b.type === 'boss' ? 'progression' : 'accueil', 'Terminer')}${
    b.type === 'boss' ? '' : bouton(suite[0], '', suite[1], 'principal')}</div>`;
}

/* ---------- Affichage et actions ---------- */

const VUES = { accueil: voirAccueil, progression: voirProgression, reglages: voirReglages, boss: voirBoss, partie: voirPartie, fin: voirFin, profils: voirProfils, nouveau: voirNouveau };

// Espace insécable avant la ponctuation double, à l'affichage seulement.
function insecables(racine) {
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT, (n) =>
    (n.parentElement.closest('.katex') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/ ([:;?!])/g, '\u00a0$1');
}

function afficher(remonter = false) {
  const y = vue.scrollTop;
  vue.className = '';
  document.body.dataset.ecran = ecran;
  VUES[ecran]();
  insecables(vue);
  insecables(bas);
  ajuster(vue);
  vue.scrollTop = remonter ? 0 : y;
  if (remonter) vue.focus({ preventScroll: true });
}
function aller(e) {
  // Une nouvelle version attend : on recharge entre deux parties, jamais pendant.
  if (majEnAttente && e !== 'partie' && e !== 'fin') {
    sauver();
    location.reload();
    return;
  }
  ecran = e;
  afficher(true);
}

function demander(html, actions) {
  dialogue.innerHTML = `${html}<div class="boutons">${actions}</div>`;
  insecables(dialogue);
  dialogue.returnValue = '';
  dialogue.showModal();
  return new Promise((ok) => dialogue.addEventListener('close', () => ok(dialogue.returnValue), { once: true }));
}
const boutonDialogue = (v, t, classe) => `<button class="${classe}" data-a="dialogue" data-v="${v}">${t}</button>`;
const informer = (texte) => demander(`<p>${texte}</p>`, boutonDialogue('ok', 'D\'accord', 'principal'));

async function lancer(type) {
  if (partie) {
    const r = await demander('<p>Une partie est en cours. Les cartes déjà notées sont enregistrées.</p>',
      boutonDialogue('non', 'La reprendre', 'second') + boutonDialogue('oui', 'La laisser', 'principal'));
    if (r === 'non') return aller('partie');
    if (r !== 'oui') return;
  }
  if (type === 'erreur') commencer('erreur', R.composerErreurs(cartes, etat, jour()));
  else if (type === 'boss') commencer('boss', R.composerBoss(cartes, etat, bossVise), bossVise);
  else commencer('normale', R.composerPartie(cartes, etat, jour()));
}

const ACTIONS = {
  aller: (v) => aller(v),
  jouer: () => lancer('normale'),
  erreurs: () => lancer('erreur'),
  boss: () => lancer('boss'),
  reprendre: () => aller('partie'),
  entrer: (v) => entrer(v),
  creer(v) {
    const nom = $('#nom').value.trim();
    const souci = souciNom(nom);
    if (souci) {
      $('#souci').textContent = souci;
      return $('#nom').focus();
    }
    ajouterProfil(R.etatNeuf(jour(), nom, v));
  },
  async renommer() {
    const r = await demander(`<label for="nom">Nouveau nom</label><input id="nom" type="text" maxlength="${R.NOM_MAX}" autocomplete="off" spellcheck="false" value="${echapper(etat.nom)}">`,
      boutonDialogue('non', 'Annuler', 'second') + boutonDialogue('oui', 'Renommer', 'principal'));
    if (r !== 'oui') return;
    const nom = $('#nom').value.trim();
    const souci = souciNom(nom, joueur);
    if (souci) return informer(souci);
    etat.nom = nom;
    sauver();
    afficher();
  },
  async supprimer() {
    const r = await demander(`<h2>Supprimer ${echapper(etat.nom)} ?</h2><p>Sa progression sera effacée de cet appareil. Sans fichier exporté, elle est perdue.</p>`,
      boutonDialogue('oui', 'Supprimer', 'rate') + boutonDialogue('non', 'Garder', 'principal'));
    if (r !== 'oui') return;
    S.supprimerProfil(joueur);
    quitterProfil();
  },
  viser: (v) => { bossVise = v; aller('boss'); },
  dialogue: (v) => dialogue.close(v),

  retourner: () => etape('verso'),
  noter(v) {
    R.noter(etat, parId.get(partie.items[partie.i].id), v, jour());
    resultat(v);
    presenter();
  },
  juger(v) {
    const it = partie.items[partie.i];
    partie.reponse = v;
    etape(it.piege && v === 'piege' ? 'cherche' : 'verite');
  },
  verite: () => etape('verite'),
  trouve(v) { conclureVerif(v === 'oui'); },
  suite() {
    if (partie.reponse === 'abandon') {
      // Énoncé interrompu : ni gagné ni perdu.
      partie.items.splice(partie.i, 1);
      if (!partie.items[partie.i]) return finir();
      partie.etape = partie.items[partie.i].t === 'carte' ? 'recto' : 'enonce';
      delete partie.reponse;
      sauver();
      return aller('accueil');
    }
    conclureVerif((partie.reponse === 'piege') === partie.items[partie.i].piege);
  },
  pause() {
    // On ne quitte jamais sur un énoncé peut-être faux : le vrai d'abord.
    if (partie.etape === 'enonce' || partie.etape === 'cherche') {
      partie.reponse = 'abandon';
      return etape('verite');
    }
    if (partie.etape === 'verite' && partie.reponse === 'abandon') return ACTIONS.suite();
    aller('accueil');
  },

  signaler(v) {
    etat.signalees = etat.signalees.includes(v) ? etat.signalees.filter((x) => x !== v) : [...etat.signalees, v];
    sauver();
    const b = vue.querySelector('[data-a="signaler"]');
    const oui = etat.signalees.includes(v);
    b.setAttribute('aria-pressed', oui);
    b.textContent = oui ? 'Carte signalée' : 'Signaler cette carte';
  },
  oublier(v) {
    etat.signalees = etat.signalees.filter((x) => x !== v);
    sauver();
    afficher();
  },
  async copier(_, b) {
    const texte = etat.signalees.map((id) => parId.get(id)).filter(Boolean)
      .map((c) => `${c.id} (${refTexte(c)}) : ${c.question}`).join('\n');
    try {
      await navigator.clipboard.writeText(texte);
      b.textContent = 'Liste copiée';
    } catch {
      informer('La copie a été refusée par le navigateur.');
    }
  },
  chapitre(v) {
    etat.reglages.chapitres[v] = !R.estActif(etat, v);
    sauver();
    afficher();
    vue.querySelector(`[data-a="chapitre"][data-v="${v}"]`).focus({ preventScroll: true });
  },
  nouvelles(v) {
    const n = etat.reglages.nouvelles + Number(v);
    etat.reglages.nouvelles = Math.max(R.NOUVELLES_MIN, Math.min(R.NOUVELLES_MAX, n));
    sauver();
    afficher();
    vue.querySelector(`[data-a="nouvelles"][data-v="${v}"]`).focus({ preventScroll: true });
  },
  async exporter() {
    const avant = etat.sauvegarde;
    etat.sauvegarde = jour();
    if (!(await S.exporter(etat, jour()))) etat.sauvegarde = avant;
    sauver();
    afficher();
  },
  importer: () => $('#fichier').click(),
};

function conclureVerif(bon) {
  const it = partie.items[partie.i];
  if (!bon) R.redescendre(etat, parId.get(it.id), jour());
  resultat(bon ? 'su' : 'rate');
  presenter();
}

function nomLibre(nom) {
  let n = nom;
  for (let k = 2; nomPris(n); k++) n = `${nom.slice(0, R.NOM_MAX - 3)} ${k}`;
  return n;
}

async function importer(fichier) {
  const e = await S.lireFichier(fichier);
  if (!e) return informer('Ce fichier n\'est pas une sauvegarde du jeu, ou il est abîmé. Rien n\'a été changé.');
  if (!etat) {
    e.nom = nomLibre(e.nom);
    return ajouterProfil(e);
  }
  const vues = (x) => pluriel(Object.values(x.cartes).filter((s) => s.vu).length, 'carte vue', 'cartes vues');
  const r = await demander(
    `<h2>Importer ${echapper(e.nom)}</h2><p>Dans le fichier : ${vues(e)}, ${pluriel(e.jours.length, 'jour joué', 'jours joués')}.<br>Profil ouvert, ${echapper(etat.nom)} : ${vues(etat)}, ${pluriel(etat.jours.length, 'jour joué', 'jours joués')}.</p>
     <p>Tu peux l'ajouter à côté, ou remplacer la progression de ${echapper(etat.nom)}, qui sera effacée.</p>`,
    boutonDialogue('ajouter', 'Ajouter', 'second') + boutonDialogue('remplacer', 'Remplacer', 'second') + boutonDialogue('non', 'Annuler', 'second'),
  );
  if (r === 'ajouter') {
    e.nom = nomLibre(e.nom);
    return ajouterProfil(e);
  }
  if (r !== 'remplacer') return;
  if (nomPris(e.nom, joueur)) e.nom = etat.nom;
  etat = e;
  partie = null;
  sauver();
  afficher();
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]');
  if (b) {
    if (!b.disabled) ACTIONS[b.dataset.a](b.dataset.v, b);
    return;
  }
  // Toucher l'écran n'importe où retourne la carte.
  if (ecran === 'partie' && !dialogue.open && vue.contains(ev.target)) {
    if (partie.etape === 'recto') ACTIONS.retourner();
    else if (partie.etape === 'cherche') ACTIONS.verite();
  }
});
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'fichier') return;
  const [f] = ev.target.files;
  ev.target.value = '';
  if (f) importer(f);
});
// Sur ordinateur : espace ou entrée pour avancer, 1 2 3 pour répondre.
document.addEventListener('keydown', (ev) => {
  if (ecran !== 'partie' || dialogue.open || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const boutons = [...bas.querySelectorAll('.boutons button')];
  if ((ev.key === ' ' || ev.key === 'Enter') && boutons.length === 1 && !ev.target.closest('button')) {
    ev.preventDefault();
    boutons[0].click();
  } else if (boutons.length > 1 && boutons[ev.key - 1]) {
    boutons[ev.key - 1].click();
  }
});
addEventListener('resize', () => ajuster(vue));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (['accueil', 'progression', 'reglages'].includes(ecran) && !dialogue.open && etat) afficher();
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
});
// Le jeu ouvert dans deux onglets : on reprend ce que l'autre vient d'enregistrer.
addEventListener('storage', (ev) => {
  if (!joueur || ev.key !== S.cleEtat(joueur)) return;
  const e = S.chargerEtat(joueur);
  if (!e) return quitterProfil(); // profil supprimé dans l'autre onglet
  etat = e;
  if (ecran !== 'partie' && !dialogue.open) {
    partie = lirePartie(joueur);
    afficher();
  }
});

function installerHorsLigne() {
  if (!('serviceWorker' in navigator)) return;
  const dejaControle = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!dejaControle) return; // première visite : rien à recharger
    if (ecran === 'partie' || ecran === 'fin' || ecran === 'nouveau' || dialogue.open) majEnAttente = true;
    else location.reload();
  });
}

async function demarrer() {
  try {
    cartes = await (await fetch('./cartes.json')).json();
  } catch {
    vue.innerHTML = '<p>Les cartes n\'ont pas pu être chargées. Vérifie ta connexion, puis recharge la page.</p>';
    return;
  }
  parId = new Map(cartes.map((c) => [c.id, c]));
  await document.fonts.load('1em "Playwrite FR"').catch(() => {});
  // Plusieurs joueurs sur l'appareil : on demande qui joue, pour ne rien mélanger.
  const liste = S.profils();
  const connu = liste.find((p) => p.id === S.joueurSession()) ?? (liste.length === 1 ? liste[0] : null);
  if (connu) entrer(connu.id);
  else aller(liste.length ? 'profils' : 'nouveau');
  document.fonts.ready.then(() => ajuster(vue));
  installerHorsLigne();
}
demarrer();
