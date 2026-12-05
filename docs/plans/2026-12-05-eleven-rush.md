# Eleven Rush — mini-jeu concours avec classement (plan)

> Statut : proposition, rien n'est développé. Les points marqués **❓** attendent ta décision.

## 1. L'idée en une phrase

**Capitaine Onze**, la mascotte d'Eleven Shop, traverse Roanne de nuit avec son jetpack en canettes
pour rejoindre la boutique. Le joueur tape sur l'écran pour le faire monter, passe entre les
obstacles et gobe des **fruits du dragon** pour gagner des points. Pendant **5 jours**, un classement
en direct départage les joueurs : **cadeau au 1er et au 2e**.

Pourquoi pas Luffy / Flappy Bird tels quels : Luffy appartient à One Piece (Shueisha / Toei) et ne
peut pas servir à faire la promo d'un commerce ; Flappy Bird est un jeu existant qu'on ne recopie
pas. On garde le **principe** (taper pour voler entre des obstacles, très addictif) et l'**ambiance**
manga / pirate, avec un personnage et un jeu 100 % à nous : aucun risque, et la mascotte devient
réutilisable partout (Snap, stickers, sacs de livraison, site).

## 2. La mascotte : Capitaine Onze

Croquis vectoriel : [mascotte/capitaine-onze.svg](mascotte/capitaine-onze.svg)

| | |
|---|---|
| **Nom** | Capitaine Onze (« Eleven » = onze) |
| **Rôle** | le livreur pirate de la nuit : il rapporte tes courses à n'importe quelle heure |
| **Look** | jeune, sourire énorme, cheveux noirs en pointes ; tricorne noir avec l'emblème **« E. »** rose néon (le logo de la boutique) ; écharpe rose qui flotte ; blouson orange ; baskets blanches à lacets roses |
| **Pouvoir** | un **jetpack fait de deux canettes** de boisson énergisante (flammes roses) ; chaque **fruit du dragon** avalé lui donne un boost |
| **Couleurs** | noir `#0A0A0A`, rose néon `#FF2A85`, orange `#FF6B35`, jaune ambré `#FBBF24` (charte du site) |
| **Ambiance** | nuit, néons, lune, Roanne endormie — comme la boutique, ouverte 24 h/24 |
| **À éviter** | chapeau de paille, cicatrice sous l'œil, gilet rouge, corps élastique : tout ce qui rappelle Luffy |

### Prompts prêts à coller dans Nano Banana (Gemini)

Je n'ai pas accès à Nano Banana : colle ces prompts dans Gemini (application ou
aistudio.google.com). Joins le croquis `capitaine-onze.svg` (exporté en PNG) comme référence pour
garder le même personnage d'une image à l'autre.

**1. Planche personnage**
```
Original mascot character sheet for "Eleven Shop", a 24/7 night grocery and delivery shop in a
French town. Modern anime chibi game-mascot style, bold clean outlines, vibrant cel shading, neon
rim light, deep black background, palette neon pink #FF2A85, orange #FF6B35, amber #FBBF24.
Character "Capitaine Onze": energetic young night-delivery pirate, huge confident grin, spiky black
hair, black tricorn captain hat with a glowing neon-pink letter "E" followed by a pink dot as emblem
(no skull), neon-pink scarf flowing, short orange bomber jacket over black t-shirt, black cargo
shorts, white sneakers with pink laces. On his back a small rocket jetpack made of two big silver
energy-drink cans with pink flames. He holds a pink dragon fruit (pitaya). Turnaround sheet: front,
side, back views, three expression heads (joyful, determined, surprised). Title "CAPITAINE ONZE".
Fully original design, no straw hat, no resemblance to any existing anime character.
```

**2. Sprites du jeu (fond transparent)**
```
Game sprite sheet, transparent background, same character "Capitaine Onze" (see reference image):
side view flying to the right with his energy-can jetpack, 4 animation frames (flames small to big),
1 frame eating a dragon fruit with cheeks full, 1 frame hit/dizzy with stars. Also separate sprites:
a pink dragon fruit with green leaves, a golden dragon fruit (rare bonus), a neon pink "E." coin.
Flat cel-shaded 2D mobile game style, crisp outlines, consistent scale.
```

