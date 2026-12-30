// Vérifications dans un vrai navigateur, en largeur 390 px.
// Usage : node tests/navigateur.mjs [adresse]   (sans adresse : sert le dossier en local, dans un sous-dossier)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const racine = path.resolve(import.meta.dirname, '..');
const cartes = JSON.parse(fs.readFileSync(path.join(racine, 'cartes.json')));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };
const surcharges = {}; // pour simuler une mise à jour du site
let adresse = process.argv[2];
let serveur;
const absents = [];
if (!adresse) {
  serveur = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/Jeu\//, '') || 'index.html';
    const f = path.join(racine, u);
    if (!q.url.startsWith('/Jeu/') || !fs.existsSync(f)) {
      absents.push(q.url);
      return r.writeHead(404).end();
    }
    r.setHeader('Content-Type', TYPES[u.split('.').pop()] ?? 'text/plain');
    r.end(surcharges[u] ?? fs.readFileSync(f));
  }).listen(0);
  adresse = `http://localhost:${serveur.address().port}/Jeu/`;
}

const navigateur = await chromium.launch();
const erreurs = [];
async function telephone(options = {}) {
  const c = await navigateur.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Europe/Zurich', acceptDownloads: true, ...options });
  c.on('page', (p) => {
    p.on('pageerror', (e) => erreurs.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  });
  return c;
}
async function ouvrir(c, date) {
  const p = await c.newPage();
  if (date) await p.clock.setFixedTime(new Date(`${date}T10:00:00+01:00`));
  await p.goto(adresse);
  await p.waitForSelector('.matiere, .departs, .profils');
  if (await p.$('.departs')) await creer(p, 'Test', 'Départ préparé');
  return p;
}
async function creer(p, nom, depart) {
  await p.locator('#nom').fill(nom);
  await p.getByRole('button', { name: depart }).tap();
  await p.waitForSelector('.matiere');
}
const lire = (p, quoi) => p.evaluate((q) => JSON.parse(localStorage.getItem(`soit-epsilon:${q}:${sessionStorage.getItem('soit-epsilon:session')}`)), quoi);
const etat = (p) => lire(p, 'progression');
const deborde = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('#vue').scrollWidth > document.querySelector('#vue').clientWidth);
const ok = (t) => console.log(`ok  ${t}`);

// Joue la partie en cours jusqu'au bout. choix(k) donne la note du k-ième passage.
async function jouer(p, choix) {
  const vu = { cartes: 0, verifs: 0, pieges: 0 };
  for (let k = 0; k < 60; k++) {
    if (await p.$('body[data-ecran=fin]')) return vu;
    assert.equal(await deborde(p), false, 'la page défile horizontalement');
    if (await p.$('#vue.recto')) {
      vu.cartes++;
      assert.equal(await p.locator('#vue > *').count(), 1, 'un indice est visible avec la question');
      await p.locator('#vue').tap();
      await p.locator(`.notes .${choix(k)}`).tap();
    } else if (await p.$('#vue.enonce')) {
      vu.verifs++;
      const s = await lire(p, 'partie');
      const texte = s.items[s.i];
      const e = await etat(p);
      assert.ok(e.cartes[texte.id].vu, 'piège montré avant la carte');
      const bonne = choix(k) !== 'rate';
      const dire = texte.piege === bonne ? 'Piégé' : 'Juste';
      await p.locator('#bas').getByRole('button', { name: dire, exact: true }).tap();
      if (texte.piege) vu.pieges++;
      if (await p.$('#vue.cherche')) await p.locator('#vue').tap();
      // Le vrai énoncé est à l'écran, sans défiler.
      const y = await p.locator('.reponse').boundingBox();
      assert.ok(y && y.y < 700, 'vrai énoncé hors de l\'écran');
      if (texte.piege) assert.equal(await p.locator('.erreur').count(), 1);
      if (await p.locator('.notes .su').count()) await p.locator('.notes .su').tap();
      else await p.getByRole('button', { name: 'Continuer' }).tap();
      if (!bonne) assert.equal((await etat(p)).cartes[texte.id].n, 0, 'la carte ne redescend pas');
    }
  }
  throw new Error('partie sans fin');
}

// Chaque bloc a son propre téléphone : ils tournent en même temps.
const blocs = [];

