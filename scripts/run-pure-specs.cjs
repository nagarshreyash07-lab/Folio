// Fallback for machines without installed dependencies: runs dependency-free specs only. Use Jest otherwise.
const fs=require('fs'),path=require('path'),assert=require('util');
const ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:1,target:9,esModuleInterop:true}}).outputText,f);
const tests=[];let stack=[];
global.describe=(n,f)=>{stack.push(n);f();stack.pop()};
global.it=global.test=(n,f)=>tests.push([[...stack,n].join(' > '),f]);
const eq=assert.isDeepStrictEqual;
global.expect=a=>({toBe:e=>{if(!Object.is(a,e))throw Error(`expected ${String(e)} got ${String(a)}`)},toEqual:e=>{if(!eq(a,e))throw Error('not equal')},toContain:e=>{if(!a?.includes(e))throw Error('missing '+e)},toBeNull:()=>{if(a!==null)throw Error('not null')},toThrow:m=>{try{a()}catch(e){if(m&&!String(e.message).match(m))throw e;return}throw Error('did not throw')}});
const files=process.argv.slice(2);for(const f of files.length?files:['transfers/resale','payments/payment.math','payments/payment-state','entitlements/entitlement-policy'].map(n=>'apps/api/src/'+n+'.spec.ts'))require(path.resolve(f));
(async()=>{let p=0,fail=0;for(const[n,f]of tests){try{await f();p++}catch(e){fail++;console.log('FAIL',n,e.message)}}console.log(`${p} passed, ${fail} failed`);process.exit(fail?1:0)})();
