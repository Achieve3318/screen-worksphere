export declare const orgRoles: readonly ["OWNER", "ADMIN", "MANAGER", "PAYMENT_MANAGER", "MEMBER"];
export type OrgRole = (typeof orgRoles)[number];
export declare const actions: readonly ["org:manage", "users:read", "users:write", "teams:write", "devices:read", "devices:revoke", "screenshots:read", "screenshots:delete", "policy:read", "policy:write", "audit:read", "finance:manage", "desktop:use"];
export type Action = (typeof actions)[number];
export declare function roleAllows(role: OrgRole, action: Action): boolean;
/**
 * Screenshot explorer access is the intersection of the role grant and the
 * organization allow-list. OWNER is required to remain on that list so an
 * organization cannot lock every administrator out of its own images.
 */
export declare function canReadScreenshots(role: OrgRole, accessRoles: readonly OrgRole[]): boolean;
