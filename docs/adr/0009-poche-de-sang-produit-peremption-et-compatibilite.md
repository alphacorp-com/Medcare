# Une poche de sang porte son produit, son groupe et sa péremption, et le serveur refuse une transfusion incompatible

Une poche restait « disponible » sans limite de date, sans type de produit ni groupe propre, et rien ne comparait la poche au receveur. Décidé le 30/12/2026.

- **Étiquette** : chaque poche a un produit (sang total, concentré de globules rouges, plasma, plaquettes), un groupe ABO/Rhésus et une date de péremption. La date est obligatoire à la création ; groupe et date sont obligatoires pour libérer. L'étiquette est libre en quarantaine, puis seulement complétée.
- **Péremption** : une poche périmée ne peut être ni libérée, ni servie, ni transfusée ; seulement détruite.
- **Receveur** obligatoire pour transfuser, et son groupe est lu dans son dossier.
- **ABO** : refus sans dérogation. Globules : table classique. Sang total : même groupe. Plasma : table inverse. Plaquettes : pas de refus ABO.
- **Rhésus** : poche positive pour un receveur négatif refusée, sauf dérogation avec motif (plasma non concerné).
- **Épreuve de compatibilité** : pour le sang total et les globules, une épreuve « compatible » de cette poche pour ce receveur doit être enregistrée avant.
- **Urgence vitale, groupe inconnu** : seuls des globules O négatif, avec motif, sans attendre l'épreuve.
- Chaque refus et chaque transfusion (avec sa dérogation) sont inscrits au journal d'audit.

Les règles sont dans `lib/blood-bank/compatibility.ts`.

## Options écartées

- Séparer un don en plusieurs produits : modèle plus lourd, à faire si l'établissement pratique la séparation.
- Calculer la péremption sans la saisir : la date imprimée sur la poche fait foi ; une durée par produit est seulement proposée.
- Un simple avertissement à l'écran : une requête directe transfuserait encore une poche incompatible.

## Conséquences

- **Ces règles suivent la pratique transfusionnelle générale et n'ont pas été vérifiées contre les normes camerounaises : le responsable de la banque de sang doit les relire avant la mise en service**, ainsi que les durées proposées (`DEFAULT_SHELF_LIFE_DAYS`).
- **Une transfusion sans patient receveur n'est plus possible**, et un receveur sans groupe dans son dossier ne peut être transfusé qu'en urgence.
- Les poches déjà enregistrées deviennent « sang total », sans groupe ni péremption : il faut compléter leur étiquette avant de les utiliser.
- Le RMA 3 (V.6) ne change pas : il compte toujours des poches.
