# L'établissement définit ses fiches de spécialité, et une fiche remplie garde la copie de son modèle

Une consultation n'avait qu'une note en texte libre : un service d'ophtalmologie, de dentaire ou de kinésithérapie ne pouvait pas avoir ses propres champs. Décidé le 31/12/2026.

- **Modèle** : l'administrateur crée une fiche dans Paramètres → Fiches de spécialité : un nom, un service (indicatif), une liste de champs (40 au plus).
- **Types de champ** : texte court, texte long, nombre (unité et bornes), date, case à cocher, liste de choix.
- **Saisie** : dans la consultation et dans la fiche de séjour (onglet Fiches), sur un séjour non terminé. L'auteur est toujours l'utilisateur connecté.
- **Contrôles du serveur** : champs obligatoires, types, bornes et choix sont revérifiés ; une réponse à un champ qui n'est pas dans le modèle est refusée.
- **Historique** : une fiche remplie garde la copie des champs du modèle à ce moment. Modifier le modèle ne change pas les fiches déjà remplies.
- **Identifiant de champ** : attribué au hasard par le serveur et jamais redonné à un autre champ, même après un retrait. Seuls les identifiants déjà présents dans le modèle sont conservés lors d'une modification.
- **Pas de suppression** : un modèle se désactive ; une fiche remplie s'annule avec un motif et reste affichée, barrée. Une fiche annulée n'est pas imprimée.
- **Droits** : administrateur pour les modèles ; création dans le dossier patient pour remplir, modification pour annuler.
- Création et modification d'un modèle, fiche remplie et fiche annulée sont inscrites au journal d'audit.

Les règles sont dans `lib/records/specialty-forms.ts`.

## Options écartées

- Une table par spécialité, écrite dans le code : chaque nouvelle fiche demanderait une livraison.
- Lier la fiche à la version courante du modèle sans copie : une modification du modèle réécrirait le passé.
- Des identifiants de champ numérotés (f1, f2…) : après le retrait d'un champ, un nouveau champ reprenait son numéro (constaté à l'essai).
- Réserver un modèle à son service : un patient hospitalisé ailleurs peut avoir besoin de la fiche ; le service reste indicatif.

## Conséquences

- **Pas de champs calculés, de champs conditionnels ni de schémas à annoter** (dentaire, œil).
- **Les fiches n'alimentent pas le RMA** ni aucune statistique : leurs valeurs ne sont lues que dans le dossier.
- Une fiche n'a pas de mode confidentiel : elle est lue par quiconque lit le dossier.
- Une fiche ne se modifie pas : on l'annule et on en remplit une autre.
- Les fiches ne sont saisies que pendant un séjour (la consultation en est un).
