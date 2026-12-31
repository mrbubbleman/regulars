import type { Metadata } from "next";
import { RankScreen } from "@/components/rank/rank-screen";
import { fromPath } from "@/components/view";

export const metadata: Metadata = { title: "Compare cafés" };

export default async function RankPage({ params, searchParams }: PageProps<"/rank/[key]">) {
  const { key } = await params;
  const { saved } = await searchParams;
  return <RankScreen cafeKey={fromPath(key)} justSaved={saved !== undefined} />;
}
