# La Logistique est un module sous licence, à frontière stricte, avec une API

La Logistique doit se vendre à part et pouvoir se connecter à d'autres solutions hospitalières ou de laboratoire. Elle reste un module de MedCare (`MODULE_LOGISTICS`), dont le cœur ne connaît ni patient ni ordonnance : il reçoit des demandes de sortie de stock accompagnées d'une référence vers leur source, et expose une API documentée. La Pharmacie garde sans ce module le stock qu'elle a aujourd'hui (articles, lots, réception directe, pertes, transferts, inventaire). Décidé le 21/12/2026.

## Options écartées

Un produit autonome avec sa propre application et sa propre base : utilisateurs, droits, licence et installation en double, et la délivrance ne serait plus dans la même transaction que la sortie de stock. Aucun client ne l'exige aujourd'hui. La frontière permet de l'extraire plus tard.

## Conséquences

- Les champs propres à la santé portés par l'article (antigène vaccinal, catégorie RMA3) sortent du cœur de la Logistique.
- Un client sans MedCare installe MedCare avec ce seul module activé.
- Chaque route de la Logistique vérifie la licence et le droit de l'utilisateur côté serveur.
