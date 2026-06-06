# Mise à jour stats.ts — portage depuis MoncomptePc/dev-V3

Fichier source de référence : `/home/will/MoncomptePc/src/ui/stats.ts`

---

## 1. Imports à ajouter

```typescript
import { computeBalance, computeCreditBalance } from '../core/balance';
```

---

## 2. Dans `renderStats` — calculs crédit avant le `creditBlock`

Remplacer le bloc `// Bloc spécial crédit` par :

```typescript
// Bloc spécial crédit — calcul identique à AppHeader
const _creditAnchor  = data.anchors?.find(a => a.accountId === accountId);
const _creditBalReel = computeCreditBalance(month, _creditAnchor, data.txs.filter(t => t.accountId === accountId && !t.planned));
const _creditPlanned = mode === 'previsionnel'
  ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(month))
  : [];
const _creditPRem = _creditPlanned.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
const _creditPEmp = _creditPlanned.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);

const creditBlock = account?.type === 'credit' ? (() => {
  const realTxs        = data.txs.filter(t => t.accountId === accountId && !t.planned);
  const totalEmprunte  = realTxs.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
  const totalRembourse = realTxs.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);

  const restantReel = _creditBalReel !== null
    ? _creditBalReel
    : Math.max(0, totalEmprunte - totalRembourse);

  let restant = restantReel;
  if (mode === 'previsionnel') {
    restant = Math.max(0, restantReel - _creditPRem + _creditPEmp);
  }

  const pct          = totalEmprunte > 0 ? Math.round(totalRembourse / totalEmprunte * 100) : 0;
  const mensualite   = account.mensualite ?? 0;
  const moisRestants = mensualite > 0 && restant > 0 ? Math.ceil(restant / mensualite) : null;
  const restantLabel = mode === 'previsionnel' ? 'Restant prévu' : 'Restant à payer';

  return `
    <div class="card">
      <div class="card-title">Suivi crédit${mode === 'previsionnel' ? ' — Prévisionnel' : ''}</div>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val" style="color:var(--green)">${fmt(totalRembourse)}</div><div class="kpi-lbl">Remboursé</div></div>
        <div class="kpi"><div class="kpi-val" style="color:#ef4444">${fmt(restant)}</div><div class="kpi-lbl">${restantLabel}</div></div>
      </div>
      <div class="kpi-grid" style="margin-top:0">
        <div class="kpi"><div class="kpi-val" style="color:var(--blue)">${fmt(totalEmprunte)}</div><div class="kpi-lbl">Montant emprunté</div></div>
        ${mensualite ? `<div class="kpi"><div class="kpi-val" style="color:var(--orange)">${fmt(mensualite)}</div><div class="kpi-lbl">Mensualité</div></div>` : ''}
      </div>
      <div style="margin-top:10px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text2);margin-bottom:4px;">
          <span>Progression remboursement</span><span>${pct}%</span>
        </div>
        <div class="track"><div class="fill" style="width:${pct}%;background:var(--green)"></div></div>
        ${moisRestants ? `<div style="font-size:11px;color:var(--text3);margin-top:6px;">≈ ${moisRestants} mois restants à ${fmt(mensualite)}/mois</div>` : ''}
      </div>
    </div>`;
})() : '';
```

---

## 3. Dans le template `el.innerHTML` — sections conditionnelles

- **Masquer le donut** pour crédit ET savings :
```typescript
${account?.type === 'savings' || account?.type === 'credit' ? '' : `...donut...`}
```

- **Masquer le bar chart** pour crédit ET savings :
```typescript
${account?.type === 'credit' || account?.type === 'savings' ? '' : `...bar chart...`}
```

- **Masquer le solde jour par jour** pour crédit :
```typescript
${account?.type === 'credit' ? '' : `...daily chart...`}
```

- **Passer `mode`** aux deux graphes :
```typescript
${buildBalanceChart(data, accountId, month, _balPeriod, mode)}
${buildDailyBalanceChart(data, accountId, month, mode)}
```

- **Titre du graphe solde** selon le type de compte :
```typescript
// crédit  → 'Évolution du solde (restant à payer)'
// savings → 'Évolution du solde'
// checking→ 'Solde bancaire fin de mois'
```

---

## 4. `buildBarChart` — logique crédit inversée

Ajouter en début de fonction, après la déclaration des `months` :

```typescript
const account  = data.accounts.find(a => a.id === accountId);
const isCredit = account?.type === 'credit';
```

Remplacer le calcul `inc`/`exp` :

```typescript
// Pour crédit : barres vertes = remboursé, barres rouges = emprunté
const inc = isCredit
  ? txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0)
  : txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
const exp = isCredit
  ? txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0)
  : txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
```

---

## 5. `buildBalanceChart` — signature + 3 corrections

**Nouvelle signature** (ajouter `mode`) :
```typescript
function buildBalanceChart(data, accountId, month, n, mode: 'reel' | 'previsionnel' = 'reel'): string {
```

