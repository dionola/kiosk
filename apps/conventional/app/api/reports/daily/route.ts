import { NextResponse } from "next/server";

import { getDailyReport } from "@/lib/api/reports";
import { errorResponse } from "@/lib/api/http";
import { roleSchema } from "@/lib/api/schemas";
import { ForbiddenError } from "@/lib/domain/errors";

export const dynamic = "force-dynamic";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  try {
    const role = roleSchema.parse(request.headers.get("x-actor-role"));
    if (role !== "manager") throw new ForbiddenError("manager only");
    const date = new URL(request.url).searchParams.get("date");
    return NextResponse.json(await getDailyReport(date && DATE_PATTERN.test(date) ? date : undefined));
  } catch (error) {
    return errorResponse(error, request);
  }
}
