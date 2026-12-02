import { createFileRoute } from "@tanstack/react-router";
import { HERO_SIZES } from "@/components/Hero";
import { Site } from "@/components/Site";
import { SITE } from "@/site.config";

const TITLE = `${SITE.name} — Surf Lessons, ${SITE.area}`;
const DESCRIPTION = `${SITE.name}: surf lessons on ${SITE.street}, ${SITE.area}. Learn-to-surf groups, private lessons, improvers and kids, with soft boards and two coaches in the water. Book a lesson online.`;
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
        content: `Surf lessons in ${SITE.area}. Book a lesson.`,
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
        href: "/images/barrel-1200.webp",
        imageSrcSet: [800, 1200, 1600, 2000, 2400]
          .map((w) => `/images/barrel-${w}.webp ${w}w`)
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
          "@type": "SportsActivityLocation",
          name: SITE.name,
          description: SITE.tagline,
          url: `${SITE.url}/`,
          image: OG_IMAGE,
          priceRange: "$$",
          telephone: SITE.phone,
          address: {
            "@type": "PostalAddress",
            streetAddress: SITE.street,
            addressLocality: SITE.area,
            addressRegion: SITE.region,
            addressCountry: "AU",
          },
          openingHours: ["Mo-Su 06:00-16:00"],
        }),
      },
    ],
  }),
});

function Index() {
  return <Site />;
}
