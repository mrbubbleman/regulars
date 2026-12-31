import type { Metadata } from "next";
import { CafeScreen } from "@/components/cafe/cafe-screen";
import { fromPath } from "@/components/view";

export const metadata: Metadata = { title: "Café" };

export default async function CafePage({ params, searchParams }: PageProps<"/cafe/[key]">) {
  const { key } = await params;
  const { saved } = await searchParams;
  return <CafeScreen cafeKey={fromPath(key)} justSaved={saved !== undefined} />;
}
