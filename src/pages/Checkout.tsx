import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  PAYMENT_CHANNELS,
  paymentSchema,
  type PaymentInput,
} from "../schemas/course.schema";
import { CourseService } from "../services/courses.service";
import { PurchaseService } from "../services/purchases.service";
import { PaymentService } from "../services/payment.service";
import { formatPrice, hasDiscount } from "../components/CourseCard";
import Spinner from "../components/Spinner";
import ErrorMessage from "../components/ErrorMessage";

export default function Checkout() {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const redirecting = useRef(false);

  const courseQuery = useQuery({
    queryKey: ["course", courseId],
    queryFn: () => CourseService.getById(courseId!),
    enabled: Boolean(courseId),
  });

  const purchasedQuery = useQuery({
    queryKey: ["purchased-check", courseId],
    queryFn: () => PurchaseService.hasPurchased(courseId!),
    enabled: Boolean(courseId),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { payment_channel: "EVC", phone_number: "" },
  });

  // The phone placeholder follows the selected wallet (e.g. ZAAD → 634…).
  const selectedChannel = watch("payment_channel");
  const activeChannel =
    PAYMENT_CHANNELS.find((c) => c.value === selectedChannel) ?? PAYMENT_CHANNELS[0];

  if (courseQuery.isPending || purchasedQuery.isPending) {
    return <Spinner label="Sugaya…" />;
  }
  if (courseQuery.isError) {
    return <ErrorMessage error={courseQuery.error} onRetry={() => courseQuery.refetch()} />;
  }

  const course = courseQuery.data;

  if (purchasedQuery.data === true) {
    navigate(`/learn/${course.id}`, { replace: true });
    return null;
  }

  // Upcoming courses cannot be bought yet (the server enforces this too).
  if (course.status === "coming_soon") {
    return (
      <div className="page page-narrow">
        <div className="card empty-state">
          <h3>🔜 Koorsadan weli lama furin</h3>
          <p>Goordhow ayee soo baxaysaa — soo laabo mar dambe.</p>
          <Link to={`/course/${course.id}`} className="btn btn-primary">
            ← Ku laabo koorsada
          </Link>
        </div>
      </div>
    );
  }

  const isFree = Number(course.price) <= 0;

  async function onSubmit(values: PaymentInput) {
    setPayError(null);
    setPaying(true);
    try {
      const r = await PaymentService.createPayment(
        course.id,
        values.payment_channel,
        values.phone_number
      );
      if (r.status === "redirect") {
        redirecting.current = true;
        // Card: Sifalo's secure page; it sends the student back to /pay/return.
        window.location.assign(r.checkout_url);
        return;
      }
      if (r.status === "pending") {
        // eDahab PIN not answered yet: keep asking the server.
        const s = await PaymentService.waitForSifalo(r.order_id);
        if (s.status !== "paid") {
          throw new Error(
            s.status === "failed"
              ? s.message ?? "Lacag bixintu way fashilantay. Fadlan mar kale isku day."
              : "Wali lama xaqiijin lacag bixinta. Haddii lacag lagaa jaray, koorsadu si toos ah ayay u furmi doontaa — eeg Dashboard-ka."
          );
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["my-purchases"] });
      await queryClient.invalidateQueries({ queryKey: ["purchased", course.id] });
      await queryClient.invalidateQueries({ queryKey: ["purchased-check", course.id] });
      navigate(`/learn/${course.id}`, { replace: true });
    } catch (e) {
      setPayError(
        e instanceof Error ? e.message : "Lacag bixintu waa fashilantay. Fadlan mar kale isku day."
      );
    } finally {
      if (!redirecting.current) setPaying(false);
    }
  }

  return (
    <div className="page page-narrow">
      <h1>Bixinta Koorsada</h1>

      <div className="card checkout-summary">
        <h3>{course.title}</h3>
        <div className="checkout-price-block">
          <span className="checkout-price-label">Lacagta</span>
          {hasDiscount(course) && (
            <s className="price-old">
              {formatPrice(course.compare_at_price!, course.currency)}
            </s>
          )}
          <div className="checkout-price">{formatPrice(course.price, course.currency)}</div>
        </div>
      </div>

      {paying ? (
        <div className="card checkout-waiting">
          {selectedChannel === "CARD" ? (
            <Spinner label="Bogga kaarka ee Sifalo Pay ayaa la furayaa…" />
          ) : (
            <>
              <Spinner label="La sugayo xaqiijinta lacag bixinta…" />
              <p>
                <strong>Fiiri taleefankaaga.</strong> Ansixi codsiga lacag bixinta si aad u
                furto koorsada. Waxay qaadan kartaa ilaa laba daqiiqo — fadlan bogga ha ka
                bixin.
              </p>
            </>
          )}
        </div>
      ) : (
        <form className="card form-card" onSubmit={handleSubmit(onSubmit)} noValidate>
          {payError && <div className="error-box">{payError}</div>}

          {!isFree && (
            <>
              <fieldset className="channel-picker">
                <legend>Ku bixi</legend>
                <div className="channel-options">
                  {PAYMENT_CHANNELS.map((c) => (
                    <label key={c.value} className="radio-card">
                      <input
                        type="radio"
                        value={c.value}
                        {...register("payment_channel")}
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
                {errors.payment_channel && (
                  <span className="field-error">{errors.payment_channel.message}</span>
                )}
              </fieldset>

              {selectedChannel === "CARD" ? (
                <p className="muted">
                  🔒 Waxaa lagu geyn doonaa bogga ammaan ah ee Sifalo Pay si aad ugu bixiso
                  Visa ama Mastercard. Xogta kaarkaaga anaga nalama siiyo.
                </p>
              ) : (
              <label>
                Lambarka {activeChannel.label}
                <input
                  type="tel"
                  placeholder={`tusaale: ${activeChannel.placeholder}`}
                  autoComplete="tel"
                  {...register("phone_number")}
                />
                {errors.phone_number && (
                  <span className="field-error">{errors.phone_number.message}</span>
                )}
              </label>
              )}
            </>
          )}

          {isFree && (
            <input type="hidden" value="000000000" {...register("phone_number")} />
          )}

          <button type="submit" className="btn btn-primary btn-block btn-lg">
            {isFree
              ? "Isku diiwaan geli bilaash"
              : `Bixi ${formatPrice(course.price, course.currency)}`}
          </button>
          <p className="muted">
            Lacag bixinta waxaa lagu xaqiijiyaa taleefankaaga. Koorsada waa la furayaa
            isla markiiba marka la ansixiyo.
          </p>
        </form>
      )}
    </div>
  );
}
