import { LICENSE_STORAGE_KEY } from './constants';

function hasChromeStorage(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local)
  );
}

export async function loadStoredLicenseKey(): Promise<string | null> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([LICENSE_STORAGE_KEY], (result) => {
          const val = result?.[LICENSE_STORAGE_KEY];
          resolve(typeof val === 'string' && val.trim().length > 0 ? val.trim() : null);
        });
      } catch {
        resolve(null);
      }
    });
  }
  try {
    const val = window.localStorage.getItem(LICENSE_STORAGE_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export async function saveStoredLicenseKey(key: string): Promise<void> {
  const cleaned = key.trim();
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [LICENSE_STORAGE_KEY]: cleaned }, () => resolve());
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.setItem(LICENSE_STORAGE_KEY, cleaned);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function clearStoredLicenseKey(): Promise<void> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove([LICENSE_STORAGE_KEY], () => resolve());
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
