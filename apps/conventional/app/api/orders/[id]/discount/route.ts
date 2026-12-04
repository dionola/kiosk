import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { applyDiscount } from "@/lib/api/orders";
import { discountRequestSchema, roleSchema } from "@/lib/api/schemas";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    const { id } = await params;
    const body = await parseBody(request, discountRequestSchema);
    return NextResponse.json(await applyDiscount(id, body.discount, body.expectedVersion, role));
  } catch (error) {
    return errorResponse(error, request);
  }
}
