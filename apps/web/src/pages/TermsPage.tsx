import { useEffect, useState } from "react";
import type { Me } from "../App";
import { SiteChrome } from "../components/SiteChrome";
import { api, php } from "../lib/api";
import { formatDays } from "../lib/days";

type TermsData = {
  plans: { name: string; description: string; benefits: string[]; durationDays: number; pricePhp: number }[];
  fees: { sessionFeePhp: number; cancellationRefundHours: number; noShowRefundPercent: number };
};

export function TermsPage({ me }: { me: Me | null }) {
  const [data, setData] = useState<TermsData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { document.title = "Terms · Fitness Infinity"; }, []);
  useEffect(() => {
    api<TermsData>("/public/site").then(setData).catch((err) => {
      setError(err instanceof Error ? err.message : "The terms could not be loaded.");
    });
  }, []);
  return (
    <SiteChrome me={me}>
      <article className="site-section site-prose">
        <h1>Terms</h1>
        <p>These terms are with [GYM TO FILL IN: legal name], [GYM TO FILL IN: address]. Contact [GYM TO FILL IN: contact email]. Governing law: [GYM TO FILL IN: governing law].</p>
        {error ? <div className="flash" role="alert">{error}</div> : null}
        {!data && !error ? <div className="skeleton skeleton-line" aria-hidden="true" /> : null}
        {data ? (
          <>
            <h2>Membership plans</h2>
            {data.plans.length === 0 ? <p>No membership plans are on sale right now.</p> : (
              <ul>
                {data.plans.map((plan) => (
                  <li key={plan.name}>
                    {plan.name}: {php(plan.pricePhp)} for {formatDays(plan.durationDays)}.
                    {plan.description ? ` ${plan.description}` : ""}
                    {plan.benefits.length ? ` Includes ${plan.benefits.join(", ")}.` : ""}
                  </li>
                ))}
              </ul>
            )}
            <h2>Membership payment</h2>
            <p>A membership is paid with the membership QR. You send a proof photo. An admin verifies it before the membership is active.</p>
            <h2>Sessions and payment</h2>
            <p>A training session fee is {php(data.fees.sessionFeePhp)} per hour. An unpaid booking is held for 15 minutes. You pay with that trainer's QR, then send a proof photo. Your trainer reviews that payment. The money moves outside this app.</p>
            <h2>Cancellation and refunds</h2>
            <p>A session cancelled at least {data.fees.cancellationRefundHours} hours ahead can be queued for a refund. A no-show refund, when one is queued, is {data.fees.noShowRefundPercent} percent. A membership refund is a request the admin accepts or refuses. The app records that decision. It does not send the money.</p>
          </>
        ) : null}
        <h2>Still to be written</h2>
        <p>[GYM TO FILL IN: house rules, health declaration, and any injury terms. Those need a lawyer before they are published as policy.]</p>
      </article>
    </SiteChrome>
  );
}