**Correction crédit** — remplacer l'ancienne formule `Math.max(0, uInc - uExp)` par :
```typescript
if (account?.type === 'credit') {
  const extra = (mode === 'previsionnel' && mk === month)
    ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk))
    : [];
  const upTo = [...allNonPlanned.filter(t => t.date.slice(0, 7) <= mk), ...extra];
  const emprunte  = upTo.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
  const rembourse = upTo.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
  return { label, balance: Math.max(0, emprunte - rembourse), hasData: upTo.length > 0 };
}
```

**Correction savings** — ajouter prévisionnel pour le mois courant :
```typescript
if (!isChecking) {
  const extra = (mode === 'previsionnel' && mk === month)
    ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk))
    : [];
  const upTo = [...allNonPlanned.filter(t => t.date.slice(0, 7) <= mk), ...extra];
  const uInc = upTo.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
  const uExp = upTo.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
  return { label, balance: uInc - uExp, hasData: upTo.length > 0 };
}
```

**Correction checking** — solde cumulatif via ancre (remplace le bilan mensuel) :
```typescript
// Checking : solde cumulatif réel via ancre
const ckAnchor = data.anchors?.find(a => a.accountId === accountId);
const ckBal = computeBalance(mk as MonthKey, ckAnchor, allNonPlanned);
if (ckBal !== null) {
  let bal = ckBal;
  if (mode === 'previsionnel' && mk === month) {
    const planned = data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk));
    const pInc = planned.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
    const pExp = planned.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
    bal += pInc - pExp;
  }
  return { label, balance: bal, hasData: true };
}
// Fallback sans ancre : bilan mensuel
const txs = allNonPlanned.filter(t => t.date.startsWith(mk));
const inc  = txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
const exp  = txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
return { label, balance: inc - exp, hasData: txs.length > 0 };
```

**Tooltips sur les points** — remplacer les cercles statiques par :
```typescript
validIdx.forEach(i => {
  const pos  = vals[i]!.balance >= 0;
  const cx_  = f2(cx(i));
  const cy_  = by(vals[i]!.balance);
  const sign = pos ? '+' : '';
  const tip  = sign + fmtShort(vals[i]!.balance);
  s += `<circle cx="${cx_}" cy="${cy_}" r="8" fill="transparent" style="cursor:pointer;" onmouseenter="showBilTip(this,${cx_},${cy_},'${tip}')" onmouseleave="hideBilTip(this)"/>`;
  s += `<circle cx="${cx_}" cy="${cy_}" r="3.5" fill="${pos ? '#10b981' : '#ef4444'}" stroke="#fff" stroke-width="1.5" style="pointer-events:none;"/>`;
});
```

Ajouter avant `</svg>` :
```typescript
s += `<g class="bil-tip" style="display:none;pointer-events:none;">
  <rect class="bil-tip-bg" rx="5" fill="#1e293b"/>
  <text class="bil-tip-txt" text-anchor="middle" font-size="10" font-weight="600" fill="#fff"/>
</g>`;
```

---

## 6. `buildDailyBalanceChart` — 4 améliorations

**Nouvelle signature** :
```typescript
function buildDailyBalanceChart(data, accountId, month, mode: 'reel' | 'previsionnel' = 'reel'): string {
```

**Inclure les transactions planifiées en prévisionnel** :
```typescript
const planned = mode === 'previsionnel'
  ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(month))
  : [];

const monthTxs = [...nonPlanned.filter(t => t.date.startsWith(month)), ...planned]
  .sort((a, b) => a.date.localeCompare(b.date));
```

**Étendre jusqu'à la fin du mois en prévisionnel** :
```typescript
const lastVisibleDay = (isCurrentMonth && mode === 'reel')
  ? parseInt(todayStr.split('-')[2]!)
  : daysInMonth;
```

**Axe Y toujours à partir de 0** :
```typescript
const minVal = Math.min(0, ...balances);
```

**Tooltips au survol** — avant le point final visible, ajouter :
```typescript
days.forEach(d => {
  const x   = f2(xPos(d.day));
  const y   = yPos(d.balance);
  const tip = (d.balance >= 0 ? '+' : '') + fmtShort(d.balance);
  s += `<circle cx="${x}" cy="${y}" r="8" fill="transparent" style="cursor:pointer;" onmouseenter="showBilTip(this,${x},${y},'${tip}')" onmouseleave="hideBilTip(this)"/>`;
});
```

Et ajouter avant `</svg>` :
```typescript
s += `<g class="bil-tip" style="display:none;pointer-events:none;">
  <rect class="bil-tip-bg" rx="5" fill="#1e293b"/>
  <text class="bil-tip-txt" text-anchor="middle" font-size="10" font-weight="600" fill="#fff"/>
</g>`;
```

---

## Notes importantes pour le mobile

- **Garder les dimensions SVG mobiles** (W=320 pour barChart, W=320 pour balanceChart/daily) — ne pas copier W=800 du PC
- **Pas de layout PC** (pas de `grid-column`, `stats-body-pc`, etc.) — le mobile est vertical
- **`showBilTip`/`hideBilTip`** sont déjà enregistrés en global dans stats.ts mobile — les réutiliser
- **`prevMK`** existe déjà dans le mobile — l'utiliser dans `buildDailyBalanceChart`
