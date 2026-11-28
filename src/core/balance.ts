/* ═══════════════════════════════════════════════════════════════
   balance.ts — Calcul du solde bancaire
   Fonction PURE : aucun accès à l'état global, 100% testable
   ═══════════════════════════════════════════════════════════════ */

import { BalanceAnchor, MonthKey, Transaction } from './types';
import { localMonthKey } from './dates';

// ── Helpers MonthKey ──────────────────────────────────────────

export function monthToInt(mk: MonthKey): number {
  const [y, m] = mk.split('-').map(Number) as [number, number];
  return y * 12 + m;
}

export function intToMonth(n: number): MonthKey {
  const y = Math.floor((n - 1) / 12);
  const m = ((n - 1) % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}` as MonthKey;
}

export function prevMonth(mk: MonthKey): MonthKey {
  return intToMonth(monthToInt(mk) - 1);
}

export function nextMonth(mk: MonthKey): MonthKey {
  return intToMonth(monthToInt(mk) + 1);
}

export function currentMonthKey(): MonthKey {
  return localMonthKey() as MonthKey;
}

// ── Calcul du bilan mensuel ───────────────────────────────────

function monthBilan(mk: MonthKey, accountId: string, txs: Transaction[]): number {
  const monthly = txs.filter(t =>
    t.accountId === accountId &&
    t.date.startsWith(mk) &&
    !t.planned
  );
  const inc = monthly
    .filter(t => t.kind === 'income' || t.kind === 'transfer_in')
    .reduce((s, t) => s + t.amountCents, 0);
  const exp = monthly
    .filter(t => t.kind === 'expense' || t.kind === 'transfer_out')
    .reduce((s, t) => s + t.amountCents, 0);
  return inc - exp;
}

// ── Fonction principale ───────────────────────────────────────

/**
 * Calcule le solde bancaire estimé pour un mois donné.
 *
 * @param targetMonth  Le mois cible (YYYY-MM)
 * @param anchor       La référence connue : solde exact à la fin d'un mois passé
 * @param txs          Toutes les transactions (filtrées par compte en interne)
 * @returns            Solde en centimes, ou null si pas d'ancre
 */
export function computeBalance(
  targetMonth: MonthKey,
  anchor:      BalanceAnchor | null | undefined,
  txs:         Transaction[]
): number | null {
  if (!anchor) return null;

  const { amountCents, month: anchorMonth, accountId } = anchor;

  if (targetMonth === anchorMonth) return amountCents;

  const anchorN = monthToInt(anchorMonth);
  const targetN = monthToInt(targetMonth);
  const step    = targetN > anchorN ? 1 : -1;

  let balance = amountCents;

  if (step > 0) {
    // Avance : on ajoute le bilan de chaque mois entre ancre+1 et target
    for (let n = anchorN + 1; n <= targetN; n++) {
      balance += monthBilan(intToMonth(n), accountId, txs);
    }
  } else {
    // Recule : on soustrait le bilan de chaque mois entre ancre et target+1
    for (let n = anchorN; n > targetN; n--) {
      balance -= monthBilan(intToMonth(n), accountId, txs);
    }
  }

  return balance;
}

// ── Bilan mensuel pour compte crédit (logique inversée) ───────

function monthCreditBilan(mk: MonthKey, accountId: string, txs: Transaction[]): number {
  const monthly = txs.filter(t =>
    t.accountId === accountId &&
    t.date.startsWith(mk) &&
    !t.planned
  );
  // Pour un crédit : remboursements réduisent la dette, nouveaux emprunts l'augmentent
  const rembourse = monthly
    .filter(t => t.kind === 'expense' || t.kind === 'transfer_in')
    .reduce((s, t) => s + t.amountCents, 0);
  const emprunte = monthly
    .filter(t => t.kind === 'income' || t.kind === 'transfer_out')
    .reduce((s, t) => s + t.amountCents, 0);
  return rembourse - emprunte; // positif = dette réduite
}

/**
 * Calcule le restant à payer pour un compte crédit à un mois donné.
 * L'ancre représente le restant à payer connu à la fin d'un mois.
 */
export function computeCreditBalance(
  targetMonth: MonthKey,
  anchor:      BalanceAnchor | null | undefined,
  txs:         Transaction[]
): number | null {
  if (!anchor) return null;

  const { amountCents, month: anchorMonth, accountId } = anchor;

  if (targetMonth === anchorMonth) return amountCents;

  const anchorN = monthToInt(anchorMonth);
  const targetN = monthToInt(targetMonth);
  const step    = targetN > anchorN ? 1 : -1;

  let balance = amountCents;

  if (step > 0) {
    for (let n = anchorN + 1; n <= targetN; n++) {
      balance -= monthCreditBilan(intToMonth(n), accountId, txs);
    }
  } else {
    for (let n = anchorN; n > targetN; n--) {
      balance += monthCreditBilan(intToMonth(n), accountId, txs);
    }
  }

  return Math.max(0, balance);
}

/**
 * Calcule le solde prévu en incluant les transactions planifiées.
 * Utilisé en mode "Prévision".
 */
export function computeProjectedBalance(
  targetMonth: MonthKey,
  anchor:      BalanceAnchor | null | undefined,
  txs:         Transaction[]
): number | null {
  if (!anchor) return null;

  // Solde réel
  const realBalance = computeBalance(targetMonth, anchor, txs);
  if (realBalance === null) return null;

  // Ajouter les transactions prévues du mois cible (income/expense + transfer_in/out)
  const planned = txs.filter(t =>
    t.accountId === anchor.accountId &&
    t.date.startsWith(targetMonth) &&
    t.planned
  );

  const plannedInc = planned
    .filter(t => t.kind === 'income' || t.kind === 'transfer_in')
    .reduce((s, t) => s + t.amountCents, 0);
  const plannedExp = planned
    .filter(t => t.kind === 'expense' || t.kind === 'transfer_out')
    .reduce((s, t) => s + t.amountCents, 0);

  return realBalance + plannedInc - plannedExp;
}
