/**
 * CloudFront Function (viewer-request) that rewrites extensionless SPA routes
 * to `/index.html`. Byte-identical to both consumer stacks; changing it changes
 * the CloudFront Function code (an in-place update, but not a no-op).
 */
export declare const SPA_REWRITE_CODE: string;
