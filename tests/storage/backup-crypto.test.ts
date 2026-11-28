import { describe, it, expect, beforeEach } from 'vitest';

// localStorage minimal pour l'environnement Node
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); },
};

import { Store, isEncryptedBackup } from '../../src/storage/store';

const payload = { version: 2, txs: [{ id: 't1', desc: 'Loyer', amountCents: 93457 }] };

describe('sauvegarde auto chiffrée', () => {
  beforeEach(async () => {
    mem.clear();
    Store.lock();
    await Store.init('1234');
  });

  it('ne contient pas les données en clair', async () => {
    const backup = await Store.encryptBackup(payload);
    expect(isEncryptedBackup(backup)).toBe(true);
    const text = JSON.stringify(backup);
    expect(text).not.toContain('Loyer');
    expect(text).not.toContain('93457');
  });

  it('se déchiffre avec la clé en mémoire', async () => {
    const backup = await Store.encryptBackup(payload);
    expect(await Store.decryptBackup(backup)).toEqual(payload);
  });

  it('autre installation : demande le bon PIN', async () => {
    const backup = await Store.encryptBackup(payload);
    // Réinstallation : nouveau sel, nouveau PIN
    mem.clear(); Store.lock();
    await Store.init('9999');
    expect(await Store.decryptBackup(backup)).toBeNull();          // pas de PIN fourni
    expect(await Store.decryptBackup(backup, '0000')).toBeNull();  // mauvais PIN
    expect(await Store.decryptBackup(backup, '1234')).toEqual(payload);
  });

  it('reconnaît l\'ancien format en clair comme non chiffré', () => {
    expect(isEncryptedBackup(payload)).toBe(false);
  });
});
