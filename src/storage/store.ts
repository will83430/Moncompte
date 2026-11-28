/* ═══════════════════════════════════════════════════════════════
   store.ts — Accès au stockage chiffré (clé en mémoire seulement)

   Clés localStorage :
   - mc5_salt   : sel PBKDF2 (hex)
   - mc5_data   : blob chiffré AppData (v2)
   - mc4_salt   : sel v1 (pour migration)
   - mc4_data   : blob chiffré v1 (pour migration)
   ═══════════════════════════════════════════════════════════════ */

import { AppData } from '../core/types';
import { deriveKey, encrypt, decrypt, generateSalt, saltToHex, saltFromHex } from './crypto';

const KEY_SALT = 'mc5_salt';
const KEY_DATA = 'mc5_data';
const KEY_PIN_LEN = 'mc5_pin_len';   // longueur du PIN (4 historique, 6 désormais)

export const NEW_PIN_LENGTH = 6;

// Format de la sauvegarde auto chiffrée (fichier Filesystem)
export const BACKUP_FORMAT = 'mc5-enc' as const;
export interface EncryptedBackup {
  format: typeof BACKUP_FORMAT;
  salt:   string;   // sel PBKDF2 (hex) utilisé pour dériver la clé
  data:   string;   // iv:ciphertext (hex), voir crypto.ts
}
export function isEncryptedBackup(raw: unknown): raw is EncryptedBackup {
  const r = raw as Record<string, unknown> | null;
  return !!r && r['format'] === BACKUP_FORMAT && typeof r['salt'] === 'string' && typeof r['data'] === 'string';
}

// Clé en mémoire — jamais persistée
let _key: CryptoKey | null = null;

// ── API publique ──────────────────────────────────────────────

