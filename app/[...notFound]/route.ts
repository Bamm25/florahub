import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Mengembalikan respons JSON 404 standar untuk endpoint API yang tidak terdaftar
async function handleNotFound(request: Request) {
  const { pathname } = new URL(request.url);
  return NextResponse.json(
    {
      success: false,
      message: `Endpoint API tidak ditemukan: ${pathname}`,
    },
    { status: 404 },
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
