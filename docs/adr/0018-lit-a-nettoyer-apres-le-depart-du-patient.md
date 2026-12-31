# Un lit que le patient quitte passe « à nettoyer » avant de redevenir disponible

À la sortie ou au transfert d'un patient, son lit redevenait disponible à l'instant, donc proposable à l'admission suivante sans avoir été nettoyé. Le seul état d'attente était « maintenance », réglé à la main par l'administrateur dans les Paramètres. Décidé le 31/12/2026, après la question du demandeur : « maintenance peut-il aussi vouloir dire nettoyage ? »

- **Un cinquième état de lit, `cleaning`**, distinct de `maintenance`. Un lit à nettoyer n'est proposé à aucune hospitalisation ni à aucun transfert : ces écrans et leurs routes n'acceptent que `available`.
- **Automatique quand le patient quitte un lit qu'il a occupé** : sortie, transfert, décès, changement de lit, passage au lit d'hospitalisation (`vacatedBedData`, `lib/admissions/bed-cleaning.ts`).
- **Pas pour un lit seulement réservé** (caution jamais payée, hospitalisation annulée) : personne n'y a dormi, il redevient disponible directement.
- **« Lit prêt »** sur la page Sorties (`POST /api/v1/beds/:id/cleaned`) : droit `MODULE_ADMISSION` en modification, c'est-à-dire l'équipe du service, pas l'administrateur. La route ne fait que `cleaning → available` ; elle ne peut ni libérer un lit occupé ni lever une maintenance.
- **L'état est vérifié dans l'écriture même** (`updateMany … where status = 'cleaning'`) : deux clics simultanés, ou une admission concurrente, ne passent pas tous les deux.
- **`cleaning_since`** garde l'heure du départ du patient ; la durée d'attente est inscrite au journal d'audit (`bed.cleaned`, `waitedMinutes`).
- L'administrateur peut toujours mettre un lit « à nettoyer » ou le remettre disponible à la main dans les Paramètres.

## Options écartées

- Réutiliser « maintenance » avec un motif « nettoyage » : pas de nouvel état, mais l'équipe du service aurait eu besoin des Paramètres, on ne distinguerait plus un lit sale d'un lit en panne, et le délai de remise en service ne serait pas mesurable.
- Une table d'historique des nettoyages : utile pour des statistiques, mais aucun écran ne les demande aujourd'hui ; le journal d'audit garde la durée.
- Un droit dédié « entretien » : le personnel de nettoyage n'a en général pas de compte ; c'est l'infirmier du service qui déclare le lit prêt.

## Conséquences

- **Un établissement qui ne clique pas « Lit prêt » n'a plus de lit disponible.** C'est le but, mais il faut le dire à la mise en service.
- Les lits déjà libres le restent : la migration `20270104090000_bed_cleaning` n'ajoute qu'une valeur et une colonne.
- Le tableau de bord compte toujours les lits occupés sur le total ; un lit à nettoyer n'est pas compté comme occupé.
- Pas de statistique du délai de nettoyage à l'écran : la donnée est dans le journal d'audit.
