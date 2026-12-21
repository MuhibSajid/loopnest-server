import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ApiError } from "../utils/ApiError.js";

export type Role = "admin" | "operator" | "customer";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJwks() {
  if (!jwks) {
    const base = process.env.AUTH_URL;
    if (!base) throw new Error("AUTH_URL is not set in .env");
    jwks = createRemoteJWKSet(new URL("/api/auth/jwks", base));
  }
  return jwks;
}

const ROLES: Role[] = ["admin", "operator", "customer"];

export async function verifyToken(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new ApiError(401, "Authentication required");

    const token = header.slice(7);
    const { payload } = await jwtVerify(token, getJwks(), { issuer: process.env.AUTH_URL });

    const role = payload.role as Role;
    if (!payload.id || !ROLES.includes(role)) throw new ApiError(401, "Invalid token payload");

    req.user = {
      id: String(payload.id),
      email: String(payload.email ?? ""),
      name: String(payload.name ?? ""),
      role,
    };
    next();
  } catch (err) {
    if (err instanceof ApiError) return next(err);
    next(new ApiError(401, "Invalid or expired token"));
  }
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new ApiError(401, "Authentication required"));
    if (!roles.includes(req.user.role)) return next(new ApiError(403, "You do not have permission"));
    next();
  };