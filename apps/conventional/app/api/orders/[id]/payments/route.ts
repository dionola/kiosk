import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { recordPayment } from "@/lib/api/orders";
import { recordPaymentSchema, roleSchema } from "@/lib/api/schemas";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    const { id } = await params;
    const body = await parseBody(request, recordPaymentSchema);
    return NextResponse.json(await recordPayment(id, body.tenders, body.expectedVersion, role));
  } catch (error) {
    return errorResponse(error, request);
  }
}
