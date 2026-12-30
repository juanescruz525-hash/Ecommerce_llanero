import type { RequestHandler } from 'express';
import { getCategories, getProduct, getRelatedProducts, searchProducts } from '../services/catalog.service.js';
import { HttpError } from '../middlewares/errors.js';
import { catalogQuerySchema } from '../validators/schemas.js';

export const categories: RequestHandler = async (_req, res, next) => { const { data, error } = await getCategories(); if (error) return next(error); res.json({ data }); };
export const products: RequestHandler = async (req, res, next) => { const parsed = catalogQuerySchema.safeParse(req.query); if (!parsed.success) return next(new HttpError(400,parsed.error.issues[0].message)); const { data, error, count } = await searchProducts(parsed.data); if (error) return next(error); res.json({ data, pagination: { page: parsed.data.page, limit: parsed.data.limit, total: count ?? 0 } }); };
export const product: RequestHandler = async (req, res, next) => { const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug; const { data, error } = await getProduct(slug); if (error) return next(error); if (!data) return next(new HttpError(404, 'Producto no encontrado')); res.json({ data }); };
export const relatedProducts: RequestHandler = async (req, res, next) => { const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug; const limit = Math.min(8, Math.max(1, Number(req.query.limit) || 4)); const { data, error } = await getRelatedProducts(slug, limit); if (error) return next(error); res.json({ data }); };
