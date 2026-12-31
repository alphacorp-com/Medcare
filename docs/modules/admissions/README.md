# Admissions, consultations et sorties

Ce module suit le patient depuis son arrivée jusqu'à sa sortie : **séjour**, triage des urgences,
**file de consultation**, prescriptions pendant le séjour, **hospitalisation** dans un lit,
transferts et **sortie**.

- **Utilisateurs** : accueil, infirmiers, médecins.
- **Menu** : Admissions → **Séjours** (`/stays`), **Consultations** (`/consultations`),
  **Sorties** (`/discharges`).
- **Permission** : `MODULE_ADMISSION`. Créer un séjour depuis la fiche patient demande aussi
  `MODULE_CORE_PATIENT` (création).
- ⚠️ **Droits d'un médecin** : l'écran de consultation s'ouvre avec `MODULE_ADMISSION`, mais
  prescrire des examens, prescrire des médicaments, saisir des constantes et signer la note
  exigent **aussi `MODULE_CORE_PATIENT` en création**. Un rôle médecin personnalisé sans ce droit
  voit « Vous n'avez pas la permission de créer des enregistrements dans le module Patients » à la
  première prescription. Correction : Paramètres → Rôles (ou la fiche de l'utilisateur) → Patients
  → cocher *Création*. Le rôle médecin des données de démonstration l'a déjà.

> Ce module applique la règle **« payer d'abord, soigner ensuite »** lorsque la facturation est
> active. Voir le [workflow détaillé](../../workflows/README.md#1-payer-dabord-soigner-ensuite).

---

## Notions

| Notion | Valeurs |
|---|---|
| **Type de séjour** | Urgence, Programmé, Hôpital de jour, Ambulatoire |
| **Statut du séjour** | Pré-admission, En cours, Sorti, Transféré, Décédé |
| **Priorité de triage** (urgences) | Réanimation, Urgence vitale, Urgent, Moins urgent, Non urgent |
| **Statut de consultation** | En attente de paiement → En attente → Pris en charge → Terminée |
| **Statut d'hospitalisation** | En attente de paiement (lit réservé) → Admis (lit occupé) |

**Urgence vitale** = triage *Réanimation* ou *Urgence vitale*. Ces patients ne sont jamais
bloqués par un paiement : les soins passent d'abord, la facture est réglée ensuite.

---

## Écrans

### Séjours (`/stays`)
- Liste paginée des séjours, avec recherche (nom, IPP, n° de séjour) et filtres par statut et par
  type.
- Tri « acuité » pour la vue triage : le plus grave en tête, puis le plus ancien.
- Bouton **Nouvelle Admission**.

### Fiche de séjour (`/stays/<id>`)
- **En-tête** : patient, n° de séjour, type, triage, date d'admission, hospitalisation en cours.
  Les boutons dépendent de l'état du séjour :

| Bouton | Visible quand |
|---|---|
| Imprimer le dossier | Toujours |
| Note complémentaire | Séjour en cours |
| Hospitaliser | Séjour en cours, sans hospitalisation, **consultation signée** (ou urgence vitale) |
| Constantes | Séjour non sorti |
| Re-trier | Urgence en cours |
| Transfert / Affectation de Lit | Toujours |
| Sortie du Patient | Séjour non sorti |

- **Onglets** :
  - *Chronologie* : notes, constantes, événements ;
  - *Examens et actes* : demandes de laboratoire, de radiologie et actes médicaux, avec accès au
    résultat validé ;
  - *Médicaments* : ordonnances, et sous chaque ligne le **relevé des doses** (données, refusées,
    non données) ;
  - *Fiches* : fiches de spécialité remplies pendant ce séjour ;
  - *Documents* : fichiers joints pendant ce séjour (voir le module Patients).

### File de consultation (`/consultations`)
- Tous les séjours en cours dont la consultation n'est pas terminée, **du plus urgent au moins
  urgent** (priorité de triage, puis temps d'attente).
- Les patients **en attente de paiement** apparaissent en fin de liste. Le médecin les voit
  arriver, mais ne peut pas les prendre en charge.
- Boutons **Prendre en charge**, ou **Continuer** pour un patient déjà pris en charge par soi.

### Écran de consultation (`/consultations/<stayId>`)
- Motif saisi à l'admission, acte facturé à l'admission.
- Constantes.
- Examens (bouton **Prescrire**) et médicaments (bouton **Prescrire**).
- Note de consultation avec diagnostics CIM-10. Le brouillon est conservé sur le poste jusqu'à la
  signature.
- Notes signées précédentes, note complémentaire.
- Boutons **Signer et terminer la consultation** et **Libérer le patient**.

### Sorties (`/discharges`)
- Onglet **Hospitalisés** : patients hospitalisés (caution réglée ou dérogée), encore dans leur
  lit. Pour chacun : service, salle et lit, date d'hospitalisation, durée, et état de la facture
  (réglée, reste à payer, à rembourser).
- Onglet **Sortis** : historique des hospitalisations terminées, avec la **Fiche de sortie**.
- Recherche par nom, IPP ou n° de séjour.

> La page Sorties liste les patients passés par le **circuit d'hospitalisation** (bouton
> *Hospitaliser*). C'est le seul moyen d'obtenir un lit : une consultation terminée sans
> hospitalisation n'y figure donc pas.

### Ambulances (`/ambulances`)
- **Véhicules** : chaque ambulance avec son état (en service, en panne, en maintenance, retirée),
  depuis quand, et la course en cours s'il y en a une.
- **Courses** : le carnet, la plus récente en premier : départ, trajet, motif, équipage, retour et
  distance. Une course annulée reste affichée, barrée, avec son motif.

---

## 👤 Procédures

### Admettre un patient
1. Admissions → Séjours → **Nouvelle Admission**, ou fiche patient → **Nouvelle admission**.
2. Choisissez le patient et le **type de séjour**.
3. Pour une **urgence**, la **priorité de triage** est obligatoire. Si les constantes saisies
   plus bas sont alarmantes chez un adulte, un encart indique le niveau **minimal** qu'elles
   justifient ; **Appliquer** le reprend, ou choisissez vous-même (voir *Triage suggéré*).
4. Choisissez l'**acte médical** facturé à l'admission (consultation, par exemple). Il est
   obligatoire quand la facturation est active, sauf urgence vitale.
5. Facultatif :
   - motif d'admission ;
   - service et médecin responsable ;
   - constantes d'accueil (tension, pouls, température, poids, taille, SpO₂).

   **Pas de lit à l'admission** : un lit s'attribue en hospitalisant le patient (voir plus bas),
   ce qui facture la caution et fait apparaître le patient dans **Sorties**. L'API refuse un lit
   envoyé à l'admission (`bed_requires_hospitalization`).
6. Validez. Le séjour reçoit un numéro `STAYnnnnnn`.
   - **Facturation active, cas normal** : le séjour attend le paiement. Le patient passe à la
     caisse, puis entre dans la file de consultation.
   - **Urgence vitale ou acte gratuit** : le patient entre directement dans la file.

### Prendre en charge un patient (médecin)
1. Admissions → **Consultations**.
2. **Prendre en charge** sur le patient. Si un collègue l'a pris au même instant, MedCare refuse
   le second : « Ce patient a déjà été pris en charge par un autre médecin ».
3. Pour le remettre dans la file commune : **Libérer le patient**. Seul le médecin qui le détient
   ou un administrateur peut le faire.

### Mener la consultation
1. Vérifiez le motif et les constantes ; ajoutez des constantes si besoin.
2. **Examens → Prescrire** : le prescripteur est **vous** (le compte connecté), affiché en lecture
   seule et non modifiable ; le serveur ignore tout autre prescripteur. Choisissez dans le catalogue des examens de laboratoire, de
   radiologie ou des actes médicaux, avec une urgence (Routine, Urgent, STAT).
   - Les examens de laboratoire et de radiologie sont **facturés tout de suite** et restent
     « en attente de paiement » jusqu'au règlement. Le laboratoire ne peut pas prélever avant.
   - Exception : un examen **STAT** prescrit pour une urgence vitale n'attend pas le paiement.
   - Un acte médical (cardiologie, anatomopathologie…) est facturé quand il est réalisé.
3. **Médicaments → Prescrire** : choisissez l'article dans le stock de la pharmacie (avec la
   quantité délivrable affichée) ou saisissez un médicament hors stock en texte libre. Chaque
   ligne porte posologie, fréquence, durée et instructions.
4. Rédigez la **note de consultation** et codez le **diagnostic principal CIM-10** (obligatoire
   pour signer), plus d'éventuels diagnostics secondaires. Indiquez si la prise en charge suit le
   protocole national.
5. **Signer et terminer la consultation** : une boîte de dialogue affiche le récapitulatif (patient,
   diagnostics, nombre d'examens et d'ordonnances, avertissement si des examens attendent encore
   leur paiement). **Signer et terminer** confirme ; la note n'est plus modifiable ensuite (seule
   une note complémentaire reste possible). Le patient sort de la file. Si le séjour n'avait pas
   d'acte d'admission, la consultation est facturée à ce moment-là.

   **Libérer le patient** demande aussi une confirmation, dans une boîte de dialogue.

