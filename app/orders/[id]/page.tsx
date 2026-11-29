import type { Metadata } from "next";
import OrderDetails from "./OrderDetails";

export const metadata: Metadata = { title: "Order details | The Collective" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  return <OrderDetails id={Number.isSafeInteger(id) && id > 0 ? id : 0} />;
}
