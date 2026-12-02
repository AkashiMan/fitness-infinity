import { Link } from "react-router-dom";
import type { Me } from "../App";
import { php } from "../lib/api";
import { formatDays } from "../lib/days";
import { workspacePath } from "../lib/roles";
import { hasContact, type PublicImage, type PublicSite } from "../lib/publicSite";

const programs = [
  { title: "Strength training", text: "Free weights and racks for lifting at your own pace." },
  { title: "Personal training", text: "Book a session with a trainer after you join." },
  { title: "Functional training", text: "Open floor space for mixed training." },
  { title: "Cardio training", text: "Machines for a steady workout." },
];

const features = ["Professional training", "Modern equipment", "Supportive community"];

function Kicker({ n, children }: { n: string; children: string }) {
  return <p className="site-kicker"><span>{n}</span> {children}</p>;
}

export function HeroSection({ site, me }: { site: PublicSite; me: Me | null }) {
  const hero = site.images.find((image) => image.kind === "hero");
  const title = site.settings.heroTitle || "Fitness Infinity";
  return (
    <section className={`site-hero${hero ? "" : " site-hero-plain"}`}>
      {hero ? <img src={hero.url} alt={hero.altText} width={1920} height={1080} /> : null}
      <div className="site-hero-copy">
        <Kicker n="01">Fitness Infinity</Kicker>
        <h1>{title}</h1>
        {site.settings.heroSubtitle ? <p>{site.settings.heroSubtitle}</p> : null}
        <div className="site-hero-actions">
          {me ? <Link className="btn" to={workspacePath(me.role)}>Dashboard</Link> : <Link className="btn" to="/register">Join now</Link>}
          <Link className="btn secondary" to="/programs">Explore programs</Link>
        </div>
      </div>
    </section>
  );
}

export function AboutSection({ site, heading = "h2" }: { site: PublicSite; heading?: "h1" | "h2" }) {
  if (!site.settings.aboutText) return null;
  const photo = site.images.find((image) => image.kind === "gallery") || site.images.find((image) => image.kind === "hero");
  const Title = heading;
  return (
    <section className="site-section site-split">
      <div>
        <Kicker n="02">About</Kicker>
        <Title>More than just a gym.</Title>
        <p className="site-prose">{site.settings.aboutText}</p>
        <ol className="site-feature-list">
          {features.map((feature, index) => <li key={feature}><span>0{index + 1}</span>{feature}</li>)}
        </ol>
      </div>
      {photo ? (
        <img className="site-split-photo" src={photo.url} alt={photo.altText} width={1200} height={900} loading="lazy" />
      ) : <div className="site-split-photo site-hero-plain" />}
    </section>
  );
}

