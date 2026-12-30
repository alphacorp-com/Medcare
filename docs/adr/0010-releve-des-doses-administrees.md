# Chaque dose donnée, refusée ou non donnée est relevée sur la ligne prescrite, sans modification possible

Une prescription était délivrée par la pharmacie, puis plus rien ne disait si le patient avait reçu ses doses. Décidé le 30/12/2026.

- **Où** : fiche de séjour, onglet Médicaments, sous chaque ligne prescrite.
- **Quoi** : dose donnée, refusée par le patient, ou non donnée ; heure ; dose réellement donnée (la posologie prescrite par défaut) ; motif obligatoire si la dose n'est pas donnée ; note.
- **Auteur** : toujours l'utilisateur connecté, jamais une valeur envoyée par le navigateur.
- **Contrôles du serveur** : la prescription est celle de ce séjour et de cet établissement ; elle n'est ni annulée ni expirée ; le séjour n'est pas terminé ; l'heure n'est ni dans le futur ni avant la prescription.
- **Double dose** : une dose de la même ligne donnée à moins de 30 minutes est refusée, sauf confirmation explicite. Deux saisies simultanées sont traitées l'une après l'autre.
- **Correction** : aucune modification ni suppression. Une saisie erronée est annulée avec un motif et reste affichée, barrée. Elle n'est pas imprimée dans le dossier.
- **Délivrance** : une dose peut être relevée avant la délivrance par la pharmacie (dotation du service, urgence) ; l'écran le signale.
- **Droits** : création dans le dossier patient pour relever une dose, modification pour annuler une saisie.
- Chaque relevé et chaque annulation sont inscrits au journal d'audit.

Les règles sont dans `lib/nursing/administration.ts`.

## Options écartées

- Réutiliser les champs « infirmier » et « heure d'administration » de la délivrance : une seule valeur par délivrance, alors qu'une ligne se donne plusieurs fois par jour.
- Sortir le stock à chaque dose : le stock sort déjà à la délivrance (ADR 0001), il serait compté deux fois.
- Un droit dédié par rôle : écarté pour l'instant, le droit de création du dossier patient est celui qui permet déjà la note infirmière.
- Bloquer tant que la pharmacie n'a pas délivré : empêcherait de tracer une dose donnée en urgence.

## Conséquences

- **Pas de planning des heures prévues ni d'alerte de retard** : la fréquence d'une prescription est un texte libre, le logiciel ne peut pas calculer les heures dues.
- Le relevé désigne une ligne par son rang dans la prescription : les lignes d'une prescription ne doivent jamais être modifiées après création (c'est le cas aujourd'hui).
- Le seuil de 30 minutes est une constante, pas un réglage.
- Les prescriptions hors séjour (consultation externe) n'ont pas de relevé.
