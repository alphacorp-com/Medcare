# Logistique : suivi d'implémentation

Une tâche terminée **et vérifiée** est cochée et barrée : `- [x] ~~tâche~~`.
Vocabulaire : [Glossaire](../glossaire/README.md). Décisions : [ADR 0001 à 0004](../adr/).

## Lot 0 : quantités décimales (aucune fonction nouvelle)

- [x] ~~Inventorier tout le code qui lit ou calcule une quantité de stock~~
- [x] ~~Tests de caractérisation des calculs de stock avant le changement~~
- [x] ~~Schéma Prisma et migration SQL : quantités de stock en décimal~~
- [x] ~~Adapter les lectures, calculs et réponses d'API~~
- [x] ~~Conserver la règle « entiers seulement » à la saisie, avec tests~~
- [x] ~~Vérifier types, lint, tests~~
- [x] ~~Essayer la migration sur une base de test, avec des données existantes~~
- [x] ~~Appliquer la migration sur les bases en service (après sauvegarde et accord)~~

Vérifié le 21/12/2026 : types, lint, 406 tests ; scénario du moteur de stock identique avant et après sur une base PostgreSQL jetable (PGlite) ; migration essayée sur des données existantes. Les écrans n'ont pas été essayés dans un navigateur.

## Lot 1 : socle

- [x] ~~Catalogue d'articles généralisé (au-delà du médicament)~~
  - [x] ~~Créer et modifier un article depuis la Logistique (sans prix de vente ni champs de santé)~~
  - [x] ~~Type d'article (médicament, consommable, réactif, fourniture) : colonne nullable, filtre et saisie ; migration `20261225090000_logistics_article_type` appliquée sur Neon (sauvegarde avant, totaux identiques)~~
- [x] ~~Champs de santé (antigène, RMA3, doses, flacon ouvert) hors du cœur de la Logistique : aucune route, aucun écran ni aucune requête de la Logistique ne les lit ni ne les écrit, verrouillé par un test (`health-boundary.test.ts`). Leurs colonnes restent dans la table d'articles partagée avec la Pharmacie ; la séparation physique est repoussée à l'extraction du module (ADR 0004)~~
- [x] ~~Unité de stock et conditionnements (table, API, écran)~~
- [x] ~~Magasin central et dépôts suivis (schéma, API, écran)~~
- [x] ~~Module sous licence `MODULE_LOGISTICS` (catalogue, contrôle de licence côté serveur, droits attribuables)~~
  - [x] ~~Ajouter le code du module dans la console de licences AlphaCorp~~ (à déployer)
  - [x] ~~Entrée de menu et page Logistique~~
