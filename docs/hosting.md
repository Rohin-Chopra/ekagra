# Hosting options

"Hosting" covers three separate questions, and they have different answers:

1. **Where do my tasks live?** Your markdown files, and how they sync between machines.
2. **Where does the public site live?** The landing page and the live demo.
3. **Can I reach my real tasks from anywhere?** The `ekagra ui` web UI on another device.

---

## 1. Your tasks

The default is local only: `~/.ekagra`, never uploaded anywhere. That's the point of the project.

If you use more than one machine, point `EKAGRA_DIR` at a synced folder:

| Option | How | Good for | Watch out for |
|---|---|---|---|
| **Local only** (default) | Nothing to do | One machine, maximum privacy | No backup unless you add one |
| **Private git repo** | `ekagra init --git`, `EKAGRA_GIT_COMMIT=1`, push on a schedule | Full history, any machine, review changes in PRs | Pulls and pushes are manual or scripted |
| **iCloud / Dropbox / OneDrive** | `export EKAGRA_DIR=~/Library/Mobile\ Documents/.../ekagra` | Zero-effort sync between Macs | The lockfile only protects one machine. Editing on two machines within seconds of each other can create conflicted copies |
| **Syncthing** | Sync `~/.ekagra` peer to peer | No cloud provider at all | Same conflict caveat as cloud folders |
| **Obsidian vault** | Set `EKAGRA_DIR` to a folder inside the vault | Tasks next to your notes, and Obsidian mobile can edit them | Obsidian plugins that rewrite checkboxes could add their own metadata |

**Recommendation:** use a private git repo if you care about history, or iCloud if you only care about convenience.

---

## 2. The public site (landing page and demo)

The site is fully static: `npm run build:site` produces `site/dist`. The demo runs the real core in the browser, with sample data stored in `localStorage`, so it needs no backend on any host.

| Host | Setup effort | Cost | Custom domain and TLS | Infra as code | Notes |
|---|---|---|---|---|---|
| **AWS S3 + CloudFront** (chosen) | Medium | Cents per month | ACM, automatic | Pulumi (`infra/`) | DNS for `rohinchopra.com` is already in Route 53, so everything lives in one account. Full control over headers and caching |
| **GitHub Pages** | Lowest | Free | Yes (CNAME), automatic TLS | Workflow YAML only | Simplest choice for an open-source project. Can't set custom security headers |
| **Vercel** | Low | Free (hobby) | Yes | Pulumi has a Vercel provider | `rohinchopra.com` is already on the account. Preview deploys for every PR |
| **Cloudflare Pages** | Low | Free | Yes | Pulumi / Terraform | Fastest global edge. Would need the subdomain delegated or a CNAME |
| **Netlify** | Low | Free tier | Yes | Terraform provider | Similar to Vercel |
| **GCP** | Medium–high | Low, but a load balancer is about US$18/month | Managed certs | Pulumi | Firebase Hosting is the simple path. Cloud Storage + HTTPS LB + Cloud CDN is the "proper" path, but overkill for a static page |

**Why AWS here:** the DNS is already in Route 53, the stack is small (bucket, CDN, cert, two records), it costs almost nothing, and it shows the infrastructure as code alongside the project.

**If you just want it up today:** GitHub Pages with a `CNAME` record works in 10 minutes, and you can move to the Pulumi stack later.

---

## 3. Reaching your real tasks remotely

`ekagra ui` deliberately binds to `127.0.0.1` and has **no login**. Don't expose it to the internet with a port forward or a public host. Anyone who found it could read and edit your tasks.

By default it also rejects any request whose `Host` isn't `127.0.0.1` or `localhost`, which blocks DNS-rebinding attacks. When a private proxy forwards a different hostname, allow exactly that name with `--allow-host`.

Safe ways to use it from a phone or another machine:

| Option | Effort | How |
|---|---|---|
| **Tailscale** (recommended) | 5 minutes | `ekagra ui --no-open --allow-host mymac.your-tailnet.ts.net`, then `tailscale serve 4321`. Only your own devices can reach it, over HTTPS |
| **SSH tunnel** | 1 minute | `ssh -L 4321:127.0.0.1:4321 your-machine`, then open `http://127.0.0.1:4321` |
| **Cloudflare Tunnel + Access** | 20 minutes | `ekagra ui --allow-host tasks.yourdomain.com` behind Cloudflare Access (Google/GitHub SSO). Only safe with Access in front of it |

### A hosted, multi-user version?

That would be a different product. It would need real authentication, per-user storage (this is where SQLite or Postgres would come in), an encrypted sync protocol, and a privacy policy. It's possible later behind the `TaskStore` interface, but it isn't a hosting decision. It's a product decision, and it gives up the local-first promise for those users.
