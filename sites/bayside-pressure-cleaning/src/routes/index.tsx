import { createFileRoute } from "@tanstack/react-router";
import { HERO_SIZES, HERO_WIDTHS } from "@/components/Hero";
import { Site } from "@/components/Site";
import { AREAS, SERVICES, SITE } from "@/site.config";

const TITLE = `${SITE.name} — Pressure Cleaning & Soft Washing, ${SITE.area} & Melbourne's Bayside`;
const DESCRIPTION = `Driveways, concrete, pavers, tiles, pergolas, gutters and house soft washing across Melbourne's Bayside, by ${SITE.owner} in ${SITE.area}. Fully insured, 5.0 on Google. Get a free, no-obligation quote.`;
const OG_IMAGE = `${SITE.url}/og-image.jpg`;

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: `${SITE.name} — ${SITE.tagline}` },
      {
        property: "og:description",
        content: `Pressure cleaning and soft washing across Melbourne's Bayside. Free, no-obligation quotes.`,
      },
      { property: "og:url", content: `${SITE.url}/` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [
      { rel: "canonical", href: `${SITE.url}/` },
      {
        rel: "preload",
        as: "image",
        href: "/images/before-1200.webp",
        imageSrcSet: HERO_WIDTHS.map((w) => `/images/before-${w}.webp ${w}w`).join(", "),
        imageSizes: HERO_SIZES,
        fetchPriority: "high" as const,
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "HomeAndConstructionBusiness",
          name: SITE.name,
          description: SITE.tagline,
          url: `${SITE.url}/`,
          image: OG_IMAGE,
          telephone: "+61488448111",
          email: SITE.email,
          address: {
            "@type": "PostalAddress",
            addressLocality: SITE.area,
            addressRegion: SITE.region,
            addressCountry: "AU",
          },
          areaServed: AREAS.map((a) => ({ "@type": "Place", name: `${a} VIC` })),
          openingHours: ["Mo-Su 07:00-18:00"],
          sameAs: [SITE.facebook, SITE.instagram],
          makesOffer: SERVICES.map((s) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: s.name },
          })),
        }),
      },
    ],
  }),
});

function Index() {
  return <Site />;
}
