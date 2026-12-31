"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useRepo } from "@/lib/repo";
import { FirstRun } from "./first-run";
import { SignIn } from "./sign-in";

/**
 * Asks for an account in place of whichever page was wanted. The address stays as it was, so the page, or the invite
 * in it, is still there afterwards.
 */
export function AccountGate({ children }: { children: ReactNode }) {
  const invited = usePathname().startsWith("/join/");
  const { state } = useRepo();
  if (state.status === "signed-out") return <SignIn auth={state.auth} invited={invited} />;
  if (state.status === "no-profile") return <FirstRun repo={state.repo} invited={invited} />;
  return children;
}
