/**
 * ekagra.rohinchopra.com — static landing page + live demo.
 *
 *   Route 53 (existing rohinchopra.com zone)
 *     └─ A/AAAA alias → CloudFront (HTTPS, HTTP/2+3, security headers, /dir → /dir/index.html)
 *                          └─ private S3 bucket via Origin Access Control
 *   ACM certificate in us-east-1 (CloudFront requirement), validated by DNS in the same zone.
 *
 * Build the site first:  (cd .. && npm run build:site)
 * Then:                  pulumi up
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";

const config = new pulumi.Config();
const zoneName = config.get("zoneName") ?? "rohinchopra.com";
const subdomain = config.get("subdomain") ?? "ekagra";
const siteDir = path.resolve(config.get("siteDir") ?? "../site/dist");
const fqdn = `${subdomain}.${zoneName}`;
const tags = { project: "ekagra", managedBy: "pulumi" };

if (!fs.existsSync(path.join(siteDir, "index.html"))) {
  throw new Error(`No built site at ${siteDir}. Run \`npm run build:site\` in the repo root first.`);
}

// ---------- DNS zone (already exists; looked up, not managed) ----------
const zone = aws.route53.getZoneOutput({ name: zoneName, privateZone: false });

// ---------- TLS certificate (must be in us-east-1 for CloudFront) ----------
const cert = new aws.acm.Certificate("cert", {
  region: "us-east-1",
  domainName: fqdn,
  validationMethod: "DNS",
  tags,
});

const validationRecord = new aws.route53.Record("cert-validation", {
  zoneId: zone.zoneId,
  name: cert.domainValidationOptions[0].resourceRecordName,
  type: cert.domainValidationOptions[0].resourceRecordType,
  records: [cert.domainValidationOptions[0].resourceRecordValue],
  ttl: 300,
  allowOverwrite: true,
});

const certValidation = new aws.acm.CertificateValidation("cert-validation", {
  region: "us-east-1",
  certificateArn: cert.arn,
  validationRecordFqdns: [validationRecord.fqdn],
});

// ---------- Private bucket ----------
const bucket = new aws.s3.Bucket("site", { forceDestroy: true, tags });

new aws.s3.BucketPublicAccessBlock("site", {
  bucket: bucket.id,
  blockPublicAcls: true,
  blockPublicPolicy: true,
  ignorePublicAcls: true,
  restrictPublicBuckets: true,
});

new aws.s3.BucketOwnershipControls("site", {
  bucket: bucket.id,
  rule: { objectOwnership: "BucketOwnerEnforced" },
});

// ---------- Upload the built site ----------
const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

for (const file of walk(siteDir)) {
  const key = path.relative(siteDir, file).split(path.sep).join("/");
  const ext = path.extname(file).toLowerCase();
  new aws.s3.BucketObjectv2(`obj:${key}`, {
    bucket: bucket.id,
    key,
    source: new pulumi.asset.FileAsset(file),
    contentType: CONTENT_TYPES[ext] ?? "application/octet-stream",
    // HTML is short-lived so deploys show up within minutes without an invalidation.
    cacheControl: ext === ".html" ? "public, max-age=300, must-revalidate" : "public, max-age=86400",
  });
}

// ---------- CloudFront ----------
const oac = new aws.cloudfront.OriginAccessControl("site", {
  description: `OAC for ${fqdn}`,
  originAccessControlOriginType: "s3",
  signingBehavior: "always",
  signingProtocol: "sigv4",
});

// S3 (via OAC) has no directory indexes: map /demo → /demo/ and /demo/ → /demo/index.html.
const rewrite = new aws.cloudfront.Function("dir-index", {
  runtime: "cloudfront-js-2.0",
  publish: true,
  comment: "Directory index rewrite for ekagra site",
  code: `function handler(event) {
  var req = event.request;
  var uri = req.uri;
  if (uri.endsWith("/")) { req.uri = uri + "index.html"; return req; }
  if (uri.indexOf(".", uri.lastIndexOf("/")) === -1) {
    return { statusCode: 301, statusDescription: "Moved Permanently", headers: { location: { value: uri + "/" } } };
  }
  return req;
}`,
});

const headers = new aws.cloudfront.ResponseHeadersPolicy("security", {
  comment: `Security headers for ${fqdn}`,
  securityHeadersConfig: {
    strictTransportSecurity: { accessControlMaxAgeSec: 63072000, includeSubdomains: false, preload: false, override: true },
    contentTypeOptions: { override: true },
    frameOptions: { frameOption: "DENY", override: true },
    referrerPolicy: { referrerPolicy: "strict-origin-when-cross-origin", override: true },
    contentSecurityPolicy: {
      contentSecurityPolicy:
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      override: true,
    },
  },
});

const CACHING_OPTIMIZED = "658327ea-f89d-4fab-a63d-7e88639e58f6"; // AWS managed cache policy
const originId = "s3-site";

const cdn = new aws.cloudfront.Distribution("site", {
  enabled: true,
  isIpv6Enabled: true,
  httpVersion: "http2and3",
  comment: fqdn,
  aliases: [fqdn],
  defaultRootObject: "index.html",
  priceClass: "PriceClass_All", // includes Australian edge locations
  origins: [{ originId, domainName: bucket.bucketRegionalDomainName, originAccessControlId: oac.id }],
  defaultCacheBehavior: {
    targetOriginId: originId,
    viewerProtocolPolicy: "redirect-to-https",
    allowedMethods: ["GET", "HEAD"],
    cachedMethods: ["GET", "HEAD"],
    compress: true,
    cachePolicyId: CACHING_OPTIMIZED,
    responseHeadersPolicyId: headers.id,
    functionAssociations: [{ eventType: "viewer-request", functionArn: rewrite.arn }],
  },
  // A private bucket answers 403 for missing keys; show the 404 page for both.
  customErrorResponses: [
    { errorCode: 403, responseCode: 404, responsePagePath: "/404.html", errorCachingMinTtl: 60 },
    { errorCode: 404, responseCode: 404, responsePagePath: "/404.html", errorCachingMinTtl: 60 },
  ],
  restrictions: { geoRestriction: { restrictionType: "none" } },
  viewerCertificate: {
    acmCertificateArn: certValidation.certificateArn,
    sslSupportMethod: "sni-only",
    minimumProtocolVersion: "TLSv1.2_2021",
  },
  tags,
});

// Only this distribution may read the bucket.
new aws.s3.BucketPolicy("site", {
  bucket: bucket.id,
  policy: pulumi.jsonStringify({
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "AllowCloudFrontRead",
        Effect: "Allow",
        Principal: { Service: "cloudfront.amazonaws.com" },
        Action: "s3:GetObject",
        Resource: pulumi.interpolate`${bucket.arn}/*`,
        Condition: { StringEquals: { "AWS:SourceArn": cdn.arn } },
      },
    ],
  }),
});

// ---------- DNS records for the subdomain ----------
for (const type of ["A", "AAAA"]) {
  new aws.route53.Record(`alias-${type}`, {
    zoneId: zone.zoneId,
    name: fqdn,
    type,
    aliases: [{ name: cdn.domainName, zoneId: cdn.hostedZoneId, evaluateTargetHealth: false }],
  });
}

export const url = `https://${fqdn}`;
export const bucketName = bucket.id;
export const distributionId = cdn.id;
export const cloudfrontDomain = cdn.domainName;
