import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "../config/jwt";
import db from "../database/database";
import jwt from "jsonwebtoken";

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;

  if (!authorization) {
    return res.status(401).json({
      message:
        "Token autentikasi tidak ditemukan. Silakan masuk terlebih dahulu.",
    });
  }

  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      message: "Format token autentikasi tidak valid.",
    });
  }

  const token = match[1];

  let decoded;

  try {
    decoded = verifyToken(token);
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({
        message: "Token tidak valid atau sudah kedaluwarsa.",
      });
    }

    return next(error);
  }

  try {
    const [users]: any = await db.execute(
      `SELECT aktif, token_version
       FROM pengguna
       WHERE id = ?
       LIMIT 1`,
      [decoded.id]
    );

    if (users.length === 0) {
      return res.status(401).json({
        message: "Akun tidak ditemukan.",
      });
    }

    const user = users[0];

    if (!user.aktif) {
      return res.status(401).json({
        message: "Akun Anda sudah dinonaktifkan.",
      });
    }

    if (decoded.token_version !== user.token_version) {
      return res.status(401).json({
        message:
          "Sesi Anda sudah tidak berlaku. Silakan masuk kembali.",
      });
    }

    req.user = decoded;
    return next();
  } catch (error) {
    return next(error);
  }
}
