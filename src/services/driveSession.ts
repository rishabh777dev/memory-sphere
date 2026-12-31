const DRIVE_SESSION_KEY = 'memory_sphere_drive_session';
const EXPIRY_BUFFER_MS = 60_000;

interface StoredDriveSession {
  accessToken: string;
  expiresAt: number;
}

export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export const isGoogleDriveConfigured = Boolean(GOOGLE_CLIENT_ID);

export const driveSession = {
  getToken(): string | null {
    try {
      const raw = sessionStorage.getItem(DRIVE_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredDriveSession>;
      if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') {
        sessionStorage.removeItem(DRIVE_SESSION_KEY);
        return null;
      }
      if (parsed.expiresAt <= Date.now() + EXPIRY_BUFFER_MS) {
        sessionStorage.removeItem(DRIVE_SESSION_KEY);
        return null;
      }
      return parsed.accessToken;
    } catch {
      return null;
    }
  },

  saveToken(accessToken: string, expiresInSeconds = 3600): void {
    const payload: StoredDriveSession = {
      accessToken,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    };
    try {
      sessionStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors in restricted browsing modes
    }
  },

  clearToken(): void {
    try {
      sessionStorage.removeItem(DRIVE_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  },
};
