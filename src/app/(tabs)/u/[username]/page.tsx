import type { Metadata } from "next";
import { PersonScreen } from "@/components/profile/person-screen";
import { fromPath } from "@/components/view";

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  return { title: `@${fromPath((await params).username)}` };
}

export default async function PersonPage({ params }: PageProps<"/u/[username]">) {
  const { username } = await params;
  return <PersonScreen username={fromPath(username).toLowerCase()} />;
}
