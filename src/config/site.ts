/**
 * ══════════════════════════════════════════════
 *  ELEVEN SHOP — Site configuration
 * ══════════════════════════════════════════════
 */

export const siteConfig = {
  name: 'Eleven Shop',
  tagline: 'Votre épicerie de nuit à Roanne',
  description:
    'Épicerie ouverte 24h/24 à Roanne (42300). Livraison à domicile de boissons, snacks et produits du quotidien.',
  url: 'https://elevenshop.fr',
  locale: 'fr-FR',

  contact: {
    phone: '07 59 84 30 41',
    email: 'contact@elevenshop.fr',
    address: '21 rue Anatole France, 42300 Roanne',
  },

  /* Paramètres par défaut — modifiables via l'admin */
  defaults: {
    minOrderCents: 1500,       // 15 €
    deliveryFeeCents: 300,     // 3 €
    freeDeliveryAboveCents: 3000, // gratuit au-dessus de 30 €
    allowedPostalCodes: ['42300', '42120', '42370', '42153'],
  },

  /* Tarification de la livraison à la distance (voir src/lib/delivery-fee.ts) */
  deliveryPricing: {
    // Position GPS de la boutique (21 rue Anatole France)
    shopLocation: { lat: 46.03464, lon: 4.06969 }, // 21 rue Anatole France, Roanne centre (exact point given by the owner), NOT the Le Coteau street of the same name
    // Villes livrées au tarif de base (frais "standard" de l'admin)
    zoneCities: ['Roanne', 'Le Coteau', 'Riorges'],
    // Prix fixes par commune (priment sur la distance)
    communeFees: {
      'Saint-Romain-la-Motte': 1000, // 10 €
      Renaison: 1000, // 10 €
      "Saint-André-d'Apchon": 1200, // 12 €
      'Saint-Germain-Lespinasse': 1200, // 12 €
      'Saint-Forgeux-Lespinasse': 1500, // 15 €
      'Saint-Just-en-Chevalet': 2000, // 20 € — commune la plus loin livrée
    } as Record<string, number>,
    // Au-delà de includedKm, autres communes : paliers selon la distance routière
    distanceTiers: [
      { upToKm: 12, feeCents: 1000 }, // 8–12 km : 10 €
      { upToKm: 15, feeCents: 1200 }, // 12–15 km : 12 €
      { upToKm: 17, feeCents: 1500 }, // 15–17 km : 15 € (≈ Saint-Forgeux-Lespinasse)
    ],
    // Au-delà du dernier palier : 15 € + 1,20 €/km au-delà de 17 km, arrondi à l'euro (ex. Ambierle ≈ 17 €)
    farPerKmCents: 120,
    // Plafond des frais affichés en ligne (un éventuel supplément est convenu par téléphone avec le client)
    maxFeeCents: 2000, // 20 €
    // km de route couverts par le tarif de base (distance boutique -> adresse)
    includedKm: 8,
    // Rayon de livraison max (km de route) pour les communes hors de la liste de l'admin
    maxKm: 30,
  },

  /* Jeu "Ticket à gratter" (page /jeu) */
  game: {
    // Session du jeu : l'incrémenter remet le jeu à zéro (nouveaux cookies, anciens bons refusés)
    round: 2,
    winChance: 0.2, // vraie probabilité de gagner le gros lot (1 chance sur 5)
    winCents: 300, // bon gagnant : -3 € sur une livraison
    consolationCents: 150, // bon perdant : -1,50 €
    validityHours: 48, // durée de validité des deux bons
    cooldownDays: 7, // une partie par semaine
    // Opération limitée : jeu ouvert 48 h, jusqu'au lundi 7 décembre 02:30 (heure de Paris) — dates en UTC
    startsAt: '2026-12-05T01:00:00Z',
    endsAt: '2026-12-07T01:30:00Z',
  },

  /* Mini-jeu concours "Eleven Rush" (page /rush) — saison de 5 jours */
  rush: {
    season: 's1', // changer d'identifiant = nouvelle saison (classement remis à zéro)
    name: 'Eleven Rush',
    // Dates en UTC. Avant le début : mode entraînement seulement (scores non enregistrés)
    startsAt: '2026-12-07T23:00:00Z', // mardi 8 déc. 00:00 (Paris)
    endsAt: '2026-12-12T23:00:00Z', // dimanche 13 déc. 00:00 (Paris) : 5 jours pleins, du 8 au 12
    livesPerDay: 2, // vies par jour (heure de Paris)
    bonusLivesPerDay: 1, // vie en plus chaque jour après une preuve Snap validée
    prizes: ['20 € à dépenser en magasin', '10 € à dépenser en magasin'], // 1er, 2e
  },

  social: {
    snapchat: 'elevenshop42300',
    instagram: '',
    facebook: '',
    telegram: '',
  },

  seo: {
    title: 'Eleven Shop — Épicerie de nuit Roanne | Livraison 24h/24',
    description:
      'Commandez vos boissons, snacks et produits du quotidien. Livraison rapide à Roanne et alentours, 24h/24, 7j/7.',
    keywords: [
      'épicerie de nuit',
      'Roanne',
      'livraison',
      '24h/24',
      'boissons',
      'snacks',
      'épicerie livraison Roanne',
    ],
  },
} as const;