### Hospitaliser un patient
1. Après la consultation signée (ou immédiatement pour une urgence vitale), fiche de séjour →
   **Hospitaliser**.
2. Choisissez le **service**, puis la **salle** (seules les salles qui ont un lit libre sont
   proposées), puis le **lit**.
3. Indiquez la **durée prévue** en jours. Le montant de la caution affiché est indicatif : le
   serveur le recalcule (prix journalier de la salle × jours prévus).
4. Validez : le lit passe **réservé** et la caution part à la caisse.
5. Dès que la caution est réglée (ou dérogée), le lit passe **occupé** et devient le lit du séjour.
   Pour une urgence vitale, ou si la facturation est désactivée, le patient prend le lit aussitôt.
6. Tant que la caution n'est pas payée, le bandeau d'hospitalisation propose **Annuler** : le lit
   est libéré et la caution retirée de la facture.

⚠️ Une salle sans **prix journalier** configuré ne peut pas recevoir d'hospitalisation quand la
facturation est active (voir [Paramétrage → Lits et salles](../../parametrage/README.md#lits-salles-et-services)).

### Re-trier un patient des urgences
Fiche de séjour → **Re-trier** → nouvelle priorité. Un patient re-trié en **urgence vitale**
pendant qu'il attend à la caisse est libéré tout de suite vers le médecin.

### Triage suggéré
À l'admission d'une urgence et au re-triage, MedCare compare les constantes (saturation, tension
systolique, pouls, température) à la grille NEWS2 et affiche « Les constantes indiquent au
moins : … » quand elles justifient un niveau plus grave que celui choisi.
- C'est une **indication** : rien ne change tant que vous n'avez pas cliqué **Appliquer** ou
  choisi un niveau.
- Pas d'encart ne veut **pas** dire « pas d'urgence » : des constantes normales n'excluent rien.
- Adultes seulement (16 ans et plus). Voir l'[ADR 0019](../../adr/0019-triage-suggere-plancher-news2-partiel.md).

### Déclarer un lit prêt après nettoyage
Quand un patient quitte son lit (sortie, transfert, changement de lit), le lit passe **À
nettoyer** : il n'est plus proposé à l'hospitalisation. Admissions → **Sorties** affiche les
lits à nettoyer en haut de page, le plus ancien d'abord. Une fois le lit refait, cliquez **Lit
prêt** : il redevient disponible. Voir l'[ADR 0018](../../adr/0018-lit-a-nettoyer-apres-le-depart-du-patient.md).

### Transférer un patient de service ou de lit
Fiche de séjour → **Transfert / Affectation de Lit** :
- pour **tout séjour** : nouveau service et médecin responsable ;
- pour un patient **hospitalisé** uniquement : nouveau **lit**. L'ancien lit passe *À nettoyer*, et le lit
  d'hospitalisation suit (la page Sorties affiche le nouvel emplacement). Le changement est refusé
  si le nouveau lit a été pris entre-temps.

Un séjour non hospitalisé ne peut pas recevoir de lit par ce formulaire : utilisez
**Hospitaliser**. La caution garde le prix journalier de la salle de départ, même après un
changement de salle.

### Remplir une fiche de spécialité
Fiche de séjour → onglet **Fiches** → **Ajouter une fiche** (ou, pendant la consultation, le bloc
**Fiches**) :
1. Choisissez le modèle. Les champs marqués * sont obligatoires.
2. Remplissez et enregistrez. La fiche apparaît dans l'onglet, la chronologie et le dossier imprimé.

Une fiche ne se modifie pas : **Annuler la fiche**, avec un motif, puis remplissez-en une autre.

Les modèles sont définis par l'administrateur dans **Paramètres → Fiches de spécialité** : nom,
service, puis les champs (texte, nombre avec unité et bornes, date, case à cocher, liste de choix).
Modifier un modèle ne change pas les fiches déjà remplies. Un modèle ne se supprime pas : décochez
« Proposée à la saisie ». Voir l'[ADR 0012](../../adr/0012-fiches-de-specialite-definies-par-l-etablissement.md).

### Relever une dose de médicament
Fiche de séjour → onglet **Médicaments** → sous la ligne prescrite, **Enregistrer une dose** :
1. Choisissez le résultat : **dose donnée**, **refusée par le patient** ou **non donnée**.
2. Vérifiez l'heure (l'heure actuelle par défaut) et la dose réellement donnée.
3. Si la dose n'est pas donnée, le **motif** est obligatoire.

Si une dose du même médicament a été donnée il y a moins de 30 minutes, MedCare demande une
confirmation. Une saisie erronée ne se modifie pas : **Annuler la saisie**, avec un motif. Elle
reste affichée, barrée, avec le nom de celui qui l'a annulée. Voir
l'[ADR 0010](../../adr/0010-releve-des-doses-administrees.md).

### Faire sortir un patient
Depuis **Sorties → Hospitalisés → Faire sortir**, ou depuis la fiche de séjour → **Sortie du
Patient** :
1. Choisissez l'issue : **sorti**, **transféré** (vers un autre établissement) ou **décédé**.
   Pour un **transfert**, l'**établissement de destination**, le **motif** et le **moyen de
   transport** sont obligatoires ; l'état du patient au départ est facultatif.
2. Renseignez la date et l'heure de sortie, et le **résumé de sortie**.
3. Codez les **diagnostics de sortie** CIM-10. Le diagnostic principal est **obligatoire pour un
   patient hospitalisé**. En cas de décès, la **cause du décès** est obligatoire.
4. Validez. MedCare :
   - libère le lit ;
   - **régularise la caution** selon la durée réelle (chaque période de 24 h commencée compte, au
     minimum un jour) : un séjour plus long ajoute un reste à payer, un séjour plus court ouvre un
     remboursement ;
   - enregistre le décès sur la fiche du patient le cas échéant ;
   - génère la **fiche de sortie**, imprimable.
5. Si la sortie intervient avant le paiement de la caution, l'hospitalisation en attente est
   simplement annulée.

### Référer un patient, noter une contre-référence
- **Patient qui arrive référé** : à l'admission, remplissez **Référé par** (établissement d'origine)
  et, si vous le connaissez, le motif. Laissez vide sinon.
