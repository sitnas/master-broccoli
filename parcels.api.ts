# WorkHub — App Aziendale Modulare

Monorepo: app React Native (Expo) + backend NestJS + PostgreSQL/Prisma + S3.
4 moduli attivabili per sede: Digital Reception · Parcheggi · Parcel Service · Desk Booking.
Target: ~20 sedi, fino a 10.000 utenti. Lingue: IT/EN/ES.

## Prova online senza installare nulla (GitHub Codespaces)
1. Crea una repository su GitHub e caricaci il contenuto di questo zip
   (anche via web: "uploading an existing file", trascinando le cartelle).
2. Sulla pagina della repo: pulsante verde **Code → Codespaces → Create codespace**.
3. Attendi il setup automatico (~3-4 min: la configurazione in `.devcontainer/`
   installa le dipendenze, avvia Postgres/MinIO/Mailpit e carica i dati demo).
4. Nel terminale: `cd backend && npm run dev`
5. Tab **PORTS**: apri la porta 3000 per l'API, la **8025** per vedere le email
   inviate (Mailpit), la **9001** per i file caricati (MinIO).
6. Prova dal terminale con i comandi curl della sezione seguente, con i login demo.

Gratuito con un account GitHub standard (60 ore/mese incluse).

## Stato di verifica
Backend e mobile superano `tsc --noEmit` (TypeScript strict) senza errori.
La cache offline usa AES-256-GCM reale (@noble/ciphers) e gli upload S3 passano
da `FileSystem.uploadAsync` (l'approccio affidabile in React Native).
Non verificato in questo pacchetto: l'esecuzione end-to-end (richiede `prisma generate`
e i container Docker sulla tua macchina — passi qui sotto).

## Avvio rapido (prova locale, ~10 minuti)
```bash
cd backend
cp .env.example .env        # i valori di default funzionano con il compose incluso
npm install
docker compose up -d        # postgres + minio (S3 locale) + mailpit (SMTP finto)
npx prisma migrate dev --name init
npm run db:seed             # crea sede, utenti demo, posti, scrivanie
npm run dev                 # API su http://localhost:3000/api/v1
```
Login demo: `admin@workhub.local / Admin123!` (anche manager@/reception@/employee@workhub.local).
Email inviate visibili su http://localhost:8025 (Mailpit) · file S3 su http://localhost:9001 (MinIO, workhub/workhub_dev_only).

Prova immediata via curl:
```bash
TOKEN=$(curl -s localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"employee@workhub.local","password":"Employee123!"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["accessToken"])')
curl -s localhost:3000/api/v1/parking/availability -H "Authorization: Bearer $TOKEN"
curl -s localhost:3000/api/v1/parking/bookings -X POST \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"bookingDate\":\"$(date +%F)\"}"
```

App mobile:
```bash
cd mobile && npm install
EXPO_PUBLIC_API_URL=http://<IP-del-tuo-pc>:3000/api/v1 npx expo run:android   # o run:ios
```
⚠️ Serve un development build (`expo run:*`), NON Expo Go: camera ed encrypted
storage sono moduli nativi. In alternativa, per una prova veloce della sola UI,
sostituire temporaneamente `react-native-encrypted-storage` con `expo-secure-store`
in `src/core/auth/token-storage.ts` (stessa interfaccia get/set/remove).

