# Une note confidentielle est lue par son auteur et par les rôles qui en ont reçu le droit, pas par l'administrateur

Toute personne ayant accès aux dossiers patients lisait toutes les notes, y compris celles d'un psychologue. Décidé le 30/12/2026.

- L'auteur marque la note confidentielle **à l'écriture** (`medical_records.is_confidential`). Aucune route ne modifie une note : le choix est définitif.
- Le texte est lu par l'auteur et par les rôles ayant « Lecture des notes confidentielles » (`roles.can_read_confidential_notes`). **Le rôle administrateur ne suffit pas** : c'est la seule donnée que `isSystemAdmin` n'ouvre pas.
- Les autres voient que la note existe (date, auteur, type), sans titre, contenu ni pièces jointes. Le serveur retire le texte dans les deux routes qui renvoient des notes (`GET /patients/:id/records`, `GET /stays/:id`).
- La lecture d'une note confidentielle par un autre que son auteur est inscrite au journal d'audit (`medical_record.confidential_read`), comme l'attribution du droit à un rôle (`role.update`).
- Le droit est relu en base à chaque requête : le retirer d'un rôle agit immédiatement, sans reconnexion.

## Options écartées

- L'auteur seul : les notes deviendraient illisibles au départ du praticien.
- Une note totalement invisible : l'équipe ne saurait plus qu'un suivi existe.
- Laisser lire l'administrateur : il gère les comptes, il ne soigne pas. Il peut se donner le droit, et cela laisse une trace.

## Conséquences

- **Le diagnostic codé (CIM-10) d'une consultation confidentielle reste visible** dans le séjour et compte dans le RMA : seul le texte est protégé.
- Les notes écrites avant cette version ne sont pas confidentielles.
- Une sauvegarde de la base contient le texte de toutes les notes.
- Toute nouvelle route qui renvoie des notes doit passer par `notesForViewer` (`lib/records/confidential-note-access.ts`).
