# MedCare

Glossaire du domaine. Il fixe le vocabulaire, pas l'implémentation.

## Logistique et stock

**Article** :
Tout bien que l'établissement achète, stocke ou consomme : médicament, consommable, réactif, matériel, fourniture. Un bien n'existe qu'une fois au catalogue, quel que soit le service qui l'utilise.
_À éviter_ : produit, médicament (au sens de tout article)

**Logistique** :
Le domaine qui gère les articles, les dépôts, les mouvements de stock et les achats pour tout l'établissement. La Pharmacie est un utilisateur de ce stock, pas son propriétaire.
_À éviter_ : gestion commerciale, stock de la pharmacie

**Équipement** :
Matériel durable suivi unité par unité (numéro de série, affectation à un service, état). Une fois reçu, il n'est pas compté dans le stock.
_À éviter_ : matériel (seul), immobilisation

**Unité de stock** :
La plus petite unité utile dans laquelle un article est compté (pièce, comprimé, ml). Les quantités en stock sont toujours exprimées dans cette unité.

**Conditionnement** :
Regroupement sous lequel un article s'achète, avec son contenu en unités de stock (par exemple boîte = 100 pièces).
_À éviter_ : unité d'achat, emballage

**Magasin central** :
Le dépôt qui reçoit les livraisons et approvisionne les autres dépôts et les services.

**Dépôt suivi** :
Dépôt dont le stock reste compté après la sortie du magasin central (par exemple pharmacie, laboratoire, bloc). Ce qui y arrive est transféré, pas encore consommé.

**Consommation** :
Sortie définitive d'un article du stock de l'établissement pour son usage. Pour un dépôt suivi, elle a lieu quand le service utilise l'article ; pour les autres services, dès la sortie du magasin central.
_À éviter_ : sortie (qui désigne aussi un transfert ou une perte)

**Demande interne** :
Demande d'articles adressée par un service au magasinier, qui l'approuve puis la sert.
_À éviter_ : demande d'achat (qui vise un fournisseur), commande

**Déclaration de consommation** :
Relevé de ce qu'un service a utilisé dans son dépôt suivi. Le stock diminue, lots à péremption la plus proche d'abord. Le magasin central n'en fait pas : ses sorties passent par les demandes internes, les pertes et les ajustements.

**Inventaire** :
Comptage physique d'un dépôt suivi. L'ouvrir fige la liste de ses lots ; le valider (droit `validate`) ramène chaque lot compté à la quantité comptée, par un ajustement tracé. Un lot non compté n'est pas modifié. Un seul inventaire ouvert par dépôt.
_À éviter_ : ajustement (qui désigne une seule correction)

**Devis fournisseur** :
Offre de prix reçue d'un fournisseur, avant toute commande. Facultatif.
_À éviter_ : devis seul (ambigu avec un devis destiné au patient), pro forma

**Bon de commande** :
Engagement d'achat envoyé à un fournisseur.
_À éviter_ : commande (seul), demande interne

**Approbation** :
Accord donné à un bon de commande avant son envoi, par une personne qui en a le droit. Un bon approuvé ne se modifie plus : on l'annule et on en refait un.
_À éviter_ : validation (réservé aux ordonnances)

**Réception** :
Entrée d'articles en stock depuis l'extérieur de l'établissement. Elle a toujours une origine.
_À éviter_ : entrée (qui désigne aussi un transfert reçu)

**Origine d'une réception** :
D'où viennent les articles reçus : bon de commande, achat direct, don ou dotation. Sans bon de commande, un motif est exigé.

**Coût moyen pondéré** :
Coût d'une unité de stock d'un article, recalculé à chaque entrée avec prix en pondérant par le stock déjà détenu. Un don ou une dotation ne le modifie pas : ce qui arrive est valorisé au coût moyen du moment. Les sorties sont enregistrées à ce coût.
_À éviter_ : prix d'achat, dernier prix

**Rapprochement** :
Comparaison d'une facture fournisseur avec le bon de commande et ce qui a été reçu. Facturer moins que reçu est normal (le reste viendra) ; facturer plus, à un autre prix ou hors commande est un écart, que la validation exige de justifier.

**Facture fournisseur** :
Somme réclamée par un fournisseur, rapprochée du bon de commande et de la réception.
_À éviter_ : facture seule (désigne aussi la facture patient)

**Export comptable** :
Fichier d'écritures SYSCOHADA remis au logiciel comptable de l'établissement. MedCare ne tient pas la comptabilité. Un export prend toutes les factures validées et tous les paiements pas encore exportés ; chacun part dans un seul fichier, conservé tel que généré. Les comptes et journaux sont ceux du paramétrage comptable, confirmé par le comptable avant le premier export.

**Recette d'examen** :
Liste des articles (réactifs, tubes…) et des quantités qu'un examen de laboratoire consomme, avec le dépôt d'où ils sortent. À la validation du résultat, ces quantités sortent du stock ; si le dépôt n'en a pas assez, la validation passe quand même et le manque est signalé au magasinier.

**Registre d'équipements** :
Liste du matériel durable de l'établissement (lits, appareils, mobilier…) avec son acquisition, sa garantie et son affectation. Il prolonge le parc biomédical du RMA3. Ni la maintenance ni l'amortissement n'y sont tenus.

**Clé d'accès** :
Secret remis à un autre logiciel pour lire les données de l'établissement par l'API publique. Propre à un établissement, révocable, affichée une seule fois.

**Magasinier** :
La personne qui tient le magasin central. Rôle distinct du pharmacien.
_À éviter_ : économe, gestionnaire de stock
