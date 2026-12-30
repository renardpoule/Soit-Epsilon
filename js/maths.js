// Texte des cartes -> HTML : "$...$" en ligne, "$$...$$" en bloc, le reste échappé.
const echapper = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const katexHTML = (tex, bloc) => window.katex.renderToString(tex, { displayMode: bloc, throwOnError: false });

export function rendre(source) {
  let html = '';
  let fin = 0;
  for (const m of source.matchAll(/\$\$([\s\S]+?)\$\$|\$([\s\S]+?)\$/g)) {
    html += echapper(source.slice(fin, m.index));
    fin = m.index + m[0].length;
    if (m[1] !== undefined) {
      html += `<span class="bloc">${katexHTML(m[1], true)}</span>`;
    } else {
      // La ponctuation collée à une formule ne passe pas seule à la ligne.
      const suite = /^(?:[.,)]| [:;?!])+/.exec(source.slice(fin))?.[0] ?? '';
      fin += suite.length;
      const formule = `<span class="ligne">${katexHTML(m[2], false)}</span>`;
      html += suite ? `<span class="colle">${formule}${echapper(suite)}</span>` : formule;
    }
  }
  return html + echapper(source.slice(fin));
}

// Après la mise en page : une formule trop large défile dans son propre bloc.
export function ajuster(racine) {
  for (const b of racine.querySelectorAll('.bloc')) {
    b.style.fontSize = '';
    b.classList.remove('defile');
    const trop = b.scrollWidth / b.clientWidth;
    // Un léger dépassement se règle en réduisant un peu la formule.
    if (trop > 1 && trop <= 1.14) b.style.fontSize = `${Math.floor(98 / trop) / 100}em`;
    if (b.scrollWidth > b.clientWidth + 1) marquer(b);
  }
  for (const l of racine.querySelectorAll('.ligne')) {
    l.classList.remove('defile');
    const place = l.closest('.enonce')?.clientWidth ?? racine.clientWidth;
    const large = [...l.querySelectorAll('.katex-html > .base')].some((b) => b.offsetWidth > place);
    const colle = l.closest('.colle');
    // Une longue formule suivie d'un point doit pouvoir passer à la ligne.
    colle?.classList.toggle('longue', colle.offsetWidth > place * 0.5);
    if (large) marquer(l);
  }
}
function marquer(el) {
  el.classList.add('defile');
  el.tabIndex = 0;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Formule longue, fais-la défiler');
}
