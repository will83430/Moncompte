/* ═══════════════════════════════════════════════════════════════
   stats.ts — Statistiques : donut 3D + barres 3/6/12 mois
   Logique portée depuis v1 app.js, adaptée aux types v2
   ═══════════════════════════════════════════════════════════════ */

import { AppData, AccountId, MonthKey } from '../core/types';
import { getCatDef } from '../core/categories';
import { getBankBalance } from '../core/service';
import { computeBalance, computeCreditBalance, prevMonth } from '../core/balance';
import { fmt } from './format';
import { showNeutrals } from '../store';
import { localIsoDate, localMonthKey } from '../core/dates';

let _barPeriod = 12;
let _balPeriod = 12;

let _ctxData: AppData | null = null;
let _ctxMonth: MonthKey = '' as MonthKey;
let _ctxAccountId: AccountId = '' as AccountId;
let _ctxMode: 'reel' | 'previsionnel' = 'reel';
let _selectedDonutCat: string | null = null;

// ── Rendu principal ───────────────────────────────────────────

export function renderStats(
  data:      AppData,
  month:     MonthKey,
  accountId: AccountId,
  mode:      'reel' | 'previsionnel'
) {
  _ctxData = data;
  _ctxMonth = month;
  _ctxAccountId = accountId;
  _ctxMode = mode;
  _selectedDonutCat = null;

  const showN = showNeutrals.value;
  const txs = data.txs.filter(t =>
    t.accountId === accountId &&
    t.date.startsWith(month) &&
    (mode === 'reel' ? !t.planned : true) &&
    (!t.neutral || showN)
  );

  const inc = txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
  const exp = txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(y, m, 0).getDate();

  // Mois précédent
  const prevMonthKey = prevMK(month);
  const prevTxs = data.txs.filter(t =>
    t.accountId === accountId &&
    t.date.startsWith(prevMonthKey) &&
    !t.planned &&
    (!t.neutral || showN)
  );
  const prevInc = prevTxs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
  const prevExp = prevTxs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
  const prevDays = new Date(...(prevMonthKey.split('-').map((v, i) => i === 1 ? parseInt(v) : parseInt(v)) as [number, number]));

  const account = data.accounts.find(a => a.id === accountId);
  const el = document.getElementById('stats-body');
  if (!el) return;

  // Catégories par dépense + virements (transfer_out groupés sous '↔️')
  const byCat: Record<string, number> = {};
  txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').forEach(t => {
    const key = t.kind === 'transfer_out' ? '__virement__' : t.cat;
    byCat[key] = (byCat[key] ?? 0) + t.amountCents;
  });
  const sorted  = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const totalExp = sorted.reduce((s, [, v]) => s + v, 0);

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

  el.innerHTML = `
    ${creditBlock}

    ${account?.type === 'credit' ? '' : account?.type === 'savings' ? `
    <div class="two-col">
      <div class="mini-s"><div class="v" style="color:var(--green)">${fmtShort(inc)}</div><div class="l">Dépôts</div></div>
      <div class="mini-s"><div class="v" style="color:#ef4444">${fmtShort(exp)}</div><div class="l">Retraits</div></div>
      <div class="mini-s"><div class="v" style="color:${(inc-exp)>=0?'var(--green)':'#ef4444'}">${(inc-exp)>=0?'+':''}${fmtShort(inc-exp)}</div><div class="l">Variation</div></div>
      <div class="mini-s"><div class="v" style="color:var(--blue)">${txs.length}</div><div class="l">Mouvements</div></div>
    </div>` : `
    <div class="two-col">
      <div class="mini-s"><div class="v" style="color:var(--green)">${fmtShort(inc)}</div><div class="l">Revenus</div><div class="vs-lm" id="vs-inc">${vsDelta(inc, prevInc, false)}</div></div>
      <div class="mini-s"><div class="v" style="color:var(--teal)">${fmtShort(exp)}</div><div class="l">Dépenses</div><div class="vs-lm" id="vs-exp">${vsDelta(exp, prevExp, true)}</div></div>
      <div class="mini-s"><div class="v" style="color:var(--blue)">${txs.length}</div><div class="l">Opérations</div></div>
      <div class="mini-s"><div class="v" style="color:var(--orange)">${fmtShort(exp / days)}</div><div class="l">Moy/jour</div></div>
    </div>`}

    ${account?.type === 'savings' || account?.type === 'credit' ? '' : `
    <div class="card" id="donut-cat-card">
      <div class="card-title">Répartition des dépenses</div>
      <div class="donut-wrap">
        <svg id="donut-svg" width="200" height="155" viewBox="0 0 200 155">
          ${buildDonut(sorted, totalExp, data.customCats)}
        </svg>
      </div>
      <div class="donut-3d-total"><span>${fmtShort(totalExp)}</span> <span class="dc-lbl">de dépenses</span></div>
      <div class="legend-list">
        ${sorted.map(([catId, amt]) => {
          const cat = catId === '__virement__'
            ? { icon: '↔️', label: 'Virements', color: '#6366f1' }
            : getCatDef(catId, data.customCats);
          const pct = Math.round(amt / (totalExp || 1) * 100);
          return `<div class="legend-item" id="donut-leg-${catId}" data-cat="${catId}" onclick="selectDonutCat('${catId}')" style="cursor:pointer;border-radius:8px;padding:3px 4px;transition:background 0.15s;">
            <div class="legend-dot" style="background:${cat.color}"></div>
            <div class="legend-name">${cat.icon} ${cat.label}</div>
            <div class="legend-pct">${pct}%</div>
            <div class="legend-amt">${fmtShort(amt)}</div>
          </div>`;
        }).join('')}
      </div>
      <div id="donut-tx-panel" style="display:none;"></div>
    </div>`}

    ${account?.type === 'credit' || account?.type === 'savings' ? '' : `
    <div class="card">
      <div class="chart-title-row">
        <div class="card-title" style="margin:0">Évolution revenus / dépenses</div>
        <div class="prd-btns">
          <button class="prd-btn bar-prd-btn${_barPeriod===3?' prd-on':''}" onclick="setBarPeriod(3)">3M</button>
          <button class="prd-btn bar-prd-btn${_barPeriod===6?' prd-on':''}" onclick="setBarPeriod(6)">6M</button>
          <button class="prd-btn bar-prd-btn${_barPeriod===12?' prd-on':''}" onclick="setBarPeriod(12)">12M</button>
        </div>
      </div>
      <div class="bar-chart" id="bar-chart">${buildBarChart(data, accountId, month, _barPeriod, mode)}</div>
      <div class="bar-legend">
        <div class="bl-item"><div class="bl-dot" style="background:#10b981"></div>Revenus</div>
        <div class="bl-item"><div class="bl-dot" style="background:#fca5a5"></div>Dépenses</div>
        <div class="bl-item"><div class="bl-dot" style="background:#1e293b;border-radius:50%"></div>Bilan</div>
      </div>
    </div>`}

    ${account?.type === 'credit' || account?.type === 'savings' ? '' : `
    <div class="card">
      <div class="card-title">Solde jour par jour — ${monthLabel(month)}</div>
      <div id="daily-chart">${buildDailyBalanceChart(data, accountId, month, mode)}</div>
    </div>`}

    <div class="card">
      <div class="chart-title-row">
        <div class="card-title" style="margin:0">${account?.type === 'credit' ? 'Évolution du solde (restant à payer)' : account?.type === 'savings' ? 'Évolution du solde' : 'Solde bancaire fin de mois'}</div>
        <div class="prd-btns">
          <button class="prd-btn${_balPeriod===3?' prd-on':''}" onclick="setBalPeriod(3)">3M</button>
          <button class="prd-btn${_balPeriod===6?' prd-on':''}" onclick="setBalPeriod(6)">6M</button>
          <button class="prd-btn${_balPeriod===12?' prd-on':''}" onclick="setBalPeriod(12)">12M</button>
        </div>
      </div>
      <div id="balance-chart">${buildBalanceChart(data, accountId, month, _balPeriod, mode)}</div>
    </div>

  `;
}

