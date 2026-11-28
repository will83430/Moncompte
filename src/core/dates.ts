/* ═══════════════════════════════════════════════════════════════
   dates.ts — Dates calendaires en HEURE LOCALE
   Ne jamais utiliser toISOString().slice(...) pour obtenir le jour
   ou le mois courant : toISOString() est en UTC, donc entre minuit
   et 1 h (2 h en été) en France il renvoie la veille, et le 1er du
   mois il renvoie le mois précédent.
   ═══════════════════════════════════════════════════════════════ */

const pad = (n: number) => String(n).padStart(2, '0');

/** Date locale au format YYYY-MM-DD */
export function localIsoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Mois local au format YYYY-MM */
export function localMonthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
