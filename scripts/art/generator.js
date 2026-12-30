/*
 * The crayon art generator, ported from the approved mock (wireframe v3, «dusk crayon»). All of it is original.
 * It runs in a browser page that `scripts/render-art.ts` opens; nothing here ships to the site.
 * Every piece is seeded, so a rerun draws the same strokes. Coordinates are the mock's own.
 */
'use strict';

// ---------- seeded random + helpers ----------
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let rnd = mulberry(1);
const seed = s => { rnd = mulberry(s); };
const rr = (a,b) => a + (b-a)*rnd();
const pick = a => a[Math.floor(rnd()*a.length)];
const f = n => Math.round(n*10)/10;
let uidN = 0; const uid = p => `${p}${++uidN}`;

const P = {
  orange:['#ee7a2e','#ffb04e','#b23f1d'],
  amberF:['#f9b43f','#ffd978','#cf6f1c'],
  violet:['#7b63d0','#a891ef','#3d2d8c'],
  lilac:['#b4a0ea','#ddd1fb','#6f5db5'],
  blue:['#3352b5','#6585e2','#18256b'],
  cream:['#f3e8d4','#fffaf0','#b8a6cf'],
  coral:['#e7625b','#ff9c7c','#9b2f3b'],
  green:['#3a6b55','#6e9a6b','#1c3d36'],
  teal:['#2d5f5a','#4f8378','#163a37'],
};
const S = (x1,y1,cx,cy,x2,y2,c,w,op=1) =>
  `<path d="M${f(x1)} ${f(y1)}Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)}" stroke="${c}" stroke-width="${f(w)}"${op<1?` opacity="${op}"`:''}/>`;
const G = (inner, filter='pastel', extra='') => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#${filter})" ${extra}>${inner}</g>`;

