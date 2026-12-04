import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { closeShiftSchema, roleSchema } from "@/lib/api/schemas";
import { closeShift } from "@/lib/api/shifts";
import { ForbiddenError } from "@/lib/domain/errors";

export async function POST(request: Request) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    return NextResponse.json(await closeShift(await parseBody(request, closeShiftSchema)));
  } catch (error) {
    return errorResponse(error, request);
  }
}