// ── Donut 3D ──────────────────────────────────────────────────

function buildDonut(
  sorted:     [string, number][],
  totalExp:   number,
  customCats: AppData['customCats']
): string {
  if (!sorted.length || totalExp === 0) {
    return '<ellipse cx="100" cy="52" rx="65" ry="29" fill="none" stroke="#e4e6ea" stroke-width="24"/>';
  }

  const CX=100, CY=64, R=62, ri=36, RY=0.44, D=22;
  const P  = (a: number, rad: number, dy=0): [number,number] =>
    [+(CX+rad*Math.cos(a)).toFixed(2), +(CY+rad*RY*Math.sin(a)+dy).toFixed(2)];
  const f2 = (v: number) => +v.toFixed(2);

  let start = -Math.PI / 2;
  const segs = sorted.map(([catId, amt]) => {
    const cat  = catId === '__virement__'
      ? { icon: '↔️', label: 'Virements', color: '#6366f1', id: '__virement__', group: 'Virements' }
      : getCatDef(catId, customCats);
    const span = amt / totalExp * 2 * Math.PI;
    const seg  = { catId, cat, a0: start, a1: start + span, span };
    start += span;
    return seg;
  });

  let out = '';
  out += `<ellipse cx="${CX}" cy="${f2(CY+R*RY+D+8)}" rx="${f2(R*0.86)}" ry="${f2(R*RY*0.44)}" fill="rgba(0,0,0,0.18)" pointer-events="none"/>`;

  // Parois extérieures
  for (const { cat, a0, a1 } of segs) {
    const vA0=Math.max(a0,0), vA1=Math.min(a1,Math.PI);
    if (vA1<=vA0) continue;
    const [x0,y0]=P(vA0,R,0), [x1,y1]=P(vA1,R,0);
    const [x0b,y0b]=P(vA0,R,D), [x1b,y1b]=P(vA1,R,D);
    const rY=f2(R*RY), lg=(vA1-vA0)>Math.PI?1:0;
    out += `<path d="M${x0},${y0} A${R},${rY} 0 ${lg},1 ${x1},${y1} L${x1b},${y1b} A${R},${rY} 0 ${lg},0 ${x0b},${y0b} Z" fill="${hexDarken(cat.color,0.50)}"/>`;
  }
  // Parois intérieures
  for (const { cat, a0, a1 } of segs) {
    const vA0=Math.max(a0,0), vA1=Math.min(a1,Math.PI);
    if (vA1<=vA0) continue;
    const [x0,y0]=P(vA0,ri,0), [x1,y1]=P(vA1,ri,0);
    const [x0b,y0b]=P(vA0,ri,D), [x1b,y1b]=P(vA1,ri,D);
    const riY=f2(ri*RY), lg=(vA1-vA0)>Math.PI?1:0;
    out += `<path d="M${x0},${y0} A${ri},${riY} 0 ${lg},1 ${x1},${y1} L${x1b},${y1b} A${ri},${riY} 0 ${lg},0 ${x0b},${y0b} Z" fill="${hexDarken(cat.color,0.35)}"/>`;
  }
  // Faces supérieures
  for (const { cat, catId, a0, a1, span } of segs) {
    const [ox0,oy0]=P(a0,R), [ox1,oy1]=P(a1,R);
    const [ix0,iy0]=P(a0,ri), [ix1,iy1]=P(a1,ri);
    const rY=f2(R*RY), riY=f2(ri*RY), lg=span>Math.PI?1:0;
    out += `<path d="M${ox0},${oy0} A${R},${rY} 0 ${lg},1 ${ox1},${oy1} L${ix1},${iy1} A${ri},${riY} 0 ${lg},0 ${ix0},${iy0} Z" fill="${cat.color}" stroke="rgba(255,255,255,0.22)" stroke-width="0.8" onclick="selectDonutCat('${catId}')" style="cursor:pointer;"/>`;
  }
  // Reflet
  const hR=(R+ri)/2;
  out += `<ellipse cx="${CX}" cy="${CY}" rx="${f2(hR)}" ry="${f2(hR*RY)}" fill="none" stroke="rgba(255,255,255,0.11)" stroke-width="${R-ri-3}" pointer-events="none"/>`;

  return out;
}

