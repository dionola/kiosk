import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { setAvailability } from "@/lib/api/menu";
import { availabilitySchema, roleSchema } from "@/lib/api/schemas";
import { ForbiddenError } from "@/lib/domain/errors";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    const { id } = await params;
    const body = await parseBody(request, availabilitySchema);
    return NextResponse.json(await setAvailability(id, body.available));
  } catch (error) {
    return errorResponse(error, request);
  }
}
