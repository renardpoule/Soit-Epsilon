// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../js/regles.js';

const cartes = JSON.parse(fs.readFileSync(new URL('../cartes.json', import.meta.url)));
const par = (id) => cartes.find((c) => c.id === id);
const J0 = '2026-12-30';
function graine(n) {
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const toutActiver = (e) => cartes.forEach((c) => (e.reglages.chapitres[R.cleChapitre(c)] = true));

test('228 cartes, identifiants uniques', () => {
  assert.equal(cartes.length, 228);
  assert.equal(new Set(cartes.map((c) => c.id)).size, 228);
});

test('états initiaux', () => {
  const e = R.etatNeuf(J0);
  assert.deepEqual(R.suivi(e, par('an-05')), { n: 2, du: '2027-01-02', vu: null, d: null }); // su
  assert.equal(R.suivi(e, par('an-30')).du, J0); // a_revoir
  assert.equal(R.suivi(e, par('an-06')).du, null); // nouveau
});

test('su monte, presque garde le niveau, raté remet à 0', () => {
  const e = R.etatNeuf(J0);
  const c = par('an-06');
  let j = J0;
  for (const [n, jours] of [[1, 1], [2, 3], [3, 7], [4, 14]]) {
    R.noter(e, c, 'su', j);
    assert.equal(e.cartes[c.id].n, n);
    const attendu = R.plusJours(j, jours);
    assert.equal(e.cartes[c.id].du, attendu < '2027-01-24' ? attendu : '2027-01-24');
    j = e.cartes[c.id].du;
  }
  const e2 = R.etatNeuf(J0);
  R.noter(e2, par('an-05'), 'presque', J0);
  assert.deepEqual(e2.cartes['an-05'], { n: 2, du: '2026-12-31', vu: J0, d: J0 });
  R.noter(e2, par('an-05'), 'rate', '2026-12-31');
  assert.deepEqual(e2.cartes['an-05'], { n: 0, du: '2027-01-01', vu: J0, d: '2026-12-31' });
  // Repassage dans la même partie : reste au niveau 0, revient le lendemain.
  R.noter(e2, par('an-05'), 'su', '2026-12-31');
  assert.equal(e2.cartes['an-05'].n, 0);
  assert.equal(e2.cartes['an-05'].du, '2027-01-01');
});

test('aucun intervalle ne dépasse la veille de l\'examen', () => {
  for (const m of ['analyse', 'algebre']) {
    const veille = R.plusJours(R.EXAMENS[m], -1);
    assert.equal(veille, m === 'analyse' ? '2027-01-24' : '2027-01-27');
    for (let j = J0; j <= '2027-02-02'; j = R.plusJours(j, 1)) {
      for (const n of [1, 3, 7, 14]) {
        const d = R.prochaine(m, n, j);
        if (j < veille) assert.ok(d > j && d <= veille, `${m} ${j} +${n} -> ${d}`);
        else assert.equal(d, null);
      }
    }
  }
});

test('ordre des nouvelles cartes', () => {
  const e = R.etatNeuf(J0);
  toutActiver(e);
  e.reglages.nouvelles = 300;
  const n = R.menu(cartes, e, J0).nouvelles;
  assert.equal(n.length, 204);
  const rang = (c) => (c.priorite - 1) * 1000 + (c.matiere === 'algebre' ? 100 : 0) + c.chapitre;
  for (let i = 1; i < n.length; i++) assert.ok(rang(n[i - 1]) <= rang(n[i]));
});

test('chapitres activés au départ', () => {
  const e = R.etatNeuf(J0);
  const actifs = new Set(cartes.map(R.cleChapitre).filter((k) => R.estActif(e, k)));
  assert.equal(actifs.size, 10);
  assert.ok(actifs.has('analyse-8') && actifs.has('algebre-2') && !actifs.has('algebre-3'));
});

test('la première partie ne contient que des cartes à revoir, sans piège', () => {
  const e = R.etatNeuf(J0);
  const p = R.composerPartie(cartes, e, J0, graine(1));
  assert.equal(p.length, 10);
  assert.ok(p.every((i) => i.t === 'carte' && par(i.id).etat_initial === 'a_revoir'));
});

test('prévision : 10 par jour suffit, 3 par jour non', () => {
  const e = R.etatNeuf(J0);
  toutActiver(e);
  const p = R.prevision(cartes, e, J0);
  assert.equal(p.date, '2027-01-19');
  assert.deepEqual(p.retard, []);
  e.reglages.nouvelles = 3;
  const q = R.prevision(cartes, e, J0);
  assert.ok(q.retard.length);
  e.reglages.nouvelles = q.conseil;
  assert.deepEqual(R.prevision(cartes, e, J0).retard, []);
});

test('série et joker hebdomadaire', () => {
  // lundi 4 janvier 2027
  assert.equal(R.serie([], '2027-01-08').total, 0);
  assert.equal(R.serie(['2027-01-04', '2027-01-05'], '2027-01-06').total, 2);
  assert.deepEqual(R.serie(['2027-01-04', '2027-01-06'], '2027-01-06'), { total: 2, jokerUtilise: true, joueAujourdhui: true });
  assert.equal(R.serie(['2027-01-04', '2027-01-06', '2027-01-08'], '2027-01-08').total, 2); // 2 trous
  assert.equal(R.serie(['2027-01-09', '2027-01-12'], '2027-01-12').total, 2); // dimanche + lundi : 2 semaines
  assert.equal(R.serie(['2027-01-04', '2027-01-07'], '2027-01-07').total, 1);
});

test('boss : débloqué quand tout le chapitre est au niveau 2', () => {
  const e = R.etatNeuf(J0);
  assert.equal(R.bossDebloque(cartes, e, 'analyse-3'), false);
  const ch = cartes.filter((c) => R.cleChapitre(c) === 'analyse-3');
  ch.forEach((c) => (e.cartes[c.id] = { n: 2, du: '2027-01-10', vu: J0, d: J0 }));
  assert.equal(R.bossDebloque(cartes, e, 'analyse-3'), true);
  const b = R.composerBoss(cartes, e, 'analyse-3', graine(2));
  assert.equal(b.length, 5);
  assert.equal(new Set(b.map((i) => i.id)).size, 5);
  e.cartes[ch[0].id].n = 1;
  assert.equal(R.bossDebloque(cartes, e, 'analyse-3'), false);
  // Chapitre de moins de 5 cartes : 3 cartes, complétées par 2 pièges.
  const petit = [...ch.slice(0, 3), ...cartes.filter((c) => c.matiere === 'algebre')];
  const p = R.composerBoss(petit, e, 'analyse-3', graine(3));
  assert.deepEqual(p.map((i) => i.t), ['carte', 'carte', 'carte', 'verif', 'verif']);
  // 2 cartes : 2 cartes, 2 pièges, 1 carte déjà vue ailleurs.
  e.cartes['al-02'] = { n: 1, du: J0, vu: J0, d: J0 };
  const q = R.composerBoss([...ch.slice(0, 2), par('al-02'), par('al-03')], e, 'analyse-3', graine(3));
  assert.deepEqual(q.map((i) => i.t), ['carte', 'carte', 'verif', 'verif', 'carte']);
  assert.equal(q[4].id, 'al-02');
});

test('simulation : un mois, 4 parties par jour, joueur imparfait', () => {
  for (const g of [1, 2, 3, 4, 5]) {
    const alea = graine(g);
    const e = R.etatNeuf(J0);
    toutActiver(e);
    let pieges = 0;
    let verifs = 0;
    for (let j = J0; j < '2027-01-28'; j = R.plusJours(j, 1)) {
      for (let k = 0; k < 4; k++) {
        const items = R.composerPartie(cartes, e, j, alea);
        assert.ok(items.length <= 10);
        assert.equal(new Set(items.map((i) => i.id)).size, items.length);
        for (const it of items) {
          const c = par(it.id);
          assert.ok(!R.examenPasse(c.matiere, j));
          if (it.t === 'verif') {
            verifs++;
            pieges += it.piege;
            assert.ok(e.cartes[c.id].vu, 'piège montré avant la carte');
            if (alea() < 0.2) R.redescendre(e, c, j);
          } else {
            const x = alea();
            R.noter(e, c, x < 0.1 ? 'rate' : x < 0.3 ? 'presque' : 'su', j);
          }
        }
        for (const c of cartes) {
          const s = R.suivi(e, c);
          assert.ok(s.du === null || s.du < R.EXAMENS[c.matiere], `${c.id} revient le ${s.du}`);
        }
      }
      assert.ok(R.estValide(JSON.parse(JSON.stringify(e))));
      const neuves = cartes.filter((c) => c.etat_initial === 'nouveau' && e.cartes[c.id]?.vu === j).length;
      assert.ok(neuves <= 10);
    }
    for (const c of cartes) {
      assert.ok(e.cartes[c.id]?.vu, `${c.id} jamais vue`);
      assert.ok(e.cartes[c.id].vu < R.EXAMENS[c.matiere]);
    }
    assert.ok(Math.abs(pieges / verifs - 0.5) < 0.12, `${pieges}/${verifs}`);
  }
});

test('un fichier abîmé est refusé', () => {
  const e = R.etatNeuf(J0);
  assert.ok(R.estValide(e));
  for (const x of [null, [], {}, { ...e, v: 2 }, { ...e, jours: ['hier'] }, { ...e, cartes: { a: { n: 9 } } }]) {
    assert.equal(R.estValide(x), false);
  }
});

test('profil parti de zéro : tout est nouveau, tout est activé, tout est vu à temps', () => {
  const e = R.etatNeuf(J0, 'Ami', 'zero');
  assert.ok(cartes.every((c) => R.suivi(e, c).n === 0 && R.suivi(e, c).vu === null && R.estActif(e, R.cleChapitre(c))));
  assert.equal(R.menu(cartes, e, J0).resteNouvelles, 228);
  const p = R.prevision(cartes, e, J0);
  assert.equal(p.date, '2027-01-21');
  assert.deepEqual(p.retard, []);
  assert.equal(R.composerPartie(cartes, e, J0, graine(1)).length, 10);
});

test('fusion de deux appareils : rien de perdu, ordre sans importance', () => {
  const base = R.etatNeuf(J0);
  R.noter(base, par('an-06'), 'su', J0, 100);
  const a = structuredClone(base);
  const b = structuredClone(base);
  R.noter(a, par('an-06'), 'rate', '2026-12-31', 200);
  R.noter(a, par('an-09'), 'su', '2026-12-31', 210);
  a.jours.push('2026-12-31');
  R.noter(b, par('an-06'), 'su', '2027-01-01', 300);
  R.noter(b, par('al-02'), 'su', '2027-01-01', 310);
  b.jours.push('2027-01-01');
  b.boss['analyse-1'] = '2027-01-01';
  a.reglages.nouvelles = 12;
  a.maj = 250;
  const f = R.fusionner(a, b);
  assert.equal(R.canon(f), R.canon(R.fusionner(b, a)));
  assert.equal(R.canon(f), R.canon(R.fusionner(f, a)));
  assert.equal(f.cartes['an-06'].t, 300);
  assert.deepEqual(Object.keys(f.cartes), ['al-02', 'an-06', 'an-09']);
  assert.deepEqual(f.jours, ['2026-12-31', '2027-01-01']);
  assert.deepEqual([f.boss['analyse-1'], f.reglages.nouvelles], ['2027-01-01', 12]);
  assert.ok(R.estValide(f));
  assert.ok(R.estValide(base));
});