// ---------- flowers ----------
function petal(cx,cy,a,L,W,col){
  const ca=Math.cos(a), sa=Math.sin(a), px=-sa, py=ca, r0=L*.14;
  const passes=[[-.34,col[2],.5,.9],[.3,col[0],.5,1],[-.06,col[0],.46,1],[.1,col[1],.22,.95]];
  let s='';
  for (const [t,c,wk,op] of passes){
    const len=L*rr(.84,1.02);
    s+=S(cx+ca*r0+px*t*W*.2, cy+sa*r0+py*t*W*.2,
         cx+ca*len*.55+px*t*W*1.05+rr(-1,1)*W*.06, cy+sa*len*.55+py*t*W*1.05+rr(-1,1)*W*.06,
         cx+ca*len+px*t*W*.22, cy+sa*len+py*t*W*.22, c, W*wk*rr(.9,1.1), op);
  }
  for (let k=0;k<2;k++){
    const t=rr(-.3,.3), len=L*rr(.55,.85);
    s+=S(cx+ca*L*.24, cy+sa*L*.24, cx+ca*len*.6+px*t*W*.8, cy+sa*len*.6+py*t*W*.8,
         cx+ca*len+px*t*W*.3, cy+sa*len+py*t*W*.3, k?col[1]:col[2], Math.max(1,W*.07), .6);
  }
  return s;
}
const KINDS = {
  cosmos:{n:8,col:P.violet,W:.6,c:['#f3b23f','#2a1d4f'],cr:.2},
  lilac:{n:9,col:P.lilac,W:.5,c:['#e99a3a','#4b3a8f'],cr:.2},
  daisy:{n:13,col:P.cream,W:.28,c:['#f2a33a','#7a3e1c'],cr:.27},
  marigold:{n:15,col:P.orange,W:.32,inner:P.amberF,c:['#6e2412','#f6c04a'],cr:.2},
  cornflower:{n:11,col:P.blue,W:.32,c:['#1a1f52','#a9bbff'],cr:.2},
  coral:{n:7,col:P.coral,W:.62,c:['#5a1f2c','#ffd27a'],cr:.22},
};
function flower(cx,cy,r,kind,rot=rr(0,6.283)){
  const K=KINDS[kind]; let s='';
  for (let i=0;i<K.n;i++){ const a=rot+i/K.n*6.283+rr(-.12,.12); s+=petal(cx,cy,a,r*rr(.86,1.05),r*K.W,K.col); }
  if (K.inner) for (let i=0;i<10;i++){ const a=rot+.3+i/10*6.283; s+=petal(cx,cy,a,r*.6,r*.3,K.inner); }
  if (kind==='cornflower') for (let i=0;i<K.n;i++){ // jagged tips
    const a=rot+i/K.n*6.283; const x=cx+Math.cos(a)*r, y=cy+Math.sin(a)*r;
    for (const d of [-.18,0,.18]) s+=S(x,y,x+Math.cos(a+d)*r*.12,y+Math.sin(a+d)*r*.12,x+Math.cos(a+d)*r*.2,y+Math.sin(a+d)*r*.2,K.col[1],r*.06);
  }
  const cr=r*K.cr;
  s+=`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(cr)}" fill="${K.c[0]}"/>`;
  s+=`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(cr*.92)}" stroke="${K.c[1]}" stroke-width="${f(Math.max(1,r*.05))}" stroke-dasharray="${f(r*.04)} ${f(r*.07)}"/>`;
  for (let i=0;i<10;i++){ const a=rr(0,6.28), d=rr(0,cr*.75); s+=`<circle cx="${f(cx+Math.cos(a)*d)}" cy="${f(cy+Math.sin(a)*d)}" r="${f(rr(.7,1.6)*Math.max(1,r/26))}" fill="${K.c[1]}"/>`; }
  return s;
}
function leaf(x,y,a,L,col){
  const ca=Math.cos(a), sa=Math.sin(a), px=-sa, py=ca, W=L*.27;
  const tx=x+ca*L, ty=y+sa*L;
  return `<path d="M${f(x)} ${f(y)}Q${f(x+ca*L*.5+px*W)} ${f(y+sa*L*.5+py*W)} ${f(tx)} ${f(ty)}Q${f(x+ca*L*.5-px*W)} ${f(y+sa*L*.5-py*W)} ${f(x)} ${f(y)}Z" fill="${pick([col[0],col[1],col[0]])}"/>`
    + S(x,y,x+ca*L*.5+px*W*.15,y+sa*L*.5+py*W*.15,tx,ty,col[2],Math.max(1,L*.05),.65)
    + S(x+ca*L*.2,y+sa*L*.2,x+ca*L*.5-px*W*.4,y+sa*L*.5-py*W*.4,x+ca*L*.8,y+sa*L*.8,col[1],Math.max(1,L*.06),.5);
}
function stem(x0,y0,x1,y1,w=3.2,col=P.green,leaves=2){
  const mx=(x0+x1)/2+rr(-1,1)*Math.abs(y0-y1)*.12, my=(y0+y1)/2;
  let s=S(x0,y0,mx,my,x1,y1,col[0],w)+S(x0+1,y0,mx+1.2,my,x1+.5,y1,col[2],w*.4,.7)+S(x0-1,y0,mx-1,my,x1,y1,col[1],w*.3,.6);
  for (let i=0;i<leaves;i++){
    const t=rr(.3,.75); const bx=(1-t)*(1-t)*x0+2*(1-t)*t*mx+t*t*x1, by=(1-t)*(1-t)*y0+2*(1-t)*t*my+t*t*y1;
    const side=i%2?1:-1; s+=leaf(bx,by,-Math.PI/2+side*rr(.55,1.15),rr(16,28)*w/3.2,col);
  }
  return s;
}
function lavender(x0,y0,x1,y1,w=2.4,col=P.lilac){
  let s=stem(x0,y0,x1,y1,w,P.green,1);
  const n=11;
  for (let i=0;i<n;i++){
    const t=.58+i/n*.42; const x=x0+(x1-x0)*t+rr(-.6,.6), y=y0+(y1-y0)*t; const sz=(1-i/n*.55)*w*3.1;
    s+=S(x,y,x-sz*.6,y-sz*.5,x-sz*1.1,y-sz*.9,i%3?col[0]:col[2],sz*.9);
    s+=S(x,y,x+sz*.6,y-sz*.5,x+sz*1.1,y-sz*.9,i%2?col[1]:col[0],sz*.9);
  }
  return s;
}
function babysBreath(x0,y0,h,spread,w=1.6){
  let s=''; const tops=[];
  for (let i=0;i<6;i++){ const tx=x0+rr(-spread,spread), ty=y0-h*rr(.7,1); s+=S(x0,y0,(x0+tx)/2+rr(-6,6),(y0+ty)/2,tx,ty,P.green[0],w); tops.push([tx,ty]); }
  for (const [tx,ty] of tops) for (let k=0;k<6;k++){ const dx=rr(-9,9)*w, dy=rr(-8,5)*w; s+=S(tx,ty,tx+dx*.5,ty+dy*.5,tx+dx,ty+dy,P.green[1],w*.6,.8)+`<circle cx="${f(tx+dx)}" cy="${f(ty+dy)}" r="${f(rr(1.6,2.6)*w)}" fill="${pick(['#fbf4e4','#f1e6d6','#e8dcf5'])}"/>`; }
  return s;
}
function grass(x0,x1,baseY,n,hmin,hmax,cols,gap){
  let s='';
  for (let i=0;i<n;i++){
    const x=rr(x0,x1); let h=rr(hmin,hmax);
    if (gap && Math.abs(x-gap.x)<gap.w) h*=gap.k;
    const lean=rr(-.4,.4)*h, w=rr(2.4,6.5), c=pick(cols);
    s+=`<path d="M${f(x-w/2)} ${f(baseY)}Q${f(x-w/4+lean*.4)} ${f(baseY-h*.6)} ${f(x+lean)} ${f(baseY-h)}Q${f(x+w/4+lean*.4)} ${f(baseY-h*.6)} ${f(x+w/2)} ${f(baseY)}Z" fill="${c}"/>`;
  }
  return s;
}
const GRASS_DARK=['#123634','#1a4440','#1f2d4a','#244f47','#163036','#2c5a4c'];
const GRASS_LIGHT=['#3d6b55','#557f5e','#6f9a6b','#7c8fb8','#4f6f8f'];

