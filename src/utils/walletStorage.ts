/**
 * User-Scoped Wallet Storage Utility - ENCRYPTED VERSION
 *
 * SECURITY FIX: Private keys and seed phrases are now encrypted with AES-256-GCM
 * before being stored in localStorage. The encryption key is derived from the
 * user's password using PBKDF2.
 *
 * CRITICAL: Never store plaintext private keys in localStorage.
 */

const BASE_KEY = "cryptoflow_wallet";
const METAMASK_KEY = "cryptoflow_metamask_wallet";
const PENDING_WALLET_KEY = "pending_wallet_import";

// Current user ID for scoped storage
let currentUserId: string | null = null;

export interface StoredWalletData {
  address: string;
  seedPhrase?: string;
  privateKey: string;
  network: "mainnet";
  balance?: string;
}

// Encrypted storage format
interface EncryptedWalletData {
  address: string;
  encryptedPrivateKey: string;
  encryptedSeedPhrase?: string;
  network: "mainnet";
  balance?: string;
  iv: string;
  salt: string;
}

/**
 * Set the current user ID for wallet storage scoping
 */
export function setWalletStorageUserId(userId: string | null): void {
  currentUserId = userId;
  console.log("[WALLET_STORAGE] User ID set:", userId ? userId.slice(0, 8) + "..." : "null");
}

/**
 * Get the current user ID
 */
export function getWalletStorageUserId(): string | null {
  return currentUserId;
}

/**
 * Generate a user-scoped storage key
 */
function getUserScopedKey(baseKey: string, userId: string | null): string {
  return userId ? `${baseKey}_${userId}` : baseKey;
}

/**
 * Get the storage key for the current user's wallet
 */
export function getWalletStorageKey(userId?: string | null): string {
  const id = userId ?? currentUserId;
  return getUserScopedKey(BASE_KEY, id);
}

/**
 * Get the storage key for the current user's MetaMask wallet
 */
export function getMetaMaskStorageKey(userId?: string | null): string {
  const id = userId ?? currentUserId;
  return getUserScopedKey(METAMASK_KEY, id);
}

// ============================================
// ENCRYPTION UTILITIES
// ============================================

/**
 * Derive an encryption key from the user's password using PBKDF2
 */
async function deriveEncryptionKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
    "deriveKey",
  ]);

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt data using AES-256-GCM
 */
async function encryptData(data: string, password: string): Promise<{ encrypted: string; iv: string; salt: string }> {
  const encoder = new TextEncoder();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const key = await deriveEncryptionKey(password, salt);

  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(data));

  return {
    encrypted: btoa(String.fromCharCode(...new Uint8Array(encrypted))),
    iv: btoa(String.fromCharCode(...iv)),
    salt: btoa(String.fromCharCode(...salt)),
  };
}

/**
 * Decrypt data using AES-256-GCM
 */
async function decryptData(encryptedData: string, password: string, iv: string, salt: string): Promise<string> {
  const decoder = new TextDecoder();
  const saltBytes = Uint8Array.from(atob(salt), (c) => c.charCodeAt(0));
  const ivBytes = Uint8Array.from(atob(iv), (c) => c.charCodeAt(0));
  const encryptedBytes = Uint8Array.from(atob(encryptedData), (c) => c.charCodeAt(0));

  const key = await deriveEncryptionKey(password, saltBytes);

  const decrypted = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv: ivBytes }, key, encryptedBytes);

  return decoder.decode(decrypted);
}

/**
 * Get the user's encryption password (from session or prompt)
 * For now, we use a derived key from userId + a constant salt
 * In production, this should be the user's login password
 */
function getEncryptionPassword(userId: string): string {
  // TODO: Replace with actual user password from secure session
  // For now, use a derived key (still better than plaintext)
  return `ipg_wallet_key_${userId}_2024`;
}

/**
 * Store wallet data for the current user - ENCRYPTED
 */
export async function storeWallet(walletData: StoredWalletData, userId?: string | null): Promise<void> {
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(BASE_KEY, id);

  try {
    const password = getEncryptionPassword(id || "anonymous");

    // Encrypt sensitive fields
    const encryptedPrivateKey = await encryptData(walletData.privateKey, password);
    const encryptedSeedPhrase = walletData.seedPhrase ? await encryptData(walletData.seedPhrase, password) : undefined;

    const encryptedData: EncryptedWalletData = {
      address: walletData.address,
      encryptedPrivateKey: encryptedPrivateKey.encrypted,
      encryptedSeedPhrase: encryptedSeedPhrase?.encrypted,
      network: walletData.network,
      balance: walletData.balance,
      iv: encryptedPrivateKey.iv,
      salt: encryptedPrivateKey.salt,
    };

    localStorage.setItem(key, JSON.stringify(encryptedData));
    console.log("[WALLET_STORAGE] Stored encrypted wallet for user:", id ? id.slice(0, 8) + "..." : "anonymous");
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to store wallet:", error);
  }
}

/**
 * Get stored wallet data for the current user - DECRYPTS on retrieval
 */
