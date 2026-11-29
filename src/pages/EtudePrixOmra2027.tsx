import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import ResponsiveLayout from '@/components/ResponsiveLayout';
import { InternalLinks } from '@/components/SEO/InternalLinks';

// Données relevées automatiquement le 29 novembre 2026 sur la base des offres actives
const DONNEES = {
  releve: '29 novembre 2026',
  total: 183,
  prix: { min: 999, max: 3999, moyenne: 1562, mediane: 1399 },
  duree: { min: 5, max: 19, moyenne: 9.2 },
  villes: [
    { nom: 'Paris', nb: 107, des: 1099, moyenne: 1664, max: 3999 },
    { nom: 'Bruxelles', nb: 35, des: 1099, moyenne: 1548, max: 2299 },
    { nom: 'Lyon', nb: 22, des: 999, moyenne: 1354, max: 1899 },
    { nom: 'Marseille', nb: 19, des: 999, moyenne: 1257, max: 1999 },
  ],
  mois: [
    { nom: 'Décembre', nb: 70, des: 999, moyenne: 1627, max: 2390 },
    { nom: 'Janvier', nb: 56, des: 1099, moyenne: 1308, max: 1690 },
    { nom: 'Ramadan', nb: 46, des: 999, moyenne: 1868, max: 3999 },
    { nom: 'Mars', nb: 5, des: 999, moyenne: 1119, max: 1299 },
    { nom: 'Novembre', nb: 5, des: 1099, moyenne: 1139, max: 1199 },
    { nom: 'Février', nb: 1, des: 1490, moyenne: 1490, max: 1490 },
  ],
  etoiles: [
    { nom: 'Hôtel 3★', nb: 35, des: 999, moyenne: 1736, max: 2490 },
    { nom: 'Hôtel 4★', nb: 98, des: 999, moyenne: 1510, max: 3999 },
    { nom: 'Hôtel 5★', nb: 45, des: 999, moyenne: 1495, max: 2390 },
  ],
  distribution: [
    { tranche: 'Moins de 1 000 €', nb: 3, pct: 2 },
    { tranche: '1 000 – 1 499 €', nb: 107, pct: 58 },
    { tranche: '1 500 – 1 999 €', nb: 49, pct: 27 },
    { tranche: '2 000 – 2 499 €', nb: 21, pct: 11 },
    { tranche: '2 500 € et plus', nb: 3, pct: 2 },
  ],
  agences: [
    { nom: 'Omra Pour Tous', nb: 112, des: 999 },
    { nom: 'Pelerinhajj', nb: 26, des: 1099 },
    { nom: 'Labbayk', nb: 13, des: 1190 },
    { nom: 'Omra Discount', nb: 11, des: 1299 },
    { nom: 'TAWAF', nb: 6, des: 1690 },
    { nom: 'Omra Sounnah', nb: 6, des: 1390 },
    { nom: 'Al Hayat Voyages', nb: 5, des: 1299 },
    { nom: 'OMRA GATE', nb: 4, des: 1399 },
  ],
};

const faqs = [
  {
    question: 'Combien coûte une Omra en 2027 ?',
    answer: "Sur les 183 offres actives analysées par omrabonsplans.fr, le prix d'une Omra en 2027 va de 999 € à 3 999 €, avec une moyenne de 1 562 €. Plus de la moitié des offres (58 %) se situent entre 1 000 € et 1 499 €. Ces prix incluent tous le visa et les vols.",
  },
  {
    question: "Quelle est la période la moins chère pour partir en Omra ?",
    answer: "D'après nos données 2027, janvier (1 308 € en moyenne), mars (1 119 €) et novembre (1 139 €) sont les périodes les moins chères. À l'inverse, le Ramadan est la période la plus chère, avec une moyenne de 1 868 € et des pics jusqu'à 3 999 €.",
  },
  {
    question: 'Le prix dépend-il des étoiles de l\'hôtel ?',
    answer: "Étonnamment, non — ou très peu. Dans notre base 2027, un hôtel 5★ revient en moyenne à 1 495 €, un 4★ à 1 510 € et un 3★ à 1 736 €. La période de départ et la durée du séjour comptent bien davantage que la catégorie de l'hôtel. C'est pourquoi il faut toujours comparer sur la période voulue.",
  },
  {
    question: 'Ville de départ : Paris est-elle vraiment plus chère ?',
    answer: "Oui. Un départ de Paris coûte en moyenne 1 664 €, contre 1 354 € depuis Lyon et 1 257 € depuis Marseille. Partir de Lyon ou de Marseille permet d'économiser en moyenne 300 à 400 € par personne. Bruxelles (1 548 €) reste proche de Paris.",
  },
];