// ---------- photo doodles ----------
function rrectD(x,y,w,h,j=1.2){
  const p=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>[a+rr(-j,j),b+rr(-j,j)]);
  let d=`M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i=1;i<=4;i++){ const a=p[i-1], b=p[i%4]; d+=`Q${f((a[0]+b[0])/2+rr(-j,j))} ${f((a[1]+b[1])/2+rr(-j,j))} ${f(b[0])} ${f(b[1])}`; }
  return d+'Z';
}
function scribble(x,y,w,h,cols,step=4,sw=3.4){
  let s='', row=0;
  for (let yy=y+step*.4; yy<y+h+step; yy+=step){
    const c=cols[row%cols.length], xa=x-3+rr(-2,2), xb=x+w+3+rr(-2,2), dir=row%2;
    s+=S(dir?xb:xa, yy+rr(-.8,.8), (xa+xb)/2, yy+rr(-1.6,1.6), dir?xa:xb, yy+step*rr(.2,.8), c, sw*rr(.85,1.2), rr(.85,1));
    row++;
  }
  return s;
}
const SCENES = {
  sunset:{sky:['#f6b06f','#f08a6a','#f7c78a'],ground:['#4f6fb8','#3a5596','#6a86c9'],sun:'#ffe6a6',split:.62},
  park:{sky:['#bcd7f0','#a6c4e8','#d6e6f6'],ground:['#6f9a5a','#4f7d47','#88ad6a'],sun:'#fff3c4',split:.58},
  night:{sky:['#1f2a52','#2c3970','#26305e'],ground:['#11162e','#1a2142','#141a36'],sun:'#f7eccf',split:.68,lights:true},
  bloom:{sky:['#f4c9d6','#e9a7bd','#f8dce4'],ground:['#c8708f','#b05a7c','#e08aa6'],sun:'#fff0f3',split:.6},
  sea:{sky:['#9fd0e6','#7fbcd9','#c3e2ee'],ground:['#2f7a9a','#246683','#4a93b0'],sun:'#fffbe8',split:.5},
  cake:{sky:['#f7e2b6','#f2cf96','#fbeccc'],ground:['#d77a5a','#c26148','#e8987a'],sun:'#fffdf5',split:.66},
};
function scene(x,y,w,h,name){
  const sc=SCENES[name], id=uid('c'), sp=y+h*sc.split;
  let inner=`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${sc.sky[0]}"/>`;
  let g=scribble(x,y,w,sp-y,sc.sky,Math.max(2.6,w/16),Math.max(2.2,w/13));
  g+=`<circle cx="${f(x+w*.68)}" cy="${f(y+h*(sc.split-.2))}" r="${f(w*.13)}" fill="${sc.sun}"/>`;
  g+=scribble(x,sp,w,y+h-sp,sc.ground,Math.max(2.6,w/16),Math.max(2.2,w/13));
  if (sc.lights) for (let i=0;i<9;i++) g+=`<rect x="${f(x+rr(.05,.9)*w)}" y="${f(sp+rr(.1,.8)*(y+h-sp))}" width="${f(w*.05)}" height="${f(w*.05)}" fill="#f6c46a"/>`;
  return `<clipPath id="${id}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(w*.03)}"/></clipPath><g clip-path="url(#${id})">${inner}${G(g,'crayon')}</g>`;
}
function polaroid(x,y,w,rot,sc,opt={}){
  const h=w*1.2, m=w*.075, iw=w-2*m;
  let s=`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})">`;
  s+=`<path d="${rrectD(2,4,w,h,1)}" fill="rgba(20,10,30,.28)"/>`;
  s+=`<path d="${rrectD(0,0,w,h,1)}" fill="${opt.paper||'#f8f0e0'}"/>`;
  s+=scene(m,m,iw,iw,sc);
  s+=G(`<path d="${rrectD(0,0,w,h,1.1)}" stroke="#3a2f4a" stroke-width="${f(Math.max(1,w/60))}" opacity=".7"/>`+
       S(m*1.6,h-m*1.9,w*.45,h-m*2.2,w*.68,h-m*1.8,'#8a7d96',Math.max(1,w/45),.7),'crayon');
  if (opt.tape) s+=`<rect x="${f(w*.32)}" y="${f(-w*.07)}" width="${f(w*.36)}" height="${f(w*.13)}" fill="rgba(255,236,190,.62)" transform="rotate(${f(rr(-8,8))} ${f(w*.5)} 0)"/>`;
  return s+'</g>';
}
function tile(x,y,w,h,rot,sc){
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"><rect x="2" y="3" width="${f(w)}" height="${f(h)}" rx="3" fill="rgba(0,0,0,.3)"/>${scene(0,0,w,h,sc)}</g>`;
}
function film(x,y,w,h,rot,scs){
  // horizontal strip of length w, thickness h
  let s=`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})">`;
  s+=`<path d="${rrectD(0,0,w,h,1)}" fill="#1f1a26"/>`;
  const band=h*.2, fw=(w-h*.2)/scs.length;
  scs.forEach((sc,i)=>{ s+=scene(h*.1+i*fw+fw*.06,band,fw*.88,h-band*2,sc); });
  let holes=''; const hs=Math.max(2.2,h*.085);
  for (let hx=hs; hx<w-hs; hx+=hs*2.4){ holes+=`<rect x="${f(hx)}" y="${f(band*.3)}" width="${f(hs)}" height="${f(band*.42)}" rx="1" fill="#efe4cf"/><rect x="${f(hx)}" y="${f(h-band*.72)}" width="${f(hs)}" height="${f(band*.42)}" rx="1" fill="#efe4cf"/>`; }
  s+=G(holes,'crayon','opacity=".9"');
  return s+'</g>';
}
function sparkle(x,y,s,c,op=1){
  return `<path d="M${f(x)} ${f(y-s)}Q${f(x+s*.13)} ${f(y-s*.13)} ${f(x+s)} ${f(y)}Q${f(x+s*.13)} ${f(y+s*.13)} ${f(x)} ${f(y+s)}Q${f(x-s*.13)} ${f(y+s*.13)} ${f(x-s)} ${f(y)}Q${f(x-s*.13)} ${f(y-s*.13)} ${f(x)} ${f(y-s)}Z" fill="${c}"${op<1?` opacity="${op}"`:''}/>`;
}
function confetti(x0,y0,x1,y1,n,cols,scale=1){
  let s='';
  for (let i=0;i<n;i++){
    const x=rr(x0,x1), y=rr(y0,y1), c=pick(cols), t=rnd();
    if (t<.45) s+=`<rect x="${f(x)}" y="${f(y)}" width="${f(3.2*scale)}" height="${f(7.5*scale)}" rx="1" fill="${c}" transform="rotate(${f(rr(0,180))} ${f(x)} ${f(y)})"/>`;
    else if (t<.75) s+=S(x,y,x+5*scale,y-6*scale,x+10*scale,y+rr(-2,2)*scale,c,2.2*scale)+S(x+10*scale,y,x+14*scale,y+5*scale,x+18*scale,y-1*scale,c,2.2*scale);
    else s+=`<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr(1.6,2.8)*scale)}" fill="${c}"/>`;
  }
  return s;
}
function moon(cx,cy,r,phase=.62){
  const m=uid('m'), cl=uid('k'), gl=uid('g');
  let s=`<defs><radialGradient id="${gl}"><stop offset="0" stop-color="#ffe9b8" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9b8" stop-opacity="0"/></radialGradient>
    <mask id="${m}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="#fff"/><circle cx="${f(cx-r*phase)}" cy="${f(cy-r*.28)}" r="${f(r*.92)}" fill="#000"/></mask>
    <clipPath id="${cl}"><rect x="${f(cx-r-6)}" y="${f(cy-r-6)}" width="${f(2*r+12)}" height="${f(2*r+12)}"/></clipPath></defs>`;
  s+=`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r*2.6)}" fill="url(#${gl})"/>`;
  let fill=`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="#f6d79b"/>`+scribble(cx-r,cy-r,2*r,2*r,['#fff1c9','#f3c779','#ffe6a8'],Math.max(3,r/6),Math.max(2.6,r/7));
  s+=`<g mask="url(#${m})" clip-path="url(#${cl})">${G(fill,'pastel')}</g>`;
  return s;
}
function corners(w,h){ // photo-album corners
  const c=8.5, col='#efe3c8', ink='#2a2438';
  const one=(x,y,sx,sy)=>`<path d="M${f(x)} ${f(y)}L${f(x+sx*c*1.6)} ${f(y)}L${f(x)} ${f(y+sy*c*1.6)}Z" fill="${col}"/>`+S(x+sx*c*1.5,y+sy*1,x+sx*c*.7,y+sy*c*.8,x+sx*1,y+sy*c*1.5,ink,1.1,.55);
  return G(one(1,1,1,1)+one(w-1,1,-1,1)+one(w-1,h-1,-1,-1)+one(1,h-1,1,-1),'ink');
}