**3. Décor (défilement horizontal)**
```
Seamless horizontal parallax background for a mobile arcade game, night in a small French town
(Roanne): old stone buildings, rooftops, a canal, street lamps, a big moon, starry sky, neon pink
and orange glow. Three separate layers: far sky with moon, middle rooftops, near street. Obstacles:
pairs of vertical neon pipes styled like grocery-store shelves full of soda cans, black with pink
neon edges. At the end a small glowing night shop with a neon sign "ELEVEN". 2D cel-shaded style,
no text except the shop sign.
```

**4. Affiche Snap du concours (format story 9:16)**
```
Vertical 9:16 Snapchat story poster, black background with neon pink and orange glow. The mascot
"Capitaine Onze" (see reference) flies upward with his energy-can jetpack, biting a dragon fruit,
dragon fruits flying around. Big bold title "ELEVEN RUSH", subtitle "Le concours de 5 jours",
text "1er et 2e gagnent un cadeau", "Joue sur elevenshop.fr", Snapchat handle "elevenshop42300".
Bebas Neue style bold condensed typography, anime chibi style, very eye-catching.
```

## 3. Le jeu

- **Commandes** : un tap (ou espace / clic) = Onze donne un coup de jetpack et remonte ; la gravité le fait redescendre.
- **Obstacles** : paires de « rayons néon » (tuyaux en forme d'étagères de canettes) avec un passage ; le passage rétrécit et la vitesse augmente avec la distance.
- **Points** : +1 par obstacle franchi ; **fruit du dragon** placé dans le passage = +3 ; **fruit doré** rare = +10 et 3 s d'invincibilité ; série de fruits = multiplicateur (×2, ×3).
- **Fin de partie** : contact avec un obstacle ou le sol = une vie perdue.
- **Sensations** : son et vibration au tap, petite secousse de l'écran à l'impact, confettis quand on bat son record ou qu'on entre dans le top 10.
- **Technique** : canvas 2D en 60 images/s, sans bibliothèque lourde ; fonctionne dans le navigateur Snapchat (iPhone et Android).

## 4. Règles du concours

- **Durée** : 5 jours (ex. lundi 18:00 → samedi 18:00, heure de Paris), puis une nouvelle saison.
- **Inscription** : pseudo (3–16 caractères, filtre anti-insultes, unique) + adresse e-mail (une seule inscription par adresse, même vérification que le ticket à gratter).
- **Vies** : 2 vies, plus une 3e débloquable (voir § 5). Le score retenu = **meilleure partie**.
  - **❓ 2 vies pour tout le concours, ou 2 vies par jour ?** Je recommande **2 par jour** : les gens reviennent chaque jour pour améliorer leur score, c'est ça qui fait vivre le classement. Avec 2 vies au total, la plupart des joueurs auront fini en 3 minutes.
- **Égalité** : celui qui a atteint le score en premier passe devant.
- **Gagnants** : 1er et 2e à la fin de la saison, contactés par e-mail et annoncés sur Snap.
  - **❓ Quels lots ?** Exemples : 1er = 30 € de courses offertes, 2e = 15 €, plus bon −3 € pour tout le top 10.
- **Règlement** affiché sur la page (jeu gratuit, sans obligation d'achat, dates, lots, désignation des gagnants, exclusion des tricheurs).

## 5. La 3e vie « pub Eleven »

1. Le joueur publie une story Snap qui parle d'Eleven et du concours (l'affiche du § 2 est fournie, prête à partager, avec un lien vers le jeu).
2. Sur le site, il envoie sa **preuve** : capture d'écran de la story (photo compressée automatiquement à ~200 Ko).
3. Dans l'admin, tu vois la capture, et tu cliques **Valider** ou **Refuser** (avec un motif).
4. Validé → la 3e vie apparaît automatiquement chez le joueur (et un e-mail le prévient, si l'envoi d'e-mails est en place).

## 6. Récupérer sa partie avec son e-mail

- Sur un nouveau téléphone, le joueur tape son e-mail → il reçoit un **code à 6 chiffres** → il retrouve son pseudo, ses vies et ses scores.
- Bonus : ça **vérifie que l'adresse est réelle**, ce qui manque au ticket à gratter (aujourd'hui on peut inventer des adresses Gmail).
- Il faut un **service d'envoi d'e-mails** (ex. Resend, offre gratuite ~3 000 e-mails/mois, installable via le Marketplace Vercel). ❓ **À valider** : c'est un compte à créer à ton nom.

