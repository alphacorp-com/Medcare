# Le type de RMA est choisi par établissement et daté, et bloque l'envoi DHIS2 s'il n'est pas produit

Le MINSANTE distingue trois rapports mensuels (Guide national de revue de la qualité des données, mars 2017, p. 10) : RMA 1 (hôpitaux généraux, centraux, régionaux et assimilés), RMA 2 (hôpitaux de district, CMA et assimilés), RMA 3 (CSI et assimilés). MedCare ne produit que le RMA 3. Décidé le 30/12/2026.

- L'administrateur choisit la catégorie ; MedCare **propose** le RMA, modifiable (le district décide). La répartition de 2017 reste à confirmer : les formulaires auraient été révisés en 2024.
- Chaque choix porte un mois d'effet et s'ajoute à l'historique (`rma_assignments`), sans jamais modifier une ligne. Un choix qui changerait le formulaire d'un mois validé est refusé (409).
- Sans choix, ou pour un RMA non produit, l'envoi, la simulation et l'export de fichier DHIS2 sont refusés côté serveur. Le rapport Word reste possible, avec un avertissement à l'écran.

## Options écartées

- Réutiliser `Tenant.type` : il vaut toujours « hospital » et ne correspond pas aux catégories du MINSANTE.
- Un simple réglage (`TenantSetting`) : une seule valeur, donc ni date d'effet ni historique.
- Supposer le RMA 3 en l'absence de choix : c'est l'erreur à éviter. Un envoi retardé se rattrape, des chiffres transmis dans le mauvais jeu de données beaucoup moins.

## Conséquences

- **À la mise à jour, l'envoi DHIS2 d'un établissement existant s'arrête jusqu'à ce que son RMA soit choisi.**
- Ajouter un formulaire : l'implémenter, puis l'ajouter à `AVAILABLE_RMA_TYPES` (`lib/rma/facility.ts`).
