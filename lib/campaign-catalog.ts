export type PriceTier = {
  quantity: string;
  usd: string;
  sgdCents?: number;
  sgdUnit?: string;
};

export type CatalogCampaign = {
  slug: string;
  name: string;
  cardName?: string;
  category: string;
  retailCents: number;
  sold30Days: number | null;
  salesLabel?: string;
  retailSourceLabel?: string;
  imageSrc?: string;
  imageAlt?: string;
  retailListingTitle?: string;
  isReferenceOnly?: boolean;
  isHosted?: boolean;
  retailPriceNote?: string;
  retailUrl: string;
  wholesaleUrl: string;
  tiers: PriceTier[];
  lowTierCents: number;
  highTierCents: number;
  lowTierMultiple: string;
  highTierMultiple: string;
  matchLabel: string;
  matchNote: string;
  unitNote?: string;
};

/** Research snapshot supplied for the campaign templates. Prices are not fetched live. */
export const campaigns: CatalogCampaign[] = [
  {
    slug: "xiaomi-smart-humidifier",
    name: "Xiaomi Smart Humidifier 2 / 2 Lite",
    cardName: "Xiaomi humidifier 2 / 2 Lite",
    category: "Home comfort",
    retailCents: 5206,
    sold30Days: 20,
    imageSrc: "/images/products/xiaomi-smart-humidifier-studio.png",
    imageAlt: "Xiaomi Humidifier 2 Lite and Smart Humidifier 2 shown side by side",
    retailListingTitle: "Xiaomi Smart Humidifier 2 / Humidifier 2 Lite",
    retailUrl: "https://www.lazada.sg/products/pdp-i2875166949-s23013409335.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/Wholesale-Xiaomi-Mi-Humidifier-2-Lite_1600723798114.html",
    tiers: [{ quantity: "5–49 boxes", usd: "$22.00", sgdCents: 2837 }, { quantity: "500+ boxes", usd: "$18.50", sgdCents: 2385 }],
    lowTierCents: 2837,
    highTierCents: 2385,
    lowTierMultiple: "1.8×",
    highTierMultiple: "2.2×",
    matchLabel: "Same model",
    matchNote: "Same brand and model; reseller listing, genuineness not verified.",
  },
  {
    slug: "hiqili-aroma-diffuser",
    name: "HiQiLi 500ml aroma diffuser, 7 LED colours",
    cardName: "HiQiLi aroma diffuser",
    category: "Home comfort",
    retailCents: 1601,
    sold30Days: 12,
    imageSrc: "/images/products/hiqili-aroma-diffuser.webp",
    imageAlt: "White HiQiLi aroma diffuser beside a peppermint oil bottle",
    retailListingTitle: "500ML Air Humidifier Aroma Diffuser, 7 LED colours, HiQiLi",
    retailUrl: "https://www.lazada.sg/products/pdp-i1884834536-s12284538508.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/Electric-500ML-ultrasonic-Aromatherapy-diffuser-essential_1600178520284.html",
    tiers: [{ quantity: "1–499 units", usd: "$5.10", sgdCents: 658 }, { quantity: "1,000+ units", usd: "$4.40", sgdCents: 567 }],
    lowTierCents: 658,
    highTierCents: 567,
    lowTierMultiple: "2.4×",
    highTierMultiple: "2.8×",
    matchLabel: "Comparable spec",
    matchNote: "Same specifications; the wholesale listing is unbranded.",
  },
  {
    slug: "wireless-mini-humidifier",
    name: "2000mAh wireless mini humidifier, 300ml",
    cardName: "Wireless mini humidifier",
    category: "Home comfort",
    retailCents: 1547,
    sold30Days: 11,
    imageSrc: "/images/products/wireless-mini-humidifier-studio.png",
    imageAlt: "Portable 300 ml wireless mini humidifier",
    retailListingTitle: "2000mAh wireless ultrasonic air humidifier, 300ml",
    retailUrl: "https://www.lazada.sg/products/pdp-i2317844166-s13460686493.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/300ml-Mini-Humidifier-Essential-Oil-Diffuser_1600204764471.html",
    tiers: [{ quantity: "100–999 units", usd: "$3.98", sgdCents: 513 }, { quantity: "10,000+ units", usd: "$2.98", sgdCents: 384 }],
    lowTierCents: 513,
    highTierCents: 384,
    lowTierMultiple: "3.0×",
    highTierMultiple: "4.0×",
    matchLabel: "Similar item",
    matchNote: "The wholesale listing does not state that it has a battery.",
  },
  {
    slug: "ironing-board-cover",
    name: "Elastic ironing board cover",
    category: "Home essentials",
    retailCents: 1273,
    sold30Days: 102,
    imageSrc: "/images/products/ironing-board-cover-studio.png",
    imageAlt: "Elastic ironing board cover being fitted to a board",
    retailListingTitle: "Elastic premium thick padded ironing board cover by Thehomeshoppe",
    retailUrl: "https://www.lazada.sg/products/pdp-i2943543087-s20244360123.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/New-Design-Heat-Resistant-Ironing-Board_1600716704900.html",
    tiers: [{ quantity: "3,000 unit minimum · higher quote", usd: "$3.05", sgdCents: 393 }, { quantity: "3,000 unit minimum · lower quote", usd: "$2.50", sgdCents: 322 }],
    lowTierCents: 393,
    highTierCents: 322,
    lowTierMultiple: "3.2×",
    highTierMultiple: "4.0×",
    matchLabel: "Similar item",
    matchNote: "The retail cover has an elastic edge; the wholesale cover uses straps.",
  },
  {
    slug: "washing-machine-tablets",
    name: "KINBATA washing machine tablets, 10-pack",
    cardName: "Washing machine tablets",
    category: "Home essentials",
    retailCents: 390,
    sold30Days: 33,
    imageSrc: "/images/products/washing-machine-tablets-studio.png",
    imageAlt: "KINBATA washing machine cleaning tablets and box",
    retailListingTitle: "KINBATA washing machine tablets, 10 pieces",
    retailUrl: "https://www.lazada.sg/products/pdp-i2174777071-s12416539550.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/HelloWorld-NATRUTH-Effervescent-Tablets-deep-cleaning_1600197230759.html",
    tiers: [{ quantity: "10–499 tablets", usd: "$0.13 / tablet", sgdCents: 168, sgdUnit: "10 tablets" }, { quantity: "5,000+ tablets", usd: "$0.08 / tablet", sgdCents: 103, sgdUnit: "10 tablets" }],
    lowTierCents: 168,
    highTierCents: 103,
    lowTierMultiple: "2.3×",
    highTierMultiple: "3.8×",
    matchLabel: "Different brand",
    matchNote: "Different brand; comparison assumes one piece equals one tablet.",
    unitNote: "Wholesale S$ figures are estimated for ten tablets to compare with the retail 10-pack.",
  },
  {
    slug: "tap-aerator",
    name: "JOMOO 360° tap aerator",
    category: "Home essentials",
    retailCents: 580,
    sold30Days: 43,
    imageSrc: "/images/products/tap-aerator.webp",
    imageAlt: "360 degree tap aerator fitted to a kitchen faucet",
    retailListingTitle: "JOMOO 360° rotatable faucet aerator, dual mode",
    retailUrl: "https://www.lazada.sg/products/pdp-i2387404367-s13999072231.html",
    wholesaleUrl: "https://www.alibaba.com/product-introduction/Dual-Function-Tap-Aerator-Big-Angle_1600259520114.html",
    tiers: [{ quantity: "100–999 units", usd: "$5.28", sgdCents: 681 }, { quantity: "1,000+ units", usd: "$4.40", sgdCents: 568 }, { quantity: "50,000+ units", usd: "$2.20", sgdCents: 284 }],
    lowTierCents: 681,
    highTierCents: 284,
    lowTierMultiple: "0.85×",
    highTierMultiple: "2.0×",
    matchLabel: "Similar item",
    matchNote: "Similar unbranded item; the 100–999 unit wholesale price exceeds retail. The lower price requires 50,000+ units.",
  },
  {
    slug: "dyson-compatible-roller-head",
    name: "LED soft roller head for Dyson vacuums",
    cardName: "Dyson-compatible roller head",
    category: "Vacuum accessories",
    retailCents: 2710,
    sold30Days: null,
    salesLabel: "2.5K sold in total",
    imageSrc: "/images/products/dyson-compatible-cleaner-head-v2.webp",
    imageAlt: "Compatible soft roller cleaner head with LED lighting",
    retailListingTitle: "Soft roller cleaner head with LED for Dyson V7, V8, V10, V11 and V15 variants",
    retailUrl: "https://www.lazada.sg/products/pdp-i2645684028.html",
    wholesaleUrl: "https://www.alibaba.com/product-detail/Motorized-Soft-Roller-Cleaner-Head-Replacement_1600834634800.html",
    tiers: [{ quantity: "50–499 units", usd: "$13.96", sgdCents: 1800 }, { quantity: "500–999 units", usd: "$13.58", sgdCents: 1752 }, { quantity: "1,000–2,999 units", usd: "$12.68", sgdCents: 1636 }, { quantity: "3,000+ units", usd: "$11.54", sgdCents: 1488 }],
    lowTierCents: 1800,
    highTierCents: 1488,
    lowTierMultiple: "1.5×",
    highTierMultiple: "1.8×",
    matchLabel: "Similar, LED differs",
    matchNote: "Both listings describe compatible soft roller heads for Dyson vacuums. The Lazada listing mentions an LED; the wholesale listing does not. Choose the V7, V8, V10, V11 V15 variant on Lazada.",
  },
  {
    slug: "dyson-genuine-roller-head",
    name: "Genuine Dyson soft roller cleaner head",
    category: "Vacuum accessories",
    retailCents: 13900,
    sold30Days: null,
    salesLabel: "Official Dyson reference",
    retailSourceLabel: "Dyson Singapore",
    retailListingTitle: "Dyson soft roller cleaner head, part 966489-15",
    retailPriceNote: "The supplied snapshot listed S$129. Dyson's page showed S$139 and out of stock when checked on 28 Nov 2026.",
    isReferenceOnly: true,
    retailUrl: "https://www.dyson.com.sg/soft-roller-cleaner-head-966489-15",
    wholesaleUrl: "https://www.alibaba.com/product-detail/Motorized-Soft-Roller-Cleaner-Head-Replacement_1600834634800.html",
    tiers: [{ quantity: "50–499 compatible units", usd: "$13.96", sgdCents: 1800 }, { quantity: "3,000+ compatible units", usd: "$11.54", sgdCents: 1488 }],
    lowTierCents: 1800,
    highTierCents: 1488,
    lowTierMultiple: "—",
    highTierMultiple: "—",
    matchLabel: "Not the same item",
    matchNote: "The Dyson part is genuine; the wholesale head is a compatible third-party replacement. Price ratios here are not savings on an identical product. Dyson lists compatibility with V8, V10 and V11 and currently shows the part as out of stock.",
  },
];

export const getCampaign = (slug: string) => campaigns.find((campaign) => campaign.slug === slug);
export const sgd = (cents: number) => `S$${(cents / 100).toFixed(2)}`;
