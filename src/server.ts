/// <reference path="./types/express.d.ts" />

import http from "http";
import dotenv from "dotenv";
import type { Application } from "express";
import { logError } from "./middlewares/error.middleware";

dotenv.config({ path: "backend/.env" });

// Memuat aplikasi setelah lingkungan tersedia
const app = (
  require("./application") as { default: Application }
).default;

const isVercel = Boolean(process.env.VERCEL);

// Vercel memakai aplikasi Express sebagai penangan REST. Socket.IO, migrasi, dan
// pengisi data awal tetap dijalankan hanya pada host Node persisten (non-Vercel).
if (!isVercel) {
  const { initSocket } = require("./sockets/notification.socket") as typeof import("./sockets/notification.socket");

  const port = Number(process.env.PORT || process.env.port) || 5000;
  const server = http.createServer(app);

  initSocket(server);

  async function startServer(): Promise<void> {
    try {
      const { initializeDatabase } = require("./database/migrate") as typeof import("./database/migrate");
      const { seedAdmin } = require("./database/seeders/admin.seeder") as typeof import("./database/seeders/admin.seeder");

      await initializeDatabase();
      console.log("Basis data berhasil diinisialisasi.");

      await seedAdmin();

      server.listen(port, () => {
        console.log(`DapurKita API berjalan di port ${port}`);
        console.log(`Akses lokal: http://localhost:${port}`);
      });
    } catch (error) {
      logError("Gagal menjalankan server:", error);
      process.exit(1);
    }
  }

  void startServer();
}

// Vercel mendeteksi Express melalui module.exports = app (tipe: commonjs).
export = app;
