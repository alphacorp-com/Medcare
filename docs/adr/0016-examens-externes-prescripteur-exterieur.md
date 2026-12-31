# Un examen externe est une demande sans séjour qui porte le nom du prescripteur extérieur

Un patient adressé par un médecin d'un autre établissement vient pour un seul examen. Le laboratoire et la radiologie pouvaient déjà créer une demande sans séjour, facturée et retenue jusqu'au paiement ; mais MedCare notait comme prescripteur l'agent qui avait saisi la demande, et rien ne distinguait ces examens. Décidé le 31/12/2026.

- **Pas de nouveau circuit.** Un examen externe est une demande d'examen ordinaire : même facturation, même règle « payer d'abord », même saisie, même validation, même confidentialité des résultats VIH.
- **Deux colonnes sur la demande** : `external_prescriber` (obligatoire pour un examen externe, 150 caractères) et `external_facility` (facultatif). Une demande est externe quand le prescripteur extérieur est renseigné.
- **Jamais rattaché à un séjour** : un patient admis ici a un prescripteur ici. Le serveur refuse les deux à la fois (`external_with_stay`).
- **Le patient est enregistré** comme tout patient (IPP). Aucun triage ni consultation n'est créé.
- **`prescriberId` reste l'utilisateur qui a saisi la demande.** Les écrans, la recherche et le résultat imprimé affichent le prescripteur extérieur à sa place.
- **Repérage** : badge « Externe » et filtre « Externes » dans les listes du laboratoire et de la radiologie, avec leur compteur.
- **Validation côté serveur** dans `lib/exams/external.ts`, partagée par les deux routes.

## Options écartées

- Un séjour de type « examen externe » : il créerait un passage en file de consultation et fausserait le comptage des consultations du RMA3.
- Un annuaire des prescripteurs extérieurs : utile pour des statistiques par adresseur, mais il faudrait le tenir à jour. À reprendre si l'établissement veut suivre qui lui adresse des patients.
- Rendre `prescriberId` facultatif : les notifications de résultat critique et les règles de confidentialité s'appuient sur lui.

## Conséquences

- **Le prescripteur extérieur est un texte libre** : « Dr Ngono » et « Docteur NGONO » sont deux adresseurs différents pour une statistique.
- **Le résultat n'est pas envoyé au prescripteur extérieur.** Il est imprimé et remis au patient. La notification d'un résultat critique va à l'agent qui a saisi la demande, qui doit prévenir le prescripteur.
- **Urgence vitale** : sans séjour, un examen externe attend toujours son paiement, même marqué « STAT ».
- **Migration additive** (`20270103090000_external_exams`) : deux colonnes facultatives, aucune donnée existante modifiée.