- **Patient que vous référez** : faites-le sortir avec l'issue **transféré** (voir ci-dessus). La
  fiche de séjour affiche alors le bloc **Références**, avec le bouton **Fiche de référence** : le
  document à remettre à l'équipe ou à la famille.
- **Contre-référence** : quand l'autre établissement vous répond, ouvrez le séjour → **Références**
  → **Noter la contre-référence**. Elle s'enregistre une seule fois.

Une référence ne se modifie pas. Voir l'[ADR 0013](../../adr/0013-references-et-ambulances.md).

### Enregistrer une course d'ambulance
Admissions → **Ambulances** :
1. **Nouveau départ** : choisissez l'ambulance, le motif, le départ, la destination, le chauffeur et
   le **kilométrage au départ**. Pour une référence, vous pouvez lier le patient référé.
2. Au retour : **Enregistrer le retour**, avec le kilométrage. La distance est calculée.
3. Une course saisie par erreur s'**annule** avec un motif ; elle ne se supprime pas.

Une ambulance en panne, en maintenance ou déjà en course ne peut pas partir.

**Signaler une panne** : sur la carte du véhicule → **Changer l'état**, avec le motif. Remettez-la
**En service** dès qu'elle roule : ces dates servent à proposer, dans la saisie mensuelle du RMA,
les jours sans ambulance en service. L'ajout d'un véhicule est réservé à l'administrateur.

