import type { Request, Response, NextFunction } from "express";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function detectImageMime(buffer: Buffer): string | null {
  // JPEG
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if (isJpeg) {
    return "image/jpeg";
  }

  // PNG
  const isPng =
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
      ])
    );

  if (isPng) {
    return "image/png";
  }

  // WEBP
  const isWebp =
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";

  if (isWebp) {
    return "image/webp";
  }

  return null;
}

export function validateImage(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.file) {
    return next();
  }

  const buffer = req.file.buffer;

  if (!buffer || buffer.length === 0) {
    return next(new Error("File gambar kosong atau tidak valid."));
  }

  if (buffer.length > MAX_IMAGE_SIZE) {
    return next(new Error("Ukuran gambar maksimal 5MB."));
  }

  const detectedMime = detectImageMime(buffer);

  if (!detectedMime) {
    return next(
      new Error(
        "Format gambar tidak valid. Gunakan JPG, JPEG, PNG, atau WEBP."
      )
    );
  }

  // MIME type disesuaikan dengan hasil pemeriksaan signature.
  req.file.mimetype = detectedMime;

  return next();
}
