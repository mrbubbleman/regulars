import type { Metadata } from "next";
import { EditScreen } from "@/components/coffee/edit-screen";
import { fromPath } from "@/components/view";

export const metadata: Metadata = { title: "Edit coffee" };

export default async function EditPage({ params }: PageProps<"/coffee/[id]/edit">) {
  const { id } = await params;
  return <EditScreen id={fromPath(id)} />;
}
