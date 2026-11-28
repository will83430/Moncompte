import { describe, it, expect } from 'vitest';
import {
  addTransaction, updateTransaction, deleteTransaction,
  confirmTransaction, revertToPlanned,
  addTransfer, removeTransfer,
  addRecurring, generatePlannedFromRecs,
  setAnchor, getAnchor,
  deleteAccountData,
  getMonthSummary, getBankBalance, getProjectedBalance,
} from '../../src/core/service';
import { AppData, AccountId, MonthKey, TxId, IsoDate } from '../../src/core/types';

// ── Helpers ───────────────────────────────────────────────────

const CC     = 'cc'     as AccountId;
const LIVRET = 'livret' as AccountId;

function emptyData(): AppData {
  return { version: 2, txs: [], recs: [], accounts: [], anchors: [], customCats: [], budget: 0, goals: [] };
}

function incomeTx(amountCents: number, date: string, planned = false) {
  return {
    accountId: CC, date: date as IsoDate,
    amountCents, kind: 'income' as const,
    cat: 'salaire', desc: 'test', planned, recurring: false,
  };
}

function expenseTx(amountCents: number, date: string, planned = false) {
  return {
    accountId: CC, date: date as IsoDate,
    amountCents, kind: 'expense' as const,
    cat: 'courses', desc: 'test', planned, recurring: false,
  };
}

// ── addTransaction ────────────────────────────────────────────

describe('addTransaction', () => {
  it('ajoute une transaction avec id généré', () => {
    const data = addTransaction(emptyData(), incomeTx(100000, '2025-03-01'));
    expect(data.txs).toHaveLength(1);
    expect(data.txs[0]?.id).toBeDefined();
  });

  it('ne mute pas l\'original', () => {
    const original = emptyData();
    addTransaction(original, incomeTx(100000, '2025-03-01'));
    expect(original.txs).toHaveLength(0);
  });
});

// ── updateTransaction ─────────────────────────────────────────

describe('updateTransaction', () => {
  it('met à jour uniquement la transaction ciblée', () => {
    let data = addTransaction(emptyData(), incomeTx(100000, '2025-03-01'));
    data = addTransaction(data, incomeTx(200000, '2025-03-02'));
    const id = data.txs[0]!.id;
    data = updateTransaction(data, id, { amountCents: 150000 });
    expect(data.txs[0]?.amountCents).toBe(150000);
    expect(data.txs[1]?.amountCents).toBe(200000);
  });
});

// ── confirmTransaction / revertToPlanned ──────────────────────

describe('confirmTransaction', () => {
  it('passe planned false', () => {
    let data = addTransaction(emptyData(), incomeTx(100000, '2025-03-01', true));
    const id = data.txs[0]!.id;
    data = confirmTransaction(data, id);
    expect(data.txs[0]?.planned).toBe(false);
  });
});

describe('revertToPlanned', () => {
  it('remet planned true', () => {
    let data = addTransaction(emptyData(), incomeTx(100000, '2025-03-01', false));
    const id = data.txs[0]!.id;
    data = revertToPlanned(data, id);
    expect(data.txs[0]?.planned).toBe(true);
  });
});

// ── addTransfer / removeTransfer ──────────────────────────────

describe('addTransfer', () => {
  it('ajoute deux transactions liées', () => {
    const data = addTransfer(emptyData(), {
      fromAccountId: CC, toAccountId: LIVRET,
      amountCents: 50000, date: '2025-03-01' as IsoDate, desc: 'Virement'
    });
    expect(data.txs).toHaveLength(2);
    expect(data.txs[0]?.kind).toBe('transfer_out');
    expect(data.txs[1]?.kind).toBe('transfer_in');
    expect(data.txs[0]?.transferId).toBe(data.txs[1]?.transferId);
  });
});

describe('removeTransfer', () => {
  it('supprime les deux jambes', () => {
    let data = addTransfer(emptyData(), {
      fromAccountId: CC, toAccountId: LIVRET,
      amountCents: 50000, date: '2025-03-01' as IsoDate, desc: 'test'
    });
    const transferId = data.txs[0]!.transferId!;
    data = removeTransfer(data, transferId);
    expect(data.txs).toHaveLength(0);
  });
});

