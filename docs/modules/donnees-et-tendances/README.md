# Données et tendances

Ce module montre l'**évolution mensuelle** de l'activité de l'établissement et produit des
**exports anonymisés** au format CSV, à remettre à un partenaire (grossiste, bailleur, organisme
payeur) ou à analyser dans un tableur.

- **Utilisateurs** : direction, gestionnaire des données, responsable de la pharmacie.
- **Où** : menu **Données et tendances** (`/analytics`), onglets *Tendances* et *Exports*.
- **Permissions** : sous-module **`MODULE_ANALYTICS`** :
  - **lecture** : voir les tendances ;
  - **validation** : exporter un fichier ;
  - `MODULE_HIV` en plus pour voir les diagnostics VIH, hépatites et IST.

Les données restent à l'établissement : MedCare ne transmet aucun fichier à qui que ce soit.

---

## Écrans

### Tendances

Sur les 12 ou 24 derniers mois, mois en cours compris :

| Bloc | Ce qu'il montre |
|---|---|
| Séjours ouverts | Nombre de séjours par mois et par type |
| Montants facturés | Part des organismes, des gratuités et des patients ; brouillons et factures annulées exclus |
| Diagnostics les plus fréquents | Les 8 codes CIM-10 les plus enregistrés comme diagnostic principal |
| Articles les plus consommés | Les 8 articles les plus délivrés, administrés ou consommés ; pertes et transferts exclus |

Chaque graphique a un lien **Voir les chiffres**. Ces séries décrivent ce qui a été saisi : ce ne
sont pas des prévisions.

### Exports

Quatre jeux de données, deux niveaux de détail :

| Jeu de données | Contenu |
|---|---|
| Activité | Séjours : type, issue, service, durée |
| Morbidité | Diagnostics CIM-10 |
| Actes et recettes | Lignes facturées par nature d'acte, avec la part de chacun |
| Consommation des articles | Mouvements de stock par article |

| Niveau | Contenu | À qui le remettre |
|---|---|---|
| **Agrégé** | Comptages par mois, tranche d'âge et sexe. Les cases de moins de 5 patients sont masquées (`<5`). | Partageable |
| **Détaillé** | Une ligne par évènement, le patient remplacé par un pseudonyme | Un partenaire lié par un contrat de confidentialité uniquement |

L'écran affiche la signification de chaque colonne du fichier choisi.

---

## 👤 Procédures

### Exporter un fichier

1. Ouvrez **Données et tendances → Exports**.
2. Choisissez le jeu de données, le niveau et la période (mois entiers, 24 au plus).
3. Cliquez sur **Exporter en CSV**. Pour un export détaillé, confirmez l'avertissement.
4. Le fichier se télécharge. Un message indique le nombre de lignes et de cases masquées.

### Donner le droit à quelqu'un

Paramètres → Utilisateurs (ou Rôles) → ligne **Données et tendances** : cochez *Lecture* pour
les tendances, *Validation* pour les exports. N'accordez la validation qu'aux personnes habilitées
à remettre des données à l'extérieur.

---

## Règles

- **Ne sortent jamais** : nom, IPP, NSS, téléphone, adresse, date de naissance, jour exact, texte
  libre. La date devient un mois, la date de naissance une tranche d'âge.
- **Pseudonyme** : le même patient garde le même pseudonyme d'un fichier à l'autre, ce qui permet
  de relier un séjour, ses diagnostics et ses factures. Il ne permet pas de retrouver le patient.
- **VIH, hépatites, IST** : jamais dans un export détaillé ; dans un export agrégé seulement si
  vous avez le droit VIH.
- **Trace** : chaque export est inscrit au journal d'activité (Paramètres → Activité).
- **Limite** : 10 exports par heure et par personne.

## Limites connues

- Un export **détaillé** n'est pas anonyme : un diagnostic rare dans une petite localité peut
  désigner quelqu'un. Le contrat avec le destinataire reste indispensable.
- Pas de prévisions.
- Les recettes d'une vente directe à un client de passage sortent avec la tranche d'âge et le
  sexe `unknown` ; chaque vente compte pour un client.
- Les actes sortent par nature (consultation, examen…), pas acte par acte.
- Le mois en cours est incomplet.
- La qualité des chiffres dépend de la saisie : un diagnostic non codé n'apparaît pas.
- Pas d'export Excel ni d'envoi automatique : un fichier CSV à télécharger.

## 🛠️ Repères techniques

| Sujet | Fichier |
|---|---|
| Décision d'architecture | [ADR 0014](../../adr/0014-exports-anonymises-catalogue-fixe-deux-niveaux.md) |
| Colonnes exportables | `lib/analytics/catalog.ts` |
| Pseudonyme, tranches d'âge, codes sensibles, petites cases | `lib/analytics/anonymize.ts` |
| Construction des fichiers | `lib/analytics/datasets.ts` |
| Lecture en base | `lib/analytics/datasets-data.ts` |
| Séries mensuelles | `lib/analytics/series.ts` |
| Mois et périodes | `lib/analytics/period.ts` |
| Clé de pseudonymisation | `lib/analytics/pseudonym-key.ts` |
| Contrôle d'accès | `lib/analytics/route-auth.ts` |
| Routes | `POST /api/v1/analytics/exports`, `GET /api/v1/analytics/trends?months=12\|24` |
| Écran | `app/[locale]/(dashboard)/(guarded)/analytics/` |

Erreurs renvoyées : `invalid_dataset`, `invalid_level`, `invalid_period`, `period_too_long`,
`period_in_future`, `invalid_months`, `export_too_large` (413), `too_many_exports` (429),
`pseudonym_key_unreadable` (500).
