/**
 * Product branding. Feature code should read these values instead of hard-coding
 * the working name. The encrypted-file magic is a format identifier; change it
 * only together with a format version bump.
 */
export declare const brand: {
    readonly productName: "WorkSphere";
    readonly productSlug: "screenvault";
    readonly fileExtension: "svault";
    readonly magic: "SVAULT1";
    readonly userAgent: "WorkSphereDesktop";
    readonly dataDirName: "ScreenVault";
};
export type Brand = typeof brand;
