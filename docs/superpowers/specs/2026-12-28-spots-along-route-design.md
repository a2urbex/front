# Recherche de spots le long d'un trajet

Statut : maquette validée le 28/12/2026, développé sur `feat/spots-along-route`.
Maquette : https://claude.ai/artifact/MXiC3QyqEu2o1QJMdAFcwJ

## Besoin

Depuis la carte, choisir un départ et une arrivée, régler une distance au slider, puis obtenir tous les spots situés à moins de cette distance de la route.

## Décisions

- Trajet en voiture, sans étape. Slider de 1 à 50 km, 5 km par défaut.
- Distance à vol d'oiseau entre le spot et la route.
- Tous les pays traversés sont inclus : le filtre pays est ignoré, les autres filtres restent actifs.
- Résultats dans l'ordre du trajet, avec l'écart à la route.
- Départ et arrivée : villes seulement, plus « My location » pour le départ. L'avis UX proposait les adresses ; écarté, car Photon reçoit le texte tapé et l'adresse IP.
- Au-delà de 5 000 spots, on garde les plus proches de la route, affichés dans l'ordre du trajet. L'avis UX gardait les 5 000 premiers du trajet ; écarté, car la fin du trajet disparaîtrait. Libellés : `Closest 5,000 spots to the route`, `Add these 5,000 to a list`.
- Mobile et ordinateur dès la première version.

## API

`POST /location/route`, après `authMiddleware`. Corps : `from`, `to`, `radiusKm`, filtres de `/map`. Le serveur calcule la route et n'accepte jamais un tracé envoyé par le client.

- Coordonnées finies et dans les bornes, rayon entier de 1 à 50, sinon 400.
- 1 200 km maximum à vol d'oiseau avant l'appel, 1 500 km de route après, sinon 422.
- OSRM : adresse en configuration validée au démarrage (https, http pour localhost seulement), profil `driving` fixe, coordonnées à 3 décimales, `redirect: 'error'`, 8 s, sans nouvel essai, 5 Mo maximum lus en flux.
- Réponse OSRM : `code: 'Ok'`, coordonnées finies, 50 000 points maximum, pas de saut de longitude de plus de 180°, sinon 502 générique. « Pas de route » a son propre code.
- Tracé simplifié à 5 000 points maximum (tolérance de 5 % du rayon au plus). Première requête SQL par boîtes de sections (id, lat, lon), distance point-segment, puis détails.
- Droits : même branche que `getLocations`, `statusScope` transmis à `formatLocation`. L'ajout à une liste garde `filterAccessible`.
- Réponse : tracé, longueur, total, `truncated`, spots avec `offRouteM` et position sur le trajet.
- Débit : 10 par 10 min et 30 par heure et par compte ; vers OSRM, pour toute l'app, 8 par minute, 1 s d'écart, un à la fois, sinon 503 avec `Retry-After`.
- Cache de routes en mémoire par compte : 10 min après la dernière lecture, 200 entrées. Une panne d'OSRM ne consomme pas la limite du compte. Changer le rayon ou un filtre ne rappelle pas OSRM.
- Journaux : compte, rayon, longueur, nombre de résultats. Jamais le départ, l'arrivée, l'URL ni l'erreur brute, y compris dans les erreurs SQL de `Db.ts`.

OSRM public : usage raisonnable et non commercial, sans garantie. Attribution OSM/ODbL et lien `fixthemap` sur la carte.

## Interface

- Bouton `Search along a route`, icône `faRoute`, 2e de `.map-ctrls`, actif tant qu'un trajet est affiché.
- Formulaire : plein écran sur mobile, panneau de 360 px à gauche de la carte sur ordinateur (990 px et plus).
- Résultat : tracé `#0a84ff`, bande du rayon, carte repliée en bas (`Show list`, `Add all to a list`, `Edit`, `Clear`). La liste monte à 60 % de la carte.
- `Edit` garde l'ancien résultat jusqu'au succès du nouveau. `Clear` rend la carte d'avant.
- États à couvrir : suggestions, calcul annulable, aucun résultat, erreur de champ, points identiques, pas de route, service indisponible, hors ligne, position refusée ou introuvable. Saisie conservée à chaque erreur.
- Le trajet vit en mémoire seulement : ni URL, ni stockage, ni `filtersSnapshot`. Effacé à la déconnexion.
- `getMapLocations` et `syncCache` connaissent le mode trajet, pour ne pas écraser le cache du pays.
- Une recherche réussie efface la zone ; la pilule List/Map et la barre de zone sont masquées ; l'exploration continue.
- Accessibilité : `combobox`/`listbox`, `aria-valuetext` sur le slider, `role="status"` et `role="alert"`, cibles de 44 px, focus rendu à l'élément d'origine, `prefers-reduced-motion`.

### Précisions après relecture de la maquette

- `Add all to a list` ouvre `.map-list-picker` : choix de la liste, confirmation avec son nom, message en cas d'échec. La maquette saute cette étape.
- Toucher un spot (ligne ou point) ouvre `LocationCardDisplay` ; à la fermeture, la liste revient à la même position.
- L'attribution OSM et `fixthemap` passent au-dessus de la carte de résultat sur mobile.
- Aucun résultat : `Try a larger distance.`, `Try a larger distance or fewer filters.` si des filtres sont actifs, `Try fewer filters.` à 50 km avec des filtres. À 50 km sans filtre, aucun conseil.
- Bouton carte dans chaque champ : le formulaire se masque, un appui sur la carte (« Point on map ») ou sur un spot (son nom) remplit le champ. `Cancel`, Échap ou le bouton trajet reviennent au formulaire sans rien changer.
- `Clear` retire le trajet mais garde les villes pour la session. Aussi dans le formulaire (`Clear route`) quand un trajet est affiché.
- Toucher un champ rempli sélectionne son texte (à essayer sur iPhone) ; bouton d'effacement dans chaque champ ; le champ actif est surligné.
- `My location` reste proposé quand on tape « my ».
- Échap ferme le panneau sur ordinateur, `Show list` porte `aria-expanded`, l'anneau de focus est blanc sur les boutons orange.

## À corriger avant, dans des commits séparés

1. La déconnexion laisse `sessionStorage` `a2:*` et IndexedDB `a2-keep`, et la clé du cache des spots ignore le compte.
2. `/location/map` avec `zone: {}` et `/location/p/0` contournent la règle du pays.

## Tests

- API : saisie, adresse OSRM, droits, limites de débit, confidentialité des journaux, règle du pays.
- Front : deux villes à 5 km ; France vers Espagne avec filtre France ; filtre changé sans nouvel appel OSRM ; texte sans choix ; annulation pendant le calcul ; `Edit` puis échec ; `Clear` ; 0 spot ; plus de 5 000 ; statut modifié pendant un trajet ; clavier iPhone ouvert ; 990 px ; clavier seul ; déconnexion.
