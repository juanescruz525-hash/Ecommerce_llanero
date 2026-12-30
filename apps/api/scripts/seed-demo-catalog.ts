import 'dotenv/config';
import sharp from 'sharp';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en apps/api/.env');
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_CATALOG !== 'true') throw new Error('La carga de demostración está bloqueada en producción.');
const db = createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});

const categories=[
  {name:'Sombreros llaneros',slug:'sombreros-llaneros',description:'Sombreros inspirados en el vestir y las faenas de los Llanos Orientales.'},
  {name:'Cotizas y alpargatas',slug:'cotizas-alpargatas',description:'Calzado tradicional asociado al vestir llanero.'},
  {name:'Ponchos y ropa tradicional',slug:'ponchos-ropa-tradicional',description:'Prendas y accesorios del vestir tradicional llanero.'},
  {name:'Chinchorros y hamacas',slug:'chinchorros-hamacas',description:'Piezas para el descanso y el hogar, inspiradas en la vida de llano.'},
  {name:'Marroquinería y artículos de cuero',slug:'marroquineria-cuero',description:'Artículos y accesorios de cuero para uso diario.'},
  {name:'Artesanías',slug:'artesanias',description:'Objetos artesanales y piezas decorativas.'},
  {name:'Instrumentos musicales llaneros',slug:'instrumentos-musicales',description:'Instrumentos vinculados al joropo y la música llanera.'},
  {name:'Accesorios y decoración',slug:'accesorios-decoracion',description:'Accesorios y objetos para el hogar con inspiración regional.'},
  {name:'Productos gastronómicos regionales',slug:'gastronomia-regional',description:'Productos gastronómicos regionales disponibles en catálogo.'},
];

const demos=[
  {category:'sombreros-llaneros',name:'Sombrero de ala ancha · muestra',sku:'DEMO-SOM-001',slug:'demo-sombrero-ala-ancha',price:185000,before:215000,stock:8,featured:true,art:'hat',description:'Producto de demostración. Silueta de ala ancha inspirada en el sombrero presente en descripciones históricas del vestir llanero. Material, talla y procedencia deben confirmarse para una referencia comercial real.'},
  {category:'cotizas-alpargatas',name:'Cotizas tradicionales · muestra',sku:'DEMO-COT-002',slug:'demo-cotizas-tradicionales',price:72000,before:null,stock:12,featured:false,art:'shoes',description:'Producto de demostración inspirado en las cotizas y alpargatas mencionadas en el vestir tradicional de los Llanos. La composición, horma y tallas de una referencia real se deben confirmar con su fabricante.'},
  {category:'ponchos-ropa-tradicional',name:'Poncho de bayeta · muestra',sku:'DEMO-PON-003',slug:'demo-poncho-bayeta',price:148000,before:169000,stock:6,featured:false,art:'poncho',description:'Producto de demostración inspirado en prendas de abrigo y bayetones descritos en la indumentaria histórica llanera. Tejido, color y procedencia quedan por especificar para una venta real.'},
  {category:'chinchorros-hamacas',name:'Hamaca de cuerda · muestra',sku:'DEMO-HAM-004',slug:'demo-hamaca-cuerda',price:260000,before:null,stock:4,featured:false,art:'hammock',description:'Producto de demostración inspirado en las hamacas de cuerda registradas en relatos sobre el menaje tradicional de los Llanos. No representa una pieza de un artesano o taller específico.'},
  {category:'marroquineria-cuero',name:'Bolso de cuero · muestra',sku:'DEMO-CUE-005',slug:'demo-bolso-cuero',price:198000,before:225000,stock:5,featured:false,art:'leather',description:'Producto de demostración de marroquinería. La ilustración representa un bolso de cuero de uso cotidiano; tipo de cuero, proceso y fabricante deben confirmarse antes de comercializar una referencia real.'},
  {category:'artesanias',name:'Canasto tejido · muestra',sku:'DEMO-ART-006',slug:'demo-canasto-tejido',price:89000,before:null,stock:9,featured:false,art:'basket',description:'Producto de demostración de artesanía. Diseño inspirado en cestería de fibras vegetales; no atribuye técnica, material ni autoría a una comunidad o taller particular.'},
  {category:'instrumentos-musicales',name:'Cuatro llanero · muestra',sku:'DEMO-INS-007',slug:'demo-cuatro-llanero',price:540000,before:590000,stock:3,featured:true,art:'cuatro',description:'Producto de demostración inspirado en el cuatro llanero y otros instrumentos que acompañan la música de la región. Maderas, afinación y construcción de una pieza real se deben verificar con su luthier.'},
  {category:'accesorios-decoracion',name:'Centro tejido de palma · muestra',sku:'DEMO-DEC-008',slug:'demo-centro-tejido-palma',price:64000,before:null,stock:10,featured:false,art:'palm',description:'Producto de demostración para decoración, ilustrado como una pieza tejida de fibras naturales. Material y técnica no se atribuyen a un origen artesanal específico.'},
  {category:'gastronomia-regional',name:'Pan de arroz del Meta · muestra',sku:'DEMO-GAS-009',slug:'demo-pan-arroz-meta',price:24000,before:null,stock:20,featured:true,art:'bread',description:'Producto de demostración inspirado en el pan de arroz, amasijo representativo de la gastronomía del Meta. Ingredientes, fabricante, peso y conservación deben confirmarse antes de ofrecer un producto real.'},
];

