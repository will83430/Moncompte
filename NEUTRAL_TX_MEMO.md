# Mémo — Transaction neutre (portage depuis MoncomptePc)

## Concept

Une **transaction neutre** est une dépense prévue qu'on veut suivre sans qu'elle impacte
le solde prévu ni les statistiques. Cas typique : révision voiture, voyage ponctuel —
des dépenses réelles mais "hors budget courant".

Par défaut la case est **décochée** → les neutres sont exclues (vue optimiste).
Cochée → les neutres sont incluses (vue réaliste).

---

## 1. Modèle de données

Un seul champ optionnel sur `Transaction` :

```typescript
neutral?: boolean   // undefined / false = normale, true = neutre
```

Le format JSON est **déjà compatible** avec la version PC (même clé `mc5_data`).
Un fichier exporté depuis le PC contenant des neutres s'importe tel quel sur mobile.

---

## 2. Signal global

```typescript
// store ou équivalent mobile
export const showNeutrals = signal<boolean>(false);
```

`false` = décoché (défaut) — neutres exclues des calculs affichés.
`true`  = coché — neutres incluses partout.

---

## 3. Solde prévu (AppHeader / balance)

`computeProjectedBalance` (ou équivalent) **inclut toujours** les neutres dans son calcul
(elles restent des dépenses planifiées réelles). Le solde affiché corrige ensuite :

```typescript
// Transactions neutres planifiées du mois courant
const neutralTxs = (mode === 'previsionnel' && account.type === 'checking')
  ? txs.filter(t => t.date.startsWith(month) && t.planned && t.neutral)
  : [];

// Quand décoché : annule l'impact des neutres sur le solde affiché
const neutralImpact = !showNeutrals.value
  ? neutralTxs.reduce((s, t) => {
      if (t.kind === 'expense' || t.kind === 'transfer_out') return s + t.amountCents;
      if (t.kind === 'income'  || t.kind === 'transfer_in')  return s - t.amountCents;
      return s;
    }, 0)
  : 0;

const displayBal = mainBal + neutralImpact;
```

La checkbox n'apparaît que si `neutralTxs.length > 0`.

---

## 4. Filtre universel pour stats / KPIs / résumé

Partout où on filtre les transactions pour l'affichage (stats, catégories, revenus/dépenses) :

```typescript
// Avant
!t.neutral

// Après
(!t.neutral || showNeutrals.value)
```

Sections concernées : KPIs revenus/dépenses, donut catégories, graphe barres,
résumé du mois (summary), top dépenses, analyse par catégorie, règle 50/30/20.

---

## 5. Formulaire d'ajout

La case "Transaction neutre" n'apparaît que pour le `kind === 'expense'` :

```html
<!-- Uniquement si dépense sélectionnée -->
<label>
  <input type="checkbox" [(checked)]="neutral" />
  <div>
    <div>Transaction neutre</div>
    <small>Exclue des stats et du solde prévu</small>
  </div>
</label>
```

À la soumission : passer `neutral: true` uniquement si coché, sinon omettre le champ
(ne pas passer `neutral: false` pour garder le JSON propre).

Réinitialiser `neutral = false` quand l'utilisateur change de type (income, transfer…).

---

## 6. Modification d'une transaction existante (modal)

Dans `txModal` / écran d'édition :

- Lire `tx.neutral` et pré-cocher la case si `true`
- Sauvegarder `neutral: true` si coché, supprimer la clé sinon
- Conserver le `kind` original (ne pas le changer pour marquer neutre)
- Afficher un badge "Neutre" dans la liste à côté du badge "Prévu"

---

## 7. Ce qui n'est PAS impacté par le flag neutre

- `computeBalance` / `computeCreditBalance` (soldes réels depuis ancre) — utilisent toutes les txs réelles, pas de filtre neutre
- `confirmTransaction` — passe `planned → false`, laisse `neutral` intact
- Les virements `transfer_in` / `transfer_out` — techniquement peuvent être neutres mais cas rare

---

## Exemple de valeurs avec 2 neutres (Garage 550€ + Airbnb 797€)

| État case | Solde prévu affiché | Dépenses résumé |
|---|---|---|
| Décochée (défaut) | +5,22 € | 4 050,13 € (sans les 2 neutres) |
| Cochée | −544,78 € | 4 600,13 € (avec Garage 550€) |

*(Airbnb est ici une dépense normale, Garage est la seule neutre)*
