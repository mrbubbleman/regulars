import type { Metadata } from "next";
import { JoinScreen } from "@/components/account/join-screen";

export const metadata: Metadata = { title: "Your invite", robots: { index: false } };

export default async function Page({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  return <JoinScreen code={code} />;
}
