import type { Metadata } from "next";
import { CoffeeScreen } from "@/components/coffee/coffee-screen";
import { fromPath } from "@/components/view";

export const metadata: Metadata = { title: "Comments" };

export default async function CoffeePage({ params }: PageProps<"/coffee/[id]">) {
  const { id } = await params;
  return <CoffeeScreen id={fromPath(id)} />;
}