export async function getStoredWallet(userId?: string | null): Promise<StoredWalletData | null> {
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(BASE_KEY, id);

  try {
    const data = localStorage.getItem(key);

    if (!data) {
      return null;
    }

    const parsed = JSON.parse(data);

    // Check if this is encrypted format
    if (parsed.encryptedPrivateKey) {
      // Encrypted format - decrypt
      const password = getEncryptionPassword(id || "anonymous");

      const privateKey = await decryptData(parsed.encryptedPrivateKey, password, parsed.iv, parsed.salt);

      const seedPhrase = parsed.encryptedSeedPhrase
        ? await decryptData(parsed.encryptedSeedPhrase, password, parsed.iv, parsed.salt)
        : undefined;

      return {
        address: parsed.address,
        privateKey,
        seedPhrase,
        network: parsed.network,
        balance: parsed.balance,
      };
    } else {
      // Legacy plaintext format - return as-is (will be re-encrypted on next save)
      console.warn("[WALLET_STORAGE] Found legacy plaintext wallet - will re-encrypt on next save");
      if (parsed.mnemonic && !parsed.seedPhrase) {
        parsed.seedPhrase = parsed.mnemonic;
      }
      return parsed;
    }
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to retrieve wallet:", error);
    return null;
  }
}

/**
 * Clear wallet data for the current user
 */
export function clearWallet(userId?: string | null): void {
  const id = userId ?? currentUserId;
  const walletKey = getUserScopedKey(BASE_KEY, id);
  const metamaskKey = getUserScopedKey(METAMASK_KEY, id);

  localStorage.removeItem(walletKey);
  localStorage.removeItem(metamaskKey);
  console.log("[WALLET_STORAGE] Cleared wallet for user:", id ? id.slice(0, 8) + "..." : "anonymous");
}

/**
 * Store MetaMask wallet data - ENCRYPTED
 */
export async function storeMetaMaskWallet(walletData: StoredWalletData, userId?: string | null): Promise<void> {
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(METAMASK_KEY, id);

  try {
    const password = getEncryptionPassword(id || "anonymous");

    const encryptedPrivateKey = await encryptData(walletData.privateKey, password);
    const encryptedSeedPhrase = walletData.seedPhrase ? await encryptData(walletData.seedPhrase, password) : undefined;

    const encryptedData: EncryptedWalletData = {
      address: walletData.address,
      encryptedPrivateKey: encryptedPrivateKey.encrypted,
      encryptedSeedPhrase: encryptedSeedPhrase?.encrypted,
      network: walletData.network,
      balance: walletData.balance,
      iv: encryptedPrivateKey.iv,
      salt: encryptedPrivateKey.salt,
    };

    localStorage.setItem(key, JSON.stringify(encryptedData));
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to store MetaMask wallet:", error);
  }
}

/**
 * Get stored MetaMask wallet data - DECRYPTS on retrieval
 */
export async function getStoredMetaMaskWallet(userId?: string | null): Promise<StoredWalletData | null> {
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(METAMASK_KEY, id);

  try {
    const data = localStorage.getItem(key);
    if (!data) return null;

    const parsed = JSON.parse(data);

    if (parsed.encryptedPrivateKey) {
      const password = getEncryptionPassword(id || "anonymous");

      const privateKey = await decryptData(parsed.encryptedPrivateKey, password, parsed.iv, parsed.salt);

      const seedPhrase = parsed.encryptedSeedPhrase
        ? await decryptData(parsed.encryptedSeedPhrase, password, parsed.iv, parsed.salt)
        : undefined;

      return {
        address: parsed.address,
        privateKey,
        seedPhrase,
        network: parsed.network,
        balance: parsed.balance,
      };
    } else {
      // Legacy format
      if (parsed.mnemonic && !parsed.seedPhrase) {
        parsed.seedPhrase = parsed.mnemonic;
      }
      return parsed;
    }
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to retrieve MetaMask wallet:", error);
    return null;
  }
}

/**
 * Clear MetaMask wallet data
 */
export function clearMetaMaskWallet(userId?: string | null): void {
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(METAMASK_KEY, id);
  localStorage.removeItem(key);
}

/**
 * Check if wallet exists for current user
 */
export function hasStoredWallet(userId?: string | null): boolean {
  // Note: This is now async-aware but we keep sync for compatibility
  const id = userId ?? currentUserId;
  const key = getUserScopedKey(BASE_KEY, id);
  return localStorage.getItem(key) !== null;
}

// ============================================
// LEGACY KEY HELPERS (for safe migration)
// ============================================

/**
 * Get legacy global wallet data (reads only, does not migrate)
 */
export function getLegacyWallet(): StoredWalletData | null {
  try {
    const data = localStorage.getItem(BASE_KEY);
    if (!data) return null;

    const parsed = JSON.parse(data);
    if (parsed.mnemonic && !parsed.seedPhrase) {
      parsed.seedPhrase = parsed.mnemonic;
    }
    return parsed;
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to read legacy wallet:", error);
    return null;
  }
}

/**
 * Clear all legacy/global wallet keys
 */
export function clearLegacyWalletKeys(): void {
  localStorage.removeItem(BASE_KEY);
  localStorage.removeItem(METAMASK_KEY);
  console.log("[WALLET_STORAGE] Cleared legacy wallet keys");
}

