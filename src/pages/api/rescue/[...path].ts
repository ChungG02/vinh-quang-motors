import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
export const prerender = false;
const runtime=env as unknown as {SMART_RESCUE?: {fetch(request:Request):Promise<Response>};RESCUE_PROXY_SECRET?:string;VQ_RESCUE_ENABLED?:string};
const responseHeaders={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const err=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:responseHeaders});
const route=/^requests\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(\/(?:cancel|photo|feedback|share))?$/i;
async function boundedBody(request:Request,max=16384){if(Number(request.headers.get('content-length'))>max)throw Error('too large');const reader=request.body?.getReader();if(!reader)throw Error('missing');let size=0;const chunks:Uint8Array[]=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('too large')}chunks.push(value)}}finally{reader.releaseLock()}const result=new Uint8Array(size);let offset=0;for(const value of chunks){result.set(value,offset);offset+=value.length;}return result;}
const proxy:APIRoute=async({request,params,url})=>{
 if(runtime.VQ_RESCUE_ENABLED!=='true')return err(404,'Tính năng cứu hộ chưa bật trên website này.');
 const path=params.path||'',method=request.method;
 const allowed=method==='GET'&&(path==='config'||route.test(path)&&path.split('/').length===2)||method==='POST'&&(path==='requests'||route.test(path)&&path.split('/').length===3);
 if(!allowed)return err(404,'API không tồn tại.');
 if(request.headers.get('sec-fetch-site')==='cross-site'||(request.headers.has('origin')&&request.headers.get('origin')!==url.origin)||method==='POST'&&request.headers.get('origin')!==url.origin)return err(403,'Nguồn gửi không hợp lệ.');
 if(!runtime.SMART_RESCUE||!runtime.RESCUE_PROXY_SECRET||runtime.RESCUE_PROXY_SECRET.length<32)return err(503,'Kênh cứu hộ chưa được cấu hình.');
 const headers=new Headers({'x-rescue-proxy-secret':runtime.RESCUE_PROXY_SECRET,'x-rescue-client-ip':request.headers.get('CF-Connecting-IP')||'local'});
 const auth=request.headers.get('authorization');if(auth&&/^Bearer [a-f0-9]{64}$/.test(auth))headers.set('Authorization',auth);
 let body:Uint8Array|undefined;if(method==='POST'){if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return err(415,'Chỉ hỗ trợ JSON.');try{body=await boundedBody(request,path.endsWith('/photo')?825000:16384)}catch{return err(413,'Dữ liệu quá lớn hoặc không hợp lệ.');}headers.set('Content-Type','application/json');}
 try{const res=await runtime.SMART_RESCUE.fetch(new Request('https://smart-rescue.internal/api/customer/'+path,{method,headers,...(body?{body:body.buffer as ArrayBuffer}:{})}));return new Response(res.body,{status:res.status,headers:responseHeaders});}catch{return err(503,'Không kết nối được hệ thống cứu hộ.');}
};
export const GET=proxy;export const POST=proxy;
export const ALL:APIRoute=()=>err(405,'Phương thức không được hỗ trợ.');