/* 1. Toutes les cartes et toutes les formules */
blocs.push((async () => {
  const p = await ouvrir(await telephone({ serviceWorkers: 'block' }));
  for (const largeur of [390, 320]) {
    await p.setViewportSize({ width: largeur, height: 780 });
    const r = await p.evaluate(async () => {
      const { rendre, ajuster } = await import(new URL('./js/maths.js', location.href));
      const cs = await (await fetch('./cartes.json')).json();
      const v = document.querySelector('#vue');
      const b = { cartes: cs.length, formules: 0, defilent: 0, soucis: [] };
      for (const c of cs) {
        v.innerHTML = [c.question, c.reponse, c.piege.texte, c.piege.erreur].map((t) => `<div class="enonce reponse">${rendre(t)}</div>`).join('');
        await document.fonts.ready;
        ajuster(v);
        b.formules += v.querySelectorAll('.ligne, .bloc').length;
        b.defilent += v.querySelectorAll('.defile').length;
        if (v.querySelector('.katex-error')) b.soucis.push(`${c.id} : erreur KaTeX`);
        if (v.textContent.includes('$')) b.soucis.push(`${c.id} : $ restant`);
        if (v.scrollWidth > v.clientWidth) b.soucis.push(`${c.id} : déborde`);
        const droite = v.getBoundingClientRect().right;
        for (const e of v.querySelectorAll('.ligne, .bloc')) {
          if (e.getBoundingClientRect().right > droite) b.soucis.push(`${c.id} : formule coupée`);
          if (e.matches('.defile') && e.scrollHeight > e.clientHeight + 1) b.soucis.push(`${c.id} : coupée en hauteur`);
          if (e.matches('.bloc:not(.defile)') && e.scrollWidth > e.clientWidth + 1) b.soucis.push(`${c.id} : ne défile pas`);
        }
      }
      return b;
    });
    assert.deepEqual(r.soucis, []);
    assert.equal(r.cartes, 228);
    assert.equal(r.formules, 2040);
    ok(`${r.cartes} cartes, ${r.formules} formules en ${largeur} px (${r.defilent} défilent dans leur bloc)`);
  }
  await p.context().close();
})());