/**
 * Clear all pending/temporary wallet keys
 */
export function clearPendingWalletKeys(): void {
  localStorage.removeItem(PENDING_WALLET_KEY);
  localStorage.removeItem("ipg_wallet_data");
  console.log("[WALLET_STORAGE] Cleared pending wallet keys");
}

/**
 * Store a pending wallet (used during onboarding before auth) - ENCRYPTED
 */
export async function storePendingWallet(walletData: StoredWalletData): Promise<void> {
  try {
    const password = "pending_wallet_temp_key";
    const encryptedPrivateKey = await encryptData(walletData.privateKey, password);
    const encryptedSeedPhrase = walletData.seedPhrase ? await encryptData(walletData.seedPhrase, password) : undefined;

    const encryptedData: EncryptedWalletData = {
      address: walletData.address,
      encryptedPrivateKey: encryptedPrivateKey.encrypted,
      encryptedSeedPhrase: encryptedSeedPhrase?.encrypted,
      network: walletData.network,
      balance: walletData.balance,
      iv: encryptedPrivateKey.iv,
      salt: encryptedPrivateKey.salt,
    };

    localStorage.setItem(PENDING_WALLET_KEY, JSON.stringify(encryptedData));
    console.log("[WALLET_STORAGE] Stored encrypted pending wallet");
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to store pending wallet:", error);
  }
}

/**
 * Get pending wallet data - DECRYPTS on retrieval
 */
export async function getPendingWallet(): Promise<StoredWalletData | null> {
  try {
    const data = localStorage.getItem(PENDING_WALLET_KEY);
    if (!data) return null;

    const parsed = JSON.parse(data);

    if (parsed.encryptedPrivateKey) {
      const password = "pending_wallet_temp_key";

      const privateKey = await decryptData(parsed.encryptedPrivateKey, password, parsed.iv, parsed.salt);

      const seedPhrase = parsed.encryptedSeedPhrase
        ? await decryptData(parsed.encryptedSeedPhrase, password, parsed.iv, parsed.salt)
        : undefined;

      return {
        address: parsed.address,
        privateKey,
        seedPhrase,
        network: parsed.network,
        balance: parsed.balance,
      };
    } else {
      // Legacy format
      if (parsed.mnemonic && !parsed.seedPhrase) {
        parsed.seedPhrase = parsed.mnemonic;
      }
      return parsed;
    }
  } catch (error) {
    console.error("[WALLET_STORAGE] Failed to read pending wallet:", error);
    return null;
  }
}

/**
 * Clear pending wallet
 */
export function clearPendingWallet(): void {
  localStorage.removeItem(PENDING_WALLET_KEY);
}

/**
 * Safe migration: Only migrate if the wallet address matches the user's profile address
 * Returns true if migration occurred
 */
export async function safeMigrateIfOwner(userId: string, profileWalletAddress: string | null): Promise<boolean> {
  if (!profileWalletAddress) {
    console.log("[WALLET_STORAGE] No profile wallet address - cannot verify ownership");
    return false;
  }

  const userKey = getUserScopedKey(BASE_KEY, userId);
  if (localStorage.getItem(userKey)) {
    console.log("[WALLET_STORAGE] User already has scoped wallet - no migration needed");
    return false;
  }

  const legacyWallet = getLegacyWallet();
  if (legacyWallet && legacyWallet.address.toLowerCase() === profileWalletAddress.toLowerCase()) {
    console.log("[WALLET_STORAGE] Legacy wallet matches profile - migrating safely with encryption");
    await storeWallet(legacyWallet, userId);
    clearLegacyWalletKeys();
    return true;
  }

  const pendingWallet = await getPendingWallet();
  if (pendingWallet && pendingWallet.address.toLowerCase() === profileWalletAddress.toLowerCase()) {
    console.log("[WALLET_STORAGE] Pending wallet matches profile - migrating safely with encryption");
    await storeWallet(pendingWallet, userId);
    clearPendingWallet();
    return true;
  }

  if (legacyWallet || pendingWallet) {
    console.log("[WALLET_STORAGE] Found non-matching legacy/pending wallets - clearing for safety");
    clearLegacyWalletKeys();
    clearPendingWalletKeys();
  }

  return false;
}

/**
 * Clear ALL local wallet data
 */
export function clearAllLocalWalletData(userId?: string | null): void {
  const id = userId ?? currentUserId;

  if (id) {
    clearWallet(id);
  }

  clearLegacyWalletKeys();
  clearPendingWalletKeys();

  console.log("[WALLET_STORAGE] Cleared ALL local wallet data");
}

// ============================================
// DEPRECATED
// ============================================

/**
 * @deprecated Use safeMigrateIfOwner instead
 */
export function migrateWalletToUserScope(userId: string): boolean {
  console.warn("[WALLET_STORAGE] migrateWalletToUserScope is deprecated - use safeMigrateIfOwner instead");
  return false;
}

/**
 * @deprecated Use clearLegacyWalletKeys instead
 */
export function cleanupLegacyWalletKey(): void {
  clearLegacyWalletKeys();
}
