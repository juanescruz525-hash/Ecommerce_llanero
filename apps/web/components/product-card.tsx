import Link from 'next/link';
import { money } from '../lib/api';
import { StorageImage } from './storage-image';

export type Product = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price_cop: number;
  price_before_cop?: number | null;
  status?: 'active' | 'inactive' | 'sold_out';
  is_featured?: boolean;
  inventory?: { quantity_available: number }[] | { quantity_available: number } | null;
  product_images?: { storage_path: string; alt_text: string; is_primary: boolean; sort_order?: number }[];
};

const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
export function availableStock(product: Pick<Product, 'inventory'>): number | undefined {
  const inventory = Array.isArray(product.inventory) ? product.inventory[0] : product.inventory;
  return inventory?.quantity_available;
}

export function ProductCard({ product }: { product: Product }) {
  const image = product.product_images?.find(x => x.is_primary) ?? product.product_images?.[0];
  const stock = availableStock(product);
  // Inventory is the live source of truth. Product status can lag when old
  // data was seeded or adjusted outside the inventory trigger.
  const soldOut = stock !== undefined ? stock <= 0 : product.status === 'sold_out';
  const url = image && base ? `${base}/storage/v1/object/public/product-images/${image.storage_path}` : null;
  const hasDiscount = Boolean(product.price_before_cop && product.price_before_cop > product.price_cop);
  const discountPct = hasDiscount && product.price_before_cop
    ? Math.round((1 - product.price_cop / product.price_before_cop) * 100)
    : 0;

  return (
    <article className="product-card">
      <Link href={`/productos/${product.slug}`} aria-label={`Ver ${product.name}`}>
        <div className="product-card-visual">
          <StorageImage src={url} alt={image?.alt_text || product.name} variant="card" />
          <div className="product-card-overlay" aria-hidden="true" />
          <div className="product-badges">
            {product.is_featured && <span className="product-badge">DESTACADO</span>}
            {hasDiscount && !soldOut && <span className="product-badge discount">-{discountPct}%</span>}
          </div>
          {soldOut && <span className="product-badge sold-out">AGOTADO</span>}
          <span className="product-card-quick" aria-hidden="true">
            Ver pieza <b>↗</b>
          </span>
        </div>
        <div className="product-card-details">
          <div className="product-card-title">
            <span className="product-overline">PIEZA LLANERA</span>
            <h3>{product.name}</h3>
          </div>
          <div className="product-card-bottom">
            <div className="product-price-wrap">
              {hasDiscount && product.price_before_cop && (
                <span className="product-old-price">{money(product.price_before_cop)}</span>
              )}
              <span className="product-price">{money(product.price_cop)}</span>
            </div>
            <span className={`product-stock ${soldOut ? 'unavailable' : 'available'}`}>
              <i aria-hidden="true" />
              {stock !== undefined
                ? stock > 0
                  ? `${stock} disp.`
                  : 'Sin stock'
                : soldOut
                  ? 'Sin stock'
                  : 'Disponible'}
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
