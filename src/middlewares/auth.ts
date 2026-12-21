import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose, { Types } from "mongoose";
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

    const id = String(payload.id ?? "");
    if (!Types.ObjectId.isValid(id)) throw new ApiError(401, "Invalid token payload");

    // The token only proves who the user is. Role and active status come from the database,
    // so a deactivated account or a changed role takes effect immediately.
    const user = await mongoose.connection
      .collection("user")
      .findOne({ _id: new Types.ObjectId(id) }, { projection: { role: 1, isActive: 1, name: 1, email: 1 } });

    if (!user) throw new ApiError(401, "Account no longer exists");
    if (user.isActive === false) throw new ApiError(403, "This account has been deactivated");

    const role = (user.role ?? "customer") as Role;
    if (!ROLES.includes(role)) throw new ApiError(403, "Invalid account role");

    req.user = {
      id,
      email: String(user.email ?? payload.email ?? ""),
      name: String(user.name ?? payload.name ?? ""),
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