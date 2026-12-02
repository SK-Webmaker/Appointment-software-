import { createFileRoute } from "@tanstack/react-router";
import { HERO_SIZES } from "@/components/Hero";
import { Site } from "@/components/Site";
import { SITE } from "@/site.config";

const TITLE = `${SITE.name} — Custom Tattoos in ${SITE.area}, ${SITE.city}`;
const DESCRIPTION = `${SITE.name}: a custom tattoo studio on ${SITE.street}, ${SITE.area}. Fine line, blackwork, traditional, Japanese, lettering and floral, drawn for you. Free consults, $100 deposit, free touch-ups for three months.`;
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
        content: `Custom tattoos in ${SITE.area}, drawn for you.`,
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
          "@type": "TattooParlor",
          name: SITE.name,
          description: SITE.tagline,
          url: `${SITE.url}/`,
          image: OG_IMAGE,
          priceRange: "$180–$1300",
          telephone: SITE.phone,
          address: {
            "@type": "PostalAddress",
            streetAddress: SITE.street,
            addressLocality: SITE.area,
            addressRegion: SITE.region,
            addressCountry: "AU",
          },
          openingHours: ["Tu-We 11:00-19:00", "Th 11:00-21:00", "Fr 11:00-19:00", "Sa 10:00-18:00"],
        }),
      },
    ],
  }),
});

function Index() {
  return <Site />;
}
