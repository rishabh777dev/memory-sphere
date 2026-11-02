import { useEffect } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Automatically pings the Supabase backend at regular intervals
 * to keep the database connection warm and active.
 */
export function useKeepAlive(intervalMinutes = 10) {
  useEffect(() => {
    const sendHeartbeat = async () => {
      try {
        // Lightweight query to touch the database backend
        await supabase.from('albums').select('id').limit(1);
      } catch (err) {
        // Silently ignore ping failures in the background
        console.debug('[KeepAlive] Heartbeat check:', err);
      }
    };

    // 1. Initial ping immediately when user opens the app
    sendHeartbeat();

    // 2. Scheduled automatic interval while the page is open
    const intervalId = setInterval(sendHeartbeat, intervalMinutes * 60 * 1000);

    return () => clearInterval(intervalId);
  }, [intervalMinutes]);
}
