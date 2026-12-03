import type { Request, Response } from "express";
import db from "../database/database";
import {
  uploadToCloudinary,
  deleteFromCloudinary,
} from "../config/cloudinary";
import { mapPaymentRow, paymentStatusToDb } from "../database/mappers";
import { logError } from "../middlewares/error.middleware";

const PAYMENT_SELECT = `
  p.id,
  p.pesanan_id AS order_id,
  p.metode_pembayaran AS payment_method,
  p.status_pembayaran AS payment_status,
  p.jumlah AS amount,
  p.referensi_transaksi AS reference,
  p.bukti_url AS proof_url,
  p.bukti_public_id AS proof_public_id,
  p.dibayar_pada AS paid_at,
  p.dibuat_pada AS created_at,
  p.diperbarui_pada AS updated_at
`;

// 1. Unggah Bukti Pembayaran (Pengguna)
export async function uploadPaymentProof(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;
  let uploadedPublicId: string | null = null;

  try {
    const orderId = Number(req.params.orderId);
    const userId = req.user!.id;

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        message: "ID pesanan tidak valid.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        message: "File bukti pembayaran wajib diunggah.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [payments]: any = await connection.execute(
      `SELECT p.pesanan_id, p.metode_pembayaran, p.status_pembayaran,
              p.bukti_public_id
       FROM pembayaran p
       JOIN pesanan o ON p.pesanan_id = o.id
       WHERE p.pesanan_id = ? AND o.pengguna_id = ?
       LIMIT 1
       FOR UPDATE`,
      [orderId, userId]
    );

    if (payments.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Pesanan atau data pembayaran tidak ditemukan.",
      });
    }

    const payment = payments[0];

    if (
      !["transfer_bank", "dompet_digital", "qris"].includes(
        payment.metode_pembayaran
      )
    ) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: "Bukti pembayaran hanya berlaku untuk transfer dan QRIS.",
      });
    }

    if (payment.status_pembayaran !== "tertunda") {
      await connection.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: "Bukti pembayaran hanya dapat diunggah saat pembayaran belum diselesaikan.",
      });
    }

    const oldPublicId = payment.bukti_public_id;

    const uploadResult = await uploadToCloudinary(
      req.file.buffer,
      "dapurkita/payments"
    );
    uploadedPublicId = uploadResult.public_id;

    await connection.execute(
      `UPDATE pembayaran
       SET bukti_url = ?, bukti_public_id = ?
       WHERE pesanan_id = ?`,
      [uploadResult.secure_url, uploadResult.public_id, orderId]
    );

    await connection.commit();
    transactionStarted = false;

    if (oldPublicId && oldPublicId !== uploadedPublicId) {
      try {
        await deleteFromCloudinary(oldPublicId);
      } catch (cleanupError) {
        logError("Gagal membersihkan bukti pembayaran lama:", cleanupError);
      }
    }

    return res.status(200).json({
      message: "Bukti pembayaran berhasil diunggah.",
      data: {
        order_id: orderId,
        proof_url: uploadResult.secure_url,
      },
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi unggah bukti pembayaran:", rollbackError);
      }
    }

    if (uploadedPublicId) {
      try {
        await deleteFromCloudinary(uploadedPublicId);
      } catch (cleanupError) {
        logError("Gagal membersihkan bukti pembayaran baru:", cleanupError);
      }
    }

    logError("Gagal mengunggah bukti pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengunggah bukti pembayaran.",
    });
  } finally {
    connection?.release();
  }
}


// 2. Perbarui Status Pembayaran (Admin)

export async function updatePaymentStatus(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;

  try {
    const orderId = Number(req.params.orderId);
    const { payment_status } = req.body;

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        message: "ID pesanan tidak valid.",
      });
    }

    const dbStatus = paymentStatusToDb[payment_status];

    if (!dbStatus) {
      return res.status(400).json({
        message: "Status pembayaran tidak valid.",
      });
    }

    connection = await db.getConnection();

    await connection.beginTransaction();
    transactionStarted = true;

    const [payments]: any = await connection.execute(
      `SELECT status_pembayaran
       FROM pembayaran
       WHERE pesanan_id = ?
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );

    if (payments.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Data pembayaran tidak ditemukan.",
      });
    }

    const currentStatus = payments[0].status_pembayaran;

    if (currentStatus !== "tertunda") {
      await connection.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: "Status pembayaran sudah diproses dan tidak dapat diubah lagi.",
      });
    }

    // Jangan izinkan pesanan yang sudah dibatalkan ditandai lunas.
    // Pengecekan dilakukan dalam transaksi yang sama dengan pembaruan pembayaran.
    if (dbStatus === "dibayar") {
      const [orders]: any = await connection.execute(
        `SELECT status FROM pesanan WHERE id = ? LIMIT 1 FOR UPDATE`,
        [orderId]
      );

      if (orders.length === 0) {
        await connection.rollback();
        transactionStarted = false;

        return res.status(404).json({
          message: "Pesanan tidak ditemukan.",
        });
      }

      if (orders[0].status === "dibatalkan") {
        await connection.rollback();
        transactionStarted = false;

        return res.status(400).json({
          message:
            "Pesanan sudah dibatalkan. Pembayaran tidak dapat ditandai lunas.",
        });
      }
    }

    const paidAt = dbStatus === "dibayar" ? new Date() : null;

    await connection.execute(
      `UPDATE pembayaran
       SET status_pembayaran = ?, dibayar_pada = ?
       WHERE pesanan_id = ?`,
      [dbStatus, paidAt, orderId]
    );

    await connection.commit();
    transactionStarted = false;

    return res.status(200).json({
      message: "Status pembayaran berhasil diperbarui.",
      data: {
        order_id: orderId,
        payment_status,
      },
    });
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
      transactionStarted = false;
    }

    logError("Gagal memperbarui status pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui status pembayaran.",
    });
  } finally {
    connection?.release();
  }
}

// 3. Ambil Detail Pembayaran Berdasarkan ID Pesanan
export async function getPaymentByOrderId(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        message: "ID pesanan tidak valid.",
      });
    }

    const isAdmin = req.user!.role === "admin";

    let sql = `
      SELECT ${PAYMENT_SELECT}
      FROM pembayaran p
      JOIN pesanan o ON p.pesanan_id = o.id
      WHERE p.pesanan_id = ?
    `;

    const params: any[] = [orderId];

    if (!isAdmin) {
      sql += " AND o.pengguna_id = ?";
      params.push(req.user!.id);
    }

    sql += " LIMIT 1";

    const [payments]: any = await db.execute(sql, params);

    if (payments.length === 0) {
      return res.status(404).json({
        message: "Data pembayaran tidak ditemukan.",
      });
    }

    return res.status(200).json({
      message: "Berhasil mengambil data pembayaran.",
      data: mapPaymentRow(payments[0]),
    });
  } catch (error) {
    logError("Gagal mengambil data pembayaran:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}
