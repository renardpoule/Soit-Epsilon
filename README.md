# Soit ε

Un jeu de cartes pour apprendre des définitions et des théorèmes d'analyse et d'algèbre, quantificateurs compris. Site statique, sans compte ni serveur, qui marche hors ligne. La progression reste sur l'appareil, avec un profil par joueur.

- `cartes.json` : les 228 cartes
- `js/regles.js` : répétition espacée, choix des cartes, boss, série de jours
- `js/app.js` : l'interface
- `js/ligne.js` : profils en ligne, chiffrés avant l'envoi (adresse de la base dans `js/config.js`, règles dans `outils/regles-firebase.json`)
- `sw.js` : le mode hors ligne

Après chaque modification, et avant de publier :

```bash
node outils/version.mjs
```

Sans cette commande, les appareils gardent l'ancienne version. Les tests :

```bash
node --test tests/regles.test.mjs
```

```bash
node tests/navigateur.mjs
```

Le second demande Playwright. Il accepte l'adresse du site publié en argument.

KaTeX est sous licence MIT, les polices sous licence SIL OFL.
