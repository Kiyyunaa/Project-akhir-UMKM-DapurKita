import type { JwtPayload } from "../config/jwt";

declare module "express-serve-static-core" {
  interface Request {
    user?: JwtPayload;
  }
}