// ---------- template minis (120 × 180) ----------
// The words the mock drew into them are set by the page instead, in the visitor's language: see `TemplateArt`.
function mini(kind){
  seed(kind.length*131+kind.charCodeAt(0));
  const W=120,H=180; let s='';
  if (kind==='flash'){
    s+=`<rect width="${W}" height="${H}" fill="#17141f"/>`+tile(18,20,66,74,-6,'sunset');
    s+=G(sparkle(98,28,6,'#f6b765')+sparkle(104,46,3.5,'#f7f0e1')+sparkle(92,112,4,'#f6b765'),'crayon');
  } else if (kind==='polaroid'){
    s+=`<rect width="${W}" height="${H}" fill="#eadcc4"/>`+polaroid(10,28,62,-11,'park')+polaroid(44,82,64,8,'bloom');
  } else if (kind==='film'){
    s+=`<rect width="${W}" height="${H}" fill="#2a2330"/>`+film(84,-4,190,62,90,['sea','sunset','park']);
  } else if (kind==='grid'){
    s+=`<rect width="${W}" height="${H}" fill="#f1e7d3"/>`;
    const sc=['sunset','park','night','bloom','sea','cake','park','sunset','bloom'];
    for (let i=0;i<9;i++){ const cx=i%3, cy=Math.floor(i/3); s+=scene(10+cx*34,26+cy*44,30,40,sc[i]); }
  } else if (kind==='months'){
    s+=`<rect width="${W}" height="${H}" fill="#f6eee0"/>`;
    s+=G([20,44,68,92].map(x=>`<circle cx="${x+4}" cy="12" r="3" fill="#2a2438" opacity=".7"/>`).join(''),'crayon');
    s+=tile(14,64,92,98,-2,'cake');
  } else if (kind==='nest'){
    // A picture inside a picture inside a picture.
    s+=scene(0,0,W,H,'sea')+tile(50,34,56,84,0,'sunset')+tile(76,48,24,36,0,'park');
  } else if (kind==='pairs'){
    s+=`<rect width="${W}" height="${H}" fill="#fbf7ee"/>`;
    const sc=['sunset','bloom','park','sea','cake','night'];
    let marks=`<rect x="14" y="18" width="34" height="2.2" fill="#2a2438" opacity=".55"/><rect x="50" y="27" width="20" height="2.2" fill="#2a2438" opacity=".55"/>`;
    for (let i=0;i<6;i++){ const x=14+(i%2)*52, y=50+Math.floor(i/2)*44; marks+=`<rect x="${x}" y="${y-5}" width="20" height="1.8" fill="#2a2438" opacity=".5"/>`; if (i<5) s+=scene(x,y,40,30,sc[i]); }
    s+=G(marks,'crayon');
  } else if (kind==='pile'){
    s+=`<rect width="${W}" height="${H}" fill="#fbf7ee"/>`;
    s+=scene(6,22,62,46,'sea')+scene(58,14,56,42,'bloom')+scene(-4,60,54,72,'park')+scene(40,52,60,46,'sunset')+scene(72,84,52,70,'night')+scene(24,104,58,44,'cake')+scene(-6,138,60,44,'bloom')+scene(48,142,64,40,'sea');
  } else if (kind==='rollover'){
    s+=scene(0,0,W,H,'night')+`<rect width="${W}" height="${H}" fill="#17141f" opacity=".34"/>`;
  } else if (kind==='mosaic'){
    // Two landscapes meet along a stepped diagonal.
    const mask=uid('sweep');
    s+=scene(0,0,W,H,'night');
    s+='<clipPath id="'+mask+'"><path d="M0 0H120V48H96V72H72V96H48V120H24V144H0Z"/></clipPath>';
    s+='<g clip-path="url(#'+mask+')">'+scene(0,0,W,H,'sunset')+'</g>';
    for(let i=1;i<5;i++) s+='<path d="M'+i*24+' 0v180" stroke="#18132d" opacity=".65"/>';
    for(let i=1;i<8;i++) s+='<path d="M0 '+i*24+'h120" stroke="#18132d" opacity=".65"/>';
  } else if (kind==='portal'){
    s+=scene(0,0,W,H,'sea')+'<rect width="120" height="180" fill="#17141f" opacity=".43"/>';
    s+=tile(-7,12,52,42,0,'sunset')+tile(75,18,33,48,0,'park')+tile(39,52,24,19,0,'bloom');
    s+=tile(-11,70,28,37,0,'night')+tile(104,82,35,26,0,'cake')+tile(17,113,28,38,0,'park');
    s+=tile(70,120,53,42,0,'sunset')+tile(38,154,29,32,0,'bloom');
  } else if (kind==='sticker'){
    s+=scene(0,0,W,H,'park')+`<rect width="${W}" height="${H}" fill="#17141f" opacity=".14"/>`;
    s+=`<g transform="translate(60 92) rotate(-9)"><rect x="-27" y="-25" width="60" height="60" rx="3" fill="rgba(0,0,0,.3)"/><rect x="-30" y="-30" width="60" height="60" rx="3" fill="#fffdf8"/>${scene(-25,-25,50,50,'cake')}</g>`;
    s+=G(`<rect x="7" y="90" width="15" height="2.2" fill="#f7f0e1"/><rect x="98" y="90" width="15" height="2.2" fill="#f7f0e1"/>`,'crayon');
  }
  return s;
}

