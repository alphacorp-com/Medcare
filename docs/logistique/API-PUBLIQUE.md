# API publique de la Logistique

Lecture seule. Description technique complète : `GET /api/public/v1/openapi.json` (sans clé).

## Obtenir une clé

Logistique → onglet « Accès API » (droit `validate`). La clé (`mck_…`) n'est affichée qu'une fois ; on peut la révoquer à tout moment, ou lui donner une date d'expiration (cinq ans au plus).

## Appeler

```
GET /api/public/v1/logistics/<ressource>?limit=50&after=<nextCursor>
Authorization: Bearer mck_…
```

Ressources : `articles`, `suppliers`, `orders` (avec leurs lignes), `invoices`, `stock` (un enregistrement par lot et par dépôt, quantité positive).

Réponse : `{ "data": [...], "nextCursor": "<id>" | null, "success": true }`. `limit` de 1 à 100 (50 par défaut). Passer `nextCursor` dans `after` pour la page suivante ; l'ordre est celui des identifiants.

## Refus

| Code | Erreur | Sens |
| --- | --- | --- |
| 401 | `invalid_api_key` | clé absente, inconnue, révoquée ou expirée |
| 403 | `insufficient_scope`, `module_not_licensed` | portée manquante ; licence Logistique inactive |
| 400 | `invalid_paging` | `limit` ou `after` invalide |
| 404 | `unknown_resource` | ressource inconnue |
| 429 | `rate_limited` | 120 requêtes par minute et par clé (en-tête `Retry-After`) |

Voir aussi [ADR 0005](../adr/0005-api-publique-lecture-seule-cles-par-etablissement.md).
