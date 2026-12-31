# Le rapport hebdomadaire est un document interne, calculé sur les tableaux du RMA, jamais envoyé à DHIS2

La direction veut suivre l'activité à la semaine. Le RMA est mensuel par définition, et tout ce qui part vers DHIS2 est construit sur le mois (saisie, validation, envoi). Décidé le 31/12/2026.

- Paramètres → Rapports propose « Semaine (interne) » : le même document Word que le RMA 3, calculé sur une semaine ISO 8601 (lundi à dimanche, période `AAAAWnn`, `lib/reports/week.ts`).
- Le document porte un titre et un bandeau qui le distinguent du RMA. Il n'a ni les stocks (stock début / fin, CMM) ni le formulaire mensuel : ces données n'existent qu'au mois.
- L'envoi, la simulation et l'export DHIS2 refusent toute période qui n'est pas un mois : rien n'a changé de ce côté.
- Les jours sont des jours UTC, comme les mois du RMA.

## Options écartées

- Envoyer des valeurs à la semaine à DHIS2 : aucun jeu de données hebdomadaire n'est confirmé par le district ; des valeurs à la semaine dans le jeu mensuel seraient refusées ou mal rangées.
- Un formulaire et une validation par semaine : quatre fois plus de saisie, pour des données que le ministère ne demande qu'au mois.

## Conséquences

- Les sous-totaux des recettes (VI.3) ne comptent que la facturation, faute de formulaire mensuel.
- Les intitulés des tableaux disent encore « du mois » ; le bandeau du document le signale.
- Si le district ouvre un rapport hebdomadaire officiel (surveillance épidémiologique), c'est un autre formulaire, à traiter à part.
