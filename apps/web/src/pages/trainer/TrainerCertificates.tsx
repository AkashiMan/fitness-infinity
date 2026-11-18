import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { EmptyState, Modal, PageHeader, SkeletonList, useConfirm, useToast } from "../../components/ui";

type Certificate = {
  id: string;
  title: string;
  issuer: string;
  issuedOn: string;
  status: "pending" | "verified" | "rejected";
  rejectReason: string | null;
  showOnWebsite: boolean;
};

const EMPTY = { title: "", issuer: "", issuedOn: "", file: null as File | null };

function yearOf(value: string) {
  const day = value.slice(0, 10);
  return day.slice(0, 4);
}

function dayOf(value: string) {
  return value.slice(0, 10);
}

export function TrainerCertificates() {
  const confirmAction = useConfirm();
  const notify = useToast();
  const [rows, setRows] = useState<Certificate[]>([]);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Certificate | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [formKey, setFormKey] = useState(0);

  async function load() {
    setRows(await api<Certificate[]>("/trainer/certificates"));
    setReady(true);
  }

  useEffect(() => {
    load().catch((error) => {
      setErr(error instanceof Error ? error.message : "Could not load certificates.");
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!form.file || !form.file.type.startsWith("image/")) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(form.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [form.file]);

  function startCreate() {
    setEditing(null);
    setForm(EMPTY);
    setFormErr("");
    setFormKey((value) => value + 1);
    setOpen(true);
  }

  function startEdit(row: Certificate) {
    setEditing(row);
    setForm({ title: row.title, issuer: row.issuer, issuedOn: dayOf(row.issuedOn), file: null });
    setFormErr("");
    setFormKey((value) => value + 1);
    setOpen(true);
  }

  async function save() {
    if (!form.title.trim() || !form.issuer.trim() || !form.issuedOn) {
      setFormErr("Add the title, who issued it, and the date you finished it.");
      return;
    }
    if (!editing && !form.file) {
      setFormErr("Choose a JPG, PNG, WebP, or PDF file.");
      return;
    }
    setBusy(true);
    setFormErr("");
    try {
      const body = new FormData();
      body.set("title", form.title.trim());
      body.set("issuer", form.issuer.trim());
      body.set("issuedOn", form.issuedOn);
      if (form.file) body.set("file", form.file);
      await api(editing ? `/trainer/certificates/${editing.id}` : "/trainer/certificates", {
        method: editing ? "PATCH" : "POST",
        body,
      });
      setOpen(false);
      notify(editing ? "Certificate updated" : "Certificate added");
      await load();
    } catch (error) {
      setFormErr(error instanceof Error ? error.message : "The certificate could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function view(id: string) {
    const file = await api<{ url: string }>(`/trainer/certificates/${id}/file`);
    window.open(file.url, "_blank", "noopener");
  }

  const dirty = Boolean(form.title || form.issuer || form.issuedOn || form.file);

  return (
    <div className="page-shell">
      <PageHeader
        title="Certificates"
        description="Add certificates you have earned. An admin checks them before they can appear on the website."
        actions={<button className="btn" type="button" onClick={startCreate}>Add certificate</button>}
      />
      {err ? <div className="flash">{err}</div> : null}
      {!ready ? <SkeletonList rows={3} /> : rows.length === 0 ? (
        <EmptyState title="Add your first certificate" description="Upload a certificate you earned. Hide ID numbers or other personal details before uploading." />
      ) : (
        <div className="cert-list">
          {rows.map((row) => {
            const editable = row.status === "pending" || row.status === "rejected";
            return (
              <article className="cert-card" key={row.id}>
                <div className="spread">
                  <div>
                    <h2>{row.title}</h2>
                    <p className="muted">{row.issuer} · {yearOf(row.issuedOn)}</p>
                  </div>
                  <span className={`chip ${row.status === "verified" ? "ok" : row.status === "rejected" ? "bad" : "warn"}`}>
                    {row.status === "pending" ? "Pending review" : row.status === "verified" ? "Verified" : "Rejected"}
                  </span>
                </div>
                {row.status === "rejected" && row.rejectReason ? <p className="note">{row.rejectReason}</p> : null}
                {row.status === "verified" && row.showOnWebsite ? <p className="note">Shown on the website when your trainer profile is public.</p> : null}
                <div className="row">
                  <button className="btn secondary" type="button" onClick={() => view(row.id).catch((error) => setErr(error instanceof Error ? error.message : "This file could not be opened."))}>View file</button>
                  {editable ? <button className="btn secondary" type="button" onClick={() => startEdit(row)}>Edit</button> : null}
                  {editable ? (
                    <button className="btn danger" type="button" onClick={() => confirmAction({
                      title: "Delete certificate",
                      message: `Delete “${row.title}”? The file is removed too.`,
                      confirmLabel: "Delete",
                      tone: "danger",
                      success: "Certificate deleted",
                      run: async () => { await api(`/trainer/certificates/${row.id}`, { method: "DELETE" }); await load(); },
                    })}>Delete</button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Modal
        open={open}
        title={editing ? "Edit certificate" : "Add certificate"}
        dirty={dirty}
        onClose={() => { if (!busy) setOpen(false); }}
        footer={(close) => (
          <>
            <button className="btn quiet" type="button" onClick={close} disabled={busy}>Cancel</button>
            <button className="btn" type="button" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save" : "Add certificate"}</button>
          </>
        )}
      >
        <div className="stack">
          <p className="note">Hide ID numbers or other personal details before uploading.</p>
          {formErr ? <div className="flash">{formErr}</div> : null}
          <label className="field">
            <span>Title</span>
            <input value={form.title} maxLength={120} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </label>
          <label className="field">
            <span>Issuer</span>
            <input value={form.issuer} maxLength={120} onChange={(event) => setForm({ ...form, issuer: event.target.value })} />
          </label>
          <label className="field">
            <span>Date finished</span>
            <input type="date" value={form.issuedOn} onChange={(event) => setForm({ ...form, issuedOn: event.target.value })} />
          </label>
          <label className="field">
            <span>File</span>
            <input
              key={formKey}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
              onChange={(event) => setForm({ ...form, file: event.target.files?.[0] || null })}
            />
          </label>
          {preview ? <img className="file-preview" src={preview} alt="" /> : null}
          {form.file && !preview ? <p className="note">{form.file.name}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
