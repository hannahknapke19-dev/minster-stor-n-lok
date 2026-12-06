import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, CloudOff } from "lucide-react";
import { useStore } from "./useStore";
import { Footer, Header } from "./components/Layout";
import { PAGES } from "./business";
import RentUnits from "./pages/RentUnits";
import Account from "./pages/Account";
import OwnerDashboard from "./pages/OwnerDashboard";

const pageFromHash = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "units");

export default function App() {
  const store = useStore();
  const [page, setPage] = useState(pageFromHash);
  const [email, setEmailState] = useState(() => localStorage.getItem("minster-email") || "");
  const [toast, setToast] = useState(null);
  const timer = useRef();

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    document.title = `${PAGES[page]} · Minster Stor-N-Lok`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page]);

  const setEmail = useCallback((e) => {
    const v = e.toLowerCase().trim();
    setEmailState(v);
    if (v) localStorage.setItem("minster-email", v);
    else localStorage.removeItem("minster-email");
  }, []);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const shared = { store, notify };

  return (
    <>
      <Header page={page} />
      {store.sync === "offline" && (
        <div className="sync-banner" role="status">
          <CloudOff />
          <span>Can't reach the server. Changes are saved on this device and will sync when the connection is back.</span>
          <button className="btn btn-secondary btn-sm" onClick={store.refresh}>Try again</button>
        </div>
      )}
      <main>
        {page === "units" && <RentUnits {...shared} onRented={(e) => { setEmail(e); location.hash = "account"; }} />}
        {page === "account" && <Account {...shared} email={email} setEmail={setEmail} />}
        {page === "admin" && <OwnerDashboard {...shared} />}
      </main>
      <Footer />
      {toast && (
        <div className="toast" role="status">
          <CircleCheck />
          {toast}
        </div>
      )}
    </>
  );
}
