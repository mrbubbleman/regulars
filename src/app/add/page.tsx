import type { Metadata } from "next";
import { AddScreen } from "@/components/add/add-screen";
import { BackLink } from "@/components/shell/back-link";
import { KeyboardInset } from "@/components/ui/keyboard-inset";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Log a coffee" };

export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const { cafe } = await searchParams;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <BackLink fallback="/" />
        <h1>Log a coffee</h1>
      </header>
      <AddScreen requestedCafe={typeof cafe === "string" ? cafe : null} />
      <KeyboardInset />
    </main>
  );
}
