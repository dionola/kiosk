import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { roleSchema, openShiftSchema } from "@/lib/api/schemas";
import { currentShift, openShift } from "@/lib/api/shifts";
import { ForbiddenError } from "@/lib/domain/errors";

export async function GET() {
  return NextResponse.json(await currentShift());
}

export async function POST(request: Request) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "cashier" && role !== "manager") throw new ForbiddenError("cashier or manager only");
    return NextResponse.json(await openShift(await parseBody(request, openShiftSchema)), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