// ── generatePlannedFromRecs ───────────────────────────────────

describe('generatePlannedFromRecs', () => {
  it('génère une transaction planifiée par récurrente', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'expense', amountCents: 999,
      desc: 'Netflix', cat: 'loisirs', dayOfMonth: 15, active: true,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(1);
    expect(data.txs[0]?.planned).toBe(true);
    expect(data.txs[0]?.date).toBe('2025-03-15');
    expect(data.txs[0]?.amountCents).toBe(999);
  });

  it('ne génère pas deux fois pour le même mois', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'expense', amountCents: 999,
      desc: 'Netflix', cat: 'loisirs', dayOfMonth: 15, active: true,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(1);
  });

  it('ignore les récurrentes inactives', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'expense', amountCents: 999,
      desc: 'Netflix', cat: 'loisirs', dayOfMonth: 15, active: false,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(0);
  });

  it('transfer : génère transfer_out + transfer_in avec même transferId', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'transfer', amountCents: 100000,
      desc: 'Virement livret', cat: 'virement', dayOfMonth: 5,
      active: true, toAccountId: LIVRET,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(2);
    const out = data.txs.find(t => t.kind === 'transfer_out');
    const inn = data.txs.find(t => t.kind === 'transfer_in');
    expect(out).toBeDefined();
    expect(inn).toBeDefined();
    expect(out?.accountId).toBe(CC);
    expect(inn?.accountId).toBe(LIVRET);
    expect(out?.transferId).toBe(inn?.transferId);
    expect(out?.amountCents).toBe(100000);
    expect(out?.date).toBe('2025-03-05');
    expect(out?.planned).toBe(true);
    expect(out?.recId).toBe(inn?.recId);
  });

  it('transfer : ne génère pas en double si la jambe source existe déjà', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'transfer', amountCents: 100000,
      desc: 'Virement livret', cat: 'virement', dayOfMonth: 5,
      active: true, toAccountId: LIVRET,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(2);
  });

  it('transfer : skip silencieux si toAccountId absent', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'transfer', amountCents: 100000,
      desc: 'Virement orphelin', cat: 'virement', dayOfMonth: 5,
      active: true,
      // toAccountId intentionnellement absent
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs).toHaveLength(0);
  });

  it('transfer : alreadyExists ne se base que sur la jambe source (accountId)', () => {
    let data = addRecurring(emptyData(), {
      accountId: CC, kind: 'transfer', amountCents: 50000,
      desc: 'Test', cat: 'virement', dayOfMonth: 1,
      active: true, toAccountId: LIVRET,
    });
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    // Simuler suppression de la jambe transfer_out (côté source)
    const inn = data.txs.find(t => t.kind === 'transfer_in')!;
    data = { ...data, txs: [inn] }; // ne garde que transfer_in
    // La régénération doit recréer les deux jambes car la jambe source (CC) est absente
    data = generatePlannedFromRecs(data, '2025-03' as MonthKey, CC);
    expect(data.txs.filter(t => t.kind === 'transfer_out')).toHaveLength(1);
  });
});

// ── setAnchor / getAnchor ────────────────────────────────────

describe('setAnchor', () => {
  it('crée une ancre', () => {
    const data = setAnchor(emptyData(), CC, 173343, '2026-02' as MonthKey);
    const anchor = getAnchor(data, CC);
    expect(anchor?.amountCents).toBe(173343);
    expect(anchor?.month).toBe('2026-02');
  });

  it('remplace l\'ancre existante', () => {
    let data = setAnchor(emptyData(), CC, 100000, '2026-01' as MonthKey);
    data = setAnchor(data, CC, 200000, '2026-02' as MonthKey);
    expect(data.anchors).toHaveLength(1);
    expect(data.anchors[0]?.amountCents).toBe(200000);
  });
});

// ── deleteAccountData ─────────────────────────────────────────

