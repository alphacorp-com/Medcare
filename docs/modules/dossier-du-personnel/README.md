# Dossiers du personnel

Coordonnées, contrats, diplômes, autorisations d'exercer et documents de chaque agent du registre
du personnel, avec le suivi des échéances.

- **Utilisateurs** : tout le personnel (son propre dossier), direction, RH.
- **Menu** : **Dossiers du personnel** (`/staff-files`).
- **Permission** : aucune pour lire son dossier ; `MODULE_HR` pour le reste. Le module **Planning**
  doit être actif pour l'établissement.

Voir l'[ADR 0021](../../adr/0021-dossier-du-personnel-lisible-par-l-agent-tenu-par-les-rh.md).

---

## Contenu d'un dossier

| Rubrique | Contenu |
|---|---|
| **Coordonnées** | Matricule, date d'embauche, téléphone, personne à prévenir |
| **Contrats et affectations** | Type (CDI, CDD, fonctionnaire, contractuel de l'État, vacataire, stagiaire, bénévole), poste, début, fin, référence |
| **Diplômes et autorisations** | Diplôme, inscription à l'ordre, autorisation d'exercer, formation ; organisme, numéro, dates ; vérifié ou non |
| **Documents** | PDF, JPEG ou PNG de 4 Mo au plus : contrat, diplôme, ordre, pièce d'identité, aptitude médicale, autre |

## Qui peut quoi

| Droit | Permet |
|---|---|
| *(aucun)* | Lire son dossier et ses documents ; modifier son téléphone et sa personne à prévenir ; imprimer sa carte |
| `MODULE_HR` lecture | Lire tous les dossiers, ouvrir les documents, voir les échéances, lire une carte |
| `MODULE_HR` modification | Modifier coordonnées et matricule, contrats, titres ; joindre et retirer des documents ; enregistrer ou retirer la photo |
| `MODULE_HR` validation | Déclarer un diplôme ou une autorisation **vérifié** sur l'original (jamais le sien) |

Le chef de service n'a pas accès aux dossiers de son équipe.

---

## 👤 Procédures

### Consulter son dossier
**Dossiers du personnel → Mon dossier**. **Modifier** (rubrique Coordonnées) met à jour le
téléphone et la personne à prévenir. Si le message « compte non relié » s'affiche, l'administrateur
doit relier le compte dans **Paramètres → Personnel**.

### Tenir un dossier (RH)
**Tous les dossiers** → cliquer sur un agent. La liste indique ce qui manque (contrat, téléphone,
personne à prévenir).
- **Contrats → Ajouter** : laissez la fin vide pour un contrat sans terme. À un renouvellement,
  ajoutez une nouvelle ligne plutôt que de modifier l'ancienne : l'historique reste lisible.
- **Diplômes et autorisations → Ajouter** : saisissez la date de fin de validité quand il y en a
  une (inscription à l'ordre, autorisation) ; c'est elle qui déclenche l'alerte.
- **Documents → Ajouter** : joignez la copie. **Retirer** demande un motif ; le document reste
  listé, barré, et ne s'ouvre plus.

### Vérifier un titre
Après avoir vu l'**original**, cliquez **Original vérifié** sur la ligne (droit *validation*).
Le nom du vérificateur est conservé. Modifier la ligne ensuite efface la vérification.

### Enregistrer la photo d'un agent
Dans le dossier, cliquez sur l'appareil photo au coin du portrait (droit *modification*) et
choisissez une image JPEG ou PNG. Elle est recadrée en portrait et réduite. L'agent voit sa
photo mais ne la change pas lui-même : elle figure sur sa carte.

### Imprimer la carte d'un agent
Bouton **Carte** du dossier : carte au format carte bancaire avec photo, nom, fonction, service,
matricule et QR code. Sans photo, l'emplacement reste vide. Elle se réimprime à tout moment.

### Retrouver un dossier avec la carte
Onglet **Tous les dossiers**, champ **Scanner une carte du personnel** : lisez le QR code avec le
lecteur ou la caméra. Le dossier s'ouvre. La carte ne donne aucun accès par elle-même : voir
l'[ADR 0023](../../adr/0023-photo-d-identite-en-base-et-carte-du-personnel-a-qr-code.md).

### Suivre les échéances
**Échéances** : les agents dont le contrat en cours se termine ou dont un titre expire dans les
60 jours, ou a déjà expiré, du plus urgent au moins urgent.

## Règles

- L'agent voit **tout** son dossier, documents compris : n'y joignez rien qu'il ne doive pas lire.
- Seul le contrat le plus récent compte pour l'alerte de fin de contrat.
- L'ouverture d'un document par un autre que l'agent est inscrite au journal d'audit.
- Toutes les modifications sont inscrites au journal, sans les numéros ni les intitulés.

## Limites connues

- Pas de notification ni de rappel automatique d'échéance : il faut ouvrir l'onglet.
- MedCare n'interroge aucun ordre professionnel : « vérifié » engage celui qui clique.
- Un agent dont l'autorisation a expiré peut toujours être planifié.
- L'agent ne dépose pas lui-même ses pièces : il les remet aux RH.
- La carte n'est ni un badge d'accès ni un moyen de pointage ; pas d'impression en lot.
- Pas de bulletin de paie, d'évaluation ni de dossier disciplinaire.
- Les agents partis ne figurent plus dans la liste ; leur dossier est conservé.

## 🛠️ Repères techniques

- Règles : `lib/hr/staff-file.ts` (testées dans `staff-file.test.ts`) ; base :
  `lib/hr/staff-file-service.ts` ; accès : `lib/hr/leave-access.ts` (partagé avec les congés).
- Routes : `/api/v1/hr/staff-files`, `…/me`, `…/[id]`, `…/[id]/{contracts,credentials,documents}`,
  `…/[id]/photo`, `…/card-lookup`. Photo : `lib/photos.ts` ; carte : `lib/hr/staff-card.ts`.
- Tables : `staff_contracts`, `staff_credentials`, `staff_documents` ; cinq colonnes sur
  `staff_members`.
