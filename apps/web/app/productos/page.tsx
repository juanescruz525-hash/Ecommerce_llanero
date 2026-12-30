'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { ProductCard, type Product } from '../../components/product-card';

type Category = { id: string; name: string; slug: string };
export default function Catalog() {
  const [products, setProducts] = useState<Product[]>([]), [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState(''), [category, setCategory] = useState(''), [sort, setSort] = useState('newest'), [minPrice, setMinPrice] = useState(''), [maxPrice, setMaxPrice] = useState(''), [page, setPage] = useState(1), [total, setTotal] = useState(0);
  const [error, setError] = useState(''), [busy, setBusy] = useState(true);
  useEffect(() => {
    const selected = new URLSearchParams(window.location.search).get('category');
    if (selected) setCategory(selected);
    api<{ data: Category[] }>('/categories').then(x => setCategories(x.data)).catch(e => setError(e.message));
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setBusy(true);
      const q = new URLSearchParams({ limit: '12', page: String(page), sort });
      if (search.trim()) q.set('search', search.trim());
      if (category) q.set('category', category);
      if (minPrice) q.set('minPrice', minPrice);
      if (maxPrice) q.set('maxPrice', maxPrice);
      api<{ data: Product[]; pagination:{total:number} }>(`/products?${q}`).then(x => { setProducts(x.data); setTotal(x.pagination.total); setError(''); }).catch(e => setError(e.message)).finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [search, category, sort, minPrice, maxPrice, page]);
  const pages=Math.max(1,Math.ceil(total/12));
  return <><section className="catalog-banner"><div className="container catalog-banner-inner"><div><div className="eyebrow">La tienda</div><h1>Objetos con <em>origen.</em></h1></div><p>Una colección que nace de la tierra, los oficios y las historias del llano.</p></div><span className="catalog-banner-stamp">COLOMBIA<br />ORINOQUÍA</span></section><section className="section container catalog-section"><div className="catalog-topline"><span>{busy ? 'Buscando piezas…' : `${total} ${total === 1 ? 'pieza disponible' : 'piezas disponibles'}`}</span><span>Todos los precios en COP</span></div><div className="catalog-tools"><label className="catalog-search"><span aria-hidden="true">⌕</span><input className="field" aria-label="Buscar productos" placeholder="¿Qué estás buscando?" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} />{search && <button type="button" aria-label="Limpiar búsqueda" onClick={() => {setSearch('');setPage(1);}}>×</button>}</label><label className="filter-select"><span>Categoría</span><select className="field" aria-label="Filtrar por categoría" value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">Todas</option>{categories.map(c => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></label><label className="filter-price"><span>Precio desde</span><input className="field" aria-label="Precio mínimo en COP" type="number" min="0" placeholder="$ 0" value={minPrice} onChange={e=>{setMinPrice(e.target.value);setPage(1);}} /></label><label className="filter-price"><span>Hasta</span><input className="field" aria-label="Precio máximo en COP" type="number" min="0" placeholder="Sin límite" value={maxPrice} onChange={e=>{setMaxPrice(e.target.value);setPage(1);}} /></label><label className="filter-select sort-select"><span>Ordenar</span><select className="field" aria-label="Ordenar productos" value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="newest">Novedades</option><option value="price_asc">Precio menor</option><option value="price_desc">Precio mayor</option></select></label></div>{error && <div className="notice error" role="alert">{error}</div>}{busy ? <div className="grid product-grid" aria-label="Cargando productos">{Array.from({ length: 4 }, (_, i) => <div className="product-skeleton" key={i}><div /><span /><span /></div>)}</div> : products.length ? <><div className="grid product-grid">{products.map(p => <ProductCard key={p.id} product={p} />)}</div>{pages>1&&<nav className="catalog-pagination" aria-label="Páginas del catálogo"><button className="button button-outline" disabled={page<=1} onClick={()=>setPage(page-1)}>← Anterior</button><span>Página <strong>{page}</strong> de {pages}</span><button className="button button-outline" disabled={page>=pages} onClick={()=>setPage(page+1)}>Siguiente →</button></nav>}</> : <div className="empty catalog-empty"><div className="empty-mark">R</div><h2>No encontramos piezas con esos filtros.</h2><p>Prueba otra búsqueda o limpia los filtros para ver toda la colección.</p><button className="button button-outline" onClick={() => { setSearch(''); setCategory(''); setMinPrice(''); setMaxPrice(''); setPage(1); }}>Limpiar filtros <span>↻</span></button></div>}</section></>;
}
