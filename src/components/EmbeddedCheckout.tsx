import { useState } from "react";
import { loadWhop } from "@whop/elements";
import { Checkout, CheckoutElement, WhopElements } from "@whop/elements-react";

export const WHOP_PROVIDER_MEMBERSHIP_PLAN_ID = "plan_ciPWdvzXBOLnY";

export interface EmbeddedCheckoutProps {
  plan?: string;
  buyerEmail?: string;
}

export function EmbeddedCheckout({
  plan = WHOP_PROVIDER_MEMBERSHIP_PLAN_ID,
  buyerEmail,
}: EmbeddedCheckoutProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryFn, setRetryFn] = useState<(() => void) | null>(null);

  if (loadError) {
    return (
      <div className="p-4 rounded-2xl border border-red-200 bg-red-50/80 text-xs text-red-700 space-y-2.5 text-left">
        <p className="font-semibold">
          Unable to load Whop embedded checkout: {loadError}
        </p>
        {retryFn && (
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              retryFn();
            }}
            className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer border-none"
          >
            Retry Checkout
          </button>
        )}
      </div>
    );
  }

  return (
    <WhopElements
      elements={loadWhop()}
      onLoadError={(error, retry) => {
        setLoadError(error.message);
        setRetryFn(() => retry);
      }}
    >
      <Checkout plan={plan}>
        <CheckoutElement {...(buyerEmail ? { buyerEmail } : {})} />
      </Checkout>
    </WhopElements>
  );
}
