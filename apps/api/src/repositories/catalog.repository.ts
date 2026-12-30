import { adminDb } from '../config/supabase.js';

export async function listPublicProducts(input: { page: number; limit: number; search: string; category: string; minPrice?: number; maxPrice?: number; sort: string; featured: boolean }) {
  const categoryJoin=input.category?'categories!inner(name,slug)':'categories(name,slug)';
  const selection=`id,name,slug,description,sku,price_cop,price_before_cop,status,is_featured,created_at,updated_at,category_id,${categoryJoin},product_images(id,storage_path,alt_text,sort_order,is_primary),inventory(quantity_available)`;
  let query = adminDb.from('products').select(selection, { count: 'exact' }).in('status', ['active','sold_out']);
  if (input.search) query = query.or(`name.ilike.%${input.search}%,description.ilike.%${input.search}%,sku.ilike.%${input.search}%`);
  if (input.category) query = query.eq('categories.slug', input.category);
  if (input.featured) query = query.eq('is_featured', true).eq('status','active');
  if (input.minPrice !== undefined) query = query.gte('price_cop', input.minPrice);
  if (input.maxPrice !== undefined) query = query.lte('price_cop', input.maxPrice);
  const order = input.sort === 'price_asc' ? { column: 'price_cop', ascending: true } : input.sort === 'price_desc' ? { column: 'price_cop', ascending: false } : { column: 'created_at', ascending: false };
  const result = await query.order(order.column, { ascending: order.ascending }).range((input.page - 1) * input.limit, input.page * input.limit - 1);
  return result;
}
export function listActiveCategories() { return adminDb.from('categories').select('id,name,slug,description').eq('is_active', true).order('name'); }
export function findPublicProduct(slug: string) {
  return adminDb.from('products').select('id,name,slug,description,sku,price_cop,price_before_cop,status,is_featured,created_at,updated_at,category_id,categories(name,slug),product_images(id,storage_path,alt_text,sort_order,is_primary),inventory(quantity_available)').eq('slug', slug).in('status', ['active','sold_out']).maybeSingle();
}
export function listRelatedProducts(categoryId: string | null, productId: string, limit: number) {
  let query = adminDb.from('products').select('id,name,slug,description,price_cop,price_before_cop,status,is_featured,created_at,updated_at,product_images(id,storage_path,alt_text,is_primary),inventory(quantity_available)').in('status',['active','sold_out']).neq('id',productId);
  if (categoryId) query = query.eq('category_id',categoryId);
  return query.order('is_featured',{ascending:false}).order('created_at',{ascending:false}).limit(limit);
}
