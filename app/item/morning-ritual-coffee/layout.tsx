import type { Metadata } from "next";
import { featuredItem } from "@/lib/campaign-display";

export const metadata: Metadata = {
  title: `${featuredItem.name} | The Collective`,
  description: `Compare prices and join the group purchase for ${featuredItem.name}.`,
};

export default function ItemLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
