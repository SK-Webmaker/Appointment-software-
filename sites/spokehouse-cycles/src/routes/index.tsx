import { createFileRoute } from "@tanstack/react-router";
import { HERO_SIZES, HERO_WIDTHS } from "@/components/Hero";
import { Site } from "@/components/Site";
import { SERVICES, SITE } from "@/site.config";

const TITLE = `${SITE.name} — Bike Servicing & Repairs, ${SITE.area}, Melbourne`;
const DESCRIPTION = `Bike servicing and repairs on ${SITE.street}: fixed prices on the board, same-day tune-ups (in by 9, out by 5), and a text before anything extra. Book a drop-off online.`;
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
        content: `Fixed-price bike servicing in ${SITE.area}. Tune-ups in by 9, out by 5.`,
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
        href: "/images/true-1200.webp",
        imageSrcSet: HERO_WIDTHS.map((w) => `/images/true-${w}.webp ${w}w`).join(", "),
        imageSizes: HERO_SIZES,
        fetchPriority: "low" as const,
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BicycleStore",
          name: SITE.name,
          description: `${SITE.tagline} ${SITE.concept}`,
          url: `${SITE.url}/`,
          image: OG_IMAGE,
          telephone: "+61355500174",
          email: SITE.email,
          address: {
            "@type": "PostalAddress",
            streetAddress: "Sydney Road",
            addressLocality: SITE.area,
            addressRegion: SITE.region,
            postalCode: SITE.postcode,
            addressCountry: "AU",
          },
          openingHours: ["Tu-Fr 08:00-18:00", "Sa 08:00-14:00"],
          makesOffer: SERVICES.map((s) => ({
            "@type": "Offer",
            price: s.price,
            priceCurrency: "AUD",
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