// ── Graphique revenus/dépenses : barres symétriques + ligne bilan ─

function buildBarChart(
  data:      AppData,
  accountId: AccountId,
  month:     MonthKey,
  n:         number,
  mode:      'reel' | 'previsionnel'
): string {
  const account  = data.accounts.find(a => a.id === accountId);
  const isCredit = account?.type === 'credit';
  const months = pastMonths(month, n);
  const showN = showNeutrals.value;
  const pts = months.map(mk => {
    const txs = data.txs.filter(t =>
      t.accountId === accountId && t.date.startsWith(mk) && (mode === 'reel' ? !t.planned : true) && (!t.neutral || showN)
    );
    // Pour crédit : barres vertes = remboursé, barres rouges = emprunté
    const inc = isCredit
      ? txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0)
      : txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
    const exp = isCredit
      ? txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0)
      : txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
    return {
      label: mk.split('-')[1]!.replace(/^0/, '') + '/' + mk.split('-')[0]!.slice(2),
      inc, exp, bilan: inc - exp,
    };
  });

  const maxV = Math.max(...pts.flatMap(d => [d.inc, d.exp]), 1);
  const W=320, H=200, ml=44, mr=16, mt=16, mb=24;
  const ch = (H - mt - mb) / 2; // demi-hauteur pour chaque côté
  const zy = mt + ch;           // ligne zéro
  const f2 = (v: number) => +v.toFixed(2);
  const step = f2((W - ml - mr) / n);
  const bw   = f2(step * 0.65);
  const startX = ml;
  const cx = (i: number) => f2(startX + i * step + bw / 2);
  const barTop = (v: number) => f2(zy - v / maxV * ch);
  const barBot = (v: number) => f2(zy + v / maxV * ch);

  // Grille
  let s = `<svg width="100%" viewBox="0 0 ${W} ${H}" style="overflow:visible;display:block;">`;
  [1, 0.5, 0, -0.5, -1].forEach(f => {
    const gy = f2(zy - f * ch);
    const isZ = f === 0;
    s += `<line x1="${ml}" y1="${gy}" x2="${W - mr}" y2="${gy}" stroke="${isZ ? '#9ca3af' : '#e4e6ea'}" stroke-width="${isZ ? 1.5 : 1}" pointer-events="none"/>`;
    if (f !== 0) s += `<text x="${ml - 4}" y="${f2(gy + 3.5)}" text-anchor="end" font-size="8" fill="#9ca3af">${chartLbl(f * maxV / 100)}</text>`;
    else s += `<text x="${ml - 4}" y="${f2(gy + 3.5)}" text-anchor="end" font-size="8" fill="#9ca3af">0</text>`;
  });

  const D = 6, DY = -4;
  const pg = (...c: number[]) => c.map(f2).join(',');

  // Barres revenus (au-dessus) et dépenses (en-dessous) — effet 3D
  pts.forEach((d, i) => {
    const x = f2(startX + i * step);
    if (d.inc) {
      const yT = barTop(d.inc);
      s += `<polygon points="${pg(x+bw,yT, x+bw+D,yT+DY, x+bw+D,zy+DY, x+bw,zy)}" fill="#059669"/>`;
      s += `<rect x="${x}" y="${yT}" width="${bw}" height="${f2(zy - yT)}" fill="#10b981" rx="1"/>`;
      s += `<polygon points="${pg(x,yT, x+bw,yT, x+bw+D,yT+DY, x+D,yT+DY)}" fill="#34d399"/>`;
    }
    if (d.exp) {
      const yB = barBot(d.exp);
      s += `<polygon points="${pg(x+bw,zy, x+bw+D,zy+DY, x+bw+D,yB+DY, x+bw,yB)}" fill="#f87171"/>`;
      s += `<rect x="${x}" y="${f2(zy)}" width="${bw}" height="${f2(yB - zy)}" fill="#fca5a5" rx="1"/>`;
      s += `<polygon points="${pg(x,zy, x+bw,zy, x+bw+D,zy+DY, x+D,zy+DY)}" fill="#fecaca"/>`;
    }
  });

  // Ligne bilan 3D
  const linePts   = pts.map((d, i) => `${f2(cx(i))},${f2(zy - d.bilan / maxV * ch)}`).join(' ');
  const shadowPts = pts.map((d, i) => `${f2(cx(i)+D/2)},${f2(zy - d.bilan / maxV * ch + DY/2)}`).join(' ');
  s += `<polyline points="${shadowPts}" fill="none" stroke="rgba(0,0,0,0.18)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<polyline points="${linePts}" fill="none" stroke="#1e293b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  pts.forEach((d, i) => {
    const cx2 = f2(cx(i));
    const cy2 = f2(zy - d.bilan / maxV * ch);
    const sign = d.bilan >= 0 ? '+' : '';
    const tip  = sign + fmtShort(d.bilan);
    s += `<circle cx="${f2(cx(i)+D/2)}" cy="${f2(zy - d.bilan / maxV * ch + DY/2)}" r="3.5" fill="rgba(0,0,0,0.18)"/>`;
    s += `<circle cx="${cx2}" cy="${cy2}" r="7" fill="transparent" style="cursor:pointer;" onmouseenter="showBilTip(this,${cx2},${cy2},'${tip}')" onmouseleave="hideBilTip(this)"/>`;
    s += `<circle cx="${cx2}" cy="${cy2}" r="3.5" fill="#1e293b" stroke="#fff" stroke-width="1.5" style="pointer-events:none;"/>`;
  });
  s += `<g class="bil-tip" style="display:none;pointer-events:none;">
  <rect class="bil-tip-bg" rx="5" fill="#1e293b"/>
  <text class="bil-tip-txt" text-anchor="middle" font-size="10" font-weight="600" fill="#fff"/>
