import express, { Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import {
  handlePlacesAutocomplete,
  handlePlacesDetails,
  handleGeocode,
  handleRoutesMatrix
} from "./api/_googleMapsHandlers.js";

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return {};
    return JSON.parse(fs.readFileSync(configPath, "utf8")) as FirebaseAppletConfig;
  } catch (err) {
    console.warn("Could not load firebase-applet-config.json:", err);
    return {};
  }
}

const firebaseAppletConfig = loadFirebaseAppletConfig();
const isValidFirebaseProject =
  Boolean(firebaseAppletConfig.projectId) &&
  firebaseAppletConfig.projectId !== "remixed-project-id";

const adminApp = isValidFirebaseProject
  ? getAdminApps().length > 0
    ? getAdminApp()
    : initializeAdminApp({ projectId: firebaseAppletConfig.projectId })
  : null;

const adminAuth = adminApp ? getAdminAuth(adminApp) : null;
const adminDb = adminApp
  ? firebaseAppletConfig.firestoreDatabaseId &&
    firebaseAppletConfig.firestoreDatabaseId !== "(default)"
    ? getAdminFirestore(adminApp, firebaseAppletConfig.firestoreDatabaseId)
    : getAdminFirestore(adminApp)
  : null;

// Interfaces for our hardened data structures
interface AuditLog {
  timestamp: string;
  ip: string;
  userAgent: string;
  event: string;
  status: "success" | "warning" | "failure";
  details: string;
}

// In-memory logs & failed logins tracking for auditing
const securityLogs: AuditLog[] = [];
const failedLoginsMap = new Map<string, { count: number; lastAttempt: number }>();

// Security logger utility
function logSecurityEvent(
  ip: string,
  userAgent: string,
  event: string,
  status: "success" | "warning" | "failure",
  details: string
) {
  const audit: AuditLog = {
    timestamp: new Date().toISOString(),
    ip: ip || "unknown-ip",
    userAgent: userAgent || "unknown-agent",
    event,
    status,
    details,
  };
  securityLogs.push(audit);
  
  // Cap the log store size at 1000 items in memory to prevent exhaustion
  if (securityLogs.length > 1000) {
    securityLogs.shift();
  }

  // Print securely formatted audit logs to server console
  const color = status === "success" ? "\x1b[32m" : status === "warning" ? "\x1b[33m" : "\x1b[31m";
  console.log(`${color}[SECURITY REGISTRY] [${audit.timestamp}] [${status.toUpperCase()}] Event: ${event} | IP: ${ip} | Details: ${details}\x1b[0m`);
}

// In-memory rate limiting structures
interface RateLimitBucket {
  tokens: number;
  lastRefill: number;
}

// Custom Token Bucket rate limiter middleware (per-route bucket isolation)
function rateLimiter(options: {
  max: number;             // Maximum tokens
  windowMs: number;        // Window time in ms
  isAuthRoute?: boolean;   // Stricter limits on login/register
}) {
  const refillRate = options.max / (options.windowMs / 1000); // tokens per second
  const rateLimitIPMap = new Map<string, RateLimitBucket>();
  const rateLimitUserMap = new Map<string, RateLimitBucket>();
  
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
    // Check if user session header is present to target user-based limits too
    const userIdentifier = (req.headers["x-authenticated-user"] as string) || "";

    const now = Date.now();
    
    // 1. IP-Based Rate Limiting Check
    let ipBucket = rateLimitIPMap.get(ip);
    if (!ipBucket) {
      ipBucket = { tokens: options.max, lastRefill: now };
    } else {
      const elapsedSeconds = (now - ipBucket.lastRefill) / 1000;
      ipBucket.tokens = Math.min(options.max, ipBucket.tokens + elapsedSeconds * refillRate);
      ipBucket.lastRefill = now;
    }
    
    // 2. User-Based Rate Limiting Check
    let userBucket: RateLimitBucket | null = null;
    if (userIdentifier) {
      userBucket = rateLimitUserMap.get(userIdentifier);
      if (!userBucket) {
        userBucket = { tokens: options.max, lastRefill: now };
      } else {
        const elapsedSeconds = (now - userBucket.lastRefill) / 1000;
        userBucket.tokens = Math.min(options.max, userBucket.tokens + elapsedSeconds * refillRate);
        userBucket.lastRefill = now;
      }
    }

    // Evaluate constraints
    if (ipBucket.tokens < 1 || (userBucket && userBucket.tokens < 1)) {
      logSecurityEvent(
        ip,
        req.headers["user-agent"] || "",
        "RATE_LIMIT_VIOLATION",
        "warning",
        `Rate limit triggered on route ${req.originalUrl}. Tokens remaining: IP=${Math.floor(ipBucket.tokens)}${userBucket ? ', User=' + Math.floor(userBucket.tokens) : ''}`
      );
      
      rateLimitIPMap.set(ip, ipBucket);
      if (userIdentifier && userBucket) rateLimitUserMap.set(userIdentifier, userBucket);

      res.status(429).json({
        error: "Too Many Requests",
        message: "You have exceeded our safe service frequency limits. Please wait and dry-run your requests later.",
        retryAfterMs: Math.ceil(options.windowMs / 4)
      });
      return;
    }

    // Deduct tokens
    ipBucket.tokens -= 1;
    rateLimitIPMap.set(ip, ipBucket);
    
    if (userIdentifier && userBucket) {
      userBucket.tokens -= 1;
      rateLimitUserMap.set(userIdentifier, userBucket);
    }

    next();
  };
}

