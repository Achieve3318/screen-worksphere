/** Exponential backoff with up to 20% jitter. `random` is injectable for tests. */
export declare function backoffMs(attempt: number, random?: number): number;
export type UploadFailureClass = 'auth' | 'forbidden' | 'too_large' | 'rate' | 'transient' | 'conflict' | 'fatal';
export declare function classifyHttpStatus(status: number): UploadFailureClass;
export declare function isTrustedApiUrl(value: string): boolean;
