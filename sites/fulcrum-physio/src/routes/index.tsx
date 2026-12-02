import { createFileRoute } from "@tanstack/react-router";
import { HERO_SIZES } from "@/components/Hero";
import { Site } from "@/components/Site";
import { SITE } from "@/site.config";

const TITLE = `${SITE.name} — Sports & Spinal Physio, ${SITE.area} ${SITE.city}`;
const DESCRIPTION = `${SITE.name}: sports and spinal physiotherapy on ${SITE.street}, ${SITE.area}, ${SITE.city}. Knees, backs, shoulders, necks and running injuries. No referral needed, health funds claimed on the spot, book online.`;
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
        content: `Sports and spinal physio in ${SITE.area}. Book online.`,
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
        href: "/images/hero-1200.webp",
        imageSrcSet: [800, 1200, 1600, 2000, 2400]
          .map((w) => `/images/hero-${w}.webp ${w}w`)
          .join(", "),
        imageSizes: HERO_SIZES,
        fetchPriority: "high" as const,
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        // A concept business: no street number, and the phone is from the fiction range.
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Physiotherapy",
          name: SITE.name,
          description: SITE.tagline,
          url: `${SITE.url}/`,
          image: OG_IMAGE,
          priceRange: "$38–$150",
          telephone: SITE.phone,
          address: {
            "@type": "PostalAddress",
            streetAddress: SITE.street,
            addressLocality: SITE.area,
            addressRegion: SITE.region,
            addressCountry: "AU",
          },
          openingHours: ["Mo-Th 06:30-19:00", "Fr 06:30-17:00", "Sa 07:00-12:00"],
        }),
      },
    ],
  }),
});

function Index() {
  return <Site />;
}
