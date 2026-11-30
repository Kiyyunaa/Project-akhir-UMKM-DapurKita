import dotenv from "dotenv";
import jwt, { SignOptions } from "jsonwebtoken";

dotenv.config({ path: "backend/.env" });

function getJwtSecret(): string {
  const secret =
    process.env.JWT_SECRET?.trim() ||
    process.env.jwt_secret?.trim();

  if (!secret) {
    throw new Error("JWT_SECRET belum dikonfigurasi.");
  }

  return secret;
}

const jwtSecret = getJwtSecret();

const jwtExpiresIn =
  process.env.JWT_EXPIRES_IN?.trim() ||
  process.env.jwt_expires_in?.trim() ||
  "30d";

export type UserRole = "admin" | "user";

export type JwtPayload = {
  id: number;
  role: UserRole;
  // Token lama dibuat tanpa field name. Field ini tidak dipakai untuk
  // autentikasi/authorization, jadi sengaja opsional demi kompatibilitas.
  name?: string;
  email: string;
  token_version: number;
};

export function generateToken(payload: JwtPayload): string {
  return jwt.sign(payload, jwtSecret, {
    algorithm: "HS256",
    expiresIn: jwtExpiresIn as SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, jwtSecret, {
    algorithms: ["HS256"],
  });

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    Array.isArray(decoded)
  ) {
    throw new jwt.JsonWebTokenError("Payload token tidak valid.");
  }

  const validId =
    Number.isSafeInteger(decoded.id) && decoded.id > 0;

  const validRole =
    decoded.role === "admin" || decoded.role === "user";

  const validEmail =
    typeof decoded.email === "string" && decoded.email.length > 0;

  const validTokenVersion =
    Number.isSafeInteger(decoded.token_version) &&
    decoded.token_version >= 0;

  if (
    !validId ||
    !validRole ||
    !validEmail ||
    !validTokenVersion
  ) {
    throw new jwt.JsonWebTokenError("Payload token tidak valid.");
  }

  return {
    id: decoded.id,
    role: decoded.role,
    name:
      typeof decoded.name === "string" && decoded.name.length > 0
        ? decoded.name
        : undefined,
    email: decoded.email,
    token_version: decoded.token_version,
  };
}
