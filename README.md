# Configurateur menuiserie sur mesure

Application web qui permet à un client de configurer en 3D son **dressing** ou sa **bibliothèque sur mesure**, à partir des cotes de sa niche, puis d'envoyer son projet à l'atelier. Chaque configuration produit automatiquement une **fiche de débit** pour la fabrication.

## Démarrer

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests du moteur de cotes
npm run build      # build de production dans dist/
```

## Parcours client

1. **Espace** : type de meuble, cotes de la niche (L × H × P), profondeur du meuble, socle, fond.
2. **Agencement** : nombre de colonnes, largeurs (automatiques ou fixées 🔒), façade (ouvert, porte gauche/droite, double porte), modèles rapides, zones empilées (étagères, penderie, tiroirs, niche ouverte) avec hauteurs et nombre d'étagères/tiroirs. La sélection se fait sur le plan 2D, dans la liste ou par clic en 3D. Des conseils de fabrication s'affichent en direct (portée d'étagère, hauteur de penderie, tiroirs trop hauts…).
3. **Finitions** : décor du caisson et des façades (mélaminé, bois plaqué, laqué), poignées.
4. **Chez vous** : le client envoie une photo de sa pièce et choisit l'emplacement du meuble ; Gemini compose une image du meuble installé chez lui à partir de la photo, du rendu 3D et du plan coté (quota limité).
5. **Devis** : récapitulatif, aperçu de la fiche de débit, export CSV/JSON, formulaire d'envoi à l'atelier.

Annuler/rétablir : `Ctrl+Z` / `Ctrl+Maj+Z`. Le brouillon est conservé dans le navigateur.

## Architecture

```
src/
  model/            ← cœur métier, sans dépendance à React ni à la 3D
    types.ts        Config : niche, colonnes, zones, finitions (cotes en mm)
    layout.ts       répartition des largeurs/hauteurs au mm près, modèles, config par défaut
    geometry.ts     génère TOUTES les pièces (dimensions + position) et la quincaillerie
    cutlist.ts      fiche de débit (regroupement des pièces identiques), export CSV
    validate.ts     règles de fabrication et conseils
    catalog.ts      catalogue des finitions, poignées et limites atelier
  three/            rendu 3D (react-three-fiber) à partir de geometry.ts
  components/       interface des étapes, plan de façade 2D
  lib/firebase.ts   envoi des projets (Firestore, auth anonyme)
  visual.ts         photo, capture du photomontage, appel du rendu IA
  store.ts          état global (zustand) + historique