### Imprimer le dossier du séjour
Fiche de séjour → **Imprimer le dossier** : identification, admission, notes, médicaments (avec les
doses relevées, hors saisies annulées) et
examens avec leurs **résultats validés** (les résultats validés depuis l'ouverture de la page sont
inclus).

---

## Règles

- Le numéro de séjour est unique dans l'établissement, même si deux admissions sont enregistrées
  au même instant.
- Un lit ne peut être attribué qu'à un seul séjour : deux admissions simultanées sur le même lit,
  la seconde est refusée (« Bed was just taken by another admission »).
- Un lit ne s'attribue que par l'**hospitalisation** ; il ne change ensuite que par un transfert
  (patient hospitalisé) ou la sortie. Les paramètres ne peuvent que mettre un lit en maintenance
  ou en réserve.
- Service, lit et médecin envoyés par le navigateur sont vérifiés comme appartenant à
  l'établissement.
- Une sortie déjà enregistrée ne régularise pas une seconde fois la facture si on la ré-enregistre.
- Une dose ne se relève que sur une prescription de ce séjour, ni annulée ni expirée, et tant que
  le séjour n'est pas terminé. Un relevé ne se modifie ni ne se supprime ; il s'annule avec un motif.

## Limites connues

- Le **triage suggéré** repose sur quatre constantes : ni fréquence respiratoire, ni état de
  conscience. Il ne couvre ni l'enfant ni la femme enceinte, et sa correspondance avec les
  niveaux de triage doit être relue par un médecin de l'établissement.
