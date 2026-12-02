import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonText, StatusChip } from "../../components/ui";

type MemberRow = {
  id: string;
  fullName: string | null;
  goal: string;
  phone: string | null;
  membership: string;
};

export function TrainerMembers() {
  const [rows, setRows] = useState<MemberRow[]>(() => readCache<MemberRow[]>("/trainer/members") ?? []);
  const [ready, setReady] = useState(() => readCache<MemberRow[]>("/trainer/members") != null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<MemberRow[]>("/trainer/members").then((data) => {
      setRows(data);
      setReady(true);
    }).catch((e) => setErr(e.message));
  }, []);

  return (
    <div className="page-shell">
      <PageHeader kicker="People" title="Members" description="Only members who chose you appear here." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="Assigned members">
        {!ready ? <SkeletonList rows={4} /> : rows.length === 0 ? (
          <EmptyState title="No members yet" description="When a member chooses you as their trainer, they show up here." />
        ) : (
          <div className="data-scroll">
          <div className="list-stack">
            {rows.map((row) => (
              <Link className="list-row" key={row.id} to={`/trainer/members/${row.id}`}>
                <div className="session-head">
                  <strong>{row.fullName || "Member"}</strong>
                  <StatusChip status={row.membership} />
                </div>
                <div className="muted">{row.goal} · {row.phone || "No phone"}</div>
              </Link>
            ))}
          </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export function TrainerMemberDetail() {
  const { id } = useParams();
  const [member, setMember] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!id) return;
    api(`/trainer/members/${id}`).then(setMember).catch((e) => setErr(e.message));
  }, [id]);

  const groups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const row of member?.foodLogs || []) {
      const key = fmt(row.loggedOn, "yyyy-MM-dd");
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [member]);

  return (
    <div className="page-shell">
      <PageHeader
        kicker="People"
        title={member?.fullName || "Member"}
        description="Profile and diet plan are read only."
        actions={id ? <Link className="btn" to={`/trainer/messages?with=${id}`}>Message</Link> : undefined}
      />
      {err ? <div className="flash">{err}</div> : null}
      {!member && !err ? <SectionCard title="Profile"><SkeletonText lines={5} /></SectionCard> : null}
      {member ? (
        <>
          <SectionCard title="Profile">
            <p><strong>Email</strong><br />{member.email}</p>
            <p><strong>Phone</strong><br />{member.phone || "—"}</p>
            <p><strong>Address</strong><br />{member.address || "—"}</p>
            <p><strong>Goal</strong><br />{member.goal}</p>
            <StatusChip status={member.membership} />
          </SectionCard>
          <SectionCard title="Diet plan">
            {groups.length === 0 ? (
              <EmptyState title="No meals logged" description="This member has not added a diet plan entry yet." />
            ) : groups.map(([day, items]) => (
              <div key={day} style={{ marginBottom: 16 }}>
                <strong>{fmt(`${day}T00:00:00.000Z`, "MMMM d, yyyy")}</strong>
                <div className="list-stack">
                  {items.map((item) => (
                    <div className="list-row" key={item.id}>
                      <div className="session-head">
                        <strong style={{ textTransform: "capitalize" }}>{item.meal}</strong>
                        <span>{item.name}</span>
                        {item.estimateSource === "estimate" ? <span className="chip warn">Estimate</span> : null}
                      </div>
                      <div className="muted">
                        {item.grams != null ? `${item.grams} g · ` : ""}
                        {item.calories != null ? `${item.calories} kcal` : "not calculated"}
                        {" · "}
                        {item.proteinG != null ? `${item.proteinG} g protein` : "not calculated"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
