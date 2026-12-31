# Les données sortent par un catalogue fixe d'exports, agrégés ou pseudonymisés

Pour répondre à une question hors des rapports existants, ou remettre des chiffres à un partenaire (grossiste, bailleur, organisme payeur), il fallait interroger la base en SQL, et rien ne retirait les noms. Décidé le 31/12/2026.

- **L'établissement reste seul détenteur de ses données.** MedCare produit le fichier ; c'est l'établissement qui décide de le remettre. Rien n'est envoyé à AlphaCorp ni à un tiers par l'application.
- **Catalogue fixe** de quatre jeux de données : activité (séjours), morbidité (diagnostics CIM-10), actes et recettes (lignes facturées), consommation des articles (mouvements de stock). Chaque colonne qui peut sortir est écrite dans `lib/analytics/catalog.ts`.
- **Deux niveaux** :
  - *agrégé* : des comptages par mois, tranche d'âge et sexe ; une case qui décrit moins de 5 patients distincts perd son nombre et ses montants ;
  - *détaillé* : une ligne par évènement, le patient et le séjour remplacés par un pseudonyme. C'est une **pseudonymisation, pas une anonymisation** : réservé à un partenaire lié par un contrat.
- **Jamais dans un fichier** : nom, IPP, NSS, téléphone, adresse, date de naissance, jour exact d'un évènement, texte libre (motif, note, libellé de ligne de facture). Ces champs ne sont pas même lus en base.
- **Mois entiers** seulement, dans le fuseau de l'établissement, 24 mois au plus : deux exports qui se recoupent contiennent les mêmes cases, donc leur différence n'apprend rien.
- **Pseudonyme** : HMAC-SHA256 de l'identifiant avec une clé de 256 bits propre à l'établissement, créée au premier export détaillé et conservée chiffrée dans ses paramètres. La clé est stable : un patient garde son pseudonyme d'un export au suivant et d'un jeu de données à l'autre.
- **VIH, hépatites, IST** : jamais dans un export détaillé ; dans un export agrégé seulement pour un titulaire de `MODULE_HIV`. Les codes CIM-10 concernés sont dans `lib/analytics/anonymize.ts`.
- **Droit dédié** : sous-module `MODULE_ANALYTICS` (parent : Patients). *Lecture* pour les tendances, *validation* pour exporter.
- **Trace** : chaque export est inscrit au journal d'audit avant l'envoi du fichier (auteur, jeu, niveau, période, lignes, cases masquées). 10 exports par heure et par personne.
- **Tendances** : séries mensuelles sur 12 ou 24 mois, affichées à l'écran. Elles décrivent le passé ; aucune prévision n'est calculée.

## Options écartées

- Un requêteur libre (choix des tables et des colonnes, ou SQL) : chaque requête devrait rejouer les droits et l'anonymisation ; une colonne identifiante sortirait par oubli.
- Un pseudonyme tiré au hasard à chaque export : plus sûr, mais on ne pourrait plus relier un séjour à ses diagnostics et à ses factures, ni suivre un patient d'un mois à l'autre.
- Laisser sortir le libellé des lignes de facture : il peut nommer un test VIH.
- Seuil sur le nombre d'évènements plutôt que de patients : six lignes de facture d'une seule personne auraient passé le seuil.
- Des prévisions dès la première version : écartées par le demandeur ; à reprendre quand les séries réelles existeront.

## Conséquences

- **Un export détaillé peut encore désigner quelqu'un** (diagnostic rare, petit service, petite localité). L'écran le dit et demande confirmation ; la protection juridique repose sur le contrat avec le destinataire, que MedCare ne gère pas.
- **La liste des codes CIM-10 sensibles est une lecture de l'auteur**, à faire valider par un clinicien. Ajouter un code masque davantage ; en retirer un expose.
- **La clé de pseudonymisation est chiffrée avec le secret du serveur** (`NEXTAUTH_SECRET`). Si ce secret change, l'export détaillé échoue avec `pseudonym_key_unreadable` plutôt que de créer une nouvelle clé en silence. Il n'existe pas encore d'écran pour renouveler la clé.
- Les actes ne sortent que par **nature** (consultation, examen…), pas par acte : le détail par code tarifaire reste à faire, avec un contrôle des actes sensibles.
- Au-delà de 200 000 lignes sur la période, l'export est refusé (`export_too_large`) plutôt que tronqué.
- La limite de 10 exports par heure vit dans la mémoire du processus, comme les autres limites de débit.
- La conformité à la loi camerounaise sur les données personnelles (finalité, consentement, déclaration) **n'a pas été vérifiée** et relève de l'établissement et de son conseil.
