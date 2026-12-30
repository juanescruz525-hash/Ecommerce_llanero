import { Router } from 'express';
import { categories, product, products, relatedProducts } from '../controllers/catalog.controller.js';

export const catalogRoutes = Router();
catalogRoutes.get('/categories', categories);
catalogRoutes.get('/products', products);
catalogRoutes.get('/products/:slug/related', relatedProducts);
catalogRoutes.get('/products/:slug', product);
