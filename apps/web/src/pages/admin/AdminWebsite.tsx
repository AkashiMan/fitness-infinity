import { useEffect, useState } from "react";
import { api, readCache } from "../../lib/api";
import { Modal, PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

type ImageRow = {
  id: string;
  kind: "hero" | "gallery" | "login";
  url: string | null;
  altText: string;
  caption: string | null;
  sortOrder: number;
  isPublished: boolean;
};

type TrainerRow = { id: string; fullName: string; isActive: boolean; showOnWebsite: boolean };

type SitePayload = {
  settings: {
    heroTitle: string | null;
    heroSubtitle: string | null;
    aboutText: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    openingHours: string | null;
    facebookUrl: string | null;
    instagramUrl: string | null;
    mapUrl: string | null;
  } | null;
  paymentAccountName: string | null;
  images: ImageRow[];
  trainers: TrainerRow[];
};

const blank = {
  heroTitle: "",
  heroSubtitle: "",
  aboutText: "",
  address: "",
  phone: "",
  email: "",
  openingHours: "",
  facebookUrl: "",
  instagramUrl: "",
  mapUrl: "",
  paymentAccountName: "",
};

function fromPayload(data: SitePayload) {
  const settings = data.settings;
  return {
    heroTitle: settings?.heroTitle || "",
    heroSubtitle: settings?.heroSubtitle || "",
    aboutText: settings?.aboutText || "",
    address: settings?.address || "",
    phone: settings?.phone || "",
    email: settings?.email || "",
    openingHours: settings?.openingHours || "",
    facebookUrl: settings?.facebookUrl || "",
    instagramUrl: settings?.instagramUrl || "",
    mapUrl: settings?.mapUrl || "",
    paymentAccountName: data.paymentAccountName || "",
  };
}

export function AdminWebsite() {
  const cached = readCache<SitePayload>("/admin/site");
  const [data, setData] = useState<SitePayload | null>(cached ?? null);
  const [text, setText] = useState(cached ? fromPayload(cached) : blank);
  const [ready, setReady] = useState(cached !== undefined);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ImageRow | null>(null);
  const confirmAction = useConfirm();

  async function load() {
    const next = await api<SitePayload>("/admin/site");
    setData(next);
    setText(fromPayload(next));
    setReady(true);
  }

  useEffect(() => {
    load().catch((err) => {
      setError(err instanceof Error ? err.message : "Could not load the website");
      setReady(true);
    });
  }, []);

  const images = data?.images || [];
  const gallery = images.filter((image) => image.kind === "gallery");

  return (
    <div className="page-shell site-admin">
      <PageHeader
        title="Website"
        description="Pictures and text for the public site. Empty sections stay hidden."
        actions={<a className="btn secondary" href="/" target="_blank" rel="noopener noreferrer">View website</a>}
      />
      {error ? <div className="flash" role="alert">{error}</div> : null}
      {!ready ? <SectionCard title="Pictures"><SkeletonText lines={4} /></SectionCard> : (
        <>
          <SectionCard title="Pictures">
            <p className="field-help">Only upload photos where everyone shown has agreed.</p>
            <p className="field-help">JPG, PNG, or WebP. 5 MB max. Hero 1920×1080, login 1200×1600, gallery 1200×800. One hero, one login image, and up to 8 gallery images.</p>
            <div className="site-admin-shots">
              <PictureEditor
                label="Hero image"
                kind="hero"
                image={images.find((image) => image.kind === "hero") || null}
                onError={setError}
                onChange={load}
                onPreview={setPreview}
              />
              <PictureEditor
                label="Login page image"
                kind="login"
                image={images.find((image) => image.kind === "login") || null}
                onError={setError}
                onChange={load}
                onPreview={setPreview}
              />
            </div>
            <h3 className="site-admin-sub">Gallery</h3>
            {gallery.length === 0 ? <p className="muted">No gallery pictures yet.</p> : null}
            <div className="site-admin-shots">
              {gallery.map((image, index) => (
                <PictureEditor
                  key={image.id}
                  label={`Gallery ${index + 1}`}
                  kind="gallery"
                  image={image}
                  onError={setError}
                  onChange={load}
                  onPreview={setPreview}
                  onMove={index === 0 && gallery.length < 2 ? undefined : async (dir) => {
                    const next = gallery.slice();
                    const target = index + dir;
                    if (target < 0 || target >= next.length) return;
                    const [item] = next.splice(index, 1);
                    next.splice(target, 0, item);
                    setError("");
                    try {
                      for (let i = 0; i < next.length; i += 1) {
                        await api(`/admin/site/images/${next[i].id}`, { method: "PATCH", body: JSON.stringify({ sortOrder: i }) });
                      }
                      await load();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not reorder the gallery");
                    }
                  }}
                  canUp={index > 0}
                  canDown={index < gallery.length - 1}
                />
              ))}
              {gallery.length < 8 ? (
                <PictureEditor label="Add gallery image" kind="gallery" image={null} onError={setError} onChange={load} onPreview={setPreview} />
              ) : null}
            </div>
          </SectionCard>
          <SectionCard title="Text">
            <p className="field-help">Don't write claims you can't prove.</p>
            <div className="field-grid">
              <label className="field"><span>Hero title</span><input value={text.heroTitle} onChange={(e) => setText({ ...text, heroTitle: e.target.value })} /></label>
              <label className="field"><span>Hero subtitle</span><input value={text.heroSubtitle} onChange={(e) => setText({ ...text, heroSubtitle: e.target.value })} /></label>
              <label className="field wide"><span>About</span><textarea rows={4} value={text.aboutText} onChange={(e) => setText({ ...text, aboutText: e.target.value })} /></label>
              <label className="field"><span>Address</span><input value={text.address} onChange={(e) => setText({ ...text, address: e.target.value })} /></label>
              <label className="field"><span>Phone</span><input value={text.phone} onChange={(e) => setText({ ...text, phone: e.target.value })} autoComplete="tel" /></label>
              <label className="field"><span>Email</span><input type="email" value={text.email} onChange={(e) => setText({ ...text, email: e.target.value })} autoComplete="email" /></label>
              <label className="field"><span>Hours</span><input value={text.openingHours} onChange={(e) => setText({ ...text, openingHours: e.target.value })} /></label>
              <label className="field"><span>Facebook link</span><input value={text.facebookUrl} onChange={(e) => setText({ ...text, facebookUrl: e.target.value })} placeholder="https://" /></label>
              <label className="field"><span>Instagram link</span><input value={text.instagramUrl} onChange={(e) => setText({ ...text, instagramUrl: e.target.value })} placeholder="https://" /></label>
              <label className="field"><span>Map link</span><input value={text.mapUrl} onChange={(e) => setText({ ...text, mapUrl: e.target.value })} placeholder="https://" /></label>
              <label className="field"><span>Payment account name</span><input value={text.paymentAccountName} onChange={(e) => setText({ ...text, paymentAccountName: e.target.value })} /></label>
            </div>
            <p className="field-help">The account name is shown beside the gym QR so a member can check who they are paying.</p>
            <button className="btn" type="button" onClick={() => {
              setError("");
              confirmAction({
                title: "Save website text",
                message: "Are you sure you want to save this website text?",
                confirmLabel: "Save",
                tone: "primary",
                success: "Website text saved",
                run: async () => {
                  try {
                    await api("/admin/site", { method: "PATCH", body: JSON.stringify(text) });
                    await load();
                  } catch (err) {
                    const message = err instanceof Error ? err.message : "Could not save";
                    setError(message);
                    throw new Error(message);
                  }
                },
              });
            }}>Save</button>
          </SectionCard>
          <SectionCard title="Trainers on the website">
            {(data?.trainers || []).length === 0 ? <p className="muted">No trainers yet.</p> : (
              <div className="list-stack">
                {(data?.trainers || []).map((trainer) => (
                  <label className="list-row" key={trainer.id}>
                    <span>{trainer.fullName}{trainer.isActive ? "" : " (inactive)"}</span>
                    <input
                      type="checkbox"
                      checked={trainer.showOnWebsite}
                      disabled={!trainer.isActive}
                      onChange={(event) => {
                        const next = event.target.checked;
                        confirmAction({
                          title: next ? "Show trainer" : "Hide trainer",
                          message: next
                            ? `Show ${trainer.fullName} on the public website?`
                            : `Hide ${trainer.fullName} from the public website?`,
                          confirmLabel: next ? "Show" : "Hide",
                          tone: "primary",
                          success: "Website trainers updated",
                          run: async () => {
                            await api(`/admin/trainers/${trainer.id}`, { method: "PATCH", body: JSON.stringify({ showOnWebsite: next }) });
                            await load();
                          },
                        });
                      }}
                    />
                  </label>
                ))}
              </div>
            )}
          </SectionCard>
        </>
      )}
      <Modal open={!!preview} title={preview?.altText || "Picture"} size="lg" onClose={() => setPreview(null)}>
        {preview?.url ? <img className="site-lightbox" src={preview.url} alt={preview.altText} /> : null}
      </Modal>
    </div>
  );
}

function PictureEditor({
  label,
  kind,
  image,
  onError,
  onChange,
  onPreview,
  onMove,
  canUp,
  canDown,
}: {
  label: string;
  kind: "hero" | "gallery" | "login";
  image: ImageRow | null;
  onError: (message: string) => void;
  onChange: () => Promise<void>;
  onPreview: (image: ImageRow) => void;
  onMove?: (dir: number) => Promise<void>;
  canUp?: boolean;
  canDown?: boolean;
}) {
  const [altText, setAltText] = useState(image?.altText || "");
  const [caption, setCaption] = useState(image?.caption || "");
  const [file, setFile] = useState<File | null>(null);
  const [published, setPublished] = useState(image?.isPublished ?? true);
  const confirmAction = useConfirm();
  useEffect(() => {
    setAltText(image?.altText || "");
    setCaption(image?.caption || "");
    setPublished(image?.isPublished ?? true);
  }, [image?.id, image?.altText, image?.caption, image?.isPublished]);

  async function upload() {
    onError("");
    if (!file) { onError("Choose an image."); return; }
    if (!altText.trim()) { onError("Alt text is required."); return; }
    const body = new FormData();
    body.append("file", file);
    body.append("kind", kind);
    body.append("altText", altText.trim());
    if (kind === "gallery" && caption.trim()) body.append("caption", caption.trim());
    try {
      await api("/admin/site/images", { method: "POST", body });
      setFile(null);
      await onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "That file was rejected.");
    }
  }

  return (
    <div className="site-shot">
      <strong>{label}</strong>
      {image?.url ? (
        <button type="button" className="site-shot-preview" onClick={() => onPreview(image)}>
          <img src={image.url} alt={image.altText} width={kind === "login" ? 1200 : 1920} height={kind === "login" ? 1600 : kind === "gallery" ? 800 : 1080} />
        </button>
      ) : <div className="site-shot-empty">No image</div>}
      <label className="field"><span>Alt text</span><input value={altText} onChange={(e) => setAltText(e.target.value)} required /></label>
      {kind === "gallery" ? (
        <label className="field"><span>Caption</span><input value={caption} onChange={(e) => setCaption(e.target.value)} /></label>
      ) : null}
      <label className="field"><span>{image ? "Replace" : "Upload"}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
      {image ? (
        <label className="field site-check"><span>Published</span>
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
        </label>
      ) : null}
      <div className="row">
        <button className="btn" type="button" onClick={() => void upload()}>{image ? "Replace" : "Upload"}</button>
        {image ? (
          <button className="btn secondary" type="button" onClick={() => {
            onError("");
            if (!altText.trim()) { onError("Alt text is required."); return; }
            void api(`/admin/site/images/${image.id}`, {
              method: "PATCH",
              body: JSON.stringify({ altText: altText.trim(), caption: caption.trim(), isPublished: published }),
            }).then(onChange).catch((err) => onError(err instanceof Error ? err.message : "Could not save the picture"));
          }}>Save details</button>
        ) : null}
        {onMove ? <button className="btn secondary" type="button" disabled={!canUp} onClick={() => void onMove(-1)}>Move up</button> : null}
        {onMove ? <button className="btn secondary" type="button" disabled={!canDown} onClick={() => void onMove(1)}>Move down</button> : null}
        {image ? (
          <button className="btn danger" type="button" onClick={() => confirmAction({
            title: "Delete picture",
            message: "Are you sure you want to delete this picture?",
            confirmLabel: "Delete",
            tone: "danger",
            success: "Picture deleted",
            run: async () => {
              await api(`/admin/site/images/${image.id}`, { method: "DELETE" });
              await onChange();
            },
          })}>Delete</button>
        ) : null}
      </div>
    </div>
  );
}
