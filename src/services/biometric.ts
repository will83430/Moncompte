/* ═══════════════════════════════════════════════════════════════
   biometric.ts — Authentification biométrique (empreinte / face)
   Après succès biométrique, récupère le PIN gardé dans le Keystore Android
   (SecureStorage) pour déverrouiller. Jamais dans localStorage.
   ═══════════════════════════════════════════════════════════════ */

import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const BIO_KEY     = 'mc5_bio_enabled';
const BIO_PIN_KEY = 'mc5_bio_pin';   // ANCIEN emplacement (localStorage, base64 = en clair) — migré puis effacé
const SECURE_PIN  = 'bio_pin';       // nouvel emplacement : Android Keystore via SecureStorage

// Import direct : ne JAMAIS renvoyer un plugin Capacitor depuis une fonction async
// (await appelle .then() sur le proxy → « SecureStorage.then() is not implemented »).
const secure = () => SecureStorage;

// ── Activation / désactivation ────────────────────────────────

export function isBioEnabled(): boolean {
  return localStorage.getItem(BIO_KEY) === '1';
}

/** Mémorise le PIN dans le coffre Android (Keystore) pour le déverrouillage biométrique. */
export async function enableBio(pin: string): Promise<void> {
  const ss = secure();
  await ss.setItem(SECURE_PIN, pin);
  localStorage.removeItem(BIO_PIN_KEY);
  localStorage.setItem(BIO_KEY, '1');
}

export async function disableBio(): Promise<void> {
  localStorage.removeItem(BIO_PIN_KEY);
  localStorage.removeItem(BIO_KEY);
  try { await secure().removeItem(SECURE_PIN); } catch { /* plugin absent */ }
}

/** PIN mémorisé pour la biométrie. Migre l'ancien PIN en clair vers le Keystore. */
export async function getStoredPin(): Promise<string | null> {
  const ss = secure();
  const legacy = localStorage.getItem(BIO_PIN_KEY);
  if (legacy) {
    let pin: string | null = null;
    try { pin = decodeURIComponent(escape(atob(legacy))); } catch { /* illisible */ }
    if (pin) await ss.setItem(SECURE_PIN, pin);
    localStorage.removeItem(BIO_PIN_KEY);
    return pin;
  }
  return await ss.getItem(SECURE_PIN);
}

// ── Vérification disponibilité ────────────────────────────────

export async function isBioAvailable(): Promise<boolean> {
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    const info = await BiometricAuth.checkBiometry();
    return info.isAvailable;
  } catch {
    return false;
  }
}

// ── Authentification ──────────────────────────────────────────

export async function authenticateWithBio(): Promise<boolean> {
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    await BiometricAuth.authenticate({
      reason:                    'Déverrouillez MonCarnetCompte',
      cancelTitle:               'Utiliser le PIN',
      allowDeviceCredential:     false,
      iosFallbackTitle:          'Utiliser le PIN',
      androidTitle:              'MonCarnetCompte',
      androidSubtitle:           'Authentification biométrique',
      androidConfirmationRequired: false,
    });
    return true;
  } catch {
    return false;
  }
}
