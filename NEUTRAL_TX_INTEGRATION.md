# Intégration — Transaction neutre (Mobile → MonComptePC)

Toutes les modifications apportées à l'app mobile pour la feature "transaction neutre".
À porter sur MonComptePC en adaptant aux patterns de ce projet.

---

## 1. Modèle de données — `Transaction`

```typescript
// Ajouter le champ optionnel à l'interface Transaction
neutral?: boolean;  // exclue des stats et du solde prévu (hors budget courant)
```

---

## 2. Signal global

```typescript
// store ou équivalent
export const showNeutrals = signal<boolean>(false);
```

- `false` par défaut (neutres exclues — vue optimiste)
- Se remet à `false` quand l'utilisateur change de mode (Réel ↔ Prévision)

---

## 3. Virements — `TransferParams`

```typescript
export interface TransferParams {
  // … champs existants …
  neutral?: boolean;   // nouveau
}
```

Dans `createTransfer`, propager sur les deux jambes :

```typescript
const out: Transaction = {
  // … champs existants …
  ...(params.neutral ? { neutral: true } : {}),
};
const inn: Transaction = {
  // … champs existants …
  ...(params.neutral ? { neutral: true } : {}),
};
```

---

## 4. Solde prévu — correction `neutralImpact`

À appliquer **uniquement** en mode prévisionnel sur le compte courant.
Le calcul brut inclut toujours les neutres ; on corrige à l'affichage :

```typescript
const neutralTxs = (mode === 'previsionnel' && account?.type === 'checking')
  ? txs.filter(t => t.accountId === accountId && t.date.startsWith(month) && t.planned && t.neutral)
  : [];

const neutralImpact = !showNeutrals.value
  ? neutralTxs.reduce((s, t) => {
      if (t.kind === 'expense' || t.kind === 'transfer_out') return s + t.amountCents;
      if (t.kind === 'income'  || t.kind === 'transfer_in')  return s - t.amountCents;
      return s;
    }, 0)
  : 0;

const displayBal = mainBal + neutralImpact;
```

---

## 5. Toggle "Neutres" dans le header

Afficher uniquement si `neutralTxs.length > 0`.
Se remet à OFF quand on clique sur Réel ou Prévision.

```typescript
// Clic sur Réel
currentViewMode.value = 'reel';
showNeutrals.value = false;

// Clic sur Prévision
currentViewMode.value = 'previsionnel';
showNeutrals.value = false;

// Toggle Neutres
showNeutrals.value = !showNeutrals.value;
```

---

## 6. Revenus / Dépenses affichés dans le header

Filtrer les neutres pour les mini-cartes Revenus / Dépenses / Ce mois :

```typescript
const dispTxs = txs.filter(t => !t.neutral || showNeutrals.value);
const inc = dispTxs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in') …
const exp = dispTxs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out') …
```

---

## 7. Filtre universel stats / KPIs / analyse

Partout où les transactions sont filtrées pour l'affichage (barres mensuelles,
donut catégories, revenus/dépenses, conseils, règle 50/30/20) :

```typescript
// Avant
txs.filter(t => t.accountId === accountId && t.date.startsWith(month) && …)

// Après — ajouter la condition neutre
txs.filter(t =>
  t.accountId === accountId &&
  t.date.startsWith(month) &&
  … &&
  (!t.neutral || showNeutrals.value)
)
```

> **Ne pas filtrer** dans `computeBalance` / `computeCreditBalance` (soldes réels
> depuis ancre) — ces fonctions utilisent toutes les transactions réelles.

---

## 8. Badge "Neutre" dans la liste des transactions

```html
<!-- À côté du badge "Prévu" dans chaque ligne de transaction -->
{tx.neutral && <span class="badge-neutral">Neutre</span>}
```

CSS à ajouter :
```css
.badge-neutral {
  background: #f0f4ff;
  color: #4a6cf7;
  font-size: 9px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  margin-left: 4px;
  letter-spacing: .3px;
}
```

---

## 9. Formulaire d'ajout

Checkbox visible pour **tous les types** (Dépense, Revenu, Virement) :

```html
<label>
  <input type="checkbox" [(checked)]="neutral" />
  <div>
    <div>Transaction neutre</div>
    <small>Exclue des stats et du solde prévu</small>
  </div>
</label>
```

À la soumission :
```typescript
// Passer neutral: true uniquement si coché — ne pas passer neutral: false
...(neutral ? { neutral: true } : {})

// Réinitialiser neutral = false quand l'utilisateur change de type
```

---

## 10. Modal d'édition

- Afficher la checkbox "Transaction neutre" pour **tous les types** (ne pas conditionner sur `tx.kind`)
- Pré-cocher si `tx.neutral === true`
- À la sauvegarde : `neutral: true` si coché, `neutral: undefined` si décoché (pour supprimer la clé du JSON)

```typescript
const neutralEl = document.getElementById('tx-edit-neutral') as HTMLInputElement | null;
const neutral = neutralEl?.checked ?? false;

// Dans le patch de mise à jour :
neutral: neutral || undefined,
```

---

## 11. Ce qui n'est PAS modifié

- `computeBalance` / `computeCreditBalance` — soldes réels depuis ancre
- `confirmTransaction` — passe `planned → false`, laisse `neutral` intact
- Graphes de solde jour par jour / fin de mois — représentent le solde bancaire réel
