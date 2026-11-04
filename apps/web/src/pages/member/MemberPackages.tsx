import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonList, StatTile, StatusChip } from "../../components/ui";

export function MemberPackages() {
  const navigate = useNavigate();
  const location = useLocation();
  const notice = (location.state as { msg?: string } | null)?.msg || "";
  const [plans, setPlans] = useState<any[]>(() => readCache<any[]>("/member/plans") ?? []);
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/member/memberships") ?? []);
  const [loaded, setLoaded] = useState(() => readCache("/member/plans") !== undefined);
  const [err, setErr] = useState("");

  async function load() {
    const [list, mine] = await Promise.all([
      api<any[]>("/member/plans"),
      api<any[]>("/member/memberships"),
    ]);
    setPlans(list);
    setRows(mine);
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const waiting = rows.some((row) => row.status === "pending");
  const featuredId = useMemo(() => {
    const sorted = [...plans].sort((a, b) => a.durationDays - b.durationDays);
    if (!sorted.length) return null;
    return sorted[Math.floor((sorted.length - 1) / 2)].id;
  }, [plans]);
  const current = rows.find((row) => row.status === "active") || rows[0];

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Membership"
        title="Membership packages"
        description="Choose a plan to pay. The reference and payment proof are on the next page."
      />
      {err ? <div className="flash">{err}</div> : null}
      {notice ? <div className="okmsg">{notice}</div> : null}
      <div className="stat-grid">
        <StatTile label="Current plan" value={current ? current.plan.name : "None"} hint={current ? current.status : "No membership on file"} />
        <StatTile label="Waiting review" value={rows.filter((row) => row.status === "pending").length} hint="Submitted package payments" />
      </div>
      {plans.length === 0 ? (
        <SectionCard title="Packages">
          {loaded ? <EmptyState title="No packages" description="Active membership packages will show up here." /> : <SkeletonList rows={3} />}
        </SectionCard>
      ) : (
        <div className="price-grid">
          {plans.map((plan) => {
            const featured = plan.id === featuredId;
            return (
              <article className={`price-card${featured ? " featured" : ""}`} key={plan.id}>
                {featured ? <div className="price-badge">Most popular</div> : null}
                <div>
                  <h2>{plan.name}</h2>
                  <p className="price-desc">{plan.description || "Gym membership"}</p>
                </div>
                <div className="price-figure">{php(plan.pricePhp)}</div>
                <div className="muted">{plan.durationDays} days</div>
                <ul className="price-benefits">
                  {(plan.benefits?.length ? plan.benefits : ["Gym access for this plan"]).map((benefit: string) => (
                    <li key={benefit}>{benefit}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={featured ? "btn secondary" : "btn price-choose"}
                  disabled={waiting}
                  onClick={() => navigate(`/member/packages/${plan.id}/pay`)}
                >
                  Choose plan
                </button>
              </article>
            );
          })}
        </div>
      )}
      {waiting ? (
        <SectionCard title="Payment in review">
          <p className="muted">A payment is already waiting for admin review. You can choose another plan after that review finishes.</p>
        </SectionCard>
      ) : null}
      <SectionCard title="Your payments">
        {!loaded ? <SkeletonList rows={2} /> : rows.length === 0 ? (
          <EmptyState title="No membership payments" description="A package you submit will be listed here until admin reviews it." />
        ) : (
          <div className="list-stack">
            {rows.map((row) => (
              <div className="list-row" key={row.id}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>{row.plan.name}</strong>
                    <StatusChip status={row.status} />
                  </div>
                  <div className="muted">{row.reference ? `Ref ${row.reference}` : "No reference"}{row.rejectReason ? ` · ${row.rejectReason}` : ""}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
