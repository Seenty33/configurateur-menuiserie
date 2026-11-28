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
4. **Devis** : récapitulatif, aperçu de la fiche de débit, export CSV/JSON, formulaire d'envoi à l'atelier.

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
  store.ts          état global (zustand) + historique
```

**Principe clé** : la vue 3D et la fiche de débit sont générées à partir de la **même liste de pièces** (`buildModel`). Ce que le client voit est exactement ce que l'atelier découpe.

Les règles de construction (épaisseurs, jeux, coulisses, retrait des tiroirs intérieurs, rainure de fond…) sont des constantes en tête de `geometry.ts` et `catalog.ts`, à ajuster selon tes méthodes d'atelier.

## Firebase (développement)

1. Créer un projet Firebase, activer **Firestore** et l'**authentification anonyme**.
2. Copier `.env.example` en `.env.local` et y mettre la configuration SDK web.
3. Déployer les règles de sécurité `firestore.rules`.

Les projets envoyés sont stockés dans la collection `configurations` (`config`, `contact`, `status`, `createdAt`). Sans configuration Firebase, l'application tourne en mode démo et stocke les envois dans le navigateur.

## Déploiement Cloudflare Pages

- **Via Git (recommandé)** : dans Cloudflare > Workers & Pages > Créer > Pages > connecter le dépôt. Commande de build `npm run build`, dossier de sortie `dist`. Ajouter les variables `VITE_FIREBASE_*` dans les paramètres du projet Pages.
- **En ligne de commande** : `npx wrangler login` puis `npm run deploy`.

## Feuille de route

- [ ] Fiche de débit atelier : validation des règles avec l'atelier, export PDF, sens du fil, chants à plaquer, optimisation de calepinage.
- [ ] Back-office atelier : liste des projets reçus, statut, ouverture de la config en 3D.
- [ ] Chiffrage automatique (prix au m² par matière + quincaillerie + main-d'œuvre).
- [ ] Niches non rectangulaires : sous-pente, angle, poteau, plinthe murale.
- [ ] Portes coulissantes, éclairage LED, accessoires (porte-pantalons, range-chaussures, miroir).
- [ ] Redimensionnement direct à la souris dans la vue 3D.
- [ ] Partage de projet par lien et compte client.