server/render.ts    service de rendu IA et garde-fous (testé)
worker/index.ts     Worker Cloudflare : site statique + routes /api/*
```

**Principe clé** : la vue 3D et la fiche de débit sont générées à partir de la **même liste de pièces** (`buildModel`). Ce que le client voit est exactement ce que l'atelier découpe.

Les règles de construction (épaisseurs, jeux, coulisses, retrait des tiroirs intérieurs, rainure de fond…) sont des constantes en tête de `geometry.ts` et `catalog.ts`, à ajuster selon tes méthodes d'atelier.

## Espace atelier (`/atelier`)

Back-office réservé à l'atelier, à l'adresse `https://<votre-site>/atelier` (non référencé par les moteurs de recherche).

- **Projets** : liste en temps réel, filtres par statut, recherche (référence, client, ville).
- **Fiche projet** :
  - *Synthèse* : coordonnées du client, message, configuration détaillée, vue 3D.
  - *Fabrication* : contrôles de fabrication, fiche de débit, quincaillerie, export CSV, impression A4.
  - *Devis* : calcul automatique à partir des tarifs, lignes modifiables, remise, TVA, acompte, impression ou PDF.
  - *Suivi* : historique des statuts et notes internes.
- **Cycle de vie** : Nouveau → En étude → Devis envoyé → Accepté → En fabrication → Terminé (ou Refusé / Annulé). Le passage à « Devis envoyé » exige un devis enregistré.
- **Tarifs** : prix au m² par finition, quincaillerie, main-d'œuvre, pose, TVA, acompte, en-tête de l'entreprise.

## Firebase

- **Authentication** : *Anonyme* pour les clients, *E-mail/Mot de passe* pour l'atelier.
- **Firestore** :
  - `configurations` : projets ;
  - `admins/{uid}` : comptes atelier ;
  - `settings/tarifs` : tarifs.
- **Règles** (`firestore.rules`) :
  - un client crée son propre projet, dont le contenu est contrôlé, et ne peut que le relire ;
  - seul un compte présent dans `admins` lit et fait évoluer les projets ;
  - l'atelier ne peut pas réécrire la demande du client.
- **Configuration web** : dans `src/lib/firebase-config.ts`. Ces valeurs sont publiques par nature : la sécurité repose sur les règles.

### Mise en place

1. Console Firebase : créer le projet, activer Authentication (fournisseurs *Anonyme* et *E-mail/Mot de passe*) et Firestore.
2. Ajouter une application Web et reporter sa configuration dans `src/lib/firebase-config.ts`.
3. Authentication → Paramètres → **Domaines autorisés** : ajouter le domaine du site (`….workers.dev` ou votre domaine).
4. Firestore → **Règles** : coller le contenu de `firestore.rules`, puis Publier (ou `npx firebase login` puis `npm run firebase:rules`, après avoir mis l'identifiant du projet dans `.firebaserc`).
5. Authentication → Utilisateurs → **Ajouter un utilisateur** (votre e-mail et un mot de passe), puis copier son UID.
6. Firestore → créer la collection `admins` avec un document dont l'ID est cet UID (un champ `role` = `atelier`).

### Tests

```bash
npm test             # moteur de cotes, devis, garde-fous IA
npm run test:rules   # règles Firestore sur l'émulateur (Java requis)
npm run emulators    # émulateurs Auth + Firestore pour développer sans toucher au vrai projet
```

Avec les émulateurs, lancer l'interface avec `VITE_FIREBASE_EMULATOR=true VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_PROJECT_ID=demo-configurateur npm run dev`.

## Projection photoréaliste par IA (Gemini)

Le client envoie **une photo de sa pièce** et choisit l'emplacement du meuble (mur du fond, de gauche, de droite, ou dans la niche). L'application y joint automatiquement :
- **un rendu 3D du meuble seul** (fond blanc, portes fermées) ;
- **son plan de façade coté** (intérieur, portes ouvertes), dessiné à partir de la configuration (`src/plan.ts`) ;
- **ses caractéristiques** (dimensions, colonnes, portes, tiroirs, finitions).

`POST /api/render` (Worker Cloudflare, `worker/index.ts` → `server/render.ts`) envoie les trois images à **Gemini**. La consigne commence par « Aide-moi à me projeter avec ce meuble dans cette pièce », suivie des précisions construites par le serveur. Gemini renvoie une image du meuble installé dans la pièce, au format de la photo. Le résultat s'affiche avec un comparateur avant/après et les images envoyées.

Fournisseurs possibles (`AI_PROVIDER` dans `wrangler.toml`) : `gemini` (par défaut), `cloudflare` (FLUX.2 sur Workers AI), `mock` (tests, aucun appel) ou `off`.

### Activer Gemini

1. Créer une clé sur Google AI Studio (aistudio.google.com → *Get API key*).
2. La restreindre à l'**API Generative Language** dans Google Cloud (Identifiants → la clé → Restrictions d'API).
3. L'enregistrer comme **secret** du Worker : Cloudflare → Worker → *Settings* → *Variables and Secrets* → *Add* → type **Secret**, nom `GEMINI_API_KEY`. Elle ne doit jamais apparaître dans le code ni dans `wrangler.toml`.
4. Définir un **plafond de dépenses / alerte budgétaire** dans Google Cloud (Facturation → Budgets et alertes).

Modèle : `GEMINI_MODEL` dans `wrangler.toml` (`gemini-3.1-flash-image` par défaut, `gemini-3-pro-image` pour la meilleure qualité, `gemini-3.1-flash-lite-image` pour le coût le plus bas). Sans clé, l'API refuse proprement (« Service de projection non configuré ») sans rien consommer.

### Garde-fous de consommation

Tous les garde-fous sont côté serveur, testés dans `server/render.test.ts` :

| Garde-fou | Réglage | Effet |
|---|---|---|
| Interrupteur général | `AI_PROVIDER` = `gemini` / `cloudflare` / `mock` / `off` | `off` (ou absent) coupe tout appel IA |
| Échec fermé | binding KV `RENDER_KV` | sans KV, aucun appel IA réel n'est possible |
| Quota par visiteur | `AI_DAILY_LIMIT_PER_USER` (3) | par IP anonymisée (hachée avec `QUOTA_SALT`) |
| Plafond global | `AI_DAILY_LIMIT_GLOBAL` (20) | bloque tout le site une fois atteint |
| Anti-rafale | 60 s | un rendu par visiteur et par minute |
| Cache 24 h | automatique | une demande identique ne coûte rien |
| Taille | 4 Mo max, 3 JPEG de 256 à 1024 px | images réduites dans le navigateur avant envoi |
| Prompt imposé | catalogue + nombres bornés | l'API ne peut pas générer autre chose qu'un meuble du catalogue |
| Origine | `AI_ALLOWED_ORIGINS` | seul le site peut appeler l'API |
| Délai | 90 s serveur, 120 s navigateur | pas de requête qui traîne |

Côté navigateur : bouton bloqué pendant une projection, consentement obligatoire, et une demande identique à la précédente n'est pas renvoyée.

### Option Workers AI (Cloudflare, allocation gratuite)

Déjà en place : les bindings `AI` et `RENDER_KV` sont déclarés dans `wrangler.toml`. Il reste seulement à définir le secret `QUOTA_SALT` dans le tableau de bord (Worker → Settings → Variables and Secrets → type Secret).

Workers AI inclut une allocation gratuite quotidienne. Sur l'offre Workers gratuite, une fois cette allocation épuisée, les appels échouent : il n'y a pas de facturation surprise. Ces conditions sont à confirmer sur la page de tarifs Cloudflare au moment de l'activation. Après les premiers essais, regarder la consommation réelle par image dans *Workers AI > Usage* et ajuster `AI_DAILY_LIMIT_GLOBAL`.

**À vérifier au premier essai réel** : le nom des champs image de FLUX.2 (`AI_IMAGE_FIELD_PREFIX`, `input_image_` par défaut, soit `input_image_0` pour la pièce et `input_image_1` pour le meuble) et le modèle (`AI_MODEL` : `flux-2-klein-4b`, plus économique, ou `flux-2-dev`, de meilleure qualité). Ces deux valeurs se changent dans `wrangler.toml` sans toucher au code.

### Développement local

```bash
cp .dev.vars.example .dev.vars   # AI_PROVIDER=mock : aucun appel IA
npm run dev:api                  # Worker sur :8788 (nécessite wrangler login)
npm run dev                      # interface sur :5173, /api relayé vers :8788
```

### Passer à une version payante plus tard

`server/render.ts` isole l'appel au modèle dans `runProvider`. Pour un modèle tiers (Gemini, FLUX Kontext via fal.ai ou Replicate…), ajouter une branche dans cette fonction avec sa clé (`wrangler secret put`). Tous les garde-fous restent actifs tels quels. Il est aussi conseillé d'ajouter :
- **Cloudflare AI Gateway** : journal des coûts, limite de débit et cache supplémentaires, sans changer le code.
- **Turnstile** : protection anti-robots gratuite sur le bouton de rendu.
- Un plafond de dépenses chez le fournisseur choisi.

## Déploiement Cloudflare (Workers)

L'application est un **Worker avec fichiers statiques** (`wrangler.toml`) : le site (`dist/`) est servi directement, et seules les routes `/api/*` exécutent `worker/index.ts`.

- **Automatique** : le Worker est relié au dépôt GitHub (Workers Builds). Chaque push sur `main` lance `npm run build` puis `npx wrangler deploy`.
- **À la main** : `npx wrangler login` puis `npm run deploy`.

Les variables non secrètes sont dans `[vars]` de `wrangler.toml`, qui fait foi : une valeur modifiée dans le tableau de bord est écrasée au déploiement suivant. Les **secrets** (`QUOTA_SALT`) se gèrent dans le tableau de bord et sont conservés. Pour Firebase, les variables `VITE_FIREBASE_*` doivent être disponibles **au moment du build** (Settings → Build → Variables).

## Feuille de route

- [ ] Fiche de débit atelier : validation des règles avec l'atelier, export PDF, sens du fil, chants à plaquer, optimisation de calepinage.
- [x] Back-office atelier : projets, statuts, devis, fiche de débit imprimable, tarifs.
- [ ] Notifications e-mail (nouveau projet pour l'atelier, devis pour le client).
- [ ] Espace client : suivi de son projet et acceptation du devis en ligne.
- [ ] Chiffrage automatique (prix au m² par matière + quincaillerie + main-d'œuvre).
- [ ] Niches non rectangulaires : sous-pente, angle, poteau, plinthe murale.
- [ ] Portes coulissantes, éclairage LED, accessoires (porte-pantalons, range-chaussures, miroir).
- [ ] Redimensionnement direct à la souris dans la vue 3D.
- [ ] Partage de projet par lien et compte client.