</g>`;

  // Labels mois — 1 sur 2 en 6M, 1 sur 3 en 12M
  const lblStep = n <= 3 ? 1 : n <= 6 ? 1 : n <= 9 ? 2 : 3;
  pts.forEach((d, i) => {
    if (i % lblStep !== 0 && i !== n - 1) return;
    s += `<text x="${f2(cx(i))}" y="${H - 4}" text-anchor="middle" font-size="9" fill="#9ca3af">${d.label}</text>`;
  });

  s += '</svg>';
  return s;
}

// ── Graphique solde : ligne + aire remplie ────────────────────

function buildBalanceChart(
  data:      AppData,
  accountId: AccountId,
  month:     MonthKey,
  n:         number,
  mode:      'reel' | 'previsionnel' = 'reel'
): string {
  const account = data.accounts.find(a => a.id === accountId);
  const isChecking = !account || account.type === 'checking';
  const months = pastMonths(month, n);

  const allNonPlanned = data.txs.filter(t => t.accountId === accountId && !t.planned);

  const vals = months.map(mk => {
    const label = mk.split('-')[1]!.replace(/^0/, '') + '/' + mk.split('-')[0]!.slice(2);

    if (account?.type === 'credit') {
      const creditAnchor = data.anchors?.find(a => a.accountId === accountId);
      const txsForCredit = mode === 'previsionnel' && mk === month
        ? [...allNonPlanned, ...data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk))]
        : allNonPlanned;
      const bal = computeCreditBalance(mk as MonthKey, creditAnchor, txsForCredit);
      if (bal !== null) return { label, balance: bal, hasData: allNonPlanned.length > 0 };
      const upTo = allNonPlanned.filter(t => t.date.slice(0, 7) <= mk);
      const emprunte  = upTo.filter(t => t.kind === 'income'  || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
      const rembourse = upTo.filter(t => t.kind === 'expense' || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
      return { label, balance: Math.max(0, emprunte - rembourse), hasData: upTo.length > 0 };
    }

    if (!isChecking) {
      // Livret avec ancre : même logique que compte courant
      const svAnchor = data.anchors?.find(a => a.accountId === accountId);
      const svBal = computeBalance(mk as MonthKey, svAnchor, allNonPlanned);
      if (svBal !== null) {
        let bal = svBal;
        if (mode === 'previsionnel' && mk === month) {
          const planned = data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk));
          const pInc = planned.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
          const pExp = planned.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
          bal += pInc - pExp;
        }
        return { label, balance: bal, hasData: true };
      }
      // Fallback sans ancre : cumul depuis la première transaction
      const extra = (mode === 'previsionnel' && mk === month)
        ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(mk))
        : [];
      const upTo = [...allNonPlanned.filter(t => t.date.slice(0, 7) <= mk), ...extra];
      const uInc = upTo.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
      const uExp = upTo.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
      return { label, balance: uInc - uExp, hasData: upTo.length > 0 };
    }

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
  });

  const withData = vals.filter(v => v.hasData);
  if (!withData.length) return '<div style="color:var(--text3);font-size:12px;text-align:center;padding:16px 0">Pas de données</div>';

  const balances = withData.map(v => v.balance);
  const minVal = Math.min(...balances, 0);
  const maxVal = Math.max(...balances, 0);
  const range = maxVal - minVal || 1;

  const W=320, H=180, ml=44, mr=16, mt=16, mb=24;
  const ch = H - mt - mb;
  const f2 = (v: number) => +v.toFixed(2);
  const cx = (i: number) => f2(ml + (n <= 1 ? (W - ml - mr) / 2 : i / (n - 1) * (W - ml - mr)));
  const by = (v: number) => f2(mt + ch - ((v - minVal) / range) * ch);
  const zy = by(0);

  // Grille
  let s = `<svg width="100%" viewBox="0 0 ${W} ${H}" style="overflow:visible;display:block;">`;
  const refs = minVal < 0 && maxVal > 0
    ? [minVal, 0, maxVal]
    : [minVal, minVal + range / 2, maxVal];
  refs.forEach(v => {
    const gy = f2(by(v));
    const isZ = v === 0;
    s += `<line x1="${ml}" y1="${gy}" x2="${W - mr}" y2="${gy}" stroke="${isZ ? '#9ca3af' : '#e4e6ea'}" stroke-width="${isZ ? 1.5 : 1}" ${isZ ? 'stroke-dasharray="4,3"' : ''} pointer-events="none"/>`;
    s += `<text x="${ml - 4}" y="${f2(gy + 3.5)}" text-anchor="end" font-size="8" fill="#9ca3af">${chartLbl(v / 100)}</text>`;
  });

  // Aires colorées (fill sous/sur la ligne zéro)
  const validIdx = vals.map((v, i) => v.hasData ? i : -1).filter(i => i >= 0);
  if (validIdx.length > 1) {
    // Aire positive (au-dessus de 0)
    let pathPos = `M${f2(cx(validIdx[0]!))},${zy}`;
    validIdx.forEach(i => { pathPos += ` L${f2(cx(i))},${by(Math.max(0, vals[i]!.balance))}`; });
    pathPos += ` L${f2(cx(validIdx[validIdx.length - 1]!))},${zy} Z`;
    s += `<path d="${pathPos}" fill="#10b981" opacity="0.15"/>`;

    // Aire négative (en-dessous de 0)
    if (minVal < 0) {
      let pathNeg = `M${f2(cx(validIdx[0]!))},${zy}`;
      validIdx.forEach(i => { pathNeg += ` L${f2(cx(i))},${by(Math.min(0, vals[i]!.balance))}`; });
      pathNeg += ` L${f2(cx(validIdx[validIdx.length - 1]!))},${zy} Z`;
      s += `<path d="${pathNeg}" fill="#ef4444" opacity="0.15"/>`;
    }

    // Ligne principale
    const linePoints = validIdx.map(i => `${f2(cx(i))},${by(vals[i]!.balance)}`).join(' ');
    s += `<polyline points="${linePoints}" fill="none" stroke="#00857a" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  }

  // Points avec tooltips (rendus même avec 1 seul mois de données)
  if (validIdx.length >= 1) {
    validIdx.forEach(i => {
      const pos  = vals[i]!.balance >= 0;
      const cx_  = f2(cx(i));
      const cy_  = by(vals[i]!.balance);
      const sign = pos ? '+' : '';
      const tip  = sign + fmtShort(vals[i]!.balance);
      s += `<circle cx="${cx_}" cy="${cy_}" r="8" fill="transparent" style="cursor:pointer;" onmouseenter="showBilTip(this,${cx_},${cy_},'${tip}')" onmouseleave="hideBilTip(this)"/>`;
      s += `<circle cx="${cx_}" cy="${cy_}" r="3.5" fill="${pos ? '#10b981' : '#ef4444'}" stroke="#fff" stroke-width="1.5" style="pointer-events:none;"/>`;
    });
    s += `<g class="bil-tip" style="display:none;pointer-events:none;">
  <rect class="bil-tip-bg" rx="5" fill="#1e293b"/>
  <text class="bil-tip-txt" text-anchor="middle" font-size="10" font-weight="600" fill="#fff"/>
</g>`;
  }

  // Labels mois — 1 sur 2 en 6M, 1 sur 3 en 12M
  const stepB = n <= 3 ? 1 : n <= 6 ? 1 : n <= 9 ? 2 : 3;
  vals.forEach((d, i) => {
    if (i % stepB !== 0 && i !== n - 1) return;
    s += `<text x="${f2(cx(i))}" y="${H - 4}" text-anchor="middle" font-size="9" fill="${d.hasData ? '#9ca3af' : '#d1d5db'}">${d.label}</text>`;
  });

  s += '</svg>';
  return s;
}

