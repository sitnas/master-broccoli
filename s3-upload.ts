{
  "name": "WorkHub Dev",
  "image": "mcr.microsoft.com/devcontainers/typescript-node:20",
  "features": {
    "ghcr.io/devcontainers/features/docker-in-docker:2": {}
  },
  "forwardPorts": [3000, 8025, 9001],
  "portsAttributes": {
    "3000": { "label": "API WorkHub" },
    "8025": { "label": "Mailpit (email inviate)" },
    "9001": { "label": "MinIO console (file S3)" }
  },
  "postCreateCommand": "bash .devcontainer/setup.sh",
  "customizations": {
    "vscode": {
      "extensions": ["Prisma.prisma", "dbaeumer.vscode-eslint"]
    }
  }
}
