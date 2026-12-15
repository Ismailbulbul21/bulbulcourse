import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { PaymentService, type SifaloStatus } from "../services/payment.service";
import Spinner from "../components/Spinner";

/**
 * Sifalo's card page sends the student back here: /pay/return?order=<id>&sid=<sid>.
 * The server asks Sifalo whether the payment really went through; only then
 * does the course or seat open.
 */
export default function PayReturn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const orderId = params.get("order") ?? params.get("order_id") ?? "";
  const sid = params.get("sid");
  const [result, setResult] = useState<SifaloStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) {
      setError("Dalabka lama helin.");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const s = await PaymentService.waitForSifalo(orderId, sid);
        if (cancelled) return;
        if (s.status === "paid") {
          await queryClient.invalidateQueries();
          if (s.kind === "course" && s.course_id) {
            navigate(`/learn/${s.course_id}`, { replace: true });
            return;
          }
        }
        setResult(s);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId, sid, navigate, queryClient]);

  if (error) {
    return (
      <div className="page page-narrow">
        <div className="card empty-state">
          <h3>Wax khalad ah ayaa dhacay</h3>
          <p>{error}</p>
          <Link to="/dashboard" className="btn btn-primary">Tag Dashboard-ka</Link>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="page page-narrow">
        <div className="card checkout-waiting">
          <Spinner label="Waxaan hubinaynaa lacag bixintaada…" />
          <p>Fadlan bogga ha ka bixin. Waxay qaadan kartaa dhowr ilbiriqsi.</p>
        </div>
      </div>
    );
  }

  if (result.status === "paid") {
    // Live class seat (courses already went to the player).
    return (
      <div className="page page-narrow">
        <div className="card empty-state">
          <h3>✓ Lacagta waa la helay, kursigaagu waa diyaar!</h3>
          <p>Linkiga Google Meet wuxuu kaaga soo muuqan doonaa bogga fasalka iyo Dashboard-kaaga.</p>
          <Link to={result.class_id ? `/live?class=${result.class_id}` : "/live"} className="btn btn-primary">
            Eeg fasalka
          </Link>
        </div>
      </div>
    );
  }

  const back = result.kind === "course" && result.course_id ? `/checkout/${result.course_id}` : "/live";
  return (
    <div className="page page-narrow">
      <div className="card empty-state">
        {result.status === "failed" ? (
          <>
            <h3>Lacag bixintu way fashilantay</h3>
            <p>{result.message ?? "Lacag lagaama jarin. Fadlan mar kale isku day, ama dooro hab kale."}</p>
          </>
        ) : (
          <>
            <h3>Wali lama xaqiijin</h3>
            <p>
              Haddii lacag lagaa jaray, si toos ah ayaa loo xaqiijin doonaa dhowr daqiiqo gudahood.
              Eeg Dashboard-kaaga, ama nala soo xiriir.
            </p>
          </>
        )}
        <Link to={back} className="btn btn-primary">Mar kale isku day</Link>
      </div>
    </div>
  );
}
