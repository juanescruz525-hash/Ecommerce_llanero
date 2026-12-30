import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressInputSchema, catalogQuerySchema, categoryInputSchema, productInputSchema, uuidSchema } from '../src/validators/schemas.js';

test('valida creación de producto y valores iniciales por defecto',()=>{
  const parsed=productInputSchema.parse({name:'Sombrero tejido',slug:'sombrero-tejido',sku:'SOM-001',price_cop:120000});
  assert.equal(parsed.is_published,false);assert.equal(parsed.is_featured,false);assert.equal(parsed.stock,0);
});
test('rechaza precios fraccionarios o negativos y slugs inseguros',()=>{
  const base={name:'Producto',slug:'producto',sku:'P-001',price_cop:1000};
  assert.equal(productInputSchema.safeParse({...base,price_cop:-1}).success,false);
  assert.equal(productInputSchema.safeParse({...base,price_cop:1.5}).success,false);
  assert.equal(productInputSchema.safeParse({...base,slug:'Producto / 1'}).success,false);
  assert.equal(productInputSchema.safeParse({...base,stock:-1}).success,false);
});
test('valida categorías y asigna estado activo por defecto',()=>{
  const parsed=categoryInputSchema.parse({name:'Artesanías',slug:'artesanias'});
  assert.equal(parsed.is_active,true);
  assert.equal(categoryInputSchema.safeParse({name:'X',slug:'Artesanías'}).success,false);
});
test('requiere destinatario, dirección, ciudad, departamento y teléfono',()=>{
  const parsed=addressInputSchema.safeParse({recipient:'María Pérez',line1:'Calle 10 # 20-30',city:'Villavicencio',department:'Meta',phone:'3001234567'});
  assert.equal(parsed.success,true);
  assert.equal(addressInputSchema.safeParse({recipient:'M',line1:'Calle 1',city:'',department:'Meta',phone:'123'}).success,false);
});
test('valida límites, ordenamiento y categoría del catálogo',()=>{
  const parsed=catalogQuerySchema.parse({page:'2',limit:'24',sort:'price_desc',category:'artesanias'});
  assert.equal(parsed.page,2);assert.equal(parsed.limit,24);assert.equal(parsed.sort,'price_desc');
  assert.equal(catalogQuerySchema.safeParse({limit:'999'}).success,false);
  assert.equal(catalogQuerySchema.safeParse({sort:'random'}).success,false);
  assert.equal(catalogQuerySchema.safeParse({minPrice:'500',maxPrice:'100'}).success,false);
});
test('acepta UUID de identificador y rechaza texto arbitrario',()=>{
  assert.equal(uuidSchema.safeParse('a2ea1308-2d44-49e6-8a9f-83d495e1eaa1').success,true);
  assert.equal(uuidSchema.safeParse('order-123').success,false);
});
