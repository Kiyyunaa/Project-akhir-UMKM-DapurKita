import type { Request, Response, NextFunction } from "express";
import { z, type ZodType } from "zod";

// Gunakan pesan bawaan Zod dalam Bahasa Indonesia.
z.config(z.locales.id());

// Perantara validasi isi permintaan menggunakan Zod
export function validateMiddleware(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: "Validasi data gagal.",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    req.body = result.data;
    return next();
  };
}