describe('deleteAccountData', () => {
  it('supprime txs, recs et anchors du compte', () => {
    let data = addTransaction(emptyData(), incomeTx(100000, '2025-03-01'));
    data = addTransaction(data, { ...incomeTx(50000, '2025-03-01'), accountId: LIVRET });
    data = setAnchor(data, CC, 100000, '2025-02' as MonthKey);
    data = deleteAccountData(data, CC);

    expect(data.txs.every(t => t.accountId !== CC)).toBe(true);
    expect(data.anchors.every(a => a.accountId !== CC)).toBe(true);
    expect(data.txs).toHaveLength(1); // livret reste
  });
});

// ── getMonthSummary ───────────────────────────────────────────

describe('getMonthSummary', () => {
  it('calcule revenus/dépenses réels', () => {
    let data = addTransaction(emptyData(), incomeTx(200000, '2025-03-01'));
    data = addTransaction(data, expenseTx(80000, '2025-03-15'));
    data = addTransaction(data, expenseTx(30000, '2025-03-15', true)); // planned ignoré en reel

    const summary = getMonthSummary(data, '2025-03' as MonthKey, CC, 'reel');
    expect(summary.incomeCents).toBe(200000);
    expect(summary.expenseCents).toBe(80000);
    expect(summary.bilanCents).toBe(120000);
  });

  it('inclut les prévus en mode previsionnel', () => {
    let data = addTransaction(emptyData(), incomeTx(200000, '2025-03-01'));
    data = addTransaction(data, expenseTx(30000, '2025-03-15', true));

    const summary = getMonthSummary(data, '2025-03' as MonthKey, CC, 'previsionnel');
    expect(summary.expenseCents).toBe(30000);
  });
});

// ── getBankBalance / getProjectedBalance ──────────────────────

describe('getBankBalance', () => {
  it('retourne null sans ancre', () => {
    expect(getBankBalance(emptyData(), '2025-03' as MonthKey, CC)).toBeNull();
  });

  it('calcule le solde depuis l\'ancre', () => {
    let data = setAnchor(emptyData(), CC, 100000, '2025-01' as MonthKey);
    data = addTransaction(data, incomeTx(200000, '2025-02-01'));
    expect(getBankBalance(data, '2025-02' as MonthKey, CC)).toBe(300000);
  });
});

// ── Planifiées en retard ──────────────────────────────────────

import { getOverduePlanned, postponePlanned } from '../../src/core/service';

describe('getOverduePlanned', () => {
  it('ne retient que les planifiées des mois passés du compte', () => {
    let data = emptyData();
    data = addTransaction(data, expenseTx(520,  '2026-09-30', true));   // en retard
    data = addTransaction(data, expenseTx(3391, '2026-10-05', true));   // en retard
    data = addTransaction(data, expenseTx(1000, '2026-11-02', true));   // mois courant : pas en retard
    data = addTransaction(data, expenseTx(2000, '2026-09-10', false));  // réelle : ignorée
    data = addTransaction(data, { ...expenseTx(700, '2026-08-01', true), accountId: LIVRET }); // autre compte

    const overdue = getOverduePlanned(data, CC, '2026-11' as MonthKey);
    expect(overdue.map(t => t.amountCents)).toEqual([520, 3391]);
  });
});

describe('postponePlanned', () => {
  it('déplace la date et la tx reste planifiée', () => {
    const data = addTransaction(emptyData(), expenseTx(520, '2026-09-30', true));
    const id = data.txs[0]!.id;
    const next = postponePlanned(data, id, '2026-11-28' as IsoDate);
    expect(next.txs[0]!.date).toBe('2026-11-28');
    expect(next.txs[0]!.planned).toBe(true);
  });

  it('déplace les deux jambes d\'un virement', () => {
    const data = addTransfer(emptyData(), {
      fromAccountId: CC, toAccountId: LIVRET, amountCents: 5000,
      date: '2026-09-15' as IsoDate, desc: 'épargne', planned: true,
    });
    const next = postponePlanned(data, data.txs[0]!.id, '2026-11-28' as IsoDate);
    expect(next.txs.map(t => t.date)).toEqual(['2026-11-28', '2026-11-28']);
  });
});
