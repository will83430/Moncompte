/* ═══════════════════════════════════════════════════════════════
   app.ts — Bootstrap : PIN → migration → lancement UI
   ═══════════════════════════════════════════════════════════════ */

import { Store } from '../storage/store';
import { migrateV1toV2 } from '../core/migrations';
import { AppData, Account, CustomCategory } from '../core/types';
import { Router } from './router';
import { PinUI } from './pin';
import { scheduleAutoBackup, restoreFromFilesystem } from '../services/backup';
import { scheduleAutoSync } from '../services/sync';
import { computeBalance } from '../core/balance';

// ── État global réactif ───────────────────────────────────────
// Un seul objet mutable, toutes les mutations passent par setState()
// En v5 : délègue au store réactif (signals)

import { appData as _appDataSignal, setAppData as _setAppData } from '../store';

let _state: AppData | null = null;

export function getState(): AppData {
  // Priorité au signal v5, fallback sur _state local
  const fromSignal = _appDataSignal.value;
  if (fromSignal) return fromSignal;
  if (!_state) throw new Error('App non initialisée');
  return _state;
}

export async function setState(next: AppData): Promise<void> {
  _state = next;
  await _setAppData(next);
  updateWidget(next);
}

export function updateWidget(data: AppData): void {
  try {
    const cap = (window as any).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    const plugin = cap.Plugins?.WidgetPlugin;
    if (!plugin) return;

    // Premier compte courant (checking) — indépendant de l'ID stocké
    const checkingAccount = data.accounts.find(a => a.type === 'checking');
    if (!checkingAccount) return;
    const accountId = checkingAccount.id;
    const month = new Date().toISOString().slice(0, 7);

    const txs = data.txs.filter(t =>
      t.accountId === accountId && t.date.startsWith(month) && !t.planned && !t.neutral
    );
    const inc = txs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
    const exp = txs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);

    const anchor = data.anchors.find(a => a.accountId === accountId);
    let displayBal = inc - exp;
    if (anchor) {
      const bal = computeBalance(month as any, anchor, data.txs);
      if (bal !== null) displayBal = bal;
    }

    const fmtW = (c: number) => {
      const v = c / 100;
      return v.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + '\u00a0€';
    };
    const sign = displayBal >= 0 ? '+' : '';
    const [y, m] = month.split('-').map(Number) as [number, number];
    const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

    // Transactions neutres réelles du mois (pour NEUTRES row + delta PRÉV.+N)
    const neutralTxs = data.txs.filter(t =>
      t.accountId === accountId && t.date.startsWith(month) && !t.planned && t.neutral
    );
    const neutralExp = neutralTxs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
    const neutralInc = neutralTxs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
    const neutralNet = neutralInc - neutralExp;
    const neutralLabel = neutralTxs.length > 0 ? (neutralNet >= 0 ? '+' : '') + fmtW(neutralNet) : '';

    // Transactions neutres planifiées du mois (pour delta PRÉV.+N)
    const plannedNeutralTxs = data.txs.filter(t =>
      t.accountId === accountId && t.date.startsWith(month) && t.planned && t.neutral
    );
    const plannedNeutralExp = plannedNeutralTxs.filter(t => t.kind === 'expense' || t.kind === 'transfer_out').reduce((s, t) => s + t.amountCents, 0);
    const plannedNeutralInc = plannedNeutralTxs.filter(t => t.kind === 'income'  || t.kind === 'transfer_in').reduce((s, t) => s + t.amountCents, 0);
    const plannedNeutralNet = plannedNeutralInc - plannedNeutralExp;

    // Prévision fin de mois (neutres exclues)
    const txsAvecPlanif = data.txs.filter(t => !t.neutral).map(t => t.planned ? { ...t, planned: false } : t);
    const prevBal = anchor ? computeBalance(month as any, anchor, txsAvecPlanif) : null;
    const prevBalStr = prevBal !== null ? (prevBal >= 0 ? '+' : '') + fmtW(prevBal) : '—';

    // Prévision fin de mois (neutres incluses) = prévision + delta neutres du mois
    const prevBalN = prevBal !== null ? prevBal + neutralNet + plannedNeutralNet : null;
    const prevBalNStr = prevBalN !== null ? (prevBalN >= 0 ? '+' : '') + fmtW(prevBalN) : '—';

    plugin.updateWidget({
      month:                 label.charAt(0).toUpperCase() + label.slice(1),
      balance:               sign + fmtW(displayBal),
      prevBalance:           prevBalStr,
      prevBalanceWithNeutral: prevBalNStr,
      income:                fmtW(inc),
      expenses:              fmtW(exp),
      neutralLabel,
      negative:              displayBal < 0,
      prevNegative:          prevBal !== null && prevBal < 0,
      prevNegativeWithNeutral: prevBalN !== null && prevBalN < 0,
    });
  } catch { /* widget non dispo */ }
}

// ── Bootstrap ─────────────────────────────────────────────────

export async function boot(): Promise<void> {
  const pin = await PinUI.prompt();
  if (!pin) return; // ne devrait pas arriver

  // Premier lancement v2 : restauration Filesystem ou migration v1
  if (Store.isFirstLaunch()) {
    let initialData: AppData | undefined;

    // Priorité 1 : données v1 chiffrées dans localStorage (plus récentes)
    if (Store.hasV1Data()) {
      initialData = await migrateFromV1(pin);
    }
    // Priorité 2 : backup Filesystem si pas de données v1
    if (!initialData) {
      const fromFilesystem = await restoreFromFilesystem();
      if (fromFilesystem) initialData = fromFilesystem;
    }

    const ok = await Store.init(pin, initialData);
    if (!ok) {
      PinUI.showError('Erreur initialisation');
      return;
    }
  } else {
    const ok = await Store.init(pin);
    if (!ok) {
      PinUI.showError('PIN incorrect');
      return;
    }
  }

  _state = await Store.load();
  PinUI.hide();
  updateWidget(_state);
  Router.init(_state);
}

// ── Migration v1 → v2 ─────────────────────────────────────────

async function migrateFromV1(pin: string): Promise<AppData | undefined> {
  try {
    const v1data = await Store.loadV1Raw(pin);
    if (!v1data) return undefined;

    const balRefRaw = localStorage.getItem('mc4_balref');
    const accountsRaw = localStorage.getItem('mc4_accounts');
    const catsRaw = localStorage.getItem('mc4_cats');

    const balRef = balRefRaw ? JSON.parse(balRefRaw) : null;
    const accounts: Account[] = accountsRaw ? JSON.parse(accountsRaw) : [];
    const customCats: CustomCategory[] = catsRaw ? JSON.parse(catsRaw) : [];

    const migrated = migrateV1toV2({
      data: v1data as any,
      balRef,
      accounts,
      customCats,
    });

    // Nettoyage des clés v1 après migration réussie
    Store.cleanupV1();

    return migrated;
  } catch (e) {
    console.error('Migration v1→v2 échouée:', e);
    return undefined;
  }
}
