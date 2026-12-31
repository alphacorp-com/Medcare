# Patients

Le module Patients est le point d'entrée de MedCare : chaque patient y reçoit un **IPP**
(identifiant permanent), et sa fiche réunit tout son historique, quel que soit le service.

- **Utilisateurs** : accueil, infirmiers, médecins, facturation.
- **Menu** : Gestion des Patients (`/patients`).
- **Permission** : `MODULE_CORE_PATIENT` (module toujours actif). Lecture pour consulter, création
  pour enregistrer un patient ou une note, modification pour corriger l'identité.

---

## Écrans

### Liste des patients (`/patients`)
- Recherche par nom, prénom, IPP ou numéro de sécurité sociale (NSS).
- Filtre **Actifs / Décédés**, tri par date d'enregistrement (les plus récents en tête) ou par
  nom.
- Pagination.
- Bouton **Nouveau patient**, export PDF de la liste.
- Champ **Scanner une carte patient** : la lecture d'une carte (ou la saisie de l'IPP suivie
  d'Entrée) ouvre directement la fiche.

### Fiche patient (`/patients/<id>`)
- **En-tête** : identité, âge, IPP, actions (modifier, nouvelle admission, nouvelle note, imprimer
  le dossier).
- **Profil rapide** : groupe sanguin, allergies, antécédents, dernières constantes, derniers
  diagnostics CIM-10.
- **Onglets** :

| Onglet | Contenu |
|---|---|
| Admissions | Séjours du patient : n° de séjour, type, service et lit, médecin, dates, statut |
| Dossiers médicaux | Notes de consultation, notes complémentaires, comptes rendus (signées ou non) |
| Prescriptions | Ordonnances et leur statut à la pharmacie |
| Laboratoire | Examens de biologie ; **Voir** ouvre le résultat validé |
| Imagerie | Examens de radiologie ; **Ouvrir Visionneuse** ouvre le compte rendu validé |
| Constantes | Historique des constantes vitales |
| Chirurgie | Interventions |
| Maternité | Grossesses |
| Programmes | Vaccinations (et MAPI), paludisme, tuberculose, dossier VIH (si `MODULE_HIV`), planification familiale (si `MODULE_MATERNITY`) |
| Documents | Fichiers joints au dossier (PDF, JPEG, PNG) : résultats externes, courriers, imagerie, consentements |
| Facturation | Factures du patient |
| Tiers payant | Adhésions, bénéficiaires, bons de prise en charge, gratuités (si `MODULE_BILLING`) |

---

## 👤 Procédures

### Enregistrer un nouveau patient
1. **Gestion des Patients → Nouveau patient**.
2. Renseignez au minimum **nom, prénom, date de naissance et sexe**. Complétez si possible :
   téléphone, adresse, NSS, groupe sanguin, nom de jeune fille, lieu de naissance, personne à
   prévenir, allergies, antécédents chroniques, consentement au traitement des données.
3. À la création, le **serveur** cherche un **doublon probable** et refuse tant que vous ne
   confirmez pas :
   - même **NSS** ;
   - même **date de naissance** et même **nom** — sans tenir compte des majuscules, accents, tirets
     ou espaces, avec nom et prénom éventuellement **inversés**, et un prénom court qui commence
     le prénom complet (« Marie » / « Marie-Claire ») ;
   - même **téléphone** (les 9 derniers chiffres : +237, 00237 ou les espaces ne comptent pas) avec
     la même date de naissance ou le même nom.

   Les dossiers trouvés s'affichent avec la raison. Ouvrez la fiche existante plutôt que d'en créer
   une seconde ; **Créer quand même** est tracé dans le journal d'audit.
4. Validez : l'IPP est attribué automatiquement (« 10 » + 7 chiffres, après le plus grand
   existant ; deux créations simultanées ne reçoivent jamais le même).

### Corriger l'identité d'un patient
Fiche patient → **Modifier** → corrigez → enregistrez. Toute modification est tracée.

