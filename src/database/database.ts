import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

dotenv.config({ path: "backend/.env" });

function getEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();

    if (value) {
      return value;
    }
  }

  return undefined;
}

function getBoolean(value: string | undefined, defaultValue = false): boolean {
  if (value === undefined) return defaultValue;

  return ["true", "1", "yes", "required"].includes(
    value.trim().toLowerCase()
  );
}

const isProduction = process.env.NODE_ENV === "production";

const dbHost = getEnv("DB_HOST", "db_host");
const dbUser = getEnv("DB_USER", "db_user");
const dbPassword = getEnv("DB_PASSWORD", "db_password");
const dbName = getEnv("DB_NAME", "db_name");
const dbPort = Number(getEnv("DB_PORT", "db_port") || 3306);

if (!dbHost || !dbUser || !dbPassword || !dbName) {
  throw new Error(
    "Konfigurasi basis data belum lengkap. Periksa DB_HOST, DB_USER, DB_PASSWORD, dan DB_NAME."
  );
}

if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error("DB_PORT tidak valid.");
}

const useSsl = getBoolean(
  getEnv("DB_SSL", "db_ssl"),
  dbHost.includes("aivencloud.com")
);

let sslConfig: mysql.PoolOptions["ssl"];

if (useSsl) {
  const caCert = getEnv("DB_CA_CERT", "db_ca_cert");

  if (caCert) {
    const certificate = caCert.includes("-----BEGIN CERTIFICATE-----")
      ? caCert.replace(/\\n/g, "\n")
      : fs.readFileSync(
          path.isAbsolute(caCert)
            ? caCert
            : path.resolve(process.cwd(), caCert),
          "utf8"
        );

    sslConfig = {
      ca: certificate,
      rejectUnauthorized: true,
    };
  } else if (isProduction) {
    throw new Error(
      "DB_CA_CERT wajib diisi saat DB_SSL aktif di produksi."
    );
  } else {
    sslConfig = {
      rejectUnauthorized: true,
    };
  }
}

const db = mysql.createPool({
  host: dbHost,
  user: dbUser,
  password: dbPassword,
  database: dbName,
  port: dbPort,
  ssl: sslConfig,
  waitForConnections: true,
  connectionLimit: 3,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

export default db;
