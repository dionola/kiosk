import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { createMenuItem } from "@/lib/api/menu";
import { menuItemCreateSchema, roleSchema } from "@/lib/api/schemas";
import { ForbiddenError } from "@/lib/domain/errors";

export async function POST(request: Request) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    const body = await parseBody(request, menuItemCreateSchema);
    return NextResponse.json(await createMenuItem(body), { status: 201 });
  } catch (error) {
    return errorResponse(error, request);
  }
}
