import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { acceptingHolds, getAnyCampaign, getHosted, quoteProgress } from "@/lib/hosted";
import CheckoutFlow from "./CheckoutFlow";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const campaign = await getAnyCampaign((await params).slug);
  return { title: campaign ? `Join ${campaign.name} | The Collective` : "Checkout not found" };
}

export default async function CheckoutPage({ params }: Props) {
  const campaign = await getAnyCampaign((await params).slug);
  if (!campaign?.isHosted) notFound();
  const item = await getHosted(Number(campaign.slug.slice(7)));
  if (!item || !acceptingHolds(item)) notFound();
  return <CheckoutFlow campaign={campaign} conditional suggestedCents={(await quoteProgress(item)).priceCents ?? campaign.highTierCents} />;
}
