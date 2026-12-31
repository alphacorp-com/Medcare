# Temps de travail

Heures faites, heures de nuit, de week-end et de jour férié, heures supplémentaires et compteur
d'heures de chaque agent, comptés à partir du **planning**, avec un export pour la paie.

- **Utilisateurs** : tout le personnel (ses propres heures), direction, RH.
- **Menu** : **Temps de travail** (`/working-time`).
- **Permission** : aucune pour ses heures ; `MODULE_HR` pour l'équipe ; administrateur pour les
  règles. Le module **Planning** doit être actif.

Voir l'[ADR 0022](../../adr/0022-temps-de-travail-compte-depuis-le-planning-par-semaines-entieres.md).

---

## Comment les heures sont comptées

| Poste du planning | Compte pour |
|---|---|
| Matin, Après-midi, Nuit | Ses heures (8 h chacun) |
| Astreinte | Un jour d'astreinte, pas des heures |
| Repos | Rien |
| Poste *Absent* | Un « poste non assuré », pas d'heures |
| Poste *Remplacé* | Rien pour l'agent remplacé ; le remplaçant a son propre poste |
| Poste à venir | Rien tant que sa date n'est pas passée |

- La **semaine** va du lundi au dimanche. Les heures au-delà du temps hebdomadaire sont des
  **heures supplémentaires**. Une semaine courte ne compense pas une autre.
- Un **mois** est fait des semaines entières qui s'y terminent : les dates couvertes sont
  affichées à côté du mois.
- Un poste de **nuit** est coupé à minuit : la partie du lendemain prend la nature de ce jour.
- Le **compteur d'heures** cumule les heures supplémentaires depuis son début, moins les
  récupérations et les heures payées, plus les corrections.

## 🛠️ Mise en service (administrateur)

**Temps de travail → Règles et jours fériés** :
1. **Heures de travail par semaine**, **début et fin de la nuit**, **jours de week-end**.
   MedCare ne propose aucune valeur : elles dépendent de l'employeur et du statut du personnel.
2. **Début du compteur d'heures** : le compteur démarre le lundi de la semaine choisie.
3. **Jours fériés** : à saisir chaque année.

Rien n'est compté tant que les règles ne sont pas enregistrées.

## 👤 Procédures

### Voir ses heures
**Mes heures** : le mois, semaine par semaine, et le compteur avec ses mouvements.

### Suivre l'équipe (droit *lecture*)
**Équipe** : une ligne par agent pour le mois. Cliquer sur un agent ouvre son détail.

### Enregistrer une récupération ou un paiement (droit *modification*)
Détail de l'agent → **Ajouter un mouvement** :
- **Récupération** : repos pris en contrepartie ; retire les heures du compteur.
- **Heures payées** : heures supplémentaires payées ; retire les heures du compteur.
- **Correction** : ajoute ou retire des heures (dépassement d'horaire, erreur) ; motif obligatoire.

Une récupération ou un paiement ne peut pas dépasser le compteur. **Annuler** garde le mouvement
listé, barré. Personne ne modifie son propre compteur.

### Temps partiel
Détail de l'agent → **Temps hebdomadaire** : les heures par semaine de cet agent. Vide : celles
de l'établissement. L'agent doit être relié au registre du personnel.

### Transmettre à la paie
**Équipe → Export pour la paie (CSV)** : une ligne par agent pour le mois affiché. Le fichier
donne des heures et des jours, aucun montant.

## Limites connues

- Pas de pointage : un poste fait mais non saisi n'est pas compté ; un poste non fait doit être
  marqué *Absent*.
- Les horaires des postes sont fixes : un dépassement se saisit par une **correction**.
- Modifier les règles ou un temps hebdomadaire **recalcule tout** depuis le début du compteur.
- Rien n'est affiché pour les semaines antérieures au début du compteur.
- Pas de clôture de mois : corriger le planning après un export change les chiffres.
- Un agent sans compte utilisateur n'a pas d'heures.
- Aucune majoration ni montant n'est calculé.
- Les jours fériés saisis ici ne changent pas le décompte des congés.

## 🛠️ Repères techniques

- Règles : `lib/hr/working-time.ts` (testées dans `working-time.test.ts`) ; base :
  `lib/hr/working-time-service.ts`.
- Routes : `/api/v1/hr/working-time/{settings,holidays,me,team,users,adjustments,export}`.
- Tables : `work_time_settings`, `public_holidays`, `time_adjustments` ;
  `staff_members.weekly_minutes`.