const DEFS = `    <!-- Oil pastel: low-frequency warp (hand wobble) + paper-tooth alpha mask (broken wax) + fine edge displacement (ragged edges). -->
    <filter id="pastel" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="7" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.55 0.8" numOctaves="2" seed="11" result="tooth"/>
      <feColorMatrix in="tooth" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.4 2.5" result="toothA"/>
      <feComposite in="wobble" in2="toothA" operator="in" result="grainy"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="1" seed="2" result="fine"/>
      <feDisplacementMap in="grainy" in2="fine" scale="1.8" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <!-- Crayon: same recipe, gentler, for small doodles and photo scribbles. -->
    <filter id="crayon" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="9" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="3.5" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.7 0.95" numOctaves="2" seed="5" result="tooth"/>
      <feColorMatrix in="tooth" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3 2.35" result="toothA"/>
      <feComposite in="wobble" in2="toothA" operator="in" result="grainy"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="3" result="fine"/>
      <feDisplacementMap in="grainy" in2="fine" scale="1.2" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <!-- Ink: hand wobble only, for UI icons, so they stay legible. -->
    <filter id="ink" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="1" seed="7" result="w"/>
      <feDisplacementMap in="SourceGraphic" in2="w" scale="1.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>`;

// ---------- the meadows, split into the layers the page places by itself ----------
const PETALS = ['#f6b765','#b9a3e3','#f0a47e','#f7f0e1','#7fb8a8'];

