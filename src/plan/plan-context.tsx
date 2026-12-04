import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { parseDayCount, type DayCount } from '@/plan/training-week';

const STORAGE_KEY = 'fitness.daysPerWeek';

type PlanContextValue = {
  status: 'loading' | 'ready';
  daysPerWeek: DayCount | null;
  setDaysPerWeek: (days: DayCount) => Promise<void>;
  clearDaysPerWeek: () => Promise<void>;
};

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [daysPerWeek, setDays] = useState<DayCount | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const parsed = parseDayCount(raw);
        if (raw != null && parsed == null) {
          await AsyncStorage.removeItem(STORAGE_KEY);
        }
        if (cancelled) return;
        setDays(parsed);
      } catch {
        if (cancelled) return;
        setDays(null);
      }
      if (!cancelled) setStatus('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setDaysPerWeek = useCallback(async (days: DayCount) => {
    await AsyncStorage.setItem(STORAGE_KEY, String(days));
    setDays(days);
    setStatus('ready');
  }, []);

  const clearDaysPerWeek = useCallback(async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setDays(null);
    setStatus('ready');
  }, []);

  const value = useMemo(
    () => ({ status, daysPerWeek, setDaysPerWeek, clearDaysPerWeek }),
    [status, daysPerWeek, setDaysPerWeek, clearDaysPerWeek],
  );

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const value = useContext(PlanContext);
  if (value == null) {
    throw new Error('usePlan must be used within PlanProvider');
  }
  return value;
}
