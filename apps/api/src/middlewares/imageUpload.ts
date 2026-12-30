import multer from 'multer';

const maxBytes = 5 * 1024 * 1024;
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1, fields: 4, parts: 5 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return callback(new Error('Solo se aceptan imágenes JPEG, PNG o WebP'));
    callback(null, true);
  },
});
