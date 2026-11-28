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

describe('changement de PIN', () => {
  beforeEach(async () => {
    mem.clear(); Store.lock();
    await Store.init('1234');
    await Store.save(payload as any);
  });

  it('un ancien PIN à 4 chiffres reste reconnu (longueur 4)', () => {
    expect(Store.pinLength()).toBe(4);
  });

  it('refuse un mauvais ancien PIN sans rien modifier', async () => {
    const before = mem.get('mc5_data');
    expect(await Store.changePin('0000', '123456')).toBe('bad-old');
    expect(mem.get('mc5_data')).toBe(before);
  });

  it('refuse un nouveau PIN qui n\'a pas 6 chiffres', async () => {
    expect(await Store.changePin('1234', '12345')).toBe('invalid-new');
    expect(await Store.changePin('1234', '12a456')).toBe('invalid-new');
  });

  it('rechiffre : le nouveau PIN ouvre, l\'ancien non', async () => {
    expect(await Store.changePin('1234', '654321')).toBe('ok');
    expect(Store.pinLength()).toBe(6);
    expect(await Store.load()).toEqual(payload);   // clé en mémoire mise à jour
    Store.lock();
    expect(await Store.init('1234')).toBe(false);
    expect(await Store.init('654321')).toBe(true);
    expect(await Store.load()).toEqual(payload);
  });
});
