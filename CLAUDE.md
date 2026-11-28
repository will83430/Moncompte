# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commandes essentielles

```bash
npm run build          # Compile src/ → www/ (Vite)
npm run serve          # Sert www/ sur localhost:3000 (test PC)
npm run deploy         # build + cap sync + APK + adb install (mobile connecté USB)
npm run deploy:release # idem en RELEASE (R8, non debuggable, ~13 Mo) — à utiliser pour le téléphone
npx vitest run         # Lance tous les tests
npx vitest run tests/core/service.test.ts  # Un seul fichier de test
```

**Workflow test PC** : `npm run build` puis `npm run serve` → `localhost:3000`. `vite preview` envoie des headers `no-cache` — pas besoin de Ctrl+Shift+R. Importer `data/moncarnetcompte_backup.json` via Analyse → Import JSON pour avoir les données réelles.

**Port 8080 pris par un autre projet (SAD)** — toujours utiliser le port 3000.

## Architecture

### Couche core (`src/core/`) — fonctions pures uniquement
- `types.ts` — `AppData`, `Transaction`, `RecurringTemplate`, `Account`, identifiants brandés (`TxId`, `AccountId`, etc.)
- `service.ts` — toutes les mutations `AppData → AppData` : `addTransaction`, `generatePlannedFromRecs`, `addTransfer`, `addRecurring`, etc.
- `balance.ts` — calcul du solde depuis une ancre bancaire
- `transfers.ts` — création des deux jambes d'un virement (`transfer_out` + `transfer_in`)
- `categories.ts` — catalogue des catégories système (`SYSTEM_CATS`)
- `migrations.ts` — migration automatique des données v1 → v2

### Store réactif (`src/store/index.ts`)
Signals maison (pas Preact signals) : `appData`, `currentRoute`, `currentAccountId`, `currentViewMonth`, `currentViewMode`, `isLocked`.

**`setAppData(next)`** est le seul point d'écriture — chiffre, sauvegarde Filesystem, déclenche backup auto et sync WiFi. Ne jamais muter `appData.value` directement.

### Couche UI — double pattern
L'app Preact (`src/main.tsx`) utilise **deux styles de composants coexistants** :

1. **Pages Preact TSX** (`src/ui/pages/*.tsx`) — composants modernes avec hooks, signals via `useSignal()`. C'est le pattern actuel pour toute nouvelle fonctionnalité. Pages : Dash, Add, Stats, Analyse, Recs, Search, Settings, Sync, Pin.

2. **Modules TS legacy** (`src/ui/*.ts` — `analyse.ts`, `stats.ts`, `dashboard.ts`, etc.) — génèrent du HTML en string avec des fonctions globales `window.*` (ex: `showBilTip`, `setBarPeriod`). Ces modules sont **toujours actifs** dans l'app Preact ; ils sont appelés via `(window as any).xxx = ...` dans `main.tsx` ou directement depuis les pages TSX.

Vestiges de l'ancienne app vanilla **encore reliés au build** : `app.ts` (`getState`/`setState`, `updateWidget`, ancien `boot()` inutilisé), `router.ts` (`Nav`, `Router.refresh`), `rec.ts`, `dashboard.ts`, `header.ts`, `pin.ts`. `txModal.ts`, `analyse.ts` et `stats.ts` en dépendent : ne pas les supprimer sans migrer ces usages. Vérifier l'arbre d'imports depuis `src/main.tsx` avant toute suppression.

### Stockage
- `src/storage/store.ts` — AES-GCM 256 bits, clé dérivée du PIN (PBKDF2 100k iter), jamais persistée
- Clés localStorage : `mc5_salt` (sel hex), `mc5_data` (blob chiffré)
- `src/services/backup.ts` — export/import JSON, sauvegarde auto Filesystem Capacitor

## Invariants critiques

**`TxKind`** (`'income' | 'expense' | 'transfer_out' | 'transfer_in'`) ≠ `RecurringTemplate.kind` (`'income' | 'expense' | 'transfer'`). Un template `kind:'transfer'` génère deux transactions `transfer_out` + `transfer_in` — ne jamais créer de transaction avec `kind:'transfer'` directement.

**Virements** : toujours créer les deux jambes avec un `transferId` partagé. Utiliser `addTransfer` de `service.ts` ou le pattern de `generatePlannedFromRecs`. La suppression via `removeTransfer` efface les deux jambes ; ne jamais appeler `deleteTransaction` sur une tx avec `transferId`.

**`transfer_out` / `transfer_in` exclus des stats** : `getMonthSummary` ne filtre que `kind === 'income' | 'expense'`. Les virements n'impactent pas les revenus/dépenses affichés.

**Ancre bancaire** : le solde affiché est calculé depuis `BalanceAnchor` (solde réel saisi par l'utilisateur à une date donnée) — sans ancre, le solde est un cumul depuis la première transaction.

## Build Capacitor

- `vite.config.ts` : `root: 'src'`, `outDir: '../www'`, `emptyOutDir: true` — `www/` est vidé à chaque build (noms hachés, ex: `index-Cj6C3W36.js`).
- **Ne jamais mettre de données dans `www/`** : tout `www/` est copié dans l'APK. Les données du PC (sync WiFi `sync-server.mjs`, snapshots, imports) vivent dans `data/` (gitignoré).
- `android/app/build.gradle` : `abiFilters 'arm64-v8a', 'armeabi-v7a'` — pas d'x86, donc pas d'émulateur x86.
- Release : `minifyEnabled true` + `shrinkResources true`. Règles R8 dans `android/app/proguard-rules.pro` (scanner QR OutSystems). Signature : `/home/will/moncompte.keystore`, mots de passe dans `android/local.properties` (non versionné). Debug ET release sont signés avec cette clé → mise à jour sur place possible. **Ne jamais perdre ce keystore** : sans lui, impossible de mettre l'appli à jour sans la désinstaller.
- `www/` = webDir Capacitor = ce qui tourne sur le mobile.
- APK debug : `android/app/build/outputs/apk/debug/app-debug.apk`
- Sauvegarde APK avant mise à jour : `adb shell pm path com.moncompte.app` puis `adb pull <path> old-backup.apk`
- `adb install -r` conserve les données utilisateur (même package + même clé de signature).