## 7. Anti-triche (indispensable avec des lots)

Un jeu dans le navigateur peut être trafiqué : sans protection, quelqu'un envoie « 99 999 points » en 5 minutes.

- **Le serveur ouvre chaque partie** (jeton unique, heure de début, graine qui fixe la position des obstacles) et vérifie qu'il reste une vie.
- **À la fin**, le navigateur envoie le score avec le journal des taps ; le serveur **rejoue la partie** avec la même graine et vérifie qu'on obtient bien ce score. Un score incohérent est refusé.
- Contrôles simples en plus : durée minimale par point, une seule partie en cours par joueur, limites par IP / appareil.
- Dans l'admin : bouton **Exclure** un joueur (ses scores disparaissent du classement).

## 8. Classement

- Page du jeu : **top 10** (pseudo, score, médailles 🥇🥈), **ta place**, et « **encore 12 points pour dépasser @pseudo** ».
- Compte à rebours de la fin de saison bien visible.
- Mise à jour toutes les 15–20 s (pas de temps réel permanent, pour ménager le quota Supabase).

## 9. Panel admin — nouvel onglet « Concours »

- **Saison** : dates, lots, ouvrir / fermer, démarrer une nouvelle saison (remise à zéro).
- **Joueurs** : pseudo, e-mail, vies utilisées, meilleur score, nombre de parties, IP / appareil, badges « suspect » (comme pour le ticket à gratter).
- **Preuves à valider** : vignette de la capture, Valider / Refuser, compteur de preuves en attente.
- **Classement** : vue complète, exclusion, désignation des gagnants, export.

## 10. Données (Supabase)

| Table | Contenu |
|---|---|
| `arcade_seasons` | id, nom, début, fin, lots, statut |
| `arcade_players` | id, saison, pseudo, e-mail, clé e-mail, vies bonus, exclu, IP / appareil, dates |
| `arcade_runs` | id, joueur, graine, début, fin, score, journal des taps, valide |
| `arcade_proofs` | id, joueur, image, statut (en attente / validée / refusée), motif, date |

Les captures de preuve sont stockées dans un espace de fichiers privé (Supabase Storage ou Vercel Blob).

## 11. Prérequis avant de lancer

1. **Quota Supabase** : l'organisation dépasse déjà le quota gratuit (trafic des photos produits, blocage prévu le **15 décembre**). Il faut d'abord faire servir les photos par Vercel, sinon le jeu et les commandes risquent d'être coupés.
2. **Service d'e-mails** (§ 6) si on veut la récupération par code.
3. **Visuels** : générés avec Nano Banana à partir des prompts du § 2 (ou je reste sur des dessins vectoriels faits main, plus simples mais moins « wow »).

## 12. Étapes de réalisation

| Étape | Contenu |
|---|---|
| 0 | Photos produits servies par Vercel (quota Supabase) |
| 1 | Moteur du jeu jouable (canvas, physique, obstacles, fruits, sons) avec visuels provisoires |
| 2 | Inscription pseudo + e-mail, vies, saisons, enregistrement des scores côté serveur avec vérification |
| 3 | Classement en direct + page règlement |
| 4 | Preuve Snap + validation dans l'admin + 3e vie |
| 5 | Récupération par code e-mail |
| 6 | Visuels définitifs (mascotte, décor, affiche Snap), tests sur iPhone / Android dans Snapchat |
| 7 | Lancement : affiche Snap, lien en bio, suivi dans l'admin |

## 13. Décisions à prendre

1. **Nom** : « Eleven Rush », ou autre ?
2. **Mascotte** : Capitaine Onze te convient ? (nom, look)
3. **Vies** : 2 pour tout le concours, ou 2 par jour (recommandé) ?
4. **Lots** du 1er et du 2e (et éventuellement du top 10) ?
5. **Dates** de la première saison ?
6. **Envoi d'e-mails** : OK pour créer un compte Resend (gratuit) ?
