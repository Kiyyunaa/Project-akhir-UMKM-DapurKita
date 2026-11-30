import type { Request, Response, NextFunction } from "express";

export function validateImage(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.file) {
    return next();
  }

  const buffer = req.file.buffer;

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );

  const isWebp =
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";

  const detectedMime = isJpeg
    ? "image/jpeg"
    : isPng
      ? "image/png"
      : isWebp
        ? "image/webp"
        : null;

  if (!detectedMime || detectedMime !== req.file.mimetype) {
    return next(
      new Error("Format file harus JPG, JPEG, PNG, atau WEBP.")
    );
  }

  return next();
}