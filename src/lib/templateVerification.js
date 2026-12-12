// Template verification shared by the Shop and Removal: the required GameBanana archive's SHA-256,
// and the 12-hour record that a matching archive was linked in this browser.
import { REQUIRED_GAMEBANANA_TEMPLATE } from './presetTemplates.js';

export const TEMPLATE_VERIFICATION_STORAGE_KEY = 'custom-passive:template-verification:v1';
export const TEMPLATE_VERIFICATION_TTL_MS = 12 * 60 * 60 * 1000;

export function isRequiredTemplateSha256(hash) {
  return hash === REQUIRED_GAMEBANANA_TEMPLATE.sha256;
}

export class TemplateMismatchError extends Error {}

export function loadStoredTemplateVerificationExpiry() {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(TEMPLATE_VERIFICATION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const expiresAt = Number(parsed?.expiresAt);
    if (parsed?.sha256 === REQUIRED_GAMEBANANA_TEMPLATE.sha256 && Number.isFinite(expiresAt) && expiresAt > Date.now()) return expiresAt;
  } catch {
    // Bad localStorage data should behave like an expired verification.
  }
  window.localStorage.removeItem(TEMPLATE_VERIFICATION_STORAGE_KEY);
  return null;
}

export function loadStoredTemplateVerification() {
  return loadStoredTemplateVerificationExpiry() !== null;
}

export function storeTemplateVerification() {
  if (typeof window === 'undefined') return null;
  const expiresAt = Date.now() + TEMPLATE_VERIFICATION_TTL_MS;
  window.localStorage.setItem(TEMPLATE_VERIFICATION_STORAGE_KEY, JSON.stringify({
    sha256: REQUIRED_GAMEBANANA_TEMPLATE.sha256,
    expiresAt
  }));
  return expiresAt;
}
