import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { GoogleOAuthProvider, useGoogleLogin } from '@react-oauth/google';
import { driveSession, GOOGLE_CLIENT_ID, isGoogleDriveConfigured } from '../services/driveSession';
import { useFeedback } from '../components/FeedbackProvider';

interface DriveAuthContextValue {
  token: string | null;
  isConfigured: boolean;
  isConnected: boolean;
  connect: (onConnected?: (accessToken: string) => void) => void;
  disconnect: () => void;
}

const DriveAuthContext = createContext<DriveAuthContextValue | undefined>(undefined);

function DriveOAuthInner({ children }: { children: React.ReactNode }) {
  const { toast } = useFeedback();
  const [token, setToken] = useState<string | null>(() => driveSession.getToken());
  const pendingCallbackRef = useRef<((accessToken: string) => void) | null>(null);

  // Periodically check token expiry so the UI prompts cleanly instead of failing mid-upload
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(() => {
      if (!driveSession.getToken()) {
        setToken(null);
      }
    }, 30_000);
    return () => clearInterval(interval);
  }, [token]);

  const login = useGoogleLogin({
    onSuccess: (tokenResponse) => {
      const accessToken = tokenResponse.access_token;
      const expiresIn = typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in : 3600;
      driveSession.saveToken(accessToken, expiresIn);
      setToken(accessToken);
      toast('Google Drive connected.', 'success');

      const callback = pendingCallbackRef.current;
      pendingCallbackRef.current = null;
      callback?.(accessToken);
    },
    onError: (error) => {
      pendingCallbackRef.current = null;
      console.error('Google Login Failed', error);
      toast('Failed to connect Google Drive.', 'error');
    },
    scope: 'https://www.googleapis.com/auth/drive.file',
  });

  const connect = useCallback((onConnected?: (accessToken: string) => void) => {
    const existing = driveSession.getToken();
    if (existing) {
      setToken(existing);
      onConnected?.(existing);
      return;
    }
    pendingCallbackRef.current = onConnected ?? null;
    login();
  }, [login]);

  const disconnect = useCallback(() => {
    pendingCallbackRef.current = null;
    driveSession.clearToken();
    setToken(null);
    toast('Google Drive disconnected.', 'info');
  }, [toast]);

  return (
    <DriveAuthContext.Provider value={{ token, isConfigured: true, isConnected: Boolean(token), connect, disconnect }}>
      {children}
    </DriveAuthContext.Provider>
  );
}

function DriveDisabledProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useFeedback();

  const connect = useCallback(() => {
    toast('Set VITE_GOOGLE_CLIENT_ID in .env to enable optional Google Drive sync.', 'info');
  }, [toast]);

  const disconnect = useCallback(() => {}, []);

  return (
    <DriveAuthContext.Provider value={{ token: null, isConfigured: false, isConnected: false, connect, disconnect }}>
      {children}
    </DriveAuthContext.Provider>
  );
}

export function DriveAuthProvider({ children }: { children: React.ReactNode }) {
  if (!isGoogleDriveConfigured) {
    return <DriveDisabledProvider>{children}</DriveDisabledProvider>;
  }

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <DriveOAuthInner>{children}</DriveOAuthInner>
    </GoogleOAuthProvider>
  );
}

export function useDriveAuth() {
  const context = useContext(DriveAuthContext);
  if (context === undefined) {
    throw new Error('useDriveAuth must be used within a DriveAuthProvider');
  }
  return context;
}
