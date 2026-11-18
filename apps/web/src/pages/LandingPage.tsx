import { useEffect, useState } from "react";
import type { Me } from "../App";
import { SiteChrome } from "../components/SiteChrome";
import {
  AboutSection,
  ContactSection,
  CtaSection,
  FacilitiesSection,
  HeroSection,
  MembershipSection,
  ProgramsSection,
  TrainersSection,
} from "../components/SiteSections";
import { Modal } from "../components/ui";
import { blankSite, setMeta, usePublicSite, type PublicImage } from "../lib/publicSite";

export function LandingPage({ me }: { me: Me | null }) {
  const { site, error, ready } = usePublicSite();
  const [photo, setPhoto] = useState<PublicImage | null>(null);
  const title = site?.settings.heroTitle || "Fitness Infinity";
  const description = site?.settings.heroSubtitle || "Membership plans, trainers, and contact for Fitness Infinity.";
  const hero = site?.images.find((image) => image.kind === "hero");

  useEffect(() => {
    document.title = title;
    setMeta("name", "description", description);
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", "website");
    if (hero?.url) setMeta("property", "og:image", hero.url);
  }, [title, description, hero?.url]);

  return (
    <SiteChrome me={me} settings={site?.settings ?? null}>
      {!ready ? (
        <div className="site-wrap" aria-hidden="true">
          <div className="skeleton site-hero-skeleton" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
      ) : null}
      {error ? (
        <div className="site-wrap">
          <div className="flash" role="alert">{error}</div>
          <p>The page could not load the gym details. Refresh and try again.</p>
        </div>
      ) : null}
      {ready && site && !error ? (
        <>
          <HeroSection site={site} me={me} />
          <AboutSection site={site} />
          <ProgramsSection site={site} />
          <TrainersSection site={site} />
          <FacilitiesSection images={site.images} onOpen={setPhoto} />
          <MembershipSection site={site} me={me} />
          <ContactSection site={site} />
          <CtaSection site={site} me={me} />
        </>
      ) : null}
      <Modal open={!!photo} title={photo?.altText || "Photo"} size="lg" onClose={() => setPhoto(null)}>
        {photo ? <img className="site-lightbox" src={photo.url} alt={photo.altText} width={1200} height={800} /> : null}
      </Modal>
    </SiteChrome>
  );
}
