# Logistique : suivi d'implémentation

Une tâche terminée **et vérifiée** est cochée et barrée : `- [x] ~~tâche~~`.
Vocabulaire : [CONTEXT.md](../../CONTEXT.md). Décisions : [ADR 0001 à 0004](../adr/).

## Lot 0 : quantités décimales (aucune fonction nouvelle)

- [x] ~~Inventorier tout le code qui lit ou calcule une quantité de stock~~
- [x] ~~Tests de caractérisation des calculs de stock avant le changement~~
- [x] ~~Schéma Prisma et migration SQL : quantités de stock en décimal~~
- [x] ~~Adapter les lectures, calculs et réponses d'API~~
- [x] ~~Conserver la règle « entiers seulement » à la saisie, avec tests~~
- [x] ~~Vérifier types, lint, tests~~
- [x] ~~Essayer la migration sur une base de test, avec des données existantes~~
- [ ] Appliquer la migration sur les bases en service (après sauvegarde et accord)

Vérifié le 21/12/2026 : types, lint, 406 tests ; scénario du moteur de stock identique avant et après sur une base PostgreSQL jetable (PGlite) ; migration essayée sur des données existantes. Les écrans n'ont pas été essayés dans un navigateur.

## Lot 1 : socle

- [ ] Catalogue d'articles généralisé (au-delà du médicament)
- [ ] Sortir les champs de santé (antigène, RMA3) du cœur de la Logistique
- [ ] Unité de stock et conditionnements
  - [x] ~~Table, validation et API des conditionnements~~
  - [ ] Écran
- [ ] Magasin central et dépôts suivis
  - [x] ~~Rôles des dépôts (schéma, validation, API)~~
  - [ ] Écran
- [x] ~~Module sous licence `MODULE_LOGISTICS` (catalogue, contrôle de licence côté serveur, droits attribuables)~~
  - [ ] Ajouter le code du module dans la console de licences AlphaCorp
  - [ ] Entrée de menu et page Logistique
- [ ] Rôle magasinier et permissions (les mouvements de stock restent réservés au droit Pharmacie)

Routes ajoutées : `/api/v1/logistics/depots` et `/api/v1/logistics/articles/[id]/packagings`. Vérifiées par types, lint et tests ; contraintes essayées sur une base jetable. **Pas encore appelées en conditions réelles** (session, licence). La migration `20261221130000_logistics_foundations` reste à appliquer avec celle du lot 0.

## Lot 2 : achats

- [ ] Fournisseurs enrichis (prix par fournisseur)
- [ ] Demande de prix et devis fournisseur
- [ ] Bon de commande, approbation (droit `validate`), audit
- [ ] Réception avec origine, réception partielle, coût d'achat
- [ ] Impression des documents et rapport des entrées sans bon de commande

## Lot 3 : services

- [ ] Demandes internes (demander, approuver, servir)
- [ ] Déclaration de consommation
- [ ] Inventaire par dépôt

## Lot 4 : finances

- [ ] Factures fournisseurs rapprochées du bon et de la réception
- [ ] Paiements, dettes, échéances
- [ ] Valorisation au coût moyen pondéré

## Lot 5 : comptabilité

- [ ] Paramétrage des comptes et journaux SYSCOHADA
- [ ] Export paramétrable (Sage 100, Odoo, générique), sans double envoi

## Lot 6 : ouverture

- [ ] Registre d'équipements élargi
- [ ] API publique (clés d'accès, documentation)
- [ ] Recettes d'examens du laboratoire

## À traiter à part (constaté, non corrigé)

- [ ] Journal de stock : les lignes d'une même sortie FEFO, antidatée ou suivie d'un recalcul, sont départagées par un identifiant aléatoire. Les soldes finaux sont justes, mais les soldes intermédiaires peuvent s'afficher dans un autre ordre que la sortie.