/* 2 et 3. Parties complètes, progression conservée */
blocs.push((async () => {
  const c = await telephone();
  let p = await ouvrir(c, '2026-12-30');
  await p.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  let v = await jouer(p, (k) => (k === 2 ? 'rate' : k === 4 ? 'presque' : 'su'));
  assert.deepEqual(v, { cartes: 11, verifs: 0, pieges: 0 }); // 10 + la ratée qui repasse
  ok('première partie : 10 cartes, la ratée repasse à la fin');
  await p.getByRole('button', { name: 'Encore une partie' }).tap();
  v = await jouer(p, () => 'su');
  assert.deepEqual([v.cartes, v.verifs], [8, 2]);
  ok('partie normale : 8 cartes et 2 énoncés à vérifier');
  await p.getByRole('button', { name: 'Terminer' }).tap();
  let e = await etat(p);
  assert.deepEqual(e.jours, ['2026-12-30']);
  await p.close();
  p = await ouvrir(c, '2026-12-30');
  assert.deepEqual(await etat(p), e);
  ok('progression intacte après fermeture et réouverture');

  await p.getByRole('button', { name: 'Trouve l\'erreur' }).tap();
  v = await jouer(p, (k) => (k % 3 ? 'su' : 'rate'));
  assert.deepEqual([v.cartes, v.verifs], [0, 10]);
  ok(`mode "trouve l'erreur" : 10 énoncés, dont ${v.pieges} piégés`);
  await p.getByRole('button', { name: 'Terminer' }).tap();

  // Quitter sur un énoncé : le vrai est montré, et la partie se reprend.
  await p.getByRole('button', { name: 'Trouve l\'erreur' }).tap();
  await p.getByRole('button', { name: 'Quitter la partie' }).tap();
  assert.equal(await p.locator('#vue.verite .reponse').count(), 1);
  await p.getByRole('button', { name: 'Quitter', exact: true }).tap();
  await p.close();
  p = await ouvrir(c, '2026-12-30');
  await p.getByRole('button', { name: /Reprendre/ }).tap();
  assert.equal(await p.locator('#vue.enonce').count(), 1);
  await jouer(p, () => 'su');
  await p.getByRole('button', { name: 'Terminer' }).tap();
  ok('quitter montre le vrai énoncé, la partie se reprend');

  /* Signaler, réglages, chapitres */
  await p.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  await p.locator('#vue').tap();
  await p.getByRole('button', { name: 'Signaler cette carte' }).tap();
  assert.equal((await etat(p)).signalees.length, 1);
  await p.getByRole('button', { name: 'Quitter la partie' }).tap();
  await p.getByRole('button', { name: 'Réglages' }).tap();
  assert.equal(await p.locator('.signalees li').count(), 1);
  for (let i = 0; i < 7; i++) await p.getByRole('button', { name: 'Une de moins' }).tap();
  assert.match(await p.locator('.alerte').first().innerText(), /trop tard/);
  assert.equal(await deborde(p), false);
  ok('signalement, réglage du nombre de cartes et alerte si la date dépasse un examen');
  await p.getByRole('button', { name: 'Progression' }).tap();
  await p.getByRole('switch', { name: 'Chapitre 3 d\'algèbre' }).tap();
  assert.equal((await etat(p)).reglages.chapitres['algebre-3'], true);
  assert.equal(await p.getByRole('switch').count(), 15);

  /* 4. Export puis import */
  await p.getByRole('button', { name: 'Réglages' }).tap();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exporter' }).tap()]);
  const fichier = await dl.path();
  e = await etat(p);
  const autre = await telephone();
  const p2 = await ouvrir(autre, '2026-12-30');
  await p2.getByRole('button', { name: 'Réglages' }).tap();
  await p2.setInputFiles('#fichier', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"v":1}') });
  await p2.getByRole('button', { name: 'D\'accord' }).tap();
  await p2.setInputFiles('#fichier', fichier);
  await p2.getByRole('button', { name: 'Remplacer' }).tap();
  await p2.getByText('Dernier export le').waitFor();
  assert.deepEqual(await etat(p2), e);
  await p2.reload();
  await p2.waitForSelector('.matiere');
  assert.deepEqual(await etat(p2), e);
  await autre.close();
  ok('export puis import : progression identique, fichier abîmé refusé');

  /* 5. Hors ligne */
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await c.setOffline(true);
  await p.close();
  p = await ouvrir(c, '2026-12-31');
  await p.waitForSelector('.matiere');
  await p.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  await jouer(p, () => 'su');
  assert.ok(await p.evaluate(() => document.fonts.check('1em KaTeX_Main') && document.fonts.check('1em "CMU Serif"')));
  ok('le lendemain, hors ligne : ouverture et partie complète');
  await c.setOffline(false);

  /* Mise à jour du site sans perte de progression */
  if (serveur) {
    await p.getByRole('button', { name: 'Terminer' }).tap();
    e = await etat(p);
    const contenu = (f) => fs.readFileSync(path.join(racine, f), 'utf8');
    surcharges['js/version.js'] = 'export const VERSION = \'nouvelle\';';
    surcharges['sw.js'] = contenu('sw.js').replace(/const VERSION = .*;/, 'const VERSION = \'nouvelle\';');
    await Promise.all([p.waitForNavigation(), p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => { r.update(); }))]);
    await p.waitForSelector('.matiere');
    await p.getByRole('button', { name: 'Réglages' }).tap();
    assert.match(await p.locator('#vue').innerText(), /Version nouvelle/);
    assert.deepEqual(await etat(p), e);
    assert.equal(await p.evaluate(async () => (await caches.keys()).length), 1);
    ok('mise à jour prise toute seule, progression intacte');
  }
  await c.close();
})());

/* Boss */
blocs.push((async () => {
  const cb = await telephone({ serviceWorkers: 'block' });
  const b = await ouvrir(cb, '2027-01-05');
  await b.evaluate((ids) => {
    const k = `soit-epsilon:progression:${sessionStorage.getItem('soit-epsilon:session')}`;
    const s = JSON.parse(localStorage.getItem(k));
    ids.forEach((id) => (s.cartes[id] = { n: 2, du: '2027-01-08', vu: '2027-01-02', d: '2027-01-05' }));
    localStorage.setItem(k, JSON.stringify(s));
  }, cartes.filter((x) => x.matiere === 'analyse' && x.chapitre === 8).map((x) => x.id));
  await b.reload();
  await b.waitForSelector('.matiere');
  for (const [note, attendu] of [['su', /C\.Q\.F\.D/], ['presque', /Pas cette fois/]]) {
    await b.getByRole('button', { name: 'Progression' }).tap();
    assert.equal(await b.locator('[data-a=viser]').count(), 1);
    await b.locator('[data-a=viser]').tap();
    await b.getByRole('button', { name: 'Commencer' }).tap();
    const r = await jouer(b, () => note);
    assert.equal(r.cartes, note === 'su' ? 5 : 1);
    assert.match(await b.locator('#vue').innerText(), attendu);
    await b.getByRole('button', { name: 'Terminer' }).tap();
  }
  assert.equal((await etat(b)).boss['analyse-8'], '2027-01-05');
  ok('boss : gagné en 5 sur 5, perdu à la première erreur');
  await cb.close();
})());