// ── Barres catégories ─────────────────────────────────────────

function buildCatBars(
  sorted:     [string, number][],
  totalExp:   number,
  customCats: AppData['customCats']
): string {
  if (!sorted.length) return '<div style="color:var(--text3);font-size:12px;text-align:center;padding:16px 0">Aucune dépense ce mois</div>';
  const max = sorted[0]![1];
  return sorted.map(([catId, amt]) => {
    const cat = getCatDef(catId, customCats);
    const pct = Math.round(amt / max * 100);
    return `<div class="cat-row">
      <div class="cat-top"><div class="cat-name">${cat.icon} ${cat.label}</div><div class="cat-amt">${fmt(amt)}</div></div>
      <div class="track"><div class="fill" style="width:${pct}%;background:${cat.color}"></div></div>
    </div>`;
  }).join('');
}

// ── Handlers globaux ──────────────────────────────────────────

export function setBarPeriod(n: number) {
  _barPeriod = n;
  if (_refreshCb) _refreshCb();
  else import('./router').then(({ Router }) => Router.refresh());
}

export function setBalPeriod(n: number) {
  _balPeriod = n;
  if (_refreshCb) _refreshCb();
  else import('./router').then(({ Router }) => Router.refresh());
}

let _refreshCb: (() => void) | null = null;
export function setStatsRefreshCallback(cb: () => void) { _refreshCb = cb; }

