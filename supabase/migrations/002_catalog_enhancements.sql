alter table public.products add column if not exists price_before_cop integer;
alter table public.products add column if not exists is_featured boolean not null default false;
alter table public.products add column if not exists status text not null default 'inactive';
alter table public.products add constraint products_price_before_check check (price_before_cop is null or (price_before_cop >= price_cop and price_before_cop >= 0));
alter table public.products add constraint products_status_check check (status in ('active','inactive','sold_out'));
update public.products p set status=case when not p.is_published then 'inactive' when coalesce(i.quantity_available,0)>0 then 'active' else 'sold_out' end from (select product_id,quantity_available from public.inventory) i where i.product_id=p.id;
update public.products p set status=case when p.is_published then 'sold_out' else 'inactive' end where not exists(select 1 from public.inventory i where i.product_id=p.id);
create index products_featured_public on public.products(is_featured,created_at desc) where status='active';

create or replace function public.touch_product_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at:=now();
  return new;
end $$;
create trigger products_touch_updated_at before update on public.products for each row execute function public.touch_product_updated_at();

create or replace function public.sync_product_status_from_inventory() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.products set status=case when not is_published then 'inactive' when new.quantity_available<=0 then 'sold_out' else 'active' end where id=new.product_id;
  return new;
end $$;
create trigger inventory_sync_product_status after insert or update of quantity_available on public.inventory for each row execute function public.sync_product_status_from_inventory();

create or replace function public.sync_product_status_from_publication() returns trigger language plpgsql set search_path = '' as $$
declare v_stock integer;
begin
  if not new.is_published then new.status:='inactive';
  else select quantity_available into v_stock from public.inventory where product_id=new.id;
       new.status:=case when coalesce(v_stock,0)>0 then 'active' else 'sold_out' end;
  end if;
  return new;
end $$;
create trigger products_sync_product_status before update of is_published on public.products for each row execute function public.sync_product_status_from_publication();

create or replace function public.admin_create_product(p_product jsonb, p_stock integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.products(category_id,name,slug,description,sku,price_cop,price_before_cop,is_published,is_featured)
  values(nullif(p_product->>'category_id','')::uuid,p_product->>'name',p_product->>'slug',coalesce(p_product->>'description',''),p_product->>'sku',(p_product->>'price_cop')::integer,nullif(p_product->>'price_before_cop','')::integer,coalesce((p_product->>'is_published')::boolean,false),coalesce((p_product->>'is_featured')::boolean,false)) returning id into v_id;
  insert into public.inventory(product_id,quantity_available) values(v_id,p_stock);
  return jsonb_build_object('id',v_id);
end $$;

insert into public.categories(name,slug,description,is_active) values
  ('Sombreros llaneros','sombreros-llaneros','Sombreros inspirados en el vestir y las faenas de los Llanos Orientales.',true),
  ('Cotizas y alpargatas','cotizas-alpargatas','Calzado tradicional asociado al vestir llanero.',true),
  ('Ponchos y ropa tradicional','ponchos-ropa-tradicional','Prendas y accesorios del vestir tradicional llanero.',true),
  ('Chinchorros y hamacas','chinchorros-hamacas','Piezas para el descanso y el hogar, inspiradas en la vida de llano.',true),
  ('Marroquinería y artículos de cuero','marroquineria-cuero','Artículos y accesorios de cuero para uso diario.',true),
  ('Artesanías','artesanias','Objetos artesanales y piezas decorativas.',true),
  ('Instrumentos musicales llaneros','instrumentos-musicales','Instrumentos vinculados al joropo y la música llanera.',true),
  ('Accesorios y decoración','accesorios-decoracion','Accesorios y objetos para llevar la identidad llanera al hogar.',true),
  ('Productos gastronómicos regionales','gastronomia-regional','Productos gastronómicos regionales disponibles en catálogo.',true)
on conflict(slug) do update set name=excluded.name,description=excluded.description,is_active=true;

update storage.buckets set file_size_limit=5242880,allowed_mime_types=array['image/webp'] where id='product-images';
