export declare const FORMAT_VERSION = 1;
export declare const ALGORITHM_AES_256_GCM = 1;
export declare class ScreenshotCryptoError extends Error {
    constructor(message: string);
}
export declare function sha256Hex(data: Buffer): string;
export declare function screenshotAad(screenshotId: string): Buffer;
export declare function assertDeviceKey(key: Buffer): void;
/**
 * Versioned container:
 * magic (8) | version u8 | algorithm u8 | nonceLen u8 | nonce | tagLen u8 | tag | ciphertext
 * A fresh random nonce is generated for every file. The auth tag covers the ciphertext and AAD.
 */
export declare function encryptScreenshot(plaintext: Buffer, key: Buffer, aad: Buffer): Buffer;
export declare function decryptScreenshot(file: Buffer, key: Buffer, aad: Buffer): Buffer;
export declare function readNonce(file: Buffer): Buffer;
