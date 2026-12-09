# 0001. Domain, registrar and DNS

- Status: Accepted
- Date: 2026-10-31
- Deciders: Owner (+ agent)

## Context
ARGIVA has no domain yet. Customers are in India first and international later. The infrastructure budget is under ₹1000 a month.

## Options considered
- Registrars: GoDaddy, BigRock, Cloudflare Registrar. Cloudflare sells at cost, but its .in support was a concern. GoDaddy and BigRock are familiar to the owner.
- DNS: the registrar's own DNS, or Cloudflare free DNS with its CDN.

## Decision
- Primary domain `argivasilvers.com`. `argivasilvers.in` redirects to it.
- Registrar: GoDaddy or BigRock, at the owner's choice.
- Nameservers move to Cloudflare (free) for DNS, CDN, TLS and caching.

## Update, 2026-12-09

The registrar actually used is **Hostinger** (domain only, no hosting plan), bought on 2026-12-08 for a 3-year term. Nameservers moved to Cloudflare as decided above. Because Cloud Run in Mumbai has no domain mapping, the route from the domain to the site is a Cloudflare Worker: see [0020](0020-cloudflare-worker-in-front-of-cloud-run.md). Cloudflare's cache is not used for pages for now (the Worker never caches), so the cold-start point under Consequences does not apply yet.

## Consequences
- Watch renewal prices; first-year discounts often hide higher renewal fees.
- Cloudflare sits in front of every environment, and its cached catalog pages hide Cloud Run cold starts (see [0003](0003-cloud-hosting.md)).
- Domains live only in config, never in code (see [0012](0012-config-driven.md)).
- TODO(owner): trademark search on IP India, class 14, before buying the domain.