- [x] ~~Rôle magasinier : réception, transfert, perte et inventaire depuis la Logistique, dépôt par défaut = magasin central (même code que la Pharmacie)~~
  - [x] ~~Profil « Magasinier » : modèle proposé dans Paramètres → Rôles (bouton « Modèle Magasinier » : nom et droits Logistique lire, créer, modifier, rien n'est enregistré avant la création du rôle). Le droit `validate` n'est pas accordé par défaut. Pas de rôle créé d'office : les rôles restent définis par l'établissement~~

Routes ajoutées : `/api/v1/logistics/depots`, `/api/v1/logistics/articles` (liste, création), `/articles/[id]` (modification), `/articles/[id]/movements` et `/articles/[id]/packagings`. Vérifiées par types, lint et tests ; contraintes essayées sur une base jetable. Vérifiées de bout en bout avec une vraie session sur une base jetable (licence, droits, cloisonnement par établissement), et l'écran piloté dans Edge. Les migrations des lots 0 et 1 ont été appliquées sur la base Neon actuelle le 21/12/2026, avec des totaux de stock identiques avant et après.

## Lot 2 : achats

- [x] ~~Prix par fournisseur : dernier prix connu par article et conditionnement, mis à jour par un devis accepté ou une commande approuvée, proposé (jamais imposé) dans le formulaire de commande~~
- [x] ~~Demande de prix (DP-AAAA-NNNN, plusieurs fournisseurs, impression), devis fournisseur (DV-AAAA-NNNN), comparaison des prix, acceptation = brouillon de commande, refus, refus d'un devis périmé~~
- [x] ~~Migration `20261222120000_logistics_quotes` appliquée sur Neon (sauvegarde `medcare_stock_avant_devis_20261222.json`, totaux identiques)~~
- [x] ~~Bon de commande (brouillon, approbation par le droit `validate`, annulation, clôture avec motif), numérotation BC-AAAA-NNNN, audit~~
- [x] ~~Réception avec origine (commande, achat direct, don, dotation), réception partielle, coût d'achat par unité de stock, blocage de la sur-réception~~
- [x] ~~Rapport des entrées sans bon de commande (filtre « Sans commande », motif affiché)~~
- [x] ~~Migration `20261222090000_logistics_purchasing` appliquée sur la base Neon (sauvegarde `medcare_stock_avant_achats_20261222.json`, totaux identiques)~~
- [x] ~~Écran Commandes / Réceptions exercé dans un navigateur (créer, approuver, livraison partielle, entrée sans commande, filtre « Sans commande »), sans erreur console ni HTTP~~
- [x] ~~Modification d'un brouillon depuis l'écran (les fournisseurs se créent dans Paramètres > Fournisseurs)~~
- [x] ~~Impression du bon de commande et du bon de réception (fenêtre dédiée, texte échappé, en-tête de l'établissement)~~

## Lot 3 : services

- [x] ~~Demandes internes : demander, approuver (droit `validate`, quantité accordée), refuser, annuler par l'auteur, servir (transfert FEFO vers un dépôt suivi, consommation vers un dépôt non suivi), tout ou rien, bon de sortie imprimable, numérotation DI-AAAA-NNNN, audit~~
- [x] ~~Déclaration de consommation (dépôt de service suivi, FEFO, mouvement « consommation » compté dans le rapport de stock), numérotation CO-AAAA-NNNN~~
- [x] ~~Inventaire par dépôt : ouverture (liste des lots), saisie des comptages, validation (droit `validate`) par ajustements tracés, abandon, un seul inventaire ouvert par dépôt, numérotation IV-AAAA-NNNN~~
- [x] ~~Écrans Demandes / Consommation / Inventaires exercés dans un navigateur (demande 40 → accordé 30 → servi 30, consommation 10, inventaire compté 18), stock final cohérent~~
- [x] ~~Migration `20261223090000_logistics_services` appliquée sur Neon (sauvegarde `medcare_stock_avant_services_20261223.json`, totaux identiques)~~
- [ ] Reste à faire plus tard : affecter les utilisateurs à un ou plusieurs dépôts (aujourd'hui tout demandeur peut choisir n'importe quel dépôt de service), saisie d'un lot trouvé en trop à l'inventaire, détail du stock disponible par ligne à l'écran « Servir »

## Lot 4 : finances

- [x] ~~Factures fournisseurs : saisie (TVA saisie par facture, total imprimé contrôlé), rapprochement avec le bon et les réceptions, écarts signalés ligne par ligne (hors commande, quantité au-delà du reçu non facturé, prix différent), validation par le droit `validate` avec motif obligatoire en cas d'écart, annulation tant qu'aucun règlement, numérotation FF-AAAA-NNNN, doublon de numéro fournisseur refusé~~
- [x] ~~Règlements (espèces, virement, chèque, mobile money), refus de sur-paiement, dettes par fournisseur avec échéances et retard (non échu, 1-30, 31-60, plus de 60 jours), numérotation PA-AAAA-NNNN~~
- [x] ~~Valorisation au coût moyen pondéré : coût moyen par article mis à jour à chaque entrée avec prix, don valorisé au coût moyen courant, sorties enregistrées au coût moyen du moment, valeur du stock à l'écran~~
- [x] ~~Écrans Factures / Dettes et valeur exercés dans un navigateur~~
- [x] ~~Migration `20261224090000_logistics_finances` appliquée sur Neon (sauvegarde `medcare_stock_avant_finances_20261224.json`, totaux identiques)~~
- [ ] Reste à faire plus tard : avoirs fournisseurs, frais annexes (transport) en ligne de facture, écart de prix de la facture non répercuté sur le coût moyen, valeur du stock à une date passée, valeur par dépôt, coût moyen des articles déjà en stock avant le premier achat avec prix (inconnu : ils ne sont pas valorisés tant qu'aucune entrée avec prix n'a eu lieu)

## Lot 5 : comptabilité

- [x] ~~Paramétrage des comptes et journaux (fournisseurs, TVA, achats par type d’article avec compte par défaut, caisse / banque / mobile money) : valeurs usuelles proposées, rien ne s’exporte tant que le comptable ne les a pas confirmées ; droit `validate`~~
- [x] ~~Export en CSV : générique (séparateur, décimale et date réglables), Sage 100, Odoo ; écritures d’achat des factures validées (charges ventilées, TVA, fournisseur avec échéance) et de règlement des paiements ; fichier conservé tel que généré et re-téléchargeable~~
- [x] ~~Sans double envoi : chaque facture et paiement part dans un seul fichier (lignes verrouillées puis marquées, deux exports simultanés ne se partagent pas les mêmes lignes) ; une facture exportée ne peut plus être annulée ; écriture non équilibrée refusée~~
- [x] ~~Migration `20261226090000_logistics_accounting` appliquée sur Neon (sauvegarde `medcare_stock_avant_comptabilite_20261226.json`, totaux identiques)~~
- [ ] Reste à faire plus tard : valider les fichiers Sage 100 et Odoo sur de vrais imports (les colonnes suivent la documentation d’import, non testées sur le logiciel), écritures de variation de stock (inventaire comptable), avoirs et annulation d’une facture déjà exportée par écriture d’extourne, export par période, écran testé dans un navigateur

## Lot 6 : ouverture

- [x] ~~Registre d'équipements élargi : la table du parc biomédical RMA3 reçoit catégorie, marque, modèle, acquisition (date, valeur), fournisseur, garantie, affectation à un dépôt ou service, notes ; écran et routes Logistique (le RMA3 ne compte que ses types, les autres équipements sont « autre ») ; équipement réformé conservé, jamais supprimé~~
- [x] ~~API publique en lecture seule : clés par établissement (affichées une fois, empreinte seule conservée, expiration, révocation), articles / fournisseurs / commandes / factures / stock, pagination par curseur, limitation de débit, description OpenAPI, [documentation](API-PUBLIQUE.md) et [ADR 0005](../adr/0005-api-publique-lecture-seule-cles-par-etablissement.md)~~
- [x] ~~Recettes d'examens du laboratoire : articles et quantités par examen, sortie du dépôt choisi (FEFO, type consommation) à la validation du résultat, jamais de retard de la validation (stock insuffisant = consommation non réalisée, signalée au magasinier), une seule fois par résultat, ignorée si la licence Logistique est inactive~~
- [x] ~~Écrans Équipements / Recettes / Accès API exercés dans un navigateur ; routes exercées par HTTP (droits, cloisonnement, validation)~~
- [x] ~~Migration `20261227090000_logistics_lot6` appliquée sur Neon (sauvegarde `medcare_stock_avant_lot6_20261227.json`, totaux identiques)~~
- [ ] Reste à faire plus tard : maintenance et amortissement des équipements, équipement créé depuis une réception, régularisation en un clic des consommations non réalisées, recettes de la radiologie, API en écriture, journal détaillé des appels, limitation de débit partagée entre instances

## À traiter à part (constaté, non corrigé)

- [x] ~~En-tête de l'application : sans nom ni adresse d'établissement, il affiche désormais des libellés neutres (« Établissement de santé », « Adresse non renseignée ») au lieu de ceux d'un hôpital précis~~
- [x] ~~Journal de stock : les mouvements ont des identifiants ordonnés dans le temps (UUID v7) qui départagent les lignes d'une même transaction ; l'affichage et le recalcul des soldes suivent le même ordre. Les mouvements antérieurs à ce correctif gardent leurs identifiants aléatoires : leur ordre à l'intérieur d'une même sortie peut encore s'afficher différemment, leurs soldes finaux sont justes~~

## Interface : navigation et aperçu

- [x] ~~Navigation par sections (Aperçu, Stock, Achats, Finances, Équipements et réglages) ; onglets Comptabilité et Accès API masqués sans le droit `validate` (affichage seulement, les routes vérifient)~~
- [x] ~~Menu latéral : les cinq sections remplacent « Dépôts » et « Articles », la section reste active sur tous ses onglets ; la barre de sections de la page ne s’affiche plus que sur mobile ou menu réduit. Sections et libellés ont une source unique (`lib/logistics/navigation.ts`, `common.nav_logistics_*`)~~
- [x] ~~Onglet Aperçu : lots périmés ou proches de l'être, articles sous le seuil, factures échues, consommations non réalisées, commandes à réceptionner, demandes à servir ; boîte « À valider » réservée au droit `validate` ; chaque carte ouvre la liste concernée~~
- [x] ~~Vérifié dans un navigateur (administrateur, magasinier sans `validate`, mobile 390 px) et par l'API~~
- [x] ~~Bon de commande proposé : dans le formulaire de commande, un bouton ajoute les articles du fournisseur sous leur seuil (quantité pour revenir à deux fois le seuil, moins ce qui est déjà commandé) ; simple suggestion, modifiable avant l’enregistrement. Vérifié par l’API et dans un navigateur~~
- [x] ~~Codes-barres : plusieurs codes par article (unité, boîte, carton, changement de fabricant), GTIN ramené à 14 chiffres pour qu’EAN/UPC et DataMatrix se répondent ; lecture GS1 (lot, péremption, série), EAN/UPC et codes internes ; scan en réception sans commande (lot et péremption remplis), en réception sur commande (ligne visée, plafond respecté) et en commande ; code inconnu appris sur place (droit `update`) ; recherche d’article par scan ; test du lecteur (séparateurs GS1, disposition du clavier) ; caméra via BarcodeDetector ; code interne et planche d’étiquettes Code 128. Migration `20261228090000_logistics_barcodes`~~
- [x] ~~Migration `20261228090000_logistics_barcodes` appliquée sur Neon (sauvegarde `medcare_stock_avant_codes_barres_20261224.json`, totaux identiques, table vide créée avec ses index et contraintes)~~
- [ ] Reste à faire plus tard : pastilles de statut homogènes entre onglets, passage au clavier/contrastes (accessibilité) non audité, listes très longues non testées
