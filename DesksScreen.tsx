# backend/docker-compose.yml — stack di sviluppo completo (RNF-05)
# postgres → DB · minio → S3 compatibile locale · mailpit → SMTP finto con webmail
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: workhub
      POSTGRES_PASSWORD: workhub_dev_only
      POSTGRES_DB: workhub
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]

  minio:
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: workhub
      MINIO_ROOT_PASSWORD: workhub_dev_only
    ports:
      - "9000:9000"   # API S3
      - "9001:9001"   # console web (http://localhost:9001)
    volumes: [miniodata:/data]

  minio-init:
    image: minio/mc:latest
    depends_on: [minio]
    entrypoint: >
      /bin/sh -c "
      until mc alias set local http://minio:9000 workhub workhub_dev_only; do sleep 1; done;
      mc mb --ignore-existing local/workhub-media;
      exit 0"

  mailpit:
    image: axllent/mailpit:latest
    ports:
      - "1025:1025"   # SMTP
      - "8025:8025"   # webmail (http://localhost:8025) per vedere le email inviate

volumes:
  pgdata:
  miniodata:
