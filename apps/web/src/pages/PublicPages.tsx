import { useEffect, useState, type ReactNode } from "react";
import type { Me } from "../App";
import { SiteChrome } from "../components/SiteChrome";
import {
  AboutSection,
  ContactSection,
  FacilitiesSection,
  MembershipSection,
  ProgramsSection,
  TrainersSection,
} from "../components/SiteSections";
import { Modal } from "../components/ui";
import { blankSite, usePublicSite, type PublicImage } from "../lib/publicSite";

function Frame({
  me,
  title,
  children,
}: {
  me: Me | null;
  title: string;
  children: (site: NonNullable<ReturnType<typeof usePublicSite>["site"]>, open: (image: PublicImage) => void) => ReactNode;
}) {
  const { site, error, ready } = usePublicSite();
  const [photo, setPhoto] = useState<PublicImage | null>(null);
  useEffect(() => { document.title = `${title} · Fitness Infinity`; }, [title]);
  return (
    <SiteChrome me={me} settings={site?.settings ?? null}>
      {!ready ? <div className="site-wrap" aria-hidden="true"><div className="skeleton skeleton-line" /></div> : null}
      {error ? <div className="site-wrap"><div className="flash" role="alert">{error}</div></div> : null}
      {ready && site && !error ? children(site, setPhoto) : null}
      <Modal open={!!photo} title={photo?.altText || "Photo"} size="lg" onClose={() => setPhoto(null)}>
        {photo ? <img className="site-lightbox" src={photo.url} alt={photo.altText} width={1200} height={800} /> : null}
      </Modal>
    </SiteChrome>
  );
}

export function AboutPage({ me }: { me: Me | null }) {
  return (
    <Frame me={me} title="About">
      {(site) => site.settings.aboutText ? <AboutSection site={site} heading="h1" /> : (
        <section className="site-section"><h1>More than just a gym.</h1><p>The gym has not published an about section yet.</p></section>
      )}
    </Frame>
  );
}

export function ProgramsPage({ me }: { me: Me | null }) {
  return <Frame me={me} title="Programs">{(site) => <ProgramsSection site={site} heading="h1" />}</Frame>;
}

export function TrainersPage({ me }: { me: Me | null }) {
  return (
    <Frame me={me} title="Trainers">
      {(site) => site.trainers.length ? <TrainersSection site={site} heading="h1" /> : (
        <section className="site-section"><h1>Train with our coaches.</h1><p>Trainer profiles will appear here when the gym publishes them.</p></section>
      )}
    </Frame>
  );
}

export function FacilitiesPage({ me }: { me: Me | null }) {
  return (
    <Frame me={me} title="Facilities">
      {(site, open) => site.images.some((image) => image.kind === "gallery") ? <FacilitiesSection images={site.images} heading="h1" onOpen={open} /> : (
        <section className="site-section"><h1>Your space. Your progress.</h1><p>Gym photos will appear here when they are published.</p></section>
      )}
    </Frame>
  );
}

export function MembershipPage({ me }: { me: Me | null }) {
  return (
    <Frame me={me} title="Membership">
      {(site) => site.plans.length ? <MembershipSection site={site} me={me} heading="h1" /> : (
        <section className="site-section"><h1>Membership plans</h1><p>No membership plans are on sale right now.</p></section>
      )}
    </Frame>
  );
}

export function ContactPage({ me }: { me: Me | null }) {
  return (
    <Frame me={me} title="Contact">
      {(site) => {
        const shown = <ContactSection site={site} heading="h1" />;
        return shown || <section className="site-section"><h1>Find the gym</h1><p>Contact details will appear here when the gym adds them.</p></section>;
      }}
    </Frame>
  );
}
