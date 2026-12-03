import type { Request, Response } from "express";
import db from "../database/database";
import { mapNotificationRow } from "../database/mappers";
import { logError } from "../middlewares/error.middleware";

const NOTIFICATION_SELECT = `
  id,
  pengguna_id AS user_id,
  pesanan_id AS order_id,
  judul AS title,
  pesan AS message,
  jenis AS type,
  peran AS role,
  data,
  dibaca AS is_read,
  dibuat_pada AS created_at
`;

// 1. Ambil Notifikasi Saya
export async function getMyNotifications(req: Request, res: Response) {
  try {
    const userId = req.user!.id;
    const role = req.user!.role;

    let sql = "";
    let params: any[] = [];

    if (role === "admin") {
      sql = `SELECT ${NOTIFICATION_SELECT}
             FROM notifikasi
             WHERE peran IN ('admin', 'all')
             ORDER BY id DESC LIMIT 50`;
    } else {
      sql = `SELECT ${NOTIFICATION_SELECT}
             FROM notifikasi
             WHERE pengguna_id = ? OR (pengguna_id IS NULL AND peran IN ('user', 'all'))
             ORDER BY id DESC LIMIT 50`;
      params = [userId];
    }

    const [rows]: any = await db.query(sql, params);

    return res.status(200).json({
      message: "Berhasil mengambil notifikasi.",
      data: rows.map(mapNotificationRow),
    });
  } catch (error) {
    logError("Gagal mengambil notifikasi:", error);
    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil notifikasi.",
    });
  }
}

// 2. Tandai Notifikasi Sudah Dibaca
export async function markAsRead(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "ID notifikasi tidak valid.",
      });
    }

    const userId = req.user!.id;
    const role = req.user!.role;

    let sql: string;
    let params: any[];

    if (role === "admin") {
      sql = `
        UPDATE notifikasi
        SET dibaca = TRUE
        WHERE id = ? AND peran IN ('admin', 'all')
      `;
      params = [id];
    } else {
      sql = `
        UPDATE notifikasi
        SET dibaca = TRUE
        WHERE id = ?
          AND (
            pengguna_id = ?
            OR (pengguna_id IS NULL AND peran IN ('user', 'all'))
          )
      `;
      params = [id, userId];
    }

    const [result]: any = await db.execute(sql, params);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        message: "Notifikasi tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Notifikasi berhasil ditandai sudah dibaca.",
    });
  } catch (error) {
    logError("Gagal menandai notifikasi sudah dibaca:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}
