import dotenv from "dotenv";
import { v2 as cloudinary } from "cloudinary";

dotenv.config({ path: "backend/.env" });

cloudinary.config({
  cloud_name:
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.cloudinary_cloud_name,

  api_key:
    process.env.CLOUDINARY_API_KEY ||
    process.env.cloudinary_api_key,

  api_secret:
    process.env.CLOUDINARY_API_SECRET ||
    process.env.cloudinary_api_secret,
});

function validateCloudinaryConfig(): void {
  const config = cloudinary.config();

  if (!config.cloud_name || !config.api_key || !config.api_secret) {
    throw new Error(
      "Konfigurasi Cloudinary belum lengkap. Periksa CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, dan CLOUDINARY_API_SECRET."
    );
  }
}

export function uploadToCloudinary(
  buffer: Buffer,
  folder: string = "dapurkita"
): Promise<{ secure_url: string; public_id: string }> {
  validateCloudinaryConfig();

  if (!buffer || buffer.length === 0) {
    return Promise.reject(new Error("File gambar kosong."));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
      },
      (error, result) => {
        if (error || !result) {
          return reject(
            error || new Error("Gagal mengunggah gambar ke Cloudinary.")
          );
        }

        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
        });
      }
    );

    stream.end(buffer);
  });
}

export async function deleteFromCloudinary(
  publicId: string
): Promise<void> {
  if (!publicId) return;

  validateCloudinaryConfig();

  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: "image",
  });

  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error("Gagal menghapus gambar dari Cloudinary.");
  }
}

export default cloudinary;
