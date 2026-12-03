
import type { Request, Response } from "express";
import db from "../database/database";
import {
  notifyAdminNewOrder,
  notifyUserOrderStatus,
  notifyStockUpdated,
} from "../sockets/notification.socket";
import { logError } from "../middlewares/error.middleware";
import {
  mapOrderRow,
  orderStatusToDb,
  paymentMethodToDb,
} from "../database/mappers";

const ORDER_SELECT = `
  o.id,
  o.nomor_pesanan AS order_code,
  o.pengguna_id AS user_id,
  o.total_jumlah AS total_amount,
  COALESCE((
    SELECT SUM(ii.harga_modal * ii.kuantitas)
    FROM item_pesanan ii WHERE ii.pesanan_id = o.id
  ), 0) AS total_capital,
  o.status,
  o.alamat_pengiriman AS delivery_address,
  o.catatan AS notes,
  o.dibuat_pada AS created_at,
  o.diperbarui_pada AS updated_at,
  p.metode_pembayaran AS payment_method,
  p.status_pembayaran AS payment_status,
  p.bukti_url AS proof_url
`;

// 1. Membuat Pesanan Baru (Pengguna)

export async function createOrder(req: Request, res: Response) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    const userId = req.user!.id;
    const { items, address_id, notes, payment_method } = req.body;

    await connection.beginTransaction();
    transactionStarted = true;

    const [addresses]: any = await connection.execute(
      `SELECT nama_penerima, telepon, detail_alamat,
              provinsi, kota, kecamatan, kode_pos
       FROM alamat
       WHERE id = ? AND pengguna_id = ?
       FOR UPDATE`,
      [address_id, userId]
    );

    if (addresses.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Alamat tidak ditemukan atau bukan milik Anda.",
      });
    }

    const address = addresses[0];

    const deliveryAddress = [
      address.detail_alamat,
      address.kecamatan,
      address.kota,
      address.provinsi,
      address.kode_pos,
    ]
      .filter(Boolean)
      .join(", ");

    const [users]: any = await connection.execute(
      "SELECT nama_pengguna AS name FROM pengguna WHERE id = ? LIMIT 1",
      [userId]
    );

    const userName = users[0]?.name || "Pelanggan";

    let totalAmount = 0;

    const stockUpdates: Array<{ productId: number; stock: number }> = [];

    const itemsData: Array<{
      productId: number;
      productName: string;
      quantity: number;
      capitalPrice: number;
      sellingPrice: number;
      subtotalAmount: number;
    }> = [];

    // Periksa dan kunci stok produk selama transaksi.
    for (const item of items) {
      const [products]: any = await connection.execute(
        `SELECT id, nama AS name,
                harga_modal AS capital_price,
                harga_jual AS selling_price,
                stok AS stock,
                tersedia AS is_available
         FROM produk
         WHERE id = ?
         FOR UPDATE`,
        [item.product_id]
      );

      if (products.length === 0) {
        await connection.rollback();
        transactionStarted = false;

        return res.status(404).json({
          message: `Produk dengan ID ${item.product_id} tidak ditemukan.`,
        });
      }

      const product = products[0];

      if (!product.is_available) {
        await connection.rollback();
        transactionStarted = false;

        return res.status(400).json({
          message: `Produk ${product.name} sedang tidak tersedia.`,
        });
      }

      if (Number(product.stock) < item.quantity) {
        await connection.rollback();
        transactionStarted = false;

        return res.status(400).json({
          message: `Stok produk ${product.name} tidak mencukupi (sisa: ${product.stock}).`,
        });
      }

      const capitalPrice = Number(product.capital_price);
      const sellingPrice = Number(product.selling_price);
      const subtotalAmount = sellingPrice * item.quantity;

      totalAmount += subtotalAmount;

      itemsData.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        capitalPrice,
        sellingPrice,
        subtotalAmount,
      });

      stockUpdates.push({
        productId: product.id,
        stock: Number(product.stock) - item.quantity,
      });

      await connection.execute(
        "UPDATE produk SET stok = stok - ? WHERE id = ?",
        [item.quantity, product.id]
      );
    }

    const orderCode = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    const [orderResult]: any = await connection.execute(
      `INSERT INTO pesanan
       (
         nomor_pesanan,
         pengguna_id,
         alamat_id,
         nama_penerima,
         telepon_penerima,
         subtotal,
         biaya_pengiriman,
         diskon,
         total_jumlah,
         status,
         alamat_pengiriman,
         catatan
       )
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 'tertunda', ?, ?)`,
      [
        orderCode,
        userId,
        address_id,
        address.nama_penerima,
        address.telepon,
        totalAmount,
        totalAmount,
        deliveryAddress,
        notes || null,
      ]
    );

    const orderId = orderResult.insertId;

    for (const item of itemsData) {
      await connection.execute(
        `INSERT INTO item_pesanan
         (
           pesanan_id,
           produk_id,
           nama_produk,
           harga_modal,
           harga_jual,
           kuantitas,
           subtotal
         )
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          item.productId,
          item.productName,
          item.capitalPrice,
          item.sellingPrice,
          item.quantity,
          item.subtotalAmount,
        ]
      );
    }

    const dbPaymentMethod =
      paymentMethodToDb[payment_method || "cod"] || "tunai";

    await connection.execute(
      `INSERT INTO pembayaran
       (pesanan_id, metode_pembayaran, status_pembayaran, jumlah)
       VALUES (?, ?, 'tertunda', ?)`,
      [orderId, dbPaymentMethod, totalAmount]
    );

    const [admins]: any = await connection.execute(
      "SELECT id FROM pengguna WHERE peran = 'admin' LIMIT 1"
    );

    if (admins.length > 0) {
      await connection.execute(
        `INSERT INTO notifikasi
         (pengguna_id, pesanan_id, judul, pesan, jenis, peran)
         VALUES (?, ?, ?, ?, 'pesanan_baru', 'admin')`,
        [
          admins[0].id,
          orderId,
          "Pesanan Baru Masuk!",
          `Pesanan ${orderCode} dari ${userName} menunggu diproses.`,
        ]
      );
    }

    await connection.commit();
    transactionStarted = false;

    notifyAdminNewOrder({
      order_code: orderCode,
      user_name: userName,
      total_amount: totalAmount,
    });

    stockUpdates.forEach((update) =>
      notifyStockUpdated(update.productId, update.stock)
    );

    return res.status(201).json({
      message: "Pesanan berhasil dibuat.",
      data: {
        id: orderId,
        order_code: orderCode,
        total_amount: totalAmount,
        status: "pending",
        payment_method,
      },
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi pembuatan pesanan:", rollbackError);
      }
    }

    logError("Gagal membuat pesanan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memproses pesanan.",
    });
  } finally {
    connection.release();
  }
}

// 2. Mengambil Riwayat Pesanan Saya (Pengguna)

export async function getMyOrders(req: Request, res: Response) {
  try {
    const userId = req.user!.id;

    const [rows]: any = await db.execute(
      `SELECT ${ORDER_SELECT}
       FROM pesanan o
       LEFT JOIN pembayaran p ON o.id = p.pesanan_id
       WHERE o.pengguna_id = ?
       ORDER BY o.id DESC`,
      [userId]
    );

    return res.status(200).json({
      message: "Berhasil mengambil riwayat pesanan.",
      data: rows.map(mapOrderRow),
    });
  } catch (error) {
    logError("Gagal mengambil riwayat pesanan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil riwayat pesanan.",
    });
  }
}

// 3. Mengambil Semua Pesanan (Khusus Admin)

export async function getAllOrders(_req: Request, res: Response) {
  try {
    const [rows]: any = await db.execute(
      `SELECT ${ORDER_SELECT},
              u.nama_pengguna AS user_name,
              u.telepon AS user_phone
       FROM pesanan o
       JOIN pengguna u ON o.pengguna_id = u.id
       LEFT JOIN pembayaran p ON o.id = p.pesanan_id
       ORDER BY o.id DESC`
    );

    return res.status(200).json({
      message: "Berhasil mengambil seluruh daftar pesanan.",
      data: rows.map(mapOrderRow),
    });
  } catch (error) {
    logError("Gagal mengambil seluruh daftar pesanan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat mengambil seluruh daftar pesanan.",
    });
  }
}

// 4. Detail Pesanan Berdasarkan ID

export async function getOrderById(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        message: "ID pesanan tidak valid.",
      });
    }

    const userId = req.user!.role === "admin" ? null : req.user!.id;

    let sql = `
      SELECT ${ORDER_SELECT},
             u.nama_pengguna AS user_name,
             u.telepon AS user_phone
      FROM pesanan o
      JOIN pengguna u ON o.pengguna_id = u.id
      LEFT JOIN pembayaran p ON o.id = p.pesanan_id
      WHERE o.id = ?
    `;

    const params: any[] = [orderId];

    if (userId !== null) {
      sql += " AND o.pengguna_id = ?";
      params.push(userId);
    }

    const [orders]: any = await db.execute(sql, params);

    if (orders.length === 0) {
      return res.status(404).json({
        message: "Pesanan tidak ditemukan.",
      });
    }

    const order = mapOrderRow(orders[0]);

    const [items]: any = await db.execute(
      `SELECT oi.id,
              oi.pesanan_id AS order_id,
              oi.produk_id AS product_id,
              oi.nama_produk AS product_name,
              oi.harga_modal AS capital_price,
              oi.harga_jual AS selling_price,
              oi.kuantitas AS quantity,
              oi.subtotal AS subtotal_amount,
              (oi.harga_modal * oi.kuantitas) AS subtotal_capital,
              pr.gambar_url AS image_url
       FROM item_pesanan oi
       LEFT JOIN produk pr ON oi.produk_id = pr.id
       WHERE oi.pesanan_id = ?`,
      [orderId]
    );

    order.items = items;

    return res.status(200).json({
      message: "Berhasil mengambil detail pesanan.",
      data: order,
    });
  } catch (error) {
    logError("Gagal mengambil detail pesanan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server.",
    });
  }
}

// 5. Perbarui Status Pesanan (Admin)

export async function updateOrderStatus(req: Request, res: Response) {
  let connection: Awaited<ReturnType<typeof db.getConnection>> | undefined;
  let transactionStarted = false;
  const restockUpdates: Array<{ productId: number; stock: number }> = [];

  try {
    connection = await db.getConnection();

    const orderId = Number(req.params.id);
    const { status } = req.body;

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        message: "ID pesanan tidak valid.",
      });
    }

    const dbStatus = orderStatusToDb[status];

    if (!dbStatus) {
      return res.status(400).json({
        message: "Status pesanan tidak valid.",
      });
    }

    await connection.beginTransaction();
    transactionStarted = true;

    const [rows]: any = await connection.execute(
      `SELECT id, nomor_pesanan AS order_code,
              pengguna_id AS user_id, status
       FROM pesanan
       WHERE id = ?
       FOR UPDATE`,
      [orderId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(404).json({
        message: "Pesanan tidak ditemukan.",
      });
    }

    const order = rows[0];

    const currentStatus =
      order.status === "dikonfirmasi"
        ? "processing"
        : Object.keys(orderStatusToDb).find(
            (key) => orderStatusToDb[key] === order.status
          );

    const allowedTransitions: Record<string, string[]> = {
      pending: ["processing", "cancelled"],
      processing: ["ready_to_deliver", "cancelled"],
      ready_to_deliver: ["delivering", "cancelled"],
      delivering: ["completed"],
      completed: [],
      cancelled: [],
    };

    if (
      !currentStatus ||
      !allowedTransitions[currentStatus]?.includes(status)
    ) {
      await connection.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: `Status tidak dapat diubah dari ${
          currentStatus || order.status
        } menjadi ${status}.`,
      });
    }

    // Kembalikan stok hanya setelah pembatalan dinyatakan valid.
    // Transaksi dan row lock pesanan mencegah pengembalian berulang.
    if (dbStatus === "dibatalkan") {
      const [payments]: any = await connection.execute(
        `SELECT status_pembayaran
         FROM pembayaran
         WHERE pesanan_id = ?
         LIMIT 1
         FOR UPDATE`,
        [orderId]
      );

      if (payments[0]?.status_pembayaran === "dibayar") {
        await connection.rollback();
        transactionStarted = false;

        return res.status(400).json({
          message: "Pembayaran sudah lunas. Pesanan tidak dapat dibatalkan.",
        });
      }

      const [orderItems]: any = await connection.execute(
        `SELECT i.produk_id, i.kuantitas, p.stok
         FROM item_pesanan i
         LEFT JOIN produk p ON i.produk_id = p.id
         WHERE i.pesanan_id = ?
         FOR UPDATE`,
        [orderId]
      );

      for (const item of orderItems) {
        if (item.produk_id !== null) {
          restockUpdates.push({
            productId: item.produk_id,
            stock: Number(item.stok) + Number(item.kuantitas),
          });

          await connection.execute(
            `UPDATE produk
             SET stok = stok + ?
             WHERE id = ?`,
            [item.kuantitas, item.produk_id]
          );
        }
      }
    }

    const completedAt =
      dbStatus === "selesai" ? ", selesai_pada = NOW()" : "";

    await connection.execute(
      `UPDATE pesanan
       SET status = ?${completedAt}
       WHERE id = ?`,
      [dbStatus, orderId]
    );

    await connection.execute(
      `INSERT INTO notifikasi
       (pengguna_id, pesanan_id, judul, pesan, jenis, peran)
       VALUES (?, ?, ?, ?, 'status_pesanan', 'user')`,
      [
        order.user_id,
        orderId,
        "Status Pesanan Diperbarui",
        `Pesanan ${order.order_code} berstatus: ${status}.`,
      ]
    );

    await connection.commit();
    transactionStarted = false;

    notifyUserOrderStatus(order.user_id, {
      order_code: order.order_code,
      status,
    });

    restockUpdates.forEach((update) =>
      notifyStockUpdated(update.productId, update.stock)
    );

    return res.status(200).json({
      message: "Status pesanan berhasil diperbarui.",
      data: {
        order_id: orderId,
        order_code: order.order_code,
        status,
      },
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        logError("Gagal membatalkan transaksi pembaruan status pesanan:", rollbackError);
      }
    }

    logError("Gagal memperbarui status pesanan:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan saat memperbarui status pesanan.",
    });
  } finally {
    connection?.release();
  }
}
