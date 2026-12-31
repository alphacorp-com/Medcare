import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { leaveError } from "@/lib/hr/leave-access";
import { LeaveFailure } from "@/lib/hr/leave-service";

// Known business errors become their status and code; anything else is logged and hidden.
export function leaveFailureResponse(error: unknown, context: string): NextResponse {
  if (error instanceof LeaveFailure) return leaveError(error.code, error.status, error.details);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return leaveError("name_taken", 409);
  console.error(`[hr/leave] ${context}`, error);
  return leaveError("server_error", 500);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
