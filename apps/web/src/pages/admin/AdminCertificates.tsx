import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, useConfirm } from "../../components/ui";

type Certificate = {
  id: string;
  title: string;
  issuer: string;
  issuedOn: string;
  status: "pending" | "verified" | "rejected";
  rejectReason: string | null;
  showOnWebsite: boolean;
  trainerName: string;
  trainerOnWebsite: boolean;
};

function yearOf(value: string) {
  return value.slice(0, 4);
}

export function AdminCertificates() {
  const confirmAction = useConfirm();
  const [rows, setRows] = useState<Certificate[]>([]);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    setRows(await api<Certificate[]>("/admin/certificates"));
    setReady(true);
  }

  useEffect(() => {
    load().catch((error) => {
      setErr(error instanceof Error ? error.message : "Could not load certificates.");
      setReady(true);
    });
  }, []);

  async function openFile(id: string) {
    const file = await api<{ url: string }>(`/admin/certificates/${id}/file`);
    window.open(file.url, "_blank", "noopener");
  }

  const pending = rows.filter((row) => row.status === "pending").length;

  return (
    <div className="page-shell page-fill">
      <PageHeader title="Certificates" description="Only verify certificates you have checked. A certificate appears on the website when it is verified, marked show on website, and that trainer is shown on the website." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title={pending ? `Waiting for review (${pending})` : "All certificates"}>
        {!ready ? <SkeletonTable rows={4} cols={5} /> : rows.length === 0 ? (
          <EmptyState title="No certificates yet" description="Trainers add certificates from their own page." />
        ) : (
          <div className="data-scroll">
            <table>
              <thead>
                <tr><th>Trainer</th><th>Certificate</th><th>Date</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.trainerName}</td>
                    <td>
                      <strong>{row.title}</strong>
                      <div className="muted">{row.issuer}</div>
                    </td>
                    <td>{yearOf(row.issuedOn)}</td>
                    <td>
                      <span className={`chip ${row.status === "verified" ? "ok" : row.status === "rejected" ? "bad" : "warn"}`}>
                        {row.status === "pending" ? "Pending review" : row.status === "verified" ? "Verified" : "Rejected"}
                      </span>
                      {row.status === "rejected" && row.rejectReason ? <div className="note">{row.rejectReason}</div> : null}
                      {row.showOnWebsite && !row.trainerOnWebsite ? <div className="note">This trainer is not shown on the website, so the certificate stays hidden.</div> : null}
                    </td>
                    <td>
                      <div className="row">
                        <button className="btn secondary" type="button" onClick={() => openFile(row.id).catch((error) => setErr(error instanceof Error ? error.message : "This file could not be opened."))}>View file</button>
                        {row.status !== "verified" ? (
                          <button className="btn" type="button" onClick={() => confirmAction({
                            title: "Verify certificate",
                            message: `Mark “${row.title}” from ${row.trainerName} as verified? Only do this after you have checked the file.`,
                            confirmLabel: "Verify",
                            tone: "success",
                            success: "Certificate verified",
                            run: async () => { await api(`/admin/certificates/${row.id}/verify`, { method: "POST" }); await load(); },
                          })}>Verify</button>
                        ) : null}
                        {row.status !== "rejected" ? (
                          <button className="btn danger" type="button" onClick={() => confirmAction({
                            title: "Reject certificate",
                            message: `Tell ${row.trainerName} why “${row.title}” was not accepted.`,
                            confirmLabel: "Reject",
                            tone: "danger",
                            success: "Certificate rejected",
                            reason: true,
                            reasonRequired: true,
                            reasonPlaceholder: "What should they fix?",
                            run: async (reason) => {
                              await api(`/admin/certificates/${row.id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });
                              await load();
                            },
                          })}>Reject</button>
                        ) : null}
                        <button
                          className={row.showOnWebsite ? "btn secondary" : "btn quiet"}
                          type="button"
                          disabled={row.status !== "verified"}
                          onClick={() => confirmAction({
                            title: row.showOnWebsite ? "Hide certificate" : "Show on website",
                            message: row.showOnWebsite
                              ? `Remove “${row.title}” from the public trainers page?`
                              : `Show “${row.title}” on the public trainers page? It still stays hidden if this trainer is not shown on the website.`,
                            confirmLabel: row.showOnWebsite ? "Hide" : "Show",
                            tone: "primary",
                            success: row.showOnWebsite ? "Hidden on the website" : "Shown on the website",
                            run: async () => {
                              await api(`/admin/certificates/${row.id}`, { method: "PATCH", body: JSON.stringify({ showOnWebsite: !row.showOnWebsite }) });
                              await load();
                            },
                          })}
                        >{row.showOnWebsite ? "Shown on website" : "Show on website"}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
