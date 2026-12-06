# Site infrastructure

Pulumi (TypeScript) stack for **https://ekagra.rohinchopra.com**: the landing page and the live demo.

| Piece | Resource |
|---|---|
| Storage | Private S3 bucket (public access fully blocked, bucket-owner-enforced) |
| CDN | CloudFront with Origin Access Control, HTTP/2 + HTTP/3, IPv6, all edge locations (incl. Australia) |
| TLS | ACM certificate in `us-east-1`, DNS-validated |
| DNS | A + AAAA alias records in the existing `rohinchopra.com` Route 53 zone (looked up, not managed) |
| Headers | HSTS, CSP, `X-Frame-Options: DENY`, `nosniff`, referrer policy |
| Routing | CloudFront Function: `/demo` → `/demo/` → `/demo/index.html`; missing pages → `/404.html` |

There's no Lambda, no database and no server. Running cost is cents per month: an S3 bucket plus CloudFront requests. The ACM certificate is free.

## First deploy

```bash
# repo root
npm ci && npm run build:site

cd infra
npm ci
pulumi login                     # Pulumi Cloud, or: pulumi login s3://your-state-bucket
pulumi stack init prod           # config is already in Pulumi.prod.yaml
pulumi preview
pulumi up
```

Your AWS credentials need access to Route 53 (the `rohinchopra.com` zone), ACM, S3 and CloudFront. The first `up` takes about 5 minutes while the certificate validates and CloudFront deploys.

> `rohinchopra.com` is added to Vercel as an external domain, but its nameservers are Route 53, so DNS for the subdomain is managed here. This stack only adds `ekagra.*` records and doesn't touch anything else in the zone.

## Updating

Run `npm run build:site` then `pulumi up`. Only the changed files are re-uploaded. HTML is cached for 5 minutes and other assets for a day, so you don't need a cache invalidation.

## CI deploys (optional)

`.github/workflows/deploy-site.yml` deploys on every push to `main` that touches the site. It needs two repo secrets:

- `AWS_DEPLOY_ROLE_ARN`: an IAM role that GitHub can assume through OIDC (no access keys). Its trust policy should be restricted to `repo:Rohin-Chopra/ekagra:environment:production`.
- `PULUMI_ACCESS_TOKEN`: only needed if you use Pulumi Cloud for state.

## Tear down

```bash
pulumi destroy
```
