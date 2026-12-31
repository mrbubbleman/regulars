import type { Metadata } from "next";
import { PeopleScreen } from "@/components/people/people-screen";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const { find } = await searchParams;
  return <PeopleScreen startInSearch={find !== undefined} />;
}