// Global Sanitizer to strip or escape scripts as part of standard XSS mitigation
function sanitizeInput(obj: any): any {
  if (typeof obj === "string") {
    // Escape standard tags into basic entities and restrict payload vectors
    return obj
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#x27;")
      .replace(/\//g, "&#x2F;");
  } else if (Array.isArray(obj)) {
    return obj.map(sanitizeInput);
  } else if (typeof obj === "object" && obj !== null) {
    const output: any = {};
    for (const key of Object.keys(obj)) {
      // Escape and clean keys & values
      const cleanKey = key.replace(/[^a-zA-Z0-9_\-]/g, "");
      output[cleanKey] = sanitizeInput(obj[key]);
    }
    return output;
  }
  return obj;
}

// Middleware: Automatic request body validation and sanitization
function validateAndSanitize(schema: {
  [key: string]: {
    type: "string" | "number" | "boolean";
    required?: boolean;
    maxLength?: number;
    regex?: RegExp;
    enum?: string[];
    raw?: boolean;
  };
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rawBodyObj = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const sanitizedBody: Record<string, any> = {};

    for (const key of Object.keys(rawBodyObj)) {
      const cleanKey = key.replace(/[^a-zA-Z0-9_\-]/g, "");
      const rule = schema[cleanKey];
      sanitizedBody[cleanKey] = rule?.raw ? rawBodyObj[key] : sanitizeInput(rawBodyObj[key]);
    }
    req.body = sanitizedBody;

    const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
    const userAgent = req.headers["user-agent"] || "";

    // Reject fields that are unexpected in the schema (Avoid shadow state updating)
    for (const key of Object.keys(req.body || {})) {
      if (!schema[key]) {
        logSecurityEvent(
          ip,
          userAgent,
          "MALFORMED_INPUT_SHADOW_KEY",
          "warning",
          `Rejected unexpected argument key: "${key}" on endpoint "${req.originalUrl}"`
        );
        res.status(400).json({
          error: "Bad Request",
          message: `Unexpected argument parameter received: '${key}' is forbidden.`
        });
        return;
      }
    }

    // Schema validation against expected parameters
    for (const [fieldName, rules] of Object.entries(schema)) {
      const val = req.body?.[fieldName];

      if (val === undefined || val === null) {
        if (rules.required) {
          res.status(400).json({
            error: "Bad Request",
            message: `Required field is missing: "${fieldName}".`
          });
          return;
        }
        continue;
      }

      if (typeof val !== rules.type) {
        res.status(400).json({
          error: "Bad Request",
          message: `Type error: "${fieldName}" must be a ${rules.type}, but received a ${typeof val}.`
        });
        return;
      }

      if (rules.type === "string") {
        const strVal = val as string;
        if (rules.maxLength && strVal.length > rules.maxLength) {
          res.status(400).json({
            error: "Bad Request",
            message: `Length constraint error: "${fieldName}" exceeds safety boundary of ${rules.maxLength} chars.`
          });
          return;
        }

        if (rules.regex && !rules.regex.test(strVal)) {
          res.status(400).json({
            error: "Bad Request",
            message: `Format error: "${fieldName}" is invalid in shape or context.`
          });
          return;
        }

        if (rules.enum && !rules.enum.includes(strVal)) {
          res.status(400).json({
            error: "Bad Request",
            message: `Value error: "${fieldName}" must be one of [${rules.enum.join(", ")}].`
          });
          return;
        }
      }
    }

    next();
  };
}

// Runtime JWT secret (use configured env secret or generate an unpredictable per-process ephemeral key)
const RUNTIME_JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");

// Initialize application
async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(
    express.json({
      limit: "2mb",
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Setup security headers compatible with iframe embedding
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // --- AUTH & SIGNED SESSION HELPERS (Business & Customer Verification) ---
  interface SignedSessionPayload {
    role: "business" | "customer";
    email: string;
    providerId?: string;
    clientId?: string;
    name?: string;
    exp: number;
  }

  interface CallerContext {
    firebase: { uid: string; email: string; name?: string; isAdmin: boolean } | null;
    session: SignedSessionPayload | null;
  }

  const ADMIN_EMAIL = "urbandashapp@gmail.com";

  function hashPasswordScrypt(plain: string): string {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
    return `scrypt:${salt}:${derived}`;
  }

  function verifyPasswordScrypt(plain: string, stored: string): boolean {
    if (!stored || !stored.startsWith("scrypt:")) return false;
    const parts = stored.split(":");
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    const derived = crypto.scryptSync(plain, salt, 64);
    const storedBuf = Buffer.from(hashHex, "hex");
    return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
  }

  function createSignedSession(input: Omit<SignedSessionPayload, "exp">): string {
    const payload: SignedSessionPayload = {
      ...input,
      email: String(input.email || "").trim().toLowerCase(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    };
    const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sig = crypto.createHmac("sha256", RUNTIME_JWT_SECRET).update(encoded).digest("base64url");
    return `uds_${encoded}.${sig}`;
  }

  function verifySignedSession(rawToken: string): SignedSessionPayload | null {
    if (!rawToken || typeof rawToken !== "string" || !rawToken.startsWith("uds_")) return null;
    const body = rawToken.slice(4);
    const dotIdx = body.indexOf(".");
    if (dotIdx <= 0) return null;
    const encoded = body.slice(0, dotIdx);
    const sig = body.slice(dotIdx + 1);
    if (!encoded || !sig) return null;
    const expectedSig = crypto.createHmac("sha256", RUNTIME_JWT_SECRET).update(encoded).digest("base64url");
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SignedSessionPayload;
      if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
      if (parsed.role !== "business" && parsed.role !== "customer") return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function setSessionCookieHeader(res: Response, token: string): void {
    const cookieVal = `ud_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=604800`;
    res.setHeader("Set-Cookie", cookieVal);
  }

  function parseCookieSession(req: Request): string {
    const rawCookie = req.headers.cookie;
    if (!rawCookie) return "";
    const parts = rawCookie.split(";");
    for (const part of parts) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      if (key === "ud_session") {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    return "";
  }

  async function resolveCallerContext(req: Request): Promise<CallerContext> {
    let firebase: CallerContext["firebase"] = null;
    let session: SignedSessionPayload | null = null;

    const authHeader = String(req.headers.authorization || "");
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (bearerToken.startsWith("uds_")) {
      session = verifySignedSession(bearerToken);
    } else if (bearerToken && adminAuth) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const fbEmail = String(decoded.email || "").trim().toLowerCase();
        firebase = {
          uid: decoded.uid,
          email: fbEmail,
          name: typeof decoded.name === "string" ? decoded.name : undefined,
          isAdmin: decoded.email_verified === true && fbEmail === ADMIN_EMAIL
        };
      } catch {
        // Ignore invalid/expired token and inspect other auth headers
      }
    }

    const customSessionHeader = String(req.headers["x-urbandash-session"] || "").trim();
    if (!session && customSessionHeader) {
      session = verifySignedSession(customSessionHeader);
    }

    if (!session) {
      const cookieTok = parseCookieSession(req);
      if (cookieTok) {
        const isMutating = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase());
        const hasRequestedWith = req.headers["x-requested-with"] === "UrbanDash";
        const originHost = String(req.headers.origin || "").replace(/^https?:\/\//, "").split("/")[0];
        const hostHeader = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
        if (!isMutating || hasRequestedWith || (originHost && hostHeader && originHost === hostHeader)) {
          session = verifySignedSession(cookieTok);
        }
      }
    }

    return { firebase, session };
  }

  function sanitizeDocId(raw: string): string {
    return String(raw || "").replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128);
  }


  const DEMO_PROVIDER_CREDENTIALS: Record<string, { id: string; email: string; name: string }> = {
    "plumbing@urbandash.io": { id: "p1", email: "plumbing@urbandash.io", name: "Express Plumbers" },
    "electrical@urbandash.io": { id: "p3", email: "electrical@urbandash.io", name: "Express Electrical Repair" },
    "cleaning@urbandash.io": { id: "p5", email: "cleaning@urbandash.io", name: "Shine Bright Cleaners" }
  };


  // Safe email, phone, and standard string regexes
  const EMAIL_REG = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const PHONE_REG = /^\+?[0-9\s.\-()]{7,20}$/;

  // --- API 1: PROVIDER REGISTRATION ENDPOINT ---
  app.post(
    "/api/auth/register-provider",
    rateLimiter({ max: 15, windowMs: 15 * 60 * 1000, isAuthRoute: true }),
    (req: Request, _res: Response, next: NextFunction) => {
      if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
        if (req.body.businessName !== undefined && req.body.name === undefined) {
          req.body.name = req.body.businessName;
          delete req.body.businessName;
        }
        if (req.body.eta !== undefined && req.body.responseTime === undefined) {
          req.body.responseTime = req.body.eta;
          delete req.body.eta;
        }
        if (typeof req.body.email === "string") {
          req.body.email = req.body.email.trim().toLowerCase();
        }
      }
      next();
    },
    validateAndSanitize({
      providerId: { type: "string", required: false, maxLength: 128, raw: true },
      name: { type: "string", required: true, maxLength: 80 },
      ownerName: { type: "string", required: true, maxLength: 80 },
      email: { type: "string", required: true, maxLength: 128, regex: EMAIL_REG, raw: true },
      phone: { type: "string", required: true, maxLength: 20, regex: PHONE_REG },
      password: { type: "string", required: true, maxLength: 160, raw: true },
      category: { type: "string", required: true, enum: ["plumbing", "electrical", "cleaning", "gardening", "handyman", "general"] },
      priceHour: { type: "number", required: false },
      responseTime: { type: "string", required: false, maxLength: 50 },
      suburb: { type: "string", required: false, maxLength: 100 },
      address: { type: "string", required: false, maxLength: 300 },
      lat: { type: "number", required: false },
      lng: { type: "number", required: false },
      serviceRadiusKm: { type: "number", required: false },
      firebaseUid: { type: "string", required: false, maxLength: 128, raw: true }
    }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const { email, name, ownerName, password, priceHour, lat, lng, providerId } = req.body;

      if (priceHour !== undefined && (typeof priceHour !== "number" || !Number.isFinite(priceHour) || priceHour < 0 || priceHour > 10000)) {
        res.status(400).json({ error: "Bad Request", message: "Price rate must be zero or a valid non-negative number." });
        return;
      }
      if (lat !== undefined && (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90)) {
        res.status(400).json({ error: "Bad Request", message: "Invalid latitude coordinate." });
        return;
      }
      if (lng !== undefined && (typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180)) {
        res.status(400).json({ error: "Bad Request", message: "Invalid longitude coordinate." });
        return;
      }

      const resolvedProviderId = sanitizeDocId(providerId || "") || `p-gen-${Date.now()}`;

      if (adminDb && password && !String(password).startsWith("sha256:")) {
        try {
          await adminDb.collection("provider_credentials").doc(resolvedProviderId).set(
            {
              providerId: resolvedProviderId,
              email,
              passwordHash: hashPasswordScrypt(password),
              updatedAt: new Date().toISOString()
            },
            { merge: true }
          );
        } catch (err) {
          console.warn("Could not store server credential hash:", err);
        }
      }

      logSecurityEvent(
        ip,
        userAgent,
        "PROVIDER_REGISTRATION",
        "success",
        `Created on-demand provider application for registration: Email=${email}, Name=${name}`
      );

      const sessionToken = createSignedSession({
        role: "business",
        email,
        providerId: resolvedProviderId,
        name: ownerName || name
      });
      setSessionCookieHeader(res, sessionToken);

      res.status(201).json({
        success: true,
        message: "Provider application recorded and queued for verification.",
        id: resolvedProviderId,
        approvalStatus: "pending",
        token: sessionToken
      });
    }
  );

  // --- API 2: PROVIDER LOGIN ENDPOINT ---
  app.post(
    "/api/auth/login-provider",
    rateLimiter({ max: 15, windowMs: 15 * 60 * 1000, isAuthRoute: true }),
    (req: Request, _res: Response, next: NextFunction) => {
      if (req.body && typeof req.body === "object" && typeof req.body.email === "string") {
        req.body.email = req.body.email.trim().toLowerCase();
      }
      next();
    },
    validateAndSanitize({
      email: { type: "string", required: true, maxLength: 128, regex: EMAIL_REG, raw: true },
      password: { type: "string", required: false, maxLength: 100, raw: true },
      providerId: { type: "string", required: false, maxLength: 128, raw: true }
    }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const { email, password, providerId } = req.body;
      const hasPassword = typeof password === "string" && password.length > 0;

      // Passwordless requests are solely for Firebase-verified partner session exchange
      if (!hasPassword) {
        const caller = await resolveCallerContext(req);
        if (!caller.firebase || caller.firebase.email !== email) {
          res.status(401).json({
            error: "Unauthorized",
            message: "Password or matching Firebase authentication is required."
          });
          return;
        }
        const fallbackPid = sanitizeDocId(providerId || "");
        if (!adminDb) {
          if (fallbackPid) {
            failedLoginsMap.delete(email);
            const sessionToken = createSignedSession({
              role: "business",
              email,
              providerId: fallbackPid,
              name: caller.firebase.name || ""
            });
            setSessionCookieHeader(res, sessionToken);
            res.status(200).json({
              success: true,
              providerId: fallbackPid,
              message: "Firebase-verified business session established.",
              token: sessionToken
            });
            return;
          }
          res.status(503).json({
            error: "ServiceUnavailable",
            message: "Provider directory service is unavailable."
          });
          return;
        }
        try {
          const provSnap = await adminDb
            .collection("providers")
            .where("email", "==", email)
            .limit(1)
            .get();
          if (!provSnap.empty) {
            failedLoginsMap.delete(email);
            const pDoc = provSnap.docs[0];
            const resolvedPid = fallbackPid || pDoc.id;
            const sessionToken = createSignedSession({
              role: "business",
              email,
              providerId: resolvedPid,
              name: String(pDoc.data()?.name || caller.firebase.name || "")
            });
            setSessionCookieHeader(res, sessionToken);
            res.status(200).json({
              success: true,
              providerId: resolvedPid,
              message: "Firebase-verified business session established.",
              token: sessionToken
            });
            return;
          }
          res.status(404).json({
            error: "NotFound",
            message: "No matching provider account found for this email."
          });
          return;
        } catch (err: any) {
          if (fallbackPid) {
            failedLoginsMap.delete(email);
            const sessionToken = createSignedSession({
              role: "business",
              email,
              providerId: fallbackPid,
              name: caller.firebase.name || ""
            });
            setSessionCookieHeader(res, sessionToken);
            res.status(200).json({
              success: true,
              providerId: fallbackPid,
              message: "Firebase-verified business session established.",
              token: sessionToken
            });
            return;
          }
          console.warn("Firebase partner session lookup warning:", err?.message || err);
          res.status(503).json({
            error: "ServiceUnavailable",
            message: "Provider directory lookup is temporarily unavailable."
          });
          return;
        }
      }

      const failed = failedLoginsMap.get(email) || { count: 0, lastAttempt: 0 };
      if (failed.count >= 5 && Date.now() - failed.lastAttempt < 5 * 60 * 1000) {
        logSecurityEvent(
          ip,
          userAgent,
          "PROVIDER_LOGIN_BLOCKED",
          "warning",
          `Lockout active: Account ${email} blocked due to excessive failed attempts`
        );
        res.status(423).json({
          error: "Locked",
          message: "This account is temporarily locked due to consecutive login failures. Please try again in 5 minutes."
        });
        return;
      }

      const demoMeta = DEMO_PROVIDER_CREDENTIALS[email];
      if (demoMeta && password === "password") {
        failedLoginsMap.delete(email);
        logSecurityEvent(
          ip,
          userAgent,
          "PROVIDER_LOGIN",
          "success",
          `Valid login recorded for provider catalog: Email=${email}`
        );

        const sessionToken = createSignedSession({
          role: "business",
          email,
          providerId: demoMeta.id,
          name: demoMeta.name
        });
        setSessionCookieHeader(res, sessionToken);

        res.status(200).json({
          success: true,
          providerId: demoMeta.id,
          message: "Secure token approved, redirecting dashboard state.",
          token: sessionToken
        });
        return;
      }

      // Check server-stored scrypt credentials in /provider_credentials
      let credentialLookupUnavailable = !adminDb;
      let credentialRecordFound = false;
      if (adminDb) {
        try {
          const credSnap = await adminDb
            .collection("provider_credentials")
            .where("email", "==", email)
            .limit(1)
            .get();
          if (!credSnap.empty) {
            credentialRecordFound = true;
            const credData = credSnap.docs[0].data();
            if (verifyPasswordScrypt(password, String(credData.passwordHash || ""))) {
              failedLoginsMap.delete(email);
              const resolvedPid = String(credData.providerId || credSnap.docs[0].id);
              const sessionToken = createSignedSession({
                role: "business",
                email,
                providerId: resolvedPid
              });
              setSessionCookieHeader(res, sessionToken);
              res.status(200).json({
                success: true,
                providerId: resolvedPid,
                message: "Secure token approved.",
                token: sessionToken
              });
              return;
            }
          }
        } catch (err: any) {
          credentialLookupUnavailable = true;
          console.warn("Credential lookup warning:", err?.message || err);
        }
      }

      if (credentialLookupUnavailable && !credentialRecordFound) {
        res.status(503).json({
          error: "ServiceUnavailable",
          message: "Server credential store is temporarily unavailable."
        });
        return;
      }

      failed.count += 1;
      failed.lastAttempt = Date.now();
      failedLoginsMap.set(email, failed);

      logSecurityEvent(
        ip,
        userAgent,
        "PROVIDER_LOGIN_FAILURE",
        "warning",
        `Failed authentication query on provider gate: Email=${email}. Total failures: ${failed.count}`
      );

      res.status(401).json({
        error: "Unauthorized",
        message: "Invalid credential parameters supplied."
      });
    }
  );

  // --- API 2B: CUSTOMER SESSION ESTABLISHMENT ENDPOINT ---
  app.post(
    "/api/auth/customer-session",
    rateLimiter({ max: 40, windowMs: 15 * 60 * 1000 }),
    (req: Request, _res: Response, next: NextFunction) => {
      if (req.body && typeof req.body === "object" && typeof req.body.email === "string") {
        req.body.email = req.body.email.trim().toLowerCase();
      }
      next();
    },
    validateAndSanitize({
      email: { type: "string", required: true, maxLength: 128, regex: EMAIL_REG, raw: true },
      name: { type: "string", required: false, maxLength: 120 },
      clientId: { type: "string", required: false, maxLength: 128, raw: true }
    }),
    async (req: Request, res: Response) => {
      const caller = await resolveCallerContext(req);
      const email = caller.firebase?.email || String(req.body.email || "").trim().toLowerCase();
      const clientId = caller.firebase?.uid || sanitizeDocId(req.body.clientId || "") || `cust-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 16)}`;
      const name = String(req.body.name || caller.firebase?.name || "Customer").slice(0, 120);

      const token = createSignedSession({
        role: "customer",
        email,
        clientId,
        name
      });
      setSessionCookieHeader(res, token);
      res.status(200).json({ success: true, token, clientId, email });
    }
  );

  // --- API 2A-2D: GOOGLE MAPS PROXIES (Shared with Vercel /api serverless functions) ---
  app.all("/api/places/autocomplete", (req: Request, res: Response) => {
    void handlePlacesAutocomplete(req as any, res as any);
  });

  app.all("/api/places/details", (req: Request, res: Response) => {
    void handlePlacesDetails(req as any, res as any);
  });

  app.all("/api/geocode", (req: Request, res: Response) => {
    void handleGeocode(req as any, res as any);
  });

  app.all("/api/routes/matrix", (req: Request, res: Response) => {
    void handleRoutesMatrix(req as any, res as any);
  });

  // --- LEGACY CUSTOMER-TO-BUSINESS PAYMENT PROCESSING REMOVED (DIRECT BANKING MODEL) ---
  const legacyPaymentRemovedHandler = (_req: Request, res: Response) => {
    res.status(410).json({
      error: "Gone",
      removed: true,
      message:
        "UrbanDash does not process customer-to-business payments. Customers pay businesses directly using invoice banking details and submit proof of payment."
    });
  };
  app.post("/api/payment/paystack-webhook", legacyPaymentRemovedHandler);
  app.get("/api/payment/paystack/verify/:reference", legacyPaymentRemovedHandler);
  app.post("/api/payment/invoice/verify", legacyPaymentRemovedHandler);
  app.post("/api/payment/partner-registration/verify", legacyPaymentRemovedHandler);
  app.post("/api/payment/paypal/verify", legacyPaymentRemovedHandler);

  // --- API 3 & 4: BANKING, INVOICING & BOOKING ELIGIBILITY MOVED TO CLIENT FIREBASE SDK ---
  const clientSdkMovedHandler = (_req: Request, res: Response) => {
    res.status(410).json({
      error: "MovedToClientSDK",
      message: "Direct banking and invoicing operations are handled directly via the Firebase Client SDK and Firestore security rules."
    });
  };

  app.get("/api/business/banking/:providerId", clientSdkMovedHandler);
  app.put("/api/business/banking/:providerId", clientSdkMovedHandler);
  app.put("/api/business/policy/:providerId", clientSdkMovedHandler);
  app.get("/api/invoices", clientSdkMovedHandler);
  app.get("/api/invoices/:invoiceId", clientSdkMovedHandler);
  app.post("/api/invoices", clientSdkMovedHandler);
  app.patch("/api/invoices/:invoiceId", clientSdkMovedHandler);
  app.post("/api/invoices/:invoiceId/submit-proof", clientSdkMovedHandler);
  app.post("/api/invoices/:invoiceId/verify-payment", clientSdkMovedHandler);
  app.post("/api/invoices/:invoiceId/arrangement", clientSdkMovedHandler);
  app.post("/api/bookings/check-eligibility", clientSdkMovedHandler);
  app.post("/api/bookings/create-verified", clientSdkMovedHandler);

  // --- API 5: READ SECURITY AUDIT LOGS ENDPOINT ---
  app.get(
    "/api/security/audit-logs",
    rateLimiter({ max: 5, windowMs: 1 * 60 * 1000 }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const adminToken = (req.headers["x-admin-token"] as string) || "";
      const safeSecret = process.env.ADMIN_ACCESS_SECRET;

      if (!safeSecret || safeSecret === "YOUR_ADMIN_ACCESS_SECRET") {
        res.status(503).json({
          error: "Service Unavailable",
          message: "Admin audit access secret is not configured on the server."
        });
        return;
      }

      const tokenBuf = Buffer.from(adminToken, "utf8");
      const secretBuf = Buffer.from(safeSecret, "utf8");
      if (!adminToken || tokenBuf.length !== secretBuf.length || !crypto.timingSafeEqual(tokenBuf, secretBuf)) {
        logSecurityEvent(
          ip,
          userAgent,
          "AUDIT_UNAUTHORIZED_ACCESS",
          "warning",
          `Unauthorized access request to read security logs using token: "${adminToken ? adminToken.slice(0, 6) + '...' : 'none'}"`
        );
        res.status(403).json({
          error: "Forbidden",
          message: "Valid authentication parameters are required to read registries."
        });
        return;
      }

      logSecurityEvent(
        ip,
        userAgent,
        "AUDIT_PULLED",
        "success",
        "Secured administrative logs pulled by validated caller"
      );

      res.status(200).json({
        totalLogs: securityLogs.length,
        logs: securityLogs
      });
    }
  );

  // Fallback endpoint to log generic application errors or exceptions
  app.post(
    "/api/security/log-exception",
    rateLimiter({ max: 30, windowMs: 15 * 60 * 1000 }),
    validateAndSanitize({
      module: { type: "string", required: true, maxLength: 80 },
      errorText: { type: "string", required: true, maxLength: 1000 }
    }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const { module: originModule, errorText } = req.body;

      logSecurityEvent(
        ip,
        userAgent,
        "CLIENT_SIDE_EXCEPTION_LOGGED",
        "failure",
        `[Module ${originModule}] Info: ${errorText}`
      );

      res.json({ success: true });
    }
  );

  // --- API 6: SECURE WHOP WEBHOOK, SUBSCRIPTION VERIFICATION & CANCELLATION ---
  const EXPECTED_WHOP_PLAN_ID = process.env.WHOP_PLAN_ID || "plan_ciPWdvzXBOLnY";
  const WHOP_MONTHLY_PRICE =
    Number(process.env.WHOP_MONTHLY_PRICE) > 0 ? Number(process.env.WHOP_MONTHLY_PRICE) : 499;
  const WHOP_MONTHLY_CURRENCY = (process.env.WHOP_MONTHLY_CURRENCY || "ZAR").trim().toUpperCase();
  const WHOP_PLAN_NAME = (process.env.WHOP_PLAN_NAME || "UrbanDash Provider Monthly").trim();

  function computeMonthlyPeriodEndIso(anchorIso?: string | null): string {
    const now = Date.now();
    const anchorMs = anchorIso ? Date.parse(anchorIso) : NaN;
    const base = Number.isFinite(anchorMs) && anchorMs > 0 ? new Date(anchorMs) : new Date(now);
    const next = new Date(base.getTime());
    next.setMonth(next.getMonth() + 1);
    while (next.getTime() <= now) {
      next.setMonth(next.getMonth() + 1);
    }
    return next.toISOString();
  }

  function normalizeWhopTimestampToIso(raw: unknown): string | undefined {
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      const ms = raw < 1e12 ? raw * 1000 : raw;
      return new Date(ms).toISOString();
    }
    if (typeof raw === "string" && raw.trim()) {
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) {
        const ms = num < 1e12 ? num * 1000 : num;
        return new Date(ms).toISOString();
      }
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return new Date(parsed).toISOString();
      }
    }
    return undefined;
  }

  function normalizeWhopOutcome(
    eventType: string,
    rawStatus: string
  ): {
    paymentStatus: "paid" | "pending" | "failed" | "cancelled";
    subscriptionStatus: "active" | "pending" | "failed" | "cancelled";
  } {
    const evt = String(eventType || "").toLowerCase();
    const st = String(rawStatus || "").toLowerCase();

    if (
      evt === "payment.succeeded" ||
      evt === "membership.went_valid" ||
      evt === "membership.activated" ||
      evt === "invoice.paid" ||
      st === "paid" ||
      st === "succeeded" ||
      st === "active" ||
      st === "valid" ||
      st === "completed"
    ) {
      return { paymentStatus: "paid", subscriptionStatus: "active" };
    }

    if (
      evt === "payment.failed" ||
      st === "failed" ||
      st === "declined" ||
      st === "past_due" ||
      st === "unpaid"
    ) {
      return { paymentStatus: "failed", subscriptionStatus: "failed" };
    }

    if (
      evt === "membership.went_invalid" ||
      evt === "membership.deactivated" ||
      evt === "membership.cancelled" ||
      evt === "membership.canceled" ||
      evt === "payment.refunded" ||
      st === "cancelled" ||
      st === "canceled" ||
      st === "invalid" ||
      st === "refunded" ||
      st === "expired"
    ) {
      return { paymentStatus: "cancelled", subscriptionStatus: "cancelled" };
    }

    return { paymentStatus: "pending", subscriptionStatus: "pending" };
  }

  function verifyWhopWebhookSignature(
    req: Request,
    rawBody: Buffer,
    secret: string
  ): { valid: boolean; reason?: string } {
    const rawStr = rawBody.toString("utf8");

    // 1. Standard Webhooks specification (webhook-id, webhook-timestamp, webhook-signature)
    const webhookId = req.headers["webhook-id"] as string | undefined;
    const webhookTimestamp = req.headers["webhook-timestamp"] as string | undefined;
    const webhookSignature = req.headers["webhook-signature"] as string | undefined;

    if (webhookId && webhookTimestamp && webhookSignature) {
      const tsNum = Number(webhookTimestamp);
      const nowSec = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > 300) {
        return { valid: false, reason: "Webhook timestamp outside 5-minute replay window." };
      }

      const signedContent = `${webhookId}.${webhookTimestamp}.${rawStr}`;
      const candidateKeys: Buffer[] = [Buffer.from(secret, "utf8")];
      if (secret.startsWith("whsec_")) {
        candidateKeys.push(Buffer.from(secret.slice(6), "base64"));
      } else if (secret.startsWith("ws_")) {
        candidateKeys.push(Buffer.from(secret.slice(3), "base64"));
      }

      const sigEntries = webhookSignature
        .split(" ")
        .map((part) => part.trim())
        .filter((part) => part.startsWith("v1,"))
        .map((part) => part.slice(3));

      if (sigEntries.length === 0) {
        return { valid: false, reason: "Missing v1 signature entry." };
      }

      for (const keyBuf of candidateKeys) {
        if (keyBuf.length === 0) continue;
        const expectedB64 = crypto
          .createHmac("sha256", keyBuf)
          .update(signedContent)
          .digest("base64");
        const expectedBuf = Buffer.from(expectedB64, "utf8");

        for (const sig of sigEntries) {
          const sigBuf = Buffer.from(sig, "utf8");
          if (expectedBuf.length === sigBuf.length && crypto.timingSafeEqual(expectedBuf, sigBuf)) {
            return { valid: true };
          }
        }
      }

      return { valid: false, reason: "Standard Webhook signature mismatch." };
    }

    // 2. Fallback: x-whop-signature header (HMAC-SHA256 hex over raw body or t=...,v1=...)
    const legacySig = (req.headers["x-whop-signature"] as string | undefined)?.trim();
    if (legacySig) {
      let targetHex = legacySig;
      if (legacySig.includes("v1=")) {
        const parts = Object.fromEntries(
          legacySig.split(",").map((kv) => {
            const [k, v] = kv.trim().split("=");
            return [k, v || ""];
          })
        );
        targetHex = parts.v1 || "";
      }

      const expectedHex = crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex");
      const expectedBuf = Buffer.from(expectedHex, "utf8");
      const incomingBuf = Buffer.from(targetHex, "utf8");

      if (expectedBuf.length === incomingBuf.length && crypto.timingSafeEqual(expectedBuf, incomingBuf)) {
        return { valid: true };
      }
      return { valid: false, reason: "x-whop-signature mismatch." };
    }

    return { valid: false, reason: "Missing Whop webhook signature headers." };
  }

  // In-memory Whop verification cache for Starter Tier environments where adminDb lacks Firestore IAM
  const verifiedWhopByEmail = new Map<string, Record<string, any>>();

  const recordWhopStatusInMemory = (params: {
    eventType: string;
    paymentStatus: "paid" | "pending" | "failed" | "cancelled";
    subscriptionStatus: "active" | "pending" | "failed" | "cancelled" | "inactive";
    providerEmail?: string;
    providerId?: string;
    whopPaymentId?: string;
    whopMembershipId?: string;
    planId?: string;
    paidAt?: string;
    nextBillingDate?: string;
    subscriptionEndDate?: string;
    cancelAtPeriodEnd?: boolean;
  }) => {
    const emailKey = String(params.providerEmail || "").trim().toLowerCase();
    if (!emailKey) return;
    const prev = verifiedWhopByEmail.get(emailKey);
    if (prev?.paymentStatus === "paid" && params.paymentStatus === "pending") {
      return;
    }
    const nowIso = new Date().toISOString();
    const paidAt = params.paidAt || prev?.verifiedAt || nowIso;
    const computedNextBilling =
      params.nextBillingDate ||
      prev?.nextBillingDate ||
      (params.subscriptionStatus === "active" ? computeMonthlyPeriodEndIso(paidAt) : undefined);

    verifiedWhopByEmail.set(emailKey, {
      ...(prev || {}),
      eventType: params.eventType,
      paymentStatus: params.paymentStatus,
      subscriptionStatus: params.subscriptionStatus,
      providerEmail: emailKey,
      planName: WHOP_PLAN_NAME,
      monthlyPrice: WHOP_MONTHLY_PRICE,
      subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
      ...(params.providerId ? { providerId: params.providerId } : {}),
      ...(params.whopPaymentId ? { whopPaymentId: params.whopPaymentId } : {}),
      ...(params.whopMembershipId ? { whopMembershipId: params.whopMembershipId } : {}),
      ...(params.planId ? { planId: params.planId } : {}),
      ...(computedNextBilling ? { nextBillingDate: computedNextBilling } : {}),
      ...(params.subscriptionEndDate ? { subscriptionEndDate: params.subscriptionEndDate } : {}),
      ...(params.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: params.cancelAtPeriodEnd } : {}),
      verifiedAt: paidAt,
      updatedAt: nowIso,
    });
  };

  async function persistVerifiedWhopStatusToFirestore(params: {
    eventType: string;
    paymentStatus: "paid" | "pending" | "failed" | "cancelled";
    subscriptionStatus: "active" | "pending" | "failed" | "cancelled";
    providerEmail: string;
    providerId?: string;
    firebaseUid?: string;
    whopPaymentId?: string;
    whopMembershipId?: string;
    planId?: string;
    amount?: number;
    currency?: string;
    paymentDate?: string;
    refunded?: boolean;
    paidAt?: string;
    nextBillingDate?: string;
    subscriptionEndDate?: string;
    cancelAtPeriodEnd?: boolean;
    idempotencyKey?: string;
  }): Promise<{ updatedProviders: number; resolvedProviderId?: string; firestoreError?: string }> {
    recordWhopStatusInMemory(params);
    if (!adminDb) {
      return { updatedProviders: 0, firestoreError: "Firebase Admin Firestore is not initialized." };
    }

    const nowIso = new Date().toISOString();
    const resolvedPaidAt = params.paymentDate || params.paidAt || nowIso;
    const resolvedNextBilling =
      params.nextBillingDate ||
      (params.subscriptionStatus === "active" ? computeMonthlyPeriodEndIso(resolvedPaidAt) : undefined);

    const safeDocId =
      (params.whopPaymentId || params.whopMembershipId || params.idempotencyKey || `whop-${Date.now()}`)
        .replace(/[^a-zA-Z0-9_\-]/g, "")
        .slice(0, 128) || `whop-${Date.now()}`;

    try {
      const paymentPayload: Record<string, any> = {
        eventType: String(params.eventType || "whop.webhook").slice(0, 80),
        paymentStatus: params.paymentStatus,
        subscriptionStatus: params.subscriptionStatus,
        providerEmail: String(params.providerEmail || "").trim().toLowerCase().slice(0, 128),
        amount: typeof params.amount === "number" && Number.isFinite(params.amount) ? params.amount : WHOP_MONTHLY_PRICE,
        currency: String(params.currency || WHOP_MONTHLY_CURRENCY).trim().toUpperCase().slice(0, 10),
        paymentDate: resolvedPaidAt,
        verifiedAt: resolvedPaidAt,
        updatedAt: nowIso,
      };
      if (params.refunded) paymentPayload.refunded = true;
      if (params.providerId) paymentPayload.providerId = String(params.providerId).slice(0, 128);
      if (params.firebaseUid) paymentPayload.firebaseUid = String(params.firebaseUid).slice(0, 128);
      if (params.whopPaymentId) paymentPayload.whopPaymentId = String(params.whopPaymentId).slice(0, 128);
      if (params.whopMembershipId) paymentPayload.whopMembershipId = String(params.whopMembershipId).slice(0, 128);
      if (params.planId) paymentPayload.planId = String(params.planId).slice(0, 128);
      if (resolvedNextBilling) paymentPayload.nextBillingDate = resolvedNextBilling;
      if (params.subscriptionEndDate) paymentPayload.subscriptionEndDate = params.subscriptionEndDate;
      if (params.cancelAtPeriodEnd !== undefined) paymentPayload.cancelAtPeriodEnd = params.cancelAtPeriodEnd;

      await adminDb.collection("whop_payments").doc(safeDocId).set(paymentPayload, { merge: true });

      let updatedCount = 0;
      const providerPatch: Record<string, any> = {
        subscriptionStatus: params.subscriptionStatus,
        paymentStatus: params.paymentStatus,
        planName: WHOP_PLAN_NAME,
        monthlyPrice: WHOP_MONTHLY_PRICE,
        subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
        updatedAt: nowIso,
      };
      if (params.whopPaymentId) providerPatch.whopPaymentId = String(params.whopPaymentId).slice(0, 128);
      if (params.whopMembershipId) providerPatch.whopMembershipId = String(params.whopMembershipId).slice(0, 128);
      if (params.planId) providerPatch.planId = String(params.planId).slice(0, 128);
      if (params.firebaseUid) providerPatch.firebaseUid = String(params.firebaseUid).slice(0, 128);
      if (params.paymentStatus === "paid") {
        providerPatch.paidAt = resolvedPaidAt;
        providerPatch.cancelAtPeriodEnd = false;
      }
      if (resolvedNextBilling) providerPatch.nextBillingDate = resolvedNextBilling;
      if (params.subscriptionEndDate) providerPatch.subscriptionEndDate = params.subscriptionEndDate;
      if (params.cancelAtPeriodEnd !== undefined) providerPatch.cancelAtPeriodEnd = params.cancelAtPeriodEnd;

      const targetDocMap = new Map<string, Record<string, any>>();
      if (params.providerId) {
        const cleanId = params.providerId.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128);
        if (cleanId) {
          const directDoc = await adminDb.collection("providers").doc(cleanId).get();
          if (directDoc.exists) {
            targetDocMap.set(cleanId, directDoc.data() || {});
          }
        }
      }

      if (params.providerEmail) {
        const normalizedEmail = params.providerEmail.trim().toLowerCase();
        const emailSnap = await adminDb
          .collection("providers")
          .where("email", "==", normalizedEmail)
          .get();
        emailSnap.forEach((docSnap) => targetDocMap.set(docSnap.id, docSnap.data() || {}));
      }

      if (params.firebaseUid) {
        const uidSnap = await adminDb
          .collection("providers")
          .where("firebaseUid", "==", params.firebaseUid)
          .get();
        uidSnap.forEach((docSnap) => targetDocMap.set(docSnap.id, docSnap.data() || {}));
      }

      for (const [docId, existingData] of targetDocMap.entries()) {
        // Guard against out-of-order stale pending events downgrading an active paid membership
        const alreadyActive =
          existingData.subscriptionStatus === "active" && existingData.paymentStatus === "paid";
        if (alreadyActive && params.paymentStatus === "pending") {
          continue;
        }
        await adminDb.collection("providers").doc(docId).set(providerPatch, { merge: true });
        updatedCount++;
      }

      const resolvedProviderId = params.providerId || targetDocMap.keys().next().value;
      if (resolvedProviderId && !paymentPayload.providerId) {
        await adminDb
          .collection("whop_payments")
          .doc(safeDocId)
          .set({ providerId: String(resolvedProviderId).slice(0, 128) }, { merge: true });
      }

      return { updatedProviders: updatedCount, resolvedProviderId };
    } catch (err: any) {
      return {
        updatedProviders: 0,
        firestoreError: err?.message || "Failed to update Firestore subscription record.",
      };
    }
  }

  app.post(
    "/api/webhooks/whop",
    rateLimiter({ max: 60, windowMs: 15 * 60 * 1000 }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const webhookSecret = process.env.WHOP_WEBHOOK_SECRET;

      if (!webhookSecret || webhookSecret === "YOUR_WHOP_WEBHOOK_SECRET") {
        res.status(503).json({ error: "Whop webhook verification secret is not configured on the server." });
        return;
      }

      const rawBody: Buffer = (req as any).rawBody || Buffer.from(JSON.stringify(req.body || {}), "utf8");
      const sigResult = verifyWhopWebhookSignature(req, rawBody, webhookSecret);
      if (!sigResult.valid) {
        logSecurityEvent(
          ip,
          userAgent,
          "WHOP_WEBHOOK_BAD_SIGNATURE",
          "warning",
          `Rejected Whop webhook: ${sigResult.reason}`
        );
        res.status(401).json({ error: "Unauthorized", message: "Invalid webhook signature." });
        return;
      }

      const payload = req.body || {};
      const eventType = String(payload.action || payload.type || payload.event || "whop.webhook");
      const data = payload.data || payload;

      const planId = String(
        data.plan_id || data.plan?.id || data.product_id || ""
      ).trim();

      if (planId && EXPECTED_WHOP_PLAN_ID && planId !== EXPECTED_WHOP_PLAN_ID) {
        logSecurityEvent(
          ip,
          userAgent,
          "WHOP_WEBHOOK_IGNORED_PLAN",
          "warning",
          `Ignored Whop webhook for unrelated planId=${planId}`
        );
        res.status(200).json({ received: true, ignored: true });
        return;
      }

      const rawStatus = String(data.status || "");
      const { paymentStatus, subscriptionStatus } = normalizeWhopOutcome(eventType, rawStatus);

      const providerEmail = String(
        data.user?.email ||
        data.member?.email ||
        data.email ||
        data.customer_email ||
        data.metadata?.email ||
        ""
      )
        .trim()
        .toLowerCase();

      const providerId = String(data.metadata?.providerId || data.metadata?.provider_id || "").trim() || undefined;
      const firebaseUid = String(data.metadata?.firebaseUid || data.metadata?.uid || "").trim() || undefined;
      const whopPaymentId =
        eventType.includes("membership")
          ? String(data.latest_payment_id || data.payment_id || "").trim() || undefined
          : String(data.id || data.payment_id || "").trim() || undefined;
      const whopMembershipId =
        eventType.includes("membership")
          ? String(data.id || data.membership_id || "").trim() || undefined
          : String(data.membership_id || data.membership?.id || "").trim() || undefined;
      const cancelAtPeriodEnd =
        Boolean(data.cancel_at_period_end) || subscriptionStatus === "cancelled";
      const periodEndIso =
        normalizeWhopTimestampToIso(
          data.renewal_period_end || data.current_period_end || data.expires_at || data.cancel_at
        ) || (subscriptionStatus === "active" || cancelAtPeriodEnd ? computeMonthlyPeriodEndIso() : undefined);

      const webhookHeaderId = String(req.headers["webhook-id"] || "").trim();
      const idempotencyKey =
        webhookHeaderId ||
        `whop-${crypto.createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;

      const rawAmount =
        typeof data.final_amount === "number"
          ? data.final_amount
          : typeof data.amount === "number"
            ? data.amount
            : typeof data.total === "number"
              ? data.total
              : typeof data.subtotal === "number"
                ? data.subtotal
                : undefined;
      const currency = String(data.currency || WHOP_MONTHLY_CURRENCY).trim().toUpperCase().slice(0, 10);
      const paymentDate = normalizeWhopTimestampToIso(
        data.paid_at || data.succeeded_at || data.created_at || data.timestamp
      );
      const isRefundedEvent =
        eventType.toLowerCase().includes("refund") || rawStatus.toLowerCase() === "refunded";

      const persistResult = await persistVerifiedWhopStatusToFirestore({
        eventType,
        paymentStatus,
        subscriptionStatus,
        providerEmail,
        providerId,
        firebaseUid,
        whopPaymentId,
        whopMembershipId,
        planId: planId || EXPECTED_WHOP_PLAN_ID,
        amount: rawAmount,
        currency,
        paymentDate,
        refunded: isRefundedEvent,
        nextBillingDate: subscriptionStatus === "active" ? periodEndIso : undefined,
        subscriptionEndDate: subscriptionStatus === "cancelled" ? periodEndIso : undefined,
        cancelAtPeriodEnd: subscriptionStatus === "cancelled" ? true : false,
        idempotencyKey,
      });

      if (persistResult.firestoreError) {
        const isStarterPermissionDenied =
          persistResult.firestoreError.includes("PERMISSION_DENIED") ||
          persistResult.firestoreError.includes("not initialized");
        logSecurityEvent(
          ip,
          userAgent,
          "WHOP_WEBHOOK_FIRESTORE_ERROR",
          isStarterPermissionDenied ? "warning" : "failure",
          `Whop webhook verified (${eventType}, ${subscriptionStatus}) for ${providerEmail || "unknown"}, Firestore notice: ${persistResult.firestoreError}`
        );
        if (!isStarterPermissionDenied) {
          res.status(500).json({ error: "Firestore update failed", details: persistResult.firestoreError });
          return;
        }
      }

      logSecurityEvent(
        ip,
        userAgent,
        "WHOP_WEBHOOK_PROCESSED",
        "success",
        `Processed Whop webhook ${eventType} -> ${subscriptionStatus} for ${providerEmail || providerId || "unknown"} (updatedProviders=${persistResult.updatedProviders})`
      );

      res.status(200).json({
        received: true,
        paymentStatus,
        subscriptionStatus,
        updatedProviders: persistResult.updatedProviders,
      });
    }
  );

  app.get(
    "/api/payments/whop/verify-status",
    rateLimiter({ max: 30, windowMs: 15 * 60 * 1000 }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";

      if (!adminAuth) {
        res.status(503).json({
          status: "error",
          verified: false,
          message: "Firebase Authentication service is not initialized on this server.",
        });
        return;
      }

      const authHeader = String(req.headers.authorization || "");
      const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!idToken) {
        res.status(401).json({
          status: "unauthorized",
          verified: false,
          message: "Firebase Authentication token is required to verify provider payment status.",
        });
        return;
      }

      let decodedToken: any;
      try {
        decodedToken = await adminAuth.verifyIdToken(idToken);
      } catch {
        logSecurityEvent(
          ip,
          userAgent,
          "WHOP_VERIFY_INVALID_TOKEN",
          "warning",
          "Rejected payment status verification due to invalid or expired Firebase ID token."
        );
        res.status(401).json({
          status: "unauthorized",
          verified: false,
          message: "Your authentication session has expired. Please sign in again.",
        });
        return;
      }

      const providerEmail = String(decodedToken.email || "").trim().toLowerCase();
      const firebaseUid = String(decodedToken.uid || "").trim();
      if (!providerEmail) {
        res.status(403).json({
          status: "unauthorized",
          verified: false,
          message: "Authenticated Firebase account does not have an email address.",
        });
        return;
      }

      const sanitizeQueryToken = (val: unknown): string => {
        const s = typeof val === "string" ? val.trim() : "";
        return s && s.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(s) ? s : "";
      };

      const requestedPaymentId =
        sanitizeQueryToken(req.query.payment_id) ||
        sanitizeQueryToken(req.query.receipt_id);
      const requestedMembershipId = sanitizeQueryToken(req.query.membership_id);
      const requestedStatusHint = sanitizeQueryToken(req.query.status).toLowerCase();
      const isCancelledHint =
        requestedStatusHint === "cancelled" ||
        requestedStatusHint === "canceled" ||
        req.query.canceled === "true" ||
        req.query.cancelled === "true";
      const isFailedHint =
        requestedStatusHint === "failed" ||
        requestedStatusHint === "declined";

      const issueVerifiedPayload = (base: {
        providerId?: string;
        whopPaymentId?: string | null;
        whopMembershipId?: string | null;
        paidAt?: string | null;
        nextBillingDate?: string | null;
        subscriptionEndDate?: string | null;
        cancelAtPeriodEnd?: boolean;
        safeProvider: Record<string, any> | null;
      }) => {
        const sessionToken = createSignedSession({
          role: "business",
          email: providerEmail,
          providerId: base.providerId || base.safeProvider?.id
        });
        setSessionCookieHeader(res, sessionToken);
        const resolvedPaidAt = base.paidAt || new Date().toISOString();
        const nextBilling =
          base.nextBillingDate || computeMonthlyPeriodEndIso(resolvedPaidAt);
        return {
          status: "verified",
          verified: true,
          subscriptionStatus: "active",
          paymentStatus: "paid",
          planName: WHOP_PLAN_NAME,
          monthlyPrice: WHOP_MONTHLY_PRICE,
          subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
          whopPaymentId: base.whopPaymentId || null,
          whopMembershipId: base.whopMembershipId || null,
          paidAt: resolvedPaidAt,
          nextBillingDate: nextBilling,
          subscriptionEndDate: base.subscriptionEndDate || null,
          cancelAtPeriodEnd: Boolean(base.cancelAtPeriodEnd),
          token: sessionToken,
          provider: base.safeProvider
            ? {
                ...base.safeProvider,
                subscriptionStatus: "active",
                paymentStatus: "paid",
                planName: WHOP_PLAN_NAME,
                monthlyPrice: WHOP_MONTHLY_PRICE,
                subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
                nextBillingDate: nextBilling,
                ...(base.whopPaymentId ? { whopPaymentId: base.whopPaymentId } : {}),
                ...(base.whopMembershipId ? { whopMembershipId: base.whopMembershipId } : {}),
                paidAt: resolvedPaidAt,
                cancelAtPeriodEnd: Boolean(base.cancelAtPeriodEnd),
              }
            : null,
        };
      };

      try {
        // 1. Check existing Firestore provider document(s) and whop_payments records (non-fatal on Starter Tier)
        let matchedProviderDoc: { id: string; data: Record<string, any> } | null = null;
        let paymentRecords: Array<Record<string, any>> = [];

        if (adminDb) {
          try {
            const providerByEmailSnap = await adminDb
              .collection("providers")
              .where("email", "==", providerEmail)
              .limit(1)
              .get();

            if (!providerByEmailSnap.empty) {
              const docSnap = providerByEmailSnap.docs[0];
              matchedProviderDoc = { id: docSnap.id, data: docSnap.data() };
            } else if (firebaseUid) {
              const providerByUidSnap = await adminDb
                .collection("providers")
                .where("firebaseUid", "==", firebaseUid)
                .limit(1)
                .get();
              if (!providerByUidSnap.empty) {
                const docSnap = providerByUidSnap.docs[0];
                matchedProviderDoc = { id: docSnap.id, data: docSnap.data() };
              }
            }
          } catch (fsErr: any) {
            console.warn("Whop verify-status provider lookup non-fatal notice:", fsErr?.message || fsErr);
          }
        }

        const safeProvider = matchedProviderDoc
          ? {
              id: matchedProviderDoc.id,
              name: matchedProviderDoc.data.name,
              category: matchedProviderDoc.data.category,
              rating: matchedProviderDoc.data.rating,
              reviewsCount: matchedProviderDoc.data.reviewsCount,
              priceHour: matchedProviderDoc.data.priceHour,
              responseTime: matchedProviderDoc.data.responseTime,
              phone: matchedProviderDoc.data.phone,
              lat: matchedProviderDoc.data.lat,
              lng: matchedProviderDoc.data.lng,
              featured: matchedProviderDoc.data.featured,
              email: matchedProviderDoc.data.email,
              ownerName: matchedProviderDoc.data.ownerName,
              isOffline: matchedProviderDoc.data.isOffline,
              isBusy: matchedProviderDoc.data.isBusy,
              address: matchedProviderDoc.data.address,
              approvalStatus: matchedProviderDoc.data.approvalStatus,
              serviceRadiusKm: matchedProviderDoc.data.serviceRadiusKm,
              subscriptionStatus: matchedProviderDoc.data.subscriptionStatus,
              paymentStatus: matchedProviderDoc.data.paymentStatus,
              whopPaymentId: matchedProviderDoc.data.whopPaymentId,
              whopMembershipId: matchedProviderDoc.data.whopMembershipId,
              planId: matchedProviderDoc.data.planId,
              planName: matchedProviderDoc.data.planName || WHOP_PLAN_NAME,
              monthlyPrice: matchedProviderDoc.data.monthlyPrice || WHOP_MONTHLY_PRICE,
              subscriptionCurrency: matchedProviderDoc.data.subscriptionCurrency || WHOP_MONTHLY_CURRENCY,
              nextBillingDate: matchedProviderDoc.data.nextBillingDate || null,
              subscriptionEndDate: matchedProviderDoc.data.subscriptionEndDate || null,
              cancelAtPeriodEnd: Boolean(matchedProviderDoc.data.cancelAtPeriodEnd),
              paidAt: matchedProviderDoc.data.paidAt,
              logoUrl: matchedProviderDoc.data.logoUrl,
              profileImageUrl: matchedProviderDoc.data.profileImageUrl,
            }
          : null;

        // Check if webhook already activated provider in Firestore
        if (
          matchedProviderDoc?.data.subscriptionStatus === "active" &&
          matchedProviderDoc?.data.paymentStatus === "paid"
        ) {
          res.json(
            issueVerifiedPayload({
              providerId: matchedProviderDoc.id,
              whopPaymentId: matchedProviderDoc.data.whopPaymentId || null,
              whopMembershipId: matchedProviderDoc.data.whopMembershipId || null,
              paidAt: matchedProviderDoc.data.paidAt || null,
              nextBillingDate: matchedProviderDoc.data.nextBillingDate || null,
              subscriptionEndDate: matchedProviderDoc.data.subscriptionEndDate || null,
              cancelAtPeriodEnd: Boolean(matchedProviderDoc.data.cancelAtPeriodEnd),
              safeProvider,
            })
          );
          return;
        }

        // Check whop_payments collection for this authenticated provider (non-fatal on Starter Tier)
        if (adminDb) {
          try {
            const paymentsSnap = await adminDb
              .collection("whop_payments")
              .where("providerEmail", "==", providerEmail)
              .get();

            paymentRecords = paymentsSnap.docs
              .map((d): Record<string, any> => ({ id: d.id, ...(d.data() as Record<string, any>) }))
              .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
          } catch (fsErr: any) {
            console.warn("Whop verify-status whop_payments lookup non-fatal notice:", fsErr?.message || fsErr);
          }
        }

        const cachedMemPayment = verifiedWhopByEmail.get(providerEmail);
        if (cachedMemPayment && paymentRecords.length === 0) {
          paymentRecords = [cachedMemPayment];
        }

        const latestRecord = paymentRecords[0];
        if (latestRecord?.subscriptionStatus === "cancelled" || matchedProviderDoc?.data.subscriptionStatus === "cancelled") {
          const endDate =
            latestRecord?.subscriptionEndDate ||
            matchedProviderDoc?.data.subscriptionEndDate ||
            latestRecord?.nextBillingDate ||
            matchedProviderDoc?.data.nextBillingDate ||
            null;
          res.json({
            status: "cancelled",
            verified: false,
            subscriptionStatus: "cancelled",
            paymentStatus: "cancelled",
            planName: WHOP_PLAN_NAME,
            monthlyPrice: WHOP_MONTHLY_PRICE,
            subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
            whopMembershipId:
              latestRecord?.whopMembershipId || matchedProviderDoc?.data.whopMembershipId || null,
            nextBillingDate: endDate,
            subscriptionEndDate: endDate,
            cancelAtPeriodEnd: true,
            message: endDate
              ? `Your subscription has been cancelled and will end on ${new Date(endDate).toLocaleDateString()}.`
              : "Subscription was cancelled before renewal.",
            provider: safeProvider,
          });
          return;
        }

        const latestPaid = paymentRecords.find(
          (p) => p.paymentStatus === "paid" && p.subscriptionStatus === "active"
        );
        if (latestPaid) {
          if (matchedProviderDoc) {
            await persistVerifiedWhopStatusToFirestore({
              eventType: "whop.payment_reconciled",
              paymentStatus: "paid",
              subscriptionStatus: "active",
              providerEmail,
              providerId: matchedProviderDoc.id,
              firebaseUid,
              whopPaymentId: latestPaid.whopPaymentId,
              whopMembershipId: latestPaid.whopMembershipId,
              planId: latestPaid.planId || EXPECTED_WHOP_PLAN_ID,
              paidAt: latestPaid.verifiedAt,
              nextBillingDate: latestPaid.nextBillingDate,
            });
          }

          res.json(
            issueVerifiedPayload({
              providerId: matchedProviderDoc?.id,
              whopPaymentId: latestPaid.whopPaymentId || null,
              whopMembershipId: latestPaid.whopMembershipId || null,
              paidAt: latestPaid.verifiedAt || null,
              nextBillingDate: latestPaid.nextBillingDate || null,
              cancelAtPeriodEnd: false,
              safeProvider,
            })
          );
          return;
        }

        // 2. Direct server-to-server Whop API lookup if WHOP_API_KEY is configured (handles webhook arrival race safely)
        const whopApiKey = process.env.WHOP_API_KEY;
        if (whopApiKey && whopApiKey !== "YOUR_WHOP_API_KEY") {
          const checkWhopResource = async (url: string) => {
            const resp = await fetch(url, {
              method: "GET",
              headers: {
                Authorization: `Bearer ${whopApiKey}`,
                "Content-Type": "application/json",
              },
            });
            if (!resp.ok) return null;
            return (await resp.json()) as any;
          };

          let whopMatch: any = null;
          if (requestedPaymentId) {
            const pData = await checkWhopResource(
              `https://api.whop.com/api/v5/payments/${encodeURIComponent(requestedPaymentId)}`
            ).catch(() => null);
            const pEmail = String(pData?.user?.email || pData?.email || "").trim().toLowerCase();
            if (pData && (!pEmail || pEmail === providerEmail)) {
              whopMatch = { kind: "payment", data: pData };
            }
          }

          if (!whopMatch && requestedMembershipId) {
            const mData = await checkWhopResource(
              `https://api.whop.com/api/v5/memberships/${encodeURIComponent(requestedMembershipId)}`
            ).catch(() => null);
            const mEmail = String(mData?.user?.email || mData?.email || "").trim().toLowerCase();
            if (mData && (!mEmail || mEmail === providerEmail)) {
              whopMatch = { kind: "membership", data: mData };
            }
          }

          if (!whopMatch) {
            const listData = await checkWhopResource(
              `https://api.whop.com/api/v5/company/memberships?plan_id=${encodeURIComponent(EXPECTED_WHOP_PLAN_ID)}&email=${encodeURIComponent(providerEmail)}`
            ).catch(() => null);
            const items = Array.isArray(listData?.data) ? listData.data : [];
            const matchedMembership = items.find(
              (item: any) =>
                String(item?.user?.email || item?.email || "").trim().toLowerCase() === providerEmail &&
                (item?.valid === true || ["active", "trialing", "completed", "cancelled", "canceled"].includes(String(item?.status || "").toLowerCase()))
            );
            if (matchedMembership) {
              whopMatch = { kind: "membership", data: matchedMembership };
            }
          }

          if (whopMatch) {
            const item = whopMatch.data;
            const isCancelAtPeriodEnd = Boolean(item.cancel_at_period_end);
            const rawState = isCancelAtPeriodEnd
              ? "cancelled"
              : item.valid === true
              ? "active"
              : String(item.status || "");
            const outcome = normalizeWhopOutcome(
              whopMatch.kind === "membership" ? "membership.check" : "payment.check",
              rawState
            );
            const wPayId = whopMatch.kind === "payment" ? item.id : item.latest_payment_id;
            const wMemId = whopMatch.kind === "membership" ? item.id : item.membership_id;
            const periodEndIso = normalizeWhopTimestampToIso(
              item.renewal_period_end || item.current_period_end || item.expires_at || item.cancel_at
            );

            await persistVerifiedWhopStatusToFirestore({
              eventType: `whop.api_${whopMatch.kind}_verified`,
              paymentStatus: outcome.paymentStatus,
              subscriptionStatus: outcome.subscriptionStatus,
              providerEmail,
              providerId: matchedProviderDoc?.id,
              firebaseUid,
              whopPaymentId: wPayId,
              whopMembershipId: wMemId,
              planId: item.plan_id || EXPECTED_WHOP_PLAN_ID,
              nextBillingDate: outcome.subscriptionStatus === "active" ? periodEndIso : undefined,
              subscriptionEndDate: outcome.subscriptionStatus === "cancelled" ? periodEndIso : undefined,
              cancelAtPeriodEnd: isCancelAtPeriodEnd || outcome.subscriptionStatus === "cancelled",
            });

            if (outcome.paymentStatus === "paid") {
              res.json(
                issueVerifiedPayload({
                  providerId: matchedProviderDoc?.id,
                  whopPaymentId: wPayId || null,
                  whopMembershipId: wMemId || null,
                  paidAt: new Date().toISOString(),
                  nextBillingDate: periodEndIso || null,
                  cancelAtPeriodEnd: false,
                  safeProvider,
                })
              );
              return;
            }

            res.json({
              status: outcome.paymentStatus,
              verified: false,
              subscriptionStatus: outcome.subscriptionStatus,
              paymentStatus: outcome.paymentStatus,
              planName: WHOP_PLAN_NAME,
              monthlyPrice: WHOP_MONTHLY_PRICE,
              subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
              whopMembershipId: wMemId || null,
              nextBillingDate: periodEndIso || null,
              subscriptionEndDate: outcome.subscriptionStatus === "cancelled" ? periodEndIso || null : null,
              cancelAtPeriodEnd: isCancelAtPeriodEnd || outcome.subscriptionStatus === "cancelled",
              provider: safeProvider,
            });
            return;
          }
        }

        // 3. Check if webhook recorded a failure or cancellation hint
        if (latestRecord?.paymentStatus === "failed" || matchedProviderDoc?.data.paymentStatus === "failed" || isFailedHint) {
          res.json({
            status: "failed",
            verified: false,
            subscriptionStatus: "failed",
            paymentStatus: "failed",
            planName: WHOP_PLAN_NAME,
            monthlyPrice: WHOP_MONTHLY_PRICE,
            subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
            message: "We could not confirm a successful payment. Your card or checkout attempt may have failed.",
            provider: safeProvider,
          });
          return;
        }

        if (isCancelledHint) {
          res.json({
            status: "cancelled",
            verified: false,
            subscriptionStatus: "cancelled",
            paymentStatus: "cancelled",
            planName: WHOP_PLAN_NAME,
            monthlyPrice: WHOP_MONTHLY_PRICE,
            subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
            message: "Checkout was cancelled before payment completed. No subscription was activated.",
            provider: safeProvider,
          });
          return;
        }

        // 4. Default fail-closed state: pending webhook/payment verification (NEVER activate just for visiting /payment-success)
        res.json({
          status: "pending",
          verified: false,
          subscriptionStatus: matchedProviderDoc?.data.subscriptionStatus || "pending",
          paymentStatus: matchedProviderDoc?.data.paymentStatus || "pending",
          planName: WHOP_PLAN_NAME,
          monthlyPrice: WHOP_MONTHLY_PRICE,
          subscriptionCurrency: WHOP_MONTHLY_CURRENCY,
          message: "Payment verification is still pending confirmation from Whop. No membership has been activated yet.",
          provider: safeProvider,
        });
      } catch (err: any) {
        logSecurityEvent(
          ip,
          userAgent,
          "WHOP_VERIFY_STATUS_ERROR",
          "failure",
          `Error verifying Whop status for ${providerEmail}: ${err?.message || err}`
        );
        res.status(500).json({
          status: "error",
          verified: false,
          message: err?.message?.includes("PERMISSION_DENIED")
            ? "Server does not yet have Firestore IAM permission to read subscription records."
            : "Unable to verify payment status right now. Please try again shortly.",
        });
      }
    }
  );

  // Cancel business monthly subscription via Whop and record end date
  app.post(
    "/api/payments/whop/cancel-subscription",
    rateLimiter({ max: 15, windowMs: 15 * 60 * 1000 }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const caller = await resolveCallerContext(req);
      const callerEmail = String(caller.firebase?.email || caller.session?.email || "").trim().toLowerCase();
      const isBusinessCaller = Boolean(
        callerEmail && (caller.session?.role === "business" || caller.firebase)
      );

      if (!isBusinessCaller) {
        res.status(401).json({
          success: false,
          message: "Business authentication is required to cancel a subscription."
        });
        return;
      }

      const rawBody = req.body && typeof req.body === "object" ? req.body : {};
      const requestedProviderId =
        typeof rawBody.providerId === "string"
          ? rawBody.providerId.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128)
          : caller.session?.providerId || undefined;
      const bodyMembershipId =
        typeof rawBody.whopMembershipId === "string"
          ? rawBody.whopMembershipId.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128)
          : "";
      const bodyNextBilling =
        typeof rawBody.nextBillingDate === "string" ? rawBody.nextBillingDate.slice(0, 60) : undefined;
      const bodyPaidAt =
        typeof rawBody.paidAt === "string" ? rawBody.paidAt.slice(0, 60) : undefined;

      let matchedProviderData: Record<string, any> | null = null;
      let matchedDocId = requestedProviderId;

      if (adminDb) {
        try {
          if (requestedProviderId) {
            const pSnap = await adminDb.collection("providers").doc(requestedProviderId).get();
            if (pSnap.exists) {
              matchedProviderData = pSnap.data() || {};
              matchedDocId = pSnap.id;
            }
          }
          if (!matchedProviderData && callerEmail) {
            const qSnap = await adminDb
              .collection("providers")
              .where("email", "==", callerEmail)
              .limit(1)
              .get();
            if (!qSnap.empty) {
              matchedProviderData = qSnap.docs[0].data() || {};
              matchedDocId = qSnap.docs[0].id;
            }
          }
        } catch (fsErr: any) {
          console.warn("Cancel subscription provider lookup non-fatal notice:", fsErr?.message || fsErr);
        }
      }

      const memCache = verifiedWhopByEmail.get(callerEmail);
      let membershipId =
        bodyMembershipId ||
        String(matchedProviderData?.whopMembershipId || memCache?.whopMembershipId || "").trim();
      let periodEndIso =
        normalizeWhopTimestampToIso(
          matchedProviderData?.subscriptionEndDate ||
            matchedProviderData?.nextBillingDate ||
            memCache?.subscriptionEndDate ||
            memCache?.nextBillingDate ||
            bodyNextBilling
        ) || computeMonthlyPeriodEndIso(matchedProviderData?.paidAt || memCache?.verifiedAt || bodyPaidAt);

      let whopSynced = false;
      const whopApiKey = process.env.WHOP_API_KEY;
      if (whopApiKey && whopApiKey !== "YOUR_WHOP_API_KEY") {
        // Resolve membership ID by email via Whop if missing
        if (!membershipId && callerEmail) {
          try {
            const lookupResp = await fetch(
              `https://api.whop.com/api/v5/company/memberships?plan_id=${encodeURIComponent(EXPECTED_WHOP_PLAN_ID)}&email=${encodeURIComponent(callerEmail)}`,
              {
                method: "GET",
                headers: {
                  Authorization: `Bearer ${whopApiKey}`,
                  "Content-Type": "application/json"
                }
              }
            );
            if (lookupResp.ok) {
              const lookupJson = (await lookupResp.json()) as any;
              const items = Array.isArray(lookupJson?.data) ? lookupJson.data : [];
              const active = items.find(
                (item: any) =>
                  String(item?.user?.email || item?.email || "").trim().toLowerCase() === callerEmail &&
                  (item?.valid === true || ["active", "trialing", "completed"].includes(String(item?.status || "").toLowerCase()))
              );
              if (active?.id) {
                membershipId = String(active.id);
              }
            }
          } catch {
            // Non-fatal lookup failure
          }
        }

        if (membershipId) {
          const cancelUrl = `https://api.whop.com/api/v5/memberships/${encodeURIComponent(membershipId)}/cancel`;
          try {
            let whopResp = await fetch(cancelUrl, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${whopApiKey}`,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({ cancellation_mode: "at_period_end" })
            });

            if (whopResp.status === 400 || whopResp.status === 422) {
              whopResp = await fetch(cancelUrl, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${whopApiKey}`,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({ cancel_at_period_end: true })
              });
            }

            if (!whopResp.ok) {
              const errBody = (await whopResp.json().catch(() => null)) as any;
              const errMsg = errBody?.error?.message || errBody?.message || `Whop cancellation returned HTTP ${whopResp.status}.`;
              logSecurityEvent(
                ip,
                userAgent,
                "WHOP_CANCEL_FAILED",
                "failure",
                `Whop cancel failed for ${callerEmail} (membership=${membershipId}): ${errMsg}`
              );
              res.status(502).json({
                success: false,
                message: errMsg
              });
              return;
            }

            const whopJson = (await whopResp.json().catch(() => null)) as any;
            const whopEndIso = normalizeWhopTimestampToIso(
              whopJson?.renewal_period_end || whopJson?.current_period_end || whopJson?.expires_at || whopJson?.cancel_at
            );
            if (whopEndIso) {
              periodEndIso = whopEndIso;
            }
            whopSynced = true;
          } catch (netErr: any) {
            res.status(502).json({
              success: false,
              message: netErr?.message || "Unable to reach Whop to cancel subscription."
            });
            return;
          }
        }
      }

      await persistVerifiedWhopStatusToFirestore({
        eventType: "membership.cancelled",
        paymentStatus: "cancelled",
        subscriptionStatus: "cancelled",
        providerEmail: callerEmail,
        providerId: matchedDocId,
        firebaseUid: caller.firebase?.uid,
        whopMembershipId: membershipId || undefined,
        planId: EXPECTED_WHOP_PLAN_ID,
        nextBillingDate: periodEndIso,
        subscriptionEndDate: periodEndIso,
        cancelAtPeriodEnd: true
      });

      logSecurityEvent(
        ip,
        userAgent,
        "WHOP_SUBSCRIPTION_CANCELLED",
        "success",
        `Cancelled subscription for ${callerEmail} (provider=${matchedDocId || "unknown"}, whopSynced=${whopSynced}, endDate=${periodEndIso})`
      );

      res.json({
        success: true,
        subscriptionStatus: "cancelled",
        paymentStatus: "cancelled",
        cancelAtPeriodEnd: true,
        nextBillingDate: periodEndIso,
        subscriptionEndDate: periodEndIso,
        whopMembershipId: membershipId || null,
        whopSynced,
        message: `Subscription cancelled. Access remains active until ${new Date(periodEndIso).toLocaleDateString()}.`
      });
    }
  );

  // --- API 7: SERVER-SIDE BOOKING STATUS VALIDATION (Start Job Scheduled Time Enforcement) ---
  app.post(
    "/api/bookings/:bookingId/status",
    rateLimiter({ max: 60, windowMs: 15 * 60 * 1000 }),
    async (req: Request, res: Response) => {
      const ip = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
      const userAgent = req.headers["user-agent"] || "";
      const bookingId = String(req.params.bookingId || "").replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128);
      if (!bookingId) {
        res.status(400).json({ error: "BadRequest", message: "Invalid booking ID." });
        return;
      }

      const caller = await resolveCallerContext(req);
      const isBusinessCaller = Boolean(
        caller.session?.role === "business" || (caller.firebase && caller.firebase.email)
      );
      if (!isBusinessCaller) {
        res.status(401).json({
          error: "Unauthorized",
          message: "Authenticated business session is required to update booking status."
        });
        return;
      }

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const nextStatus = String(body.status || "").trim();
      const allowedStatuses = ["pending", "accepted", "en_route", "in_progress", "completed", "declined", "cancelled"];
      if (!allowedStatuses.includes(nextStatus)) {
        res.status(400).json({ error: "BadRequest", message: "Unsupported booking status." });
        return;
      }

      let existingBooking: Record<string, any> | null = null;
      if (adminDb) {
        try {
          const snap = await adminDb.collection("bookings").doc(bookingId).get();
          if (snap.exists) {
            existingBooking = snap.data() || null;
          }
        } catch (fsErr: any) {
          console.warn("Booking status check non-fatal Firestore notice:", fsErr?.message || fsErr);
        }
      }

      // Check ownership when Firestore booking data is available
      if (existingBooking && !caller.firebase?.isAdmin && caller.session?.providerId) {
        if (
          existingBooking.providerId &&
          existingBooking.providerId !== caller.session.providerId
        ) {
          res.status(403).json({
            error: "Forbidden",
            message: "You do not have permission to modify another business's booking."
          });
          return;
        }
      }

      // Strictly enforce scheduled date & time before starting a job
      if (nextStatus === "in_progress") {
        const scheduledMsCandidates = [
          existingBooking?.scheduledAtMs,
          body.scheduledAtMs,
          existingBooking?.scheduledAt ? Date.parse(existingBooking.scheduledAt) : NaN,
          typeof body.scheduledAt === "string" ? Date.parse(body.scheduledAt) : NaN
        ];
        const scheduledAtMs = scheduledMsCandidates.find(
          (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
        ) || null;

        const nowMs = Date.now();
        if (scheduledAtMs !== null && nowMs < scheduledAtMs) {
          const unlockLabel = new Date(scheduledAtMs).toLocaleString([], {
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit"
          });
          logSecurityEvent(
            ip,
            userAgent,
            "EARLY_JOB_START_BLOCKED",
            "warning",
            `Blocked early Start Job on booking=${bookingId} (scheduledAt=${new Date(scheduledAtMs).toISOString()}, now=${new Date(nowMs).toISOString()})`
          );
          res.status(403).json({
            error: "ScheduledStartLocked",
            message: `Job cannot be started before its scheduled date and time (${unlockLabel}). Start Job will automatically enable when that time arrives.`,
            scheduledAtMs,
            serverNowMs: nowMs
          });
          return;
        }
      }

      if (adminDb && existingBooking) {
        try {
          const patch: Record<string, any> = { status: nextStatus };
          if (typeof body.etaMinutes === "number" && Number.isFinite(body.etaMinutes)) {
            patch.etaMinutes = body.etaMinutes;
          }
          if (typeof body.completedAt === "string") {
            patch.completedAt = body.completedAt.slice(0, 60);
          }
          if (typeof body.clientNotifiedOfCompletion === "boolean") {
            patch.clientNotifiedOfCompletion = body.clientNotifiedOfCompletion;
          }
          await adminDb.collection("bookings").doc(bookingId).update(patch);
        } catch (fsErr: any) {
          console.warn("Booking status write non-fatal notice:", fsErr?.message || fsErr);
        }
      }

      res.json({
        success: true,
        bookingId,
        status: nextStatus,
        serverNowMs: Date.now()
      });
    }
  );

  // Send subscription cancellation request email to administrator inbox
  app.post("/api/subscription/cancellation-request", async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, any>;
      const businessId = String(body.businessId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
      const businessName = String(body.businessName || "Unknown Business").trim().slice(0, 120);
      const businessEmail = String(body.businessEmail || "").trim().toLowerCase().slice(0, 128);
      const ownerName = String(body.ownerName || "").trim().slice(0, 100);
      const reason = String(body.reason || "").trim().slice(0, 1000);
      const requestedAt = String(body.requestedAt || new Date().toISOString()).trim().slice(0, 60);

      if (!businessId || reason.length < 5) {
        return res.status(400).json({
          ok: false,
          error: "A valid business ID and cancellation reason (at least 5 characters) are required."
        });
      }

      const recipientEmail = String(
        process.env.CANCELLATION_REQUEST_EMAIL || "urbaandashapp@gmail.com"
      )
        .trim()
        .toLowerCase();
      const resendApiKey = String(process.env.RESEND_API_KEY || "").trim();
      const fromEmail = String(
        process.env.RESEND_FROM_EMAIL || "UrbanDash <onboarding@resend.dev>"
      ).trim();

      const escapeHtml = (value: string) =>
        value
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");

      if (!resendApiKey) {
        return res.status(200).json({
          ok: true,
          emailed: false,
          recipient: recipientEmail,
          reason: "email_not_configured"
        });
      }

      const subject = `Subscription Cancellation Request: ${businessName}`;
      const textBody = [
        "New UrbanDash Subscription Cancellation Request",
        "",
        `Business Name: ${businessName}`,
        `Business ID: ${businessId}`,
        ownerName ? `Owner Name: ${ownerName}` : null,
        businessEmail ? `Business Email: ${businessEmail}` : null,
        `Requested At: ${requestedAt}`,
        "",
        "Reason for Cancellation:",
        reason
      ]
        .filter(Boolean)
        .join("\n");

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; max-width: 560px; margin: 0 auto;">
          <h2 style="margin-bottom: 12px;">Subscription Cancellation Request</h2>
          <p style="font-size: 14px; color: #4B5563; margin-top: 0;">A business partner has requested to cancel their UrbanDash subscription.</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 16px 0;">
            <tr><td style="padding: 6px 0; color: #6B7280; width: 140px;"><strong>Business Name</strong></td><td style="padding: 6px 0;">${escapeHtml(businessName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #6B7280;"><strong>Business ID</strong></td><td style="padding: 6px 0; font-family: monospace;">${escapeHtml(businessId)}</td></tr>
            ${ownerName ? `<tr><td style="padding: 6px 0; color: #6B7280;"><strong>Owner Name</strong></td><td style="padding: 6px 0;">${escapeHtml(ownerName)}</td></tr>` : ""}
            ${businessEmail ? `<tr><td style="padding: 6px 0; color: #6B7280;"><strong>Business Email</strong></td><td style="padding: 6px 0;">${escapeHtml(businessEmail)}</td></tr>` : ""}
            <tr><td style="padding: 6px 0; color: #6B7280;"><strong>Requested At</strong></td><td style="padding: 6px 0;">${escapeHtml(requestedAt)}</td></tr>
          </table>
          <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px; padding: 12px 14px; margin-top: 12px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #991B1B; margin-bottom: 6px;">Reason Provided</div>
            <div style="font-size: 13px; color: #7F1D1D; white-space: pre-wrap;">${escapeHtml(reason)}</div>
          </div>
        </div>
      `;

      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipientEmail],
          reply_to: businessEmail || undefined,
          subject,
          text: textBody,
          html: htmlBody
        })
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text().catch(() => "");
        console.warn("Resend cancellation email failed:", resendRes.status, errText.slice(0, 300));
        return res.status(200).json({
          ok: true,
          emailed: false,
          recipient: recipientEmail,
          reason: "provider_error"
        });
      }

      return res.status(200).json({
        ok: true,
        emailed: true,
        recipient: recipientEmail
      });
    } catch (err: any) {
      console.warn("Cancellation request email error:", err?.message || err);
      return res.status(500).json({
        ok: false,
        error: "Unable to send cancellation request email right now."
      });
    }
  });

  // Serve static UI bundle with Vite integration
  if (process.env.NODE_ENV !== "production") {
    console.log("Boosting development server with Vite middleware runtime...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    console.log("Serving pre-compiled static assets (Production Mode)...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global Express error handler so malformed/async errors never crash the server
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled Express error:", err?.message || err);
    if (!res.headersSent) {
      res.status(err?.status || 500).json({
        error: "Internal Server Error",
        message: err?.message || "An unexpected error occurred."
      });
    }
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`UrbanDash Server operational. Bind addresses: http://0.0.0.0:${PORT}`);
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection caught safely:", reason);
});

startServer();
