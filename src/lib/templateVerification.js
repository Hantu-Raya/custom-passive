// Template verification shared by the Shop and Removal: the required GameBanana archive's SHA-256,
// and the 12-hour record that a matching archive was linked in this browser.
import { REQUIRED_GAMEBANANA_TEMPLATE } from './presetTemplates.js';

export const TEMPLATE_VERIFICATION_STORAGE_KEY = 'custom-passive:template-verification:v1';
export const TEMPLATE_VERIFICATION_TTL_MS = 12 * 60 * 60 * 1000;

export function isRequiredTemplateSha256(hash) {
  return hash === REQUIRED_GAMEBANANA_TEMPLATE.sha256;
}

export class TemplateMismatchError extends Error {}

// Blocked storage (private mode, policy) throws on access: it reads as "not verified" and never breaks the page.
function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadStoredTemplateVerificationExpiry() {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(TEMPLATE_VERIFICATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const expiresAt = Number(parsed?.expiresAt);
    if (parsed?.sha256 === REQUIRED_GAMEBANANA_TEMPLATE.sha256 && Number.isFinite(expiresAt) && expiresAt > Date.now()) return expiresAt;
  } catch {
    // Bad or unreadable localStorage data should behave like an expired verification.
  }
  try {
    store.removeItem(TEMPLATE_VERIFICATION_STORAGE_KEY);
  } catch {
    // Nothing more to do: the record stays invalid either way.
  }
  return null;
}

export function loadStoredTemplateVerification() {
  return loadStoredTemplateVerificationExpiry() !== null;
}

// Returns the expiry for this visit; it is persisted when storage allows (otherwise the page just asks again next visit).
export function storeTemplateVerification() {
  if (typeof window === 'undefined') return null;
  const expiresAt = Date.now() + TEMPLATE_VERIFICATION_TTL_MS;
  try {
    storage()?.setItem(TEMPLATE_VERIFICATION_STORAGE_KEY, JSON.stringify({
      sha256: REQUIRED_GAMEBANANA_TEMPLATE.sha256,
      expiresAt
    }));
  } catch {
    // Full or blocked storage: verification still holds for this visit.
  }
  return expiresAt;
}
