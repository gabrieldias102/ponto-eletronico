"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { requirePermission } from "@/server/auth/session";
import { closeMonth, reopenMonth } from "@/server/calculations";
import { toActionState } from "@/server/errors";

export async function closeMonthAction(month: string): Promise<ActionState> {
  const actor = await requirePermission("period:close");
  try {
    await closeMonth(actor, month);
  } catch (error) {
    return toActionState(error);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Mês fechado." };
}

export async function reopenMonthAction(month: string): Promise<ActionState> {
  const actor = await requirePermission("period:reopen");
  try {
    await reopenMonth(actor, month);
  } catch (error) {
    return toActionState(error);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Mês reaberto." };
}
