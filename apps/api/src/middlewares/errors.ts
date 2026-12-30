import type { ErrorRequestHandler } from 'express';
import multer from 'multer';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'La imagen supera el límite de 5 MB' : 'Carga de imagen inválida' });
    return;
  }
  if (error instanceof Error && error.message.startsWith('Solo se aceptan imágenes')) {
    res.status(415).json({ error: error.message });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor' });
};