(window as any).setBarPeriod = setBarPeriod;
(window as any).setBalPeriod = setBalPeriod;

(window as any).showBilTip = function(el: SVGCircleElement, cx: number, cy: number, val: string) {
  const svg = el.closest('svg')!;
  const tip = svg.querySelector('.bil-tip') as SVGGElement | null;
  const bg  = svg.querySelector('.bil-tip-bg') as SVGRectElement | null;
  const txt = svg.querySelector('.bil-tip-txt') as SVGTextElement | null;
  if (!tip || !bg || !txt) return;
  txt.textContent = val;
  const w = Math.max(46, val.length * 7 + 14), h = 18;
  // Clamper le tooltip dans les bornes du viewBox pour éviter la coupure
  const vbW = parseFloat(svg.getAttribute('viewBox')?.split(' ')[2] ?? '320');
  const half = w / 2;
  const tipX = Math.min(vbW - half - 4, Math.max(half + 4, cx));
  const off = tipX - cx;
  bg.setAttribute('x',      String(off - half));
  bg.setAttribute('y',      String(-h - 8));
  bg.setAttribute('width',  String(w));
  bg.setAttribute('height', String(h));
  txt.setAttribute('x', String(off));
  txt.setAttribute('y', String(-13));
  tip.setAttribute('transform', `translate(${cx},${cy})`);
  tip.style.display = '';
};

(window as any).hideBilTip = function(el: SVGCircleElement) {
  const tip = el.closest('svg')?.querySelector('.bil-tip') as SVGGElement | null;
  if (tip) tip.style.display = 'none';
};

// ── Graphique solde jour par jour ────────────────────────────

