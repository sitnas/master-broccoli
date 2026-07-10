# backend/.env.example — copiare in .env: questi valori funzionano SUBITO con
# il docker-compose incluso (postgres + minio + mailpit). In produzione:
# rimuovere S3_ENDPOINT e usare credenziali AWS/SMTP reali.
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://workhub:workhub_dev_only@localhost:5432/workhub
JWT_ACCESS_SECRET=dev-only-access-secret-change-me-32chars!!
JWT_REFRESH_SECRET=dev-only-refresh-secret-change-me-32char!!
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
AWS_REGION=eu-south-1
AWS_S3_BUCKET=workhub-media
AWS_ACCESS_KEY_ID=workhub
AWS_SECRET_ACCESS_KEY=workhub_dev_only
S3_ENDPOINT=http://localhost:9000
S3_PRESIGN_TTL_SECONDS=300
SMTP_URL=smtp://localhost:1025
MAIL_FROM=noreply@workhub.local
