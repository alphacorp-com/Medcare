# La Logistique est un module sous licence, à frontière stricte, avec une API

La Logistique doit se vendre à part et pouvoir se connecter à d'autres solutions hospitalières ou de laboratoire. Elle reste un module de MedCare (`MODULE_LOGISTICS`), dont le cœur ne connaît ni patient ni ordonnance : il reçoit des demandes de sortie de stock accompagnées d'une référence vers leur source, et expose une API documentée. La Pharmacie garde sans ce module le stock qu'elle a aujourd'hui (articles, lots, réception directe, pertes, transferts, inventaire). Décidé le 21/12/2026.

## Options écartées

Un produit autonome avec sa propre application et sa propre base : utilisateurs, droits, licence et installation en double, et la délivrance ne serait plus dans la même transaction que la sortie de stock. Aucun client ne l'exige aujourd'hui. La frontière permet de l'extraire plus tard.

## Conséquences

- Les champs propres à la santé portés par l'article (antigène vaccinal, catégorie et traitement RMA3, doses par unité, heures de flacon ouvert) sortent du cœur de la Logistique. Au 22/12/2026 la frontière est tenue au niveau du code : aucune route, aucun écran ni aucune requête de la Logistique ne les lit ni ne les écrit, et un test (`lib/logistics/health-boundary.test.ts`) échoue si cela change. Leurs colonnes restent dans la table d'articles partagée avec la Pharmacie : les déplacer toucherait le moteur de stock, la vaccination et le RMA3 pour un bénéfice qui n'apparaît qu'à l'extraction du module. Cette séparation physique est donc repoussée à ce jour-là.
- Un client sans MedCare installe MedCare avec ce seul module activé.
- Chaque route de la Logistique vérifie la licence et le droit de l'utilisateur côté serveur.