## Struttura
```
workhub/
├── docs/
│   ├── 01-prd.md                     # PRD: obiettivi, use case, RF/RNF
│   ├── 02-permissions-matrix.md      # Matrice Sede × Ruolo × Modulo + modello dinamico
│   ├── 03-api-spec.openapi.yaml      # Specifica API completa
│   ├── 04-user-flows.md              # Flussi + casi limite richiesti
│   └── 05-onboarding-guide.md        # Setup, convention, "come aggiungere il 5° modulo"
├── backend/
│   ├── docker-compose.yml            # Postgres 16 locale
│   ├── .env.example                  # Config via env (validate all'avvio)
│   ├── prisma/
│   │   ├── schema.prisma             # ★ Modello dati completo (indici, UNIQUE, TTL)
│   │   └── seed.ts                   # Permessi di default (poi modificabili da UI)
│   └── src/
│       ├── main.ts · app.module.ts
│       ├── core/
│       │   ├── config/env.validation.ts
│       │   ├── prisma/               # PrismaService
│       │   ├── auth/                 # JWT guard, CurrentUser, tipi sessione
│       │   ├── permissions/          # ★ ModuleAccessGuard + cache RolePermissions
│       │   ├── audit/                # Audit trail append-only
│       │   └── s3/                   # Presigned URLs (upload/download/delete)
│       ├── modules/
│       │   ├── auth/                 # Login/refresh/me, JWT strategy, matrice permessi in sessione
│       │   ├── users/                # Provisioning da anagrafica esterna + audit + riassegnazione sede
│       │   ├── branches/             # Feature flag (Super Admin), toggle pacchi, posti/scrivanie
│       │   ├── external-employees/   # ★ MOCK anagrafica esterna (contratto stabile)
│       │   ├── host-companies/       # GDPR obbligatorio by-design (NOT NULL)
│       │   ├── reception/            # Check-in/out, presigned, email GDPR
│       │   ├── parking/              # ★ Finestra rolling Europe/Rome + concorrenza UNIQUE
│       │   ├── parcels/              # Stati, outbox notifiche, registro indipendente
│       │   ├── desks/                # ★ Conflitto FULL_DAY vs slot in SERIALIZABLE
│       │   └── mail/                 # Outbox retry/backoff + trasporto SMTP + template hbs it/en/es
│       └── jobs/
│           ├── retention.job.ts      # ★ Tutti i TTL (2 anni / 7gg / 30gg con toggle)
│           └── parcel-reminder.job.ts
└── mobile/
    ├── app.json · package.json · tsconfig.json (strict)
    └── src/
        ├── core/
        │   ├── api/client.ts
        │   ├── auth/token-storage.ts # ★ JWT solo in Keychain/Keystore
        │   ├── i18n/                 # it/en/es dal primo commit
        │   ├── store/auth.store.ts   # Zustand (motivazione nel file)
        │   └── theme/                # ★ Breakpoint <600/600-900/>900dp + useBreakpoint
        ├── shared/ui/
        └── features/                 # Feature-First: UI/hooks/api/servizi separati
            ├── access/hooks/useModuleAccess.ts   # ★ ruolo × modules_enabled
            ├── dashboard/ui/DashboardScreen.tsx  # griglia adattiva 1/2/3 colonne
            ├── reception/
            │   ├── ui/CheckInScreen.tsx          # ★ 2 pannelli su chiosco >900dp
            │   ├── ui/DocumentCameraCapture.tsx  # camera, MAI galleria
            │   ├── ui/SignatureCanvas.tsx        # ★ firma SVG (motivazione nel file)
            │   ├── ui/HostCompanyPicker.tsx      # "+azienda" con GDPR bloccante
            │   └── services/                     # ★ cache offline CIFRATA + sync NetInfo
            ├── auth/ui/LoginScreen.tsx           # login → token in Keychain → sessione
            ├── parking/ui/ParkingScreen.tsx      # finestra rolling, prenota/annulla, 409 gestito
            ├── parcels/ui/ParcelsScreen.tsx      # registro, destinatari find-or-create, ritiro
            ├── desks/ui/DesksScreen.tsx          # griglia scrivanie × slot, conflitti dal server
            └── admin/ui/FeatureFlagsScreen.tsx   # switch moduli per sede (Super Admin)
```
Tutti i moduli elencati sono implementati; App.tsx monta auth gate, tab bar sui moduli visibili e listener di sync offline.

## Decisioni vincolanti (dove sono motivate)
- Zustand → `mobile/src/core/store/auth.store.ts`
- Prisma vs TypeORM → intestazione di `backend/prisma/schema.prisma`
- Firma SVG vs PNG → `SignatureCanvas.tsx`
- Cache offline cifrata → `offline-checkin-cache.ts`
- Permessi dinamici + cache 60s → `permissions-cache.service.ts`
- Finestra parcheggi CALCOLATA (niente job di apertura) → `parking-window.util.ts`
- HostCompanies ≠ ParcelRecipients: nessuna FK tra loro (schema + note nei service)
