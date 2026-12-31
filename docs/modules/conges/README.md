# Congés du personnel

Demandes de congé, avis du chef de service, décision, soldes annuels et calendrier des absences.
Les congés portent sur le **registre du personnel** : un agent sans compte utilisateur a aussi des
congés, saisis pour lui.

- **Utilisateurs** : tout le personnel (ses propres congés), chefs de service, direction, RH.
- **Menu** : **Congés** (`/leave`).
- **Permission** : aucune pour ses propres congés ; `MODULE_HR` pour le reste (voir plus bas).
  Le module **Planning** doit être actif pour l'établissement.

Voir l'[ADR 0020](../../adr/0020-conges-du-personnel-types-de-l-etablissement-avis-et-decision.md).

---

## Notions

| Notion | Valeurs |
|---|---|
| **Type de congé** | Défini par l'établissement : jours par an ou sans plafond, décompte, report, justificatif, confidentiel |
| **Décompte** | Jours calendaires (tous les jours) ou jours ouvrables (tous sauf le dimanche) |
| **État d'une demande** | En attente → Accordé ou Refusé ; Annulé |
| **Avis du chef de service** | Favorable ou Défavorable ; consultatif |
| **Solde** | Droits de l'année + reports − jours accordés − jours en attente |

## Qui peut quoi

| Droit | Permet |
|---|---|
| *(aucun)* | Voir ses soldes et ses demandes, demander un congé, retirer une demande en attente |
| Chef d'un service | Voir les demandes des agents de son service et donner son avis |
| `MODULE_HR` lecture | Voir toutes les demandes, le calendrier et les soldes |
| `MODULE_HR` création | Saisir une demande pour un agent (personnel sans compte) |
| `MODULE_HR` modification | Fixer le solde d'un agent, reporter les soldes |
| `MODULE_HR` validation | Accorder, refuser, annuler un congé |
| Administrateur | Tout, et gérer les types de congé |

Personne ne donne d'avis ni ne décide sur **son propre** congé, administrateur compris.

---

## 🛠️ Mise en service (administrateur)

1. **Paramètres → Personnel** : pour chaque agent, renseignez le **service** et, s'il a un compte,
   le **compte utilisateur**. Sans compte relié, l'agent ne peut pas demander lui-même.
2. **Planning → Services** : désignez le **responsable** de chaque service ; c'est lui qui donne
   son avis.
3. **Congés → Types de congé → Nouveau type** : partez d'un modèle (congé annuel, maladie,
   maternité, permission exceptionnelle, sans solde, formation) et fixez le **nombre de jours par
   an**. MedCare ne propose aucun chiffre : les droits dépendent de l'employeur et du statut.
4. **Paramètres → Personnel & Rôles** : accordez `Ressources humaines (congés)` à ceux qui
   suivent ou décident les congés.

## 👤 Procédures

### Demander un congé
**Congés → Mes congés → Demander un congé** : type, dates, motif facultatif. Le nombre de jours
décomptés s'affiche avant l'envoi. La demande est refusée si le solde ne suffit pas ou si elle
chevauche une autre demande. Tant qu'elle est en attente, **Retirer la demande** l'annule.

### Saisir un congé pour un agent
**Demandes → Saisir pour un agent** (droit *création*) : même formulaire, avec le choix de
l'agent. Sert pour le personnel sans compte et pour un congé maladie signalé par téléphone.

### Donner son avis (chef de service)
**Demandes** → ouvrir la demande → **Avis favorable** ou **Avis défavorable**, avec un
commentaire. L'avis s'affiche à celui qui décide ; il ne bloque pas la décision.

### Décider
**Demandes** → ouvrir la demande. La fiche montre l'**effectif sur la période** (collègues du
même cadre et du même service déjà en congé) et l'avis du chef.
- **Accorder** : les postes déjà planifiés de la période passent *Absent*, et l'agent ne peut
  plus être affecté ces jours-là. Cochez **Justificatif reçu** si le type en demande un.
- **Refuser** : un commentaire est obligatoire.
- **Annuler le congé** : pour un congé accordé (retour anticipé, saisie par erreur).

L'agent est notifié de la décision.

### Suivre les soldes
**Soldes** : jours restants et droits de chaque agent en poste, par type. Le crayon fixe le droit
d'un agent pour l'année (temps partiel, arrivée en cours d'année). **Reporter les soldes** copie
les jours non pris de l'année passée, dans la limite fixée par chaque type ; l'action peut être
relancée sans risque.

### Voir qui est absent
**Calendrier** : une ligne par agent absent dans le mois, congés accordés en vert, demandes en
attente en jaune.

## Règles

- Un type **confidentiel** (maladie, maternité) n'est visible que de l'agent et de ceux qui
  décident : les autres voient « Absence » et les dates. Le motif est toujours réservé aux mêmes.
- Une demande en attente **réserve ses jours** : ils sont retirés du reste affiché.
- Un congé à cheval sur deux années est décompté dans chacune.
- Un type n'est jamais supprimé : il se désactive.
- Toutes les actions sont inscrites au journal d'audit, sans le type ni le motif.

## Limites connues

- Les **jours fériés** ne sont pas connus : ils sont décomptés.
- Pas de demi-journée ; pas d'acquisition au prorata de la date d'embauche.
- Pas de pièce jointe à la demande : seule une case « justificatif reçu ». Le justificatif peut
  être joint au [dossier de l'agent](../dossier-du-personnel/README.md).
- Annuler un congé accordé ne rétablit pas les postes passés *Absent*.
- Un agent sans compte a des congés, mais toujours pas de postes au planning.
- Si une seule personne décide, son propre congé ne peut pas être enregistré.
- Le menu **Congés** s'affiche même si le module Planning n'est pas actif : la page l'indique.

## 🛠️ Repères techniques

- Règles : `lib/hr/leave.ts` (testées dans `leave.test.ts`) ; accès : `lib/hr/leave-access.ts` ;
  base : `lib/hr/leave-service.ts`.
- Routes : `/api/v1/hr/leave/{types,me,requests,balances,staff}`.
- Tables : `leave_types`, `leave_balances`, `leave_requests` ; `staff_members.department_id`.
