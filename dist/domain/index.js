"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALIAS_AAAA_RECORD_ID = exports.ALIAS_A_RECORD_ID = exports.DOMAIN_CERTIFICATE_ID = exports.HOSTED_ZONE_ID = void 0;
exports.resolveCustomDomain = resolveCustomDomain;
exports.relativeRecordName = relativeRecordName;
exports.attachAliasRecords = attachAliasRecords;
// Optional custom domain: ACM certificate and Route53 CloudFront alias records (PRD-0002).
const cdk = __importStar(require("aws-cdk-lib"));
const acm = __importStar(require("aws-cdk-lib/aws-certificatemanager"));
const route53 = __importStar(require("aws-cdk-lib/aws-route53"));
const targets = __importStar(require("aws-cdk-lib/aws-route53-targets"));
exports.HOSTED_ZONE_ID = "HostedZone";
exports.DOMAIN_CERTIFICATE_ID = "DomainCertificate";
exports.ALIAS_A_RECORD_ID = "AliasARecord";
exports.ALIAS_AAAA_RECORD_ID = "AliasAaaaRecord";
function resolveHostedZone(scope, input) {
    if (input.hostedZoneId && input.hostedZoneName) {
        return route53.HostedZone.fromHostedZoneAttributes(scope, exports.HOSTED_ZONE_ID, {
            hostedZoneId: input.hostedZoneId,
            zoneName: input.hostedZoneName,
        });
    }
    if (input.lookupHostedZone && input.hostedZoneName) {
        return route53.HostedZone.fromLookup(scope, exports.HOSTED_ZONE_ID, { domainName: input.hostedZoneName });
    }
    return undefined;
}
/**
 * Resolve an optional custom domain for a CloudFront distribution. Returns `{}`
 * when `domainName` is omitted. Imports `certificateArn` when given, otherwise
 * creates a DNS-validated certificate when a hosted zone is available.
 */
function resolveCustomDomain(scope, input) {
    const domainName = input.domainName?.trim();
    if (!domainName)
        return {};
    const hostedZone = resolveHostedZone(scope, input);
    let certificate;
    if (input.certificateArn) {
        certificate = acm.Certificate.fromCertificateArn(scope, exports.DOMAIN_CERTIFICATE_ID, input.certificateArn);
    }
    else if (hostedZone) {
        const region = cdk.Stack.of(scope).region;
        if (!cdk.Token.isUnresolved(region) && region !== "us-east-1") {
            throw new Error(`CloudFront certificates must live in us-east-1; stack region is ${region}. Pass certificateArn for a us-east-1 certificate.`);
        }
        certificate = new acm.Certificate(scope, exports.DOMAIN_CERTIFICATE_ID, {
            domainName,
            validation: acm.CertificateValidation.fromDns(hostedZone),
        });
    }
    return { certificate, domainNames: certificate ? [domainName] : undefined, hostedZone };
}
/** Record name relative to the zone (`auth.example.com` in `example.com` gives `auth`). */
function relativeRecordName(domainName, zoneName) {
    return domainName.endsWith(`.${zoneName}`) ? domainName.slice(0, -(zoneName.length + 1)) : domainName;
}
/** Create Route53 A and AAAA alias records to `distribution` when both a domain and zone exist. */
function attachAliasRecords(scope, distribution, domainName, hostedZone) {
    if (!hostedZone || !domainName)
        return;
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    const recordName = relativeRecordName(domainName, hostedZone.zoneName);
    new route53.ARecord(scope, exports.ALIAS_A_RECORD_ID, { zone: hostedZone, recordName, target });
    new route53.AaaaRecord(scope, exports.ALIAS_AAAA_RECORD_ID, { zone: hostedZone, recordName, target });
}
