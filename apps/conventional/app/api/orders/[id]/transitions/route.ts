import { NextResponse } from "next/server";

import { errorResponse, parseBody } from "@/lib/api/http";
import { transitionOrder } from "@/lib/api/orders";
import { roleSchema, transitionSchema } from "@/lib/api/schemas";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    const body = await parseBody(request, transitionSchema);
    return NextResponse.json(
      await transitionOrder(id, body.event, role, body.expectedVersion, body.reason ?? null),
    );
  } catch (error) {
    return errorResponse(error, request);
  }
}
