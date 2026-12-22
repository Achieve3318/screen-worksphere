import type { ReactNode } from 'react';
export declare function Mark({ size }: {
    size?: number;
}): import("react").JSX.Element;
export declare function Wordmark(): import("react").JSX.Element;
export declare function StatusDot({ tone, children, }: {
    tone: 'ok' | 'warn' | 'danger' | 'idle';
    children: ReactNode;
}): import("react").JSX.Element;
