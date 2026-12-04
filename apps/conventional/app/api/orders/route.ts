import { NextResponse } from "next/server";

import { errorResponse, parseBody, requestId } from "@/lib/api/http";
import { createOrder } from "@/lib/api/orders";
import { createOrderSchema } from "@/lib/api/schemas";

export async function POST(request: Request) {
  try {
    const key = request.headers.get("idempotency-key");
    if (!key) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Idempotency-Key is required",
            details: null,
            requestId: requestId(request),
          },
        },
        { status: 422 },
      );
    }
    const body = await parseBody(request, createOrderSchema);
    return NextResponse.json(await createOrder(body, key, requestId(request)), { status: 201 });
  } catch (error) {
    return errorResponse(error, request);
  }
}
