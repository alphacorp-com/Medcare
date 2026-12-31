# La carte patient porte un QR code qui ne contient que l'IPP

À l'accueil, retrouver un patient déjà enregistré passait par la saisie de son nom ou de son numéro. Une faute de frappe, ou un homonyme, et l'agent crée un second dossier. Décidé le 31/12/2026.

- **La carte est un document imprimé** au format carte bancaire (85,6 × 54 mm), depuis la fiche patient : nom de l'établissement, nom du patient, IPP, date de naissance, sexe, QR code.
- **Le QR code contient `MEDCARE:P:` suivi de l'IPP, et rien d'autre.** Ni nom, ni date de naissance, ni donnée médicale, ni secret. Le préfixe fait refuser un QR code qui n'est pas une carte patient.
- **La carte n'ouvre aucun droit.** La lire évite de taper le numéro, rien de plus : la recherche (`POST /api/v1/patients/card-lookup`) exige une session, le droit de lecture sur les patients, et ne cherche que dans l'établissement de l'utilisateur. Une personne qui trouve une carte n'apprend que ce qui est imprimé dessus.
- **Le serveur lit le code**, pas le navigateur : `parseCardScan` (`lib/patients/card.ts`) n'accepte qu'un numéro de 20 caractères au plus, lettres, chiffres, `.`, `_`, `/`, `-`. Un numéro tapé à la main dans le champ est accepté de la même façon.
- **Recherche exacte**, et la réponse ne contient que l'identifiant du dossier : la fiche se charge ensuite par ses routes habituelles, avec leurs droits.
- **60 lectures par minute et par utilisateur** : au-delà, quelqu'un essaie des numéros.
- **Rien n'est ajouté en base.** La carte se réimprime à volonté ; elle n'a ni numéro propre ni date de fin.
- **Lecture** : lecteur USB ou Bluetooth (il tape le texte puis Entrée), ou caméra de l'appareil. Le champ de lecture est celui de la Logistique, déplacé dans `components/shared/scan-field.tsx`.
- **Le QR code est calculé par `qrcode-generator`** (licence MIT, aucune dépendance) et dessiné dans le PDF par `lib/patients/card-qr.ts`.

## Options écartées

- Mettre le nom ou la date de naissance dans le QR code : la carte se lirait sans MedCare, avec n'importe quel téléphone.
- Un jeton secret et révocable par carte : il faudrait une table, un écran de révocation et une réimpression à chaque perte, pour protéger une carte qui ne donne accès à rien.
- Une adresse web vers la fiche : elle porterait l'adresse du serveur de l'établissement et inviterait à l'ouvrir hors de l'application.
- Signer le contenu de la carte : inutile tant que la carte ne prouve rien. À reprendre le jour où elle devrait servir de preuve (identité, droit à un tarif).
- La bibliothèque `qrcode` : elle tire trois dépendances, dont un outil en ligne de commande, pour le même résultat.

## Conséquences

- **La carte n'est pas une preuve d'identité.** Elle peut être prêtée. L'agent d'accueil doit toujours vérifier le nom et la date de naissance affichés sur la fiche.
- **Un IPP est deviné facilement** (« 10 » puis 7 chiffres à la suite). Ce n'est pas un secret : toute personne qui a le droit de lecture trouve déjà un patient par son numéro dans la recherche.
- **La consultation d'une fiche par la carte n'est pas inscrite au journal**, pas plus que par la recherche.
- **Un lecteur USB réglé sur un clavier américain, branché sur un poste en AZERTY, tape de mauvais caractères** (les chiffres et le « : » changent). Le code est alors refusé, pas mal interprété. Le lecteur doit être réglé sur la disposition du poste ; ce point n'a pas été essayé avec un vrai lecteur.
- **La lecture par caméra** dépend du navigateur (Chrome sur Android, entre autres). Sans elle, il reste le lecteur ou la saisie du numéro.
- **Pas d'impression en lot**, ni de carte pour le personnel : le préfixe `MEDCARE:P:` laisse la place à une autre lettre.
