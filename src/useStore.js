import { useCallback, useEffect, useState } from "react";
import { seedData, seedUnits, syncInvoices } from "./billing";

// All data is saved in this browser (localStorage).
// To go live, replace this file with calls to a real server/database.
const STORAGE_KEY = "minster-stornlok-v2"; // v2: real unit sizes and prices

function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* fall through to sample data */
  }
  return seedData();
}

export function useStore() {
  const [db, setDb] = useState(() => {
    const d = loadDb();
    d.rentals.forEach(syncInvoices);
    return d;
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }, [db]);

  // update(d => { ...change d... }) works on a copy, then saves it.
  const update = useCallback((fn) => {
    setDb((prev) => {
      const next = structuredClone(prev);
      fn(next);
      next.rentals.forEach(syncInvoices);
      return next;
    });
  }, []);

  const updateRental = useCallback(
    (id, fn) => update((d) => fn(d.rentals.find((r) => r.id === id), d)),
    [update],
  );

  const restoreSample = useCallback(() => setDb(seedData()), []);
  const clearAll = useCallback(() => setDb({ units: seedUnits(), rentals: [] }), []);

  return { db, update, updateRental, restoreSample, clearAll };
}
