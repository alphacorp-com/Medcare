# Avec la Logistique, la Pharmacie ne garde du stock que la consultation, les prix et réglages de santé, et les pertes

Le stock est unique (ADR 0001) et la Logistique en gère les entrées avec leurs commandes et factures (ADR 0004). Tant que la Pharmacie enregistrait aussi des réceptions, une même livraison pouvait être saisie des deux côtés et comptée deux fois. Décidé le 30/12/2026.

Quand `MODULE_LOGISTICS` est actif pour l'établissement :

- La Pharmacie **garde** : la consultation (stock, lots, historique, alertes), le prix de vente et les réglages de santé de l'article (vaccin, RMA 3, flacon multidose), la déclaration d'une perte, le rejet d'un flacon ouvert, le rapport mensuel.
- La Pharmacie **ne fait plus** : créer un article, réceptionner, transférer entre dépôts, compter un lot. Les routes le refusent (403 `managed_by_logistics`) ; l'écran masque les actions.
- Un médicament créé en Logistique n'a pas de prix de vente (la Logistique ne le connaît pas, ADR 0004) : la Pharmacie le signale « Prix manquant » tant qu'il n'est pas renseigné.

Sans la Logistique, rien ne change : la Pharmacie garde tout son stock, comme le prévoit l'ADR 0004.

## Options écartées

- Supprimer l'écran de stock de la Pharmacie : le prix de vente et les réglages de santé n'ont pas d'autre écran, la frontière de l'ADR 0004 interdisant de les mettre en Logistique.
- Seulement masquer les boutons : une requête directe créerait encore le double comptage.
- Retirer aussi la perte : la casse et la péremption se constatent au comptoir, et une perte ne peut pas être saisie en double par erreur comme une livraison.

## Conséquences

- **Dès qu'un établissement active la Logistique, ses pharmaciens ne peuvent plus réceptionner ni inventorier depuis la Pharmacie** : ces personnes doivent avoir les droits Logistique, ou passer par le magasin.
- La règle est dans `lib/stock/pharmacy-scope.ts` ; la changer se fait là.
