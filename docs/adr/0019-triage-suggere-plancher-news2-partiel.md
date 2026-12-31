# Le triage suggéré est un plancher calculé sur un score NEWS2 partiel, jamais appliqué seul

La priorité de triage d'une urgence était saisie à la main, sans lien avec les constantes prises au même moment. Un patient à 88 % de saturation pouvait être classé « Peu urgent » sans que l'écran ne dise rien. Décidé le 31/12/2026.

- **Une indication, pas une décision** : « Les constantes indiquent au moins : *niveau* », avec les constantes en cause et un bouton **Appliquer**. Rien n'est enregistré tant que l'infirmier n'a pas choisi. Aucun calcul côté serveur, aucune colonne en base.
- **Un plancher** : l'encart n'apparaît que si le niveau calculé est plus grave que celui déjà choisi. Il ne propose jamais de baisser une priorité.
- **Silence sur des constantes rassurantes** : des constantes normales n'excluent pas une urgence (douleur thoracique, hémorragie, trouble de conscience).
- **Les points sont ceux du NEWS2** (Royal College of Physicians, 2017, grille 1, relue dans le document officiel) pour les quatre constantes que MedCare enregistre : saturation (échelle 1), tension systolique, pouls, température.
- **Le score est partiel** : le NEWS2 compte sept paramètres ; la fréquence respiratoire, l'état de conscience et l'oxygène d'appoint ne sont pas enregistrés. Le score calculé ne peut donc être qu'inférieur au vrai, ce qui justifie le plancher.
- **Correspondance, propre à MedCare** (seuils de la grille 2 du NEWS2) :

| Score partiel | Risque NEWS2 | Niveau suggéré |
|---|---|---|
| 7 ou plus | élevé | Réanimation |
| 5 ou 6 | moyen | Urgence vitale |
| un paramètre à 3 | faible à moyen | Urgent |
| autre | faible | aucune suggestion |

- **Adultes seulement** : rien n'est suggéré avant 16 ans ni quand l'âge est inconnu.
- **Deux écrans** : la nouvelle admission (constantes en cours de saisie) et le re-triage (dernier relevé du séjour, avec sa date).

## Options écartées

- Appliquer le niveau automatiquement : une valeur mal saisie classerait un patient à la place du soignant, et lèverait à tort la règle « payer d'abord » (les niveaux Réanimation et Urgence vitale la suspendent).
- Calculer aussi un niveau bas (« Non urgent ») : quatre constantes normales ne le permettent pas.
- Ajouter tout de suite la fréquence respiratoire et la conscience : cela touche la saisie des constantes, leur affichage et leurs impressions ; à faire comme un changement à part.
- Une grille propre aux enfants : les seuils dépendent de l'âge et aucune source n'a été vérifiée.

## Conséquences

- **La correspondance score → niveau n'est pas une norme médicale.** Elle doit être relue par un médecin de l'établissement avant usage.
- **Non validé pour la femme enceinte** : MedCare ne le sait pas à l'admission et suggère quand même.
- Un patient sous oxygène ou atteint d'une insuffisance respiratoire chronique (échelle 2 du NEWS2) est évalué avec l'échelle 1.
- À l'admission, l'âge vient du patient choisi dans le formulaire ; s'il n'est pas connu de l'écran, il n'y a pas de suggestion.
