# Les congés se demandent sur le registre du personnel, avec des types fixés par l'établissement, un avis consultatif et une décision

MedCare n'avait ni demande de congé, ni validation, ni solde : « Déclarer une absence » marquait seulement des postes déjà planifiés. Décidé le 31/12/2026, comme premier lot du volet RH (les lots « dossier du personnel » et « temps de travail » restent à faire).

- **Le congé appartient à une ligne du registre du personnel** (`StaffMember`), pas à un compte : un chauffeur ou un gardien sans compte a des congés, saisis pour lui. Un compte relié à sa ligne (`tenantUserId`) permet à l'agent de demander lui-même.
- **Le registre gagne un service** (`department_id`, facultatif) : il désigne le chef qui donne son avis et l'équipe dont on compte l'effectif.
- **Aucun droit à congé n'est écrit dans le code.** Les types (`LeaveType`) sont créés par l'administrateur : jours par an (ou sans plafond), décompte en jours calendaires ou ouvrables (tous sauf le dimanche), report maximal, justificatif demandé, caractère confidentiel. Les droits diffèrent entre le Code du travail et le statut de la fonction publique, et n'ont pas été vérifiés.
- **Quatre états** : en attente → accordé ou refusé ; annulé. Un refus est toujours motivé.
- **L'avis du chef de service est consultatif** : il s'affiche à celui qui décide, mais ne bloque rien. Un service sans chef, ou un chef absent, n'arrête pas les demandes.
- **Personne ne décide de son propre congé**, ni ne donne d'avis dessus, administrateur compris. L'agent peut seulement retirer sa demande tant qu'elle est en attente ; un congé accordé ne s'annule que par quelqu'un qui décide.
- **Les jours pris ne sont jamais stockés** : ils sont recomptés à partir des demandes. `LeaveBalance` ne garde que ce qui ne se déduit pas : un droit personnel pour une année et les jours reportés. Sans ligne, le droit annuel du type s'applique.
- **Une demande en attente réserve ses jours** : le reste affiché les retire déjà. Le solde est vérifié à la demande, puis de nouveau à l'accord.
- **Un congé à cheval sur deux années** est décompté dans chacune pour sa part.
- **Deux demandes actives d'un même agent ne se chevauchent pas.** Demande et décision verrouillent la ligne de l'agent (`SELECT … FOR UPDATE`) : deux envois simultanés ne peuvent pas dépasser le solde.
- **Le planning suit** : à l'accord, les postes déjà planifiés de la période passent *Absent* ; ensuite, affecter un poste à un agent en congé accordé est refusé (`on_leave`), sans confirmation forcée possible.
- **Effectif** : la fiche d'une demande montre combien de collègues du même cadre, dans le même service, sont déjà en congé accordé sur la période.

## Qui voit et fait quoi

| | Ses congés | Ceux de son service (chef) | Tous |
|---|---|---|---|
| Tout agent relié | voir, demander, retirer | | |
| Chef de service (`Department.headId`) | | voir, donner un avis | |
| `MODULE_HR` lecture | | | voir les demandes et les soldes |
| `MODULE_HR` création | | | saisir une demande pour un agent |
| `MODULE_HR` modification | | | fixer un solde, reporter les soldes |
| `MODULE_HR` validation | | | accorder, refuser, annuler |
| Administrateur | | | tout cela, et gérer les types |

- `MODULE_HR` est un sous-module de `MODULE_PLANNING` (`lib/sub-modules.ts`) : pas de licence propre. Demander son congé ne demande aucun droit, seulement que le Planning soit actif pour l'établissement.
- **Confidentialité** : le motif d'une demande, et le type lui-même quand il est confidentiel (maladie, maternité), ne sont envoyés qu'à l'agent et à ceux qui décident. Le chef de service et le simple lecteur reçoivent « Absence » et les dates. Le retrait se fait sur le serveur (`toLeaveDTO`). Le tableau des soldes ne liste un type confidentiel qu'à ceux qui décident. Le journal d'audit et les notifications ne portent ni le type ni le motif.
- Une demande que l'on n'a pas le droit de voir répond 404, comme une demande qui n'existe pas.

## Options écartées

- Rattacher le congé au compte utilisateur, comme le planning : le personnel sans compte n'aurait pas de congé.
- Des droits légaux préremplis : faux pour une partie du personnel de presque chaque établissement, et non vérifiés.
- Un avis du chef obligatoire avant la décision : bloque les demandes des services sans chef.
- Un compteur de jours pris stocké : il finit par diverger des demandes après une annulation ou une correction.
- Laisser forcer l'affectation d'un agent en congé : le planning et les congés se contrediraient sans trace.
- Des pièces jointes au congé : le dossier du personnel n'a pas encore de stockage de documents (lot 2). Seule une case « justificatif reçu » existe.

## Conséquences

- **Les jours fériés ne sont pas connus** : ils sont décomptés comme des jours ordinaires.
- **Pas de demi-journée, pas d'acquisition au prorata** de la date d'embauche : le droit d'un agent arrivé en cours d'année se corrige à la main.
- **Un établissement dont une seule personne décide** ne peut pas enregistrer le congé de cette personne : il faut un second décideur.
- **Annuler un congé accordé ne rétablit pas les postes** passés *Absent* : ils se replanifient à la main.
- **Le planning reste rattaché aux comptes** : un agent sans compte a des congés mais toujours pas de postes. Ce défaut est antérieur et non corrigé ici.
- **Le report des soldes est une action manuelle**, à lancer une fois l'année terminée.
- Migration `20270105090000_staff_leave` : trois tables, trois types énumérés, une colonne facultative sur `staff_members`. Aucune ligne existante n'est modifiée.
