# Décisions d'architecture (ADR)

Une décision par fichier : ce qui a été décidé, les options écartées et les conséquences. Une
décision ne se réécrit pas : si elle change, une nouvelle décision la remplace et le dit.

On en écrit une quand le choix est difficile à défaire, surprenant sans son contexte, et issu d'un
vrai arbitrage. Le numéro suit le dernier de la liste.

| N° | Décision |
|---|---|
| [0001](0001-stock-unique-pour-tout-l-etablissement.md) | Un seul stock pour tout l'établissement |
| [0002](0002-quantites-decimales-en-base.md) | Quantités décimales en base, entières à la saisie |
| [0003](0003-comptabilite-hors-medcare-export-de-fichiers.md) | La comptabilité reste hors de MedCare, alimentée par export de fichiers |
| [0004](0004-logistique-module-a-frontiere-stricte.md) | La Logistique est un module sous licence, à frontière stricte, avec une API |
| [0005](0005-api-publique-lecture-seule-cles-par-etablissement.md) | L'API publique est en lecture seule, authentifiée par des clés propres à l'établissement |
| [0006](0006-type-de-rma-choisi-par-etablissement.md) | Le type de RMA est choisi par établissement et daté, et bloque l'envoi DHIS2 s'il n'est pas produit |
| [0007](0007-stock-de-la-pharmacie-reduit-avec-la-logistique.md) | Avec la Logistique, la Pharmacie ne garde du stock que la consultation, les prix et réglages de santé, et les pertes |
| [0008](0008-notes-confidentielles-lues-par-l-auteur-et-les-roles-autorises.md) | Une note confidentielle est lue par son auteur et par les rôles qui en ont reçu le droit, pas par l'administrateur |
| [0009](0009-poche-de-sang-produit-peremption-et-compatibilite.md) | Une poche de sang porte son produit, son groupe et sa péremption, et le serveur refuse une transfusion incompatible |
| [0010](0010-releve-des-doses-administrees.md) | Chaque dose donnée, refusée ou non donnée est relevée sur la ligne prescrite, sans modification possible |
| [0011](0011-pieces-jointes-au-dossier-conservees-en-base.md) | Les pièces jointes au dossier sont conservées dans la base de données et servies par une seule route contrôlée |
| [0012](0012-fiches-de-specialite-definies-par-l-etablissement.md) | L'établissement définit ses fiches de spécialité, et une fiche remplie garde la copie de son modèle |
| [0013](0013-references-et-ambulances.md) | Une référence est attachée au séjour ; l'ambulance a son registre et son carnet de courses |
| [0014](0014-exports-anonymises-catalogue-fixe-deux-niveaux.md) | Les données sortent par un catalogue fixe d'exports, agrégés ou pseudonymisés |
| [0015](0015-carte-patient-qr-code-ipp-seul.md) | La carte patient porte un QR code qui ne contient que l'IPP, et n'ouvre aucun droit |
| [0016](0016-examens-externes-prescripteur-exterieur.md) | Un examen externe est une demande sans séjour qui porte le nom du prescripteur extérieur |
| [0017](0017-vente-directe-en-pharmacie.md) | Une vente directe en pharmacie est une ordonnance « vente directe », avec ou sans patient |
| [0018](0018-lit-a-nettoyer-apres-le-depart-du-patient.md) | Un lit que le patient quitte passe « à nettoyer » avant de redevenir disponible |
| [0019](0019-triage-suggere-plancher-news2-partiel.md) | Le triage suggéré est un plancher calculé sur un score NEWS2 partiel, jamais appliqué seul |
| [0020](0020-conges-du-personnel-types-de-l-etablissement-avis-et-decision.md) | Les congés se demandent sur le registre du personnel, avec des types fixés par l'établissement, un avis consultatif et une décision |
| [0021](0021-dossier-du-personnel-lisible-par-l-agent-tenu-par-les-rh.md) | Le dossier du personnel est lisible par l'agent, tenu par les RH, et ses titres se vérifient sur l'original |
| [0022](0022-temps-de-travail-compte-depuis-le-planning-par-semaines-entieres.md) | Le temps de travail est compté depuis le planning, par semaines entières, avec les règles de l'établissement |
| [0023](0023-photo-d-identite-en-base-et-carte-du-personnel-a-qr-code.md) | Une photo d'identité par personne, conservée en base, et une carte du personnel à QR code |
| [0024](0024-rapport-hebdomadaire-interne-sur-les-tableaux-du-rma.md) | Le rapport hebdomadaire est un document interne, calculé sur les tableaux du RMA, jamais envoyé à DHIS2 |
| [0025](0025-fiche-hebdomadaire-de-surveillance-sur-les-rubriques-parametrables.md) | La fiche hebdomadaire de surveillance (MAPE) réutilise les rubriques paramétrables, avec une liste à valider par le district |