function buildDailyBalanceChart(
  data:      AppData,
  accountId: AccountId,
  month:     MonthKey,
  mode:      'reel' | 'previsionnel' = 'reel'
): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayStr    = localIsoDate();
  const isCurrentMonth = month === localMonthKey();

  const anchor  = data.anchors.find(a => a.accountId === accountId);
  const prevMk  = prevMonth(month);
  const nonPlanned = data.txs.filter(t => t.accountId === accountId && !t.planned);

  let startBal = 0;
  if (anchor) {
    const prev = computeBalance(prevMk, anchor, nonPlanned);
    if (prev !== null) startBal = prev;
  }

  const planned = mode === 'previsionnel'
    ? data.txs.filter(t => t.accountId === accountId && t.planned && t.date.startsWith(month))
    : [];

  const monthTxs = [...nonPlanned.filter(t => t.date.startsWith(month)), ...planned]
    .sort((a, b) => a.date.localeCompare(b.date));

  const lastVisibleDay = (isCurrentMonth && mode === 'reel')
    ? parseInt(todayStr.split('-')[2]!)
    : daysInMonth;

  const days: { day: number; balance: number }[] = [];
  let running = startBal;
  for (let d = 1; d <= lastVisibleDay; d++) {
    const dayStr = `${month}-${String(d).padStart(2, '0')}`;
    for (const tx of monthTxs.filter(t => t.date === dayStr)) {
      running += (tx.kind === 'income' || tx.kind === 'transfer_in') ? tx.amountCents : -tx.amountCents;
    }
    days.push({ day: d, balance: running });
  }

  if (!days.length) return '<div style="color:var(--text3);font-size:12px;text-align:center;padding:16px 0">Pas de données</div>';

  const balances = days.map(d => d.balance);
  const minVal   = Math.min(0, ...balances);
  const maxVal   = Math.max(...balances);
  const range    = maxVal - minVal || 1;

  const W=320, H=160, ml=40, mr=8, mt=12, mb=20;
  const ch = H - mt - mb;
  const f2 = (v: number) => +v.toFixed(2);
  const xPos = (day: number) => ml + (day - 1) / Math.max(lastVisibleDay - 1, 1) * (W - ml - mr);
  const yPos = (v: number)   => f2(mt + ch - ((v - minVal) / range) * ch);
  // Brider zy dans les limites du chart (évite le débordement quand 0 < minVal)
  const zy = Math.min(mt + ch, Math.max(mt, f2(yPos(0))));

  let s = `<svg width="100%" viewBox="0 0 ${W} ${H}" style="overflow:visible;display:block;">`;

  // clipPath pour aire et ligne
  s += `<defs><clipPath id="daily-clip"><rect x="${ml}" y="${mt}" width="${W-ml-mr}" height="${ch}"/></clipPath></defs>`;

  // Grille 3 lignes
  const gridVals = [minVal, (minVal + maxVal) / 2, maxVal];
  gridVals.forEach(v => {
    const gy = f2(yPos(v));
    const isZ = Math.abs(v) < range * 0.02;
    s += `<line x1="${ml}" y1="${gy}" x2="${W-mr}" y2="${gy}" stroke="${isZ ? '#9ca3af' : '#e4e6ea'}" stroke-width="${isZ ? 1.5 : 1}" ${isZ ? 'stroke-dasharray="4,3"' : ''} pointer-events="none"/>`;
    s += `<text x="${ml-4}" y="${f2(gy+3.5)}" text-anchor="end" font-size="8" fill="#9ca3af">${chartLbl(v/100)}</text>`;
  });

  // Aire colorée + ligne (clippées dans le chart)
  if (days.length > 1) {
    const pts = days.map(d => `${f2(xPos(d.day))},${yPos(d.balance)}`);
    const fx = f2(xPos(days[0]!.day)), lx = f2(xPos(days[days.length-1]!.day));
    const areaPath = `M${fx},${zy} L${pts.join(' L')} L${lx},${zy} Z`;
    const allPos = minVal >= 0;
    const allNeg = maxVal <= 0;
    const fillColor = allPos ? '#10b981' : allNeg ? '#ef4444' : '#6366f1';
    s += `<path d="${areaPath}" fill="${fillColor}" opacity="0.15" clip-path="url(#daily-clip)"/>`;
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="#00857a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#daily-clip)"/>`;

    if (isCurrentMonth || mode === 'previsionnel') {
      const last = days[days.length - 1]!;
      s += `<circle cx="${f2(xPos(last.day))}" cy="${yPos(last.balance)}" r="4" fill="#00857a" stroke="#fff" stroke-width="1.5"/>`;
    }

    // Tooltips au survol
    days.forEach(d => {
      const x   = f2(xPos(d.day));
      const y2  = yPos(d.balance);
      const tip = (d.balance >= 0 ? '+' : '') + fmtShort(d.balance);
      s += `<circle cx="${x}" cy="${y2}" r="8" fill="transparent" style="cursor:pointer;" onmouseenter="showBilTip(this,${x},${y2},'${tip}')" onmouseleave="hideBilTip(this)"/>`;
    });
    s += `<g class="bil-tip" style="display:none;pointer-events:none;">
  <rect class="bil-tip-bg" rx="5" fill="#1e293b"/>
  <text class="bil-tip-txt" text-anchor="middle" font-size="10" font-weight="600" fill="#fff"/>
</g>`;
  }

  // Labels jours : 1, 5, 10, 15, 20, 25, dernier
  const labelDays = [1, 5, 10, 15, 20, 25, lastVisibleDay];
  for (const d of [...new Set(labelDays)]) {
    if (d > lastVisibleDay) continue;
    s += `<text x="${f2(xPos(d))}" y="${H-4}" text-anchor="middle" font-size="9" fill="#9ca3af">${d}</text>`;
  }

  s += '</svg>';
  if (!anchor) {
    s += '<div style="font-size:10px;color:var(--text3);text-align:center;margin-top:4px;font-style:italic;">Définissez un solde réel dans Analyse pour les valeurs exactes</div>';
  }
  return s;
}

// ── Helpers ───────────────────────────────────────────────────

function monthLabel(mk: MonthKey): string {
  const [y, m] = mk.split('-').map(Number) as [number, number];
  const lbl = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return lbl.charAt(0).toUpperCase() + lbl.slice(1);
}

function hexDarken(hex: string, factor: number): string {
  const h=hex.replace('#','');
  const r=parseInt(h.slice(0,2),16), g=parseInt(h.slice(2,4),16), b=parseInt(h.slice(4,6),16);
  return `rgb(${Math.round(r*factor)},${Math.round(g*factor)},${Math.round(b*factor)})`;
}

function fmtShort(cents: number): string {
  const v = cents / 100;
  return v.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + '\u00a0€';
}

function chartLbl(v: number): string {
  const n = Math.round(v);
  const sign = n >= 0 ? '+' : '';
  return sign + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
}

function vsDelta(cur: number, prev: number, invertColor: boolean): string {
  if (!prev) return '';
  const delta = cur - prev;
  const pct   = Math.round(Math.abs(delta) / prev * 100);
  const up    = delta >= 0;
  const good  = invertColor ? !up : up;
  const color = good ? 'var(--green)' : '#c8102e';
  return `<span style="color:${color};font-size:10px;">${up?'▲':'▼'}${pct}%</span>`;
}

function pastMonths(current: MonthKey, n: number): MonthKey[] {
  const [y, m] = current.split('-').map(Number) as [number, number];
  const result: MonthKey[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    result.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}` as MonthKey);
  }
  return result;
}

