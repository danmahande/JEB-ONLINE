import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useCart, useRegion } from "@/lib/store";
import { countryDisplayName } from "@/lib/region-display";
import { useToast } from "@/hooks/use-toast";
import {
  fmt,
  MINIMUM_ORDER_WEIGHT_KG,
  lineTotalUsd,
  quoteCart,
} from "@/lib/format";
import { levyTag, pct } from "@/lib/levies";
import {
  CUSTOMER_CALLING_CODE,
  REGION_CALLING_CODES,
  normalizePhone,
} from "@/lib/phone";
import { CHECKOUT_PAYMENT_METHODS } from "@/lib/payment-methods";
import { resolveCheckoutRegion } from "@/lib/checkout-region";
import { PAYMENT_WINDOW_HOURS } from "@/lib/order-payment";
import {
  hasStepOneError,
  shouldReturnToStepOne,
} from "@/lib/checkout-flow";
import type { BusOperatorOption, RegionConfig, PlacedOrder } from "@/lib/types";

/* Payment methods come from the one shared list (src/lib/payment-methods.ts)
   so the picker and the order API can never drift. Cash on Delivery is gone:
   customers pay the FULL amount before anything is dispatched. */

/* Field order for focus management: after failed validation the FIRST broken
   field gets focus, in the order a customer reads the form. */
const FIELD_FOCUS_ORDER: readonly { key: string; id: string }[] = [
  { key: "name", id: "customer-name" },
  { key: "email", id: "customer-email" },
  { key: "phone", id: "customer-phone" },
  { key: "address", id: "customer-address" },
  { key: "city", id: "customer-city" },
  { key: "operatorId", id: "operator-group" },
  { key: "receiverName", id: "receiver-name" },
  { key: "receiverPhone", id: "receiver-phone" },
  { key: "paymentMethod", id: "payment-group" },
];

function focusFirstError(errors: Record<string, string>): void {
  for (const field of FIELD_FOCUS_ORDER) {
    if (!errors[field.key]) continue;
    // setTimeout(0): the caller may have just switched steps — the field is
    // not in the DOM until the next render commits.
    window.setTimeout(() => {
      document.getElementById(field.id)?.focus();
    }, 0);
    return;
  }
}

/* One fresh idempotency key per checkout attempt. Used on mount AND after a
   409 ORDER_CHANGED (the server says this key already produced a DIFFERENT
   order — the cart changed since — so the next tap must not reuse it). */
function freshIdempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function Checkout({
  regions,
  onPlaced,
  onBack,
}: {
  regions: RegionConfig[];
  onPlaced: (o: PlacedOrder) => void;
  onBack: () => void;
}) {
  const lines = useCart((s) => s.lines);
  const clear = useCart((s) => s.clear);
  const lockRegion = useRegion((s) => s.lockRegion);
  const unlockRegion = useRegion((s) => s.unlockRegion);
  const { toast } = useToast();

  /* The country is pinned the moment checkout opens, and the region store
     is locked for this component's lifetime (Part 1 + Part 2 of the
     checkout region lock): the quote, the operator fetch, the payment
     copy, the receiver calling code and the country in the order body all
     ride the pinned value — nothing in checkout reads the live store
     region after mount, so no code path can re-price an order in
     progress. The cleanup also runs after an order is placed (the
     checkout view unmounts for the confirmation). */
  const [pinnedRegion] = useState(() => useRegion.getState().region);

  useEffect(() => {
    lockRegion();
    return () => unlockRegion();
  }, [lockRegion, unlockRegion]);

  /* Single guarded lookup against the PINNED country — never a fallback
     to another region. `regions` is empty while the catalog fetch is in
     flight (loading); a pinned country the list no longer serves is
     "unavailable" and stops the checkout with a plain explanation. */
  const resolution = resolveCheckoutRegion(regions, pinnedRegion);
  const displayRegion = resolution.status === "ok" ? resolution.region : null;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [placing, setPlacing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState("");
  const [customer, setCustomer] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
  });

  /* ---- bus cargo operators + terminal receiver ----
     The list is stored WITH its region; a list from another region reads as
     "loading" with no options — so switching regions resets the choice
     without any synchronous setState (the React rule, and one less render). */
  const [operatorList, setOperatorList] = useState<{
    region: string;
    status: "loading" | "ready" | "error";
    list: BusOperatorOption[];
  }>({ region: "", status: "loading", list: [] });
  const [operatorId, setOperatorId] = useState("");
  const [receiver, setReceiver] = useState({ name: "", phone: "" });

  const activeRegionCode = displayRegion?.region ?? "";
  const operatorsState =
    operatorList.region === activeRegionCode ? operatorList.status : "loading";
  const operators =
    operatorList.region === activeRegionCode ? operatorList.list : [];
  const selectedOperator = operators.find((o) => o.id === operatorId) ?? null;

  /* ---- duplicate-order protection ----
     One idempotency key per checkout attempt (this component's lifetime): a
     retry after a dropped connection replays the ORIGINAL order instead of
     placing a second one that decrements stock twice. The key is made once
     here and REUSED across retries; a fresh visit to checkout remounts this
     component and gets a fresh key. */
  const idempotencyKeyRef = useRef<string>("");
  useEffect(() => {
    idempotencyKeyRef.current = freshIdempotencyKey();
  }, []);

  /* Operators follow the region (corridor fleet). Region switches reset the
     choice (see operatorList above) — an operator for one corridor never
     silently carries another. All state writes live in the async callbacks:
     the effect body starts the fetch and nothing else. The same function
     backs the error panel's "Try again". */
  const loadOperators = useCallback((code: string) => {
    fetch(`/api/shipping/operators?region=${encodeURIComponent(code)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad status"))))
      .then((data) => {
        setOperatorList({
          region: code,
          status: "ready",
          list: (data.operators as BusOperatorOption[]) ?? [],
        });
      })
      .catch(() => {
        setOperatorList({ region: code, status: "error", list: [] });
      });
  }, []);

  useEffect(() => {
    if (!displayRegion) return;
    loadOperators(displayRegion.region);
  }, [displayRegion, loadOperators]);

  /* An operator is REQUIRED only once its list has actually arrived. */
  const operatorRequired = operatorsState === "ready" && operators.length > 0;

  /* A late operator list (slow connection) can turn a chosen-free checkout
     into one that REQUIRES an operator while the customer is already on
     Review or Pay — Place order would then fail on fields that only render
     on step 1. Derived instead of an effect: while an operator is required
     and unchosen, the customer SEES step 1 whatever step they reached; the
     stored step resumes once they pick (or they walk forward again from
     Continue). */
  const currentStep = shouldReturnToStepOne({
    step,
    operatorRequired,
    operatorChosen: Boolean(operatorId),
  })
    ? 1
    : step;

  /* One quote for every display number — identical math to the order API,
     which re-prices server-side from the catalog (client totals are display
     only). The chosen operator drives the freight line. Never hand-roll
     duty/VAT sums again. */
  const q = useMemo(
    () => (displayRegion ? quoteCart(lines, displayRegion, selectedOperator) : null),
    [lines, displayRegion, selectedOperator]
  );

  /* Receiver phones are local to the DESTINATION country; customer phones
     default to the shop's own (Uganda). */
  const receiverCallingCode = displayRegion
    ? (REGION_CALLING_CODES[displayRegion.region] ?? CUSTOMER_CALLING_CODE)
    : CUSTOMER_CALLING_CODE;

  /* Validates the step-1 details (and, for placeOrder, the payment method).
     Every message is the same plain sentence the order API returns with a
     400, so the customer never sees two wordings for one problem. */
  function validateDetails(includePayment: boolean): Record<string, string> {
    const newErrors: Record<string, string> = {};

    if (!customer.name.trim()) newErrors.name = "Enter your full name.";
    if (customer.email.trim() && !/\S+@\S+\.\S+/.test(customer.email.trim()))
      newErrors.email = "That email address does not look right.";
    const phoneCheck = normalizePhone(customer.phone, CUSTOMER_CALLING_CODE);
    if (!phoneCheck.ok)
      newErrors.phone = "Enter a valid phone number, for example 0772 123 456.";

    if (!customer.address.trim())
      newErrors.address = "Enter your delivery address.";
    if (!customer.city.trim()) newErrors.city = "Enter your town or city.";

    if (operatorsState === "loading")
      newErrors.operatorId = "Wait for the list of bus companies to load.";
    if (operatorsState === "error")
      newErrors.operatorId =
        "We could not load the bus companies. Tap Try again.";
    if (operatorRequired && !operatorId)
      newErrors.operatorId = "Choose the bus company that carries your order.";
    if (operatorRequired) {
      if (!receiver.name.trim())
        newErrors.receiverName =
          "Enter the name of the person collecting your order.";
      const receiverCheck = normalizePhone(receiver.phone, receiverCallingCode);
      if (!receiverCheck.ok)
        newErrors.receiverPhone =
          "Enter a valid phone number for the receiver, for example 0754 123 456.";
    }

    if (includePayment && !paymentMethod)
      newErrors.paymentMethod = "Choose how you will pay.";

    return newErrors;
  }

  async function placeOrder() {
    setPlacing(true);
    const newErrors = validateDetails(true);
    setErrors(newErrors);

    /* A step-1 error while the customer stands on Pay is invisible — go
       back to step 1 where the field is, then focus it. */
    if (hasStepOneError(newErrors) && currentStep !== 1) {
      setStep(1);
      setPlacing(false);
      focusFirstError(newErrors);
      return;
    }
    if (Object.keys(newErrors).length > 0) {
      setPlacing(false);
      focusFirstError(newErrors);
      return;
    }

    try {
      /* Normalise once more for the wire (validateDetails already checked
         these; the fallback arm is unreachable and only keeps the types
         honest). The server normalises again — both sides must agree on
         the same stored string. */
      const customerPhoneCheck = normalizePhone(
        customer.phone,
        CUSTOMER_CALLING_CODE
      );
      const receiverPhoneCheck = operatorRequired
        ? normalizePhone(receiver.phone, receiverCallingCode)
        : null;

      /* Flat body — the exact contract /api/orders destructures, plus the
         idempotency key and the NORMALISED phones. The API re-prices and
         re-resolves the operator server-side; no money fields are sent. */
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customer.name.trim(),
          contact: customerPhoneCheck.ok
            ? customerPhoneCheck.value
            : customer.phone.trim(),
          email: customer.email.trim() || undefined,
          address: customer.address.trim(),
          city: customer.city.trim(),
          // The pinned country (identical to displayRegion.region whenever
          // the form renders — resolveCheckoutRegion matched it) — sent
          // straight from the pin so the order body can never drift from
          // the country the customer entered checkout with.
          country: pinnedRegion,
          paymentMethod,
          receiverName: operatorRequired ? receiver.name.trim() : undefined,
          receiverPhone:
            receiverPhoneCheck && receiverPhoneCheck.ok
              ? receiverPhoneCheck.value
              : operatorRequired
                ? receiver.phone.trim()
                : undefined,
          operatorId: operatorRequired ? operatorId : undefined,
          idempotencyKey: idempotencyKeyRef.current || undefined,
          cart: lines.map((l) => ({
            productId: l.productId,
            variantLabel: l.variantLabel,
            qty: l.qty,
          })),
        }),
      });

      const rateLimited = res.status === 429;
      let data: {
        success?: boolean;
        error?: string;
        order?: PlacedOrder;
        code?: string;
        existingOrderNumber?: string;
      } = {};
      try {
        data = await res.json();
      } catch {
        /* unparseable body — fall through to the generic failure below */
      }

      /* 409 ORDER_CHANGED: this key already produced an order with
         DIFFERENT items (the cart changed since that attempt). Never show
         the old confirmation for the new cart — point the customer at the
         earlier order, hand this checkout a FRESH key so the next tap
         creates the changed order, and keep the cart exactly as it is. */
      if (res.status === 409 && data.code === "ORDER_CHANGED") {
        idempotencyKeyRef.current = freshIdempotencyKey();
        toast({
          title: "Order already placed",
          description: `An earlier attempt from this checkout may already be placed as order ${
            data.existingOrderNumber ?? ""
          }. Check Track order. If you still want this order, tap Place order again.`,
          variant: "notice",
        });
        return;
      }

      if (!res.ok || !data.success || !data.order) {
        throw new Error(data.error || "Could not place the order — try again.", {
          cause: rateLimited ? "rate-limit" : undefined,
        });
      }

      clear();
      onPlaced(data.order);
    } catch (err) {
      /* A fetch that never reaches the server throws TypeError: the order
         was NOT placed — or the reply was lost on the way back. Either way
         the retry is safe (same idempotency key) and the customer must hear
         that plainly instead of fearing a double order. */
      const network = err instanceof TypeError;
      const rateLimited = err instanceof Error && err.cause === "rate-limit";
      toast({
        title: network ? "Connection lost" : "Order failed",
        description: network
          ? "We could not reach the shop. Check your connection, then tap Place order again — your order will not be placed twice."
          : err instanceof Error
            ? err.message
            : "Could not place the order — try again.",
        variant: network || !rateLimited ? "destructive" : "notice",
      });
    } finally {
      setPlacing(false);
    }
  }

  function goNext() {
    if (currentStep === 1) {
      const newErrors = validateDetails(false);
      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        focusFirstError(newErrors);
        return;
      }
      setErrors({});
    }
    setStep(currentStep === 1 ? 2 : 3);
  }

  function goBack() {
    if (currentStep === 1) {
      onBack();
    } else {
      setStep(currentStep === 3 ? 2 : 1);
    }
  }

  /* ---- guards (after hooks, before any region/quote access) ---- */

  if (lines.length === 0) {
    return (
      <div className="ms-container py-20 text-center">
        <h2 className="ms-serif-display mb-6 text-4xl text-hush">Your cart is empty</h2>
        <button onClick={onBack} className="ms-label ms-key min-h-11 px-8">
          ← Back to catalog
        </button>
      </div>
    );
  }

  if (resolution.status === "loading") {
    // regions still loading — show a panel, never crash
    return (
      <div className="ms-container flex items-center justify-center gap-3 py-24">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        <span className="ms-label text-hush">Loading regions…</span>
      </div>
    );
  }

  if (resolution.status === "unavailable") {
    // The pinned country left the served list mid-checkout (an admin
    // switched the corridor off). Never quote another country — say what
    // happened and send the customer back to pick a served one. The cart
    // is untouched.
    return (
      <div className="ms-container py-16 text-center">
        <h2 className="mb-3 text-2xl font-bold text-ink">
          We can no longer deliver to {pinnedRegion} from this checkout
        </h2>
        <p className="mb-6 text-base text-hush">
          Go back, choose another country, and start checkout again.
        </p>
        <button onClick={onBack} className="ms-key min-h-11 px-6">
          Back to products
        </button>
      </div>
    );
  }

  if (!displayRegion || !q) {
    // Unreachable after the status guards above (a resolved region always
    // quotes) — kept so the narrowing below stays honest. Same treatment.
    return (
      <div className="ms-container flex items-center justify-center gap-3 py-24">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        <span className="ms-label text-hush">Loading regions…</span>
      </div>
    );
  }

  if (q.totalWeightKg < MINIMUM_ORDER_WEIGHT_KG) {
    const remainingKg = Math.max(
      0,
      Math.ceil(MINIMUM_ORDER_WEIGHT_KG - q.totalWeightKg)
    );
    return (
      <div className="ms-container py-16 text-center">
        <h2 className="ms-serif-display mb-3 text-2xl text-ink">Minimum order: {MINIMUM_ORDER_WEIGHT_KG} kg</h2>
        <p className="mb-6 text-base text-hush">
          {Math.floor(q.totalWeightKg)} of {MINIMUM_ORDER_WEIGHT_KG} kg. Add {remainingKg} more kg to checkout.
        </p>
        <button onClick={onBack} className="ms-key min-h-12 px-6">
          Back to products
        </button>
      </div>
    );
  }

  const money = (usd: number) => fmt(usd, displayRegion);

  return (
    <div className="ms-container py-8">
      <div className="mx-auto max-w-4xl">
        {/* Progress */}
        <div className="mb-12">
          <div className="flex items-center justify-between">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex flex-col items-center gap-2">
                <div
                  className={`flex size-8 items-center justify-center rounded-full ${
                    currentStep >= s
                      ? "bg-brand text-white"
                      : "border border-line bg-white text-ink"
                  }`}
                >
                  {s}
                </div>
                <span className="text-sm font-semibold text-hush">
                  {s === 1 ? "Your details" : s === 2 ? "Review" : "Pay"}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex h-1 w-full overflow-hidden rounded-full bg-line">
            <div
              className="h-full bg-brand transition-all duration-300 ease-out"
              style={{ width: `${(currentStep / 3) * 100}%` }}
            />
          </div>
        </div>

        {/* Step 1: delivery details */}
        {currentStep === 1 && (
          <div className="ms-tile p-6 md:p-8">
            <h2 className="ms-serif-display mb-6 text-2xl">Your details</h2>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <label htmlFor="customer-name" className="mb-2 block text-sm font-semibold text-ink">
                  Full name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="customer-name"
                  type="text"
                  autoComplete="name"
                  value={customer.name}
                  onChange={(e) =>
                    setCustomer({ ...customer, name: e.target.value })
                  }
                  className={`ms-field w-full ${errors.name ? "border-red-600" : ""}`}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "customer-name-error" : undefined}
                  placeholder="Grace Atim"
                />
                {errors.name && (
                  <p id="customer-name-error" className="mt-1 text-sm text-red-700" role="alert">{errors.name}</p>
                )}
              </div>
              <div>
                <label htmlFor="customer-email" className="mb-2 block text-sm font-semibold text-ink">
                  Email <span className="font-normal text-hush">(optional)</span>
                </label>
                <input
                  id="customer-email"
                  type="email"
                  autoComplete="email"
                  value={customer.email}
                  onChange={(e) =>
                    setCustomer({ ...customer, email: e.target.value })
                  }
                  className={`ms-field w-full ${errors.email ? "border-red-600" : ""}`}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "customer-email-error" : undefined}
                  placeholder="you@example.com"
                />
                {errors.email && (
                  <p id="customer-email-error" className="mt-1 text-sm text-red-700" role="alert">{errors.email}</p>
                )}
                <p className="mt-1 text-sm text-hush">
                  We send your order confirmation here if you give one.
                </p>
              </div>
              <div>
                <label htmlFor="customer-phone" className="mb-2 block text-sm font-semibold text-ink">
                  Phone number <span aria-hidden="true">*</span>
                </label>
                <input
                  id="customer-phone"
                  type="tel"
                  autoComplete="tel"
                  value={customer.phone}
                  onChange={(e) =>
                    setCustomer({ ...customer, phone: e.target.value })
                  }
                  className={`ms-field w-full ${errors.phone ? "border-red-600" : ""}`}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "customer-phone-error" : undefined}
                  placeholder="0772 123 456"
                />
                {errors.phone && (
                  <p id="customer-phone-error" className="mt-1 text-sm text-red-700" role="alert">{errors.phone}</p>
                )}
                <p className="mt-1 text-sm text-hush">
                  We call this number about your order.
                </p>
              </div>
              <div>
                <label htmlFor="customer-city" className="mb-2 block text-sm font-semibold text-ink">
                  Town or city <span aria-hidden="true">*</span>
                </label>
                <input
                  id="customer-city"
                  type="text"
                  autoComplete="address-level2"
                  value={customer.city}
                  onChange={(e) =>
                    setCustomer({ ...customer, city: e.target.value })
                  }
                  className={`ms-field w-full ${errors.city ? "border-red-600" : ""}`}
                  aria-invalid={Boolean(errors.city)}
                  aria-describedby={errors.city ? "customer-city-error" : undefined}
                  placeholder="Kampala"
                />
                {errors.city && (
                  <p id="customer-city-error" className="mt-1 text-sm text-red-700" role="alert">{errors.city}</p>
                )}
              </div>
              <div className="md:col-span-2">
                <label htmlFor="customer-address" className="mb-2 block text-sm font-semibold text-ink">
                  Delivery address <span aria-hidden="true">*</span>
                </label>
                <input
                  id="customer-address"
                  type="text"
                  autoComplete="street-address"
                  value={customer.address}
                  onChange={(e) =>
                    setCustomer({ ...customer, address: e.target.value })
                  }
                  className={`ms-field w-full ${errors.address ? "border-red-600" : ""}`}
                  aria-invalid={Boolean(errors.address)}
                  aria-describedby={errors.address ? "customer-address-error" : undefined}
                  placeholder="Street, building or landmark"
                />
                {errors.address && (
                  <p id="customer-address-error" className="mt-1 text-sm text-red-700" role="alert">{errors.address}</p>
                )}
              </div>
              <div>
                <label htmlFor="customer-country" className="mb-2 block text-sm font-semibold text-ink">
                  Country
                </label>
                <input
                  id="customer-country"
                  type="text"
                  autoComplete="country-name"
                  value={countryDisplayName(displayRegion.countryName)}
                  readOnly
                  className="ms-field w-full bg-muted"
                />
                {/* The header control is locked while checkout is open —
                    this button is the way out. The cart is kept, so
                    nothing is lost. */}
                <button
                  type="button"
                  onClick={() => {
                    toast({
                      title: "Choose your country in the top bar, then tap Checkout again.",
                    });
                    onBack();
                  }}
                  className="mt-1 min-h-11 text-sm font-semibold text-brand underline-offset-4 hover:underline"
                >
                  Change country
                </button>
              </div>
            </div>

            {/* ---- bus cargo operator + terminal receiver ---- */}
            {operatorsState === "loading" && (
              <div className="mt-8 flex items-center gap-3 border-t border-line pt-8" id="operator-group" tabIndex={-1}>
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden="true" />
                <p className="text-sm text-hush">
                  Loading the bus companies for {countryDisplayName(displayRegion.countryName)}…
                </p>
              </div>
            )}
            {operatorsState === "error" && (
              <div className="mt-8 border-t border-line pt-8" id="operator-group" tabIndex={-1}>
                <h3 className="text-sm font-bold text-ink">Bus company</h3>
                <p className="mb-3 mt-1 text-sm text-hush">
                  We could not load the bus companies. Check your connection.
                </p>
                <button
                  type="button"
                  onClick={() => loadOperators(displayRegion.region)}
                  className="min-h-11 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-paper"
                >
                  Try again
                </button>
                {errors.operatorId && (
                  <p className="mt-2 text-sm text-red-700" role="alert">{errors.operatorId}</p>
                )}
              </div>
            )}
            {operatorsState === "ready" && operators.length > 0 && (
              <div className="mt-8 border-t border-line pt-8" id="operator-group" tabIndex={-1}>
                <h3 className="text-sm font-bold text-ink">Bus company <span aria-hidden="true">*</span></h3>
                <p className="mb-4 mt-1 text-sm text-hush">
                  Your order travels with the company you pick. The freight
                  charge is their tariff — per kilo, with a minimum charge.
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2" role="radiogroup" aria-label="Bus company">
                  {operators.map((o) => {
                    const selected = operatorId === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setOperatorId(o.id)}
                        className={`min-h-11 border px-4 py-3 text-left transition-colors ${
                          selected ? "border-forest bg-forest text-white" : "border-line bg-white hover:border-ink"
                        }`}
                      >
                        <span className="font-semibold">{o.name}</span>
                        <span className={`mt-1 block text-sm ${selected ? "text-white/80" : "text-hush"}`}>
                          Kampala → {countryDisplayName(displayRegion.countryName)} · {o.transitDaysMin}–{o.transitDaysMax}{" "}
                          {o.transitDaysMax === 1 ? "day" : "days"}
                        </span>
                        <span className={`mt-0.5 block text-sm ${selected ? "text-white/80" : "text-hush"}`}>
                          ${o.cargoRatePerKg.toFixed(2)}/kg · minimum ${o.minCharge.toFixed(2)}
                        </span>
                        <span className={`mt-1 block text-sm leading-relaxed ${selected ? "text-white/70" : "text-hush"}`}>
                          {o.bookingNote}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.operatorId && (
                  <p className="mt-2 text-sm text-red-700" role="alert">{errors.operatorId}</p>
                )}

                <h3 className="mt-8 text-sm font-bold text-ink">Receiver at the destination <span aria-hidden="true">*</span></h3>
                <p className="mb-4 mt-1 text-sm text-hush">
                  The person collecting the order at the {countryDisplayName(displayRegion.countryName)} bus
                  terminal. They may be asked for ID matching this name.
                </p>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label htmlFor="receiver-name" className="mb-2 block text-sm font-semibold text-ink">
                      Receiver name <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="receiver-name"
                      type="text"
                      value={receiver.name}
                      onChange={(e) => setReceiver({ ...receiver, name: e.target.value })}
                      className={`ms-field w-full ${errors.receiverName ? "border-red-600" : ""}`}
                      aria-invalid={Boolean(errors.receiverName)}
                      aria-describedby={errors.receiverName ? "receiver-name-error" : undefined}
                      placeholder="Who collects at the terminal"
                    />
                    {errors.receiverName && (
                      <p id="receiver-name-error" className="mt-1 text-sm text-red-700" role="alert">{errors.receiverName}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="receiver-phone" className="mb-2 block text-sm font-semibold text-ink">
                      Receiver phone <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="receiver-phone"
                      type="tel"
                      value={receiver.phone}
                      onChange={(e) => setReceiver({ ...receiver, phone: e.target.value })}
                      className={`ms-field w-full ${errors.receiverPhone ? "border-red-600" : ""}`}
                      aria-invalid={Boolean(errors.receiverPhone)}
                      aria-describedby={errors.receiverPhone ? "receiver-phone-error" : undefined}
                      placeholder="A local number in the destination country"
                    />
                    {errors.receiverPhone && (
                      <p id="receiver-phone-error" className="mt-1 text-sm text-red-700" role="alert">{errors.receiverPhone}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
            {operatorsState === "ready" && operators.length === 0 && (
              <p className="mt-8 border-t border-line pt-6 text-sm text-hush">
                Freight for this destination is quoted at standard forwarder
                rates — no bus company runs this corridor.
              </p>
            )}

            {/* live freight + running total — the same quote step 2 confirms,
                visible WHILE the operator choice is made: the tariff
                difference between companies is the decision, and it was
                invisible until the review step. Display-only; the API
                re-prices server-side as always. */}
            <div className="mt-8 border-t border-line pt-6">
              <div className="ms-field p-4 md:p-5">
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <span>
                      Subtotal · {lines.length} {lines.length === 1 ? "line" : "lines"} ·{" "}
                      {q.totalWeightKg} kg
                    </span>
                    <span>{money(q.subtotal)}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <span>
                      {selectedOperator
                        ? `Bus cargo — ${selectedOperator.name} ($${selectedOperator.cargoRatePerKg.toFixed(2)}/kg, min $${selectedOperator.minCharge.toFixed(2)})`
                        : "Freight — standard forwarder"}
                    </span>
                    <span>{money(q.shipping)}</span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-2 font-bold">
                    <span>Estimated total</span>
                    <span className="text-brand">{money(q.total)}</span>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-5 text-hush">
                  Duty, levies and VAT for {countryDisplayName(displayRegion.countryName)} are already in
                  the estimate — the full line-by-line breakdown is on the next step.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: review — every line shows ITS OWN total, not the unit
            price (lineTotalUsd), because that is the number the customer
            is approving. */}
        {currentStep === 2 && (
          <div className="ms-tile p-6 md:p-8">
            <h2 className="ms-serif-display mb-6 text-2xl">Review your order</h2>

            <div className="mb-8">
              <h3 className="mb-4 text-sm font-bold text-ink">Delivery address</h3>
              <div className="ms-field p-4">
                <p className="font-medium">{customer.name}</p>
                <p>{customer.address}</p>
                <p>{customer.city}, {countryDisplayName(displayRegion.countryName)}</p>
                <p className="mt-2">{customer.email.trim() || "No email given"} · {customer.phone}</p>
              </div>
            </div>

            {selectedOperator && (
              <div className="mb-8">
                <h3 className="mb-4 text-sm font-bold text-ink">Bus cargo</h3>
                <div className="ms-field p-4">
                  <p className="font-medium">{selectedOperator.name}</p>
                  <p className="text-sm text-hush">
                    Kampala → {countryDisplayName(displayRegion.countryName)} · {selectedOperator.transitDaysMin}–
                    {selectedOperator.transitDaysMax}{" "}
                    {selectedOperator.transitDaysMax === 1 ? "day" : "days"} · $
                    {selectedOperator.cargoRatePerKg.toFixed(2)}/kg · minimum $
                    {selectedOperator.minCharge.toFixed(2)}
                  </p>
                  <p className="mt-2 text-sm text-hush">
                    Receiver: <b className="text-ink">{receiver.name || "—"}</b> ·{" "}
                    {receiver.phone || "—"} (collects at the destination bus terminal)
                  </p>
                </div>
              </div>
            )}

            <div className="mb-8">
              <h3 className="mb-4 text-sm font-bold text-ink">Items</h3>
              <div className="ms-field divide-y">
                {lines.map((l) => {
                  const isGrain = l.variantLabel === "KG";
                  const lineTotal = lineTotalUsd(l);
                  return (
                    <div key={`${l.productId}-${l.variantLabel}`} className="flex items-center justify-between gap-4 p-4">
                      <div className="flex items-center gap-4">
                        <div className="relative size-16 shrink-0 overflow-hidden rounded bg-muted">
                          <Image
                            src={l.image || "/products/placeholder.png"}
                            alt={l.productLabel}
                            width={64}
                            height={64}
                            className="size-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-medium">{l.productLabel}</p>
                          <p className="text-sm text-hush">
                            {l.variantLabel} · {l.qty}
                            {isGrain ? " kg" : " ×"} · ${l.unitPriceUsd.toFixed(2)}
                            {isGrain ? "/kg" : " each"}
                          </p>
                        </div>
                      </div>
                      <p className="whitespace-nowrap font-medium" aria-label={`Line total for ${l.productLabel}`}>
                        {money(lineTotal)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="ms-field p-4 md:p-6">
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{money(q.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Import duty ({pct(displayRegion.dutyRate)})</span>
                  <span>{money(q.duty)}</span>
                </div>
                {q.levies.length > 0 && (
                  <div className="flex justify-between">
                    <span>Border levies ({levyTag(displayRegion.region)})</span>
                    <span>{money(q.leviesTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>VAT ({pct(displayRegion.vatRate)})</span>
                  <span>{money(q.vat)}</span>
                </div>
                <div className="flex justify-between">
                  <span>
                    {selectedOperator
                      ? `Bus cargo — ${selectedOperator.name}`
                      : "Freight"}
                  </span>
                  <span>{money(q.shipping)}</span>
                </div>
                <div className="flex justify-between border-t border-line pt-3 text-base font-bold">
                  <span>Total</span>
                  <span className="text-brand">{money(q.total)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: pay — the site never charges anything itself; the
            customer pays the full amount by hand, BEFORE dispatch. The copy
            states the deadline plainly: 24 hours, or the order is cancelled
            and the stock released. */}
        {currentStep === 3 && (
          <div className="ms-tile p-6 md:p-8">
            <h2 className="ms-serif-display mb-6 text-2xl">Pay for your order</h2>

            <div className="ms-field p-6">
              <div className="mb-6">
                <div className="mb-4 flex items-baseline justify-between gap-4">
                  <h3 className="text-base font-bold text-ink">Amount to pay</h3>
                  <p className="text-brand text-lg font-bold">{money(q.total)}</p>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-hush">Items ({lines.length} {lines.length === 1 ? "line" : "lines"}, {q.totalWeightKg} kg)</span>
                    <span>{money(q.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-hush">Duty, levies and VAT</span>
                    <span>{money(q.duty + q.leviesTotal + q.vat)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-hush">
                      {selectedOperator ? `Bus cargo — ${selectedOperator.name}` : "Freight"}
                    </span>
                    <span>{money(q.shipping)}</span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-2 font-bold">
                    <span>Total</span>
                    <span>{money(q.total)}</span>
                  </div>
                </div>
              </div>

              <div className="mb-6 rounded-lg border border-brand/30 bg-brand/5 p-4 text-sm leading-relaxed text-ink">
                <p className="mb-1 font-bold">Nothing is charged on this site.</p>
                <p>
                  After you place the order, we send the payment steps for the
                  method you pick below. Pay the full amount within{" "}
                  {PAYMENT_WINDOW_HOURS} hours to keep your order — unpaid
                  orders are cancelled and the goods go back to stock. Use your
                  order number as the payment reference.
                </p>
              </div>

              <h3 className="mb-3 text-sm font-bold text-ink" id="payment-group" tabIndex={-1}>
                How will you pay? <span aria-hidden="true">*</span>
              </h3>
              <div
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                role="radiogroup"
                aria-labelledby="payment-group"
              >
                {CHECKOUT_PAYMENT_METHODS.map((m) => {
                  const selected = paymentMethod === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setPaymentMethod(m.key)}
                      className={`min-h-11 border px-4 py-3 text-left transition-colors ${
                        selected
                          ? "border-forest bg-forest text-white"
                          : "border-line bg-white hover:border-ink"
                      }`}
                    >
                      <span className="font-semibold">{m.label}</span>
                      <span className={`mt-1 block text-sm ${selected ? "text-white/70" : "text-hush"}`}>
                        {m.description}
                      </span>
                    </button>
                  );
                })}
              </div>
              {errors.paymentMethod && (
                <p className="mt-2 text-sm text-red-700" role="alert">{errors.paymentMethod}</p>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  onClick={goBack}
                  className="min-h-11 rounded-[10px] border border-[#8C8467] bg-white px-4 text-[15px] font-semibold text-ink transition-colors hover:bg-paper disabled:opacity-50"
                  disabled={placing}
                >
                  Back
                </button>
                <button
                  onClick={placeOrder}
                  disabled={placing}
                  className="ms-key ms-key-accent min-h-11 px-4 flex items-center justify-center gap-2"
                >
                  {placing ? (
                    <>
                      <span className="w-4 h-4 border-2 border-forest-deep border-t-transparent rounded-full animate-spin" aria-hidden="true"></span>
                      Placing order…
                    </>
                  ) : (
                    "Place order"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Navigation — one marigold main action per screen (Continue /
            Place order); Back is the quiet secondary. */}
        <div className="mt-8 flex justify-between">
          <button
            onClick={goBack}
            className="min-h-11 rounded-[10px] border border-[#8C8467] bg-white px-6 text-[15px] font-semibold text-ink transition-colors hover:bg-paper disabled:opacity-50"
            disabled={placing}
          >
            {currentStep === 1 ? "Cancel" : "Back"}
          </button>
          {currentStep < 3 && (
            <button
              onClick={goNext}
              className="ms-key ms-key-accent min-h-11 px-6"
              disabled={placing}
            >
              {currentStep === 2 ? "Continue to pay →" : "Continue"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
