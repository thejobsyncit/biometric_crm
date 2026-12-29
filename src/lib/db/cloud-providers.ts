// src/lib/db/cloud-providers.ts
// Catalog of Cloud PostgreSQL & Cloud Database providers with provider-specific connection fields.

export type CloudDbProviderId =
  | "supabase"
  | "neon"
  | "aws_rds"
  | "gcp_cloud_sql"
  | "azure_postgres"
  | "railway"
  | "render"
  | "digitalocean"
  | "aiven"
  | "cockroachdb"
  | "vercel_postgres"
  | "cloudflare_d1"
  | "turso_libsql"
  | "custom_postgres";

export type DbInputMode =
  | "cloudflare_d1"
  | "supabase"
  | "uri_only"
  | "host_port_creds"
  | "turso"
  | "custom";

export interface CloudDbProviderMeta {
  id: CloudDbProviderId;
  label: string;
  group: "Cloud PostgreSQL" | "Edge & SQLite" | "Custom";
  engine: "cloudflare_d1" | "http_sql_bridge" | "postgres_http" | "turso_libsql";
  inputMode: DbInputMode;
  defaultPort?: number;
  defaultSslMode?: "require" | "verify-full" | "prefer" | "disable";
  uriPlaceholder?: string;
  hostPlaceholder?: string;
  helperText: string;
}

export const CLOUD_DB_PROVIDERS: CloudDbProviderMeta[] = [
  // Cloud PostgreSQL Providers
  {
    id: "supabase",
    label: "Supabase (Cloud PostgreSQL)",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "supabase",
    defaultPort: 5432,
    defaultSslMode: "require",
    uriPlaceholder: "postgresql://postgres.[ref]:[PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
    helperText:
      "For 100% Direct Zero-SaaS-Storage mode (no company data saved in GoJobSync DB + auto 22-table creation), paste your Supabase Personal Access Token (sbp_...) + Project URL.",
  },
  {
    id: "neon",
    label: "Neon (Serverless PostgreSQL)",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 5432,
    defaultSslMode: "require",
    uriPlaceholder: "postgresql://neondb_owner:[PASSWORD]@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
    helperText: "Paste your Neon Pooled DATABASE_URL. Validated live via Neon's Serverless HTTPS SQL endpoint.",
  },
  {
    id: "aws_rds",
    label: "AWS RDS / Aurora PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "host_port_creds",
    defaultPort: 5432,
    defaultSslMode: "require",
    hostPlaceholder: "mydb.xxxxxxxxxxxx.ap-south-1.rds.amazonaws.com",
    helperText: "Enter AWS RDS Endpoint, Port (5432), Database Name, Master Username, Password & SSL Mode.",
  },
  {
    id: "gcp_cloud_sql",
    label: "Google Cloud SQL (PostgreSQL)",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "host_port_creds",
    defaultPort: 5432,
    defaultSslMode: "require",
    hostPlaceholder: "34.93.x.x or project:asia-south1:instance",
    helperText: "Enter Cloud SQL Public IP / Instance Connection Name, Port (5432), Database, User & Password.",
  },
  {
    id: "azure_postgres",
    label: "Azure Database for PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "host_port_creds",
    defaultPort: 5432,
    defaultSslMode: "require",
    hostPlaceholder: "myserver.postgres.database.azure.com",
    helperText: "Enter Azure Flexible Server host, Port (5432), Database, Admin Username & Password (SSL required).",
  },
  {
    id: "railway",
    label: "Railway PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 5432,
    defaultSslMode: "require",
    uriPlaceholder: "postgresql://postgres:[PASSWORD]@roundhouse.proxy.rlwy.net:12345/railway",
    helperText: "Paste the public DATABASE_URL from your Railway PostgreSQL service Variables tab.",
  },
  {
    id: "render",
    label: "Render PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 5432,
    defaultSslMode: "require",
    uriPlaceholder: "postgresql://user:[PASSWORD]@dpg-xxxx.singapore-postgres.render.com/dbname",
    helperText: "Paste the External Database URL from your Render PostgreSQL dashboard (SSL required).",
  },
  {
    id: "digitalocean",
    label: "DigitalOcean Managed PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "host_port_creds",
    defaultPort: 25060,
    defaultSslMode: "require",
    hostPlaceholder: "db-postgresql-blr1-xxxxx-do-user-xxx.db.ondigitalocean.com",
    helperText: "Enter DigitalOcean Managed PG Host, Port (25060), Database (defaultdb), User (doadmin) & Password.",
  },
  {
    id: "aiven",
    label: "Aiven for PostgreSQL",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 12345,
    defaultSslMode: "require",
    uriPlaceholder: "postgres://avnadmin:[PASSWORD]@pg-xxxx.aivencloud.com:12345/defaultdb?sslmode=require",
    helperText: "Paste your Aiven Service URI from the Aiven Console Overview page.",
  },
  {
    id: "cockroachdb",
    label: "CockroachDB Cloud (PostgreSQL)",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 26257,
    defaultSslMode: "verify-full",
    uriPlaceholder: "postgresql://user:[PASSWORD]@cluster-1234.cockroachlabs.cloud:26257/defaultdb?sslmode=verify-full",
    helperText: "Paste your CockroachDB Cloud connection string (Port 26257, sslmode=verify-full).",
  },
  {
    id: "vercel_postgres",
    label: "Vercel / Prisma Postgres",
    group: "Cloud PostgreSQL",
    engine: "postgres_http",
    inputMode: "uri_only",
    defaultPort: 5432,
    defaultSslMode: "require",
    uriPlaceholder: "postgresql://default:[PASSWORD]@ep-xxxx.postgres.vercel-storage.com:5432/verceldb?sslmode=require",
    helperText: "Paste your POSTGRES_URL / DATABASE_URL from Vercel Storage or Prisma Postgres.",
  },
  // Edge & SQLite Providers
  {
    id: "cloudflare_d1",
    label: "Cloudflare D1 (Edge SQLite)",
    group: "Edge & SQLite",
    engine: "cloudflare_d1",
    inputMode: "cloudflare_d1",
    helperText: "Enter your Cloudflare Account ID, D1 Database UUID, and D1 Edit API Token (validated live).",
  },
  {
    id: "turso_libsql",
    label: "Turso / libSQL Cloud",
    group: "Edge & SQLite",
    engine: "turso_libsql",
    inputMode: "turso",
    uriPlaceholder: "https://my-company-org.turso.io",
    helperText: "Enter your Turso Database URL (https:// or libsql://) and Auth Token (validated live).",
  },
  // Custom
  {
    id: "custom_postgres",
    label: "Custom Self-Hosted PostgreSQL / HTTP SQL Bridge",
    group: "Custom",
    engine: "http_sql_bridge",
    inputMode: "custom",
    defaultPort: 5432,
    defaultSslMode: "prefer",
    uriPlaceholder: "https://db-bridge.company.com/query or postgresql://user:pass@host:5432/db",
    helperText: "Connect via an HTTPS SQL Bridge URL + Bearer Token, or a custom PostgreSQL URI.",
  },
];

export function getCloudProviderMeta(id?: string | null): CloudDbProviderMeta {
  return (
    CLOUD_DB_PROVIDERS.find((p) => p.id === id) ??
    CLOUD_DB_PROVIDERS[0]
  );
}
