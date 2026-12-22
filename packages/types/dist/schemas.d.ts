import { z } from 'zod';
export declare const orgRoleSchema: z.ZodEnum<["OWNER", "ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"]>;
export declare const devicePlatformSchema: z.ZodEnum<["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]>;
export declare const captureModeSchema: z.ZodEnum<["ALL_DISPLAYS", "PRIMARY_ONLY"]>;
export declare const imageFormatSchema: z.ZodEnum<["WEBP", "JPEG"]>;
export declare const contentTypeSchema: z.ZodEnum<["image/webp", "image/jpeg"]>;
export declare const reportFieldSchema: z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
    label: string;
}, {
    id: string;
    label: string;
}>;
export declare const reportFieldsSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
    label: string;
}, {
    id: string;
    label: string;
}>, "many">;
export declare const reportKindSchema: z.ZodEnum<["DAILY", "WEEKLY"]>;
export declare const submitReportSchema: z.ZodObject<{
    kind: z.ZodEnum<["DAILY", "WEEKLY"]>;
    periodKey: z.ZodString;
    answers: z.ZodArray<z.ZodObject<{
        fieldId: z.ZodString;
        text: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        fieldId: string;
        text: string;
    }, {
        fieldId: string;
        text: string;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    kind: "DAILY" | "WEEKLY";
    periodKey: string;
    answers: {
        fieldId: string;
        text: string;
    }[];
}, {
    kind: "DAILY" | "WEEKLY";
    periodKey: string;
    answers: {
        fieldId: string;
        text: string;
    }[];
}>;
export declare const loginSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
}, {
    email: string;
    password: string;
}>;
export declare const refreshSchema: z.ZodObject<{
    refreshToken: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    refreshToken?: string | undefined;
}, {
    refreshToken?: string | undefined;
}>;
export declare const deviceDescriptorSchema: z.ZodObject<{
    name: z.ZodString;
    platform: z.ZodEnum<["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]>;
    osVersion: z.ZodString;
    appVersion: z.ZodString;
}, "strip", z.ZodTypeAny, {
    name: string;
    platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
    osVersion: string;
    appVersion: string;
}, {
    name: string;
    platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
    osVersion: string;
    appVersion: string;
}>;
export declare const enrollSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
} & {
    device: z.ZodObject<{
        name: z.ZodString;
        platform: z.ZodEnum<["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]>;
        osVersion: z.ZodString;
        appVersion: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }>;
    deviceId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}, {
    email: string;
    password: string;
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}>;
export declare const joinDeviceSchema: z.ZodObject<{
    name: z.ZodString;
    device: z.ZodObject<{
        name: z.ZodString;
        platform: z.ZodEnum<["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]>;
        osVersion: z.ZodString;
        appVersion: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }>;
    deviceId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    name: string;
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}, {
    name: string;
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}>;
export declare const claimDeviceSchema: z.ZodObject<{
    device: z.ZodObject<{
        name: z.ZodString;
        platform: z.ZodEnum<["WINDOWS", "MACOS", "LINUX", "UNKNOWN"]>;
        osVersion: z.ZodString;
        appVersion: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }, {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    }>;
    deviceId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}, {
    device: {
        name: string;
        platform: "WINDOWS" | "MACOS" | "LINUX" | "UNKNOWN";
        osVersion: string;
        appVersion: string;
    };
    deviceId?: string | undefined;
}>;
export declare const passwordSchema: z.ZodString;
export declare const registerSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodString;
    password: z.ZodString;
    teamId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
    name: string;
    teamId: string;
}, {
    email: string;
    password: string;
    name: string;
    teamId: string;
}>;
export declare const createUserSchema: z.ZodObject<{
    email: z.ZodString;
    name: z.ZodString;
    password: z.ZodString;
    role: z.ZodEnum<["ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"]>;
    teamIds: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
    name: string;
    role: "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER";
    teamIds?: string[] | undefined;
}, {
    email: string;
    password: string;
    name: string;
    role: "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER";
    teamIds?: string[] | undefined;
}>;
export declare const updateUserSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    email: z.ZodOptional<z.ZodString>;
    role: z.ZodOptional<z.ZodEnum<["ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"]>>;
    teamIds: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    email?: string | undefined;
    name?: string | undefined;
    role?: "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER" | undefined;
    teamIds?: string[] | undefined;
}, {
    email?: string | undefined;
    name?: string | undefined;
    role?: "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER" | undefined;
    teamIds?: string[] | undefined;
}>;
export declare const createTeamSchema: z.ZodObject<{
    name: z.ZodString;
}, "strip", z.ZodTypeAny, {
    name: string;
}, {
    name: string;
}>;
export declare const policySchema: z.ZodEffects<z.ZodObject<{
    captureEnabled: z.ZodBoolean;
    screenshotIntervalSeconds: z.ZodNumber;
    captureMode: z.ZodEnum<["ALL_DISPLAYS", "PRIMARY_ONLY"]>;
    format: z.ZodEnum<["WEBP", "JPEG"]>;
    quality: z.ZodNumber;
    maxWidth: z.ZodUnion<[z.ZodLiteral<2560>, z.ZodLiteral<1920>, z.ZodLiteral<1440>, z.ZodNull]>;
    manualUploadAllowed: z.ZodBoolean;
    automaticUploadEnabled: z.ZodBoolean;
    automaticUploadIntervalMinutes: z.ZodNumber;
    uploadOnlyOnUnmeteredNetwork: z.ZodBoolean;
    deleteAfterUpload: z.ZodBoolean;
    localRetentionDays: z.ZodNumber;
    maxLocalStorageGB: z.ZodNumber;
    serverRetentionDays: z.ZodUnion<[z.ZodLiteral<30>, z.ZodLiteral<60>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<365>, z.ZodNull]>;
    pauseCaptureWhileLocked: z.ZodBoolean;
    idleDetectionEnabled: z.ZodBoolean;
    idleThresholdMinutes: z.ZodNumber;
    excludedApplications: z.ZodArray<z.ZodString, "many">;
    screenshotAccessRoles: z.ZodArray<z.ZodEnum<["OWNER", "ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"]>, "many">;
    dailyReportFields: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        id: string;
        label: string;
    }, {
        id: string;
        label: string;
    }>, "many">>;
    weeklyReportFields: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        id: string;
        label: string;
    }, {
        id: string;
        label: string;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    captureEnabled: boolean;
    screenshotIntervalSeconds: number;
    captureMode: "ALL_DISPLAYS" | "PRIMARY_ONLY";
    format: "WEBP" | "JPEG";
    quality: number;
    maxWidth: 2560 | 1920 | 1440 | null;
    manualUploadAllowed: boolean;
    automaticUploadEnabled: boolean;
    automaticUploadIntervalMinutes: number;
    uploadOnlyOnUnmeteredNetwork: boolean;
    deleteAfterUpload: boolean;
    localRetentionDays: number;
    maxLocalStorageGB: number;
    serverRetentionDays: 30 | 60 | 365 | 90 | 180 | null;
    pauseCaptureWhileLocked: boolean;
    idleDetectionEnabled: boolean;
    idleThresholdMinutes: number;
    excludedApplications: string[];
    screenshotAccessRoles: ("OWNER" | "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER")[];
    dailyReportFields: {
        id: string;
        label: string;
    }[];
    weeklyReportFields: {
        id: string;
        label: string;
    }[];
}, {
    captureEnabled: boolean;
    screenshotIntervalSeconds: number;
    captureMode: "ALL_DISPLAYS" | "PRIMARY_ONLY";
    format: "WEBP" | "JPEG";
    quality: number;
    maxWidth: 2560 | 1920 | 1440 | null;
    manualUploadAllowed: boolean;
    automaticUploadEnabled: boolean;
    automaticUploadIntervalMinutes: number;
    uploadOnlyOnUnmeteredNetwork: boolean;
    deleteAfterUpload: boolean;
    localRetentionDays: number;
    maxLocalStorageGB: number;
    serverRetentionDays: 30 | 60 | 365 | 90 | 180 | null;
    pauseCaptureWhileLocked: boolean;
    idleDetectionEnabled: boolean;
    idleThresholdMinutes: number;
    excludedApplications: string[];
    screenshotAccessRoles: ("OWNER" | "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER")[];
    dailyReportFields?: {
        id: string;
        label: string;
    }[] | undefined;
    weeklyReportFields?: {
        id: string;
        label: string;
    }[] | undefined;
}>, {
    captureEnabled: boolean;
    screenshotIntervalSeconds: number;
    captureMode: "ALL_DISPLAYS" | "PRIMARY_ONLY";
    format: "WEBP" | "JPEG";
    quality: number;
    maxWidth: 2560 | 1920 | 1440 | null;
    manualUploadAllowed: boolean;
    automaticUploadEnabled: boolean;
    automaticUploadIntervalMinutes: number;
    uploadOnlyOnUnmeteredNetwork: boolean;
    deleteAfterUpload: boolean;
    localRetentionDays: number;
    maxLocalStorageGB: number;
    serverRetentionDays: 30 | 60 | 365 | 90 | 180 | null;
    pauseCaptureWhileLocked: boolean;
    idleDetectionEnabled: boolean;
    idleThresholdMinutes: number;
    excludedApplications: string[];
    screenshotAccessRoles: ("OWNER" | "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER")[];
    dailyReportFields: {
        id: string;
        label: string;
    }[];
    weeklyReportFields: {
        id: string;
        label: string;
    }[];
}, {
    captureEnabled: boolean;
    screenshotIntervalSeconds: number;
    captureMode: "ALL_DISPLAYS" | "PRIMARY_ONLY";
    format: "WEBP" | "JPEG";
    quality: number;
    maxWidth: 2560 | 1920 | 1440 | null;
    manualUploadAllowed: boolean;
    automaticUploadEnabled: boolean;
    automaticUploadIntervalMinutes: number;
    uploadOnlyOnUnmeteredNetwork: boolean;
    deleteAfterUpload: boolean;
    localRetentionDays: number;
    maxLocalStorageGB: number;
    serverRetentionDays: 30 | 60 | 365 | 90 | 180 | null;
    pauseCaptureWhileLocked: boolean;
    idleDetectionEnabled: boolean;
    idleThresholdMinutes: number;
    excludedApplications: string[];
    screenshotAccessRoles: ("OWNER" | "ADMIN" | "MANAGER" | "PAYMENT_MANAGER" | "MEMBER")[];
    dailyReportFields?: {
        id: string;
        label: string;
    }[] | undefined;
    weeklyReportFields?: {
        id: string;
        label: string;
    }[] | undefined;
}>;
export declare const screenshotItemSchema: z.ZodObject<{
    screenshotId: z.ZodString;
    captureEventId: z.ZodString;
    displayId: z.ZodString;
    displayIndex: z.ZodNumber;
    displayName: z.ZodNullable<z.ZodString>;
    width: z.ZodNumber;
    height: z.ZodNumber;
    originalWidth: z.ZodNumber;
    originalHeight: z.ZodNumber;
    scaleFactor: z.ZodNumber;
    fileSize: z.ZodNumber;
    checksum: z.ZodString;
    contentType: z.ZodEnum<["image/webp", "image/jpeg"]>;
    capturedAt: z.ZodString;
    timezone: z.ZodString;
    workNote: z.ZodNullable<z.ZodString>;
    activeApp: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    activeWindow: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    idle: z.ZodBoolean;
    activeMs: z.ZodOptional<z.ZodNumber>;
    intervalMs: z.ZodOptional<z.ZodNumber>;
    encryptionVersion: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    screenshotId: string;
    captureEventId: string;
    displayId: string;
    displayIndex: number;
    displayName: string | null;
    width: number;
    height: number;
    originalWidth: number;
    originalHeight: number;
    scaleFactor: number;
    fileSize: number;
    checksum: string;
    contentType: "image/webp" | "image/jpeg";
    capturedAt: string;
    timezone: string;
    workNote: string | null;
    idle: boolean;
    encryptionVersion: number;
    activeApp?: string | null | undefined;
    activeWindow?: string | null | undefined;
    activeMs?: number | undefined;
    intervalMs?: number | undefined;
}, {
    screenshotId: string;
    captureEventId: string;
    displayId: string;
    displayIndex: number;
    displayName: string | null;
    width: number;
    height: number;
    originalWidth: number;
    originalHeight: number;
    scaleFactor: number;
    fileSize: number;
    checksum: string;
    contentType: "image/webp" | "image/jpeg";
    capturedAt: string;
    timezone: string;
    workNote: string | null;
    idle: boolean;
    encryptionVersion: number;
    activeApp?: string | null | undefined;
    activeWindow?: string | null | undefined;
    activeMs?: number | undefined;
    intervalMs?: number | undefined;
}>;
export declare const uploadSessionSchema: z.ZodObject<{
    items: z.ZodArray<z.ZodObject<{
        screenshotId: z.ZodString;
        captureEventId: z.ZodString;
        displayId: z.ZodString;
        displayIndex: z.ZodNumber;
        displayName: z.ZodNullable<z.ZodString>;
        width: z.ZodNumber;
        height: z.ZodNumber;
        originalWidth: z.ZodNumber;
        originalHeight: z.ZodNumber;
        scaleFactor: z.ZodNumber;
        fileSize: z.ZodNumber;
        checksum: z.ZodString;
        contentType: z.ZodEnum<["image/webp", "image/jpeg"]>;
        capturedAt: z.ZodString;
        timezone: z.ZodString;
        workNote: z.ZodNullable<z.ZodString>;
        activeApp: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        activeWindow: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        idle: z.ZodBoolean;
        activeMs: z.ZodOptional<z.ZodNumber>;
        intervalMs: z.ZodOptional<z.ZodNumber>;
        encryptionVersion: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        screenshotId: string;
        captureEventId: string;
        displayId: string;
        displayIndex: number;
        displayName: string | null;
        width: number;
        height: number;
        originalWidth: number;
        originalHeight: number;
        scaleFactor: number;
        fileSize: number;
        checksum: string;
        contentType: "image/webp" | "image/jpeg";
        capturedAt: string;
        timezone: string;
        workNote: string | null;
        idle: boolean;
        encryptionVersion: number;
        activeApp?: string | null | undefined;
        activeWindow?: string | null | undefined;
        activeMs?: number | undefined;
        intervalMs?: number | undefined;
    }, {
        screenshotId: string;
        captureEventId: string;
        displayId: string;
        displayIndex: number;
        displayName: string | null;
        width: number;
        height: number;
        originalWidth: number;
        originalHeight: number;
        scaleFactor: number;
        fileSize: number;
        checksum: string;
        contentType: "image/webp" | "image/jpeg";
        capturedAt: string;
        timezone: string;
        workNote: string | null;
        idle: boolean;
        encryptionVersion: number;
        activeApp?: string | null | undefined;
        activeWindow?: string | null | undefined;
        activeMs?: number | undefined;
        intervalMs?: number | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    items: {
        screenshotId: string;
        captureEventId: string;
        displayId: string;
        displayIndex: number;
        displayName: string | null;
        width: number;
        height: number;
        originalWidth: number;
        originalHeight: number;
        scaleFactor: number;
        fileSize: number;
        checksum: string;
        contentType: "image/webp" | "image/jpeg";
        capturedAt: string;
        timezone: string;
        workNote: string | null;
        idle: boolean;
        encryptionVersion: number;
        activeApp?: string | null | undefined;
        activeWindow?: string | null | undefined;
        activeMs?: number | undefined;
        intervalMs?: number | undefined;
    }[];
}, {
    items: {
        screenshotId: string;
        captureEventId: string;
        displayId: string;
        displayIndex: number;
        displayName: string | null;
        width: number;
        height: number;
        originalWidth: number;
        originalHeight: number;
        scaleFactor: number;
        fileSize: number;
        checksum: string;
        contentType: "image/webp" | "image/jpeg";
        capturedAt: string;
        timezone: string;
        workNote: string | null;
        idle: boolean;
        encryptionVersion: number;
        activeApp?: string | null | undefined;
        activeWindow?: string | null | undefined;
        activeMs?: number | undefined;
        intervalMs?: number | undefined;
    }[];
}>;
export declare const completeScreenshotSchema: z.ZodObject<{
    checksum: z.ZodString;
}, "strip", z.ZodTypeAny, {
    checksum: string;
}, {
    checksum: string;
}>;
export declare const monitoringSessionSchema: z.ZodObject<{
    id: z.ZodString;
    startedAt: z.ZodString;
    endedAt: z.ZodString;
    trackedMs: z.ZodNumber;
    idleMs: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    id: string;
    startedAt: string;
    endedAt: string;
    trackedMs: number;
    idleMs: number;
}, {
    id: string;
    startedAt: string;
    endedAt: string;
    trackedMs: number;
    idleMs: number;
}>;
export declare const monitoringSessionsSchema: z.ZodObject<{
    sessions: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        startedAt: z.ZodString;
        endedAt: z.ZodString;
        trackedMs: z.ZodNumber;
        idleMs: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        id: string;
        startedAt: string;
        endedAt: string;
        trackedMs: number;
        idleMs: number;
    }, {
        id: string;
        startedAt: string;
        endedAt: string;
        trackedMs: number;
        idleMs: number;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    sessions: {
        id: string;
        startedAt: string;
        endedAt: string;
        trackedMs: number;
        idleMs: number;
    }[];
}, {
    sessions: {
        id: string;
        startedAt: string;
        endedAt: string;
        trackedMs: number;
        idleMs: number;
    }[];
}>;
export declare const captureActivityQuerySchema: z.ZodObject<{
    from: z.ZodString;
    to: z.ZodString;
    timeZone: z.ZodEffects<z.ZodString, string, string>;
    userId: z.ZodOptional<z.ZodString>;
    deviceId: z.ZodOptional<z.ZodString>;
    teamId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    from: string;
    to: string;
    timeZone: string;
    deviceId?: string | undefined;
    teamId?: string | undefined;
    userId?: string | undefined;
}, {
    from: string;
    to: string;
    timeZone: string;
    deviceId?: string | undefined;
    teamId?: string | undefined;
    userId?: string | undefined;
}>;
export declare const deleteScreenshotsRangeSchema: z.ZodObject<{
    userId: z.ZodString;
    date: z.ZodString;
    timeZone: z.ZodEffects<z.ZodString, string, string>;
    hour: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
}, "strip", z.ZodTypeAny, {
    date: string;
    timeZone: string;
    userId: string;
    hour?: number | null | undefined;
}, {
    date: string;
    timeZone: string;
    userId: string;
    hour?: number | null | undefined;
}>;
export declare const captureEventQuerySchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
    from: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodString>;
    userId: z.ZodOptional<z.ZodString>;
    deviceId: z.ZodOptional<z.ZodString>;
    teamId: z.ZodOptional<z.ZodString>;
    display: z.ZodOptional<z.ZodString>;
    order: z.ZodDefault<z.ZodEnum<["asc", "desc"]>>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    order: "asc" | "desc";
    deviceId?: string | undefined;
    teamId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    userId?: string | undefined;
    cursor?: string | undefined;
    display?: string | undefined;
}, {
    deviceId?: string | undefined;
    teamId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    userId?: string | undefined;
    cursor?: string | undefined;
    limit?: number | undefined;
    display?: string | undefined;
    order?: "asc" | "desc" | undefined;
}>;
export declare const auditQuerySchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
    action: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    cursor?: string | undefined;
    action?: string | undefined;
}, {
    cursor?: string | undefined;
    limit?: number | undefined;
    action?: string | undefined;
}>;
export declare const errorCodes: {
    readonly VALIDATION_ERROR: "VALIDATION_ERROR";
    readonly UNAUTHORIZED: "UNAUTHORIZED";
    readonly FORBIDDEN: "FORBIDDEN";
    readonly NOT_FOUND: "NOT_FOUND";
    readonly CONFLICT: "CONFLICT";
    readonly DEVICE_REVOKED: "DEVICE_REVOKED";
    readonly USER_DISABLED: "USER_DISABLED";
    readonly RATE_LIMITED: "RATE_LIMITED";
    readonly PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE";
    readonly CHECKSUM_MISMATCH: "CHECKSUM_MISMATCH";
    readonly CAPTURE_DISABLED: "CAPTURE_DISABLED";
};
export type ErrorCode = (typeof errorCodes)[keyof typeof errorCodes];
export type LoginInput = z.infer<typeof loginSchema>;
export type EnrollInput = z.infer<typeof enrollSchema>;
export type JoinDeviceInput = z.infer<typeof joinDeviceSchema>;
export type ClaimDeviceInput = z.infer<typeof claimDeviceSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export declare const paymentAssetSchema: z.ZodEnum<["USDT" | "USDC", ...("USDT" | "USDC")[]]>;
export declare const paymentNetworkSchema: z.ZodEnum<["BNB" | "TRC" | "ERC" | "BASE", ...("BNB" | "TRC" | "ERC" | "BASE")[]]>;
export declare const createPaymentRequestSchema: z.ZodEffects<z.ZodObject<{
    address: z.ZodString;
    asset: z.ZodEnum<["USDT" | "USDC", ...("USDT" | "USDC")[]]>;
    network: z.ZodEnum<["BNB" | "TRC" | "ERC" | "BASE", ...("BNB" | "TRC" | "ERC" | "BASE")[]]>;
    assigneeUserId: z.ZodString;
    amount: z.ZodString;
    notes: z.ZodDefault<z.ZodString>;
    file: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        contentType: z.ZodEnum<["image/png", "image/jpeg", "image/webp", "application/pdf"]>;
        dataBase64: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    }, {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    }>>;
}, "strip", z.ZodTypeAny, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    address: string;
    asset: "USDT" | "USDC";
    assigneeUserId: string;
    amount: string;
    notes: string;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
}, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    address: string;
    asset: "USDT" | "USDC";
    assigneeUserId: string;
    amount: string;
    notes?: string | undefined;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
}>, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    address: string;
    asset: "USDT" | "USDC";
    assigneeUserId: string;
    amount: string;
    notes: string;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
}, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    address: string;
    asset: "USDT" | "USDC";
    assigneeUserId: string;
    amount: string;
    notes?: string | undefined;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
}>;
export declare const createIncomeSchema: z.ZodEffects<z.ZodObject<{
    asset: z.ZodEnum<["USDT" | "USDC", ...("USDT" | "USDC")[]]>;
    network: z.ZodEnum<["BNB" | "TRC" | "ERC" | "BASE", ...("BNB" | "TRC" | "ERC" | "BASE")[]]>;
    recipientKind: z.ZodEnum<["BOSS", "USER"]>;
    recipientUserId: z.ZodOptional<z.ZodString>;
    amount: z.ZodString;
    notes: z.ZodDefault<z.ZodString>;
    source: z.ZodDefault<z.ZodEnum<["USER", "BOSS"]>>;
    txUrl: z.ZodOptional<z.ZodString>;
    file: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        contentType: z.ZodEnum<["image/png", "image/jpeg", "image/webp", "application/pdf"]>;
        dataBase64: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    }, {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    }>>;
}, "strip", z.ZodTypeAny, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    asset: "USDT" | "USDC";
    amount: string;
    notes: string;
    recipientKind: "BOSS" | "USER";
    source: "BOSS" | "USER";
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
    recipientUserId?: string | undefined;
    txUrl?: string | undefined;
}, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    asset: "USDT" | "USDC";
    amount: string;
    recipientKind: "BOSS" | "USER";
    notes?: string | undefined;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
    recipientUserId?: string | undefined;
    source?: "BOSS" | "USER" | undefined;
    txUrl?: string | undefined;
}>, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    asset: "USDT" | "USDC";
    amount: string;
    notes: string;
    recipientKind: "BOSS" | "USER";
    source: "BOSS" | "USER";
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
    recipientUserId?: string | undefined;
    txUrl?: string | undefined;
}, {
    network: "BNB" | "TRC" | "ERC" | "BASE";
    asset: "USDT" | "USDC";
    amount: string;
    recipientKind: "BOSS" | "USER";
    notes?: string | undefined;
    file?: {
        name: string;
        contentType: "image/webp" | "image/jpeg" | "image/png" | "application/pdf";
        dataBase64: string;
    } | undefined;
    recipientUserId?: string | undefined;
    source?: "BOSS" | "USER" | undefined;
    txUrl?: string | undefined;
}>;
export declare const updatePaymentStatusSchema: z.ZodEffects<z.ZodObject<{
    status: z.ZodEnum<["PENDING", "APPROVED", "PAID"]>;
    txUrl: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    status: "PENDING" | "APPROVED" | "PAID";
    txUrl?: string | undefined;
}, {
    status: "PENDING" | "APPROVED" | "PAID";
    txUrl?: string | undefined;
}>, {
    status: "PENDING" | "APPROVED" | "PAID";
    txUrl?: string | undefined;
}, {
    status: "PENDING" | "APPROVED" | "PAID";
    txUrl?: string | undefined;
}>;
export declare const updateIncomeStatusSchema: z.ZodObject<{
    status: z.ZodEnum<["PENDING", "PM_CONFIRMED", "SENT_TO_BOSS", "CONFIRMED"]>;
}, "strip", z.ZodTypeAny, {
    status: "PENDING" | "PM_CONFIRMED" | "SENT_TO_BOSS" | "CONFIRMED";
}, {
    status: "PENDING" | "PM_CONFIRMED" | "SENT_TO_BOSS" | "CONFIRMED";
}>;
export declare const financeQuerySchema: z.ZodObject<{
    from: z.ZodString;
    to: z.ZodString;
    user: z.ZodOptional<z.ZodString>;
    date: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    from: string;
    to: string;
    date?: string | undefined;
    user?: string | undefined;
}, {
    from: string;
    to: string;
    date?: string | undefined;
    user?: string | undefined;
}>;
export declare const financeEntrySchema: z.ZodObject<{
    date: z.ZodString;
    userName: z.ZodString;
    currency: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    note: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    income: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    outcome: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    date: string;
    userName: string;
    currency: string;
    note: string;
    income?: string | null | undefined;
    outcome?: string | null | undefined;
}, {
    date: string;
    userName: string;
    currency?: string | undefined;
    note?: string | undefined;
    income?: string | null | undefined;
    outcome?: string | null | undefined;
}>;
export declare const paymentSummaryQuerySchema: z.ZodObject<{
    weekFrom: z.ZodString;
    weekTo: z.ZodString;
    monthFrom: z.ZodString;
    monthTo: z.ZodString;
}, "strip", z.ZodTypeAny, {
    weekFrom: string;
    weekTo: string;
    monthFrom: string;
    monthTo: string;
}, {
    weekFrom: string;
    weekTo: string;
    monthFrom: string;
    monthTo: string;
}>;
export type PolicyInput = z.infer<typeof policySchema>;
export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;
export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;
export type FinanceEntryInput = z.infer<typeof financeEntrySchema>;
export type FinanceQuery = z.infer<typeof financeQuerySchema>;
export type ReportField = z.infer<typeof reportFieldSchema>;
export type SubmitReportInput = z.infer<typeof submitReportSchema>;
export type ScreenshotItemInput = z.infer<typeof screenshotItemSchema>;
export type UploadSessionInput = z.infer<typeof uploadSessionSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CaptureEventQuery = z.infer<typeof captureEventQuerySchema>;
