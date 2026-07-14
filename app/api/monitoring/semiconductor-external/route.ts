import { NextResponse } from "next/server";

import { getSemiconductorExternalStatus } from "../../../monitoring/data";

export async function GET() {
  const payload = await getSemiconductorExternalStatus();

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
