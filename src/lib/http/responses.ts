import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function invalidRequest(error: ZodError) {
  return NextResponse.json(
    {
      error: error.issues.map((i) => i.message).join(". ") || "Invalid request",
      issues: error.issues.map(({ path, message }) => ({ path, message })),
    },
    { status: 400 },
  );
}

export function databaseError(error: { code?: string; message: string; details?: string; hint?: string }) {
  const forbidden = error.code === "42501";
  const missing = error.code === "P0002";
  return NextResponse.json(
    {
      error: forbidden
        ? "Forbidden: Administrator permissions required. Please log in as Owner or Admin."
        : missing
        ? "Not found"
        : error.message || "Request could not be completed",
      details: error.details,
      hint: error.hint,
    },
    { status: forbidden ? 403 : missing ? 404 : 409 },
  );
}