/* Profils : rien ne se mélange */
blocs.push((async () => {
  const cp = await telephone({ serviceWorkers: 'block' });
  let x = await ouvrir(cp, '2026-12-30');
  await x.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  await jouer(x, () => 'su');
  await x.getByRole('button', { name: 'Terminer' }).tap();
  // Le premier joueur laisse une partie en cours.
  await x.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  await x.getByRole('button', { name: 'Quitter la partie' }).tap();
  const premier = await etat(x);
  await x.getByRole('button', { name: /Changer de joueur/ }).tap();
  await x.getByRole('button', { name: 'Nouveau profil' }).tap();
  await x.locator('#nom').fill('test');
  await x.getByRole('button', { name: 'De zéro' }).tap();
  assert.match(await x.locator('#souci').innerText(), /déjà pris/);
  await creer(x, '<b>Léa</b> "&', 'De zéro');
  assert.equal(await x.locator('.joueur').innerText(), '<b>Léa</b> "&');
  let ami = await etat(x);
  assert.deepEqual([ami.cartes, ami.jours, ami.depart], [{}, [], 'zero']);
  assert.equal(await x.getByRole('button', { name: /Reprendre/ }).count(), 0);
  await x.getByRole('button', { name: 'Jouer', exact: true }).first().tap();
  await jouer(x, () => 'presque');
  await x.getByRole('button', { name: 'Terminer' }).tap();
  ami = await etat(x);
  assert.equal(Object.keys(ami.cartes).length, 10);
  // À la réouverture, le jeu demande qui joue.
  await x.close();
  x = await ouvrir(cp, '2026-12-30');
  assert.equal(await x.locator('.profils li').count(), 2);
  assert.equal(await deborde(x), false);
  await x.getByRole('button', { name: /^Test/ }).tap();
  await x.waitForSelector('.matiere');
  assert.deepEqual(await etat(x), premier);
  assert.equal(await x.getByRole('button', { name: /Reprendre/ }).count(), 1);
  await x.reload(); // une recharge garde le joueur
  await x.waitForSelector('.matiere');
  assert.equal(await x.locator('.joueur').innerText(), 'Test');
  // Importer à côté n'écrase personne.
  await x.getByRole('button', { name: 'Réglages' }).tap();
  await x.setInputFiles('#fichier', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(premier)) });
  await x.getByRole('button', { name: 'Ajouter' }).tap();
  await x.waitForSelector('.matiere');
  assert.deepEqual(await etat(x), { ...premier, nom: 'Test 2' });
  // Renommer, puis supprimer : les autres profils ne bougent pas.
  await x.getByRole('button', { name: 'Réglages' }).tap();
  await x.getByRole('button', { name: 'Renommer' }).tap();
  await x.locator('#dialogue #nom').fill('Max');
  await x.locator('#dialogue').getByRole('button', { name: 'Renommer' }).tap();
  await x.locator('#vue strong', { hasText: 'Max' }).first().waitFor();
  await x.getByRole('button', { name: 'Supprimer ce profil' }).tap();
  await x.locator('#dialogue').getByRole('button', { name: 'Supprimer' }).tap();
  await x.waitForSelector('.profils');
  assert.equal(await x.locator('.profils li').count(), 2);
  await x.getByRole('button', { name: /Léa/ }).tap();
  await x.waitForSelector('.matiere');
  assert.deepEqual(await etat(x), ami);
  ok('profils : progressions, parties et réglages séparés, import à côté, suppression');
  await cp.close();
})());

/* 7. Veille et jours d'examen, à l'écran */
blocs.push((async () => {
  const cv = await telephone({ serviceWorkers: 'block' });
  for (const [d, texte] of [['2027-01-24', 'demain'], ['2027-01-25', 'aujourd\'hui'], ['2027-01-26', 'passé'], ['2027-01-29', 'Les deux examens sont passés']]) {
    const x = await ouvrir(cv, d);
    assert.ok((await x.locator('#vue').innerText()).includes(texte), `${d} : ${texte}`);
    await x.close();
  }
  ok('affichage correct la veille, le jour et après les examens');
})());

await Promise.all(blocs);
assert.deepEqual(erreurs.filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to update a ServiceWorker/.test(x)), []);
assert.deepEqual(absents, []);
ok('aucune erreur dans la console, aucun fichier manquant');
await navigateur.close();
serveur?.close();
