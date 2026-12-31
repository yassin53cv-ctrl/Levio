// Env: JSONBIN_BIN_ID, JSONBIN_MASTER_KEY, ADMIN_PASSWORD, IMGBB_KEY
const c=require('crypto'),hash=s=>c.createHash('sha256').update(String(s)).digest();
const clean=v=>typeof v==='string'?v.replace(/[<>"`\\]/g,'').slice(0,2000):Array.isArray(v)?v.map(clean):v;
let queue=Promise.resolve();
async function bin(data){const r=await fetch('https://api.jsonbin.io/v3/b/'+process.env.JSONBIN_BIN_ID+(data?'':'/latest'),{method:data?'PUT':'GET',headers:{'X-Master-Key':process.env.JSONBIN_MASTER_KEY,'Content-Type':'application/json'},body:data&&JSON.stringify(data)});
 if(!r.ok)throw Error('Database error '+r.status);return data||(await r.json()).record}
async function run(req){
 const b=req.body||{},pw=process.env.ADMIN_PASSWORD,admin=!!pw&&c.timingSafeEqual(hash(req.headers.authorization),hash(pw));
 if(req.method==='GET'&&!req.headers.authorization){const d=await bin();return{products:d.products,settings:d.settings}}
 if(b.action!=='order'&&!admin)throw Error('Wrong password');
 if(b.action==='image'){const r=await fetch('https://api.imgbb.com/1/upload?key='+process.env.IMGBB_KEY,{method:'POST',body:new URLSearchParams({image:b.image})});const j=await r.json();if(!j.success)throw Error('Image upload failed');return{url:j.data.url}}
 const d=await bin();if(req.method==='GET')return d;
 if(b.action==='order'){const o=b.order;if(d.orders.some(x=>x.id===o.id))return{ok:1};
  if(!o.items?.length||!o.name||!o.phone)throw Error('Incomplete order');
  const items=o.items.map(i=>{const p=d.products.find(p=>p.id===i.id),q=Math.floor(i.q);if(!p||!p.available||!(q>0)||p.stock<q)throw Error((p?p.name:'A product')+' is out of stock');p.stock-=q;return{id:p.id,name:p.name,size:(p.category==='musk'?['6 ml','12 ml']:['30 ml','50 ml'])[i.s?1:0],q,total:((p.salePrice||p.price)+(i.s?p.extra50:0))*q}});
  const sub=items.reduce((t,i)=>t+i.total,0),s=d.settings;
  d.orders.push(clean({id:String(o.id),name:o.name,phone:o.phone,email:o.email,address:o.address,pay:'Cash on Delivery',notes:o.notes,items,total:sub+(sub>=s.freeOver?0:s.shipping),status:'Pending',date:new Date().toISOString()}))}
 if(b.action==='save'){const p=clean(b.product),n=d.products.findIndex(x=>x.id===p.id);
  if(n>-1&&d.products[n].stock!==b.oldStock)throw Error('Stock changed while you were editing. Reopen the product.');
  n>-1?d.products[n]=p:d.products.push(p)}
 if(b.action==='delete')d.products=d.products.filter(p=>p.id!==b.id);
 if(b.action==='status'){const o=d.orders.find(o=>o.id===b.id);if(!o||o.status==='Cancelled')throw Error('A cancelled order cannot be changed');
  if(b.status==='Cancelled')o.items.forEach(i=>{const p=d.products.find(p=>p.id===i.id);if(p)p.stock+=i.q});o.status=b.status}
 if(b.action==='settings')d.settings={shipping:+b.shipping,freeOver:+b.freeOver};
 return bin(d)}
module.exports=(req,res)=>{const job=queue.then(()=>run(req));queue=job.catch(()=>{});return job.then(x=>res.status(200).json(x),e=>res.status(400).json({error:e.message}))};
