import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Storage Service: Unified synchronous memory/web cache + asynchronous
 * encrypted persistence (`expo-secure-store` on iOS/Android, `localStorage` on web).
 */
class StorageService {
  private memoryCache = new Map<string, string>();
  private secureAvailablePromise: Promise<boolean> | null = null;

  private isWebStorageAvailable(): boolean {
    return Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  }

  private sanitizeSecureKey(key: string): string {
    return key.replace(/[^A-Za-z0-9._-]/g, '_');
  }

  private async isSecureStoreAvailable(): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    if (!this.secureAvailablePromise) {
      this.secureAvailablePromise = SecureStore.isAvailableAsync().catch(() => false);
    }
    return this.secureAvailablePromise;
  }

  getItem(key: string): string | null {
    const cached = this.memoryCache.get(key);
    if (cached !== undefined) return cached;

    if (this.isWebStorageAvailable()) {
      try {
        const stored = window.localStorage.getItem(key);
        if (stored !== null) {
          this.memoryCache.set(key, stored);
          return stored;
        }
      } catch {
        // Fallback to memory cache when localStorage is blocked.
      }
    }
    return null;
  }

  setItem(key: string, value: string): void {
    this.memoryCache.set(key, value);
    if (this.isWebStorageAvailable()) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore quota / private-mode storage errors.
      }
    }
  }

  removeItem(key: string): void {
    this.memoryCache.delete(key);
    if (this.isWebStorageAvailable()) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore private-mode storage errors.
      }
    }
  }

  getJSON<T>(key: string): T | null {
    const raw = this.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  setJSON<T>(key: string, value: T): void {
    this.setItem(key, JSON.stringify(value));
  }

  async getSecureItem(key: string): Promise<string | null> {
    const cached = this.memoryCache.get(key);
    if (cached !== undefined) return cached;

    if (await this.isSecureStoreAvailable()) {
      try {
        const value = await SecureStore.getItemAsync(this.sanitizeSecureKey(key));
        if (value !== null) {
          this.memoryCache.set(key, value);
        }
        return value;
      } catch {
        return null;
      }
    }

    return this.getItem(key);
  }

  async setSecureItem(key: string, value: string): Promise<void> {
    this.memoryCache.set(key, value);

    if (await this.isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(this.sanitizeSecureKey(key), value);
      return;
    }

    this.setItem(key, value);
  }

  async removeSecureItem(key: string): Promise<void> {
    this.memoryCache.delete(key);

    if (await this.isSecureStoreAvailable()) {
      try {
        await SecureStore.deleteItemAsync(this.sanitizeSecureKey(key));
      } catch {
        // Ignore missing key or keychain cleanup errors.
      }
      return;
    }

    this.removeItem(key);
  }

  async getSecureJSON<T>(key: string): Promise<T | null> {
    const raw = await this.getSecureItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setSecureJSON<T>(key: string, value: T): Promise<void> {
    await this.setSecureItem(key, JSON.stringify(value));
  }
}

export const storageService = new StorageService();
