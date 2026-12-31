import type { Metadata } from "next";
import Link from "next/link";
import button from "@/components/ui/button.module.css";
import styles from "./lost.module.css";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className={styles.lost}>
      <h1>Page not found</h1>
      <p>The link may be wrong or out of date.</p>
      <Link href="/" className={button.primary}>
        Go to the feed
      </Link>
    </main>
  );
}
