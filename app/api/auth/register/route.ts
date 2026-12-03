import { reportServerError } from "@/lib/server-error-report";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { registerSchema } from "@/lib/validations/schemas";
import { z } from "zod";
import { annotateAudit, withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP POST untuk mendaftarkan pengguna baru
export const POST = withApiGuard(async (request: Request) => {
  try {
    const clientIp = getClientIp(request);
    const limitCheck = checkRateLimit(`register:${clientIp}`, 10, 60_000);
    if (!limitCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Terlalu banyak permintaan pendaftaran. Coba lagi nanti.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limitCheck.retryAfterSec) },
        },
      );
    }

    // Parse dan validasi data registrasi dari payload permintaan
    const body = await request.json();
    const validatedData = registerSchema.parse(body);
    const { name, email, password, role, phone } = validatedData;

    // Periksa apakah email sudah terdaftar di database
    const emailExisting = await prisma.user.findUnique({
      where: { email },
    });

    if (emailExisting) {
      return NextResponse.json(
        {
          success: false,
          message: "Email sudah terdaftar",
        },
        {
          status: 409,
        },
      );
    }

    // Enkripsi kata sandi pengguna sebelum disimpan
    const hashPassword = await bcrypt.hash(password, 10);

    // Buat data pengguna baru di database
    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        password: hashPassword,
        role,
        phone,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    // Kirim respons sukses registrasi pengguna
    return annotateAudit(
      NextResponse.json(
        {
          success: true,
          data: newUser,
          message: "Register berhasil",
        },
        {
          status: 201,
        },
      ),
      {
        entityId: newUser.id,
        userId: newUser.id,
        actorRole: newUser.role,
      },
    );
  } catch (error) {
    // Tangani kesalahan validasi skema input
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation error",
          errors: error.issues,
        },
        {
          status: 400,
        },
      );
    }
    reportServerError("Error register user:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Gagal register user",
      },
      {
        status: 500,
      },
    );
  }
}, { entity: "User" });
