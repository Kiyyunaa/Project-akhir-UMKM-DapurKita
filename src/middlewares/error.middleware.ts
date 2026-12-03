import type { Request, Response, NextFunction } from "express";
import multer from "multer";

type ErrorWithStatus = Error & {
  status?: number;
  statusCode?: number;
  type?: string;
  code?: string | number;
};

// Pembantu pencatatan log yang sama dipakai seluruh controller/socket.
// Produksi: hanya nama dan kode galat. Pengembangan: galat lengkap.
export function logError(context: string, error: unknown): void {
  const err = error as ErrorWithStatus | undefined;

  if (process.env.NODE_ENV === "production") {
    console.error(context, {
      name: err?.name,
      code: err?.code,
    });
    return;
  }

  console.error(context, error);
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  const error = err as ErrorWithStatus;
  const isProduction = process.env.NODE_ENV === "production";

  // Respons galat untuk klien sengaja tidak diubah.
  logError("Terjadi galat:", err);

  let statusCode = Number(error.status || error.statusCode || 500);
  let message = "Terjadi kesalahan pada server.";

  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
    statusCode = 500;
  }

  if (err instanceof multer.MulterError) {
    statusCode = 400;

    if (err.code === "LIMIT_FILE_SIZE") {
      message = "Ukuran gambar maksimal 5 MB.";
    } else {
      message = "Terjadi kesalahan saat mengunggah gambar.";
    }
  } else if (
    error.message === "Format file harus JPG, JPEG, PNG, atau WEBP."
  ) {
    statusCode = 400;
    message = error.message;
  } else if (error.type === "entity.too.large") {
    statusCode = 413;
    message = "Ukuran data yang dikirim terlalu besar.";
  } else if (error.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Format JSON yang dikirim tidak valid.";
  } else if (statusCode < 500) {
    message = error.message || "Permintaan tidak dapat diproses.";
  } else if (!isProduction) {
    message = error.message || message;
  }

  return res.status(statusCode).json({ message });
}
