import { useCallback, useEffect, useRef, useState } from "react";
import { seedData, seedUnits, syncInvoices } from "./billing";

// App data lives in the database behind /api (see server/). This browser keeps a copy so the app opens
// instantly and keeps working when the server can't be reached; changes made offline are sent later.
const CACHE_KEY = "minster-stornlok-v3";
const LEGACY_KEY = "minster-stornlok-v2"; // data saved before the app had a server

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

const withBills = (d) => {
  d.rentals.forEach(syncInvoices);
  return d;
};

async function api(path, body) {
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res.json();
}

// What changed between two versions of the data, in the shape POST /api/changes expects.
export function diff(prev, next) {
  const changed = (items, before) =>
    items.filter((x) => JSON.stringify(before.get(x.id)) !== JSON.stringify(x));
  const nextIds = new Set(next.rentals.map((r) => r.id));
  return {
    units: changed(next.units, new Map(prev.units.map((u) => [u.id, u]))),
    rentals: changed(next.rentals, new Map(prev.rentals.map((r) => [r.id, r]))),
    deletedRentals: prev.rentals.filter((r) => !nextIds.has(r.id)).map((r) => r.id),
  };
}
const isEmptyDiff = (c) => !c.units.length && !c.rentals.length && !c.deletedRentals.length;

// `sync` is "loading" (first fetch), "saving", "saved", or "offline" (changes are kept here until the server is back).
export function useStore() {
  const [initial] = useState(() => {
    const cache = read(CACHE_KEY);
    const legacy = cache ? null : read(LEGACY_KEY);
    return { data: withBills(cache?.data ?? legacy ?? seedData()), base: cache?.base ?? null, legacy: !!legacy };
  });
  const [db, setDb] = useState(initial.data);
  const [sync, setSync] = useState("loading");

  const dbRef = useRef(initial.data); // what the screen shows
  const baseRef = useRef(initial.base); // the last data the server confirmed; null until the first load
  const legacyRef = useRef(initial.legacy);
  const queue = useRef(Promise.resolve());
  const busy = useRef(0);

  const show = useCallback((next) => {
    dbRef.current = next;
    setDb(next);
  }, []);
  const saveCache = useCallback(
    () => localStorage.setItem(CACHE_KEY, JSON.stringify({ data: dbRef.current, base: baseRef.current })),
    [],
  );
  useEffect(saveCache, [db, saveCache]);

  // Server calls run one at a time, in order.
  const enqueue = useCallback((task) => {
    busy.current++;
    queue.current = queue.current
      .then(() => {
        setSync((s) => (s === "loading" ? s : "saving"));
        return task();
      })
      .then(
        () => "saved",
        () => "offline",
      )
      .then((state) => {
        busy.current--;
        saveCache();
        if (!busy.current) setSync(state);
      });
    return queue.current;
  }, [saveCache]);

  // Sends whatever the server doesn't have yet.
  const push = useCallback(async () => {
    if (!baseRef.current) return; // nothing to compare against until the first load
    const snapshot = dbRef.current;
    const changes = diff(baseRef.current, snapshot);
    if (isEmptyDiff(changes)) return;
    await api("/changes", changes);
    baseRef.current = snapshot;
  }, []);

  // Sends local changes, then loads the latest data (including changes made on other devices).
  const pull = useCallback(async () => {
    await push();
    const before = dbRef.current;
    let data = await api("/data");
    if (data.fresh && legacyRef.current) {
      // First visit since the server was added: keep the tenants saved in this browser.
      data = await api("/import", { units: before.units, rentals: before.rentals });
    }
    if (legacyRef.current) localStorage.removeItem(LEGACY_KEY);
    legacyRef.current = false;
    const { fresh: _, ...clean } = data;
    baseRef.current = clean;
    // If the user changed something while we were loading, keep it; the next push sends it.
    if (dbRef.current === before) show(withBills(structuredClone(clean)));
  }, [push, show]);

  const refresh = useCallback(() => enqueue(pull), [enqueue, pull]);

  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);

  // update(d => { ...change d... }) works on a copy, shows it right away, then saves what changed.
  const update = useCallback(
    (fn) => {
      const next = structuredClone(dbRef.current);
      fn(next);
      show(withBills(next));
      // Before the first successful load, pull() sends the change once the server is reachable.
      enqueue(baseRef.current ? push : pull);
    },
    [enqueue, push, pull, show],
  );

  const updateRental = useCallback(
    (id, fn) => update((d) => fn(d.rentals.find((r) => r.id === id), d)),
    [update],
  );

  const reset = useCallback(
    (sample) => {
      const local = withBills(sample ? seedData() : { units: seedUnits(), rentals: [] });
      show(local);
      enqueue(async () => {
        const data = await api("/reset", { sample });
        baseRef.current = data;
        legacyRef.current = false;
        if (dbRef.current === local) show(withBills(structuredClone(data)));
      });
    },
    [enqueue, show],
  );
  const restoreSample = useCallback(() => reset(true), [reset]);
  const clearAll = useCallback(() => reset(false), [reset]);

  return { db, sync, update, updateRental, restoreSample, clearAll, refresh };
}
