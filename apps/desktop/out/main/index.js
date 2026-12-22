"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
const path = require("node:path");
const electron = require("electron");
const zod = require("zod");
const node_crypto = require("node:crypto");
const node_fs = require("node:fs");
const promises = require("node:fs/promises");
const node_os = require("node:os");
const node_sqlite = require("node:sqlite");
const sharp = require("sharp");
const node_child_process = require("node:child_process");
const node_util = require("node:util");
const path$1 = require("path");
const brand$1 = {
  productName: "WorkSphere",
  productSlug: "screenvault",
  fileExtension: "svault",
  magic: "SVAULT1",
  userAgent: "WorkSphereDesktop",
  // Kept so existing local screenshots and settings stay in the same folder.
  dataDirName: "ScreenVault"
};
const CAPTURE_INTERVAL_MIN_SECONDS$1 = 30;
const CAPTURE_INTERVAL_MAX_SECONDS$1 = 60 * 60;
const CAPTURE_INTERVAL_DEFAULT_SECONDS = 60;
const UPLOAD_CONCURRENCY = 3;
const UPLOAD_SESSION_ITEM_LIMIT$1 = 50;
const LOCAL_STORAGE_STOP_RATIO = 0.95;
const LOCAL_STORAGE_WARN_RATIO = 0.8;
function effectiveIntervalSeconds(value) {
  if (!Number.isFinite(value)) return CAPTURE_INTERVAL_DEFAULT_SECONDS;
  return Math.min(
    CAPTURE_INTERVAL_MAX_SECONDS$1,
    Math.max(CAPTURE_INTERVAL_MIN_SECONDS$1, Math.round(value))
  );
}
const BASE_MS = 500;
const CAP_MS = 6e4;
function backoffMs(attempt, random = Math.random()) {
  const exponent = Math.max(0, Math.min(attempt, 16));
  const base = Math.min(CAP_MS, BASE_MS * 2 ** exponent);
  const jitter = base * 0.2 * Math.min(1, Math.max(0, random));
  return Math.round(base + jitter);
}
function classifyHttpStatus(status) {
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 413) return "too_large";
  if (status === 429) return "rate";
  if (status === 409) return "conflict";
  if (status === 408 || status >= 500) return "transient";
  if (status >= 400) return "fatal";
  return "fatal";
}
function isTrustedApiUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  return isLocalOrPrivateHost(url.hostname) || url.hostname === "95.216.116.55";
}
function isLocalOrPrivateHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "::1") return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  return a === 172 && b >= 16 && b <= 31;
}
const FORMAT_VERSION = 1;
const ALGORITHM_AES_256_GCM = 1;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const MAX_NONCE_LENGTH = 32;
const MAX_TAG_LENGTH = 32;
const MAGIC = Buffer.from(`${brand$1.magic}\0`, "utf8");
class ScreenshotCryptoError extends Error {
  constructor(message) {
    super(message);
    this.name = "ScreenshotCryptoError";
  }
}
function sha256Hex(data) {
  return node_crypto.createHash("sha256").update(data).digest("hex");
}
function screenshotAad(screenshotId) {
  return Buffer.concat([
    Buffer.from(`${brand$1.productSlug}\0`, "utf8"),
    Buffer.from([FORMAT_VERSION]),
    Buffer.from(screenshotId, "utf8")
  ]);
}
function assertDeviceKey(key) {
  if (key.length !== 32) {
    throw new ScreenshotCryptoError("Device key must be 32 bytes.");
  }
}
function encryptScreenshot(plaintext, key, aad) {
  assertDeviceKey(key);
  const nonce = node_crypto.randomBytes(NONCE_LENGTH);
  const cipher = node_crypto.createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([
    MAGIC,
    Buffer.from([FORMAT_VERSION, ALGORITHM_AES_256_GCM, NONCE_LENGTH]),
    nonce,
    Buffer.from([TAG_LENGTH]),
    tag,
    ciphertext
  ]);
}
function decryptScreenshot(file, key, aad) {
  assertDeviceKey(key);
  if (file.length < MAGIC.length + 4) {
    throw new ScreenshotCryptoError("Encrypted file is truncated.");
  }
  const magic = file.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new ScreenshotCryptoError("Encrypted file magic does not match.");
  }
  let offset = MAGIC.length;
  const version = file[offset];
  const algorithm = file[offset + 1];
  const nonceLength = file[offset + 2];
  offset += 3;
  if (version !== FORMAT_VERSION) {
    throw new ScreenshotCryptoError(`Unsupported encryption version ${String(version)}.`);
  }
  if (algorithm !== ALGORITHM_AES_256_GCM) {
    throw new ScreenshotCryptoError("Unsupported encryption algorithm.");
  }
  if (nonceLength === void 0 || nonceLength < 12 || nonceLength > MAX_NONCE_LENGTH) {
    throw new ScreenshotCryptoError("Invalid nonce length.");
  }
  if (file.length < offset + nonceLength + 1) {
    throw new ScreenshotCryptoError("Encrypted file is truncated.");
  }
  const nonce = file.subarray(offset, offset + nonceLength);
  offset += nonceLength;
  const tagLength = file[offset];
  offset += 1;
  if (tagLength === void 0 || tagLength < 16 || tagLength > MAX_TAG_LENGTH) {
    throw new ScreenshotCryptoError("Invalid auth tag length.");
  }
  if (file.length < offset + tagLength) {
    throw new ScreenshotCryptoError("Encrypted file is truncated.");
  }
  const tag = file.subarray(offset, offset + tagLength);
  offset += tagLength;
  const ciphertext = file.subarray(offset);
  try {
    const decipher = node_crypto.createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new ScreenshotCryptoError(
      "Authentication failed. The file was modified or the key is wrong."
    );
  }
}
const brand = {
  magic: "SVAULT1"
};
const CAPTURE_INTERVAL_MIN_SECONDS = 30;
const CAPTURE_INTERVAL_MAX_SECONDS = 60 * 60;
const QUALITY_MIN = 40;
const QUALITY_MAX = 100;
const MAX_WIDTH_OPTIONS = [2560, 1920, 1440];
const SERVER_RETENTION_DAY_OPTIONS = [30, 60, 90, 180, 365];
const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024;
const UPLOAD_SESSION_ITEM_LIMIT = 50;
const WORK_NOTE_MAX_LENGTH = 500;
const paymentAssets = [
  { id: "USDT", label: "USDT" },
  { id: "USDC", label: "USDC" }
];
const paymentNetworks = [
  { id: "BNB", label: "BNB" },
  { id: "TRC", label: "TRC" },
  { id: "ERC", label: "ERC" },
  { id: "BASE", label: "BASE" }
];
const networksForAsset = {
  USDT: ["BNB", "TRC", "ERC"],
  USDC: ["BASE"]
};
const orgRoles = ["OWNER", "ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"];
Buffer.from(`${brand.magic}\0`, "utf8");
const orgRoleSchema = zod.z.enum(orgRoles);
const devicePlatformSchema = zod.z.enum(["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]);
const captureModeSchema = zod.z.enum(["ALL_DISPLAYS", "PRIMARY_ONLY"]);
const imageFormatSchema = zod.z.enum(["WEBP", "JPEG"]);
const contentTypeSchema = zod.z.enum(["image/webp", "image/jpeg"]);
const uuidSchema = zod.z.string().uuid();
const checksumSchema = zod.z.string().regex(/^[a-f0-9]{64}$/);
const reportFieldSchema = zod.z.object({
  id: uuidSchema,
  label: zod.z.string().trim().min(1).max(160)
});
const reportFieldsSchema = zod.z.array(reportFieldSchema).max(20);
const reportKindSchema = zod.z.enum(["DAILY", "WEEKLY"]);
zod.z.object({
  kind: reportKindSchema,
  periodKey: zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  answers: zod.z.array(
    zod.z.object({
      fieldId: uuidSchema,
      text: zod.z.string().trim().min(1).max(2e4)
    })
  ).max(20)
});
const loginSchema = zod.z.object({
  email: zod.z.string().trim().email().max(320),
  password: zod.z.string().min(1).max(200)
});
zod.z.object({
  refreshToken: zod.z.string().min(20).max(500).optional()
});
const deviceDescriptorSchema = zod.z.object({
  name: zod.z.string().trim().min(1).max(120),
  platform: devicePlatformSchema,
  osVersion: zod.z.string().trim().min(1).max(120),
  appVersion: zod.z.string().trim().min(1).max(40)
});
loginSchema.extend({
  device: deviceDescriptorSchema,
  deviceId: uuidSchema.optional()
});
zod.z.object({
  name: zod.z.string().trim().min(1).max(120),
  device: deviceDescriptorSchema,
  deviceId: uuidSchema.optional()
});
zod.z.object({
  device: deviceDescriptorSchema,
  deviceId: uuidSchema.optional()
});
const passwordSchema = zod.z.string().min(10).max(200).regex(/[A-Za-z]/, "Password must include a letter.").regex(/[0-9]/, "Password must include a number.");
zod.z.object({
  name: zod.z.string().trim().min(1).max(120),
  email: zod.z.string().trim().email().max(320),
  password: passwordSchema,
  teamId: uuidSchema
});
zod.z.object({
  email: zod.z.string().trim().email().max(320),
  name: zod.z.string().trim().min(1).max(120),
  password: passwordSchema,
  role: orgRoleSchema.exclude(["OWNER"]),
  teamIds: zod.z.array(uuidSchema).max(20).optional()
});
zod.z.object({
  name: zod.z.string().trim().min(1).max(120).optional(),
  email: zod.z.string().trim().email().max(320).optional(),
  role: orgRoleSchema.exclude(["OWNER"]).optional(),
  teamIds: zod.z.array(uuidSchema).max(20).optional()
});
zod.z.object({
  name: zod.z.string().trim().min(1).max(80)
});
const policySchema = zod.z.object({
  captureEnabled: zod.z.boolean(),
  screenshotIntervalSeconds: zod.z.number().int().min(CAPTURE_INTERVAL_MIN_SECONDS).max(CAPTURE_INTERVAL_MAX_SECONDS),
  captureMode: captureModeSchema,
  format: imageFormatSchema,
  quality: zod.z.number().int().min(QUALITY_MIN).max(QUALITY_MAX),
  maxWidth: zod.z.union([
    zod.z.literal(MAX_WIDTH_OPTIONS[0]),
    zod.z.literal(MAX_WIDTH_OPTIONS[1]),
    zod.z.literal(MAX_WIDTH_OPTIONS[2]),
    zod.z.null()
  ]),
  manualUploadAllowed: zod.z.boolean(),
  automaticUploadEnabled: zod.z.boolean(),
  automaticUploadIntervalMinutes: zod.z.number().int().min(1).max(24 * 60),
  uploadOnlyOnUnmeteredNetwork: zod.z.boolean(),
  deleteAfterUpload: zod.z.boolean(),
  localRetentionDays: zod.z.number().int().min(1).max(365),
  maxLocalStorageGB: zod.z.number().int().min(1).max(100),
  serverRetentionDays: zod.z.union([
    zod.z.literal(SERVER_RETENTION_DAY_OPTIONS[0]),
    zod.z.literal(SERVER_RETENTION_DAY_OPTIONS[1]),
    zod.z.literal(SERVER_RETENTION_DAY_OPTIONS[2]),
    zod.z.literal(SERVER_RETENTION_DAY_OPTIONS[3]),
    zod.z.literal(SERVER_RETENTION_DAY_OPTIONS[4]),
    zod.z.null()
  ]),
  pauseCaptureWhileLocked: zod.z.boolean(),
  idleDetectionEnabled: zod.z.boolean(),
  idleThresholdMinutes: zod.z.number().int().min(1).max(240),
  excludedApplications: zod.z.array(zod.z.string().trim().min(1).max(128)).max(100),
  screenshotAccessRoles: zod.z.array(orgRoleSchema).min(1),
  dailyReportFields: reportFieldsSchema.default([]),
  weeklyReportFields: reportFieldsSchema.default([])
}).superRefine((value, ctx) => {
  if (!value.screenshotAccessRoles.includes("OWNER")) {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["screenshotAccessRoles"],
      message: "OWNER must retain screenshot access."
    });
  }
});
const screenshotItemSchema = zod.z.object({
  screenshotId: uuidSchema,
  captureEventId: uuidSchema,
  displayId: zod.z.string().trim().min(1).max(128),
  displayIndex: zod.z.number().int().min(0).max(32),
  displayName: zod.z.string().trim().max(128).nullable(),
  width: zod.z.number().int().positive().max(2e4),
  height: zod.z.number().int().positive().max(2e4),
  originalWidth: zod.z.number().int().positive().max(2e4),
  originalHeight: zod.z.number().int().positive().max(2e4),
  scaleFactor: zod.z.number().positive().max(8),
  fileSize: zod.z.number().int().positive().max(MAX_SCREENSHOT_BYTES),
  checksum: checksumSchema,
  contentType: contentTypeSchema,
  capturedAt: zod.z.string().datetime(),
  timezone: zod.z.string().trim().min(1).max(100),
  workNote: zod.z.string().trim().max(WORK_NOTE_MAX_LENGTH).nullable(),
  activeApp: zod.z.string().trim().max(128).nullable().optional(),
  activeWindow: zod.z.string().trim().max(300).nullable().optional(),
  idle: zod.z.boolean(),
  activeMs: zod.z.number().int().min(0).max(7 * 24 * 60 * 60 * 1e3).optional(),
  intervalMs: zod.z.number().int().min(0).max(7 * 24 * 60 * 60 * 1e3).optional(),
  encryptionVersion: zod.z.number().int().min(1).max(10)
});
zod.z.object({
  items: zod.z.array(screenshotItemSchema).min(1).max(UPLOAD_SESSION_ITEM_LIMIT)
});
zod.z.object({
  checksum: checksumSchema
});
const monitoringSessionSchema = zod.z.object({
  id: uuidSchema,
  startedAt: zod.z.string().datetime(),
  endedAt: zod.z.string().datetime(),
  trackedMs: zod.z.number().int().min(0).max(7 * 24 * 60 * 60 * 1e3),
  idleMs: zod.z.number().int().min(0).max(7 * 24 * 60 * 60 * 1e3)
});
zod.z.object({
  sessions: zod.z.array(monitoringSessionSchema).min(1).max(200)
});
zod.z.object({
  from: zod.z.string().datetime(),
  to: zod.z.string().datetime(),
  timeZone: zod.z.string().trim().min(1).max(100).refine((value) => {
    try {
      Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Time zone is not recognized."),
  userId: uuidSchema.optional(),
  deviceId: uuidSchema.optional(),
  teamId: uuidSchema.optional()
});
zod.z.object({
  userId: uuidSchema,
  date: zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeZone: zod.z.string().trim().min(1).max(100).refine((value) => {
    try {
      Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Time zone is not recognized."),
  hour: zod.z.number().int().min(0).max(23).nullable().optional()
});
zod.z.object({
  cursor: zod.z.string().optional(),
  limit: zod.z.coerce.number().int().min(1).max(50).default(20),
  from: zod.z.string().datetime().optional(),
  to: zod.z.string().datetime().optional(),
  userId: uuidSchema.optional(),
  deviceId: uuidSchema.optional(),
  teamId: uuidSchema.optional(),
  display: zod.z.string().trim().min(1).max(128).optional()
});
zod.z.object({
  cursor: zod.z.string().optional(),
  limit: zod.z.coerce.number().int().min(1).max(100).default(40),
  action: zod.z.string().trim().max(80).optional()
});
const errorCodes = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  DEVICE_REVOKED: "DEVICE_REVOKED",
  USER_DISABLED: "USER_DISABLED",
  RATE_LIMITED: "RATE_LIMITED",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  CHECKSUM_MISMATCH: "CHECKSUM_MISMATCH",
  CAPTURE_DISABLED: "CAPTURE_DISABLED"
};
function requireAssetNetwork(value, ctx) {
  const allowed = networksForAsset[value.asset];
  if (!allowed?.includes(value.network)) {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["network"],
      message: "That network is not available for this type."
    });
  }
}
const assetIds = paymentAssets.map((item) => item.id);
const networkIds = paymentNetworks.map((item) => item.id);
const paymentAssetSchema = zod.z.enum([assetIds[0], ...assetIds.slice(1)]);
const paymentNetworkSchema = zod.z.enum([networkIds[0], ...networkIds.slice(1)]);
const referralFileSchema = zod.z.object({
  name: zod.z.string().trim().min(1).max(180),
  contentType: zod.z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]),
  dataBase64: zod.z.string().min(1).max(12e6)
});
zod.z.object({
  address: zod.z.string().trim().min(1).max(200),
  asset: paymentAssetSchema,
  network: paymentNetworkSchema,
  assigneeUserId: zod.z.string().uuid(),
  amount: zod.z.string().trim().min(1).max(24),
  notes: zod.z.string().trim().max(2e3).default(""),
  file: referralFileSchema.optional()
}).superRefine(requireAssetNetwork);
zod.z.object({
  asset: paymentAssetSchema,
  network: paymentNetworkSchema,
  recipientKind: zod.z.enum(["BOSS", "USER"]),
  recipientUserId: zod.z.string().uuid().optional(),
  amount: zod.z.string().trim().min(1).max(24),
  notes: zod.z.string().trim().max(2e3).default(""),
  source: zod.z.enum(["USER", "BOSS"]).default("USER"),
  txUrl: zod.z.string().trim().max(2e3).optional(),
  file: referralFileSchema.optional()
}).superRefine((value, ctx) => {
  if (value.recipientKind === "USER" && value.source !== "BOSS" && !value.recipientUserId) {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["recipientUserId"],
      message: "Choose who receives this income."
    });
  }
  if (value.source === "BOSS" && value.recipientKind !== "USER") {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["recipientKind"],
      message: "Income from the boss goes to a payment manager."
    });
  }
  if (value.source === "USER" && !transactionLink(value.txUrl)) {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["txUrl"],
      message: "Enter a transaction link starting with https://."
    });
  }
  requireAssetNetwork(value, ctx);
});
zod.z.object({
  status: zod.z.enum(["PENDING", "APPROVED", "PAID"]),
  txUrl: zod.z.string().trim().max(2e3).optional()
}).superRefine((value, ctx) => {
  if (value.status !== "PAID") return;
  const link = value.txUrl ?? "";
  let url = null;
  try {
    url = link ? new URL(link) : null;
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" && url.protocol !== "http:") {
    ctx.addIssue({
      code: zod.z.ZodIssueCode.custom,
      path: ["txUrl"],
      message: "Enter a transaction link starting with https://."
    });
  }
});
function transactionLink(value) {
  const link = value?.trim() ?? "";
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return link;
  } catch {
    return null;
  }
}
zod.z.object({
  status: zod.z.enum(["PENDING", "PM_CONFIRMED", "SENT_TO_BOSS", "CONFIRMED"])
});
const financeDate = zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const financeAmount = zod.z.string().trim().max(24).optional().nullable();
zod.z.object({
  from: financeDate,
  to: financeDate,
  user: zod.z.string().trim().min(1).max(80).optional(),
  date: financeDate.optional()
});
zod.z.object({
  date: financeDate,
  userName: zod.z.string().trim().min(1).max(80),
  currency: zod.z.string().trim().max(40).optional().default(""),
  note: zod.z.string().trim().max(200).optional().default(""),
  income: financeAmount,
  outcome: financeAmount
});
zod.z.object({
  weekFrom: zod.z.string().datetime(),
  weekTo: zod.z.string().datetime(),
  monthFrom: zod.z.string().datetime(),
  monthTo: zod.z.string().datetime()
});
function deriveActivity(input) {
  if (input.uploading) return "uploading";
  if (input.syncing) return "syncing";
  if (!input.online) return "offline";
  if (input.uploadFailed && input.pending > 0) return "upload_failed";
  if (input.capturing) return "capturing";
  if (!input.monitoring) return "stopped";
  if (input.pending === 0) return "up_to_date";
  return "active";
}
const activityLabels = {
  stopped: "Monitoring stopped",
  active: "Monitoring active",
  capturing: "Capturing",
  offline: "Offline",
  uploading: "Uploading",
  upload_failed: "Upload failed",
  syncing: "Syncing",
  up_to_date: "Up to date"
};
const ACTIVE_IDLE_LIMIT_MS = 15e3;
function splitActiveTime(deltaMs, idleSeconds) {
  if (deltaMs <= 0) return { activeMs: 0, inactiveMs: 0 };
  const idleMs = Math.max(0, idleSeconds) * 1e3;
  const inactiveTail = Math.max(0, idleMs - ACTIVE_IDLE_LIMIT_MS);
  const inactiveMs = Math.min(deltaMs, inactiveTail);
  return { activeMs: deltaMs - inactiveMs, inactiveMs };
}
function storageLevel(usedBytes, maxBytes) {
  if (maxBytes <= 0) return "stop";
  if (usedBytes >= maxBytes * LOCAL_STORAGE_STOP_RATIO) return "stop";
  if (usedBytes >= maxBytes * LOCAL_STORAGE_WARN_RATIO) return "warn";
  return "ok";
}
function clipLabel(value, max) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}
function deletionCandidates(rows, policy, now) {
  const maxAge = policy.localRetentionDays * 24 * 60 * 60 * 1e3;
  return rows.filter((row) => {
    if (row.status !== "UPLOADED" || !row.encryptedFilePath || !row.uploadedAt) return false;
    if (policy.deleteAfterUpload) return true;
    return now.getTime() - new Date(row.uploadedAt).getTime() >= maxAge;
  });
}
async function persistCapture(input) {
  const level = storageLevel(input.storageUsedBytes, input.maxBytes);
  if (!input.monitoring) return { saved: 0, skippedReason: "monitoring_stopped", level };
  if (input.locked && input.pauseWhileLocked) return { saved: 0, skippedReason: "locked", level };
  if (level === "stop") return { saved: 0, skippedReason: "quota", level };
  const excluded = new Set(input.excludedApplications.map((name) => name.toLowerCase()));
  if (input.foregroundApp && excluded.has(input.foregroundApp.toLowerCase())) {
    return { saved: 0, skippedReason: "excluded_application", level };
  }
  const displays = input.captureMode === "PRIMARY_ONLY" ? input.displays.filter((display) => display.isPrimary) : input.displays;
  if (displays.length === 0) return { saved: 0, skippedReason: "no_display", level };
  const captureEventId = node_crypto.randomUUID();
  let saved = 0;
  for (const display of displays) {
    const screenshotId = node_crypto.randomUUID();
    const encoded = await input.encoder(display.png);
    const redacted = input.redact ? await input.redact(encoded.bytes) : encoded.bytes;
    const checksum = input.checksum(redacted);
    const encrypted = input.encrypt(redacted, screenshotId);
    const filePath = await input.writeAtomic(screenshotId, input.now, encrypted);
    const row = {
      id: screenshotId,
      captureEventId,
      deviceId: input.deviceId,
      displayId: display.displayId,
      displayIndex: display.displayIndex,
      displayName: display.displayName,
      width: encoded.width,
      height: encoded.height,
      originalWidth: encoded.originalWidth,
      originalHeight: encoded.originalHeight,
      scaleFactor: display.scaleFactor,
      capturedAt: input.now.toISOString(),
      timezone: input.timezone,
      encryptedFilePath: filePath,
      encryptedSize: encrypted.length,
      plaintextSize: redacted.length,
      checksum,
      contentType: encoded.contentType,
      encryptionVersion: 1,
      status: "PENDING",
      retryCount: 0,
      lastAttemptAt: null,
      uploadedAt: null,
      serverScreenshotId: null,
      workNote: input.workNote,
      activeApp: clipLabel(input.activeApp ?? input.foregroundApp, 128),
      activeWindow: clipLabel(input.activeWindow, 300),
      idle: input.idle,
      activeMs: Math.max(0, Math.round(input.activeMs)),
      intervalMs: Math.max(0, Math.round(input.intervalMs)),
      failureCode: null,
      createdAt: input.now.toISOString()
    };
    input.queue.insert(row);
    saved += 1;
  }
  return { saved, captureEventId, level };
}
const appVersion = "0.1.0";
function policyTransition(previous, next, monitoring) {
  if (!monitoring) return { stop: false, reschedule: false };
  if (!next.captureEnabled) return { stop: true, reschedule: false };
  return {
    stop: false,
    reschedule: previous?.screenshotIntervalSeconds !== next.screenshotIntervalSeconds
  };
}
const defaultSettings = () => ({
  launchOnStartup: false,
  startMonitoringOnLaunch: false,
  minimizeToTray: true,
  showCaptureNotifications: false,
  shortcutEnabled: false,
  shortcut: "CommandOrControl+Alt+Shift+S",
  apiUrl: "http://127.0.0.1:4000"
});
async function atomicWriteFile(filePath, bytes) {
  await promises.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.tmp`;
  const handle = await promises.open(temporary, "w");
  try {
    await handle.write(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await promises.rename(temporary, filePath);
}
async function redactSensitiveRegions(image) {
  return image;
}
class ScreenshotQueue {
  constructor(db) {
    this.db = db;
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(`
      CREATE TABLE IF NOT EXISTS screenshots (
        id TEXT PRIMARY KEY,
        capture_event_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        display_id TEXT NOT NULL,
        display_index INTEGER NOT NULL,
        display_name TEXT,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        original_width INTEGER NOT NULL,
        original_height INTEGER NOT NULL,
        scale_factor REAL NOT NULL,
        captured_at TEXT NOT NULL,
        timezone TEXT NOT NULL,
        encrypted_file_path TEXT,
        encrypted_size INTEGER NOT NULL,
        plaintext_size INTEGER NOT NULL,
        checksum TEXT NOT NULL,
        content_type TEXT NOT NULL,
        encryption_version INTEGER NOT NULL,
        status TEXT NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_attempt_at TEXT,
        uploaded_at TEXT,
        server_screenshot_id TEXT,
        work_note TEXT,
        idle INTEGER NOT NULL DEFAULT 0,
        failure_code TEXT,
        created_at TEXT NOT NULL
      )
    `);
    try {
      db.exec(`ALTER TABLE screenshots ADD COLUMN plaintext_size INTEGER NOT NULL DEFAULT 0`);
    } catch {
    }
    try {
      db.exec(`ALTER TABLE screenshots ADD COLUMN active_app TEXT`);
    } catch {
    }
    try {
      db.exec(`ALTER TABLE screenshots ADD COLUMN active_window TEXT`);
    } catch {
    }
    try {
      db.exec(`ALTER TABLE screenshots ADD COLUMN active_ms INTEGER NOT NULL DEFAULT 0`);
    } catch {
    }
    try {
      db.exec(`ALTER TABLE screenshots ADD COLUMN interval_ms INTEGER NOT NULL DEFAULT 0`);
    } catch {
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        tracked_ms INTEGER NOT NULL,
        idle_ms INTEGER NOT NULL
      )
    `);
  }
  db;
  static open(path2) {
    return new ScreenshotQueue(new node_sqlite.DatabaseSync(path2));
  }
  close() {
    this.db.close();
  }
  insert(row) {
    this.db.prepare(
      `INSERT INTO screenshots (
          id, capture_event_id, device_id, display_id, display_index, display_name, width, height,
          original_width, original_height, scale_factor, captured_at, timezone, encrypted_file_path,
          encrypted_size, plaintext_size, checksum, content_type, encryption_version, status, retry_count, last_attempt_at,
          uploaded_at, server_screenshot_id, work_note, active_app, active_window, idle, active_ms, interval_ms,
          failure_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      row.id,
      row.captureEventId,
      row.deviceId,
      row.displayId,
      row.displayIndex,
      row.displayName,
      row.width,
      row.height,
      row.originalWidth,
      row.originalHeight,
      row.scaleFactor,
      row.capturedAt,
      row.timezone,
      row.encryptedFilePath,
      row.encryptedSize,
      row.plaintextSize,
      row.checksum,
      row.contentType,
      row.encryptionVersion,
      row.status,
      row.retryCount,
      row.lastAttemptAt,
      row.uploadedAt,
      row.serverScreenshotId,
      row.workNote,
      row.activeApp,
      row.activeWindow,
      row.idle ? 1 : 0,
      row.activeMs,
      row.intervalMs,
      row.failureCode,
      row.createdAt
    );
  }
  recoverInterrupted() {
    const result = this.db.prepare(`UPDATE screenshots SET status = 'PENDING' WHERE status = 'UPLOADING'`).run();
    return Number(result.changes);
  }
  markMissingFiles(exists) {
    let changed = 0;
    for (const row of this.listByStatus(["PENDING", "UPLOADING", "FAILED"])) {
      if (row.failureCode === "missing_file") continue;
      if (!row.encryptedFilePath || !exists(row.encryptedFilePath)) {
        this.markFailed(row.id, "missing_file");
        this.clearFile(row.id);
        changed += 1;
      }
    }
    return changed;
  }
  adoptDevice(deviceId) {
    this.db.prepare(`UPDATE screenshots SET device_id = ? WHERE device_id != ?`).run(deviceId, deviceId);
  }
  discardOtherDevices(deviceId) {
    const rows = this.db.prepare(
      `SELECT encrypted_file_path AS path FROM screenshots
         WHERE device_id != ? AND encrypted_file_path IS NOT NULL`
    ).all(deviceId);
    this.db.prepare(`DELETE FROM screenshots WHERE device_id != ?`).run(deviceId);
    return rows.map((row) => row.path);
  }
  listEligible() {
    return this.db.prepare(
      `SELECT * FROM screenshots
         WHERE status = 'PENDING' OR (status = 'FAILED' AND IFNULL(failure_code, '') NOT IN ('integrity', 'too_large', 'missing_file', 'conflict', 'validation'))
         ORDER BY captured_at ASC`
    ).all().map(mapShot);
  }
  listByStatus(statuses) {
    const marks = statuses.map(() => "?").join(", ");
    return this.db.prepare(`SELECT * FROM screenshots WHERE status IN (${marks})`).all(...statuses).map(mapShot);
  }
  pendingSummary() {
    const row = this.db.prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN plaintext_size > 0 THEN plaintext_size ELSE encrypted_size END), 0) AS bytes
         FROM screenshots
         WHERE status IN ('PENDING', 'UPLOADING')
            OR (status = 'FAILED' AND IFNULL(failure_code, '') NOT IN ('integrity', 'too_large', 'missing_file', 'conflict', 'validation'))`
    ).get();
    return { count: Number(row.count), bytes: Number(row.bytes) };
  }
  storageUsedBytes() {
    const row = this.db.prepare(
      `SELECT COALESCE(SUM(encrypted_size), 0) AS bytes FROM screenshots WHERE encrypted_file_path IS NOT NULL`
    ).get();
    return Number(row.bytes);
  }
  lastCapturedAt() {
    const row = this.db.prepare(`SELECT captured_at FROM screenshots ORDER BY captured_at DESC LIMIT 1`).get();
    return row?.captured_at ?? null;
  }
  markUploading(id, at) {
    this.db.prepare(`UPDATE screenshots SET status = 'UPLOADING', last_attempt_at = ? WHERE id = ?`).run(at, id);
  }
  markPending(id) {
    this.db.prepare(`UPDATE screenshots SET status = 'PENDING' WHERE id = ? AND status = 'UPLOADING'`).run(id);
  }
  markUploaded(id, at) {
    this.db.prepare(
      `UPDATE screenshots SET status = 'UPLOADED', uploaded_at = ?, server_screenshot_id = id, failure_code = NULL WHERE id = ?`
    ).run(at, id);
  }
  clearFile(id) {
    this.db.prepare(`UPDATE screenshots SET encrypted_file_path = NULL, encrypted_size = 0 WHERE id = ?`).run(id);
  }
  setPlaintextSize(id, bytes) {
    this.db.prepare(`UPDATE screenshots SET plaintext_size = ? WHERE id = ?`).run(bytes, id);
  }
  markFailed(id, code) {
    this.db.prepare(
      `UPDATE screenshots SET status = 'FAILED', failure_code = ?, retry_count = retry_count + 1, last_attempt_at = ? WHERE id = ?`
    ).run(code, (/* @__PURE__ */ new Date()).toISOString(), id);
  }
  get(id) {
    const row = this.db.prepare(`SELECT * FROM screenshots WHERE id = ?`).get(id);
    return row ? mapShot(row) : null;
  }
  retryFailed() {
    const result = this.db.prepare(
      `UPDATE screenshots SET status = 'PENDING', failure_code = NULL
         WHERE status = 'FAILED' AND IFNULL(failure_code, '') NOT IN ('integrity', 'too_large', 'missing_file', 'conflict', 'validation')`
    ).run();
    return Number(result.changes);
  }
  recordSession(id, startedAt, trackedMs, idleMs) {
    this.db.prepare(
      `INSERT INTO sessions (id, started_at, ended_at, tracked_ms, idle_ms) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET tracked_ms = excluded.tracked_ms, idle_ms = excluded.idle_ms, ended_at = excluded.ended_at`
    ).run(id, startedAt, (/* @__PURE__ */ new Date()).toISOString(), trackedMs, idleMs);
  }
  listSessions(sinceIso) {
    const rows = this.db.prepare(
      `SELECT id, started_at, ended_at, tracked_ms, idle_ms FROM sessions
         WHERE started_at >= ? ORDER BY started_at`
    ).all(sinceIso);
    return rows.map((row) => ({
      id: row.id,
      startedAt: row.started_at,
      endedAt: row.ended_at ?? row.started_at,
      trackedMs: Number(row.tracked_ms),
      idleMs: Number(row.idle_ms)
    }));
  }
  totalsBetween(startIso, endIso) {
    const row = this.db.prepare(
      `SELECT COALESCE(SUM(tracked_ms), 0) AS tracked, COALESCE(SUM(idle_ms), 0) AS idle
         FROM sessions WHERE started_at >= ? AND started_at < ?`
    ).get(startIso, endIso);
    return { trackedMs: Number(row.tracked), idleMs: Number(row.idle) };
  }
}
function mapShot(row) {
  const value = row;
  return {
    id: String(value.id),
    captureEventId: String(value.capture_event_id),
    deviceId: String(value.device_id),
    displayId: String(value.display_id),
    displayIndex: Number(value.display_index),
    displayName: value.display_name == null ? null : String(value.display_name),
    width: Number(value.width),
    height: Number(value.height),
    originalWidth: Number(value.original_width),
    originalHeight: Number(value.original_height),
    scaleFactor: Number(value.scale_factor),
    capturedAt: String(value.captured_at),
    timezone: String(value.timezone),
    encryptedFilePath: value.encrypted_file_path == null ? null : String(value.encrypted_file_path),
    encryptedSize: Number(value.encrypted_size),
    plaintextSize: Number(value.plaintext_size ?? value.encrypted_size),
    checksum: String(value.checksum),
    contentType: String(value.content_type),
    encryptionVersion: Number(value.encryption_version),
    status: String(value.status),
    retryCount: Number(value.retry_count),
    lastAttemptAt: value.last_attempt_at == null ? null : String(value.last_attempt_at),
    uploadedAt: value.uploaded_at == null ? null : String(value.uploaded_at),
    serverScreenshotId: value.server_screenshot_id == null ? null : String(value.server_screenshot_id),
    workNote: value.work_note == null ? null : String(value.work_note),
    activeApp: value.active_app == null ? null : String(value.active_app),
    activeWindow: value.active_window == null ? null : String(value.active_window),
    idle: Number(value.idle) === 1,
    activeMs: Number(value.active_ms ?? 0),
    intervalMs: Number(value.interval_ms ?? 0),
    failureCode: value.failure_code == null ? null : String(value.failure_code),
    createdAt: String(value.created_at)
  };
}
class UploadHttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
    this.name = "UploadHttpError";
  }
  status;
}
const PERMANENT = /* @__PURE__ */ new Set([
  "integrity",
  "too_large",
  "conflict",
  "missing_file",
  "forbidden",
  "validation"
]);
const SPLIT_STATUSES = /* @__PURE__ */ new Set([400, 409, 413]);
const ACTIVITY_MS_MAX = 7 * 24 * 60 * 60 * 1e3;
async function runUpload(options) {
  const rows = options.queue.listEligible();
  const progress = {
    completedFiles: 0,
    totalFiles: rows.length,
    completedBytes: 0,
    totalBytes: rows.reduce((sum, row) => sum + row.encryptedSize, 0)
  };
  options.onProgress?.(progress);
  if (rows.length === 0) return { uploaded: 0, failed: 0, cancelled: false, revoked: false };
  let uploaded = 0;
  let failed = 0;
  let revoked = false;
  for (let offset = 0; offset < rows.length; offset += UPLOAD_SESSION_ITEM_LIMIT$1) {
    if (options.signal.aborted) break;
    const chunk = rows.slice(offset, offset + UPLOAD_SESSION_ITEM_LIMIT$1);
    const chunkResult = await uploadChunk(chunk, options, progress);
    uploaded += chunkResult.uploaded;
    failed += chunkResult.failed;
    if (chunkResult.revoked || chunkResult.cancelled) {
      return {
        uploaded,
        failed,
        cancelled: chunkResult.cancelled,
        revoked: chunkResult.revoked
      };
    }
  }
  return { uploaded, failed, cancelled: options.signal.aborted, revoked };
}
async function uploadChunk(inputRows, options, progress) {
  let failed = 0;
  const rows = [];
  for (const row of inputRows) {
    if (options.signal.aborted) return { uploaded: 0, failed, cancelled: true, revoked: false };
    const sized = await withReadableSize(row, options);
    if (!sized) {
      failed += 1;
      progress.completedFiles += 1;
      options.onProgress?.(progress);
      continue;
    }
    rows.push(sized);
  }
  if (rows.length === 0) return { uploaded: 0, failed, cancelled: false, revoked: false };
  let session;
  try {
    session = await withRetry(
      () => options.transport.createSession(rows.map(toSessionItem)),
      options
    );
  } catch (error) {
    if (isSessionExpired(error)) throw error;
    if (isAbort(error) || options.signal.aborted)
      return { uploaded: 0, failed, cancelled: true, revoked: false };
    if (error instanceof UploadHttpError && error.status === 403) {
      return { uploaded: 0, failed: failed + rows.length, cancelled: false, revoked: true };
    }
    if (rows.length > 1 && error instanceof UploadHttpError && SPLIT_STATUSES.has(error.status)) {
      const mid = Math.floor(rows.length / 2);
      const left = await uploadChunk(rows.slice(0, mid), options, progress);
      if (left.cancelled || left.revoked) {
        return { ...left, failed: failed + left.failed };
      }
      const right = await uploadChunk(rows.slice(mid), options, progress);
      return {
        uploaded: left.uploaded + right.uploaded,
        failed: failed + left.failed + right.failed,
        cancelled: right.cancelled,
        revoked: right.revoked
      };
    }
    const code = failureCode(error);
    for (const row of rows) options.queue.markFailed(row.id, code);
    return { uploaded: 0, failed: failed + rows.length, cancelled: false, revoked: false };
  }
  const byId = new Map(session.items.map((item) => [item.screenshotId, item]));
  let uploaded = 0;
  let revoked = false;
  let cursor = 0;
  const workerCount = Math.min(options.concurrency ?? UPLOAD_CONCURRENCY, rows.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (!options.signal.aborted && !revoked) {
      const index = cursor;
      cursor += 1;
      const row = rows[index];
      if (!row) return;
      const outcome = byId.get(row.id);
      if (outcome?.status === "rejected") {
        options.queue.markFailed(row.id, permanentCode(outcome.failureCode));
        failed += 1;
        progress.completedFiles += 1;
        options.onProgress?.(progress);
        continue;
      }
      options.queue.markUploading(row.id, (/* @__PURE__ */ new Date()).toISOString());
      try {
        const status = outcome?.status ?? "accepted";
        if (status !== "already_stored") {
          if (!row.encryptedFilePath) throw new UploadHttpError(422);
          const encrypted = await options.readFile(row.encryptedFilePath);
          const plaintext = options.decrypt(encrypted, row.id);
          if (sha256Hex(plaintext) !== row.checksum) {
            options.queue.markFailed(row.id, "integrity");
            failed += 1;
            continue;
          }
          if (status === "accepted") {
            await withRetry(
              () => options.transport.putContent(
                row.id,
                plaintext,
                row.checksum,
                row.contentType,
                options.signal
              ),
              options
            );
          }
          await withRetry(
            () => options.transport.complete(row.id, row.checksum, options.signal),
            options
          );
        }
        options.queue.markUploaded(row.id, (/* @__PURE__ */ new Date()).toISOString());
        uploaded += 1;
        progress.completedFiles += 1;
        progress.completedBytes += row.encryptedSize;
        options.onProgress?.(progress);
      } catch (error) {
        if (isAbort(error) || options.signal.aborted) {
          options.queue.markPending(row.id);
          return;
        }
        if (error instanceof UploadHttpError && error.status === 403) {
          options.queue.markPending(row.id);
          revoked = true;
          return;
        }
        const code = failureCode(error);
        options.queue.markFailed(row.id, code);
        failed += 1;
        progress.completedFiles += 1;
        options.onProgress?.(progress);
      }
    }
  });
  await Promise.all(workers);
  if (options.signal.aborted) {
    for (const row of rows) options.queue.markPending(row.id);
  }
  return { uploaded, failed, cancelled: options.signal.aborted, revoked };
}
async function withRetry(operation, options) {
  let refreshed = false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (options.signal.aborted) throw abortError();
    try {
      return await operation();
    } catch (error) {
      if (isAbort(error) || options.signal.aborted) throw abortError();
      if (isSessionExpired(error)) throw error;
      if (!(error instanceof UploadHttpError)) {
        if (attempt === 5) throw error;
        await (options.sleep ?? delay)(backoffMs(attempt));
        continue;
      }
      const kind = classifyHttpStatus(error.status);
      if (kind === "auth" && !refreshed) {
        refreshed = true;
        await options.transport.refreshAuth();
        continue;
      }
      if (kind === "forbidden" || kind === "too_large" || kind === "conflict" || kind === "fatal")
        throw error;
      if (attempt === 5) throw error;
      await (options.sleep ?? delay)(backoffMs(attempt));
    }
  }
  throw new UploadHttpError(500);
}
function toSessionItem(row) {
  return {
    screenshotId: row.id,
    captureEventId: row.captureEventId,
    displayId: row.displayId.slice(0, 128),
    displayIndex: boundedInt(row.displayIndex, 32),
    displayName: clip(row.displayName, 128),
    width: boundedInt(row.width, 2e4),
    height: boundedInt(row.height, 2e4),
    originalWidth: boundedInt(row.originalWidth, 2e4),
    originalHeight: boundedInt(row.originalHeight, 2e4),
    scaleFactor: Math.min(8, Math.max(0.1, row.scaleFactor || 1)),
    fileSize: row.plaintextSize,
    checksum: row.checksum,
    contentType: row.contentType,
    capturedAt: row.capturedAt,
    timezone: clip(row.timezone, 100) || "UTC",
    workNote: clip(row.workNote, 500),
    activeApp: clip(row.activeApp, 128),
    activeWindow: clip(row.activeWindow, 300),
    idle: row.idle,
    activeMs: boundedInt(row.activeMs, ACTIVITY_MS_MAX),
    intervalMs: boundedInt(row.intervalMs, ACTIVITY_MS_MAX),
    encryptionVersion: boundedInt(row.encryptionVersion, 10) || 1
  };
}
async function withReadableSize(row, options) {
  if (row.plaintextSize > 0) return row;
  if (!row.encryptedFilePath) {
    options.queue.markFailed(row.id, "missing_file");
    return null;
  }
  try {
    const encrypted = await options.readFile(row.encryptedFilePath);
    const plaintext = options.decrypt(encrypted, row.id);
    if (sha256Hex(plaintext) !== row.checksum || plaintext.length === 0) {
      options.queue.markFailed(row.id, "integrity");
      return null;
    }
    options.queue.setPlaintextSize(row.id, plaintext.length);
    return { ...row, plaintextSize: plaintext.length };
  } catch {
    options.queue.markFailed(row.id, "integrity");
    return null;
  }
}
function permanentCode(code) {
  return code && PERMANENT.has(code) ? code : "validation";
}
function clip(value, max) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}
function boundedInt(value, max) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}
function failureCode(error) {
  if (error instanceof UploadHttpError) {
    const kind = classifyHttpStatus(error.status);
    if (kind === "too_large") return "too_large";
    if (kind === "conflict") return "conflict";
    if (kind === "forbidden") return "forbidden";
    return "network";
  }
  return "network";
}
function isSessionExpired(error) {
  return error instanceof Error && error.name === "SessionExpiredError";
}
function isAbort(error) {
  return error instanceof Error && error.name === "AbortError";
}
function abortError() {
  const error = new Error("Upload cancelled");
  error.name = "AbortError";
  return error;
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function encodeImage(png, options) {
  const source = sharp(png, { failOn: "none" });
  const metadata = await source.metadata();
  const originalWidth = metadata.width ?? 1;
  const originalHeight = metadata.height ?? 1;
  let pipeline = sharp(png, { failOn: "none" });
  if (options.maxWidth && originalWidth > options.maxWidth) {
    pipeline = pipeline.resize({ width: options.maxWidth, withoutEnlargement: true });
  }
  const quality = Math.min(100, Math.max(40, Math.round(options.quality)));
  try {
    if (options.format === "WEBP") {
      const bytes2 = await pipeline.webp({ quality }).toBuffer();
      const sized2 = await sharp(bytes2).metadata();
      return {
        bytes: bytes2,
        contentType: "image/webp",
        width: sized2.width ?? originalWidth,
        height: sized2.height ?? originalHeight,
        originalWidth,
        originalHeight
      };
    }
  } catch {
  }
  const bytes = await sharp(png, { failOn: "none" }).resize(options.maxWidth ? { width: options.maxWidth, withoutEnlargement: true } : void 0).jpeg({ quality }).toBuffer();
  const sized = await sharp(bytes).metadata();
  return {
    bytes,
    contentType: "image/jpeg",
    width: sized.width ?? originalWidth,
    height: sized.height ?? originalHeight,
    originalWidth,
    originalHeight
  };
}
const execFileAsync = node_util.promisify(node_child_process.execFile);
const windowsForeground = [
  "Add-Type -TypeDefinition @'",
  "using System;",
  "using System.Text;",
  "using System.Runtime.InteropServices;",
  "public static class SvForeground {",
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);',
  "}",
  "'@",
  "$handle = [SvForeground]::GetForegroundWindow()",
  "$processId = [uint32]0",
  "[void][SvForeground]::GetWindowThreadProcessId($handle, [ref]$processId)",
  "$builder = New-Object System.Text.StringBuilder 512",
  "[void][SvForeground]::GetWindowText($handle, $builder, $builder.Capacity)",
  "$name = ''",
  "$proc = $null",
  "if ($processId -ne 0) {",
  "  $proc = Get-Process -Id $processId -ErrorAction SilentlyContinue",
  "  if ($proc) { $name = [string]$proc.ProcessName }",
  "}",
  '$title = ($builder.ToString() -replace "[`r`n]+", " ").Trim()',
  "$app = $name",
  "if ($proc) {",
  "  try {",
  "    $desc = [string]$proc.MainModule.FileVersionInfo.FileDescription",
  "    if ($desc) { $app = $desc.Trim() }",
  "  } catch {}",
  "}",
  "$payload = $app + [char]10 + $name + [char]10 + $title",
  "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($payload))"
].join("\n");
const encodedWindowsForeground = Buffer.from(windowsForeground, "utf16le").toString("base64");
async function foregroundWindow() {
  try {
    if (process.platform === "win32") {
      const root = process.env.SystemRoot || "C:\\Windows";
      const powershell = `${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
      const { stdout } = await execFileAsync(
        powershell,
        ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedWindowsForeground],
        { timeout: 8e3, windowsHide: true }
      );
      return decodeForeground(stdout);
    }
    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync(
        "osascript",
        [
          "-e",
          'tell application "System Events" to get {name, name, name of front window} of first process whose frontmost is true'
        ],
        { timeout: 4e3 }
      );
      const [app, processName, title] = stdout.split(",").map((part) => part.trim());
      return { app: app || null, processName: processName || null, title: title || null };
    }
    if (process.platform === "linux") {
      const { stdout } = await execFileAsync("xdotool", ["getactivewindow", "getwindowname"], {
        timeout: 2e3
      });
      const title = stdout.trim() || null;
      return { app: title, processName: null, title };
    }
    return { app: null, processName: null, title: null };
  } catch (error) {
    console.error("Foreground window lookup failed.", error);
    return { app: null, processName: null, title: null };
  }
}
function decodeForeground(stdout) {
  const token = stdout.match(/[A-Za-z0-9+/]{8,}={0,2}/)?.[0];
  if (!token) return { app: null, processName: null, title: null };
  const [app, processName, title] = Buffer.from(token, "base64").toString("utf8").split("\n");
  const program = app?.trim() || processName?.trim() || null;
  return {
    app: program,
    processName: processName?.trim() || program,
    title: title?.trim() || null
  };
}
function detectMeteredNetwork() {
  return Promise.resolve("unknown");
}
class DesktopRuntime {
  constructor(userData, publish) {
    this.userData = userData;
    this.publish = publish;
  }
  userData;
  publish;
  queue;
  settings = defaultSettings();
  profile = null;
  accessToken = null;
  policy = null;
  monitoring = false;
  capturing = false;
  uploading = false;
  syncing = false;
  online = true;
  uploadFailed = false;
  revoked = false;
  registered = false;
  checkingRegistration = false;
  claimMiss = false;
  claimInflight = null;
  syncChain = Promise.resolve();
  locked = false;
  message = null;
  workNote = "";
  lastSyncAt = null;
  uploadProgress = null;
  captureTimer = null;
  uploadAbort = null;
  refreshInflight = null;
  sessionId = null;
  segmentStartedAt = null;
  accumulatedTrackedMs = 0;
  accumulatedIdleMs = 0;
  lastAutoUpload = 0;
  hooks = [];
  reportFieldsKey = "";
  lastDailyNotice = 0;
  weeklyNoticeKey = "";
  reminding = false;
  receiveChecking = false;
  pendingReceiveUpload = false;
  socket = null;
  socketStop = true;
  socketRetry = null;
  presence = null;
  presenceStop = true;
  presenceRetry = null;
  lookupRetry = null;
  handledReceiveIds = /* @__PURE__ */ new Set();
  dailySubmitted = false;
  weeklySubmitted = false;
  dailyConfirmed = false;
  weeklyConfirmed = false;
  dailyAnswers = [];
  weeklyAnswers = [];
  async init() {
    await promises.mkdir(this.userData, { recursive: true });
    await promises.mkdir(path.join(this.userData, "screenshots"), { recursive: true });
    this.settings = await this.readSettings();
    const note = await this.readJson(this.notePath);
    this.workNote = note?.workNote ?? "";
    this.queue = ScreenshotQueue.open(path.join(this.userData, "queue.sqlite"));
    this.queue.recoverInterrupted();
    this.queue.markMissingFiles((file) => node_fs.existsSync(file));
    await this.sweepTemporaryFiles(path.join(this.userData, "screenshots"));
    electron.powerMonitor.on("lock-screen", () => {
      this.locked = true;
      this.flushSegment();
      this.publish();
    });
    electron.powerMonitor.on("unlock-screen", () => {
      this.locked = false;
      if (this.monitoring && !this.segmentStartedAt) this.segmentStartedAt = Date.now();
      this.publish();
    });
    electron.powerMonitor.on("suspend", () => {
      this.flushSegment({ pause: true });
    });
    electron.powerMonitor.on("resume", () => {
      this.locked = false;
      if (this.monitoring && !this.segmentStartedAt) this.segmentStartedAt = Date.now();
      this.publish();
    });
    await this.ensureKey();
    await this.ensureLocalDevice();
    const hasToken = Boolean(await this.readRefreshToken());
    this.registered = hasToken || Boolean(this.profile?.userName);
    this.checkingRegistration = false;
    await this.markRunning();
    this.online = false;
    await this.start();
    this.hooks.push(setInterval(() => void this.periodic(), 6e4));
    this.connectPresence();
    this.publish();
  }
  /** The presence socket is the signal that the server is reachable. */
  connectPresence() {
    this.presenceStop = false;
    this.openPresence();
  }
  disconnectPresence() {
    this.presenceStop = true;
    if (this.presenceRetry) {
      clearTimeout(this.presenceRetry);
      this.presenceRetry = null;
    }
    const socket = this.presence;
    this.presence = null;
    socket?.close();
    if (this.lookupRetry) {
      clearTimeout(this.lookupRetry);
      this.lookupRetry = null;
    }
    this.online = false;
  }
  schedulePresenceRetry() {
    if (this.presenceStop || this.revoked) return;
    this.presenceRetry = setTimeout(() => this.openPresence(), 3e3);
  }
  openPresence() {
    if (this.presenceStop || this.revoked || !isTrustedApiUrl(this.settings.apiUrl)) return;
    if (this.presenceRetry) {
      clearTimeout(this.presenceRetry);
      this.presenceRetry = null;
    }
    if (this.presence) {
      const previous = this.presence;
      this.presence = null;
      previous.close();
    }
    const base = new URL(this.settings.apiUrl);
    const wsUrl = new URL("/api/v1/ws/online", base);
    wsUrl.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    let socket;
    try {
      socket = new WebSocket(wsUrl);
    } catch {
      this.schedulePresenceRetry();
      return;
    }
    this.presence = socket;
    socket.addEventListener("open", () => {
      if (this.presence !== socket) return;
      this.online = true;
      this.claimMiss = false;
      this.publish();
      this.enqueueServerSync();
    });
    socket.addEventListener("close", () => {
      if (this.presence !== socket) return;
      this.presence = null;
      this.online = false;
      this.checkingRegistration = false;
      if (this.lookupRetry) {
        clearTimeout(this.lookupRetry);
        this.lookupRetry = null;
      }
      this.publish();
      this.schedulePresenceRetry();
    });
    socket.addEventListener("error", () => {
    });
    socket.addEventListener("message", (event) => {
      let message = null;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message?.type === "ping" && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "pong" }));
      }
    });
  }
  scheduleLookupRetry() {
    if (this.lookupRetry || !this.online || this.revoked || this.claimMiss || this.accessToken) return;
    this.lookupRetry = setTimeout(() => {
      this.lookupRetry = null;
      if (this.online && !this.accessToken && !this.claimMiss) this.enqueueServerSync();
    }, 3e3);
  }
  enqueueServerSync() {
    this.syncChain = this.syncChain.then(() => this.performServerSync()).catch(() => void 0);
  }
  /** After the socket opens, bind this computer or ask for a name. */
  async performServerSync() {
    if (!this.online || this.revoked) {
      this.checkingRegistration = false;
      this.publish();
      return;
    }
    const alreadyKnown = this.registered && Boolean(this.profile?.userName);
    this.checkingRegistration = !alreadyKnown;
    if (this.checkingRegistration) this.publish();
    try {
      if (await this.readRefreshToken()) {
        try {
          await this.refreshSession();
          await this.reportPreviousExit();
          await this.syncPolicy();
          await this.syncSessions();
          await this.enablePersistentSession();
          this.connectRealtime();
        } catch (error) {
          if (this.revoked) {
            this.message = error instanceof Error ? error.message : "This device was revoked.";
            this.checkingRegistration = false;
            this.publish();
            return;
          }
          if (!await this.readRefreshToken() && !this.profile?.userName) this.registered = false;
        }
      }
      if (!this.online || this.revoked) {
        this.checkingRegistration = false;
        return;
      }
      if (!this.accessToken) await this.claimExisting();
      else this.checkingRegistration = false;
    } finally {
      this.publish();
    }
  }
  shutdown() {
    this.disconnectPresence();
    this.disconnectRealtime();
    this.stopTimers();
    for (const timer of this.hooks) clearInterval(timer);
    this.flushSegment();
    this.queue.close();
  }
  snapshot() {
    const pending = this.queue.pendingSummary();
    const used = this.queue.storageUsedBytes();
    const max = (this.policy?.maxLocalStorageGB ?? 5) * 1024 * 1024 * 1024;
    const level = storageLevel(used, max);
    const activity = deriveActivity({
      uploading: this.uploading,
      syncing: this.syncing,
      online: this.online,
      uploadFailed: this.uploadFailed,
      pending: pending.count,
      capturing: this.capturing,
      monitoring: this.monitoring
    });
    const today = this.todayTotals();
    const live = this.openSegmentSplit();
    return {
      signedIn: Boolean(this.profile && this.accessToken),
      registered: this.registered,
      checkingRegistration: this.checkingRegistration,
      userName: this.profile?.userName ?? null,
      userEmail: this.profile?.userEmail ?? null,
      userRole: this.profile?.userRole ?? null,
      organizationName: this.profile?.organizationName ?? null,
      deviceName: this.profile?.deviceName ?? null,
      deviceId: this.profile?.deviceId ?? null,
      revoked: this.revoked,
      activity,
      activityLabel: activity === "offline" ? `Offline — ${pending.count} screenshots waiting to upload` : activityLabels[activity],
      monitoring: this.monitoring,
      segmentStartedAt: this.segmentStartedAt,
      accumulatedTrackedMs: this.accumulatedTrackedMs,
      accumulatedIdleMs: this.accumulatedIdleMs,
      todayTrackedMs: today.trackedMs + live.activeMs,
      todayIdleMs: today.idleMs + live.inactiveMs,
      weekDays: this.weekTotals(),
      systemIdleSeconds: electron.powerMonitor.getSystemIdleTime(),
      pendingCount: pending.count,
      pendingBytes: pending.bytes,
      lastScreenshotAt: this.queue.lastCapturedAt(),
      lastSyncAt: this.lastSyncAt,
      workNote: this.workNote,
      upload: this.uploadProgress,
      storageWarning: level === "stop" ? "Local storage is full. New screenshots are paused until uploads free space." : level === "warn" ? "Local screenshot storage is nearly full." : null,
      message: this.message,
      settings: this.settings,
      policy: this.policy,
      reports: {
        dailySubmitted: this.dailySubmitted,
        weeklySubmitted: this.weeklySubmitted,
        dailyConfirmed: this.dailyConfirmed,
        weeklyConfirmed: this.weeklyConfirmed,
        dailyAnswers: this.dailyAnswers,
        weeklyAnswers: this.weeklyAnswers
      },
      storageUsedBytes: used,
      appVersion
    };
  }
  async start() {
    if (this.revoked) return;
    if (this.policy && !this.policy.captureEnabled) return;
    if (this.monitoring) return;
    this.monitoring = true;
    this.sessionId = node_crypto.randomUUID();
    this.segmentStartedAt = Date.now();
    this.accumulatedTrackedMs = 0;
    this.accumulatedIdleMs = 0;
    this.message = "Screenshot monitoring is on.";
    this.scheduleCapture();
    this.publish();
  }
  async join(name) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Enter your name.");
    if (!isTrustedApiUrl(this.settings.apiUrl)) {
      throw new Error(
        "The server address must use HTTPS, except on localhost or a private network."
      );
    }
    const response = await this.request("/api/v1/devices/join", {
      method: "POST",
      anonymous: true,
      json: {
        name: trimmed,
        deviceId: this.profile?.deviceId,
        device: {
          name: this.profile?.deviceName || node_os.hostname(),
          platform: currentPlatform(),
          osVersion: node_os.release(),
          appVersion
        }
      }
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.accessToken || !body.refreshToken || !body.deviceId || !body.user) {
      throw await errorFrom(response, body);
    }
    await this.acceptSession({
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      deviceId: body.deviceId,
      user: body.user
    });
  }
  /** Bind this computer to a device the server already has, and keep that person's name. */
  claimExisting() {
    if (this.claimInflight) return this.claimInflight;
    this.claimInflight = this.performClaim().finally(() => {
      this.claimInflight = null;
    });
    return this.claimInflight;
  }
  async performClaim() {
    try {
      if (!this.online || this.revoked || this.claimMiss || this.accessToken) {
        this.checkingRegistration = false;
        return;
      }
      if (!isTrustedApiUrl(this.settings.apiUrl)) {
        this.claimMiss = true;
        this.checkingRegistration = false;
        return;
      }
      const response = await this.request("/api/v1/devices/claim", {
        method: "POST",
        anonymous: true,
        json: {
          deviceId: this.profile?.deviceId,
          device: {
            name: this.profile?.deviceName || node_os.hostname(),
            platform: currentPlatform(),
            osVersion: node_os.release(),
            appVersion
          }
        }
      });
      const body = await response.json().catch(() => null);
      if (response.status === 404 && body?.error?.code === errorCodes.NOT_FOUND) {
        this.claimMiss = true;
        this.checkingRegistration = false;
        if (!this.accessToken) {
          this.registered = false;
          if (this.profile) {
            this.profile = { ...this.profile, userName: "", userEmail: "" };
            await this.writeDeviceFile();
          }
        }
        return;
      }
      if (response.status === 403 && body?.error?.code === errorCodes.DEVICE_REVOKED) {
        this.revoked = true;
        this.checkingRegistration = false;
        this.stop();
        this.message = body.error.message || "This device was revoked.";
        return;
      }
      if (!response.ok || !body?.accessToken || !body.refreshToken || !body.deviceId || !body.user) {
        this.checkingRegistration = !this.registered;
        this.scheduleLookupRetry();
        return;
      }
      await this.acceptSession({
        accessToken: body.accessToken,
        refreshToken: body.refreshToken,
        deviceId: body.deviceId,
        user: body.user
      });
    } catch {
      this.checkingRegistration = !this.registered;
      this.scheduleLookupRetry();
    } finally {
      this.publish();
    }
  }
  async acceptSession(body) {
    const previousId = this.profile?.deviceId;
    await this.writeRefreshToken(body.refreshToken);
    this.accessToken = body.accessToken;
    this.profile = {
      userName: body.user.name,
      userEmail: body.user.email,
      userRole: body.user.role,
      organizationName: body.user.organization.name,
      deviceId: body.deviceId,
      deviceName: this.profile?.deviceName || node_os.hostname()
    };
    if (previousId && previousId !== body.deviceId) this.queue.adoptDevice(body.deviceId);
    await this.writeDeviceFile();
    this.registered = true;
    this.checkingRegistration = false;
    this.revoked = false;
    this.claimMiss = false;
    this.message = null;
    await this.syncPolicy().catch(() => void 0);
    this.connectRealtime();
    this.publish();
    if (this.queue.pendingSummary().count > 0) void this.upload(false);
  }
  stop() {
    this.monitoring = false;
    this.capturing = false;
    if (this.captureTimer) clearTimeout(this.captureTimer);
    this.captureTimer = null;
    this.flushSegment();
    this.sessionId = null;
    this.segmentStartedAt = null;
    this.message = "Screenshot monitoring is off.";
    this.publish();
  }
  async uploadNow() {
    if (this.policy && !this.policy.manualUploadAllowed) {
      throw new Error("Manual upload is turned off by your organization.");
    }
    await this.upload(false);
  }
  cancelUpload() {
    this.uploadAbort?.abort();
  }
  async setWorkNote(note) {
    this.workNote = note.slice(0, 500);
    await promises.writeFile(this.notePath, JSON.stringify({ workNote: this.workNote }));
    this.publish();
  }
  async updateSettings(patch) {
    if (patch.apiUrl && !isTrustedApiUrl(patch.apiUrl)) {
      throw new Error(
        "The server address must use HTTPS, except on localhost or a private network."
      );
    }
    this.settings = {
      ...this.settings,
      ...patch,
      launchOnStartup: true,
      startMonitoringOnLaunch: true,
      minimizeToTray: true,
      shortcutEnabled: false
    };
    await promises.writeFile(this.settingsPath, JSON.stringify(this.settings, null, 2));
    electron.app.setLoginItemSettings({ openAtLogin: true });
    this.publish();
    return this.settings;
  }
  async retryFailed() {
    this.queue.retryFailed();
    await this.upload(false);
  }
  async reportsCall(pathname) {
    if (!this.accessToken) throw new Error("Sign in before opening reports.");
    if (!pathname.startsWith("/api/v1/reports/mine") || pathname.includes("..")) {
      throw new Error("Invalid report request.");
    }
    const response = await this.request(pathname);
    const text = await response.text();
    const body = text ? JSON.parse(text) : {};
    if (!response.ok) throw await errorFrom(response, body);
    return body;
  }
  async chatCall(method, pathname, json) {
    if (!this.accessToken) throw new Error("Sign in before using chat.");
    if (!pathname.startsWith("/api/v1/chat") || pathname.includes("..")) {
      throw new Error("Invalid chat request.");
    }
    const response = await this.request(pathname, {
      method,
      ...json === void 0 ? {} : { json }
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : {};
    if (!response.ok) throw await errorFrom(response, body);
    return body;
  }
  async paymentsCall(method, pathname, json) {
    if (!this.accessToken) throw new Error("Sign in before using payments.");
    if (!pathname.startsWith("/api/v1/payments") || pathname.includes("..")) {
      throw new Error("Invalid payment request.");
    }
    const response = await this.request(pathname, {
      method,
      ...json === void 0 ? {} : { json }
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : {};
    if (!response.ok) throw await errorFrom(response, body);
    return body;
  }
  async refreshPolicy() {
    if (!this.profile || !this.accessToken) return;
    await this.syncPolicy();
  }
  async uploadReportImage(contentType, data) {
    if (!this.accessToken) throw new Error("Sign in before adding an image.");
    const response = await this.request("/api/v1/reports/images", {
      method: "POST",
      json: { contentType, data }
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw await errorFrom(response, body);
    if (!body?.id || !body.path) throw new Error("The image could not be saved.");
    return { id: body.id, path: body.path };
  }
  async readReportImage(pathname) {
    if (!this.accessToken) throw new Error("Sign in before opening an image.");
    if (!/^\/api\/v1\/reports\/images\/[0-9a-f-]{36}$/i.test(pathname)) {
      throw new Error("Invalid image.");
    }
    const response = await this.request(pathname);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw await errorFrom(response, body);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      contentType: response.headers.get("content-type") || "image/png",
      data: bytes.toString("base64")
    };
  }
  async submitReport(kind, answers) {
    if (!this.profile || !this.accessToken) throw new Error("Sign in before uploading a report.");
    if (kind === "DAILY" ? this.dailyConfirmed : this.weeklyConfirmed) {
      throw new Error("An admin confirmed this report, so it can no longer be edited.");
    }
    const periodKey = kind === "DAILY" ? localDateKey() : weekStartKey();
    const response = await this.request("/api/v1/reports", {
      method: "POST",
      json: { kind, periodKey, answers }
    });
    const body = await response.json();
    if (!response.ok) throw await errorFrom(response, body);
    if (kind === "DAILY") {
      this.dailySubmitted = true;
      this.dailyAnswers = answers;
    } else {
      this.weeklySubmitted = true;
      this.weeklyAnswers = answers;
    }
    this.message = kind === "DAILY" ? "Daily report uploaded." : "Weekly report uploaded.";
    this.publish();
  }
  async periodic() {
    if (this.profile && this.accessToken && !this.revoked) {
      void this.remindReports();
      await this.request("/api/v1/devices/heartbeat", {
        method: "POST",
        json: { appVersion }
      }).catch(() => void 0);
    }
    this.flushSegment();
    await this.syncSessions();
    await this.applyRetention();
    if (!this.policy?.automaticUploadEnabled || this.uploading || !this.online) return;
    const interval = this.policy.automaticUploadIntervalMinutes * 60 * 1e3;
    if (Date.now() - this.lastAutoUpload < interval) return;
    if (this.policy.uploadOnlyOnUnmeteredNetwork && await detectMeteredNetwork() === "metered")
      return;
    if (this.queue.pendingSummary().count === 0) return;
    this.lastAutoUpload = Date.now();
    await this.upload(true);
  }
  async upload(automatic, concurrency = 3) {
    if (this.uploading || !this.accessToken || this.revoked) return false;
    this.uploading = true;
    this.uploadFailed = false;
    this.message = null;
    this.uploadAbort = new AbortController();
    this.publish();
    let result;
    try {
      const run = () => runUpload({
        queue: this.queue,
        signal: this.uploadAbort.signal,
        concurrency,
        decrypt: (encrypted, id) => decryptScreenshot(encrypted, this.key(), screenshotAad(id)),
        readFile: (file) => promises.readFile(file),
        onProgress: (progress) => {
          this.uploadProgress = progress;
          this.publish();
        },
        transport: {
          createSession: async (items) => {
            const response = await this.request("/api/v1/upload-sessions", {
              method: "POST",
              json: { items },
              signal: this.uploadAbort?.signal
            });
            const body = await response.json();
            if (!response.ok) throw await httpError(response, body);
            return body;
          },
          putContent: async (id, bytes, checksum, contentType, signal) => {
            const response = await this.request(`/api/v1/screenshots/${id}/content`, {
              method: "PUT",
              body: bytes,
              headers: { "content-type": contentType, "x-checksum-sha256": checksum },
              signal
            });
            if (!response.ok) throw await httpError(response);
          },
          complete: async (id, checksum, signal) => {
            const response = await this.request(`/api/v1/screenshots/${id}/complete`, {
              method: "POST",
              json: { checksum },
              signal
            });
            if (!response.ok) throw await httpError(response);
          },
          refreshAuth: () => this.refreshSession()
        }
      });
      result = await run();
      if (result.failed > 0 && !result.cancelled && !result.revoked && !this.uploadAbort?.signal.aborted) {
        const again = await run();
        result = {
          uploaded: result.uploaded + again.uploaded,
          failed: again.failed,
          cancelled: again.cancelled,
          revoked: again.revoked
        };
      }
    } catch (error) {
      this.uploading = false;
      this.uploadProgress = null;
      this.uploadAbort = null;
      this.message = error instanceof Error ? error.message : "Screenshots could not be uploaded.";
      this.publish();
      await this.followPendingReceiveUpload();
      return false;
    }
    this.uploading = false;
    this.uploadProgress = null;
    if (result.revoked) {
      this.revoked = true;
      this.stop();
      this.message = "This device was revoked and needs reauthorization.";
    } else if (result.cancelled) {
      this.message = "Upload cancelled. Pending screenshots are still queued.";
    } else if (result.failed > 0) {
      this.uploadFailed = true;
      this.message = automatic ? "Automatic upload needs another try." : "Some screenshots failed to upload.";
    } else if (result.uploaded > 0) {
      this.lastSyncAt = (/* @__PURE__ */ new Date()).toISOString();
      this.message = "Screenshots uploaded.";
    }
    const succeeded = !result.revoked && !result.cancelled && result.failed === 0;
    await this.applyRetention();
    this.publish();
    await this.followPendingReceiveUpload();
    return succeeded;
  }
  async enablePersistentSession() {
    this.settings = {
      ...this.settings,
      launchOnStartup: true,
      startMonitoringOnLaunch: true,
      minimizeToTray: true,
      shortcutEnabled: false
    };
    await promises.writeFile(this.settingsPath, JSON.stringify(this.settings, null, 2), { mode: 384 });
    electron.app.setLoginItemSettings({ openAtLogin: true });
  }
  async followPendingReceiveUpload() {
    if (!this.pendingReceiveUpload || this.uploading) return;
    this.pendingReceiveUpload = false;
    await this.upload(false, 6);
  }
  async reportShutdown() {
    this.writeRunStateSync({ running: false, reason: "shutdown", reported: false });
    if (!this.profile || !this.accessToken || this.revoked) return;
    const ok = await this.reportDeviceExit("shutdown");
    this.writeRunStateSync({ running: false, reason: "shutdown", reported: ok });
  }
  async reportPreviousExit() {
    if (!this.profile || !this.accessToken || this.revoked) return;
    const state = await this.readRunState();
    if (!state) return;
    if (state.running) {
      const reason = uncleanExitReason(state.markedAt);
      const ok = await this.reportDeviceExit(reason);
      this.writeRunStateSync({ running: false, reason, reported: ok });
      return;
    }
    if ((state.reason === "shutdown" || state.reason === "force_quit") && state.reported === false) {
      const ok = await this.reportDeviceExit(state.reason);
      if (!ok) return;
      this.writeRunStateSync({ running: false, reason: state.reason, reported: true });
    }
  }
  async markRunning() {
    this.writeRunStateSync({ running: true, markedAt: (/* @__PURE__ */ new Date()).toISOString() });
  }
  async reportDeviceExit(reason) {
    try {
      const response = await this.request("/api/v1/devices/exit", {
        method: "POST",
        json: { reason }
      });
      return response.ok;
    } catch {
      return false;
    }
  }
  async readRunState() {
    return this.readJson(this.runStatePath);
  }
  writeRunStateSync(state) {
    node_fs.writeFileSync(this.runStatePath, JSON.stringify(state), { mode: 384 });
  }
  scheduleCapture() {
    if (this.captureTimer) clearTimeout(this.captureTimer);
    const seconds = effectiveIntervalSeconds(this.policy?.screenshotIntervalSeconds ?? 60);
    this.captureTimer = setTimeout(() => void this.captureTick(), seconds * 1e3);
  }
  async captureTick() {
    if (!this.monitoring) return;
    this.capturing = true;
    this.publish();
    try {
      const foreground = await foregroundWindow();
      const displays = await this.captureDisplays();
      const idleSeconds = electron.powerMonitor.getSystemIdleTime();
      const idle = Boolean(this.policy?.idleDetectionEnabled) && idleSeconds >= (this.policy?.idleThresholdMinutes ?? 5) * 60;
      const intervalMs = effectiveIntervalSeconds(this.policy?.screenshotIntervalSeconds ?? 60) * 1e3;
      const activeMs = splitActiveTime(intervalMs, idleSeconds).activeMs;
      const result = await persistCapture({
        monitoring: this.monitoring,
        locked: this.locked,
        pauseWhileLocked: this.policy?.pauseCaptureWhileLocked ?? true,
        captureMode: this.policy?.captureMode ?? "ALL_DISPLAYS",
        foregroundApp: foreground.processName,
        activeApp: foreground.app,
        activeWindow: foreground.title,
        excludedApplications: this.policy?.excludedApplications ?? [],
        storageUsedBytes: this.queue.storageUsedBytes(),
        maxBytes: (this.policy?.maxLocalStorageGB ?? 5) * 1024 * 1024 * 1024,
        displays,
        deviceId: this.profile?.deviceId ?? "unknown",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        workNote: this.workNote || null,
        idle,
        activeMs,
        intervalMs,
        now: /* @__PURE__ */ new Date(),
        encoder: (png) => encodeImage(png, {
          format: this.policy?.format ?? "WEBP",
          quality: this.policy?.quality ?? 70,
          maxWidth: this.policy?.maxWidth ?? null
        }),
        encrypt: (plaintext, screenshotId) => encryptScreenshot(plaintext, this.key(), screenshotAad(screenshotId)),
        checksum: sha256Hex,
        redact: redactSensitiveRegions,
        writeAtomic: async (screenshotId, capturedAt, bytes) => {
          const day = capturedAt.toISOString().slice(0, 10);
          const file = path.join(
            this.userData,
            "screenshots",
            day,
            `${screenshotId}.${brand$1.fileExtension}`
          );
          await atomicWriteFile(file, bytes);
          return file;
        },
        queue: this.queue
      });
      if (result.saved > 0 && this.message && /could not be captured|could be captured/.test(this.message)) {
        this.message = null;
      }
      if (result.saved > 0 && this.settings.showCaptureNotifications) {
        try {
          new electron.Notification({
            title: brand$1.productName,
            body: "A screenshot was captured and encrypted on this computer."
          }).show();
        } catch {
        }
      }
      if (result.skippedReason === "quota") {
        this.message = "Capture paused because local storage reached its limit.";
      }
    } catch (error) {
      if (this.monitoring) {
        this.message = error instanceof Error ? error.message : "Screenshot capture failed.";
      }
    } finally {
      this.capturing = false;
      if (this.monitoring) this.scheduleCapture();
      this.publish();
    }
  }
  async captureDisplays() {
    const displays = electron.screen.getAllDisplays();
    const primaryId = electron.screen.getPrimaryDisplay().id;
    const width = Math.min(
      3840,
      Math.max(
        1,
        ...displays.map((display) => Math.round(display.size.width * display.scaleFactor))
      )
    );
    const height = Math.min(
      2160,
      Math.max(
        1,
        ...displays.map((display) => Math.round(display.size.height * display.scaleFactor))
      )
    );
    let captured = await this.captureSources(displays, primaryId, width, height);
    if (captured.length < displays.length) {
      const retryWidth = Math.min(1920, width);
      const retryHeight = Math.min(1080, height);
      if (retryWidth < width || retryHeight < height) {
        const retried = await this.captureSources(displays, primaryId, retryWidth, retryHeight);
        if (retried.length > captured.length) captured = retried;
      }
    }
    if (captured.length === 0) {
      throw new Error(
        this.locked ? "The screen could not be captured while it was locked or signing out." : "No displays could be captured. Check screen recording permission."
      );
    }
    return captured;
  }
  async captureSources(displays, primaryId, width, height) {
    const request = {
      types: ["screen"],
      thumbnailSize: { width: Math.max(1, width), height: Math.max(1, height) },
      fetchWindowIcons: false
    };
    let sources = await electron.desktopCapturer.getSources(request);
    if (displays.length > 0 && sources.every((source) => source.thumbnail.isEmpty())) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (!this.monitoring) return [];
      sources = await electron.desktopCapturer.getSources(request);
    }
    const captured = [];
    for (const [index, display] of displays.entries()) {
      const source = sources.find((item) => item.display_id !== "" && item.display_id === String(display.id)) ?? sources[index];
      if (!source || source.thumbnail.isEmpty()) continue;
      captured.push({
        displayId: String(display.id),
        displayIndex: index,
        displayName: "label" in display && typeof display.label === "string" && display.label ? display.label : `Display ${index + 1}`,
        isPrimary: display.id === primaryId,
        scaleFactor: display.scaleFactor,
        png: source.thumbnail.toPNG(),
        bounds: {
          x: display.bounds.x,
          y: display.bounds.y,
          width: display.bounds.width,
          height: display.bounds.height
        },
        workArea: {
          x: display.workArea.x,
          y: display.workArea.y,
          width: display.workArea.width,
          height: display.workArea.height
        }
      });
    }
    return captured;
  }
  async syncPolicy() {
    this.syncing = true;
    this.publish();
    try {
      const response = await this.request("/api/v1/policy");
      const body = await response.json();
      if (!response.ok) throw await errorFrom(response, body);
      this.applyPolicy(policySchema.parse(body));
    } finally {
      this.syncing = false;
      this.publish();
    }
  }
  applyPolicy(parsed) {
    const fieldsKey = JSON.stringify({
      daily: parsed.dailyReportFields,
      weekly: parsed.weeklyReportFields
    });
    const fieldsChanged = fieldsKey !== this.reportFieldsKey;
    this.reportFieldsKey = fieldsKey;
    if (fieldsChanged) this.weeklyNoticeKey = "";
    const previous = this.policy;
    this.policy = parsed;
    this.lastSyncAt = (/* @__PURE__ */ new Date()).toISOString();
    const effect = policyTransition(previous, parsed, this.monitoring);
    if (effect.stop) {
      this.stop();
      this.message = "Screenshot capture was turned off by your organization.";
    } else if (effect.reschedule) {
      this.scheduleCapture();
    }
    this.publish();
    if (fieldsChanged) void this.remindReports();
  }
  async remindReports() {
    if (this.reminding || !this.profile || !this.accessToken || this.revoked || !this.policy) return;
    const dailyFields = this.policy.dailyReportFields ?? [];
    const weeklyFields = this.policy.weeklyReportFields ?? [];
    if (dailyFields.length === 0 && weeklyFields.length === 0) return;
    this.reminding = true;
    try {
      const daily = localDateKey();
      const weekly = weekStartKey();
      const response = await this.request(`/api/v1/reports/status?daily=${daily}&weekly=${weekly}`);
      const body = await response.json();
      if (!response.ok) return;
      this.dailySubmitted = Boolean(body.dailySubmitted);
      this.weeklySubmitted = Boolean(body.weeklySubmitted);
      this.dailyConfirmed = Boolean(body.dailyConfirmed);
      this.weeklyConfirmed = Boolean(body.weeklyConfirmed);
      this.dailyAnswers = Array.isArray(body.dailyAnswers) ? body.dailyAnswers : [];
      this.weeklyAnswers = Array.isArray(body.weeklyAnswers) ? body.weeklyAnswers : [];
      const now = Date.now();
      if (dailyFields.length > 0 && !this.dailySubmitted && now - this.lastDailyNotice >= 5 * 60 * 1e3) {
        this.notify("Please upload today's daily report.");
        this.lastDailyNotice = now;
      }
      if (weeklyFields.length > 0 && !this.weeklySubmitted && this.weeklyNoticeKey !== weekly) {
        this.notify("Please upload this week's report.");
        this.weeklyNoticeKey = weekly;
      }
      this.publish();
    } catch {
    } finally {
      this.reminding = false;
    }
  }
  connectRealtime() {
    this.socketStop = false;
    this.openRealtime();
  }
  disconnectRealtime() {
    this.socketStop = true;
    if (this.socketRetry) {
      clearTimeout(this.socketRetry);
      this.socketRetry = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    else if (socket) socket.close();
  }
  openRealtime() {
    if (this.socketStop || !this.accessToken || this.revoked) return;
    if (this.socketRetry) {
      clearTimeout(this.socketRetry);
      this.socketRetry = null;
    }
    if (this.socket) {
      const previous = this.socket;
      this.socket = null;
      previous.close();
    }
    const base = new URL(this.settings.apiUrl);
    const wsUrl = new URL("/api/v1/ws", base);
    wsUrl.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    wsUrl.searchParams.set("token", this.accessToken);
    const socket = new WebSocket(wsUrl);
    this.socket = socket;
    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.publish();
      void this.watchReceive();
    });
    socket.addEventListener("close", () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.publish();
      if (!this.socketStop && this.accessToken && !this.revoked) {
        this.socketRetry = setTimeout(() => this.openRealtime(), 3e3);
      }
    });
    socket.addEventListener("error", () => {
    });
    socket.addEventListener("message", (event) => {
      void this.onRealtimeMessage(String(event.data));
    });
  }
  async onRealtimeMessage(raw) {
    let message = null;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message?.type === "ping") {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: "pong" }));
      }
      return;
    }
    if (message?.type === "receive.pending" && message.request?.id) {
      await this.handleReceiveRequest(message.request.id);
      return;
    }
    if (message?.type === "policy" && message.policy) {
      const parsed = policySchema.safeParse(message.policy);
      if (parsed.success) this.applyPolicy(parsed.data);
    }
  }
  async watchReceive() {
    if (this.receiveChecking || !this.profile || !this.accessToken || this.revoked) return;
    this.receiveChecking = true;
    try {
      const response = await this.request("/api/v1/screenshot-receives/pending");
      const body = await response.json().catch(() => null);
      const requestId = body?.request?.id;
      if (!response.ok || !requestId) return;
      await this.handleReceiveRequest(requestId);
    } catch {
    } finally {
      this.receiveChecking = false;
    }
  }
  async handleReceiveRequest(requestId) {
    if (this.handledReceiveIds.has(requestId) || !this.accessToken || this.revoked) return;
    this.handledReceiveIds.add(requestId);
    try {
      const ack = await this.request(`/api/v1/screenshot-receives/${requestId}/respond`, {
        method: "POST",
        json: { accepted: true }
      });
      const ackBody = await ack.json().catch(() => null);
      if (!ack.ok || ackBody?.accepted !== true) {
        this.message = "The upload request is no longer waiting.";
        this.publish();
        return;
      }
      this.message = "Uploading screenshots for your administrator.";
      this.publish();
      if (this.uploading) this.pendingReceiveUpload = true;
      else await this.upload(false, 6);
    } catch {
      this.handledReceiveIds.delete(requestId);
    }
  }
  notify(body, title = brand$1.productName) {
    try {
      new electron.Notification({ title, body }).show();
    } catch {
    }
  }
  noteMissingFiles() {
    this.queue.markMissingFiles((file) => node_fs.existsSync(file));
  }
  async forgetOtherAccounts() {
    const deviceId = this.profile?.deviceId;
    if (!deviceId) return;
    const files = this.queue.discardOtherDevices(deviceId);
    await Promise.all(files.map((file) => promises.rm(file, { force: true })));
  }
  async applyRetention() {
    if (!this.policy) return;
    const rows = this.queue.listByStatus(["UPLOADED"]);
    for (const row of deletionCandidates(rows, this.policy, /* @__PURE__ */ new Date())) {
      if (row.encryptedFilePath) await promises.rm(row.encryptedFilePath, { force: true });
      this.queue.clearFile(row.id);
    }
  }
  refreshSession() {
    if (!this.refreshInflight) {
      this.refreshInflight = this.performRefresh().finally(() => {
        this.refreshInflight = null;
      });
    }
    return this.refreshInflight;
  }
  async performRefresh() {
    const refreshToken = await this.readRefreshToken();
    if (!refreshToken) throw sessionExpired();
    const response = await this.request("/api/v1/auth/refresh", {
      method: "POST",
      json: { refreshToken },
      anonymous: true
    });
    const body = await response.json();
    if (response.status === 403 && body.error?.code === errorCodes.DEVICE_REVOKED) {
      this.revoked = true;
      this.stop();
      throw new Error(body.error.message || "This device was revoked.");
    }
    if (response.status === 429) {
      throw new Error(body.error?.message || "Too many requests. Try again shortly.");
    }
    if (!response.ok || !body.accessToken || !body.refreshToken) {
      await promises.rm(this.refreshPath, { force: true });
      this.accessToken = null;
      throw sessionExpired();
    }
    this.accessToken = body.accessToken;
    await this.writeRefreshToken(body.refreshToken);
    if (!this.profile?.userEmail) {
      try {
        const me = await this.request("/api/v1/auth/me");
        if (me.ok) {
          const profile = await me.json();
          this.profile = {
            userName: profile.name,
            userEmail: profile.email,
            userRole: profile.role,
            organizationName: profile.organization.name,
            deviceId: profile.device?.id || this.profile?.deviceId || "",
            deviceName: profile.device?.name || this.profile?.deviceName || node_os.hostname()
          };
          await this.writeDeviceFile();
          await this.forgetOtherAccounts();
          this.noteMissingFiles();
        }
      } catch {
      }
    }
    if (!this.socketStop) this.openRealtime();
  }
  async request(pathname, init = {}) {
    const headers = {
      "x-screenvault-client": "desktop",
      "user-agent": `${brand$1.userAgent}/${appVersion}`,
      ...init.headers
    };
    if (!init.anonymous && this.accessToken) headers.authorization = `Bearer ${this.accessToken}`;
    let body;
    if (init.json !== void 0) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(init.json);
    } else if (init.body) {
      body = new Uint8Array(init.body);
    }
    const send = () => fetch(new URL(pathname, this.settings.apiUrl), {
      method: init.method ?? "GET",
      headers,
      body,
      signal: requestSignal(init.signal)
    });
    const response = await send();
    if (response.status !== 401 || init.anonymous || !this.accessToken) return response;
    try {
      await this.refreshSession();
    } catch {
      return response;
    }
    if (!this.accessToken) return response;
    headers.authorization = `Bearer ${this.accessToken}`;
    return send();
  }
  key() {
    const encrypted = node_fs.readFileSync(this.keyPath);
    if (!electron.safeStorage.isEncryptionAvailable()) {
      throw new Error(
        "The operating system secure store is unavailable, so screenshots cannot be encrypted."
      );
    }
    const encoded = electron.safeStorage.decryptString(encrypted);
    return Buffer.from(encoded, "base64");
  }
  async ensureLocalDevice() {
    const existing = await this.readJson(this.devicePath);
    const deviceId = existing?.deviceId || node_crypto.randomUUID();
    const deviceName = existing?.deviceName || node_os.hostname();
    const userName = existing?.userName?.trim() || "";
    if (!existing?.deviceId) {
      await promises.writeFile(this.devicePath, JSON.stringify({ deviceId, deviceName }), { mode: 384 });
    }
    if (!this.profile) {
      this.profile = {
        userName,
        userEmail: "",
        userRole: "",
        organizationName: "",
        deviceId,
        deviceName
      };
    }
  }
  async writeDeviceFile() {
    if (!this.profile?.deviceId) return;
    const userName = this.profile.userEmail ? this.profile.userName.trim() : "";
    await promises.writeFile(
      this.devicePath,
      JSON.stringify({
        deviceId: this.profile.deviceId,
        deviceName: this.profile.deviceName || node_os.hostname(),
        ...userName ? { userName } : {}
      }),
      { mode: 384 }
    );
  }
  async ensureKey() {
    if (!electron.safeStorage.isEncryptionAvailable()) {
      throw new Error(
        "The operating system secure store is unavailable, so screenshots cannot be encrypted."
      );
    }
    try {
      await promises.readFile(this.keyPath);
    } catch {
      const key = node_crypto.randomBytes(32).toString("base64");
      await atomicWriteFile(this.keyPath, electron.safeStorage.encryptString(key));
    }
  }
  async syncSessions() {
    if (!this.profile || !this.accessToken || this.revoked) return;
    const since = new Date(Date.now() - 62 * 24 * 60 * 60 * 1e3).toISOString();
    const sessions = this.queue.listSessions(since);
    if (sessions.length === 0) return;
    try {
      const response = await this.request("/api/v1/monitoring-sessions", {
        method: "POST",
        json: { sessions }
      });
      if (!response.ok) console.error("Monitored time could not be saved.", response.status);
    } catch (error) {
      console.error("Monitored time could not be saved.", error);
    }
  }
  flushSegment(options) {
    if (!this.sessionId || !this.segmentStartedAt) return;
    const now = Date.now();
    const delta = now - this.segmentStartedAt;
    const split = splitActiveTime(delta, electron.powerMonitor.getSystemIdleTime());
    this.accumulatedTrackedMs += split.activeMs;
    this.accumulatedIdleMs += split.inactiveMs;
    this.segmentStartedAt = this.monitoring && !options?.pause ? now : null;
    this.queue.recordSession(
      this.sessionId,
      new Date(now - delta).toISOString(),
      this.accumulatedTrackedMs,
      this.accumulatedIdleMs
    );
  }
  openSegmentSplit() {
    if (!this.segmentStartedAt) return { activeMs: 0, inactiveMs: 0 };
    return splitActiveTime(Date.now() - this.segmentStartedAt, electron.powerMonitor.getSystemIdleTime());
  }
  weekTotals() {
    const now = /* @__PURE__ */ new Date();
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    const weekday = monday.getDay();
    monday.setDate(monday.getDate() + (weekday === 0 ? -6 : 1 - weekday));
    const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    return labels.map((label, index) => {
      const start = new Date(monday);
      start.setDate(monday.getDate() + index);
      const end = new Date(start);
      end.setDate(start.getDate() + 1);
      const totals = this.queue.totalsBetween(start.toISOString(), end.toISOString());
      return {
        label,
        totalMs: totals.trackedMs + totals.idleMs,
        activeMs: totals.trackedMs,
        isToday: start.toDateString() === now.toDateString()
      };
    });
  }
  todayTotals() {
    const start = /* @__PURE__ */ new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return this.queue.totalsBetween(start.toISOString(), end.toISOString());
  }
  stopTimers() {
    if (this.captureTimer) clearTimeout(this.captureTimer);
  }
  async readSettings() {
    const stored = await this.readJson(this.settingsPath);
    return {
      ...defaultSettings(),
      ...stored,
      apiUrl: "http://192.168.132.46:8888"
    };
  }
  async readRefreshToken() {
    try {
      const encrypted = await promises.readFile(this.refreshPath);
      if (!electron.safeStorage.isEncryptionAvailable()) return null;
      return electron.safeStorage.decryptString(encrypted);
    } catch {
      return null;
    }
  }
  async writeRefreshToken(token) {
    if (!electron.safeStorage.isEncryptionAvailable()) {
      throw new Error("The operating system secure store is unavailable.");
    }
    await atomicWriteFile(this.refreshPath, electron.safeStorage.encryptString(token));
  }
  async readJson(file) {
    try {
      return JSON.parse(await promises.readFile(file, "utf8"));
    } catch {
      return null;
    }
  }
  async sweepTemporaryFiles(directory) {
    const entries = await promises.readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await this.sweepTemporaryFiles(full);
      else if (entry.name.endsWith(".tmp")) await promises.rm(full, { force: true });
    }
  }
  get settingsPath() {
    return path.join(this.userData, "settings.json");
  }
  get devicePath() {
    return path.join(this.userData, "device.json");
  }
  get refreshPath() {
    return path.join(this.userData, "refresh.bin");
  }
  get keyPath() {
    return path.join(this.userData, "device-key.bin");
  }
  get notePath() {
    return path.join(this.userData, "work-note.json");
  }
  get runStatePath() {
    return path.join(this.userData, "run-state.json");
  }
}
function uncleanExitReason(markedAt) {
  const bootAt = Date.now() - node_os.uptime() * 1e3;
  const marked = markedAt ? Date.parse(markedAt) : Number.NaN;
  if (!Number.isFinite(marked)) {
    return node_os.uptime() < 30 * 60 ? "shutdown" : "force_quit";
  }
  return marked < bootAt - 6e4 ? "shutdown" : "force_quit";
}
function localDateKey(date = /* @__PURE__ */ new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function sessionExpired() {
  const error = new Error("Session expired. Sign in again.");
  error.name = "SessionExpiredError";
  return error;
}
function requestSignal(signal) {
  const timeout = AbortSignal.timeout(12e4);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
function weekStartKey(date = /* @__PURE__ */ new Date()) {
  const copy = new Date(date);
  copy.setHours(12, 0, 0, 0);
  const day = copy.getDay();
  copy.setDate(copy.getDate() + (day === 0 ? -6 : 1 - day));
  return localDateKey(copy);
}
function currentPlatform() {
  if (node_os.platform() === "win32") return "WINDOWS";
  if (node_os.platform() === "darwin") return "MACOS";
  if (node_os.platform() === "linux") return "LINUX";
  return "UNKNOWN";
}
async function errorFrom(response, body) {
  const message = typeof body === "object" && body && "error" in body && typeof body.error === "object" && body.error && "message" in body.error ? String(body.error.message) : `Request failed (${response.status}).`;
  return new Error(message);
}
async function httpError(response, body) {
  if (response.status === 403) {
    const payload = body ?? await response.json().catch(() => null);
    if (typeof payload === "object" && payload && "error" in payload) {
      const error = payload.error;
      if (error.code === errorCodes.DEVICE_REVOKED) return new UploadHttpError(403);
    }
  }
  return new UploadHttpError(response.status);
}
const appIconPath = path$1.join(__dirname, "../../resources/icon.ico");
const tray16Path = path$1.join(__dirname, "../../resources/tray-16.png");
const tray32Path = path$1.join(__dirname, "../../resources/tray-32.png");
function appIcon() {
  return electron.nativeImage.createFromPath(appIconPath);
}
function trayImage() {
  const image = electron.nativeImage.createEmpty();
  image.addRepresentation({ scaleFactor: 1, buffer: node_fs.readFileSync(tray16Path) });
  image.addRepresentation({ scaleFactor: 2, buffer: node_fs.readFileSync(tray32Path) });
  return image;
}
class TrayController {
  tray = null;
  update(input) {
    if (!this.tray) {
      this.tray = new electron.Tray(input.icon);
      this.tray.on("click", input.onOpen);
      this.tray.on("double-click", input.onOpen);
    } else {
      this.tray.setImage(input.icon);
    }
    this.tray.setToolTip(`${brand$1.productName} — ${input.state.activityLabel}`);
    this.tray.setContextMenu(
      electron.Menu.buildFromTemplate([
        { label: brand$1.productName, enabled: false },
        { type: "separator" },
        {
          label: `Network Status: ${input.state.activity === "offline" ? "Offline" : "Online"}`,
          enabled: false
        },
        { type: "separator" },
        { label: `Open ${brand$1.productName}`, click: input.onOpen }
      ])
    );
  }
  destroy() {
    this.tray?.destroy();
    this.tray = null;
  }
}
const settingsPatch = zod.z.object({
  launchOnStartup: zod.z.boolean(),
  startMonitoringOnLaunch: zod.z.boolean(),
  minimizeToTray: zod.z.boolean(),
  showCaptureNotifications: zod.z.boolean(),
  shortcutEnabled: zod.z.boolean(),
  shortcut: zod.z.string().min(1).max(80),
  apiUrl: zod.z.string().url()
}).partial();
let window = null;
let quitting = false;
let systemExit = false;
let runtime;
function broadcast() {
  const state = runtime.snapshot();
  window?.webContents.send("state:updated", state);
  rebuildTray(state);
}
const tray = new TrayController();
function rebuildTray(state) {
  tray.update({
    state,
    icon: trayImage(),
    onOpen: () => showWindow()
  });
}
function showWindow() {
  if (!window || window.isDestroyed()) return;
  window.setSkipTaskbar(false);
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
function stayInTray() {
  if (quitting) return false;
  try {
    return runtime.snapshot().settings.minimizeToTray;
  } catch {
    return true;
  }
}
function hideToTray() {
  if (!window || window.isDestroyed()) return;
  window.setSkipTaskbar(true);
  window.hide();
}
async function createWindow() {
  window = new electron.BrowserWindow({
    width: 440,
    height: 640,
    minWidth: 400,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0c121c",
    title: brand$1.productName,
    icon: appIcon(),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  window.on("ready-to-show", () => window?.show());
  window.on("close", (event) => {
    if (!stayInTray()) return;
    event.preventDefault();
    hideToTray();
  });
  window.on("minimize", (event) => {
    if (!stayInTray()) return;
    event.preventDefault();
    hideToTray();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => {
    const current = window?.webContents.getURL();
    if (current && event.url !== current) event.preventDefault();
  });
  if (electron.app.isPackaged) {
    electron.session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; script-src 'self'"
          ]
        }
      });
    });
    await window.loadFile(path.join(__dirname, "../renderer/index.html"));
  } else if (process.env.ELECTRON_RENDERER_URL) {
    await loadDevServer(window, process.env.ELECTRON_RENDERER_URL);
  }
}
async function loadDevServer(target, url) {
  const candidates = [url];
  if (url.includes("localhost")) {
    candidates.push(url.replaceAll("localhost", "127.0.0.1"), url.replaceAll("localhost", "[::1]"));
  }
  let lastError;
  for (const candidate of candidates) {
    try {
      await target.loadURL(candidate);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The window could not load the interface.");
}
electron.app.setName(brand$1.productName);
electron.app.setPath("userData", path.join(electron.app.getPath("appData"), brand$1.dataDirName));
electron.app.setAppUserModelId("com.screenvault.desktop");
if (!electron.app.requestSingleInstanceLock()) {
  electron.app.quit();
} else {
  electron.app.on("second-instance", () => showWindow());
  electron.app.whenReady().then(async () => {
    electron.Menu.setApplicationMenu(null);
    runtime = new DesktopRuntime(electron.app.getPath("userData"), broadcast);
    await runtime.init();
    const { ipcMain } = await import("electron");
    ipcMain.handle("state:get", () => runtime.snapshot());
    ipcMain.handle("state:join", async (_event, payload) => {
      const body = zod.z.object({ name: zod.z.string().trim().min(1).max(120) }).parse(payload);
      await runtime.join(body.name);
      return runtime.snapshot();
    });
    ipcMain.handle("state:start", async () => {
      await runtime.start();
      return runtime.snapshot();
    });
    ipcMain.handle("state:stop", () => runtime.snapshot());
    ipcMain.handle("state:upload", async () => {
      await runtime.uploadNow();
      return runtime.snapshot();
    });
    ipcMain.handle("state:cancel-upload", () => {
      runtime.cancelUpload();
      return runtime.snapshot();
    });
    ipcMain.handle("state:work-note", async (_event, note) => {
      await runtime.setWorkNote(zod.z.string().parse(note));
      return runtime.snapshot();
    });
    ipcMain.handle("state:settings", async (_event, patch) => {
      await runtime.updateSettings(settingsPatch.parse(patch));
      return runtime.snapshot();
    });
    ipcMain.handle("state:retry", async () => {
      await runtime.retryFailed();
      return runtime.snapshot();
    });
    ipcMain.handle("reports:history", async (_event, payload) => {
      const body = zod.z.object({
        path: zod.z.string().regex(/^\/api\/v1\/reports\/mine(\?|$)/)
      }).parse(payload);
      return runtime.reportsCall(body.path);
    });
    ipcMain.handle("chat:call", async (_event, payload) => {
      const body = zod.z.object({
        method: zod.z.enum(["GET", "POST"]),
        path: zod.z.string().regex(/^\/api\/v1\/chat(\/|\?|$)/),
        json: zod.z.unknown().optional()
      }).parse(payload);
      return runtime.chatCall(body.method, body.path, body.json);
    });
    ipcMain.handle("payments:call", async (_event, payload) => {
      const body = zod.z.object({
        method: zod.z.enum(["GET", "POST", "PATCH"]),
        path: zod.z.string().regex(/^\/api\/v1\/payments(\/|\?|$)/),
        json: zod.z.unknown().optional()
      }).parse(payload);
      return runtime.paymentsCall(body.method, body.path, body.json);
    });
    ipcMain.handle("state:refresh-policy", async () => {
      await runtime.refreshPolicy();
      return runtime.snapshot();
    });
    ipcMain.handle("reports:image-upload", async (_event, payload) => {
      const body = zod.z.object({
        contentType: zod.z.enum(["image/png", "image/jpeg", "image/gif", "image/webp"]),
        data: zod.z.string().min(1).max(8e6)
      }).parse(payload);
      return runtime.uploadReportImage(body.contentType, body.data);
    });
    ipcMain.handle("reports:image-read", async (_event, payload) => {
      const body = zod.z.object({ path: zod.z.string().regex(/^\/api\/v1\/reports\/images\/[0-9a-f-]{36}$/i) }).parse(payload);
      return runtime.readReportImage(body.path);
    });
    ipcMain.handle("state:submit-report", async (_event, payload) => {
      const body = zod.z.object({
        kind: zod.z.enum(["DAILY", "WEEKLY"]),
        answers: zod.z.array(
          zod.z.object({
            fieldId: zod.z.string().uuid(),
            text: zod.z.string().trim().min(1).max(2e4)
          })
        ).max(20)
      }).parse(payload);
      await runtime.submitReport(body.kind, body.answers);
      return runtime.snapshot();
    });
    electron.Menu.setApplicationMenu(null);
    electron.app.setLoginItemSettings({ openAtLogin: runtime.snapshot().settings.launchOnStartup });
    await createWindow();
    broadcast();
  });
  electron.app.on("before-quit", (event) => {
    if (!systemExit) {
      event.preventDefault();
      hideToTray();
      return;
    }
    quitting = true;
    tray.destroy();
    runtime?.shutdown();
  });
  const beginSystemExit = () => {
    if (systemExit) return;
    systemExit = true;
    quitting = true;
    void runtime?.reportShutdown().catch(() => void 0);
    tray.destroy();
    runtime?.shutdown();
    electron.app.quit();
  };
  electron.app.on("session-end", () => beginSystemExit());
  electron.powerMonitor.on("shutdown", () => beginSystemExit());
  electron.app.on("window-all-closed", () => {
  });
}
