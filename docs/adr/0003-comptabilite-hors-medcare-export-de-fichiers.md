# La comptabilité reste hors de MedCare, alimentée par export de fichiers

La logistique va jusqu'aux factures fournisseurs, aux paiements, aux dettes et à la valorisation du stock, mais MedCare ne tient pas la comptabilité : l'établissement utilise son logiciel SYSCOHADA (Sage 100, Odoo ou autre). MedCare produit des écritures exportées en fichiers paramétrables, seule forme qui fonctionne avec n'importe quel logiciel et hors ligne. Décidé le 21/12/2026.

## Options écartées

- Tenir la comptabilité dans MedCare : un module à part entière, qui doublerait le logiciel du comptable.
- Connecteurs API directs : un connecteur à maintenir par logiciel et par version, difficile avec un logiciel installé en local.

## Conséquences

- MedCare doit porter le paramétrage des comptes et des journaux.
- Une écriture exportée est marquée comme telle pour ne pas partir deux fois.
