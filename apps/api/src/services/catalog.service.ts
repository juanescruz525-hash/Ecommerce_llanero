import { listActiveCategories, listPublicProducts, findPublicProduct, listRelatedProducts } from '../repositories/catalog.repository.js';

export function getCategories() { return listActiveCategories(); }
export function getProduct(slug: string) { return findPublicProduct(slug); }
export async function getRelatedProducts(slug: string, limit: number) {
  const product = await findPublicProduct(slug);
  if (product.error || !product.data) return { data: [], error: product.error };
  return listRelatedProducts(product.data.category_id, product.data.id, limit);
}
export function searchProducts(input: {page:number;limit:number;search:string;category:string;minPrice?:number;maxPrice?:number;sort:'newest'|'price_asc'|'price_desc';featured:'true'|'false'}) {
  return listPublicProducts({ ...input, search: input.search.replace(/[%,()]/g, ' '), featured: input.featured==='true' });
}
