# Le dossier du personnel est lisible par l'agent, tenu par les RH, et ses titres se vérifient sur l'original

Le registre du personnel ne portait que ce que demande le RMA3 (cadre, payeur, dates). Rien sur le contrat, les diplômes, l'inscription à l'ordre ou la personne à prévenir, et aucune alerte quand un contrat ou une autorisation arrive à terme. Décidé le 31/12/2026, comme deuxième lot du volet RH (après les congés, ADR 0020 ; le lot « temps de travail » reste à faire).

- **Le dossier prolonge la ligne du registre** (`StaffMember`) : pas de nouvelle fiche à créer. Il ajoute le matricule, le téléphone et la personne à prévenir, puis trois listes : contrats, titres, documents.
- **Contrats et affectations** (`StaffContract`) : type, poste, début, fin facultative, référence. L'historique est la liste des lignes.
- **Diplômes et autorisations** (`StaffCredential`) : diplôme, inscription à l'ordre, autorisation d'exercer, formation ; organisme, numéro, date de délivrance, date de fin de validité facultative.
- **Vérification sur l'original** : une ligne de titre est « non vérifiée » tant que quelqu'un qui en a le droit n'a pas déclaré avoir vu l'original. Modifier la ligne efface la vérification. Personne ne vérifie ses propres titres.
- **Documents** (`StaffDocument`) : mêmes règles que les pièces du dossier patient (ADR 0011) — en base, PDF/JPEG/PNG reconnus au contenu, 4 Mo, lecture par une seule route contrôlée avec la même politique de sécurité, retrait motivé au lieu d'une suppression.
- **Échéances** : la fin du contrat le plus récent et la fin de validité de chaque titre sont signalées 60 jours avant, puis comme expirées. Un contrat terminé suivi d'un autre n'est plus une alerte. Aucune durée de validité n'est supposée : sans date saisie, pas d'alerte.

## Qui voit et fait quoi

| | Son dossier | Tous les dossiers |
|---|---|---|
| Tout agent relié | lire (documents compris), modifier son téléphone et sa personne à prévenir | |
| `MODULE_HR` lecture | | lire, ouvrir les documents, voir les échéances |
| `MODULE_HR` modification | | coordonnées et matricule, contrats, titres, documents |
| `MODULE_HR` validation | | déclarer un titre vérifié (jamais le sien) |

- Aucun droit nouveau : ceux de `MODULE_HR` (ADR 0020) sont réutilisés. Le chef de service n'a aucun accès aux dossiers de son équipe.
- Un dossier qu'on n'a pas le droit de voir répond 404, comme un dossier qui n'existe pas.
- L'ouverture d'un document par un autre que l'agent est inscrite au journal d'audit. Le journal porte les identifiants et les types, jamais les numéros de téléphone, les références ni les intitulés.
- Le matricule envoyé par un agent sur son propre dossier est ignoré : seul `MODULE_HR` modification le fixe.

## Options écartées

- Un droit séparé pour les dossiers : un de plus à attribuer, pour les mêmes personnes que les congés.
- Laisser l'agent déposer lui-même ses diplômes : un fichier non contrôlé entrerait dans le dossier ; il les remet aux RH, qui les joignent.
- Cacher le dossier à l'agent : il s'agit de ses propres données, et il est le mieux placé pour signaler une erreur.
- Des durées de validité préremplies (inscription à l'ordre annuelle, etc.) : non vérifiées, et différentes selon les ordres.
- Bloquer le planning d'un agent dont l'autorisation a expiré : une saisie en retard empêcherait de planifier un soignant en règle.
- Supprimer un document : même choix que pour le dossier patient.

## Conséquences

- **L'agent voit tout son dossier**, y compris chaque document joint : une pièce qu'il ne doit pas lire n'a pas sa place ici.
- **Une ligne de contrat ou de titre saisie par erreur se supprime** (le journal garde son type et ses dates) ; un document se retire seulement.
- **Les échéances ne sont visibles que dans l'onglet** : pas de notification ni de rappel automatique.
- **« Vérifié » engage celui qui clique** : MedCare n'interroge aucun ordre professionnel.
- La base grossit avec les fichiers, comme pour le dossier patient.
- Le registre n'a pas de suppression d'agent : un agent parti garde son dossier, qui sort seulement de la liste.
- Migration `20270112090000_staff_file` : trois tables, trois types énumérés, cinq colonnes facultatives sur `staff_members`. Aucune ligne existante n'est modifiée.