/** The mock's phone meadow (390 × 844): a cluster on each side and the grass strip, 640 wide for larger phones. */
function meadowMobile() {
  seed(41);
  const GY = 772;
  let back = { left: '', right: '' }, mid = { left: '', right: '' };
  back.left += polaroid(-6,632,50,-14,'sunset',{tape:true});
  back.right += film(300,734,100,29,-12,['night','bloom','sea']);
  mid.left += stem(30,GY,34,646,3.6)+flower(34,644,30,'marigold');
  mid.left += lavender(56,GY,52,652,2.3);
  mid.left += stem(8,GY,0,706,3.4)+flower(-2,704,30,'cosmos');
  mid.left += stem(20,GY,-14,756,3,P.green,1)+flower(-14,752,22,'coral');
  mid.left += stem(40,GY,44,738,2.6,P.green,1)+flower(44,736,14,'daisy');
  mid.right += stem(366,GY,360,630,3.8)+flower(362,626,34,'lilac');
  mid.right += babysBreath(334,GY-40,92,22,1.4);
  mid.right += stem(372,GY,352,708,3,P.green,1)+flower(352,706,19,'cornflower');
  mid.right += stem(386,GY,396,676,3)+flower(396,672,24,'marigold');
  mid.right += lavender(338,GY,344,700,2);
  const confettiLeft = confetti(80,640,120,668,4,['#f6b765','#f7f0e1','#b9a3e3']);
  const confettiRight = confetti(272,640,316,668,4,['#f6b765','#f7f0e1','#f0a47e']);
  // Tiny flowers in the grass, over the strip's whole width.
  let dots = '';
  for (let i=0;i<56;i++){ const x=rr(-125,515); if (Math.abs(x-195)<120 && rnd()<.7) continue; const y=GY-rr(2,26); dots+=`<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr(1.6,3))}" fill="${pick(['#f6b765','#ddd1fb','#fbf4e4','#f0a47e','#a891ef'])}"/>`; }
  let front = grass(-131,521,GY+8,284,14,60,GRASS_LIGHT,{x:195,w:120,k:.35});
  front += grass(-131,521,GY+12,234,10,42,GRASS_DARK,{x:195,w:130,k:.4});
  const side = (k, c) => G(back[k],'crayon') + G(mid[k],'pastel') + G(c,'crayon');
  return {
    left: side('left', confettiLeft),
    right: side('right', confettiRight),
    grass: G(strip(-125,515,GY+2),'ink') + G(front+dots,'pastel'),
  };
}

/** The mock's `ground`, for a strip that does not start at zero. */
function strip(x0, x1, top, amp = 6) {
  let d = `M${x0} ${f(top)}`;
  const n = Math.ceil((x1-x0)/60);
  for (let i=1;i<=n;i++){ const x=x0+i*(x1-x0)/n; d+=`Q${f(x-(x1-x0)/n/2)} ${f(top+rr(-amp,amp))} ${f(x)} ${f(top+rr(-amp*.5,amp*.5))}`; }
  return `<path d="${d}L${x1} ${top+200}L${x0} ${top+200}Z" fill="#1b2740"/>`;
}

