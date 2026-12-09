import dotenv from 'dotenv';
import { v2 as cloudinary } from 'cloudinary';

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

/**
 * Upload a file buffer to Cloudinary.
 * @param {Object} file - Multer file object with `buffer` and `mimetype`
 * @param {Object} [options={}] - Upload options
 * @param {string} [options.folder='lucky-scratch/images'] - Cloudinary folder
 * @param {string} [options.publicId] - Optional public_id; if omitted Cloudinary generates one
 * @returns {Promise<string>} The secure HTTPS URL of the uploaded file
 */
export const uploadToCloudinary = (file, options = {}) => {
  const { folder = 'lucky-scratch/images', publicId } = options;
  const resourceType = file.mimetype === 'application/pdf' ? 'raw' : 'auto';

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        ...(publicId ? { public_id: publicId, overwrite: true } : {}),
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    uploadStream.end(file.buffer);
  });
};