### Admettre le patient
Fiche patient → **Nouvelle admission**. Voir [Admissions](../admissions/README.md#admettre-un-patient).

### Ajouter une note au dossier
Fiche patient → **Nouvelle note** → type de note, titre, contenu → enregistrez, signée ou non.
- L'auteur et le signataire sont **toujours** l'utilisateur connecté, et l'heure de signature est
  celle du serveur : personne ne peut signer au nom d'un autre.
- Une **note de consultation** ne peut être signée qu'avec un **diagnostic principal CIM-10**.
  La signer termine la consultation (voir [Admissions](../admissions/README.md)).

### Consulter un résultat d'examen
Onglet **Laboratoire** → **Voir**, ou onglet **Imagerie** → **Ouvrir Visionneuse**. La feuille
affiche :
- l'alerte en cas de résultat critique ;
- qui a réalisé et qui a validé l'examen, et la date de validation ;
- les paramètres mesurés, ou le compte rendu (technique, constatations, conclusion) ;
- le lien vers les images, s'il y en a un.

Tant que le résultat n'est pas **validé**, la ligne affiche « En attente » ou « Compte rendu en
attente » : un brouillon n'est pas cliniquement utilisable.

### Joindre un document au dossier
Onglet **Documents** → **Joindre un document** :
1. Choisissez le fichier : **PDF, JPEG ou PNG**, 4 Mo au plus.
2. Donnez un titre et une catégorie (résultat externe, courrier, imagerie, consentement, autre).
3. Cochez **Confidentiel** si le document ne doit être ouvert que par vous et par les rôles
   autorisés à lire les notes confidentielles.

Cliquez sur le titre pour ouvrir le document dans un nouvel onglet. Un document ne se supprime
pas : **Retirer**, avec un motif. Il reste listé, barré, et ne s'ouvre plus. Depuis une fiche de
séjour, l'onglet Documents ne montre que les fichiers joints pendant ce séjour. Voir
l'[ADR 0011](../../adr/0011-pieces-jointes-au-dossier-conservees-en-base.md).

### Ajouter la photo du patient
1. Sur la fiche, cliquez sur l'appareil photo au coin du portrait (droit de modification).
2. Choisissez une image JPEG ou PNG ; sur téléphone, le navigateur propose l'appareil photo.
3. L'image est recadrée en portrait et réduite avant l'envoi. La corbeille la retire.

La photo aide à vérifier que la personne présente est bien celle du dossier. Une nouvelle photo
remplace l'ancienne. Voir l'[ADR 0023](../../adr/0023-photo-d-identite-en-base-et-carte-du-personnel-a-qr-code.md).

### Remettre une carte au patient
1. Sur la fiche, bouton **Carte patient** : l'aperçu montre une carte au format carte bancaire.
2. Imprimez-la, découpez-la et remettez-la au patient. Elle se réimprime à tout moment.

### Retrouver un patient avec sa carte
1. Dans **Gestion des Patients**, cliquez dans le champ **Scanner une carte patient**.
2. Lisez le QR code avec le lecteur, ou cliquez sur l'appareil photo pour utiliser la caméra.
   Sans lecteur ni caméra, tapez l'IPP imprimé sur la carte puis Entrée.
3. La fiche s'ouvre. **Vérifiez le nom et la date de naissance** : la carte peut avoir été prêtée.

### Imprimer le dossier patient
Fiche patient → **Imprimer** : aperçu PDF du dossier, imprimable ou téléchargeable.

### Enregistrer un acte de programme depuis la fiche
Onglet **Programmes** : nouvelle vaccination, déclaration de MAPI, cas de paludisme, cas de
tuberculose et suivi. Voir [Programmes de santé](../programmes-de-sante/README.md).

---

## Règles

- **IPP** unique dans l'établissement, attribué par le serveur.
- Un patient **décédé** sort de la liste par défaut (filtre *Décédés*). Le décès est enregistré
  par la sortie d'un séjour avec le statut décédé, par le programme VIH ou par la maternité.
- Un **nouveau-né** enregistré en maternité devient automatiquement un patient avec son propre IPP.
- Les résultats VIH ne sont visibles que par le personnel autorisé (voir
  [Sécurité](../../securite/README.md#6-données-confidentielles-vih)).
- Un document joint est reconnu à son contenu, pas à son nom : un fichier qui n'est ni un PDF, ni
  un JPEG, ni un PNG est refusé. Il n'est lu que par un utilisateur connecté ayant accès au dossier.

## Limites connues

- La carte patient n'est pas une pièce d'identité et ne contient que l'IPP (voir
  [ADR 0015](../../adr/0015-carte-patient-qr-code-ipp-seul.md)). Pas d'impression en lot. La
  lecture par caméra dépend du navigateur.
- La photo est recadrée au centre, sans outil de recadrage ; elle ne figure ni sur la carte ni
  dans le dossier imprimé ; l'ancienne photo n'est pas conservée.
- Pas de fusion de deux dossiers créés en doublon : la détection n'intervient qu'à la création.
- Une faute de frappe dans le nom (« Ngono » / « Ngonno ») ou une date de naissance mal saisie
  n'est pas détectée (pas de comparaison approchée).
- Le NSS est unique dans toute la base, pas par établissement.
- Les documents joints ne figurent pas dans le dossier imprimé, n'ont pas d'aperçu intégré et ne
  sont pas analysés par un antivirus.
- Pas de visionneuse d'images DICOM : la radiologie stocke un compte rendu et, au plus, un lien
  externe (PACS).

## 🛠️ Repères techniques

| Besoin | Route |
|---|---|
| Liste, création | `GET/POST /api/v1/patients` |
| Doublon probable | `GET /api/v1/patients/check-duplicate` |
| Fiche, modification | `GET/PATCH /api/v1/patients/[id]` |
| Photo d'identité : lecture, enregistrement, retrait | `GET/PUT/DELETE /api/v1/patients/[id]/photo` ; règles dans `lib/photos.ts` |
| Documents joints : liste, dépôt | `GET/POST /api/v1/patients/[id]/documents` |
| Documents joints : fichier, retrait | `GET .../documents/[documentId]/content`, `PATCH .../documents/[documentId]` ; règles dans `lib/records/documents.ts` |
| Séjours (noms du service, du lit et du médecin résolus) | `GET/POST /api/v1/patients/[id]/stays` |
| Notes, constantes, diagnostics | `/api/v1/patients/[id]/records`, `/vitals`, `/diagnoses` |
| Examens (et noms des intervenants) | `GET /api/v1/patients/[id]/exams` |
| Prescriptions, chirurgie, grossesses, facturation | `/api/v1/patients/[id]/prescriptions`, `/surgeries`, `/pregnancies`, `/billing` |

Interface : `app/[locale]/(dashboard)/(guarded)/patients/`. Feuille de résultat partagée :
`components/shared/exam-result-sheet.tsx`.