function illustration(kind:string){
  const objects:Record<string,string>={
    hat:`<ellipse cx="450" cy="640" rx="270" ry="66" fill="#65432D"/><ellipse cx="450" cy="621" rx="230" ry="42" fill="#8C603D"/><path d="M300 615c8-173 69-258 150-258s142 85 150 258H300Z" fill="#725039"/><path d="M315 575c91 31 179 31 270 0v35c-94 29-182 29-270 0v-35Z" fill="#A66D43"/><path d="M332 580c79 21 157 21 236 0" stroke="#D6AE77" stroke-width="7"/><path d="M344 470c71 26 141 26 212 0" stroke="#94704F" stroke-width="3"/>`,
    shoes:`<path d="M170 585c86-20 130-91 176-114 25-12 61-14 83 3l-30 87c-9 27-26 42-59 47l-125 19c-45 7-70-9-45-42Z" fill="#B58452"/><path d="M480 650c79-27 103-91 145-117 27-17 67-20 89-4l-24 85c-9 34-31 49-66 54l-99 13c-47 6-68-8-45-31Z" fill="#8B613F"/><path d="m228 582 168-68m112 111 153-73" stroke="#E8D4AD" stroke-width="10" stroke-linecap="round"/><path d="M190 632c94-10 174-26 231-52m78 111c76-9 160-34 223-67" stroke="#523D2D" stroke-width="9" stroke-linecap="round"/>`,
    poncho:`<path d="M250 393 450 310l200 83-48 319H298l-48-319Z" fill="#98492F"/><path d="M250 393 450 310l200 83-48 55H298l-48-55Z" fill="#31503B"/><path d="M309 458v247m54-247v247m54-247v247m66-247v247m54-247v247m54-247v247" stroke="#D9B27D" stroke-width="8"/><path d="M300 505h300M290 590h320" stroke="#E3D0A7" stroke-width="10"/><path d="M450 310v70" stroke="#D9B27D" stroke-width="9"/>`,
    hammock:`<path d="M176 390c20 206 93 327 274 352 181-25 254-146 274-352" stroke="#684B37" stroke-width="13" fill="none"/><path d="M203 411c94 159 171 241 247 280m-208-310c83 162 139 261 208 310m-168-317c58 167 106 271 168 317m-126-315c36 171 75 270 126 315m42-315c-36 171-75 270-126 315m168-317c-58 167-106 271-168 317m208-310c-83 162-139 261-208 310m247-280c-94 159-171 241-247 280" stroke="#B17C50" stroke-width="8"/><path d="M176 390h548" stroke="#D4B17E" stroke-width="15" stroke-linecap="round"/>`,
    leather:`<path d="M312 409c4-83 54-127 138-127s134 44 138 127" stroke="#533A29" stroke-width="23" fill="none"/><path d="M258 411h384l-34 302H292l-34-302Z" fill="#805238"/><path d="M280 436h340v250H280z" fill="#9A6A45"/><path d="M352 445c0 47 24 69 68 69s68-22 68-69" stroke="#D1A775" stroke-width="8" fill="none"/><rect x="412" y="538" width="76" height="59" rx="8" fill="#65432D"/><path d="M316 647h268m-244 19h220" stroke="#D4AC79" stroke-width="3" stroke-dasharray="4 8"/>`,
    basket:`<path d="M275 457c12-82 64-121 175-121s163 39 175 121" stroke="#715139" stroke-width="22" fill="none"/><path d="M205 456h490l-54 240H259l-54-240Z" fill="#B48A56"/><path d="M230 487h440M241 534h418M252 581h396M263 628h374M274 675h352" stroke="#77563A" stroke-width="13"/><path d="M280 465v220m57-220v220m57-220v220m57-220v220m57-220v220m57-220v220" stroke="#D6B77C" stroke-width="9"/>`,
    cuatro:`<path d="M410 280h80v246c69 9 119 73 119 158 0 102-74 177-159 177S291 686 291 584c0-85 50-149 119-158V280Z" fill="#9C623E"/><path d="M426 306h48v245c-62 0-101 47-101 108 0 66 48 115 107 115s107-49 107-115c0-61-39-108-101-108V306Z" fill="#C18A59"/><circle cx="450" cy="605" r="36" fill="#513925"/><circle cx="450" cy="605" r="20" fill="#D8B37A"/><path d="M423 298v286m9-286v286m9-286v286m9-286v286m9-286v286m9-286v286m9-286v286" stroke="#F2D9AA" stroke-width="3"/><path d="M415 335h70m-70 42h70m-70 42h70m-70 42h70" stroke="#68452E" stroke-width="5"/>`,
    palm:`<ellipse cx="450" cy="560" rx="205" ry="180" fill="#A98556"/><ellipse cx="450" cy="550" rx="166" ry="142" fill="#D3B57D"/><ellipse cx="450" cy="548" rx="125" ry="103" fill="#8D704D"/><ellipse cx="450" cy="547" rx="84" ry="65" fill="#E1C995"/><path d="M278 458c111 68 234 150 345 218m-372-160c111 68 234 150 345 218m-332-286c-3 112-4 232 0 344m72-380c-3 112-4 232 0 344m72-367c-3 112-4 232 0 344m72-367c-3 112-4 232 0 344m72-340c-3 112-4 232 0 344m-293-278c111 68 234 150 345 218m-346-150c111 68 234 150 345 218" stroke="#73573C" stroke-width="7"/>`,
    bread:`<ellipse cx="450" cy="684" rx="260" ry="50" fill="#8D6847" opacity=".25"/><path d="M229 534c6-98 82-164 179-161 39 1 65 20 87 48 32-40 68-52 112-38 76 25 104 99 81 179-25 88-102 133-231 128-141-6-235-49-228-156Z" fill="#C7803E"/><path d="M272 535c10-67 58-112 116-109 33 2 52 20 68 44-22 29-37 73-40 128-71-6-125-27-144-63Zm201-66c24-29 49-40 77-31 42 14 62 57 52 105-12 56-55 89-128 97-4-65-3-126-1-171Z" fill="#E0A45C"/><path d="M286 549c78 46 166 63 261 48m-231-95c70 39 140 50 206 39" stroke="#F0C980" stroke-width="10" stroke-linecap="round"/>`,
  };
  const drawing=objects[kind]??objects.palm;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100" viewBox="0 0 900 1100"><defs><linearGradient id="paper" x1="0" y1="0" x2="900" y2="1100"><stop stop-color="#E8DFCE"/><stop offset="1" stop-color="#CFC0A8"/></linearGradient><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#50604A"/><stop offset="1" stop-color="#2D4234"/></linearGradient></defs><path fill="url(#paper)" d="M0 0h900v1100H0z"/><circle cx="690" cy="215" r="92" fill="#D9B77D" opacity=".72"/><path d="M0 784c191-72 341-21 479 1 168 27 290-68 421-36v351H0V784Z" fill="#9C9C76" opacity=".45"/><path d="M0 867c207-82 359 5 505 8 164 3 267-74 395-38v263H0V867Z" fill="url(#shade)"/><path d="M56 958c177-31 291 38 433 43 138 5 269-36 361-25" fill="none" stroke="#D7B67F" stroke-opacity=".52" stroke-width="2"/><ellipse cx="450" cy="737" rx="300" ry="31" fill="#3D4032" opacity=".18"/><g>${drawing}</g><rect x="44" y="44" width="812" height="1012" rx="2" fill="none" stroke="#F9F4E9" stroke-opacity=".8" stroke-width="2"/><text x="62" y="93" fill="#354738" font-family="Georgia,serif" font-size="18" letter-spacing="6">RAÍZ LLANERA</text><text x="62" y="1022" fill="#F6F0E3" font-family="Arial,sans-serif" font-size="12" letter-spacing="5">COLECCIÓN DE DEMOSTRACIÓN</text><text x="825" y="1022" text-anchor="end" fill="#F6F0E3" font-family="Arial,sans-serif" font-size="12" letter-spacing="3">META · CO</text></svg>`;
}

