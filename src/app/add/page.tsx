import type { Metadata } from "next";
import Link from "next/link";
import { AddScreen } from "@/components/add/add-screen";
import { BackIcon } from "@/components/icons";
import { KeyboardInset } from "@/components/ui/keyboard-inset";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Log a coffee" };

export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const { cafe } = await searchParams;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.back}>
          <BackIcon />
          Map
        </Link>
        <h1>Log a coffee</h1>
      </header>
      <AddScreen requestedCafe={typeof cafe === "string" ? cafe : null} />
      <KeyboardInset />
    </main>
  );
}
