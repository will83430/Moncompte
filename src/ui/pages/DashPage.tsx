import { h, Fragment } from 'preact';
import { useState, useMemo, useCallback } from 'preact/hooks';
import { useSignal } from '../hooks/useSignal';
import { appData, currentAccountId, currentViewMonth, currentViewMode, setAppData, navigate } from '../../store';
import { confirmTransaction, deleteTransaction, removeTransfer, getOverduePlanned, postponePlanned } from '../../core/service';
import { currentMonthKey } from '../../core/balance';
import { localIsoDate } from '../../core/dates';
import { getCatDef } from '../../core/categories';
import { fmt, fmtDateShort } from '../format';
import { toast } from '../toast';
import type { AccountId, IsoDate, MonthKey, Transaction, TxId } from '../../core/types';


// ── DashPage ──────────────────────────────────────────────────

export function DashPage() {
  const data      = useSignal(appData)!;
  const accountId = useSignal(currentAccountId) as AccountId;
  const month     = useSignal(currentViewMonth) as MonthKey;
  const mode      = useSignal(currentViewMode);

  const [search, setSearch] = useState('');

  const account = data.accounts.find(a => a.id === accountId);

  // ── Actions ─────────────────────────────────────────────────

  const confirmTx = useCallback(async (id: TxId) => {
    await setAppData(confirmTransaction(data, id));
    toast('✓ Transaction validée');
  }, [data]);

  const deleteTx = useCallback(async (id: TxId) => {
    const tx = data.txs.find(t => t.id === id);
    if (!tx) return;
    const next = tx.transferId ? removeTransfer(data, tx.transferId) : deleteTransaction(data, id);
    await setAppData(next);
    toast('✓ Transaction supprimée');
  }, [data]);

  const postponeTx = useCallback(async (id: TxId) => {
    await setAppData(postponePlanned(data, id, localIsoDate() as IsoDate));
    toast('✓ Reportée à aujourd\'hui');
  }, [data]);

  // Planifiées des mois passés : elles ne comptent plus dans la prévision
  const overdue = useMemo(
    () => getOverduePlanned(data, accountId, currentMonthKey()),
    [data, accountId],
  );
  const [showOverdue, setShowOverdue] = useState(false);
  // Mois concernés (YYYY-MM), du plus ancien au plus récent
  const overdueMonths = useMemo(
    () => [...new Set(overdue.map(t => t.date.slice(0, 7)))].sort(),
    [overdue],
  );

  // ── Transactions filtrées ────────────────────────────────────

  const txs = useMemo(() => {
    let list = data.txs
      .filter(t => t.accountId === accountId && t.date.startsWith(month))
      .filter(t => mode === 'previsionnel' ? true : !t.planned)
      .sort((a, b) => b.date.localeCompare(a.date));

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(t => {
        const cat = getCatDef(t.cat, data.customCats);
        return t.desc.toLowerCase().includes(q) || cat.label.toLowerCase().includes(q);
      });
    }
    return list;
  }, [data, accountId, month, mode, search]);

  // Regrouper par date
  const byDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of txs) {
      const g = map.get(t.date) ?? [];
      g.push(t);
      map.set(t.date, g);
    }
    return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [txs]);

  // Bannière récurrentes en attente
  const pendingRecs = useMemo(() => {
    if (mode !== 'previsionnel' || month <= currentMonthKey()) return [];
    return data.recs.filter(r =>
      r.accountId === accountId && r.active &&
      !data.txs.some(t => t.recId === r.id && t.date.startsWith(month))
    );
  }, [data, accountId, month, mode]);

  const monthLabel = (m: string) => {
    const [y, mo] = m.split('-').map(Number) as [number, number];
    const lbl = new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    return lbl.charAt(0).toUpperCase() + lbl.slice(1);
  };
  const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number) as [number, number]; const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const nextMonthFn = (m: string) => { const [y, mo] = m.split('-').map(Number) as [number, number]; const d = new Date(y, mo, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  return (
    <div class="section active" id="sec-dash">
      {/* ── Mois ── */}
      <div class="month-nav">
        <button onClick={() => { currentViewMonth.value = prevMonth(month); }}>‹</button>
        <span>{monthLabel(month)}</span>
        <button onClick={() => { currentViewMonth.value = nextMonthFn(month); }}>›</button>
      </div>

      {/* ── Recherche ── */}
      <div class="tx-search-wrap">
        <input
          type="search"
          placeholder="🔍 Rechercher…"
          value={search}
          onInput={e => setSearch((e.target as HTMLInputElement).value)}
        />
      </div>

      {/* Bannière planifiées en retard */}
      {overdue.length > 0 && (
        <div class="overdue-banner">
          <button class="overdue-head" onClick={() => setShowOverdue(!showOverdue)}>
            <span>
              ⚠️ {overdue.length} planifiée{overdue.length > 1 ? 's' : ''} en retard
              <span class="overdue-months">
                {' en '}
                {overdueMonths.map((m, i) => (
                  <Fragment key={m}>
                    {i > 0 && (i === overdueMonths.length - 1 ? ' et ' : ', ')}
                    <span
                      class={`overdue-month${m === month && mode === 'previsionnel' ? ' current' : ''}`}
                      title="Afficher ce mois en mode Prévision"
                      onClick={e => {
                        e.stopPropagation();
                        currentViewMonth.value = m;
                        // Les planifiées ne sont visibles qu'en mode Prévision
                        currentViewMode.value  = 'previsionnel';
                      }}
                    >{monthLabel(m).toLowerCase()}</span>
                  </Fragment>
                ))}
              </span>
            </span>
            <span class="overdue-toggle">{showOverdue ? '▲' : '▼'}</span>
          </button>
          {showOverdue && (
            <div class="overdue-list">
              <div class="overdue-hint">
                Leur mois est passé : elles ne comptent plus dans la prévision. Valide-les si le paiement a eu lieu, sinon supprime-les ou reporte-les à aujourd'hui.
              </div>
              {overdue.map(t => (
                <div class="overdue-row" key={t.id}>
                  <div class="overdue-info">
                    <div class="overdue-desc">{t.desc || getCatDef(t.cat, data.customCats).label}</div>
                    <div class="overdue-meta">{fmtDateShort(t.date)} · {(t.kind === 'income' || t.kind === 'transfer_in') ? '+' : '-'}{fmt(t.amountCents)}</div>
                  </div>
                  <button class="overdue-btn ok"   title="Valider (le paiement a eu lieu)" onClick={() => confirmTx(t.id)}>✓</button>
                  <button class="overdue-btn move" title="Reporter à aujourd'hui"           onClick={() => postponeTx(t.id)}>↻</button>
                  <button class="overdue-btn del"  title="Supprimer"
                    onClick={() => { if (confirm(`Supprimer « ${t.desc} » du ${fmtDateShort(t.date)} ?`)) deleteTx(t.id); }}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bannière récurrentes */}
      {pendingRecs.length > 0 && (
        <div style="background:var(--orange-bg);border:1px solid rgba(217,119,6,.2);border-radius:var(--radius);padding:10px 14px;margin:8px 14px;font-size:13px;color:var(--orange);font-weight:500;">
          ⏳ {pendingRecs.length} récurrente{pendingRecs.length > 1 ? 's' : ''} à importer
        </div>
      )}

      {/* ── Transactions ── */}
      <div id="tx-list">
        {byDate.length === 0 ? (
          <div class="tx-empty">
            {search ? `Aucun résultat pour « ${search} »` : 'Aucune transaction ce mois-ci'}
          </div>
        ) : (
          byDate.map(([date, group]) => (
            <Fragment key={date}>
              <div class="s-title">{fmtDateShort(date)}</div>
              {group.map(t => (
                <TxItem
                  key={t.id}
                  tx={t}
                  customCats={data.customCats}
                  accountType={account?.type}
                  onConfirm={confirmTx}
                  onDelete={deleteTx}
                />
              ))}
            </Fragment>
          ))
        )}
      </div>
    </div>
  );
}

// ── TxItem ────────────────────────────────────────────────────

function TxItem({ tx, customCats, accountType, onConfirm, onDelete }: {
  tx: Transaction,
  customCats: ReturnType<typeof getCatDef>[],
  accountType?: string,
  onConfirm: (id: TxId) => void,
  onDelete:  (id: TxId) => void,
}) {
  // Pour un compte crédit, transfer_in = remboursement = négatif (comme expense)
  const isIncome   = accountType === 'credit'
    ? (tx.kind === 'income' || tx.kind === 'transfer_out')
    : (tx.kind === 'income' || tx.kind === 'transfer_in');
  const isTransfer = tx.kind === 'transfer_out' || tx.kind === 'transfer_in';
  const cat        = getCatDef(tx.cat, customCats as any);
  const icoColor   = cat.color + '22';
  const sign       = isIncome ? '+' : '-';
  const amtCls     = isIncome ? 'inc' : 'exp';

  return (
    <div
      class={`tx-item${tx.planned ? ' tx-planned' : ''}`}
      onClick={() => import('../txModal').then(m => m.openTxModal(tx.id))}
    >
      {tx.planned && (
        <button
          class="tx-confirm"
          title="Valider"
          onClick={e => { e.stopPropagation(); onConfirm(tx.id); }}
        >✓</button>
      )}
      <div class="tx-ico" style={`background:${icoColor}${tx.planned ? ';opacity:.5' : ''}`}>{cat.icon}</div>
      <div class="tx-body">
        <div class="tx-desc">
          {tx.desc || cat.label}
          {tx.planned && <span class="badge-planned">Prévu</span>}
          {tx.neutral && <span class="badge-neutral">Neutre</span>}
        </div>
        <div class="tx-meta">
          {cat.label}
          {tx.recurring && <span class="badge-rec">↺</span>}
          {isTransfer  && <span class="badge-rec">↔</span>}
        </div>
      </div>
      <div class="tx-right">
        <div class={`tx-amt ${amtCls}${tx.planned ? ' opacity-50' : ''}`} style={tx.planned ? 'opacity:.5' : ''}>
          {sign}{fmt(tx.amountCents)}
        </div>
      </div>
      <button class="tx-del" onClick={e => { e.stopPropagation(); onDelete(tx.id); }}>✕</button>
    </div>
  );
}
