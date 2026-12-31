# Les pièces jointes au dossier sont conservées dans la base de données et servies par une seule route contrôlée

Un résultat venu d'un autre laboratoire, un courrier ou un consentement signé ne pouvaient pas être rangés dans le dossier : MedCare n'acceptait aucun fichier. Décidé le 31/12/2026.

- **Où** : onglet Documents du dossier patient et de la fiche de séjour (un document joint depuis un séjour y est rattaché).
- **Stockage** : dans la base de données (`patient_documents.content`), avec la taille et l'empreinte SHA-256 du fichier.
- **Types acceptés** : PDF, JPEG, PNG. Le type est lu dans les premiers octets du fichier ; le nom et le type annoncés par le navigateur ne comptent pas. Tout le reste est refusé (HTML, SVG, archives, bureautique).
- **Taille** : 4 Mo au plus par fichier.
- **Lecture** : uniquement par `GET /api/v1/patients/[id]/documents/[documentId]/content`, qui vérifie la connexion, l'établissement et le droit de lecture du dossier. Aucun lien public, aucune mise en cache. La réponse porte une politique de sécurité stricte (aucun script, bac à sable), définie dans `next.config.ts`.
- **Confidentiel** : même règle que les notes confidentielles (ADR 0008) — l'auteur et les rôles autorisés ; pas de passe-droit administrateur. Les autres voient qu'un document existe, sans son titre. L'ouverture par un autre que l'auteur est tracée.
- **Retrait** : pas de suppression. Un document retiré (avec motif) reste conservé et listé, barré, et ne s'ouvre plus.
- **Droits** : création dans le dossier patient pour joindre, modification pour retirer.
- Dépôt, retrait et lecture d'un document confidentiel sont inscrits au journal d'audit.

Les règles sont dans `lib/records/documents.ts`.

## Options écartées

- Un stockage de fichiers externe (compatible S3) : sans limite de taille pratique, mais un service de plus à configurer et à sécuriser dans chaque établissement, et des fichiers hors de la sauvegarde de la base.
- Le disque du serveur : perdu à chaque déploiement sur un hébergement sans disque persistant.
- Réutiliser le champ `attachments` des notes : il n'a jamais été rempli, et un document n'appartient pas toujours à une note.
- Faire confiance à l'extension ou au type annoncé : une page HTML renommée en `.pdf` serait servie depuis le domaine de l'application.

## Conséquences

- **La base grossit avec les fichiers**, et sa sauvegarde les contient tous, y compris les documents confidentiels et retirés.
- La limite est de 4 Mo et non 5 : elle reste sous la taille maximale d'une requête de l'hébergement le plus contraint (hypothèse : environ 4,5 Mo sur Vercel, non revérifiée).
- Le contenu d'un fichier n'est pas analysé : pas d'antivirus, pas de vérification qu'un PDF est bien formé au-delà de son en-tête.
- Pas d'aperçu intégré, pas de numérisation directe, pas de remplacement d'un fichier : on retire et on joint à nouveau.
- Un retrait ne libère pas de place.
