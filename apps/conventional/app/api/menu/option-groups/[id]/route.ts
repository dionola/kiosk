import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { updateOptionGroup } from "@/lib/api/menu";
import { optionGroupPatchSchema, roleSchema } from "@/lib/api/schemas";
import { ForbiddenError } from "@/lib/domain/errors";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    const { id } = await params;
    const body = await parseBody(request, optionGroupPatchSchema);
    if (Object.keys(body).length === 0) throw new ForbiddenError("No fields to update");
    return NextResponse.json(await updateOptionGroup(id, body));
  } catch (error) {
    return errorResponse(error, request);
  }
}