export const Store = {

  /** Vrai si c'est la toute première utilisation (v2) */
  isFirstLaunch(): boolean {
    return !localStorage.getItem(KEY_SALT);
  },

  /** Vrai si des données v1 existent (migration possible) */
  hasV1Data(): boolean {
    return !!(localStorage.getItem('mc4_salt') && localStorage.getItem('mc4_data'));
  },

  /**
   * Initialise le Store avec le PIN.
   * - Premier lancement : crée un sel, chiffre l'AppData initiale
   * - Lancement suivant : dérive la clé, vérifie le PIN en déchiffrant
   * @returns true si PIN correct, false sinon
   */
  async init(pin: string, initialData?: AppData): Promise<boolean> {
    try {
      const saltHex = localStorage.getItem(KEY_SALT);
      const isNew   = !saltHex;

      const salt = isNew ? generateSalt() : saltFromHex(saltHex!);
      _key = await deriveKey(pin, salt);

      if (isNew) {
        localStorage.setItem(KEY_SALT, saltToHex(salt));
        localStorage.setItem(KEY_PIN_LEN, String(pin.length));
        const data = initialData ?? emptyAppData();
        await this.save(data);
      } else {
        // Vérification du PIN : on tente de déchiffrer
        const stored = localStorage.getItem(KEY_DATA);
        if (stored) await decrypt(_key, stored);
      }

      return true;
    } catch {
      _key = null;
      return false;
    }
  },

  /** Charge et déchiffre AppData */
  async load(): Promise<AppData> {
    if (!_key) throw new Error('Store non initialisé');
    const stored = localStorage.getItem(KEY_DATA);
    if (!stored) return emptyAppData();
    return await decrypt<AppData>(_key, stored);
  },

  /** Chiffre et sauvegarde AppData */
  async save(data: AppData): Promise<void> {
    if (!_key) throw new Error('Store non initialisé');
    const encrypted = await encrypt(_key, data);
    localStorage.setItem(KEY_DATA, encrypted);
  },

  /**
   * Charge et déchiffre les données v1 (avec la clé v1 dérivée du même PIN).
   * Utilisé pendant la migration.
   */
  async loadV1Raw(pin: string): Promise<{ txs: unknown[]; recs: unknown[]; budget: number; goals: unknown[] } | null> {
    try {
      const saltHex = localStorage.getItem('mc4_salt');
      const stored  = localStorage.getItem('mc4_data');
      if (!saltHex || !stored) return null;

      const salt = saltFromHex(saltHex);
      const key  = await deriveKey(pin, salt);
      return await decrypt(key, stored) as any;
    } catch {
      return null;
    }
  },

  /** Supprime les clés v1 après migration réussie */
  cleanupV1(): void {
    ['mc4_salt', 'mc4_data', 'mc4_balref', 'mc4_accounts', 'mc4_cats', 'mc4_curaccount']
      .forEach(k => localStorage.removeItem(k));
  },

  /**
   * Chiffre un objet pour la sauvegarde auto (fichier sur le téléphone),
   * avec la même clé que les données et le sel courant.
   */
  async encryptBackup(payload: unknown): Promise<EncryptedBackup> {
    if (!_key) throw new Error('Store non initialisé');
    const salt = localStorage.getItem(KEY_SALT);
    if (!salt) throw new Error('Sel absent');
    return { format: BACKUP_FORMAT, salt, data: await encrypt(_key, payload) };
  },

  /**
   * Déchiffre une sauvegarde auto.
   * - Même sel que le stockage courant : utilise la clé en mémoire.
   * - Sinon (sauvegarde d'une autre installation) : il faut le PIN de cette sauvegarde.
   * @returns null si le PIN est faux ou manquant
   */
  async decryptBackup<T = unknown>(backup: EncryptedBackup, pin?: string): Promise<T | null> {
    try {
      if (_key && backup.salt === localStorage.getItem(KEY_SALT)) {
        return await decrypt<T>(_key, backup.data);
      }
      if (!pin) return null;
      const key = await deriveKey(pin, saltFromHex(backup.salt));
      return await decrypt<T>(key, backup.data);
    } catch {
      return null;
    }
  },

  /** Longueur du PIN actuel (4 si l'info est absente : anciens PIN) */
  pinLength(): number {
    const n = Number(localStorage.getItem(KEY_PIN_LEN));
    return n >= 4 && n <= 8 ? n : 4;
  },

  /**
   * Change le PIN : vérifie l'ancien, puis rechiffre toutes les données
   * avec un nouveau sel et une clé dérivée du nouveau PIN.
   * @returns 'ok' | 'bad-old' | 'invalid-new'
   */
  async changePin(oldPin: string, newPin: string): Promise<'ok' | 'bad-old' | 'invalid-new'> {
    if (!/^\d+$/.test(newPin) || newPin.length !== NEW_PIN_LENGTH) return 'invalid-new';
    const saltHex = localStorage.getItem(KEY_SALT);
    const stored  = localStorage.getItem(KEY_DATA);
    if (!saltHex || !stored) return 'bad-old';

    let data: AppData;
    try {
      const oldKey = await deriveKey(oldPin, saltFromHex(saltHex));
      data = await decrypt<AppData>(oldKey, stored);
    } catch {
      return 'bad-old';
    }

    // Tout est préparé avant d'écrire : en cas d'erreur, rien n'est modifié
    const newSalt = generateSalt();
    const newKey  = await deriveKey(newPin, newSalt);
    const encrypted = await encrypt(newKey, data);

    localStorage.setItem(KEY_SALT, saltToHex(newSalt));
    localStorage.setItem(KEY_DATA, encrypted);
    localStorage.setItem(KEY_PIN_LEN, String(newPin.length));
    _key = newKey;
    return 'ok';
  },

  /** Déconnecte — efface la clé en mémoire */
  lock(): void {
    _key = null;
  },

  get isUnlocked(): boolean {
    return _key !== null;
  },
};

// ── AppData vide ──────────────────────────────────────────────

function emptyAppData(): AppData {
  return {
    version:    2,
    txs:        [],
    recs:       [],
    accounts:   [],
    anchors:    [],
    customCats: [],
    budget:     0,
    goals:      [],
  };
}
