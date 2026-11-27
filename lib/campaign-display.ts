/** Replace this data to present another product in the campaign template. */
export type RetailOffer = {
  marketplace: string;
  originalCents: number;
  discountedCents: number;
  href: string;
};

export type CampaignItem = {
  slug: string;
  name: string;
  description: string;
  sizeLabel: string;
  unitLabel: string;
  categoryLabel: string;
  imageSrc: string;
  imageAlt: string;
  retailOffers: RetailOffer[];
};

export const featuredItem: CampaignItem = {
  slug: "morning-ritual-coffee",
  name: "Morning Ritual Coffee",
  description: "Single-origin beans. Better when bought together.",
  sizeLabel: "250 g",
  unitLabel: "bag",
  categoryLabel: "SMALL BATCH · BIGGER SAVINGS",
  imageSrc: "/images/morning-ritual-coffee-neutral.png",
  imageAlt: "Coffee pouch and a glass of espresso in warm sunlight",
  retailOffers: [
    {
      marketplace: "Shopee",
      originalCents: 2600,
      discountedCents: 2200,
      href: "https://shopee.sg/search?keyword=Morning%20Ritual%20Coffee%20250g",
    },
    {
      marketplace: "Lazada",
      originalCents: 2700,
      discountedCents: 2350,
      href: "https://www.lazada.sg/catalog/?q=Morning%20Ritual%20Coffee%20250g",
    },
  ],
};

export const featuredItemHref = `/item/${featuredItem.slug}`;

export const previewCampaign = {
  buyers: 38,
  priceCents: 1800,
  hoursLeft: 62,
  tiers: [
    { price_cents: 1800, moq: 25, demand: 38, met: true },
    { price_cents: 1500, moq: 50, demand: 38, met: false },
    { price_cents: 1200, moq: 100, demand: 38, met: false },
  ],
};
