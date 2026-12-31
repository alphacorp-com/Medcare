# Une photo d'identité par personne, conservée en base, et une carte du personnel à QR code

La fiche d'un patient ne montrait que son nom : à l'accueil, rien n'aidait à voir que la carte présentée était bien celle de son porteur. Le personnel n'avait pas de carte du tout ([ADR 0015](0015-carte-patient-qr-code-ipp-seul.md) la laissait pour plus tard). Décidé le 31/12/2026.

## La photo

- **Une photo par patient et une par agent**, dans une seule table `identity_photos`. Une nouvelle photo remplace l'ancienne : pas d'historique.
- **Rattachée par une vraie clé étrangère** au patient ou à l'agent, et la base refuse une ligne qui aurait les deux ou aucun. La photo disparaît avec la fiche.
- **Conservée en base**, comme les documents ([ADR 0011](0011-pieces-jointes-au-dossier-conservees-en-base.md)) : une seule sauvegarde, pas de dossier de fichiers à protéger.
- **JPEG ou PNG, 512 Ko au plus**, reconnus à leurs premiers octets (`lib/photos.ts`), jamais au nom du fichier. Un PDF, accepté comme document, est refusé comme photo.
- **L'écran recadre et réduit avant l'envoi** : portrait 3:4 de 360 × 480 points, réenregistré en JPEG. Ce réenregistrement retire aussi ce qu'un téléphone écrit dans le fichier (lieu, date, appareil).
- **Lue uniquement par sa route**, avec les droits de la fiche : lecture des patients pour un patient ; l'agent lui-même ou `MODULE_HR` lecture pour un agent.
- **Enregistrée ou retirée** par le droit de modification des patients, ou par `MODULE_HR` modification pour un agent. **L'agent ne choisit pas sa propre photo** : elle figure sur sa carte.
- **Inscrit au journal** : l'enregistrement et le retrait, pas l'affichage.
- **La fiche annonce l'empreinte de la photo** (`photoVersion`) : l'écran ne demande la photo que s'il y en a une, et la redemande quand elle change. Le navigateur revérifie à chaque affichage (réponse 304 si rien n'a changé).

## La carte du personnel

- **Même format et même principe que la carte patient** : carte bancaire, imprimée depuis le dossier de l'agent, avec photo, nom, fonction, service, matricule et QR code.
- **Le QR code contient `MEDCARE:S:` suivi de l'identifiant du dossier de l'agent, et rien d'autre.** Le lecteur de cartes patient refuse une carte du personnel, et inversement.
- **La carte n'ouvre aucun droit.** La lire (`POST /api/v1/hr/staff-files/card-lookup`) exige une session et ne répond que pour un dossier que l'utilisateur peut déjà voir, dans son établissement. Sinon la réponse est la même que pour une carte inconnue.
- **Rien n'est ajouté en base pour la carte** : elle se réimprime à volonté, sans numéro propre ni date de fin.
- **La fonction imprimée** est le poste du contrat en cours, sinon la catégorie professionnelle.

## Options écartées

- Une colonne « photo » sur la fiche patient et sur le registre du personnel : chaque lecture de fiche risquerait de charger l'image, et les règles seraient écrites deux fois.
- Une table sans clé étrangère, avec un type et un identifiant libres : la base ne garantirait plus que la photo appartient à quelqu'un.
- Garder la photo d'origine : des fichiers de plusieurs mégaoctets en base, avec leurs données de localisation.
- Mettre le matricule dans le QR code : il est facultatif et modifiable.
- Faire de la carte un moyen de connexion ou de pointage : il faudrait un secret, une révocation et une réimpression à chaque perte.

## Conséquences

- **La carte n'est pas un badge d'accès** et ne prouve rien : elle peut être photocopiée.
- **Le recadrage prend le centre de l'image** : une photo mal cadrée donne un portrait mal cadré. Il n'y a pas d'outil de recadrage.
- **Le retrait des données du téléphone est fait par l'écran, pas par le serveur** : un envoi direct à la route, avec le droit de modification, conserverait ces données.
- **Une photo retirée ou remplacée est perdue.** Elle reste dans les sauvegardes antérieures.
- **La photo ne figure ni sur la carte patient ni dans le dossier imprimé.**
- **Pas de prise de vue par webcam intégrée** : on choisit un fichier ; sur téléphone, le navigateur propose l'appareil photo.
- **Les photos comptent dans la taille de la base** : environ 30 à 60 Ko par personne après réduction (estimation, non mesurée).
