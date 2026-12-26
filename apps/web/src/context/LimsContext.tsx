'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { API_BASE_URL, apiRequest } from '@/lib/api';

export interface RealtimeBanner {
  id: string;
  type: string;
  channel: string;
  summaryAr: string;
  timestamp: string;
}

interface LimsContextValue {
  session: any;
  loadingSession: boolean;
  darkMode: boolean;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  liveVersion: number;
  lastEvent: RealtimeBanner | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const LimsContext = createContext<LimsContextValue | null>(null);

export function LimsProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<any>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [liveVersion, setLiveVersion] = useState(0);
  const [lastEvent, setLastEvent] = useState<RealtimeBanner | null>(null);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('lims_session') : null;
    if (saved) {
      try {
        setSession(JSON.parse(saved));
      } catch {
        localStorage.removeItem('lims_session');
      }
    }
    setLoadingSession(false);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Real-Time SSE subscription: ANY command executed from Mobile Admin App or another page refreshes UI live!
  useEffect(() => {
    if (!session?.tenant?.id) return;
    const url = `${API_BASE_URL}/api/v1/realtime/events?tenantId=${encodeURIComponent(session.tenant.id)}`;
    const es = new EventSource(url);
    es.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data) as RealtimeBanner;
        setLastEvent(payload);
        setLiveVersion((v) => v + 1);
      } catch {
        // Ignore heartbeat frames
      }
    };
    return () => es.close();
  }, [session?.tenant?.id]);

  async function login(username: string, password: string) {
    const res = await apiRequest('/api/v1/auth/login', {
      method: 'POST',
      token: null,
      body: { username, password, tenantSlug: 'alnoor-lab' },
    });
    localStorage.setItem('lims_token', res.accessToken);
    localStorage.setItem('lims_session', JSON.stringify(res));
    setSession(res);
  }

  function logout() {
    localStorage.removeItem('lims_token');
    localStorage.removeItem('lims_session');
    setSession(null);
  }

  return (
    <LimsContext.Provider value={{ session, loadingSession, darkMode, setDarkMode, liveVersion, lastEvent, login, logout }}>
      {children}
    </LimsContext.Provider>
  );
}

export function useLims() {
  const ctx = useContext(LimsContext);
  if (!ctx) throw new Error('useLims must be used inside LimsProvider');
  return ctx;
}
