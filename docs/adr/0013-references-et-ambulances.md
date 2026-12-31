# Une référence est attachée au séjour ; l'ambulance a son registre et son carnet de courses

Un séjour pouvait se terminer par « transféré » sans dire vers où, pourquoi ni comment. Rien n'enregistrait un patient arrivé référé par un autre établissement. Aucune ambulance n'existait dans Medcare. Décidé le 31/12/2026.

- **Deux objets distincts** : la référence d'un patient et la course d'une ambulance. Un transfert ne se fait pas toujours en ambulance, et une ambulance sort aussi pour autre chose.
- **Référence sortante** : toute nouvelle sortie « transféré » exige l'établissement de destination, le motif et le moyen de transport. L'état du patient au départ est facultatif.
- **Référence entrante** : à l'admission, on peut noter l'établissement qui a adressé le patient, et le motif. Facultatif.
- **Une référence par sens et par séjour**, garantie par la base. Elle ne se modifie pas.
- **Fiche de référence** : imprimable depuis le séjour (identité, destination, motif, état, constantes, diagnostics, traitements, résumé de sortie).
- **Contre-référence** : le retour d'information reçu se note une seule fois, sur une référence sortante.
- **Ambulance** : immatriculation, libellé, état (en service, en panne, en maintenance, retirée). Chaque changement d'état est daté et conservé ; sortir du service exige un motif.
- **Course** : ambulance, motif, départ, destination, chauffeur, kilométrage et heure de départ, puis de retour. Elle peut être liée à une référence sortante.
- **Contrôles du serveur** : une ambulance hors service ou déjà en course ne part pas ; le retour suit le départ ; le kilométrage ne recule pas. Deux départs simultanés du même véhicule sont mis en file par un verrou.
- **Pas de suppression** : une course s'annule avec un motif et reste dans le carnet.
- **Droits** : ceux du dossier patient (lecture, création, modification). Enregistrer un véhicule est réservé à l'administrateur.
- **RMA** : les jours sans ambulance en service (VI.4-004) sont calculés à partir des changements d'état et **proposés** dans la saisie mensuelle ; rien n'est écrit sans le clic de l'utilisateur.
- Référence, contre-référence, véhicule, changement d'état, départ, retour et annulation sont inscrits au journal d'audit.

Les règles sont dans `lib/transport/`.

## Comment un jour est compté « sans ambulance »

Un jour compte si l'établissement a au moins une ambulance non retirée et qu'aucune n'est en service **à la fin de ce jour** (heure de l'établissement). Les jours avant le premier véhicule enregistré, et les jours à venir, ne comptent pas. Sans aucun véhicule enregistré, rien n'est proposé.

## Options écartées

- Ajouter les champs de la référence sur le séjour : un séjour peut avoir une référence entrante et une sortante, et la contre-référence arrive plus tard.
- Ranger les ambulances dans le registre des équipements de la Logistique : un établissement sans ce module n'aurait aucun suivi de ses courses, et les types de ce registre sont biomédicaux.
- Écrire directement le chiffre dans le RMA : la saisie mensuelle reste sous la main de celui qui la valide.
- Compter une journée comme perdue dès qu'une panne y est signalée : une panne réparée dans la journée ne prive pas l'établissement d'ambulance ce jour-là.

## Conséquences

- **Les séjours transférés avant cette version n'ont pas de référence** : leur destination reste inconnue.
- Le RMA compte toujours les « patients référés à l'échelon supérieur » d'après le statut « transféré » du séjour, pas d'après la référence.
- Les patients reçus en référence ne sont comptés dans aucun indicateur du RMA.
- Une panne réparée le jour même ne compte pas ; une panne de quelques heures à cheval sur minuit compte pour un jour.
- Pas de facturation de la course, de suivi du carburant ni de l'entretien, de géolocalisation, ni de régulation des appels.
- Le chauffeur et l'accompagnant sont des noms saisis, pas des comptes utilisateurs.