function prevMK(mk: MonthKey): MonthKey {
  const [y, m] = mk.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}` as MonthKey;
}

function fmtDayMonth(iso: string): string {
  const parts = iso.split('-');
  return `${parts[2]}/${parts[1]}`;
}

// ── Donut interactif ──────────────────────────────────────────

export function selectDonutCat(catId: string) {
  const panel = document.getElementById('donut-tx-panel');
  if (!panel || !_ctxData) return;
  if (_selectedDonutCat === catId) {
    _selectedDonutCat = null;
    panel.style.display = 'none';
    document.querySelectorAll<HTMLElement>('.legend-item[data-cat]').forEach(el => { el.style.background = ''; });
    return;
  }
  _selectedDonutCat = catId;
  document.querySelectorAll<HTMLElement>('.legend-item[data-cat]').forEach(el => { el.style.background = ''; });
  const legEl = document.getElementById(`donut-leg-${catId}`);
  if (legEl) {
    const catDef = catId === '__virement__' ? { color: '#6366f1' } : getCatDef(catId, _ctxData.customCats);
    legEl.style.background = catDef.color + '28';
  }
  const txs = _ctxData.txs.filter(t => {
    if (t.accountId !== _ctxAccountId) return false;
    if (!t.date.startsWith(_ctxMonth)) return false;
    if (_ctxMode === 'reel' && t.planned) return false;
    if (catId === '__virement__') return t.kind === 'transfer_out';
    return t.kind === 'expense' && t.cat === catId;
  }).sort((a, b) => b.date.localeCompare(a.date));
  const catDef = catId === '__virement__' ? { icon: '↔️', label: 'Virements' } : getCatDef(catId, _ctxData.customCats);
  panel.innerHTML = txs.length === 0
    ? `<div style="border-top:1px solid var(--border);margin-top:10px;padding-top:10px;color:var(--text3);font-size:12px;text-align:center;">Aucune transaction</div>`
    : `<div style="border-top:1px solid var(--border);margin-top:10px;padding-top:10px;">
        <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:8px;">${catDef.icon} ${catDef.label} — ${txs.length} transaction${txs.length > 1 ? 's' : ''}</div>
        ${txs.map(t => `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--border);">
          <div style="font-size:11px;color:var(--text3);white-space:nowrap;min-width:32px;">${fmtDayMonth(t.date)}</div>
          <div style="flex:1;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.desc}</div>
          <div style="font-size:13px;font-weight:700;color:#c8102e;white-space:nowrap;">-${fmtShort(t.amountCents)}</div>
        </div>`).join('')}
      </div>`;
  panel.style.display = 'block';
}

(window as any).selectDonutCat = selectDonutCat;
