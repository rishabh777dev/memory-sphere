import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isGuest: boolean;
  loginAsGuest: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    return typeof window !== 'undefined' && localStorage.getItem('memory_sphere_guest') === 'true';
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user is in guest mode first
    const isGuestActive = localStorage.getItem('memory_sphere_guest') === 'true';
    if (isGuestActive) {
      setIsGuest(true);
      setUser({ id: 'local-user', email: 'guest@device.local' } as User);
    }

    // Get initial session from Supabase
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setSession(session);
        setUser(session.user);
        setIsGuest(false);
        localStorage.removeItem('memory_sphere_guest');
      } else if (!isGuestActive) {
        setUser(null);
      }
      setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setSession(session);
        setUser(session.user);
        setIsGuest(false);
        localStorage.removeItem('memory_sphere_guest');
      } else {
        setSession(null);
        const stillGuest = localStorage.getItem('memory_sphere_guest') === 'true';
        if (stillGuest) {
          setIsGuest(true);
          setUser({ id: 'local-user', email: 'guest@device.local' } as User);
        } else {
          setUser(null);
        }
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const loginAsGuest = () => {
    localStorage.setItem('memory_sphere_guest', 'true');
    setIsGuest(true);
    setUser({ id: 'local-user', email: 'guest@device.local' } as User);
    setLoading(false);
  };

  const signOut = async () => {
    localStorage.removeItem('memory_sphere_guest');
    setIsGuest(false);
    setUser(null);
    setSession(null);
    await supabase.auth.signOut();
  };

  const value = {
    session,
    user,
    loading,
    isGuest,
    loginAsGuest,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
