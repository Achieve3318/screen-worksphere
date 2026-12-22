export declare const paymentAssets: readonly [{
    readonly id: "USDT";
    readonly label: "USDT";
}, {
    readonly id: "USDC";
    readonly label: "USDC";
}];
export declare const paymentNetworks: readonly [{
    readonly id: "BNB";
    readonly label: "BNB";
}, {
    readonly id: "TRC";
    readonly label: "TRC";
}, {
    readonly id: "ERC";
    readonly label: "ERC";
}, {
    readonly id: "BASE";
    readonly label: "BASE";
}];
export type PaymentAsset = (typeof paymentAssets)[number]['id'];
export type PaymentNetwork = (typeof paymentNetworks)[number]['id'];
export declare const networksForAsset: Record<PaymentAsset, readonly PaymentNetwork[]>;
