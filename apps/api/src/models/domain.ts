export type AppRole = 'customer' | 'admin';
export type OrderStatus = 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled';
export type ProductRecord = { id: string; name: string; slug: string; sku: string; price_cop: number; is_published: boolean };
export type AuthenticatedUser = { id: string; role: AppRole };