/** The desktop meadow (1440 × 900), with the confetti the mock put above it. */
function meadowDesk() {
  seed(51);
  const GY = 842;
  const back = { left: '', right: '' }, mid = { left: '', right: '' };
  back.left += polaroid(212,250,80,-12,'sunset',{tape:true});
  back.right += polaroid(1150,300,76,11,'park',{tape:true});
  back.right += film(1150,770,190,52,-10,['night','bloom','sea','cake']);
  back.left += film(40,790,170,46,8,['sea','sunset','park']);
  let l = stem(150,GY,156,436,5.6,P.green,3)+flower(156,432,78,'marigold');
  l += stem(60,GY,44,580,5.4,P.green,2)+flower(44,576,74,'cosmos');
  l += lavender(236,GY,226,560,3.4);
  l += lavender(268,GY,284,610,3);
  l += stem(250,GY,246,690,4.4,P.green,2)+flower(246,686,50,'lilac');
  l += babysBreath(272,GY-40,140,26,2);
  l += stem(110,GY,118,740,4.2,P.green,1)+flower(118,736,42,'cornflower');
  l += stem(10,GY,-10,420,5,P.green,2)+flower(-12,416,60,'coral');
  l += stem(320,GY,316,770,3.6,P.green,1)+flower(316,766,30,'daisy');
  mid.left = l;
  let r = stem(1290,GY,1286,420,5.8,P.green,3)+flower(1286,416,80,'cosmos');
  r += stem(1400,GY,1404,566,5.4,P.green,2)+flower(1404,562,70,'marigold');
  r += lavender(1206,GY,1214,580,3.4);
  r += stem(1190,GY,1182,676,4.4,P.green,2)+flower(1182,672,40,'cornflower');
  r += stem(1346,GY,1338,710,4.6,P.green,1)+flower(1338,706,56,'lilac');
  r += babysBreath(1172,GY-30,130,26,2);
  r += stem(1130,GY,1128,764,3.6,P.green,1)+flower(1128,760,30,'daisy');
  r += stem(1440,GY,1456,380,5,P.green,1)+flower(1456,376,56,'coral');
  mid.right = r;
  let front = grass(-250,1690,GY+10,566,18,92,GRASS_LIGHT,{x:720,w:330,k:.4});
  front += grass(-250,1690,GY+14,485,12,64,GRASS_DARK,{x:720,w:340,k:.45});
  seed(23);
  const sky = { left: confetti(40,300,330,520,26,PETALS,1.4), right: confetti(1110,300,1400,520,26,PETALS,1.4) };
  const side = (k) => G(back[k],'crayon') + G(mid[k],'pastel') + G(sky[k],'crayon');
  return {
    left: side('left'),
    right: side('right'),
    grass: G(strip(-240,1680,GY+2,8),'ink') + G(front,'pastel'),
  };
}

// ---------- the night sky ----------
function starsMobile() {
  seed(21);
  moon(350,236,19); // Drawn elsewhere; called so the stars fall where the mock has them.
  let s = sparkle(30,126,7,'#f7f0e1',.9)+sparkle(52,110,3.5,'#f6b765')+sparkle(364,190,4.5,'#f7f0e1',.85)+sparkle(22,252,4,'#f6b765',.9)+sparkle(318,108,3,'#f7f0e1',.7);
  for (let i=0;i<14;i++) s+=`<circle cx="${f(rr(8,382))}" cy="${f(rr(50,300))}" r="${f(rr(.6,1.3))}" fill="#f7f0e1" opacity="${f(rr(.3,.7))}"/>`;
  return G(s,'crayon');
}
function starsDesk() {
  seed(29);
  let s = '';
  for (const [x,y,r,c] of [[220,150,12,'#f7f0e1'],[262,122,6,'#f6b765'],[1310,120,8,'#f7f0e1'],[1080,250,6,'#f6b765'],[360,260,5,'#f7f0e1'],[1350,300,10,'#f6b765'],[120,280,6,'#f7f0e1']]) s+=sparkle(x,y,r,c,.9);
  for (let i=0;i<40;i++) s+=`<circle cx="${f(rr(20,1420))}" cy="${f(rr(70,380))}" r="${f(rr(.7,1.8))}" fill="#f7f0e1" opacity="${f(rr(.25,.7))}"/>`;
  return G(s,'crayon');
}
function starsEditor() {
  seed(71);
  let s = '';
  for (let i=0;i<22;i++) s+=`<circle cx="${f(rr(6,384))}" cy="${f(rr(580,820))}" r="${f(rr(.6,1.4))}" fill="#f7f0e1" opacity="${f(rr(.2,.5))}"/>`;
  return G(s+sparkle(28,590,4,'#f6b765',.7)+sparkle(366,604,3,'#f7f0e1',.6),'crayon');
}

