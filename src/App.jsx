import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { useStore } from "./useStore";
import { useAuth } from "./useAuth";
import { OwnerSignIn, TenantSignIn } from "./components/SignIn";
import { Footer, Header } from "./components/Layout";
import { PAGES } from "./business";
import RentUnits from "./pages/RentUnits";
import Account from "./pages/Account";
import OwnerDashboard from "./pages/OwnerDashboard";

const pageFromHash = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "units");

export default function App() {
  const store = useStore();
  const [page, setPage] = useState(pageFromHash);
  const auth = useAuth();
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

  // Start at the top after signing in or out.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [auth.ownerSignedIn, auth.tenantEmail]);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const shared = { store, auth, notify };

  return (
    <>
      <Header page={page} />
      <main>
        {!auth.ready ? (
          <div className="container page-body" aria-busy="true" />
        ) : (
          <>
            {page === "units" && <RentUnits {...shared} onRented={() => { location.hash = "account"; }} />}
            {page === "account" && (auth.tenantEmail ? <Account {...shared} email={auth.tenantEmail} /> : <TenantSignIn auth={auth} />)}
            {page === "admin" && (auth.ownerSignedIn ? <OwnerDashboard {...shared} /> : <OwnerSignIn auth={auth} />)}
          </>
        )}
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
