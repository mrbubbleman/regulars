import type { Metadata } from "next";
import { SignedIn } from "@/components/account/signed-in";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return <SignedIn />;
}
