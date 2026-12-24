"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SPA_REWRITE_CODE = void 0;
/**
 * CloudFront Function (viewer-request) that rewrites extensionless SPA routes
 * to `/index.html`. Byte-identical to both consumer stacks; changing it changes
 * the CloudFront Function code (an in-place update, but not a no-op).
 */
exports.SPA_REWRITE_CODE = [
    "function handler(event) {",
    "  var request = event.request;",
    "  var uri = request.uri;",
    "  if (uri === '/' || uri.indexOf('.') === -1) {",
    "    request.uri = '/index.html';",
    "  }",
    "  return request;",
    "}",
].join("\n");
