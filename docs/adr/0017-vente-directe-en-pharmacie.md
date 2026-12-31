# Une vente directe en pharmacie est une ordonnance « vente directe », avec ou sans patient

La pharmacie ne délivrait que sur une ordonnance saisie par un prescripteur de l'établissement. Un patient venu avec l'ordonnance d'un autre médecin, ou un passant qui achète du paracétamol, ne pouvait pas être servi dans MedCare : la vente se faisait hors du logiciel, donc hors de la caisse et du stock. Décidé le 31/12/2026, sur trois choix du demandeur : vente anonyme permise, tous les articles avec motif obligatoire, réutilisation de l'ordonnance.

- **Une vente directe est une ordonnance de type `direct_sale`**, créée déjà validée par la pharmacie (`POST /api/v1/pharmacy/direct-sales`). Elle suit ensuite le circuit existant sans une ligne de code en plus : facture, paiement à la caisse, délivrance refusée tant que la facture n'est pas payée, sortie du stock lot par lot (FEFO), annulation, remboursement.
- **Le stock ne sort qu'à la délivrance**, pas à la vente. La vente vérifie que le stock délivrable suffit ; la délivrance le vérifie de nouveau.
- **Avec ou sans patient.** Sans patient, la vente est anonyme : l'ordonnance, la facture et les lignes de délivrance n'ont pas de patient. La colonne `patient_id` devient facultative sur ces trois tables.
- **Deux contraintes en base** gardent cette exception étroite : une ordonnance sans patient est forcément une vente directe sans séjour ; une facture sans patient n'a ni séjour, ni couverture, ni accord préalable.
- **Motif obligatoire** : « ordonnance externe » (nom du prescripteur obligatoire, 150 caractères) ou « sans ordonnance ». Le motif, le vendeur et le caractère anonyme sont inscrits au journal d'audit (`pharmacy.direct_sale`). La décision de vendre reste celle du pharmacien.
- **Articles vendables** : actifs, avec un prix de vente supérieur à zéro et du stock délivrable. Jamais un vaccin (il sort par une vaccination, qui alimente le registre), un réactif ou une fourniture générale.
- **Le nom et le prix viennent de la base**, jamais du formulaire. Une ligne par article, quantités entières, 30 lignes au plus.
- **Même droit que la validation et la délivrance** d'une ordonnance : `MODULE_PHARMACY`, modification.
- **Si la facture ne peut pas être créée, la vente est annulée** (`billing_failed`) : ailleurs, une facturation qui échoue laisse passer le soin ; ici elle laisserait partir des articles impayés.
- **`prescriberId` est le vendeur.** L'écran affiche « Vente directe », le motif et « vendu par » ; l'ordonnance et la fiche de posologie ne s'impriment pas pour une vente directe.

## Ce que l'absence de patient change ailleurs

- **Tiers payant et gratuités** : aucune couverture ni programme de gratuité sur une facture anonyme ; le client paie tout.
- **Trop-perçu** : il se rembourse, mais ne se transfère pas vers une autre facture (toutes les ventes anonymes partagent « pas de patient » : le crédit de l'un irait à un autre).
- **Exports de données** : les recettes d'une vente anonyme sortent avec la tranche d'âge et le sexe `unknown`, chaque vente comptant pour un client.
- **RMA3** : une vente directe n'est pas une prescription de l'établissement ; elle est exclue du comptage fer / acide folique prescrit.
- **Tableau de bord, liste des factures, file de la pharmacie** : « Client de passage » à la place du nom.

## Options écartées

- Exiger un patient enregistré : recommandé par l'auteur (rien à changer dans la facturation), écarté par le demandeur pour ne pas obliger un passant à s'enregistrer.
- Un faux patient « Client de passage » : il fausserait les statistiques de patients et mêlerait les achats de personnes différentes.
- Des tables de vente séparées : il aurait fallu réécrire facturation, délivrance et annulation avec leurs protections contre la double facturation et la double sortie de stock.
- Une case « vente libre » par article : la pharmacie aurait dû cocher ses articles un par un avant de vendre ; et une ordonnance externe permet légitimement de vendre un article qui ne serait pas coché.
- Sortir le stock dès la vente : un client qui ne paie pas laisserait un stock faux.

## Conséquences

- **MedCare ne vérifie pas qu'un médicament exige une ordonnance.** Un antibiotique ou un stupéfiant se vend « sans ordonnance » si le pharmacien le décide ; seule la trace au journal le montre. Une liste de médicaments à prescription obligatoire reste à faire si l'établissement le demande.
- **Une vente anonyme n'a aucun lien avec une personne** : pas de pharmacovigilance possible, pas d'historique, pas de reçu nominatif.
- **Sans le module Facturation**, la vente n'est pas encaissée dans MedCare : elle se délivre directement et seul le stock en garde la trace.
- **Le stock n'est pas réservé** entre la vente et la délivrance : si deux ventes visent les dernières boîtes, la seconde délivrance est refusée et la vente payée doit être remboursée.
- **Migration** `20270103120000_pharmacy_direct_sale` : elle retire l'obligation `NOT NULL` de trois colonnes `patient_id`. Aucune ligne existante n'est modifiée, mais tout code extérieur qui lit ces tables doit désormais accepter un patient absent.
