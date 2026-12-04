import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/http";
import { roleSchema } from "@/lib/api/schemas";
import { getCurrentSummary } from "@/lib/api/shifts";
import { ForbiddenError } from "@/lib/domain/errors";

export async function GET(request: Request) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    return NextResponse.json(await getCurrentSummary());
  } catch (error) {
    return errorResponse(error, request);
  }
}
