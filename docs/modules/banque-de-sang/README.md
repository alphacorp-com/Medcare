# Banque de sang

Gestion des donneurs, des collectes (fixes et mobiles) et des poches de sang, de la mise en
quarantaine jusqu'à la transfusion ou à la destruction. Alimente le RMA3 (activités de
transfusion).

- **Utilisateurs** : laboratoire, responsables de la banque de sang.
- **Menu** : Laboratoire → **Banque de sang** (`/blood-bank`).
- **Permission** : `MODULE_LAB` (lecture, création, modification).

---

## Cycle d'une poche

```
Quarantaine ──(4 tests négatifs : VIH, VHB, VHC, syphilis)──► Disponible ──► Servie ──► Transfusée
     │                                                             │
     └────────────────────────── Détruite (motif) ◄────────────────┘
```

---

## Écran (`/blood-bank`) — trois onglets

| Onglet | Contenu |
|---|---|
| Poches | Stock de la banque par statut, poches collectées dans le mois |
| Donneurs | Registre des donneurs (code, nom, groupe sanguin, type, nombre de dons) |
| Collectes | Collectes mobiles (date, lieu) |

---

## 👤 Procédures

### Enregistrer un donneur
**Donneurs → Nouveau** : code, nom complet, sexe, date de naissance, téléphone, groupe sanguin,
type de donneur (**volontaire** ou **familial**). Le donneur peut être relié à un patient existant.

### Organiser une collecte mobile
**Collectes → Nouvelle** : date et lieu. Les poches collectées pendant cette sortie y sont
rattachées.

### Enregistrer un don (nouvelle poche)
**Poches → Nouvelle** : donneur, collecte mobile éventuelle, **numéro de poche**, date de
collecte, **produit** (sang total, concentré de globules rouges, plasma, plaquettes), **groupe de
la poche**, **date de péremption** (obligatoire ; une date est proposée selon le produit, la date
imprimée sur la poche fait foi), et les résultats de qualification s'ils sont déjà connus. La
poche entre en **quarantaine**.

### Qualifier puis libérer une poche
1. Saisissez les résultats des 4 tests : VIH, hépatite B, hépatite C, syphilis.
2. **Libérer** : la poche ne devient **disponible** que si les 4 tests sont négatifs, que son
   groupe et sa péremption sont renseignés et qu'elle n'est pas périmée.

L'**étiquette** (produit, groupe, péremption) se corrige librement en quarantaine. Ensuite, elle
ne peut plus qu'être complétée.

### Servir, transfuser ou détruire
- **Servir** : poche disponible remise au service.
- **Épreuve de compatibilité** (sang total et globules rouges) : résultat du test croisé de la
  poche pour un receveur, à enregistrer avant la transfusion.
- **Transfuser** : avec la date et le **patient receveur, obligatoire**. Le serveur compare le
  groupe de la poche à celui du dossier du patient et refuse une transfusion incompatible.
- **Détruire** : motif obligatoire (test positif, péremption, poche endommagée…).

## Règles

- **Péremption** : une poche périmée ne peut qu'être détruite. La liste signale les poches
  périmées et celles qui périment dans les 7 jours.
- **Compatibilité ABO** : aucun contournement. Globules rouges : table classique ; sang total :
  même groupe ; plasma : table inverse ; plaquettes : pas de refus ABO.
- **Rhésus** : une poche positive pour un receveur négatif exige une **dérogation motivée**.
- **Urgence vitale, groupe du receveur inconnu** : seuls des globules rouges **O négatif**, avec
  motif, sans attendre l'épreuve de compatibilité.
- Chaque refus et chaque dérogation sont inscrits au journal d'audit.
- ⚠️ Ces règles doivent être relues par le responsable de la banque de sang avant la mise en
  service (voir l'[ADR 0009](../../adr/0009-poche-de-sang-produit-peremption-et-compatibilite.md)).

- Chaque changement de statut est conditionnel au statut lu : deux actions simultanées sur la même
  poche ne peuvent pas s'appliquer toutes les deux.

## 🛠️ Repères techniques

| Besoin | Route |
|---|---|
| Donneurs | `GET/POST /api/v1/blood-bank/donors` |
| Collectes mobiles | `GET/POST /api/v1/blood-bank/sessions` |
| Poches : liste, création | `GET/POST /api/v1/blood-bank/donations` |
| Poches : étiquette, tests, libération, épreuve de compatibilité, service, transfusion, destruction | `PATCH /api/v1/blood-bank/donations/[id]` |
| Contrôle d'accès | `lib/blood-bank/route-auth.ts` |
| Règles de compatibilité et de péremption | `lib/blood-bank/compatibility.ts` |
