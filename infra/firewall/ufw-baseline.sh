#!/usr/bin/env bash
set -euo pipefail

# FoodLoop Pilot VM UFW Firewall Baseline (T3.7, docs/DEPLOYMENT.md §3)
# Exposes ONLY SSH (22/tcp, rate-limited), HTTP (80/tcp), and HTTPS (443/tcp).
# PostgreSQL (5432), API (4000), and Web (3000) remain strictly on the internal Docker bridge network.

ufw --force reset
ufw default deny incoming
ufw default allow outgoing

# Rate-limited SSH (ensure key-only auth in /etc/ssh/sshd_config before enabling)
ufw limit 22/tcp comment "SSH key-only rate-limited"
ufw allow 80/tcp comment "Caddy HTTP -> HTTPS redirect & ACME"
ufw allow 443/tcp comment "Caddy HTTPS TLS"
ufw allow 443/udp comment "Caddy HTTP/3 QUIC"

ufw --force enable
ufw status verbose
