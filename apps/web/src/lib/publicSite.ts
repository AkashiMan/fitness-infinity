import { useEffect, useState } from "react";
import { api } from "./api";

export type PublicSettings = {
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
  gymName: string | null;
};

export type PublicImage = {
  kind: "hero" | "gallery" | "login" | "logo";
  url: string;
  altText: string;
  caption: string | null;
  sortOrder: number;
};

export type PublicPlan = {
  name: string;
  description: string;
  benefits: string[];
  durationDays: number;
  pricePhp: number;
};

export type PublicTrainer = {
  fullName: string;
  specialization: string;
  bio: string | null;
  certificates: { title: string; issuer: string; year: number }[];
};

export type PublicSite = {
  settings: PublicSettings;
  images: PublicImage[];
  plans: PublicPlan[];
  trainers: PublicTrainer[];
};

export const siteNav = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About", end: false },
  { to: "/programs", label: "Programs", end: false },
  { to: "/trainers", label: "Trainers", end: false },
  { to: "/facilities", label: "Facilities", end: false },
  { to: "/membership", label: "Membership", end: false },
  { to: "/contact", label: "Contact", end: false },
  { to: "/check-in", label: "Check-in", end: false },
] as const;

export const blankSite: PublicSite = {
  settings: {
    heroTitle: null,
    heroSubtitle: null,
    aboutText: null,
    address: null,
    phone: null,
    email: null,
    openingHours: null,
    facebookUrl: null,
    instagramUrl: null,
    mapUrl: null,
    gymName: null,
  },
  images: [],
  plans: [],
  trainers: [],
};

export function hasContact(settings: PublicSettings | null | undefined) {
  if (!settings) return false;
  return [
    settings.address,
    settings.phone,
    settings.email,
    settings.openingHours,
    settings.facebookUrl,
    settings.instagramUrl,
    settings.mapUrl,
  ].some(Boolean);
}

export function setMeta(attr: "name" | "property", key: string, content: string) {
  let node = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!node) {
    node = document.createElement("meta");
    node.setAttribute(attr, key);
    document.head.appendChild(node);
  }
  node.setAttribute("content", content);
}

export function usePublicSite(enabled = true) {
  const [site, setSite] = useState<PublicSite | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(!enabled);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    api<PublicSite>("/public/site").then((data) => {
      if (!gone) setSite(data);
    }).catch((err) => {
      if (!gone) setError(err instanceof Error ? err.message : "The website could not be loaded.");
    }).finally(() => {
      if (!gone) setReady(true);
    });
    return () => { gone = true; };
  }, [enabled]);

  return { site, error, ready };
}
