# L'API publique est en lecture seule, authentifiée par des clés propres à l'établissement

La Logistique s'ouvre aux autres logiciels (ADR 0004) par une API publique sous `/api/public/v1/logistics`. Première version en lecture seule : articles, fournisseurs, commandes, factures, stock. Décidé le 22/12/2026.

- Une clé appartient à un établissement, porte des portées (`logistics:read`), peut expirer et se révoque. Elle est affichée une seule fois ; seule son empreinte SHA-256 est conservée (clé de 256 bits aléatoires : une empreinte simple suffit).
- Une clé absente, inconnue, révoquée ou expirée reçoit la même réponse 401. Limite de 120 requêtes par minute et par clé, 30 essais invalides par minute et par adresse. Mémoire du processus seulement (comme `lib/rate-limit.ts`) : une seule instance.
- Les réponses ont une forme explicite et documentée (`/api/public/v1/openapi.json`) : aucun champ interne ne sort (identifiants d'utilisateurs, champs de santé, prix de vente).
- La licence du module est revérifiée à chaque appel.

## Option écartée

- Lecture et écriture dès la première version : chaque écriture devrait rejouer toutes les règles métier et tous les droits ; surface d'attaque bien plus grande. Les portées permettent de l'ajouter plus tard sans changer les clés existantes.

## Conséquences

- Pas de journal détaillé des appels : seule la date du dernier usage de chaque clé est conservée.
- La limitation de débit ne se partage pas entre plusieurs instances du serveur.