// ---------- the few drawn marks of the interface ----------
function logo() {
  seed(5);
  return `<g transform="rotate(-8 14 14)"><path d="${rrectD(5,3,17,21,.5)}" fill="#f7f0e1"/></g>`
    + G(`<g transform="rotate(-8 14 14)"><rect x="7.3" y="5.3" width="12.4" height="12" fill="#f1a874"/>`+scribble(7.3,5.3,12.4,12,['#f1a874','#f6c27a','#e88a6a'],2.6,2.2)+`</g>`,'crayon')
    + G(sparkle(23.5,5,4,'#f6b765'),'ink');
}
function check() {
  seed(9);
  return `<clipPath id="disc"><circle cx="17" cy="17" r="15"/></clipPath><g clip-path="url(#disc)">`
    + G(`<circle cx="17" cy="17" r="15" fill="#f6b765"/>`+scribble(2,2,30,30,['#f6b765','#ffcf7a'],5,2.4),'ink') + '</g>'
    + G(S(10,17.5,13,21,15.5,23.5,'#1d1b2a',3.2)+S(15.5,23.5,19,17,25,11,'#1d1b2a',3.2),'ink');
}
/** The crayon ring round the chosen template. */
function ring() {
  seed(12);
  let d = '';
  for (let k=0;k<2;k++){ let p=''; for(let i=0;i<=24;i++){ const a=i/24*6.283+k*.4, r=31.5+rr(-1,1); p+=(i?'L':'M')+f(34+Math.cos(a)*r)+' '+f(34+Math.sin(a)*r);} d+=`<path d="${p}" stroke="${k?'#f0a47e':'#f6b765'}" stroke-width="${k?1.6:3.2}"/>`; }
  return G(d,'crayon');
}
function yearDeco() {
  seed(31);
  return G(S(10,88,50,94,92,84,'#f6b765',3.6,.9)+S(18,93,52,97,86,90,'#f0a47e',2,.7),'crayon')
    + G(sparkle(96,16,6,'#f7f0e1')+sparkle(88,30,3,'#f6b765')+sparkle(4,26,3.5,'#f7f0e1',.85),'crayon');
}
function sheetConfetti() {
  seed(61);
  return G(confetti(236,8,384,30,14,PETALS)+confetti(10,8,150,28,10,PETALS.slice(0,4)),'crayon')
    + G(sparkle(222,18,5,'#f6b765')+sparkle(170,14,3.5,'#f7f0e1'),'crayon');
}
function sheetFlowers() {
  seed(62);
  return G(stem(400,340,378,290,2.6,P.green,1)+flower(378,288,22,'lilac')+stem(396,340,354,304,2.2,P.green,0)+flower(354,302,12,'daisy'),'pastel','opacity=".95"');
}
/** Paper tooth: a small tile of faint pale speckles, laid over the sky without a blend mode. */
function grain() {
  return `<filter id="tooth" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/>
    <feColorMatrix values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 .9  0 0 0 .17 -.055"/></filter>
    <rect width="96" height="96" filter="url(#tooth)"/>`;
}

// ---------- every picture the site ships ----------
/**
 * `view` is the part of the mock's drawing that is kept, `size` the CSS pixels it stands for (rendered at twice
 * that, or three times, see `scripts/render-art.ts`). `stretch` scales the two axes on their own, as the mock does for the lines under the year.
 */
const tpl = (kind) => ({ view: [0, 3.55, 120, 172.9], size: [118, 170], draw: () => mini(kind) });
const meadow = (make, part, view) => ({ view, size: [view[2], view[3]], draw: () => make()[part] });
const PIECES = {
  'logo': { view: [0,0,28,28], size: [28,28], draw: logo },
  'check': { view: [0,0,34,34], size: [34,34], draw: check },
  'ring': { view: [0,0,68,68], size: [68,68], draw: ring },
  'corners': { view: [0,0,128,180], size: [128,180], draw: () => { seed(128+180); return corners(128,180); } },
  'year-deco': { view: [0,0,100,100], size: [118,71], stretch: true, draw: yearDeco },
  'moon': { view: [300,186,100,100], size: [100,100], draw: () => { seed(21); return moon(350,236,19); } },
  'stars': { view: [0,47,390,263], size: [390,263], draw: starsMobile },
  'meadow-left': meadow(meadowMobile, 'left', [0,588,132,198]),
  'meadow-right': meadow(meadowMobile, 'right', [258,578,132,208]),
  'grass': meadow(meadowMobile, 'grass', [-125,712,640,74]),
  'tpl-flash': tpl('flash'),
  'tpl-polaroid': tpl('polaroid'),
  'tpl-film': tpl('film'),
  'tpl-grid': tpl('grid'),
  'tpl-months': tpl('months'),
  'tpl-nest': tpl('nest'),
  'tpl-pairs': tpl('pairs'),
  'tpl-pile': tpl('pile'),
  'tpl-rollover': tpl('rollover'),
  'tpl-mosaic': tpl('mosaic'),
  'tpl-portal': tpl('portal'),
  'tpl-sticker': tpl('sticker'),
  'desk-moon': { view: [1167,101,190,190], size: [190,190], draw: () => { seed(23); return moon(1262,196,36); } },
  'desk-stars': { view: [0,40,1440,360], size: [1440,360], draw: starsDesk },
  'desk-meadow-left': meadow(meadowDesk, 'left', [0,236,340,622]),
  'desk-meadow-right': meadow(meadowDesk, 'right', [1100,236,340,622]),
  'desk-grass': meadow(meadowDesk, 'grass', [-240,736,1920,122]),
  'sheet-confetti': { view: [0,0,390,40], size: [390,40], draw: sheetConfetti },
  'sheet-flowers': { view: [318,262,72,56], size: [72,56], draw: sheetFlowers },
  'editor-stars': { view: [0,580,390,264], size: [390,264], draw: starsEditor },
  'grain': { view: [0,0,96,96], size: [96,96], draw: grain },
};

/** The markup of one piece, on a transparent ground. */
// oxlint-disable-next-line no-unused-vars -- scripts/render-art.ts calls it by name inside the page
function pieceSvg(name) {
  const { view, size, stretch, draw } = PIECES[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="${view.join(' ')}"${stretch ? ' preserveAspectRatio="none"' : ''} style="display:block;overflow:hidden"><defs>${DEFS}</defs>${draw()}</svg>`;
}
