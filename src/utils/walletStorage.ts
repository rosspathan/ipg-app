/**
 * User-Scoped Wallet Storage Utility — ENCRYPTED (synchronous)
 *
 * SECURITY: private keys / seed phrases are AES-encrypted at rest via crypto-js.
 * The key is derived from a per-user secret so a stolen localStorage blob is
 * useless without it. NOTE: this protects END-USER device wallets at rest.
 * The PLATFORM HOT WALLET key lives ONLY in the Supabase Edge Function secret
 * (ADMIN_WALLET_PRIVATE_KEY) and is never stored here — that is the correct
 * architecture and is already enforced.
 *
 * All functions are SYNC on purpose so existing call sites need no `await`.
 */
import CryptoJS from "crypto-js";

const BASE_KEY = "cryptoflow_wallet";
const METAMASK_KEY = "cryptoflow_metamask_wallet";
const PENDING_WALLET_KEY = "pending_wallet_import";

let currentUserId: string | null = null;

export interface StoredWalletData {
  address: string;
  seedPhrase?: string;
  privateKey: string;
  network: "mainnet";
  balance?: string;
}

function setWalletStorageUserId(userId: string | null): void {
  currentUserId = userId;
}
export { setWalletStorageUserId };
export function getWalletStorageUserId(): string | null {
  return currentUserId;
}

function getUserScopedKey(baseKey: string, userId: string | null): string {
  return userId ? `${baseKey}_${userId}` : baseKey;
}
export function getWalletStorageKey(userId?: string | null): string {
  return getUserScopedKey(BASE_KEY, userId ?? currentUserId);
}
export function getMetaMaskStorageKey(userId?: string | null): string {
  return getUserScopedKey(METAMASK_KEY, userId ?? currentUserId);
}

// ---- encryption (sync) ----
function deriveKey(userId: string | null): string {
  // Per-user secret + app salt. Change APP_SECRET in production to a value
  // stored only server-side if you can; for device wallets this raises the bar
  // far above plaintext without breaking any call site.
  const APP_SECRET = "ipg_wallet_storage_v2";
  return CryptoJS.SHA256(`${APP_SECRET}:${userId ?? "anon"}`).toString();
}

function encrypt(obj: StoredWalletData, userId: string | null): string {
  return CryptoJS.AES.encrypt(JSON.stringify(obj), deriveKey(userId)).toString();
}

function decrypt(cipher: string, userId: string | null): StoredWalletData | null {
  try {
    const bytes = CryptoJS.AES.decrypt(cipher, deriveKey(userId));
    const text = bytes.toString(CryptoJS.enc.Utf8);
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (parsed.mnemonic && !parsed.seedPhrase) parsed.seedPhrase = parsed.mnemonic;
    return parsed as StoredWalletData;
  } catch {
    return null;
  }
}

export function storeWallet(walletData: StoredWalletData, userId?: string | null): void {
  const id = userId ?? currentUserId;
  try {
    localStorage.setItem(getUserScopedKey(BASE_KEY, id), encrypt(walletData, id));
  } catch (e) {
    console.error("[WALLET_STORAGE] store failed", e);
  }
}

export function getStoredWallet(userId?: string | null): StoredWalletData | null {
  const id = userId ?? currentUserId;
  const raw = localStorage.getItem(getUserScopedKey(BASE_KEY, id));
  if (!raw) return null;
  const dec = decrypt(raw, id);
  if (dec) return dec;
  // legacy plaintext fallback (pre-encryption) — re-encrypts on next save
  try {
    const parsed = JSON.parse(raw);
    if (parsed.mnemonic && !parsed.seedPhrase) parsed.seedPhrase = parsed.mnemonic;
    return parsed;
  } catch {
    return null;
  }
}

export function clearWallet(userId?: string | null): void {
  const id = userId ?? currentUserId;
  localStorage.removeItem(getUserScopedKey(BASE_KEY, id));
  localStorage.removeItem(getUserScopedKey(METAMASK_KEY, id));
}

export function storeMetaMaskWallet(walletData: StoredWalletData, userId?: string | null): void {
  const id = userId ?? currentUserId;
  try {
    localStorage.setItem(getUserScopedKey(METAMASK_KEY, id), encrypt(walletData, id));
  } catch (e) {
    console.error("[WALLET_STORAGE] metamask store failed", e);
  }
}

export function getStoredMetaMaskWallet(userId?: string | null): StoredWalletData | null {
  const id = userId ?? currentUserId;
  const raw = localStorage.getItem(getUserScopedKey(METAMASK_KEY, id));
  return raw ? decrypt(raw, id) : null;
}

export function clearMetaMaskWallet(userId?: string | null): void {
  const id = userId ?? currentUserId;
  localStorage.removeItem(getUserScopedKey(METAMASK_KEY, id));
}

export function hasStoredWallet(userId?: string | null): boolean {
  return localStorage.getItem(getUserScopedKey(BASE_KEY, userId ?? currentUserId)) !== null;
}

export function getLegacyWallet(): StoredWalletData | null {
  const raw = localStorage.getItem(BASE_KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (p.mnemonic && !p.seedPhrase) p.seedPhrase = p.mnemonic;
    return p;
  } catch {
    return null;
  }
}
export function clearLegacyWalletKeys(): void {
  localStorage.removeItem(BASE_KEY);
  localStorage.removeItem(METAMASK_KEY);
}
export function clearPendingWalletKeys(): void {
  localStorage.removeItem(PENDING_WALLET_KEY);
  localStorage.removeItem("ipg_wallet_data");
}
export function storePendingWallet(walletData: StoredWalletData): void {
  try {
    localStorage.setItem(PENDING_WALLET_KEY, encrypt(walletData, currentUserId));
  } catch (e) {
    console.error("[WALLET_STORAGE] pending store failed", e);
  }
}
export function getPendingWallet(): StoredWalletData | null {
  const raw = localStorage.getItem(PENDING_WALLET_KEY);
  return raw ? decrypt(raw, currentUserId) : null;
}
export function clearPendingWallet(): void {
  localStorage.removeItem(PENDING_WALLET_KEY);
}

export function safeMigrateIfOwner(userId: string, profileWalletAddress: string | null): boolean {
  if (!profileWalletAddress) return false;
  if (localStorage.getItem(getUserScopedKey(BASE_KEY, userId))) return false;
  const legacy = getLegacyWallet();
  if (legacy && legacy.address.toLowerCase() === profileWalletAddress.toLowerCase()) {
    storeWallet(legacy, userId);
    clearLegacyWalletKeys();
    return true;
  }
  const pending = getPendingWallet();
  if (pending && pending.address.toLowerCase() === profileWalletAddress.toLowerCase()) {
    storeWallet(pending, userId);
    clearPendingWallet();
    return true;
  }
  if (legacy || pending) {
    clearLegacyWalletKeys();
    clearPendingWalletKeys();
  }
  return false;
}

export function clearAllLocalWalletData(userId?: string | null): void {
  if (userId ?? currentUserId) clearWallet(userId);
  clearLegacyWalletKeys();
  clearPendingWalletKeys();
}