export function ProgramsSection({ site, heading = "h2" }: { site: PublicSite; heading?: "h1" | "h2" }) {
  const gallery = site.images.filter((image) => image.kind === "gallery");
  const Title = heading;
  return (
    <section className="site-programs">
      <div className="site-section">
        <Kicker n="03">Programs</Kicker>
        <Title>Choose your training.</Title>
      </div>
      {programs.map((program, index) => {
        const photo = gallery[index % Math.max(gallery.length, 1)];
        return (
          <article className={`site-band${photo ? "" : " site-hero-plain"}`} key={program.title}>
            {photo ? <img src={photo.url} alt="" width={1600} height={900} loading="lazy" /> : null}
            <div>
              <p className="site-kicker">0{index + 1}</p>
              <h3>{program.title}</h3>
              <p>{program.text}</p>
              <Link className="btn secondary" to="/programs">Explore</Link>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export function TrainersSection({ site, heading = "h2" }: { site: PublicSite; heading?: "h1" | "h2" }) {
  if (!site.trainers.length) return null;
  const Title = heading;
  return (
    <section className="site-section">
      <Kicker n="04">Trainers</Kicker>
      <Title>Train with our coaches.</Title>
      <div className="site-cards">
        {site.trainers.map((trainer) => (
          <article className="site-card" key={`${trainer.fullName}-${trainer.specialization}`}>
            <h3>{trainer.fullName}</h3>
            <p>{trainer.specialization}</p>
            {trainer.bio ? <p>{trainer.bio}</p> : null}
            {trainer.certificates?.length ? (
              <ul className="site-certs">
                {trainer.certificates.map((item, index) => (
                  <li key={`${item.title}-${item.year}-${index}`}>
                    <strong>{item.title}</strong>
                    <span>{item.issuer} · {item.year}</span>
                    <span className="site-cert-label">Verified by the gym</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

export function FacilitiesSection({
  images,
  heading = "h2",
  onOpen,
}: {
  images: PublicImage[];
  heading?: "h1" | "h2";
  onOpen: (image: PublicImage) => void;
}) {
  const gallery = images.filter((image) => image.kind === "gallery");
  if (!gallery.length) return null;
  const Title = heading;
  return (
    <section className="site-section">
      <Kicker n="05">Facilities</Kicker>
      <Title>Your space. Your progress.</Title>
      <div className="site-gallery editorial">
        {gallery.map((image) => (
          <button type="button" key={image.url} onClick={() => onOpen(image)}>
            <img src={image.url} alt={image.altText} width={1200} height={800} loading="lazy" />
            {image.caption ? <span>{image.caption}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

export function MembershipSection({ site, me, heading = "h2" }: { site: PublicSite; me: Me | null; heading?: "h1" | "h2" }) {
  if (!site.plans.length) return null;
  const Title = heading;
  const featured = site.plans.length >= 3 ? Math.floor((site.plans.length - 1) / 2) : -1;
  return (
    <section className="site-section site-membership">
      <Kicker n="06">Membership</Kicker>
      <Title>Membership plans</Title>
      <div className="site-plans">
        {site.plans.map((plan, index) => (
          <article className={`site-plan${index === featured ? " featured" : ""}`} key={plan.name}>
            {index === featured ? <p className="site-plan-badge">Featured</p> : null}
            <h3>{plan.name}</h3>
            <p className="site-plan-meta">{formatDays(plan.durationDays)}</p>
            <p className="site-price">{php(plan.pricePhp)}</p>
            {plan.description ? <p>{plan.description}</p> : null}
            {plan.benefits.length ? <ul>{plan.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul> : null}
            <Link className={index === featured ? "btn" : "btn secondary"} to={me ? workspacePath(me.role) : "/register"}>{me ? "Dashboard" : "Join now"}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ContactSection({ site, heading = "h2" }: { site: PublicSite; heading?: "h1" | "h2" }) {
  if (!hasContact(site.settings)) return null;
  const settings = site.settings;
  const Title = heading;
  return (
    <section className="site-section">
      <Kicker n="07">Contact</Kicker>
      <Title>Find the gym</Title>
      <ul className="site-contact">
        {settings.address ? <li>{settings.address}</li> : null}
        {settings.phone ? <li><a href={`tel:${settings.phone}`}>{settings.phone}</a></li> : null}
        {settings.email ? <li><a href={`mailto:${settings.email}`}>{settings.email}</a></li> : null}
        {settings.openingHours ? <li>{settings.openingHours}</li> : null}
        {settings.facebookUrl ? <li><a href={settings.facebookUrl} rel="noopener noreferrer" target="_blank">Facebook</a></li> : null}
        {settings.instagramUrl ? <li><a href={settings.instagramUrl} rel="noopener noreferrer" target="_blank">Instagram</a></li> : null}
        {settings.mapUrl ? <li><a href={settings.mapUrl} rel="noopener noreferrer" target="_blank">Map</a></li> : null}
      </ul>
    </section>
  );
}

export function CtaSection({ site, me }: { site: PublicSite; me: Me | null }) {
  const hero = site.images.find((image) => image.kind === "hero");
  return (
    <section className={`site-hero site-cta${hero ? "" : " site-hero-plain"}`}>
      {hero ? <img src={hero.url} alt="" width={1920} height={1080} loading="lazy" /> : null}
      <div className="site-hero-copy">
        <Kicker n="08">Join</Kicker>
        <h2>Your journey starts here.</h2>
        <p>Choose a plan and create an account when you are ready.</p>
        <Link className="btn" to={me ? workspacePath(me.role) : "/register"}>{me ? "Dashboard" : "Join now"}</Link>
      </div>
    </section>
  );
}
