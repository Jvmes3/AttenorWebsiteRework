const test = require('node:test');
const assert = require('node:assert/strict');
process.env.SESSION_SECRET = 'assessment-routing-tests-at-least-thirty-two-characters';
process.env.VERCEL_ENV = 'preview';
process.env.ATTENOR_ASSESSMENT_PREVIEW = '1';
delete process.env.ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH;
const router = require('../api/assessments');
const operations = require('../api/_lib/assessments');
const config = require('../vercel.json');
const { readdirSync } = require('node:fs');
function response() { return { headers: {}, setHeader(name,value) { this.headers[name]=value; }, end(value) { this.body=JSON.parse(value); } }; }
test('every public assessment URL rewrites to its original handler through one deployment function', async context => {
  for (const operation of ['session','access','questions','submit','admin','client']) {
    assert.ok(config.rewrites.some(rule => rule.source === `/api/assessment-${operation}` && rule.destination === `/api/assessments?operation=${operation}`));
    const spy=context.mock.method(operations,operation,async(req,res)=>{res.called=operation;});
    const req={url:`/api/assessments?operation=${operation}`,query:{operation},method:'GET'};
    const res=response(); await router(req,res); assert.equal(res.called,operation); assert.equal(spy.mock.calls[0].arguments[0],req); spy.mock.restore();
  }
  assert.ok(readdirSync(require('node:path').join(__dirname,'../api')).filter(name=>name.endsWith('.js')).length <= 12);
});
test('a known public route cannot be switched by an injected operation, and unknown handlers reject', async context => {
  const session=context.mock.method(operations,'session',async(req,res)=>{res.called='session';});
  const res=response();await router({url:'/api/assessment-session?operation=admin',query:{operation:'admin'}},res);assert.equal(res.called,'session');
  session.mock.restore();
  for(const operation of ['facilitatorAuth','constructor','__proto__','nope']) {const res=response();await router({query:{operation}},res);assert.equal(res.statusCode,404);}
});
test('consolidated routes still reject anonymous dashboard access and unsupported methods',async()=>{
  for(const operation of ['admin','client']) {const res=response();await router({method:'GET',query:{operation},headers:{host:'localhost:8000'}},res);assert.equal(res.statusCode,401);}
  const res=response();await router({method:'DELETE',query:{operation:'session'},headers:{host:'localhost:8000'}},res);assert.equal(res.statusCode,405);
});