function Bar({ label, value, max, suffix = '€' }: { label: string; value: number; max: number; suffix?: string }) {
  const pct = Math.max(3, Math.round((value / max) * 100));
  return (
    <div className="mb-4">
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-foreground font-medium">{label}</span>
        <span className="text-foreground font-semibold">{value.toLocaleString('fr-FR')}{suffix}</span>
      </div>
      <div className="h-3.5 bg-muted rounded-full overflow-hidden">
        <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function StatCard({ valeur, label, accent }: { valeur: string; label: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl p-5 border ${accent ? 'bg-primary/10 border-primary/30' : 'bg-card border-border'}`}>
      <div className="text-2xl md:text-3xl font-bold text-foreground">{valeur}</div>
      <div className="text-sm text-muted-foreground mt-1">{label}</div>
    </div>
  );
}

export default function EtudePrixOmra2027() {
  const maxVille = Math.max(...DONNEES.villes.map(v => v.moyenne));
  const maxMois = Math.max(...DONNEES.mois.map(m => m.moyenne));
  const maxEtoiles = Math.max(...DONNEES.etoiles.map(e => e.moyenne));
  const maxDist = Math.max(...DONNEES.distribution.map(d => d.pct));

  return (
    <ResponsiveLayout>
      <Helmet>
        <title>Étude des prix Omra 2027 : 183 offres analysées (999 € à 3 999 €)</title>
        <meta name="description" content="Étude 2027 des prix Omra sur 183 offres réelles : prix par ville, par mois et par hôtel. Dès 999 €, moyenne 1 562 €. Ramadan le plus cher, janvier le moins cher." />
        <meta name="keywords" content="prix omra 2027, combien coûte une omra, prix omra paris, prix omra lyon, prix omra ramadan, comparateur omra prix, omra pas cher 2027" />
        <link rel="canonical" href="https://omrabonsplans.fr/etude-prix-omra-2027" />
        <meta property="og:title" content="Étude des prix Omra 2027 : 183 offres analysées" />
        <meta property="og:description" content="Prix Omra 2027 : dès 999 €, moyenne 1 562 €. Analyse par ville, mois et hôtel sur 183 offres réelles." />
        <meta property="og:url" content="https://omrabonsplans.fr/etude-prix-omra-2027" />
        <meta property="og:type" content="article" />
        <meta property="og:image" content="https://omrabonsplans.fr/hero-kaaba-optimized.webp" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Dataset",
          "name": "Étude des prix Omra 2027",
          "description": "Analyse de 183 offres Omra actives pour 2027 : prix minimum, moyen et maximum par ville de départ, mois de départ et catégorie d'hôtel.",
          "url": "https://omrabonsplans.fr/etude-prix-omra-2027",
          "dateModified": "2026-11-29",
          "temporalCoverage": "2027-01-01/2027-12-31",
          "variableMeasured": ["prix en euros", "durée en nuits", "ville de départ", "mois de départ", "catégorie d'hôtel"],
          "creator": { "@type": "Organization", "name": "Omra Bons Plans", "url": "https://omrabonsplans.fr" },
          "measurementTechnique": "Analyse des offres actives du comparateur omrabonsplans.fr"
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Article",
          "headline": "Étude des prix Omra 2027 : 183 offres analysées",
          "description": "Prix Omra 2027 par ville, mois et hôtel sur 183 offres réelles.",
          "url": "https://omrabonsplans.fr/etude-prix-omra-2027",
          "datePublished": "2026-11-29",
          "dateModified": "2026-11-29",
          "author": { "@type": "Person", "name": "Farid d'Arabie", "jobTitle": "Expert en pèlerinage islamique" },
          "publisher": { "@type": "Organization", "name": "Omra Bons Plans", "url": "https://omrabonsplans.fr" }
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          "mainEntity": faqs.map(f => ({
            "@type": "Question",
            "name": f.question,
            "acceptedAnswer": { "@type": "Answer", "text": f.answer }
          }))
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "Accueil", "item": "https://omrabonsplans.fr" },
            { "@type": "ListItem", "position": 2, "name": "Étude des prix Omra 2027", "item": "https://omrabonsplans.fr/etude-prix-omra-2027" }
          ]
        })}</script>
      </Helmet>

      <article className="max-w-4xl mx-auto px-4 py-8 md:py-12">
        <nav aria-label="Fil d'Ariane" className="mb-6 text-sm text-muted-foreground">
          <ol className="flex flex-wrap gap-1">
            <li>
              <Link to="/" className="hover:text-primary">Accueil</Link>
              <span className="mx-1">/</span>
            </li>
            <li>
              <span className="text-foreground">Étude des prix Omra 2027</span>
            </li>
          </ol>
        </nav>

        <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold mb-4 text-foreground leading-tight">
          Combien coûte une Omra en 2027 ? Étude de {DONNEES.total} offres réelles
        </h1>
        <p className="text-lg text-muted-foreground mb-8 leading-relaxed">
          Nous avons analysé les {DONNEES.total} offres actives du comparateur pour vous donner les vrais chiffres : prix minimum, moyenne et maximum selon la <strong>ville de départ</strong>, le <strong>mois de départ</strong> et la <strong>catégorie d'hôtel</strong>. Données relevées le {DONNEES.releve}.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
          <StatCard valeur={`${DONNEES.total}`} label="offres analysées" accent />
          <StatCard valeur={`dès ${DONNEES.prix.min.toLocaleString('fr-FR')} €`} label="prix minimum constaté" />
          <StatCard valeur={`${DONNEES.prix.moyenne.toLocaleString('fr-FR')} €`} label="prix moyen" />
          <StatCard valeur={`${DONNEES.duree.moyenne} nuits`} label="durée moyenne du séjour" />
        </div>

        <div className="bg-primary/5 border border-primary/20 rounded-xl p-5 mb-10">
          <p className="text-foreground font-medium">
            📌 L'essentiel en une phrase : une Omra en 2027 coûte <strong>entre 999 € et 3 999 €</strong>, avec une moyenne de <strong>1 562 €</strong> — visa et vols inclus à 100 %. Le Ramadan est la période la plus chère, janvier la plus avantageuse.
          </p>
        </div>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Prix moyen par ville de départ</h2>
          <p className="text-base text-muted-foreground mb-6 leading-relaxed">
            Votre ville de départ change tout : partir de <strong>Lyon ou Marseille</strong> permet d'économiser <strong>300 à 400 € par personne</strong> par rapport à Paris.
          </p>
          {DONNEES.villes.map(v => (
            <Bar key={v.nom} label={`${v.nom} (${v.nb} offres, dès ${v.des.toLocaleString('fr-FR')} €)`} value={v.moyenne} max={maxVille} />
          ))}
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Prix moyen par mois de départ</h2>
          <p className="text-base text-muted-foreground mb-6 leading-relaxed">
            Le <strong>Ramadan</strong> est la période la plus chère (moyenne 1 868 €, pics à 3 999 €). <strong>Janvier</strong> offre le meilleur rapport qualité-prix en haute saison de confort.
          </p>
          {DONNEES.mois.map(m => (
            <Bar key={m.nom} label={`${m.nom} (${m.nb} offres)`} value={m.moyenne} max={maxMois} />
          ))}
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Prix moyen selon la catégorie d'hôtel</h2>
          <p className="text-base text-muted-foreground mb-6 leading-relaxed">
            Surprise : les étoiles ne font pas toujours le prix. Un <strong>5★ revient en moyenne à 1 495 €</strong>, quasiment comme un 4★ (1 510 €). La période et la durée comptent davantage que la catégorie.
          </p>
          {DONNEES.etoiles.map(e => (
            <Bar key={e.nom} label={`${e.nom} (${e.nb} offres)`} value={e.moyenne} max={maxEtoiles} />
          ))}
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Répartition des prix</h2>
          <p className="text-base text-muted-foreground mb-6 leading-relaxed">
            Plus de la moitié des offres ({DONNEES.distribution[1].pct} %) se situent entre 1 000 € et 1 499 €. Les offres sous la barre des 1 000 € restent rares (2 %).
          </p>
          {DONNEES.distribution.map(d => (
            <Bar key={d.tranche} label={`${d.tranche} — ${d.nb} offres`} value={d.pct} max={maxDist} suffix=" %" />
          ))}
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Les agences les plus représentées</h2>
          <p className="text-base text-muted-foreground mb-6 leading-relaxed">
            {DONNEES.agences[0].nom} fournit à elle seule {DONNEES.agences[0].nb} des {DONNEES.total} offres analysées. Le comparateur agrège les offres de toutes ces agences pour vous éviter de les consulter une par une.
          </p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-foreground">Agence</th>
                  <th className="text-right px-4 py-3 font-semibold text-foreground">Offres</th>
                  <th className="text-right px-4 py-3 font-semibold text-foreground">Prix dès</th>
                </tr>
              </thead>
              <tbody>
                {DONNEES.agences.map(a => (
                  <tr key={a.nom} className="border-t border-border">
                    <td className="px-4 py-2.5 text-foreground">{a.nom}</td>
                    <td className="px-4 py-2.5 text-right text-muted-foreground">{a.nb}</td>
                    <td className="px-4 py-2.5 text-right text-foreground font-medium">{a.des.toLocaleString('fr-FR')} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-4 text-foreground">Comment payer son Omra moins cher</h2>
          <ul className="space-y-3 text-base text-muted-foreground leading-relaxed">
            <li><strong className="text-foreground">1. Partez en janvier plutôt qu'au Ramadan.</strong> Économie moyenne de 560 € par personne.</li>
            <li><strong className="text-foreground">2. Comparez les villes de départ.</strong> Lyon et Marseille sont 300 à 400 € moins chères que Paris.</li>
            <li><strong className="text-foreground">3. Ne payez pas pour les étoiles.</strong> Un 5★ peut coûter moins cher qu'un 3★ selon la période.</li>
            <li><strong className="text-foreground">4. Visez la fourchette 1 000 – 1 500 €.</strong> C'est là que se concentre 58 % de l'offre.</li>
          </ul>
        </section>

        <div className="rounded-2xl bg-primary/10 border border-primary/30 p-6 md:p-8 mb-12 text-center">
          <h2 className="text-xl md:text-2xl font-bold text-foreground mb-2">Trouvez votre Omra au meilleur prix</h2>
          <p className="text-muted-foreground mb-5">Comparez les {DONNEES.total} offres en un clic, filtrez par ville, période et budget.</p>
          <Link to="/" className="inline-block bg-primary text-primary-foreground font-semibold px-6 py-3 rounded-xl hover:bg-primary/90 transition-colors">
            Comparer les offres Omra →
          </Link>
        </div>

        <section className="mb-12">
          <h2 className="text-2xl font-bold mb-6 text-foreground">Questions fréquentes</h2>
          <div className="space-y-4">
            {faqs.map(f => (
              <div key={f.question} className="rounded-xl border border-border bg-card p-5">
                <h3 className="font-semibold text-foreground mb-2">{f.question}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <InternalLinks
          currentPage="/etude-prix-omra-2027"
          links={[
            { href: '/quand-partir-omra', label: 'Quand partir en Omra', description: 'Météo mois par mois' },
            { href: '/omra-ramadan-2027', label: 'Omra Ramadan 2027', description: 'Prix et conseils' },
            { href: '/comparateur-omra-france', label: 'Comparateur Omra France', description: 'Toutes les offres' },
            { href: '/visa-omra-france', label: 'Visa Omra France', description: 'Démarches et délais' },
          ]}
        />
      </article>
    </ResponsiveLayout>
  );
}
