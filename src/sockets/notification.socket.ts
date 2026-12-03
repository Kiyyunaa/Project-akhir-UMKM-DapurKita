
import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { verifyToken } from "../config/jwt";
import db from "../database/database";
import { logError } from "../middlewares/error.middleware";

let io: Server | null = null;

const allowedOrigins = (
  process.env.CLIENT_URL || "http://localhost:3000"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function getHandshakeToken(socket: Socket): string | undefined {
  // Flutter mengirim token lewat extraHeaders Authorization: Bearer <token>,
  // sementara klien lain memakai auth.token. Terima keduanya.
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const authorization = socket.handshake.headers.authorization;
  if (typeof authorization === "string") {
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (match) {
      return match[1].trim();
    }
  }

  return undefined;
}

// Inisialisasi Socket.IO
export function initSocket(server: HttpServer): Server {
  io = new Server(server, {
    cors: {
      origin: allowedOrigins,
      methods: ["GET", "POST"],
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;

      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback("Asal permintaan tidak diizinkan.", false);
    },
  });

  // Autentikasi JWT sebelum koneksi diterima
  io.use(async (socket: Socket, next) => {
    const token = getHandshakeToken(socket);

    if (!token) {
      return next(new Error("Token autentikasi tidak ditemukan."));
    }

    let decoded;

    try {
      decoded = verifyToken(token);
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        return next(new Error("Token tidak valid atau sudah kedaluwarsa."));
      }

      logError("Gagal memverifikasi token Socket.IO:", error);
      return next(new Error("Gagal memverifikasi autentikasi."));
    }

    try {
      const [users]: any = await db.execute(
        `SELECT aktif, token_version
         FROM pengguna
         WHERE id = ?
         LIMIT 1`,
        [decoded.id]
      );

      if (users.length === 0 || !users[0].aktif) {
        return next(
          new Error("Akun tidak ditemukan atau sudah dinonaktifkan.")
        );
      }

      if (decoded.token_version !== users[0].token_version) {
        return next(
          new Error("Sesi sudah tidak berlaku. Silakan masuk kembali.")
        );
      }

      socket.data.user = decoded;

      return next();
    } catch (error) {
      logError("Gagal memverifikasi sesi Socket.IO:", error);
      return next(new Error("Tidak dapat memverifikasi sesi saat ini."));
    }
  });

  io.on("connection", (socket: Socket) => {
    const user = socket.data.user;

    if (user.role === "admin") {
      socket.join("admin_room");
    }

    socket.join(`user_${user.id}`);
  });

  return io;
}

// Putuskan koneksi milik pengguna saat sesinya dicabut (keluar manual).
// Hanya ruang user_<id> yang terkena; socket admin/pengguna lain tidak diganggu.
// Tidak melakukan apa pun jika Socket.IO tidak diinisialisasi (mis. Vercel).
export function disconnectUserSockets(userId: number): void {
  if (!io) return;

  io.in(`user_${userId}`).disconnectSockets(true);
}

// Notifikasi pesanan baru untuk Admin
export function notifyAdminNewOrder(orderData: {
  order_code: string;
  user_name: string;
  total_amount: number;
}) {
  if (!io) return;

  io.to("admin_room").emit("new_order", {
    title: "Pesanan Baru Masuk!",
    message: `Pesanan ${orderData.order_code} dari ${orderData.user_name} (Rp ${Number(orderData.total_amount).toLocaleString("id-ID")})`,
    data: orderData,
  });
}

// Notifikasi perubahan status pesanan untuk Pengguna
export function notifyUserOrderStatus(
  userId: number,
  orderData: {
    order_code: string;
    status: string;
  }
) {
  if (!io) return;

  io.to(`user_${userId}`).emit("order_status_updated", {
    title: "Status Pesanan Diperbarui",
    message: `Pesanan ${orderData.order_code} berstatus: ${orderData.status}`,
    data: orderData,
  });
}

// Notifikasi produk baru untuk seluruh Pengguna
export function notifyNewProduct(productData: any) {
  if (!io) return;

  io.emit("new_product", {
    title: "Menu Sayur Baru!",
    message: `Menu baru telah ditambahkan: ${productData.name}`,
    data: productData,
  });
}

// Notifikasi perubahan stok produk (event baru, listener lama tidak terpengaruh).
export function notifyStockUpdated(
  productId: number,
  stock: number,
  isAvailable?: boolean
) {
  if (!io) return;

  io.emit("stock_updated", {
    title: "Stok Produk Diperbarui",
    message: `Stok produk ${productId} menjadi ${stock}.`,
    data: {
      id: productId,
      product_id: productId,
      stock,
      is_available: isAvailable,
    },
  });
}
