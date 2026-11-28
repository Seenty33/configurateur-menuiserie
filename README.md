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
4. **Chez vous** : photo de la pièce, alignement du meuble 3D sur la photo, photomontage téléchargeable (gratuit) et rendu photoréaliste par IA (quota limité).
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

## Firebase (développement)

1. Créer un projet Firebase, activer **Firestore** et l'**authentification anonyme**.
2. Copier `.env.example` en `.env.local` et y mettre la configuration SDK web.
3. Déployer les règles de sécurité `firestore.rules`.

Les projets envoyés sont stockés dans la collection `configurations` (`config`, `contact`, `status`, `createdAt`). Sans configuration Firebase, l'application tourne en mode démo et stocke les envois dans le navigateur.

## Rendu photoréaliste par IA

Le client photographie sa pièce et aligne le meuble 3D dessus. Le **photomontage** (photo + 3D) est produit dans le navigateur, sans IA ni coût. Sur demande, ce montage est envoyé à `POST /api/render` (Worker Cloudflare, `worker/index.ts` → `server/render.ts`), qui le fait retravailler par **FLUX.2 sur Workers AI** pour obtenir une image réaliste, sans changer la pièce ni l'agencement.

### Garde-fous de consommation

Tous les garde-fous sont côté serveur, testés dans `server/render.test.ts` :

| Garde-fou | Réglage | Effet |
|---|---|---|
| Interrupteur général | `AI_PROVIDER` = `cloudflare` / `mock` / `off` | `off` (ou absent) coupe tout appel IA |
| Échec fermé | binding KV `RENDER_KV` | sans KV, aucun appel IA réel n'est possible |
| Quota par visiteur | `AI_DAILY_LIMIT_PER_USER` (3) | par IP anonymisée (hachée avec `QUOTA_SALT`) |
| Plafond global | `AI_DAILY_LIMIT_GLOBAL` (30) | bloque tout le site une fois atteint |
| Anti-rafale | 60 s | un rendu par visiteur et par minute |
| Cache 24 h | automatique | une demande identique ne coûte rien |
| Taille | 1,5 Mo max, JPEG 256–1024 px | images réduites dans le navigateur avant envoi |
| Prompt imposé | catalogue | l'API ne peut pas générer autre chose qu'un meuble du catalogue |
| Origine | `AI_ALLOWED_ORIGINS` | seul le site peut appeler l'API |
| Délai | 60 s serveur, 90 s navigateur | pas de requête qui traîne |

Côté navigateur : bouton bloqué pendant un rendu, consentement obligatoire, et un montage inchangé n'est pas renvoyé.

### Activer l'IA (gratuit pour tester)

Déjà en place : les bindings `AI` et `RENDER_KV` sont déclarés dans `wrangler.toml`. Il reste seulement à définir le secret `QUOTA_SALT` dans le tableau de bord (Worker → Settings → Variables and Secrets → type Secret).

Workers AI inclut une allocation gratuite quotidienne. Sur l'offre Workers gratuite, une fois cette allocation épuisée, les appels échouent : il n'y a pas de facturation surprise. Ces conditions sont à confirmer sur la page de tarifs Cloudflare au moment de l'activation. Après les premiers essais, regarder la consommation réelle par image dans *Workers AI > Usage* et ajuster `AI_DAILY_LIMIT_GLOBAL`.

**À vérifier au premier essai réel** : le nom du champ image de FLUX.2 (`AI_IMAGE_FIELD`, `input_image_0` par défaut) et le modèle (`AI_MODEL` : `flux-2-klein-4b`, plus économique, ou `flux-2-dev`, de meilleure qualité). Ces deux valeurs se changent dans `wrangler.toml` sans toucher au code.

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
- [ ] Back-office atelier : liste des projets reçus, statut, ouverture de la config en 3D.
- [ ] Chiffrage automatique (prix au m² par matière + quincaillerie + main-d'œuvre).
- [ ] Niches non rectangulaires : sous-pente, angle, poteau, plinthe murale.
- [ ] Portes coulissantes, éclairage LED, accessoires (porte-pantalons, range-chaussures, miroir).
- [ ] Redimensionnement direct à la souris dans la vue 3D.
- [ ] Partage de projet par lien et compte client.
