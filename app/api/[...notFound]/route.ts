import { NextResponse } from "next/server";
import { annotateAudit, withApiGuard } from "@/lib/middleware/withApiGuard";

// Mengembalikan respons JSON 404 standar untuk endpoint API yang tidak terdaftar
async function handleNotFound(request: Request) {
  const { pathname } = new URL(request.url);
  return annotateAudit(
    NextResponse.json(
      {
        success: false,
        message: `Endpoint API tidak ditemukan: ${pathname}`,
      },
      { status: 404 },
    ),
    {
      entityId: null,
      newValue: {
        reasonCode: "ENDPOINT_NOT_FOUND",
      },
    },
  );
}

const notFoundOptions = {
  entity: "Endpoint",
  defaultAction: "NOT_FOUND" as const,
};

export const GET = withApiGuard(handleNotFound, notFoundOptions);
export const POST = withApiGuard(handleNotFound, notFoundOptions);
export const PUT = withApiGuard(handleNotFound, notFoundOptions);
export const PATCH = withApiGuard(handleNotFound, notFoundOptions);
export const DELETE = withApiGuard(handleNotFound, notFoundOptions);