async function run(){
  const {data:categoryRows,error:categoryError}=await db.from('categories').upsert(categories.map(c=>({...c,is_active:true})),{onConflict:'slug'}).select('id,slug');
  if(categoryError)throw categoryError;
  const categoryId=new Map(categoryRows.map(c=>[c.slug,c.id]));
  for(const demo of demos){
    const category_id=categoryId.get(demo.category);if(!category_id)throw new Error(`Categoría faltante: ${demo.category}`);
    const {data:product,error:productError}=await db.from('products').upsert({category_id,name:demo.name,slug:demo.slug,description:demo.description,sku:demo.sku,price_cop:demo.price,price_before_cop:demo.before,is_published:true,is_featured:demo.featured},{onConflict:'slug'}).select('id').single();
    if(productError)throw productError;
    const {error:inventoryError}=await db.from('inventory').upsert({product_id:product.id,quantity_available:demo.stock},{onConflict:'product_id'});
    if(inventoryError)throw inventoryError;
    const svg=Buffer.from(illustration(demo.art));
    const webp=await sharp(svg,{limitInputPixels:2_000_000}).webp({quality:88,effort:5}).toBuffer();
    const storage_path=`demo-catalog/${demo.slug}.webp`;
    const {error:storageError}=await db.storage.from('product-images').upload(storage_path,webp,{contentType:'image/webp',upsert:true,cacheControl:'3600'});
    if(storageError)throw storageError;
    const {error:imageError}=await db.from('product_images').upsert({product_id:product.id,storage_path,alt_text:`Ilustración de demostración: ${demo.name}`,sort_order:0,is_primary:true},{onConflict:'storage_path'});
    if(imageError)throw imageError;
    console.log(`Cargado ${demo.sku} → ${demo.slug}`);
  }
  console.log(`Catálogo de demostración listo: ${demos.length} productos, ${categories.length} categorías.`);
}
run().catch(error=>{console.error('No se pudo cargar el catálogo de demostración:',error);process.exitCode=1;});
