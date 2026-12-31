# La fiche hebdomadaire de surveillance (MAPE) réutilise les rubriques paramétrables, avec une liste à valider par le district

Le MINSANTE demande chaque semaine une fiche des maladies à potentiel épidémique (MAPE), distincte du RMA mensuel. La fiche camerounaise en vigueur (guide SIMR, 3ᵉ édition) n'a pas pu être obtenue : ni sa liste de maladies ni ses colonnes ne sont vérifiées. Décidé le 31/12/2026.

- Paramètres → Rapports propose « Surveillance (MAPE) » : un document Word par semaine ISO (lundi à dimanche, `lib/reports/week.ts`), avec pour chaque maladie les cas, dont suspects, et les décès.
- La liste des maladies est une section « MAPE » de la table existante des rubriques CIM-10 (`Rma3DiagnosisRubric`), réglable dans Paramètres → correspondance CIM-10. Aucune table nouvelle.
- La liste par défaut (`lib/reports/mape-default.ts`) reprend les maladies à potentiel épidémique du modèle régional de l'OMS (guide SIMR, annexe 2D), plus le mpox. Cinq « lignes libres » inactives servent aux maladies manquantes, car les paramètres modifient une ligne mais n'en créent pas.
- On compte des patients, pas des diagnostics : un cas est un patient avec un diagnostic « nouveau cas » dans la semaine (consultation ou sortie) ; il est suspect tant qu'aucun de ses diagnostics de la maladie n'est confirmé ; un décès est une cause de décès codée dans la semaine.
- La colonne « confirmés au laboratoire » reste vide dans le document : aucun résultat de laboratoire n'est rattaché à un diagnostic.
- Rien n'est envoyé à DHIS2.

## Options écartées

- Coder en dur la fiche officielle : elle n'est pas vérifiée ; une liste fausse et figée serait pire qu'une proposition réglable.
- Une table dédiée avec création et suppression de lignes : une migration et un écran de plus pour un besoin que les lignes libres couvrent.
- Envoyer à DHIS2 : aucun jeu de données hebdomadaire n'est confirmé par le district (voir 0024).

## Conséquences

- Les codes des lignes portent le préfixe `RMA3-MAPE-` : c'est le format de la table partagée, pas un lien avec le RMA 3.
- La semaine ISO est une hypothèse : si la fiche officielle découpe la semaine autrement, `week.ts` est le seul endroit à changer.
- Un diagnostic non codé n'est pas compté : une ligne à zéro ne prouve pas l'absence de cas. Le document le dit.
- Les décès maternels et les événements sans code CIM-10 ne figurent pas dans la liste par défaut.
- Quand la fiche officielle sera disponible, la liste par défaut se corrige dans `mape-default.ts` ; les établissements déjà semés gardent leurs lignes et les ajustent dans les paramètres.
