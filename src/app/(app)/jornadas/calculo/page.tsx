import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { getOrganization } from "@/server/organization";
import { CalcSettingsForm } from "./calc-settings-form";

export const metadata: Metadata = { title: "Regras de cálculo" };

export default async function CalcSettingsPage() {
  await requirePermission("schedules:manage");
  const organization = await getOrganization();
  return <CalcSettingsForm values={organization} />;
}