- Les **lits à nettoyer** : pas de statistique du délai à l'écran (la durée est au journal
  d'audit), et aucun rappel si un lit attend longtemps.
- L'écran d'arrivée d'un **rendez-vous** ne propose pas encore le choix de l'acte d'admission : un
  patient sur rendez-vous entre directement dans la file, sans paiement préalable.
- Un changement de salle en cours d'hospitalisation ne change pas le prix journalier de la caution.
- Les séjours transférés avant l'arrivée des références n'ont ni destination ni motif enregistrés.
- Les ambulances : pas de facturation de la course, ni de suivi du carburant et de l'entretien.
- Les fiches de spécialité n'ont ni champs calculés ni champs conditionnels, et n'alimentent pas le RMA.
- Le relevé des doses ne propose pas d'heures prévues ni d'alerte de retard : la fréquence d'une
  prescription est un texte libre.
- Des séjours créés avant le 2026-10-25 ont pu recevoir un lit directement à l'admission : ils
  n'apparaissent pas dans Sorties. Pour les données de démonstration, voir
  `npm run db:backfill-demo-hospitalizations` ([SEEDING](../../installation/SEEDING.md)).

## 🛠️ Repères techniques

| Besoin | Route / fichier |
|---|---|
| Liste des séjours | `GET /api/v1/stays` |
| Créer un séjour | `POST /api/v1/patients/[id]/stays` |
| Fiche, transfert, sortie, re-triage | `GET/PATCH /api/v1/stays/[id]` |
| Références, contre-référence | `GET /api/v1/referrals`, `PATCH /api/v1/referrals/[id]` ; la référence sortante est créée par la sortie, l'entrante par l'admission |
| Ambulances, états, courses | `GET/POST /api/v1/ambulances`, `PATCH .../[id]`, `GET/POST .../trips`, `PATCH .../trips/[tripId]`, `GET .../down-days` ; règles dans `lib/transport/` |
| Modèles de fiche de spécialité | `GET/POST /api/v1/settings/specialty-forms`, `PATCH .../[id]` |
| Remplir, lister, annuler une fiche | `GET/POST /api/v1/stays/[id]/forms`, `PATCH .../forms/[formId]` ; règles dans `lib/records/specialty-forms.ts` |
| Relever une dose, annuler une saisie | `POST /api/v1/stays/[id]/administrations`, `PATCH .../administrations/[administrationId]` ; règles dans `lib/nursing/administration.ts` |
| File de consultation | `GET /api/v1/consultations/queue` |
| Prendre en charge / libérer | `POST /api/v1/stays/[id]/claim`, `/release` |
| Examens et actes, ordonnances | `POST /api/v1/stays/[id]/orders`, `/prescriptions` |
| Hospitaliser / annuler | `POST/DELETE /api/v1/stays/[id]/hospitalization` |
| Sorties | `GET /api/v1/discharges` |
| Règle « payer d'abord » | `lib/billing/paymentGate.ts`, `lib/billing/release.ts` |
| Jours facturés | `lib/billing/hospitalizedDays.ts` |
| Numérotation | `lib/stays/numbering.ts` |
