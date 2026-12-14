import { useEffect, useState } from 'react';
import { subscribeToCounter } from '../services/firestoreRepository';

/**
 * Last auto-issued sequence for a two-digit year (from the shared counter),
 * or null while unknown / when there is no counter yet.
 */
export function useToCounter(yy: string): number | null {
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => {
    setLast(null);
    if (!/^\d{2}$/.test(yy)) return;
    return subscribeToCounter(yy, setLast);
  }, [yy]);
  return last;
}
