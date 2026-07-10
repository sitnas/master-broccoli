#!/usr/bin/env bash
# Setup automatico del Codespace: dipendenze + stack Docker + schema DB + dati demo.
set -e
cd "$(dirname "$0")/../backend"

echo "→ Configurazione ambiente"
cp -n .env.example .env

echo "→ Installazione dipendenze backend"
npm install --no-audit --no-fund

echo "→ Avvio Postgres + MinIO + Mailpit"
docker compose up -d

echo "→ Attesa Postgres…"
for i in $(seq 1 30); do
  docker compose exec -T postgres pg_isready -U workhub && break
  sleep 2
done

echo "→ Creazione schema DB"
npx prisma db push

echo "→ Seed dati demo"
npm run db:seed

echo ""
echo "══════════════════════════════════════════════════════"
echo " Setup completato. Per avviare l'API:"
echo "   cd backend && npm run dev"
echo ""
echo " Login demo:  admin@workhub.local / Admin123!"
echo " Email:       tab PORTS → porta 8025 (Mailpit)"
echo " File S3:     tab PORTS → porta 9001 (MinIO)"
echo "══════════════════════════════════════════════════════"
