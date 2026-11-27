import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCampaign } from "@/lib/campaign-catalog";
import CheckoutFlow from "./CheckoutFlow";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const campaign = getCampaign((await params).slug);
  return { title: campaign ? `Join ${campaign.name} | The Collective` : "Checkout not found" };
}

export default async function CheckoutPage({ params }: Props) {
  const campaign = getCampaign((await params).slug);
  if (!campaign || campaign.isReferenceOnly || campaign.lowTierCents >= campaign.retailCents) notFound();
  return <CheckoutFlow campaign={campaign} />;
}
