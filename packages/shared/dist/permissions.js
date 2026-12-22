export const orgRoles = ['OWNER', 'ADMIN', 'MANAGER', 'PAYMENT_MANAGER', 'MEMBER'];
export const actions = [
    'org:manage',
    'users:read',
    'users:write',
    'teams:write',
    'devices:read',
    'devices:revoke',
    'screenshots:read',
    'screenshots:delete',
    'policy:read',
    'policy:write',
    'audit:read',
    'finance:manage',
    'desktop:use',
];
const grants = {
    OWNER: actions,
    ADMIN: [
        'users:read',
        'users:write',
        'teams:write',
        'devices:read',
        'devices:revoke',
        'screenshots:read',
        'screenshots:delete',
        'policy:read',
        'policy:write',
        'audit:read',
        'desktop:use',
    ],
    MANAGER: ['users:read', 'devices:read', 'screenshots:read', 'policy:read', 'desktop:use'],
    PAYMENT_MANAGER: ['policy:read', 'desktop:use', 'devices:read'],
    MEMBER: ['policy:read', 'desktop:use', 'devices:read'],
};
export function roleAllows(role, action) {
    return grants[role].includes(action);
}
/**
 * Screenshot explorer access is the intersection of the role grant and the
 * organization allow-list. OWNER is required to remain on that list so an
 * organization cannot lock every administrator out of its own images.
 */
export function canReadScreenshots(role, accessRoles) {
    return roleAllows(role, 'screenshots:read') && accessRoles.includes(role);
}
//# sourceMappingURL=permissions.js.map