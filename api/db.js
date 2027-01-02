// Env: JSONBIN_BIN_ID, JSONBIN_MASTER_KEY, ADMIN_PASSWORD, IMGBB_KEY
const c=require('crypto'),hash=s=>c.createHash('sha256').update(String(s)).digest();
const clean=v=>typeof v==='string'?v.replace(/[<>"`\\]/g,'').slice(0,2000):Array.isArray(v)?v.map(clean):v;
let queue=Promise.resolve();
const txt=(v,n=300)=>String(v??'').replace(/[<>"`\\]/g,'').trim().slice(0,n);
const link=v=>/^https:\/\/[^\s"'<>`\\]+$/.test(v||'')?v:'';
const mkHash=(p,s=c.randomBytes(8).toString('hex'))=>s+':'+c.scryptSync(String(p),s,32).toString('hex');
const strip=({users,...d},owner)=>({...d,owner,users:owner?(users||[]).map(({u,on})=>({u,on})):[]});
const pub=d=>({products:d.products.map(({cost,...p})=>p),settings:d.settings,site:d.site||{},ad:d.ad?.on?d.ad:null,payments:(d.payments||[]).filter(p=>p.on),cod:d.cod!==false});
const findPromo=(d,code)=>(d.promos||[]).find(p=>p.on&&p.code===String(code||'').trim().toUpperCase());
function staff(d,h){const m=/^u ([^:]+):(.+)$/.exec(h||'');if(!m)return false;try{const u=(d.users||[]).find(x=>x.on&&x.u===decodeURIComponent(m[1]));if(!u)return false;const salt=u.h.split(':')[0];return mkHash(decodeURIComponent(m[2]),salt)===u.h}catch{return false}}
async function bin(data){const r=await fetch('https://api.jsonbin.io/v3/b/'+process.env.JSONBIN_BIN_ID+(data?'':'/latest'),{method:data?'PUT':'GET',headers:{'X-Master-Key':process.env.JSONBIN_MASTER_KEY,'Content-Type':'application/json'},body:data&&JSON.stringify(data)});
 if(!r.ok)throw Error('Database error '+r.status);return data||(await r.json()).record}
// ===== الإشعارات: Make (تليجرام) + Pushover =====
const MAKE_WEBHOOK=process.env.MAKE_WEBHOOK||'https://hook.eu1.make.com/xofs98r4pwh9keep2tt27pm3csgv9kbm';
const SHIPPING_WEBHOOK=process.env.SHIPPING_WEBHOOK||'https://hook.eu1.make.com/iwari7krqjc4w67sej7sk6pn27fr9dp3';
const PO_TOKEN=process.env.PUSHOVER_TOKEN||'abdz178d3h7m9f5hu4fziinkh6x831',PO_USER=process.env.PUSHOVER_USER||'upxtn4zbvs28qawykezh1fycb1qfzy';
const MSG_T={
 new:["Thank you for shopping with LÉVIO! We've successfully received your order, and it's currently being reviewed. We'll update you once your order is confirmed.","Thank you for choosing LÉVIO!"],
 confirmed:["Great news! Your order with LÉVIO has been confirmed and is now being prepared. We'll keep you updated on its shipping status.","Thank you for shopping with LÉVIO!"],
 shipped:["Your LÉVIO order has been shipped and is now on its way to you! Please stay available to receive your package.","Thank you for choosing LÉVIO. We hope you love your new items!"],
 cancelled:["We'd like to inform you that your LÉVIO order has been cancelled. If you have any questions or need assistance, please feel free to contact us.","Thank you for your interest in LÉVIO!"],
 delivered:["Your LÉVIO order has been delivered. We hope you love your new items!","Thank you for shopping with LÉVIO!"]};
const msgFor=(o,st)=>MSG_T[st]?`Hi ${o.name||'there'},\n\n${MSG_T[st][0]}\n\n${MSG_T[st][1]}`:'';
async function post(url,body,type='application/json'){try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':type},body,signal:AbortSignal.timeout(6000)});if(!r.ok)console.warn('notify HTTP',r.status);return r.ok}catch(e){console.warn('notify failed',e.message);return false}}
function telegram(o,st){return post(MAKE_WEBHOOK,JSON.stringify({brand:'LÉVIO',order_id:o.id,customer_name:o.name,customer_name_ar:o.name,phone:o.phone,governorate:'',address:o.address||'',notes:o.notes||'',products:(o.items||[]).map(i=>({name:i.name,quantity:i.q,price:i.total/i.q,size:i.size})),total_price:o.total,status:st,status_label:{new:'New order',confirmed:'Confirmed',shipped:'Shipped',delivered:'Delivered',cancelled:'Cancelled'}[st],customer_message:msgFor(o,st),payment_method:o.pay,currency:'EGP'}))}
function pushover(o){let n=String(o.phone||'').replace(/\D/g,'');if(/^01[0125]\d{8}$/.test(n))n='2'+n;
 const message=`🔔 NEW ORDER RECEIVED!\nYou have received a new order at LÉVIO.\n\n📦 Order ID: #${o.id}\n👤 Customer: ${o.name}\n📞 Phone: ${o.phone}\n🛒 Order Total: ${o.total} EGP\n💳 Payment Method: ${o.pay}\n\nPlease review the order details and contact the customer to confirm the order.`;
 const p={token:PO_TOKEN,user:PO_USER,title:'🛒 New LÉVIO Order #'+o.id,message:message.slice(0,1000),priority:'1',sound:'cashregister'};
 if(n){let wa='https://wa.me/'+n+'?text='+encodeURIComponent(msgFor(o,'new'));p.url=wa.length>500?'https://wa.me/'+n:wa;p.url_title='Open WhatsApp Customer'}
 return post('https://api.pushover.net/1/messages.json',new URLSearchParams(p).toString(),'application/x-www-form-urlencoded')}
async function run(req){
 const b=req.body||{},pw=process.env.ADMIN_PASSWORD,owner=!!pw&&c.timingSafeEqual(hash(req.headers.authorization),hash(pw));
 if(req.method==='GET'&&!req.headers.authorization)return pub(await bin());
 if(b.action==='promo'){const p=findPromo(await bin(),b.code);if(!p)throw Error('Invalid code');return{code:p.code,type:p.type,value:p.value}}
 if(b.action==='shot'){if(typeof b.image!=='string'||b.image.length>60000||!b.image.startsWith('/9j/'))throw Error('Invalid screenshot');const r=await fetch('https://api.imgbb.com/1/upload?key='+process.env.IMGBB_KEY,{method:'POST',body:new URLSearchParams({image:b.image})});const j=await r.json();if(!j.success)throw Error('Image upload failed');return{url:j.data.url}}
 const isPublic=b.action==='order',admin=owner||(!isPublic&&staff(await bin(),req.headers.authorization));
 if(!isPublic&&!admin)throw Error('Wrong password');
 if(b.action==='image'){const r=await fetch('https://api.imgbb.com/1/upload?key='+process.env.IMGBB_KEY,{method:'POST',body:new URLSearchParams({image:b.image})});const j=await r.json();if(!j.success)throw Error('Image upload failed');return{url:j.data.url}}
 const d=await bin();if(req.method==='GET')return strip(d,owner);
 let fresh,moved;
 if(b.action==='order'){const o=b.order;if(d.orders.some(x=>x.id===o.id))return{ok:1};
  if(!o.items?.length||!o.name||!o.phone)throw Error('Incomplete order');
  const items=o.items.map(i=>{const p=d.products.find(p=>p.id===i.id),q=Math.floor(i.q);if(!p||!p.available||!(q>0)||p.stock<q)throw Error((p?p.name:'A product')+' is out of stock');p.stock-=q;return{id:p.id,...(+p.cost>0&&{cost:+p.cost*q}),name:p.name,size:(p.category==='musk'?['6 ml','12 ml']:['30 ml','50 ml'])[i.s?1:0],q,total:((p.salePrice||p.price)+(i.s?p.extra50:0))*q}});
  const chosen=(d.payments||[]).find(p=>p.on&&p.name===o.pay),pay=chosen?chosen.name:d.cod!==false&&(o.pay||'Cash on Delivery')==='Cash on Delivery'?'Cash on Delivery':null;
  if(!pay)throw Error('This payment method is not available. Refresh the page.');
  const shot=link(o.shot);if(pay!=='Cash on Delivery'&&!shot.startsWith('https://i.ibb.co/'))throw Error('Upload the transfer screenshot');
  const sub=items.reduce((t,i)=>t+i.total,0),s=d.settings;
  const code=findPromo(d,o.promo);if(o.promo&&!code)throw Error('This promo code is no longer valid');
  const ship=sub>=s.freeOver?0:s.shipping;
  const off=code?Math.min(sub,Math.round(code.type==='percent'?sub*code.value/100:code.value)):0;
  d.orders.push(fresh=clean({id:String(o.id),name:o.name,phone:o.phone,email:o.email,address:o.address,pay,shot:pay==='Cash on Delivery'?'':shot,notes:o.notes,items,promo:code?.code||'',discount:off,shipping:ship,total:sub-off+ship,status:'Pending',date:new Date().toISOString()}))}
 if(isPublic){await bin(d);await Promise.all([telegram(fresh,'new'),pushover(fresh)]);return{ok:1}}
 if(b.action==='save'){const p=clean(b.product),n=d.products.findIndex(x=>x.id===p.id);
  if(n>-1&&d.products[n].stock!==b.oldStock)throw Error('Stock changed while you were editing. Reopen the product.');
  n>-1?d.products[n]=p:d.products.push(p)}
 if(b.action==='delete')d.products=d.products.filter(p=>p.id!==b.id);
 if(b.action==='status'){const o=d.orders.find(o=>String(o.id)===String(b.id));if(!o||o.status==='Cancelled')throw Error('A cancelled order cannot be changed');
  if(b.status==='Cancelled')o.items.forEach(i=>{const p=d.products.find(p=>p.id===i.id);if(p)p.stock+=i.q});if(o.status!==b.status)moved=o;o.status=b.status}
 if(b.action==='orderDelete'){const o=d.orders.find(o=>String(o.id)===String(b.id));if(!o)throw Error('الطلب مش موجود');
  if(['Pending','Confirmed','Processing'].includes(o.status))(o.items||[]).forEach(i=>{const p=d.products.find(p=>p.id===i.id);if(p)p.stock+=i.q});
  d.orders=d.orders.filter(x=>x!==o)}
 let courier;
 if(b.action==='courier'){const o=d.orders.find(o=>String(o.id)===String(b.id)),name=txt(b.name,60),phone=txt(b.phone,20);if(!o)throw Error('الطلب مش موجود');if(!name||!phone)throw Error('اكتب اسم المندوب ورقم تليفونه');o.courier_name=name;o.courier_phone=phone;courier=o}
 if(b.action==='settings')d.settings={shipping:+b.shipping,freeOver:+b.freeOver};
 const list=a=>(Array.isArray(a)?a:[]).slice(0,50);
 if(b.action==='promos')d.promos=list(b.list).map(p=>({code:txt(p.code,30).toUpperCase(),type:p.type==='fixed'?'fixed':'percent',value:Math.max(0,Math.min(+p.value||0,p.type==='fixed'?1e6:100)),on:!!p.on})).filter(p=>p.code);
 if(b.action==='payments')d.payments=list(b.list).map(p=>({name:txt(p.name,40),number:txt(p.number,60),logo:link(p.logo),note:txt(p.note),on:!!p.on})).filter(p=>p.name);
 if(b.action==='cod')d.cod=!!b.on;
 if((b.action==='cod'||b.action==='payments')&&d.cod===false&&!(d.payments||[]).some(p=>p.on))throw Error('لازم تسيب طريقة دفع واحدة مفعّلة على الأقل');
 if(b.action==='site'){const v=b.site||{},o={};for(const k of ['announce','heroTitle','heroText'])o[k]=txt(v[k]);for(const k of ['heroImage','logo','instagram','facebook','tiktok'])o[k]=link(v[k]);o.whatsapp=String(v.whatsapp||'').replace(/\D/g,'').slice(0,15);d.site=o}
 if(b.action==='ad'){const v=b.ad||{};d.ad={on:!!v.on,title:txt(v.title,80),text:txt(v.text),image:link(v.image),at:Date.now()}}
 if(b.action==='userSave'||b.action==='userDelete'){if(!owner)throw Error('Only the owner can manage users');const u=txt(b.u,32);d.users=d.users||[];const old=d.users.find(x=>x.u===u);d.users=d.users.filter(x=>x.u!==u);
  if(b.action==='userSave'){if(!u||u.includes(':')||(!old&&String(b.p||'').length<8)||(b.p&&String(b.p).length<8))throw Error('Password must be at least 8 characters');d.users.push({u,h:b.p?mkHash(b.p):old.h,on:!!b.on})}}
 const out=strip(await bin(d),owner);
 if(moved&&moved.status!=='Processing'&&moved.status!=='Pending')await telegram(moved,moved.status.toLowerCase());
 if(courier)out.notified=await post(SHIPPING_WEBHOOK,JSON.stringify({brand:'LÉVIO',event_type:'courier_assigned',order_id:courier.id,customer_name:courier.name,customer_phone:courier.phone,courier_name:courier.courier_name,courier_phone:courier.courier_phone,order_total:courier.total,currency:'EGP'}));
 return out}
module.exports=(req,res)=>{const job=queue.then(()=>run(req));queue=job.catch(()=>{});return job.then(x=>res.status(200).json(x),e=>res.status(400).json({error:e.message}))};
