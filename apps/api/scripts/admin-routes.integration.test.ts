import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { errorHandler } from '../src/middlewares/errors.js';

process.env.SUPABASE_URL='http://127.0.0.1:1';
process.env.SUPABASE_ANON_KEY='integration-anon-placeholder';
process.env.SUPABASE_SERVICE_ROLE_KEY='integration-service-placeholder';
process.env.WEB_ORIGIN='http://localhost:3000';
process.env.PAYMENT_SIMULATOR_TEST_MODE='false';
const {api}=await import('../src/routes/api.js');
const app=express();app.use(express.json());app.use('/api/v1',api);app.use(errorHandler);
let server:ReturnType<typeof app.listen>;let origin='';
before(async()=>{server=app.listen(0);await new Promise<void>(resolve=>server.once('listening',resolve));const address=server.address();if(!address||typeof address==='string')throw new Error('No se pudo iniciar API test');origin=`http://127.0.0.1:${address.port}/api/v1`;});
after(async()=>{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));});

const id='11111111-1111-4111-8111-111111111111';
const cases:Array<[string,string]>=[
['GET','/products'],['POST','/products'],['PATCH',`/products/${id}`],['DELETE',`/products/${id}`],
['POST',`/products/${id}/images`],['PUT',`/products/${id}/images/${id}`],['PATCH',`/products/${id}/images/${id}/primary`],['DELETE',`/products/${id}/images/${id}`],['PATCH',`/products/${id}/inventory`],
['GET','/inventory'],['GET','/inventory/movements'],['GET','/inventory/reconciliation'],['POST','/inventory/receipts'],['POST','/inventory/issues'],['PATCH',`/inventory/${id}/threshold`],
['GET','/categories'],['POST','/categories'],['PATCH',`/categories/${id}`],['DELETE',`/categories/${id}`],
['GET','/orders'],['GET',`/orders/${id}`],['PATCH',`/orders/${id}/status`],['POST',`/orders/${id}/returns`],
['GET','/users'],['GET',`/users/${id}/orders`],['PATCH',`/users/${id}/role`],['PATCH',`/users/${id}/active`],
['GET','/reports/sales'],['GET','/reports'],['GET','/dashboard'],['GET','/audit'],['GET','/payments'],['GET',`/payments/${id}/events`],['POST','/payments/expire']
];
const privateCustomerCases:Array<[string,string]>=[
['GET','/me'],['PATCH','/me'],['GET','/me/addresses'],['POST','/me/addresses'],['PATCH',`/me/addresses/${id}`],['DELETE',`/me/addresses/${id}`],
['GET','/cart'],['POST','/cart/items'],['PATCH',`/cart/items/${id}`],['DELETE',`/cart/items/${id}`],['POST','/checkout'],
['GET','/payments/config'],['GET',`/payments/${id}`],['POST',`/payments/${id}/process`],['POST',`/payments/${id}/resolve`],['POST',`/payments/${id}/cancel`],
['GET','/me/orders'],['GET',`/me/orders/${id}`]
];
test('las rutas privadas de cliente y admin requieren sesión antes de procesar datos',async()=>{
  const health=await fetch(`${origin}/health`);assert.equal(health.status,200);assert.deepEqual(await health.json(),{status:'ok'});
  for(const [method,path] of [...privateCustomerCases,...cases.map(([verb,route]):[string,string]=>[verb,`/admin${route}`])]){
    const response=await fetch(origin+path,{method,headers:{'content-type':'application/json'},body:['POST','PATCH','PUT'].includes(method)?'{}':undefined});
    assert.equal(response.status,401,`${method} ${path} debe devolver 401 sin sesión`);
    const contentType=response.headers.get('content-type')??'';assert.match(contentType,/application\/json/,`${method} ${path} debe responder JSON`);
  }
  assert.equal(privateCustomerCases.length+cases.length,52);
});
