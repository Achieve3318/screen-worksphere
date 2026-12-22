/** Drops secrets and image payloads before an audit record is stored. */
export declare function sanitizeAuditMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> | undefined;
