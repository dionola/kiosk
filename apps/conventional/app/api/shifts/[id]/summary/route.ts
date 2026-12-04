import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/http";
import { roleSchema } from "@/lib/api/schemas";
import { getShiftSummary } from "@/lib/api/shifts";
import { ForbiddenError } from "@/lib/domain/errors";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    const { id } = await params;
    return NextResponse.json(await getShiftSummary(id));
  } catch (error) {
    return errorResponse(error, request);
  }
}
