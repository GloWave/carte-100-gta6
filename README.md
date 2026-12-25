# Carte 100 % · GTA 6

Suivi de complétion sur la carte de GTA 6 à l'échelle 1/1 (mètres du jeu) : grille d'exploration à peindre, villes, quartiers et bâtiments à tracer, lieux à valider. La progression est enregistrée dans le navigateur (export / import en JSON dans Réglages).

Quatre onglets : Carte, Mes cartes, Objectifs, Réglages (en bas sur téléphone, à gauche sur ordinateur). Sur la carte, le sélecteur du haut choisit ce qui est affiché (lieux, cartes à trouver, autres objets) et le crayon ouvre les outils (peindre, exclure, tracer, mesurer).

Mes cartes : l'album des 480 cartes à collectionner, avec celles qui manquent en premier. La coche d'une vignette, ou « Je l'ai trouvée » dans la fiche, retire la carte de l'album et toutes ses zones de la carte ; « Annuler » ou l'onglet « Trouvées » permet de revenir en arrière. « Voir sur la carte » n'affiche que les zones de cette carte.

Validation des lieux : un toucher sur un lieu (point rose) ou un bâtiment tracé le passe en vert, « Annuler » dans la bulle le remet à faire.

Checklist du 100 % : tous les objectifs du jeu (histoire, braquages, recel, objets à collectionner, activités, loisirs, collections) avec des compteurs à recopier depuis le menu Progression. Les objectifs présents sur la carte ont un bouton « Où chercher ». Les totaux viennent des guides publiés (data/checklist.json) et chaque objectif est modifiable dans l'app, car les guides ne sont pas tous d'accord.

Mode « Où chercher » : les objets du 100 % (collectibles, activités…) sont chargés mais cachés. Pour une catégorie où il te manque des objets, la carte montre leur emplacement exact. En orange, ce qui manque ; en violet, les cartes à vérifier. Toucher un point ouvre la photo du lieu et l'indice écrit par la communauté (en français, chargés depuis le dépôt Open GTA 6 Map à une version figée). « Rien ici » masque le point sans marquer la carte trouvée (`S.found['vide:<id>']`). Par défaut elle ignore ceux situés dans ce que tu as déjà marqué fait (cases peintes, bâtiments, lieux validés). On peut aussi cocher les objets manquants par nom.

Projet de fan, sans lien avec Rockstar Games.

Carte et lieux : GTA VI Map Tiles & Landmarks Data (CC BY 4.0) — https://map.gtadb.org. Les fichiers `data/gta6.json` (lieux simplifiés) et `data/eau.png` (masque de l'eau calculé à partir des tuiles) sont dérivés de ces données, sous la même licence.

Objets du 100 % : Open GTA 6 Map (CC BY 4.0) — https://github.com/fbritoferreira/gta6. Le fichier `data/collectibles.dat` (positions converties en mètres, compressées et encodées pour éviter les spoils) est produit par `python3 tools/build-collectibles.py`.

Cartes à collectionner : `data/cartes.json` ne garde que les cartes manquantes. Les cartes trouvées sont décrites dans `tools/build-cartes.py` (relevé du menu Collections du jeu) ; le script vérifie chaque série contre le total affiché par le jeu.

Visuels des cartes (`img/cartes/<n° de série>-<nom>.webp`, `<n° de série>-dos.webp` pour le dos) : recadrages d'une vidéo personnelle du menu Collections et de captures Open GTA 6 Map (CC BY 4.0, https://gta6.fbritoferreira.com). Les cartes et leurs illustrations appartiennent à Rockstar Games. Une carte sans visuel montre le dos de sa série ; ajouter le fichier puis relancer `build-cartes.py` suffit à l'afficher.

Police : Barlow (SIL Open Font License, `fonts/OFL.txt`).

Mise à jour des données : `python3 tools/build-lieux.py` (lieux gtadb, garde la progression) puis `python3 tools/build-collectibles.py` (objets) et `python3 tools/build-cartes.py` (cartes manquantes). Monter ensuite le `?v=` dans index.html et dans les fichiers .js (`data/` et `img/`).
