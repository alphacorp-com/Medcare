# Quantités décimales en base, entières à la saisie

Les quantités en stock sont stockées en décimal, alors que la validation n'accepte pour l'instant que des entiers, comptés dans l'unité de stock de l'article. Les quantités fractionnaires et les conversions libres sont prévues à court terme : changer le type pendant la migration vers le stock unique évite de remigrer des tables plus remplies. Décidé le 21/12/2026.

## Options écartées

Garder des entiers et migrer plus tard : première version plus courte, mais seconde migration et code de la logistique à retoucher.

## Conséquences

- Les décimaux lus par Prisma sont des objets : une addition écrite pour des nombres peut fausser un solde. Les calculs de stock doivent être couverts par des tests avant le changement de type.
- Ce changement forme une première étape isolée (migration et tests, sans nouvelle fonctionnalité), vérifiée avant la suite.
