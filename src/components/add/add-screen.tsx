"use client";

import { useRepo } from "@/lib/repo";
import { Gate } from "../ui/gate";
import styles from "./add-screen.module.css";
import { LogForm } from "./log-form";

export function AddScreen({ requestedCafe }: { requestedCafe: string | null }) {
  const { refresh } = useRepo();
  return (
    <Gate loading={<LoadingForm label="Getting your cafés" />}>
      {(snapshot, repo) => <LogForm repo={repo} snapshot={snapshot} requestedCafe={requestedCafe} refresh={refresh} />}
    </Gate>
  );
}

export function LoadingForm({ label }: { label: string }) {
  return (
    <div className={styles.loading} role="status">
      <span className="visually-hidden">{label}</span>
      <span />
      <span />
      <span />
    </div>
  );
}
