# Le temps de travail est compté depuis le planning, par semaines entières, avec les règles de l'établissement

Le planning disait qui travaille quand, mais rien n'en tirait les heures faites, les heures de nuit ou de week-end, les heures supplémentaires ni ce qu'il faut transmettre à la paie. Décidé le 31/12/2026, comme troisième et dernier lot du volet RH (après les congés, ADR 0020, et le dossier du personnel, ADR 0021).

- **Pas de pointage** : les heures sont celles des postes du planning. Un poste *Absent* ou *Remplacé* ne compte pas (le remplaçant a son propre poste) ; *Repos* ne compte pas ; une *Astreinte* se compte en jours, pas en heures.
- **Rien n'est stocké** : les heures sont recomptées à chaque affichage. Corriger le planning corrige les chiffres.
- **Aucune valeur légale dans le code.** L'administrateur fixe les heures par semaine, la plage de nuit, les jours de week-end (dimanche, ou samedi et dimanche), le début du compteur et les jours fériés. Rien n'est compté avant. La durée légale et la définition du travail de nuit n'ont pas été vérifiées.
- **Un agent peut avoir son propre temps hebdomadaire** (temps partiel), porté par sa ligne du registre du personnel.
- **Semaines du lundi au dimanche.** Les heures au-delà du temps hebdomadaire sont des heures supplémentaires. Une semaine courte ne doit rien et ne compense pas une autre.
- **Un mois est fait des semaines entières qui s'y terminent** : une semaine n'est jamais coupée entre deux paies, et appartient à un seul mois.
- **Un poste de nuit est coupé à minuit** : chaque partie prend la nature de son jour (week-end, férié).
- **Compteur d'heures** : heures supplémentaires cumulées depuis le début du compteur, moins les récupérations et les heures payées, plus les corrections signées. Une récupération ou un paiement ne peut pas dépasser le compteur. Une correction est toujours motivée.
- **Un mouvement s'annule, il ne se supprime pas** : il reste listé, barré.
- **Export pour la paie** : un fichier CSV par mois, une ligne par agent (heures, nuit, week-end, fériés, heures supplémentaires, astreintes, postes non assurés, jours de congé, récupérations, heures payées, compteur). MedCare ne calcule aucun montant.

## Qui voit et fait quoi

| | Ses heures | Celles de tous |
|---|---|---|
| Tout compte | lire son mois et son compteur | |
| `MODULE_HR` lecture | | lire, exporter pour la paie |
| `MODULE_HR` modification | | enregistrer ou annuler un mouvement, fixer un temps hebdomadaire (jamais le sien) |
| Administrateur | | fixer les règles et les jours fériés |

- Aucun droit nouveau. Le chef de service n'a pas d'accès particulier.
- Personne ne touche à son propre compteur ni à son propre temps hebdomadaire.
- Un compteur qu'on n'a pas le droit de voir répond 404.
- Chaque export, chaque mouvement et chaque changement de règle est inscrit au journal d'audit ; un changement de règle y garde l'avant et l'après. Les remarques n'y figurent pas.
- Le fichier d'export neutralise les cellules qu'un tableur lirait comme une formule.

## Options écartées

- Un pointage (badge, biométrie) : du matériel, et une seconde vérité à rapprocher du planning.
- Stocker les heures de chaque semaine : elles divergeraient du planning à la première correction.
- Compter au mois civil avec une durée mensuelle moyenne : les heures supplémentaires dépendraient du nombre de jours du mois.
- Des valeurs par défaut (40 heures, nuit de 22 h à 6 h) : présentées comme la loi alors qu'elles n'ont pas été vérifiées.
- Calculer les majorations et les montants : c'est le travail du logiciel de paie, et les taux dépendent du statut.
- Clôturer les mois : utile, mais c'est un circuit de validation à part entière.

## Conséquences

- **Les chiffres valent ce que vaut le planning** : un poste fait mais non saisi n'est pas compté, un poste saisi mais non fait l'est tant qu'il n'est pas marqué *Absent*.
- **Les horaires des postes sont fixes** (matin 7 h–15 h, après-midi 15 h–23 h, nuit 23 h–7 h) : un dépassement d'horaire ne se saisit que par une correction du compteur.
- **Modifier les règles ou un temps hebdomadaire recalcule tout depuis le début du compteur**, mois déjà transmis à la paie compris : les règles ne sont pas datées.
- **Un mois n'est pas clôturé** : un planning corrigé après l'export change les chiffres ; l'export est daté dans le journal.
- **Un agent sans compte n'a pas d'heures**, puisque le planning est tenu par compte.
- **Les congés ne tiennent toujours pas compte des jours fériés** (ADR 0020) : la liste saisie ici ne sert qu'au temps de travail.
- Le compteur relit tous les postes depuis son début à chaque affichage : à surveiller au-delà de quelques années sans nouveau départ.
- Migration `20270119090000_working_time` : trois tables, deux types énumérés, une colonne facultative sur `staff_members`. Aucune ligne existante n'est modifiée.
