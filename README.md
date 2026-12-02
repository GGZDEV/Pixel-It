# Pixel Plan

Éditeur de plan 3D en pixel art, pensé pour les combles (rampants, noues, croupes).

## Lancer

Double-clic sur `Lancer Pixel Plan.bat`, ou :

```sh
npm install
npm run dev
```

puis ouvrir http://localhost:5190.

## Principe

- **Nouvelle pièce** : assistant (pièce droite, combles 1 ou 2 rampants) qui crée murs et rampants.
  **Plan de fond** : importe une image de plan, mets-la à l'échelle (2 points + une cote), décalque.
- **Murs** : en mode *auto*, leur haut suit le plafond / rampant au-dessus. Déplacer un mur étire
  les murs reliés et entraîne les coins de plafond posés dessus. Mode *suspendu* pour les pans de
  pignon entre deux rampants.
- **Plafonds / rampants** : un contour en plan + un plan unique (arête de référence à une hauteur,
  côté opposé à une autre). Ils ne peuvent pas se tordre. « + » au milieu d'une arête = nouveau coin.
- **Affichage 3D** : coupe auto (un mur ou pan est caché quand la caméra est de son côté extérieur),
  tous visibles, ou murs bas. Chaque élément peut être masqué individuellement (œil dans la liste).
- **Escalier** : monte ou descend (trémie découpée dans le sol), avec garde-corps.

Le plan est enregistré automatiquement dans le navigateur. « Enregistrer » exporte un `.json`
(avec modèles importés et plan de fond) que tu peux rouvrir avec « Ouvrir ».

## Importer des modèles 3D

Section **Mes modèles 3D** du catalogue → « Importer .glb / .obj », ou glisser-déposer les fichiers
sur la page. Formats : `.glb` (recommandé), `.gltf` avec textures intégrées, `.obj` (sans couleurs).
Les unités en cm/mm sont converties automatiquement. Options par modèle : garder les proportions,
rendu pixel (aplats), teinte.

Les modèles restent dans le navigateur (IndexedDB). « Enregistrer » les inclut dans le `.json`,
donc un plan rouvert ailleurs garde ses modèles.

Modèles gratuits (CC0) : https://kenney.nl/assets/furniture-kit — prendre les fichiers du dossier GLB/GLTF.

## Enregistrer

« Enregistrer » (Ctrl+S) écrit le plan dans **`plans/<nom>.json`** (une copie `.bak` de la version
précédente est gardée). « Ouvrir » liste ces plans. Le navigateur garde aussi une copie automatique.

## Onglet Interactif & Home Assistant

1. Onglet **⚡ Interactif** : clique un élément dans la 3D (suspension, lampe, fenêtre, meuble…) et
   choisis son **entité** (`light.salon`, `sensor.temperature`, `binary_sensor.fenetre`…), l'action au
   clic (allumer/éteindre ou fiche) et l'étiquette.
   - lumière / interrupteur : l'objet s'allume (couleur et luminosité réelles) ;
   - détecteur d'ouverture, volet, serrure : surlignage orange quand c'est ouvert ;
   - capteur, chauffage : étiquette avec la valeur.
2. Pour tester avec ta vraie maison : adresse de Home Assistant + jeton d'accès longue durée
   (Profil → Sécurité). Sans ça, un mode simulation permet de tout essayer.
3. « Vue du dashboard » : choisis un angle (Iso NO/NE/SO/SE, Dessus, 3D) — la pièce est cadrée
   automatiquement — et l'affichage des murs / du toit propre au dashboard (conseillé : Iso + murs
   en coupe auto + toit caché). Les cloisons intérieures ne sont jamais coupées.
4. **Publier** : construit la carte et copie dans `<dossier www>/pixel-plan/` :
   `pixel-plan-card.js` + `<plan>.json`. Indique le dossier `config/www` de Home Assistant
   (ex. partage Samba `\homeassistant\config\www`) ou copie `ha-export/pixel-plan/` à la main.
5. Dans Home Assistant : Paramètres → Tableaux de bord → ⋮ → Ressources →
   `/local/pixel-plan/pixel-plan-card.js` (Module JavaScript), puis une carte manuelle :

```yaml
type: custom:pixel-plan-card
plan: /local/pixel-plan/mes-combles.json
height: 450
title: Mes combles
# view: saved | iso-se | iso-so | iso-ne | iso-no | dessus | 3d
# walls: coupe | tous | bas     roof: cache | coupe | visible
# controls: true (boutons ⟲ ⟳ ⬇ ⌂)     pixel_size: 3
```

`ha-test.html` (http://localhost:5190/ha-test.html) montre la carte publiée avec un faux Home Assistant.

## Production (Docker) — https://pixelit.ggz.ovh

- `Dockerfile` construit l'interface (`npm run build`) puis la sert avec `vite preview`, qui héberge
  aussi l'API `/api` (plans, réglages, publication de la carte Home Assistant).
- `compose.yaml` publie le port **3200** sur `192.168.1.236` (redémarrage automatique, 512 Mo,
  journaux limités à 3 × 10 Mo). `deploy/application.json` est la recette Deployer (projet `pixel-it`).
- **Données persistantes** : volume nommé `pixel-data` monté sur `/data` (`PIXEL_DATA_DIR`) :
  `plans/` (+ `.bak`), `config.json`, `ha-export/`. Au premier démarrage, le script
  `docker-entrypoint.sh` y copie les plans d'exemple du dépôt si le dossier est vide.
- **Secrets** : l'application n'en utilise aucun côté serveur. Le jeton Home Assistant reste dans le
  navigateur (localStorage) ; rien n'est stocké dans le dépôt ni dans l'image.
- L'application n'a pas d'authentification propre : quiconque atteint l'URL peut lire/modifier les plans.

Test local : `PIXEL_PORT=3299 docker-compose -p essai up -d --build`, puis `down -v`.
