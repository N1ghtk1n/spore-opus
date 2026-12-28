(function () {
  'use strict';
  const KS = window.KS, U = KS.U, S = KS.S = {};

  const COMMON = `
const float PI=3.14159265;
uniform vec4 uGrade; // светофильтр планеты: rgb — тон, a — сила. Цвет выцветает, тени гуще, всё остальное уходит в тон
vec3 tinge(vec3 c){ float y=dot(c,vec3(.32,.58,.1)); y=mix(y,y*y*(3.-2.*y),.5); return mix(c,mix(vec3(y),c,.46)*uGrade.rgb,uGrade.a); }
vec4 outc(vec3 c,float a){ c=pow(1.-exp(-c*1.35),vec3(1./2.2)); if(uGrade.a>0.) c=tinge(c); return vec4(c,a); }
uniform highp sampler2D uNoise;
// Случайные векторы узлов решётки берутся из таблицы 256x256: в WebGL1 нет целочисленных хешей. Точная копия — KS.gn в core.js.
vec2 t2(vec2 c){ return texture2D(uNoise,(c+.5)/256.).xy*255.; }
vec3 g3(vec2 a,float z){ return texture2D(uNoise,(vec2(a.x+z,a.y)+.5)/256.).xyz*2.-1.; }
float gn(vec3 p){
  vec3 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.); vec2 a=t2(i.xy),b=t2(i.xy+vec2(1.,0.)),c=t2(i.xy+vec2(0.,1.)),d=t2(i.xy+1.);
  vec4 x=vec4(dot(g3(a,i.z),f),dot(g3(b,i.z),f-vec3(1.,0.,0.)),dot(g3(c,i.z),f-vec3(0.,1.,0.)),dot(g3(d,i.z),f-vec3(1.,1.,0.)));
  vec4 y=vec4(dot(g3(a,i.z+1.),f-vec3(0.,0.,1.)),dot(g3(b,i.z+1.),f-vec3(1.,0.,1.)),dot(g3(c,i.z+1.),f-vec3(0.,1.,1.)),dot(g3(d,i.z+1.),f-1.));
  vec4 m=mix(x,y,u.z); vec2 n=mix(m.xz,m.yw,u.x); return mix(n.x,n.y,u.y);
}
float fbm(vec3 p,int o){ float a=.5,s=0.; for(int i=0;i<6;i++){ if(i>=o) break; s+=a*gn(p); p=p*2.03+7.1; a*=.5; } return s; }
float ridged(vec3 p,int o){ float a=.5,s=0.,w=1.; for(int i=0;i<6;i++){ if(i>=o) break; float n=1.-abs(gn(p))*1.7; n*=n*w; w=clamp(n*1.6,0.,1.); s+=a*n; p=p*2.07+3.7; a*=.5; } return s; }
float det(vec3 p){ return gn(p*.8)*.11+gn(p*2.1)*.04; }
float wav(vec3 p,float t){ return .5*sin(dot(p,vec3(.62,.21,.35))+t*1.1)+.35*sin(dot(p,vec3(-.35,.5,.83))+t*1.45+1.)+.2*sin(dot(p,vec3(1.3,-.9,.6))+t*1.9+2.)+.12*sin(dot(p,vec3(-1.7,.4,-1.9))-t*2.4); }
vec3 wavG(vec3 p,float t){ vec3 a=vec3(.62,.21,.35),b=vec3(-.35,.5,.83),c=vec3(1.3,-.9,.6),d=vec3(-1.7,.4,-1.9); return .5*a*cos(dot(p,a)+t*1.1)+.35*b*cos(dot(p,b)+t*1.45+1.)+.2*c*cos(dot(p,c)+t*1.9+2.)+.12*d*cos(dot(p,d)-t*2.4); }
vec3 faceDir(int f,vec2 p){
  vec3 d = f==0?vec3(1,-p.y,-p.x): f==1?vec3(-1,-p.y,p.x): f==2?vec3(p.x,1,p.y): f==3?vec3(p.x,-1,-p.y): f==4?vec3(p.x,-p.y,1): vec3(-p.x,-p.y,-1);
  return normalize(d);
}
`;
  // Быстрый шум для мелких деталей: две выборки из той же таблицы, слои по высоте сдвинуты. На форму рельефа не влияет.
  const NZ = `
vec4 nz(vec3 p){ vec3 i=floor(p),f=p-i; f=f*f*(3.-2.*f); vec2 q=mod(i.xy,256.)+f.xy+.5,k=vec2(37.,113.);
  return mix(texture2D(uNoise,(q+mod(i.z*k,256.))/256.),texture2D(uNoise,(q+mod((i.z+1.)*k,256.))/256.),f.z)*1.3-.65; }
// То же самое, но плавный переход считаем сами: видеокарта делит клетку таблицы только на 256 шагов, и у крупного рисунка вблизи они видны ступеньками
vec4 tq(vec2 q){ return texture2D(uNoise,q/256.); }
vec4 nq(vec3 p){ vec3 i=floor(p),f=p-i; f=f*f*(3.-2.*f); vec2 k=vec2(37.,113.),a=mod(i.xy,256.)+.5,b=a+mod((i.z+1.)*k,256.),e=vec2(1.,0.); a+=mod(i.z*k,256.);
  return mix(mix(mix(tq(a),tq(a+e),f.x),mix(tq(a+e.yx),tq(a+1.),f.x),f.y),mix(mix(tq(b),tq(b+e),f.x),mix(tq(b+e.yx),tq(b+1.),f.x),f.y),f.z)*1.3-.65; }
float nfbm(vec3 p,int o){ float a=.5,s=0.; for(int i=0;i<6;i++){ if(i>=o) break; s+=a*nz(p).w; p=p*2.03+7.1; a*=.5; } return s; }`;
  const FULL = `attribute float aV; varying vec2 vUV; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vUV=p*.5+.5; gl_Position=vec4(p,0,1); }`;

  // --- 1. Высоты: базовый шум + «кисти», результат — грань кубической карты
  S.height = [FULL, COMMON + `
varying vec2 vUV;
uniform int uFace,uNB; uniform vec3 uSeed; uniform vec4 uShape; // freq,warp,cont,ridge
uniform float uTerrace,uSeaH; uniform vec4 uBA[${U.MAX_BRUSH}]; uniform vec4 uBB[${U.MAX_BRUSH}];
void main(){
  vec3 p=faceDir(uFace,vUV*2.-1.), q=p*uShape.x+uSeed;
  q+=vec3(gn(q*1.3),gn(q*1.3+17.3),gn(q*1.3+41.7))*uShape.y;
  float c=fbm(q,5);
  float mask=smoothstep(-.08,.3,c+.35*gn(q*.8+5.));
  float h=c*2.*uShape.z + (ridged(q*2.2+9.,6)-.25)*mask*uShape.w + fbm(q*7.,4)*.07;
  if(uTerrace>0.){ float t=h*uTerrace, f=fract(t); h=mix(h,(floor(t)+smoothstep(.55,1.,f))/uTerrace,.75); }
  float lava=0.;
  float edge=gn(p*7.+uSeed)*.35+gn(p*19.+uSeed)*.12;
  for(int i=0;i<${U.MAX_BRUSH};i++){ if(i>=uNB) break;
    vec4 b=uBA[i]; float type=uBB[i].x, s=uBB[i].y;
    if(type==3.){ // каньон вдоль большого круга
      float d=abs(dot(p,b.xyz)+edge*.12)/b.w; float along=smoothstep(-.1,.25,gn(p*1.7+float(i)*3.1)+.1);
      h-=s*(1.-smoothstep(.25,1.,d))*along; continue;
    }
    float d=distance(p,b.xyz)/b.w; if(d>2.2) continue;
    if(type==4.){ if(uBB[i].z>0.) d*=1.+uBB[i].z*(gn(p*23.+uSeed)*.9+gn(p*58.+uSeed)*.4); /* берег озера рваный, ровный круг выдаёт кисть */ h=mix(h,s+edge*.02,1.-smoothstep(.5,1.,d)); continue; }
    d*=1.+edge*.5;
    if(type==0.){ h+=s*(d<1.?(d*d-1.)*.75:0.)+s*.42*exp(-pow((d-1.)*(d<1.?5.:2.6),2.));
      if(uBB[i].z>0.){ vec3 t1=normalize(cross(b.xyz,vec3(.31,.72,.62))),t2=cross(b.xyz,t1); vec2 e=normalize(vec2(dot(p,t1),dot(p,t2))+1e-6)*5.; float ray=gn(vec3(e,float(i)*3.1))+.6*gn(vec3(e*3.1,float(i)*1.7+9.)); // след ядерного взрыва: лучи гари наружу (0–.5), стекло на дне (.5–1)
        lava=max(lava,uBB[i].z*(.5*(1.-smoothstep(.8,1.12+1.*clamp(.45+ray*1.7,0.,1.),d))+.5*(1.-smoothstep(.12,.82,d)))); } }
    else if(type==1.){ float cone=s*pow(max(0.,1.-d),1.7); h+=cone; float cup=1.-smoothstep(.1,.17,d); h-=s*.4*cup;
      vec3 t1=normalize(cross(b.xyz,vec3(.31,.72,.62))),t2=cross(b.xyz,t1); float an=atan(dot(p,t2),dot(p,t1)); float str=abs(sin(an*2.5+float(i)+gn(p*16.)*1.6+d*2.)); // русла лавы по склонам
      float flow=(1.-smoothstep(.05,.2,str))*(1.-smoothstep(.55,1.,d)); lava=max(lava,max(cup,flow)); h-=flow*.025*s; }
    else { h+=s*(1.-smoothstep(.72,1.,d)); }
  }
  float dp=uSeaH-h; if(dp>0.) h-=dp*1.7*smoothstep(0.,.1,dp); // морское дно круто уходит вниз, берег остаётся на месте
  gl_FragColor=vec4(h, fbm(q*1.6+30.,4)*1.6+.5, fbm(q*5.+60.,3)*1.6+.5, lava);
}`];

  // --- 1а. Лукоречье: рельеф по своей карте (js/atlas.js). Берег, хребты, места, потом реки и озёра — чтобы вода прорезала всё остальное
  const AT = KS.Atlas, GL = AT.glsl, RB = U.worldR({ radius: 1.35 }), u1 = x => GL.n(x / RB); // u1 — единицы мира в хорду
  S.sagahigh = [FULL, COMMON + GL.PEAKS + GL.FLOW(RB) + GL.SHORE + `
varying vec2 vUV; uniform int uFace,uNB; uniform vec3 uSeed; uniform float uSeaH; uniform vec4 uBA[${U.MAX_BRUSH}]; uniform vec4 uBB[${U.MAX_BRUSH}];
float at(vec3 p,vec3 c,float r){ return max(0.,1.-distance(p,c)/r); }
void main(){
  vec3 p=faceDir(uFace,vUV*2.-1.); float cl=max(length(p.xz),.02), g1=gn(p*7.+uSeed), g2=gn(p*19.+uSeed), e=g1*.35+g2*.12; vec2 ll=vec2(atan(-p.z,p.x),asin(clamp(p.y,-1.,1.)))*57.29578;
  float sd=shore(ll,cl)+gn(p*4.6+3.)*9.+gn(p*13.)*4.+g2*2., land=smoothstep(-5.,2.,sd), h=mix(-.42,uSeaH+.11+fbm(p*6.+uSeed,5)*.24+g2*.03,land);
  float pk=peaks(p,e*1.1)*smoothstep(-2.,3.,sd); h+=pk*(.25+1.05*ridged(p*5.2+9.,6));
  for(int i=0;i<${U.MAX_BRUSH};i++){ if(i>=uNB) break; vec4 b=uBA[i]; float d=distance(p,b.xyz)/b.w; if(d<1.) h=mix(h,uBB[i].y+e*.02,1.-smoothstep(.62,1.,d)); }
  float dp=uSeaH-h; if(dp>0.) h-=dp*1.7*smoothstep(0.,.1,dp);
  float lava=0.,k; ${[
    ['kites', 21, 'h+=.23*smoothstep(0.,.6,k)*(1.+.25*gn(p*50.)*(1.-smoothstep(.5,.7,k)));'], ['camp', 13, 'h+=.17*smoothstep(.0,.62,k);'], ['snails', 24, 'h+=.075*smoothstep(0.,.5,k)*max(0.,gn(p*42.+2.)*2.+.2);'], ['barrows', 22, 'h+=.05*smoothstep(0.,.5,k)*max(0.,gn(p*38.)*2.+.3);'],
    ['marsh', 34, 'h=mix(h,uSeaH+.012+gn(p*36.)*.12+gn(p*90.)*.03,smoothstep(0.,.45,k));'], ['bell', 17, 'float d=1.-k; h+=.78*pow(k,1.35)*(1.+.22*gn(p*55.)*smoothstep(.1,.3,d)); float cup=1.-smoothstep(.11,.17,d); h-=.24*cup; lava=cup;'], ['roots', 20, 'h+=.03*smoothstep(0.,.5,k)*gn(p*50.);']
  ].map(([w, r, c]) => { const q = AT.SITES.find(s => s[0] === w); return `k=at(p,${GL.v3(AT.dir(q[2], q[3]))},${u1(r)}); if(k>0.){ ${c} }`; }).join(' ')}
  float rv=river(p,gn(p*29.)*.5), bank=1.-smoothstep(0.,${u1(11)},rv); if(bank>0.){ h=mix(h,min(h,uSeaH+.01+.05*smoothstep(0.,${u1(9)},rv)),bank); h=mix(h,uSeaH-.085,smoothstep(${u1(0.6)},-${u1(1.8)},rv)); }
  float lk=lakes(p,e*.8+gn(p*17.+4.)*.16); bank=1.-smoothstep(0.,${u1(8)},lk); if(bank>0.){ h=mix(h,min(h,uSeaH+.01+.045*smoothstep(0.,${u1(7)},lk)),bank); h=mix(h,uSeaH-.17,smoothstep(${u1(0.6)},-${u1(5)},lk)); }
  gl_FragColor=vec4(h, .5+g1*.6, fbm(p*7.+60.,3)*1.6+.5, lava);
}`];
  // Краски стран: корень из цвета травы и сколько здесь голой земли (до .6), выше — тёмная страна
  S.sagapaint = [FULL, COMMON + GL.LANDS + GL.DARK + `varying vec2 vUV; uniform int uFace; uniform vec3 uVegA,uVegB;
void main(){ vec3 d=faceDir(uFace,vUV*2.-1.); float w=jag(d),x=smoothstep(-.3,.3,gn(d*11.)+.5*gn(d*31.)); vec3 c=mix(uVegB,uVegA,x); float b=lands(d,w,x,c); gl_FragColor=vec4(sqrt(clamp(c,0.,1.)),clamp(b*.6+.4*murk(d,w),0.,1.)); }`];

  // --- 2. Нормали из карты высот
  S.normal = [FULL, COMMON + `
varying vec2 vUV; uniform int uFace; uniform samplerCube uHeight; uniform float uEps,uAmp;
float H(vec3 d){ return textureCube(uHeight,d).r; }
void main(){
  vec3 d=faceDir(uFace,vUV*2.-1.), a=normalize(cross(d,abs(d.y)<.9?vec3(0,1,0):vec3(1,0,0))), b=cross(d,a);
  float hx=H(normalize(d+a*uEps))-H(normalize(d-a*uEps)), hy=H(normalize(d+b*uEps))-H(normalize(d-b*uEps));
  vec3 n=normalize(d-(a*hx+b*hy)*uAmp*1.25/(2.*uEps));
  float av=(H(normalize(d+a*uEps*5.))+H(normalize(d-a*uEps*5.))+H(normalize(d+b*uEps*5.))+H(normalize(d-b*uEps*5.)))*.25;
  gl_FragColor=vec4(n*.5+.5, clamp(.5+(H(d)-av)*4.,0.,1.));
}`];

  // Высота для процессора: 24 бита в трёх байтах цвета, влажность — в четвёртом
  S.pack = [FULL, COMMON + `
varying vec2 vUV; uniform int uFace; uniform samplerCube uHeight;
void main(){ vec4 h=textureCube(uHeight,faceDir(uFace,vUV*2.-1.)); float n=floor(clamp((h.r+4.)/8.,0.,1.)*16777215.), r=floor(n/65536.); n-=r*65536.; float g=floor(n/256.);
  gl_FragColor=vec4(vec3(r,g,n-g*256.)/255.,clamp(h.g,0.,1.)); }`];

  // Погода: где на планете облака. Считается один раз при входе, дальше карта только медленно поворачивается.
  // Раньше этот шум брался на каждом шаге луча и съедал до 80% времени видеокарты.
  S.weather = [FULL, COMMON + NZ + `
varying vec2 vUV; uniform int uFace; uniform vec3 uSeed;
void main(){ vec3 q=faceDir(uFace,vUV*2.-1.)*4.6+uSeed; q.y*=1.5; gl_FragColor=vec4(clamp((nfbm(q+nz(q*1.4).x*.5,4)*1.5+.65)/1.3,0.,1.),0.,0.,1.); }`];

  // --- 3. Универсальная вершинная часть: заплатки квадродерева на сфере
  const PATCH = COMMON + `
attribute vec3 aGrid; attribute vec4 iNode;
uniform mat4 uVP; uniform vec4 uModel; uniform float uAmp,uLevel,uR,uWave,uTime,uTemp; uniform vec3 uCam; uniform samplerCube uHeight;
varying vec3 vDir,vWorld; varying float vH;
void main(){
  vec2 uv=iNode.yz+aGrid.xy*iNode.w; vDir=faceDir(int(iNode.x),uv*2.-1.);
  float h=uLevel,add=0.; vH=0.;
  if(uLevel<-9.){ h=textureCubeLod(uHeight,vDir,0.).r; vH=h; if(uR>0.) add=det(vDir*uR)/uR; }
  else if(uWave>0.){ float dep=uLevel-textureCubeLod(uHeight,vDir,0.).r; vec3 p=vDir*uR; add=wav(p,uTime)*uWave*smoothstep(.17,.23,uTemp-pow(abs(vDir.y),2.5)*.3)*smoothstep(-.004,.03,dep) /* лёд не качается: иначе из-под него вылезало дно */*(1.-smoothstep(70.,220.,distance(p,uCam)))/uR; vH=add*uR; }
  float r=1.+h*uAmp+add-aGrid.z*iNode.w*.09*step(uAmp,.5)*(uWave>0.?.02:1.); // у облаков юбки нет: её видно снизу
  vWorld=vDir*r*uModel.w+uModel.xyz; gl_Position=uVP*vec4(vWorld,1);
}`;
  const CLIMATE = `
uniform float uTemp,uAtm,uSea,uWet,uLife,uTime; uniform vec3 uSun,uCam,uSky; uniform vec4 uModel;
float localTemp(float a,vec3 d,float n){ return uTemp-max(a,0.)*.42-pow(abs(d.y),2.5)*.3+(n-.5)*.12; }
vec3 light(vec3 n,vec3 up){
  float day=smoothstep(-.18,.25,dot(up,uSun)); float dif=max(dot(n,uSun),0.);
  vec3 sun=mix(vec3(1.5,.75,.4),vec3(1.3,1.22,1.08),smoothstep(0.,.45,dot(up,uSun)));
  return sun*dif*day+mix(vec3(.05,.055,.09),uSky*.42+.08,day*(.35+.65*uAtm))*(.7+.3*dot(n,up))+vec3(.05,.062,.09)*(.55+.45*dot(n,up));
}`;

  // Воздух вдоль луча: сколько света рассеялось между камерой и точкой. Один код для неба и для всех предметов.
  const AIR = `
vec4 airAlong(vec3 ro,vec3 rd,float tm,float top,float sea,float k,vec3 sun,vec3 sky,int n,float open,float thick){
  float b=dot(ro,rd), rr=dot(ro,ro), D=b*b-rr+top*top; if(D<0.) return vec4(0); float s=sqrt(D), t0=max(-b-s,0.), t1=min(-b+s,tm); if(t1<=t0) return vec4(0);
  float dt=(t1-t0)/float(n), sum=0., lit=0., H=.17*thick; vec3 warm=vec3(0);
  for(int i=0;i<8;i++){ if(i>=n) break; vec3 p=ro+rd*(t0+dt*(float(i)+.5)); float r=length(p), e=exp(-max(r-sea,0.)/H)*dt, m=dot(p/r,sun);
    sum+=e; float day=smoothstep(-.28,.22,m); lit+=e*day; warm+=e*day*vec3(1.,.38,.12)*(1.-smoothstep(0.,.32,m)); }
  float mu=max(dot(rd,sun),0.); vec3 col=(sky*lit*1.15+warm*.75)*k*(1.+.35*mu*mu)+vec3(1.3,1.,.7)*pow(mu,90.)*lit*k*.35*open;
  float a=(1.-exp(-sum*k*.75))*(sum>0.?mix(.12,1.,lit/sum):0.); return vec4(outc(col*.8,1.).rgb*a,a);
}`;
  const VEIL = AIR + `
uniform vec4 uAir; // радиус планеты, верх атмосферы, уровень моря, вкл.
// Под водой: uWat — цвет моря и «камера в воде», uLamp — фара корабля
uniform vec4 uWat,uLamp; uniform vec3 uLampD; uniform float uWT;
float caust(vec3 q,float t){ float a=gn(q*1.25+vec3(t*.23,t*.14,-t*.18)),b=gn(q*2.3+vec3(-t*.2,t*.25,t*.12)+9.); float k=max(1.-abs(a*.9+b*.7)*3.2,0.); return k*k*k; }
vec3 deepCol(vec3 rd,vec3 cam,vec3 sun){ float r=length(cam); vec3 up=cam/r; float dep=max(uAir.z*uAir.x-r,0.),u=dot(rd,up),day=.07+.93*smoothstep(-.2,.3,dot(up,sun));
  vec3 c=(uWat.rgb*mix(.2,1.15,smoothstep(-.8,.95,u))+vec3(0.,.012,.016))*exp(-dep*vec3(.1,.045,.032)); c+=(uWat.rgb*1.1+.06)*pow(max(dot(rd,normalize(sun+up*1.3)),0.),5.)*.5*exp(-dep*.06); return outc(c*day*1.25,1.).rgb; }
vec3 murk(vec3 c,float l,vec3 rd,vec3 cam,vec3 sun){ return mix(c,deepCol(rd,cam,sun),1.-exp(-pow(l*.036,1.45))); }
vec4 wet(vec4 o,vec3 p,vec3 cam,vec3 sun){ vec3 v=p-cam; float l=max(length(v),1e-4),r=length(p),dep=max(uAir.z*uAir.x-r,0.); vec3 up=p/r;
  float day=.08+.92*smoothstep(-.2,.3,dot(up,sun)),c=l<34.&&dep>0.?caust(up*uAir.x,uWT)*exp(-dep*.1)*day*smoothstep(0.,.7,dep)*(1.-smoothstep(16.,34.,l)):0.;
  vec3 x=o.rgb*exp(-dep*vec3(.075,.028,.02))*(.9+c*.55)+c*vec3(.012,.03,.03);
  if(uLamp.w>0.){ vec3 q=p-uLamp.xyz; float ql=max(length(q),.01); x+=(o.rgb*mix(5.5,.9,day)+.05)*smoothstep(.83,.97,dot(q/ql,uLampD))/(1.+ql*ql*.014)*uLamp.w; }
  return vec4(murk(x,l,v/l,cam,sun),o.a); }
vec4 veil(vec4 o,vec3 p,vec3 cam,vec3 sun,vec3 sky,float atm){ if(uWat.w>.5) return wet(o,p,cam,sun); if(uAir.w<.01) return o; vec3 v=p-cam; float l=length(v); vec4 a=airAlong(cam/uAir.x,v/l,l/uAir.x,uAir.y,uAir.z,atm*3.6,sun,sky,4,0.,.27)*uAir.w; return vec4(o.rgb*(1.-a.a)+a.rgb,o.a); }`;

  const TERRA = COMMON + CLIMATE + NZ + VEIL + `
#ifdef SAGA
uniform samplerCube uLand;
#endif
#ifdef PIT
uniform vec4 uPit[4]; // ямы: куда и какого радиуса
#endif
varying vec3 vDir,vWorld; varying float vH;
uniform samplerCube uHeight,uNormal; uniform vec3 uRockA,uRockB,uSand,uVegA,uVegB,uFlower,uWaterCol; uniform vec3 uAcc; uniform vec4 uShip,uCalm[8]; uniform float uDetail,uR,uStrata,uDune,uScar;
void main(){
  vec3 d=normalize(vDir), q3=uDetail>0.?vWorld-uModel.xyz:d*uR;
#ifdef PIT
  for(int i=0;i<4;i++) if(distance(d,uPit[i].xyz)<uPit[i].w) discard;
#endif
  vec4 H=textureCube(uHeight,d), N=textureCube(uNormal,d);
  vec3 n=normalize(N.xyz*2.-1.); float a=H.r-uSea, m=H.g, v=H.b, fine=0., s0=1.-dot(n,d), dn=0.;
  if(uDetail>0.){
    float dist=distance(vWorld,uCam), k=1.-smoothstep(60.,220.,dist), k2=1.-smoothstep(8.,45.,dist), k3=1.-smoothstep(2.,13.,dist);
    if(k2>0.){ vec4 z=nz(q3*5.3); fine+=z.w*.6*k2; n=normalize(n+z.xyz*.36*k2); }
    if(k3>0.){ vec4 z=nz(q3*19.); fine+=z.w*.5*k3; n=normalize(n+z.xyz*.3*k3); }
    vec4 z=vec4(0.); if(k>0.){ z=nz(q3*1.5); fine+=(z.w*.7+z.x*z.y)*k; n=normalize(n+z.xyz*.32*k); }
    float sand=uDune*(1.-smoothstep(.02,.1,s0))*k; if(sand>.01){ sand/=k; float r1=z.x*4.+z.w*3.; vec3 wd=normalize(cross(d,vec3(.36,.8,.48))); float w0=nz(q3*.11).w*14., x=dot(q3,wd); // дюны и рябь поперёк ветра
      float f=sin(x*.95+w0), g=sin(x*7.+w0*3.+r1); dn=f*sand; n=normalize(n+wd*(cos(x*.95+w0)*.3*k+cos(x*7.+w0*3.+r1)*.16*k2)*sand); fine+=(f*.12*k+g*.05*k2)*sand; }
  }
  v+=fine*.5; m+=fine*.18; float slope=1.-dot(n,d), cav=N.a;
  vec3 c=mix(uRockB,uRockA,smoothstep(.25,.8,v*.55+.5*smoothstep(-.4,.8,a)));
  float hot=smoothstep(.78,.9,uTemp); c=mix(c,uAcc,smoothstep(.5,.78,m+v*.3-.12)*.55*uStrata); // большие пятна другой породы
  c=mix(c,uRockB*mix(.75,1.15,uStrata),smoothstep(.12,.38,slope));
  if(uStrata>0.&&slope>.05){ float y=H.r*18.+(v-.5)*2.4+fine*.22, b1=0., b2=0., on=uStrata*smoothstep(.05,.24,slope); // слои пород видны на обрывах
    vec4 zs=nz(vec3(3.5,7.5,y*1.15)); b1=zs.w; b2=zs.w*zs.z*3.+fine*.12;
    c=mix(c,uAcc,smoothstep(.02,.16,b1)*on*.8); c*=1.+b2*.75*on; }
  c*=.72+.56*cav;
  float dry=smoothstep(.5,.72,uTemp)*(1.-smoothstep(.1,.5,a)); dry=mix(dry,1.-smoothstep(.12,.62,a+(v-.5)*.35),uDune); c=mix(c,uSand*(1.+dn*.1),dry*mix(.7,.92,uDune)*(1.-smoothstep(.1,.3,slope))*(1.-hot));
#ifdef SAGA
  vec4 ti=textureCube(uLand,d); float gone=min(ti.a/.6,1.),dark=smoothstep(.66,.96,ti.a+fine*.03),lvl=smoothstep(.2,.8,v),nor=smoothstep(.76,.88,d.y+(v-.5)*.12); ti.rgb*=ti.rgb;
  c=mix(c,uSand*(.8+.3*lvl),(1.-smoothstep(.004,.026,a+(v-.5)*.02))*(1.-dark)*(1.-smoothstep(.2,.4,slope))); // песок только у самой воды
#else
  c=mix(c,mix(uSand,uRockB*.6,hot),uWet*(1.-smoothstep(.015,.06,a+(v-.5)*.03)));
#endif
  // растительность: 1 — пятна, 3 — сплошной покров
  float cover=uLife/3.*1.25-.12;
  float veg=smoothstep(.0,.16,cover-(1.-smoothstep(.1,.75,m))*.75)*smoothstep(.02,.06,a)*(1.-smoothstep(.42,.75,a+(v-.5)*.3))*(1.-smoothstep(.16,.36,slope))*step(.01,uLife);
  vec3 vc=mix(uVegB,uVegA,smoothstep(.3,.75,v)); vc=mix(vc,uFlower,smoothstep(.7,.95,v)*smoothstep(.5,.7,m)*mix(.6,.16,uDetail)*step(1.5,uLife));
#ifdef SAGA
  vc=ti.rgb*mix(.62,1.42,lvl)*(1.+fine*.25); veg=smoothstep(.008,.03,a+(v-.5)*.02)*(1.-smoothstep(.36,.62,a+(v-.5)*.3))*(1.-smoothstep(.2,.4,slope)); vc=mix(vc,ti.rgb*(.75+.5*cav)+fine*.02,gone); veg=max(veg,gone*(1.-smoothstep(.3,.6,slope)*.8)*step(0.,a)); c=mix(c,vc,veg); c=mix(c,c*vec3(.3,.26,.25),dark*(1.-veg)); // за двойным хребтом и камень чёрный
#else
  c=mix(c,vc,veg);
#endif
  if(a<0.&&uWet>.5) c=mix(c,uWaterCol*.6,smoothstep(0.,-.25,a)*.7);
  float lt=localTemp(a,d,H.b);
#ifdef SAGA
  lt+=.3*smoothstep(-.6,-.9,d.y)-.24*nor+.25*dark-.02;
#endif
  float lw=uDetail*(1.-smoothstep(.07,.13,abs(lt-.205)))*step(.12,uAtm); if(lw>0.) lt+=lw*(nz(q3*.26).w*.1+fine*.018); // край снега ложится крупными языками: по мелкому шуму он рассыпался в крупу
  float snow=(1.-smoothstep(.16,.25,lt))*(1.-smoothstep(.25,.5,slope))*smoothstep(.12,.3,uAtm); float frost=(1.-smoothstep(.12,.22,lt))*smoothstep(.12,.3,uAtm); c=mix(c,vec3(.2,.43,.56)*(.75+.5*cav),frost*smoothstep(.1,.3,slope)*(1.-smoothstep(.34,.6,slope))*.7); /* крутые склоны одеты льдом */ c=mix(c,mix(vec3(.55,.68,.84),vec3(.88,.92,.96),smoothstep(.3,.6,cav+fine*.1)),snow);
  float scar=uScar*H.a,melt=0.; if(scar>.01){ // выжженная земля воронок и спёкшееся в зелёное стекло дно
    vec3 g3=uDetail>0.?q3:d*150.; c=mix(c,vec3(.03,.03,.024)*(1.+fine*.8),smoothstep(.03,.42,scar+fine*.05)*.86); melt=smoothstep(.52,.8,scar+fine*.05);
    if(melt>0.){ vec4 z=nz(g3*.34),y=nz(g3*1.1+z.xyz*.6); float cr=max(1.-smoothstep(0.,.09,abs(z.w)),(1.-smoothstep(0.,.08,abs(y.w)))*.7); c=mix(c,mix(vec3(.03,.06,.026),vec3(.085,.15,.055),y.x*.7+.5),melt); n=normalize(n+(z.xyz*.3+y.xyz*.25)*melt); melt*=.1+cr*(.75+.25*sin(uTime*.6+v*17.))+.25*smoothstep(.75,1.,scar); } }
  vec3 col=c*light(n,d)+vec3(.2,.95,.1)*melt;
  if(hot>0.){ float calm=1.; for(int i=0;i<8;i++) calm=min(calm,smoothstep(uCalm[i].w,uCalm[i].w*1.35+1e-4,distance(d,uCalm[i].xyz))); // под местами земля остыла: там лава течёт только туда, куда её ведут
    float w0=1.-smoothstep(.0,.34,a), c1=1.-smoothstep(0.,(.03+.03*w0)*calm+1e-5,abs(nz(d*13.+H.b*2.).w)), c2=0.; if(a<.13&&uDetail>0.&&calm>0.) c2=1.-smoothstep(0.,.05*calm+1e-5,abs(nz(q3*.42).w+fine*.05)); // трещины гуще у берега, сам берег раскалён тонкой кромкой
    float gl=c1*w0*.9+c2*(1.-smoothstep(.0,.13,a))*.8*uDetail+(1.-smoothstep(.0,.016,a+fine*.006))*1.2; col+=mix(vec3(1.5,.16,.02),vec3(2.9,.8,.12),clamp(gl-.35,0.,1.))*hot*gl*(.8+.2*sin(uTime*1.3+v*20.)); }
#ifdef SAGA
  float act=H.a; if(dark>.01){ float ash=nz(d*26.).w; float cr=1.-smoothstep(0.,.07+.05*ash,abs(nz(d*17.+H.b*1.7).w)); col=mix(col,vec3(.2,.25,.26)*(.25+.75*smoothstep(-.18,.25,dot(d,uSun))),cr*cr*dark*.55*(1.-smoothstep(.16,.4,a))*step(0.,a)*(.8+.2*sin(uTime*.5+v*20.))); } // по земле стелются бледные жилы тумана
#else
  float act=smoothstep(.64,.74,uTemp)*H.a*(1.-uScar);
#endif
  if(act>.01){ float f=nz(q3*.55+vec3(0,uTime*.12,0)).w+nz(q3*1.9-uTime*.09).x*.5; col=mix(col,vec3(.03,.012,.01),act*.8); col+=vec3(3.2,.75,.09)*act*smoothstep(-.25,.45,f+.18)*(.85+.25*sin(uTime*1.7+v*9.)); }
  if(uShip.w>0.){ float r=distance(d,uShip.xyz)/uShip.w; col*=1.-.55*(1.-smoothstep(.25,1.,r)); }
  float rim=pow(1.-max(dot(normalize(uCam-vWorld),d),0.),3.); col+=uSky*rim*uAtm*.35*smoothstep(-.1,.4,dot(d,uSun))*(1.-uDetail);
  gl_FragColor=veil(outc(col,1.),vWorld,uCam,uSun,uSky,uAtm);
}`;
  S.terrain = [PATCH, TERRA]; S.sagaland = [PATCH, '#define SAGA\n' + TERRA]; // у Лукоречья цвет травы берётся с карты стран
  S.terrapit = [PATCH, '#define PIT\n' + TERRA]; // заплатки, где земля прорыта насквозь. Отдельно, потому что вырез замедляет всё, что им рисуют

  S.sea = [PATCH, COMMON + CLIMATE + NZ + VEIL + `
varying vec3 vDir,vWorld; varying float vH; uniform samplerCube uHeight; uniform vec3 uWaterCol,uSand; uniform vec4 uShip; uniform float uDetail,uR,uWave,uAmp;
void main(){
  vec3 d=normalize(vDir); vec4 H=textureCube(uHeight,d); float depth=uSea-H.r; if(depth<-.02) discard;
  float day=smoothstep(-.18,.25,dot(d,uSun)); vec3 view=normalize(uCam-vWorld); vec3 q=d*uR*.9; float cd=distance(vWorld,uCam);
  float hot=smoothstep(.8,.83,uTemp), k=uDetail*(1.-smoothstep(60.,260.,distance(vWorld,uCam)));
  float lt=localTemp(0.,d,H.b), ice=1.-smoothstep(.16,.21,lt);
  if(uWat.w>.5){ // море снизу: над головой круг неба, дальше зеркало глубины
    vec3 g0=wavG(d*uR,uTime); g0-=d*dot(g0,d); vec3 I=-view,m=normalize(d-g0*uWave*1.1+nz(q*1.3+uTime*vec3(.3,-.25,.2)).xyz*.07); float ci=dot(I,m); vec3 rf=refract(I,-m,1.33); float win=smoothstep(.64,.8,ci); float s=dot(rf,rf)>.01?max(dot(normalize(rf),uSun),0.):0.;
    vec3 skyc=outc(uSky*(.06+1.15*day)+vec3(1.4,1.25,1.)*(pow(s,260.)*7.+pow(s,9.)*.45)*day,1.).rgb, refl=deepCol(normalize(reflect(I,m)),uCam,uSun);
    vec3 c=mix(refl*1.15,mix(skyc,refl,.18),win)+caust(d*uR,uTime)*.09*day*vec3(.7,1.,1.); c=mix(c,vec3(.55,.72,.82)*(.15+.6*day),ice*.85);
    gl_FragColor=vec4(murk(c,cd,I,uCam,uSun),1.); return; }
  vec3 n=d; float sh=smoothstep(-.004,.03,depth)*(1.-ice)*(1.-hot); if(uWave>0.){ vec3 g=wavG(d*uR,uTime); g-=d*dot(g,d); n=normalize(d-g*uWave*1.5*sh*(1.-smoothstep(120.,420.,cd))); } if(k>0.) n=normalize(n+nz(q+uTime*vec3(.35,-.3,.25)).xyz*.09*k+nz(q*4.+uTime*vec3(-1.,1.,.3)).xyz*.13*k+nz(q*13.+uTime*vec3(1.4,-1.7,.6)).xyz*.12*(1.-smoothstep(5.,40.,cd)));
  float dd=clamp(depth*5.,0.,1.);
  vec3 shallow=mix(uWaterCol*2.6+mix(vec3(.02,.09,.08),vec3(.03,.004,.005),smoothstep(1.5,4.,uWaterCol.r/(uWaterCol.b+.002))),uSand,.18); /* мелкая вода бирюзовая, а в красном море — красная */ vec3 c=mix(shallow,uWaterCol*.55,sqrt(dd));
  float al=mix(.45,.96,smoothstep(0.,.4,dd));
  float clr=uDetail*(1.-smoothstep(54.,110.,cd)); if(clr>0.){ float mu=max(dot(view,d),0.),dep=max(depth,0.)*uAmp*uR,path=dep/sqrt(1.-(1.-mu*mu)*.565); al=mix(al,max(mix(.3,.97,1.-exp(-path*.17)),.75*pow(1.-mu,4.)),clr); } // вблизи вода прозрачна: дно темнеет с глубиной
  if(uDetail>0.) al=max(al,(1.-smoothstep(.08,.24,dot(view,d)))*smoothstep(0.,.14,depth*uAmp*uR)); // вдали взгляд скользит по воде и до дна не достаёт: за ней пустота, просвечивать там нечему
  vec3 L=light(n,d); vec3 col=c*L;
  float fr=pow(1.-max(dot(view,n),0.),4.); col=mix(col,uSky*(.25+.75*day)*.8,fr*.6*uAtm);
  col+=vec3(1.4,1.25,1.)*pow(max(dot(n,normalize(uSun+view)),0.),160.)*day*(1.-ice)*1.3;
  float fz=nz(d*uR*1.3+uTime*.2).w, roll=sin(depth*210.+uTime*1.25+fz*2.2); // прибой катится к берегу
  float foam=(1.-smoothstep(.0,.016,depth+fz*.007)); foam=max(foam,smoothstep(.72,1.,roll)*(1.-smoothstep(.012,.06,depth))*(.55+fz)); vec4 z2=nz(d*uR*3.4+uTime*.3); foam=max(foam,smoothstep(.09,.19,vH+fz*.03)*smoothstep(-.02,.3,z2.w+nz(d*uR*11.).x*.6)*(1.-smoothstep(30.,110.,cd))*.8); foam*=(1.-hot); col+=foam*L*.5; al=max(al,foam*.9);
  if(ice>0.){ // тёмная прозрачная толща, белые трещины, торосы вдоль больших разломов; к берегу лёд заметён тем же снегом, что и суша
    float kn=uDetail*(1.-smoothstep(25.,150.,cd)), kf=uDetail*(1.-smoothstep(6.,34.,cd)); vec4 g1=nz(d*22.), g2=vec4(0.), g3=vec4(0.); if(kn>0.) g2=nz(q*.5+g1.xyz*.5); if(kf>0.) g3=nz(q*1.7+g2.xyz*.4);
    float big=1.-smoothstep(.0,.035,abs(g1.w)), mid=(1.-smoothstep(.0,.03,min(abs(g2.w),abs(g2.z))))*kn, thin=(1.-smoothstep(0.,.045,min(abs(g3.w),abs(g3.y))))*kf, coast=1.-smoothstep(0.,.075,depth);
    float drift=smoothstep(.02,.24,nz(q*.13+7.).w*.9+g2.y*.3-.02+coast*coast*.75+big*.12), rough=g3.x*.7+g2.z*.3;
    vec3 ic=mix(vec3(.24,.46,.55),vec3(.035,.13,.21),smoothstep(0.,.55,dd))*(.85+.3*H.b+g2.y*.35); ic=mix(ic,vec3(.62,.78,.85),max(mid*.75,thin*.4)); ic=mix(ic,vec3(.5,.7,.8)*(.9+rough*.5),big*.85);
    ic=mix(ic,mix(vec3(.55,.68,.84),vec3(.88,.92,.96),.7+rough*.5),drift); vec3 in_=normalize(d+(g2.xyz*mid*.25+g3.xyz*.12)*(1.-drift*.4)+g1.xyz*big*.5);
    vec3 lit=ic*light(in_,d); float bare=(1.-drift)*(1.-big*.7); lit=mix(lit,uSky*(.2+.8*day)*.75,(.06+.6*pow(1.-max(dot(view,in_),0.),3.))*bare*uAtm); lit+=vec3(1.3,1.25,1.15)*pow(max(dot(in_,normalize(uSun+view)),0.),220.)*day*bare*1.6; col=mix(col,lit,ice); }
  al=mix(al,1.,ice); // лёд непрозрачен: иначе сквозь него серым пятном проступает подводный рельеф
  if(hot>0.){ float t=uTime*.03, near=uDetail*(1.-smoothstep(50.,210.,cd)), nf=uDetail*(1.-smoothstep(8.,45.,cd)), f=nfbm(d*8.+t*.3,3); vec3 w=.42*sin(q.yzx*.19+q.zxy*.07+t*2.1)+.3*sin(q.zxy*.37-q.xyz*.12-t*1.6+1.3); // остывшие плиты плывут, между ними светятся швы
    vec4 n1=vec4(0.),n2=vec4(0.),n3=vec4(0.); if(near>0.){ vec3 qa=q*.13+w*.6+vec3(t,0.,-t); if(cd<48.) n1=nq(qa); else n1=nz(qa); vec3 qb=q*.44+w*.9-t; if(cd<20.) n2=nq(qb); else n2=nz(qb); } if(nf>0.) n3=nz(q*2.6+w); float v1=min(abs(n1.w),abs(n1.x)), v2=min(abs(n2.w),abs(n2.y)), lively=smoothstep(-.3,.25,n1.z+n2.x*.5), v3=n3.w, melt=smoothstep(.04,.3,f), shore=1.-smoothstep(0.,.03,depth);
    float g=mix(.32+melt*.3,exp(-v1*mix(24.,8.,melt))*(.45+.65*lively)+.6*exp(-v2*mix(34.,13.,melt))*lively,near)+melt*.35-v3*.14*nf; g=clamp(max(g*(1.-shore*.35),shore*.75+v3*.3*nf)*(.93+.07*sin(uTime*.9+f*30.)),0.,1.35);
    vec3 crust=vec3(.02,.0115,.0105)*(1.+v3*1.5*nf+n2.z*.9*near)*(light(normalize(d+w*.12+n3.xyz*.4*nf),d)+.25); vec3 glow=mix(vec3(.75,.05,.01),vec3(2.6,.55,.05),smoothstep(.2,.65,g)); glow=mix(glow,vec3(3.4,1.7,.45),smoothstep(.75,1.3,g)); col=mix(col,mix(crust,glow,smoothstep(.1,.42,g)),hot); al=mix(al,1.,hot); }
  if(uShip.w>0.){ float r=distance(d,uShip.xyz)/uShip.w; col*=1.-.4*(1.-smoothstep(.25,1.,r)); }
  gl_FragColor=veil(outc(col,al*smoothstep(.2,.32,uWet)),vWorld,uCam,uSun,uSky,uAtm);
}`];

  // Объёмные облака: луч идёт сквозь слой между двумя сферами и на каждом шаге спрашивает плотность.
  // Сетка сферы нужна только чтобы запустить луч и чтобы деревья и горы заслоняли облака.
  S.clouds = [PATCH, COMMON + CLIMATE + NZ + VEIL + `
varying vec3 vDir,vWorld; uniform samplerCube uWeather; uniform vec3 uFocus; uniform vec3 uTint; uniform float uDense,uAsh,uCover,uClear,uFade,uLo,uHi,uDetail; uniform int uSteps,uTop;
float weather(vec3 d,vec2 w){ d.xz=vec2(d.x*w.x-d.z*w.y,d.x*w.y+d.z*w.x); float f=textureCube(uWeather,d).r*1.3-.15; return smoothstep(.8-uCover*.8,1.12-uCover*.8,f); }
float shape(float w,float h){ float b=.02+.3*(1.-w); return w*smoothstep(b,b+.24,h)*(1.-smoothstep(.2+.44*w,.38+.46*w,h)); } // дно чашей, пышный верх
float lift(vec3 d,float h){ return h-.09-.09*nz(d*8.).w; } // дно у каждого облака на своей высоте: ровный срез на уровне глаз смотрелся обрезанным
float puff(vec3 p,float s,float k){ float t=uTime*.02; float e=nz(p*17.+t).w*.62+nz(p*43.-t).x*.34; if(k>0.) e+=nz(p*110.+t*2.).y*.17*k; return clamp((s-.2+e*.55)*1.7,0.,1.); }
float haze(vec3 p,float s){ return clamp((s-.2+nz(p*17.+uTime*.02).w*.34)*1.7,0.,1.); } // то же облако без мелочей: для тени хватает
void main(){
  vec2 wind=vec2(cos(uTime*.0014),sin(uTime*.0014)); vec3 ro=(uCam-uModel.xyz)/uModel.w, v=vWorld-uCam, rd=normalize(v); float b=dot(ro,rd), rr=dot(ro,ro), r0=sqrt(rr);
  float A=b*b-rr+uHi*uHi, B=b*b-rr+uLo*uLo; if(A<=0.) discard; float a1=-b+sqrt(A), a0=-b-sqrt(A), b0=B>0.?-b-sqrt(B):-1., b1=B>0.?-b+sqrt(B):-1.;
  float t0,t1;
  if(uTop==2){ if(B<=0.||r0>=uLo&&b>0.) discard; t0=b1; t1=a1; }
  else { if(r0<uLo||r0>uHi&&(b>0.||dot(vDir,rd)>0.)) discard; t0=max(a0,0.); t1=b0>0.&&(uTop==3?B>.0035:b*b-rr+.95>0.)?b0:a1; /* листы заходят друг на друга на пару точек, иначе на стыке видна нитка */ }
  float th=uHi-uLo, len=t1-t0; if(len<=0.) discard; float n=max(floor(float(uSteps)*mix(.4,1.25,smoothstep(1.,11.,len/th))+.5),5.), near=.45*(1.-smoothstep(0.,th*3.,t0)), tm=0.; // отвесный луч короткий: ему хватает меньшего числа шагов
  vec3 ax=uFocus-uCam; float fl=max(length(ax),.001), gap=uClear; ax/=fl; // просвет вдоль взгляда на корабль
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), T=1.; vec3 sum=vec3(0.);
  for(int i=0;i<40;i++){ if(float(i)>=n||T<.04) break;
    float x=(float(i)+jit)/n, t=t0+len*x*(1.-near+near*x), dt=len/n*(1.-near+2.*near*x); vec3 p=ro+rd*t; float r=length(p); vec3 d=p/r; float w=weather(d,wind); if(w<.02) continue;
    float h=(r-uLo)/th, s=shape(w,lift(d,h)); if(s<.01) continue; float den=smoothstep(0.,.22,s)*puff(p,s,uDetail*(1.-smoothstep(.4,1.3,t)))*mix(1.,smoothstep(-.012,.095,t),step(.001,uDetail)); /* у самой камеры облако редеет до дымки: иначе внутри слоя экран белый */
    if(uClear>0.){ vec3 k=p*uModel.w+uModel.xyz-uCam; float z=dot(k,ax); den*=1.-.985*(1.-smoothstep(gap*1.2,gap*4.,length(k-ax*z)))*(1.-smoothstep(fl,fl+gap*2.,z)); } if(den<.01) continue;
    vec3 q=p+uSun*th*.55; float hq=(length(q)-uLo)/th, sh=hq<1.?haze(q,shape(w,lift(d,hq))):0.; // сколько облака между точкой и солнцем
    float m=dot(d,uSun), day=smoothstep(-.2,.3,m), sun=exp(-sh*1.9)*(.55+.45*h)*(1.-.68*uAsh);
    vec3 warm=mix(vec3(1.35,.72,.42),vec3(1.3,1.25,1.18),smoothstep(0.,.4,m)); vec3 c=(warm*sun*1.05+uSky*.35*(.4+.6*h)+.1)*day+vec3(.035,.045,.07)*(.5+.5*h);
    c*=uTint; if(uAsh>0.){ vec4 g4=nz(d*15.+uTime*.004); float g=g4.w; c*=1.-uAsh*.55*smoothstep(-.25,.2,g4.x*.9+g*.6); c+=vec3(.6,.13,.03)*uAsh*(1.-h)*(1.-h)*smoothstep(-.12,.55,g+g4.y*.4)*.5; } /* пепел подсвечен лавой снизу */ float a=1.-exp(-den*dt/th*7.*uDense); sum+=c*a*T; tm+=t*a*T; T*=1.-a; }
  float al=1.-T; if(al<.01) discard; tm/=al; al*=uFade; if(uTop==2){ float far=sqrt(uLo*uLo-1.); al*=1.-smoothstep(far*.9,far*3.,r0<uLo?t0:b1-b0)*.8*(1.-smoothstep(.55,.85,uCover)); } /* дальний край слоя тает в дымке, но сплошные тучи космоса не открывают */
  gl_FragColor=veil(outc(sum/(1.-T),al),uCam+rd*tm*uModel.w,uCam,uSun,uSky,uAtm*(1.-.72*uAsh));
}`];

  // Вблизи луч делится там, где выходит из слоя вниз. uTop 2 — всё за этим просветом (небо для взгляда снизу, даль у горизонта для взгляда сверху), лист лежит позади гор.
  // За планетой не видно только дальний лист: ближний над землёй нужен целиком, иначе облако под кораблём срезано по её кругу.
  // uTop 3 — всё до просвета, лист лежит поверх земли. Оба считаются одинаково в картинку половинного размера, поэтому на стыке нет границы
  S.cloudlow = [`attribute float aV; uniform vec3 uCam,uRayX,uRayY,uRayZ; varying vec3 vDir,vWorld; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vDir=vec3(0.); vWorld=uCam+uRayZ+uRayX*p.x+uRayY*p.y; gl_Position=vec4(p,0,1); }`,
    S.clouds[1].replace('if(A<=0.) discard;', 'if(A<=0.||uTop==2&&b<0.&&b*b-rr+.95>0.) discard;').replace(/jit=fract\(.*?\)\)\)\)/, 'jit=bay(gl_FragCoord.xy*.5)*.25+bay(gl_FragCoord.xy)+.03').replace('void main(){', 'float bay(vec2 a){ a=floor(a); return fract(a.x*.5+a.y*a.y*.75); }\nvoid main(){').replace(/}$/, 'gl_FragColor.rgb*=gl_FragColor.a; }')];
  S.sheet = [`attribute float aV; varying vec2 vQ; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vQ=p*.5+.5; gl_Position=vec4(p,.99999,1); }`, `varying vec2 vQ; uniform sampler2D uTex; uniform vec2 uTexel; void main(){ vec2 a=uTexel*.5,b=vec2(a.x,-a.y); /* шаги соседних лучей сдвинуты узором 2×2: четыре точки через полшага гасят его начисто */ gl_FragColor=(texture2D(uTex,vQ+a)+texture2D(uTex,vQ-a)+texture2D(uTex,vQ+b)+texture2D(uTex,vQ-b))*.25; if(gl_FragColor.a<.004) discard; }`];

  S.gas = [PATCH, COMMON + CLIMATE + NZ + `
varying vec3 vDir,vWorld; uniform vec3 uGA,uGB,uGC,uSeed; uniform float uRing;
void main(){
  vec3 d=normalize(vDir); float t=uTime*.01; vec3 q=vec3(d.x*1.6,d.y*7.,d.z*1.6)+uSeed; q.xz+=t*sin(d.y*9.);
  float w=nfbm(q*1.2,4); float b=sin((d.y+w*.16)*21.+uSeed.x)*.5+.5; float f=nfbm(vec3(d.x*4.,d.y*26.,d.z*4.)+uSeed+w*2.+t,5)+.5;
  vec3 c=mix(uGA,uGB,smoothstep(.15,.85,b)); c=mix(c,uGC,smoothstep(.5,.85,f)*.75);
  vec3 sp=normalize(vec3(sin(uSeed.y),-.35,cos(uSeed.y))); float s=length((d-sp)*vec3(1,1.9,1)); c=mix(c,uGC*1.1,(1.-smoothstep(.16,.24,s))*(.6+.4*sin(s*60.-uTime*.3)));
  float l=smoothstep(-.15,1.,dot(d,uSun)); float rim=pow(1.-max(dot(normalize(uCam-vWorld),d),0.),2.5);
  gl_FragColor=outc(c*(l*1.35+.035)+uGA*rim*.5*l,1.);
}`];

  S.sun = [PATCH, COMMON + `
varying vec3 vDir,vWorld; uniform vec3 uCol,uCam; uniform float uTime;
void main(){ vec3 d=normalize(vDir); float f=fbm(d*5.+uTime*.05,5), g=abs(gn(d*13.-uTime*.08)); float mu=max(dot(normalize(uCam-vWorld),d),0.);
  vec3 hue=uCol*uCol; gl_FragColor=outc(hue*(.75+f*2.6+(1.-smoothstep(0.,.1,g))*.5)*(.45+.75*mu)+uCol*pow(1.-mu,3.)*1.6+.02,1.); }`];

  // --- атмосфера: луч сквозь слой, 8 шагов
  S.atmo = [`attribute float aV; uniform mat4 uVP; uniform vec4 uModel; uniform vec3 uCam,uRight,uUp,uRayX,uRayY,uRayZ; uniform int uFullscreen; uniform float uTop; varying vec3 vW;
void main(){ vec2 p=vec2(mod(aV,2.),floor(aV*.5))*2.-1.;
  if(uFullscreen==1){ vW=uCam+(uRayZ+uRayX*p.x+uRayY*p.y)*uModel.w*4.; gl_Position=vec4(p,1,1); }
  else { vec3 t=normalize(uCam-uModel.xyz); vW=uModel.xyz+t*uModel.w*1.16+(uRight*p.x+uUp*p.y)*uModel.w*(uTop+.13); gl_Position=uVP*vec4(vW,1); } }`, COMMON + AIR + `
varying vec3 vW; uniform vec4 uModel; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTop,uSeaR,uSurf; uniform int uFullscreen;
void main(){
  vec3 ro=(uCam-uModel.xyz)/uModel.w, rd=normalize(vW-uCam); float b=dot(ro,rd), rr=dot(ro,ro), P=b*b-rr+uSeaR*uSeaR, tm=1e9, open=1.; if(P>0.){ float t=-b-sqrt(P); if(t>0.){ tm=t; open=0.; } }
  // с земли дневное небо гуще: воздух над головой рассеивает сильнее, чем кажется из космоса
  float lowK=uFullscreen==1?1.-smoothstep(.1,1.1,(sqrt(rr)-uSeaR)/(uTop-uSeaR)):0., boost=1.+11.*lowK*mix(1.,.3,smoothstep(.0,.6,1.-abs(b)/sqrt(rr)));
  float tall=mix(1.,(uTop-1.)/.17,lowK); // под высокими тучами и воздух выше: в просветах видно небо, а не космос
  gl_FragColor=airAlong(ro,rd,tm,uTop,uSeaR,uAtm*3.6*boost/tall,uSun,uSky,8,open,mix(.27,.55,lowK)*tall)*mix(uSurf,1.,open); if(gl_FragColor.a<=0.) discard;
}`];

  // --- объекты: корабль, растения, кристаллы
  const LITFS = COMMON + VEIL + `
varying vec3 vN,vC,vUp,vP; varying float vE; uniform vec3 uSun,uSky,uCam; uniform float uAtm,uGlow,uAlpha,uFlat,uShade,uGloss; uniform vec3 uTintBad;
void main(){ if(uShade>.5){ gl_FragColor=vec4(0.,.01,.02,vE*.42*(1.-smoothstep(60.,140.,distance(vP,uCam)))); return; } if(uGlow>.5){ gl_FragColor=vec4(vC*uAlpha*vE,0.); return; }
  vec3 n=normalize(vN), v=normalize(uCam-vP); float day=uFlat>.5?1.:smoothstep(-.18,.25,dot(vUp,uSun));
  float dif=max(dot(n,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm));
  vec3 c=vC*(vec3(1.3,1.2,1.05)*dif*day+amb)+vC*vE*(4.2-1.8*day); c+=pow(1.-max(dot(n,v),0.),3.)*(.03+vC*.22)*(day+.25);
  c+=pow(max(dot(n,normalize(uSun+v)),0.),50.)*.35*day*(.15+.85*min(dot(vC,vec3(.8)),1.)); // тёмный камень не вспыхивает белой гранью
  if(uGloss>0.&&vE<.5){ vec3 r=reflect(-v,n); float h=dot(r,vUp),fr=.16+.84*pow(1.-max(dot(n,v),0.),4.); // металл отражает небо, горизонт и солнце
    vec3 env=mix(vec3(.05,.055,.07),uSky*.9+.12,smoothstep(-.12,.35,h))+vec3(.9,.95,1.)*.5*exp(-h*h*70.); env*=.12+.88*day; c=c*(1.-.28*uGloss)+env*mix(vC,vec3(1.),fr)*(.35+fr)*uGloss; c+=vec3(1.4,1.3,1.15)*pow(max(dot(r,uSun),0.),160.)*1.6*day*uGloss; }
  gl_FragColor=veil(outc(mix(c,uTintBad,step(.01,uTintBad.r)*.75),1.),vP,uCam,uSun,uSky,uAtm); }`;
  S.mesh = [`attribute vec3 aP; attribute vec3 aN; attribute vec4 aC;
uniform mat4 uVP,uM; uniform vec3 uUpV; varying vec3 vN,vC,vUp,vP; varying float vE;
void main(){ vec4 w=uM*vec4(aP,1); vP=w.xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*aN; vC=aC.rgb; vE=aC.a; vUp=uUpV; gl_Position=uVP*w; }`, LITFS];

  const PLACE = `uniform mat4 uVP; uniform samplerCube uHeight; uniform float uR,uAmp,uSeaR,uTime;
varying vec3 vN,vC,vUp,vP; varying float vE;
void place(vec3 d,float rot,float sc,float lift,vec3 p,vec3 n,float base){
  vec3 a=normalize(cross(d,abs(d.y)<.9?vec3(0,1,0):vec3(1,0,0))), b=cross(d,a); float c=cos(rot),s=sin(rot);
  mat3 m=mat3(a*c+b*s,d,b*c-a*s); vP=d*(base+lift)+m*p*sc; vN=m*n; vUp=d; gl_Position=uVP*vec4(vP,1); }
`;
  // Трава и ветки расступаются вокруг тел: uFoot — ближайшие тела (место и радиус); h — высота вершины над корнем, lay — насколько она ещё и ложится
  const PART = `uniform vec4 uFoot[8]; uniform vec4 uTread;
void part(float h,float lay){ if(distance(vP,uTread.xyz)>uTread.w) return; vec3 o=vec3(0); for(int i=0;i<8;i++){ vec4 f=uFoot[i]; if(f.w<=0.) break; vec3 v=vP-f.xyz; float y=dot(v,vUp); v-=vUp*y; float l=length(v); if(l<f.w&&y>-.3&&y<1.1) o+=(v/max(l,.01)-vUp*lay)*(f.w-l); }
  vP+=o*smoothstep(0.,.09,h); gl_Position=uVP*vec4(vP,1); }
`;
  S.props = [COMMON + `attribute vec3 aP; attribute vec3 aN; attribute vec4 aC;
attribute vec4 iD; attribute vec4 iT; attribute vec4 iS;
uniform float uSeaH;` + PLACE + `
void main(){ float h=max(textureCubeLod(uHeight,iD.xyz,0.).r,uSeaH); vC=aC.rgb*iT.rgb; vE=aC.a*iT.a*(.75+.25*sin(uTime*2.+iS.y*7.));
  place(iD.xyz,iS.y+iS.z*uTime,iS.x,iD.w,aP,aN,uR*(1.+h*uAmp)+det(iD.xyz*uR)); }`, LITFS];

  // Лес не хранится: место дерева — функция его номера (R.Grove), сюда приходят только видимые
  S.flora = [COMMON + `attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec3 aDir,aRnd;
uniform samplerCube uNormal; uniform float uSea,uLife,uTemp,uWet; uniform int uKind; uniform vec3 uCamP; uniform float uScale,uShade; uniform vec3 uZone; uniform float uFar; uniform int uPushN; uniform vec4 uPush[6]; uniform vec4 uLean[6];` + PLACE + PART + `
void main(){ vec3 d=aDir,r=aRnd;
  gl_Position=vec4(2,2,2,1); vN=vC=vUp=vP=vec3(0); vE=0.;
  if(dot(normalize(uCamP),d)<uR/length(uCamP)-.32) return;
  vec4 H=textureCubeLod(uHeight,d,0.); float alt=H.r-uSea; if(uWet>.5&&alt<.03) return; if(alt>.6&&uKind!=2) return; if(uKind!=2){ float z=gn(d*5.+uZone.x); if(z<uZone.y||z>uZone.z) return; }
  vec3 nn=normalize(textureCubeLod(uNormal,d,0.).xyz*2.-1.); if(dot(nn,d)<(uKind==2?.6:.84)) return;
  if(uKind!=2){ float cover=uLife/3.*1.25-.12; if(cover-(1.-smoothstep(.1,.75,H.g))*.75<.03+r.x*.25) return;
    float lt=uTemp-max(alt,0.)*.42-pow(abs(d.y),2.5)*.3; if(lt<.2) return; }
  float sc=mix(.65,1.4,r.y)*uScale; if(uKind==2) sc*=r.x*r.x*1.6+.25; if(uFar>0.) sc*=1.-smoothstep(uFar*.72,uFar,distance(d*uR*(1.+H.r*uAmp),uCamP));
  if(uShade>.5){ vec3 a1=normalize(cross(nn,vec3(.3,.8,.5))),b1=cross(nn,a1); vP=d*(uR*(1.+H.r*uAmp)+det(d*uR)+.05)+(a1*aP.x+b1*aP.z)*sc*1.05; vE=aC.a; vUp=d; gl_Position=uVP*vec4(vP,1); return; } vC=aC.rgb*(.8+.4*r.z); vE=aC.a;
  vec3 p=aP; if(uKind!=2) p.xz+=vec2(sin(uTime*1.1+r.x*40.),cos(uTime*.9+r.y*40.))*.012*p.y*p.y;
  place(d,r.z*6.283,sc,-.06,p,aN,uR*(1.+H.r*uAmp)+det(d*uR)); if(uPushN>0&&uKind==0) for(int i=0;i<6;i++) if(i<uPushN&&distance(d,uPush[i].xyz)<3e-4){ vP+=uLean[i].xyz*p.y*p.y*sc*.5; gl_Position=uVP*vec4(vP,1); } /* о ствол чешутся — крона качается */ if(uKind==1||uKind==3) part(p.y*sc,uKind==3?.5:0.); }`, LITFS];

  // Существа: каждая вершина тянется за четырьмя ближайшими костями
  S.skin = [`attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aB; attribute vec4 aW;
uniform mat4 uVP,uM; uniform vec4 uB[${KS.C.RULE.bones * 3}]; uniform vec3 uUpV,uDye; uniform float uTone; uniform vec4 uFace; uniform vec3 uLook; varying vec3 vN,vC,vUp,vP; varying float vE;
void main(){ float g=aC.a,lid=step(4.,g)*step(g,12.); vec4 p=vec4(aP+aN*lid*smoothstep(0.,.22,uFace.w*1.24-(9.-g)),1); vec3 q=vec3(0),n=vec3(0); /* веко выходит из глаза сверху вниз */
  if(g>12.){ if(g<39.) p.xyz+=(normalize(aN+uLook)-aN)*(g-16.)/40.; /* зрачок катится по глазу */ else if(g<99.) p.y+=(g-40.)*.01*uFace.z; else { float h=floor(g-100.),k=(g-100.-h)/.98; p.y+=h*.001*(uFace.x+uFace.y*(1.-2.*k)); } } /* угол рта; бровь: подъём и наклон к переносице */
  { int b=int(aB.x+.5)*3; q+=aW.x*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.x*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.y+.5)*3; q+=aW.y*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.y*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.z+.5)*3; q+=aW.z*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.z*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.w+.5)*3; q+=aW.w*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.w*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  vec4 w=uM*vec4(q,1); vP=w.xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*n; vC=aC.a<-.5?aC.rgb*uDye:aC.rgb*(uTone>0.?uTone:1.); vE=g<4.?max(g,0.):0.; vUp=uUpV; gl_Position=uVP*w; }`,
    LITFS.replace('gl_FragColor=veil(', '{ float e=pow(1.-max(dot(n,v),0.),2.6),w=abs(uRim.w); if(uRim.w<0.) c=mix(c,uRim.rgb*.5,min(e*1.6*w,.92)); else c+=uRim.rgb*(e*2.6+.05)*w; } gl_FragColor=veil(').replace('void main(){', 'uniform vec4 uRim; uniform float uVeil; void main(){ if(uVeil>0.&&fract(52.98292*fract(dot(gl_FragCoord.xy,vec2(.0671106,.0058372))))<uVeil) discard;')]; // вдали житель тает точками, а не уменьшается

  // --- поселения. Копии одной модели: iP — место и размер, iF — вперёд, iU — вверх и доля горящих окон, iT — краска.
  // Если iP короче двух единиц, это направление от центра планеты: высоту земли шейдер находит сам
  const DRAPE = `uniform mat4 uVP; uniform samplerCube uHeight; uniform float uR,uAmp,uSeaR; float land(vec3 d){ return uR*(1.+textureCubeLod(uHeight,d,0.).r*uAmp)+det(d*uR); }
`;
  // --- рисунок материала (виды — в js/finish.js). vM: вид, место на развёртке в единицах мира, запас. Вдали рисунок тает: там его всё равно не различить
  // joint — кладка: tint — свой оттенок у каждого камня, x — шов
  const PATTERN = `uniform highp sampler2D uStones; float h2(vec2 p){ p=fract(p*vec2(.1031,.1130)+.37); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.y); }
vec2 brick(vec2 q,float w,float h,float m,float aa,float var){ float r=floor(q.y/h),x=q.x/w+.5*mod(r,2.)+var*h2(vec2(r,3.)); vec2 f=vec2(fract(x),fract(q.y/h)); float d=min(min(f.x,1.-f.x)*w,min(f.y,1.-f.y)*h); return vec2(h2(vec2(floor(x),r)),1.-smoothstep(m,m+aa,d)); }
vec2 rubble(vec2 q,float s,float m,float aa){ vec2 t=texture2D(uStones,q/(s*16.)).xy; return vec2(t.x,1.-smoothstep(m,m+aa,t.y*s*.5)); } /* раскладка камней запечена в картинку: KS.stones в js/core.js */
vec2 joint(float k,vec2 q,float aa){
  if(k>2.5&&k<3.5){ float r=floor(q.y/.13); return vec2(h2(vec2(r,floor(q.x/1.3+h2(vec2(r,9.))))),1.-smoothstep(.003,.003+aa,min(fract(q.y/.13),1.-fract(q.y/.13))*.13)); }
  if(k>6.5&&k<7.5){ float h=.1,r=floor(q.y/h),x=q.x/.115+.5*mod(r,2.),f=fract(x)-.5,y=fract(q.y/h); return vec2(h2(vec2(floor(x),r)),smoothstep(.62,1.,1.-y+f*f*1.6)*.9); }
  float s=0.,m=.006; if(k<1.5) s=.2; else if(k>21.5&&k<22.5){ s=.42; m=.009; } else if(k>23.5&&k<24.5){ s=.5; m=.012; q.y*=1.35; } if(s>0.) return rubble(q,s,m,aa);
  vec4 b=vec4(1.05,.78,.006,0.); if(k<2.5) b=vec4(.15,.062,.0045,0.); else if(k>19.5){ if(k<20.5) b=vec4(.86,.4,.004,0.); else if(k<21.5){ b=vec4(.62,.17,.006,1.); q.y+=.03*sin(q.x*3.1); } else if(k<23.5){ b=vec4(.95,.3,.006,1.); q=q.yx; } else if(k>25.5) b=vec4(.42,.19,.0045,1.); }
  return brick(q,b.x,b.y,b.z,aa,b.w); }
`;
  const SKINFS = PATTERN + `void cover(inout vec3 c,inout vec3 n,inout float gl,inout float em,float l){
  float k=floor(vM.x+.5),near=(1.-smoothstep(11.,30.,l))*min(1.,k); if(near<=0.) return; vec2 q=vM.yz; float aa=.004+l*.0011; vec4 a=nz(vL*2.3+k*3.7),b=texture2D(uNoise,(q*(k==3.?vec2(5.,46.):k==6.?vec2(95.,6.):vec2(15.))+k*31.)/256.)*1.1-.55; /* пятна — в объёме, на гнутом они не рвутся; мелкому зерну хватает плоской выборки */ vec3 o=c;
  if(k<2.5||k>9.5&&k<11.||k>19.5){ vec2 j=joint(k,q,aa); c*=.9+.2*j.x+.2*b.w+.12*a.w; c*=1.-.52*j.y; if(k==24.) em+=j.y*smoothstep(.02,.3,a.x)*(1.-smoothstep(.1,1.5,vH))*.8; }
  else if(k<3.5){ vec2 j=joint(k,q,aa); c*=.84+.3*j.x+.5*b.w; c*=1.-.45*j.y*step(vM.w,9.); }
  else if(k<4.5){ c*=.97+.13*a.w+.1*b.w; c=mix(c,o*vec3(.66,.6,.52),smoothstep(.16,.42,a.x)*.55); }
  else if(k<5.5){ c*=.94+.2*b.w; c=mix(c,vec3(.17,.075,.03)*(.7+b.y),smoothstep(.12,.4,a.x+.35*b.x)*.42*(1.-smoothstep(.35,.6,max(o.r,o.b)))); gl=max(gl,.42*(1.-smoothstep(.05,.3,a.x))); }
  else if(k<6.5){ c*=.92+.62*b.w+.2*a.w; c*=1.-.3*smoothstep(.86,1.,fract(q.y*2.6+a.w*.5)); }
  else if(k<7.5){ vec2 j=joint(k,q,aa); c*=.84+.34*j.x+.1*b.w; c*=1.-.5*j.y; }
  else if(k<8.5){ float w=sin(q.x*170.)*sin(q.y*170.)*(1.-smoothstep(4.,11.,l)); c*=.97+.1*w+.14*a.w; }
  else if(k<9.5){ c*=.94+.3*b.w+.24*a.w; c=mix(c,c*vec3(.55,.46,.36),smoothstep(.1,.38,a.y)*.6); }
  else if(k<12.5) c*=.95+.3*b.w+.22*a.w; else c*=.98+.1*a.w+.06*b.w;
  if(vM.w>9.){ float t=abs(q.x)/(vM.w-10.); c=mix(c,min(c*1.45,vec3(.8)),(1.-smoothstep(.12,.72,t+a.w*.25))*.55); } /* посередине ступени стёрты ногами */
  if(vH<8.){ float up=dot(n,vUp),r=1.-smoothstep(.03,.42,vH+a.w*.3); if(up<.6) c=mix(c,c*.35+vec3(.045,.034,.022),r*.62); /* брызги и грязь у земли */
    if(uMoss>0.&&k!=5.&&k!=8.&&k!=13.){ vec3 s=normalize(vec3(0.,1.,0.)-vUp*vUp.y+1e-4)*(vUp.y<0.?-1.:1.); float m=smoothstep(.15,.75,dot(n,s)*.7+max(up,0.)*.35+a.z*.9+(.35-vH*.22))*uMoss; c=mix(c,vec3(.07,.115,.03)*(.8+.7*b.w),m*.72); } } /* мох — с теневой стороны и пониже */
  c=mix(o,max(c,0.),near); }
`;
  S.town = [COMMON + `attribute vec3 aP,aN; attribute vec4 aC,aM,iP,iF,iU,iT;` + DRAPE + `uniform vec3 uCam; uniform float uTime; varying vec3 vN,vC,vP; varying float vE,vG,vH; varying vec4 vM; varying vec3 vL;
void main(){ vec3 u=normalize(iU.xyz),r=normalize(cross(u,iF.xyz)),f=cross(r,u),o=iP.xyz; float s=iP.w; vH=9.; if(dot(o,o)<4.){ o*=land(o); vH=aP.y*s; } mat3 m=mat3(r,u,f); vec3 a=aP; if(iF.w<-.5) a.z=a.z*iT.z+a.x*abs(a.z)*(a.z>0.?iT.y:iT.x)/2.53; /* пролёт моста: торцы скошены к соседям, перила вытянуты по месту */
  vM=aM; vL=aP*s; if(aM.x>7.5&&aM.x<8.5&&aM.w>0.){ float t=uTime*2.1+dot(iP.xyz,vec3(7.,5.,9.)); a+=aN*aM.w*(.075*sin(t-aP.y*3.+aP.x*2.3)+.05*sin(t*1.7+aP.z*4.1-aP.x*3.)); vM.w=0.; } /* ткань ходит на ветру тем сильнее, чем дальше от места, где пришита */
  vP=o+m*(a*s); vec3 at=vP; if(iF.w>.5){ vec3 d=normalize(o+m*vec3(aP.x*s,0.,aP.z*s)); vP=d*(land(d)+aP.y*s); at=vP+normalize(uCam-vP)*(.02+distance(uCam,vP)*.012); } /* грядки и стоянки лежат по рельефу, а не доской */ vN=m*aN; vC=aC.rgb; vE=0.; vG=0.; float g=aC.a;
  if(g<-.5) vC*=iT.rgb; else if(g>.3&&g<2.){ float on=g<.9?0.:step(fract(g)*.97+.012,iU.w); vC=mix(vec3(.045,.065,.085),vC,on); vE=on*.62; vG=1.-on; } else if(g>=2.) vE=(g-1.)*.55;
  if(iT.w>.5) vC*=mix(aM.x>0.?.8:.55,1.,smoothstep(-.1,.55,aP.y)); gl_Position=uVP*vec4(at,1); gl_Position.z-=(floor(length(aN)+.5)-1.)*2.4e-6*gl_Position.w; }`,
    LITFS.replace(/varying vec3 ([^;]*)vUp,?([^;]*);/, 'varying vec3 $1$2;\n#define vUp normalize(vP)\n').replace('varying vec3 vN', NZ + 'varying float vG,vH; varying vec4 vM; varying vec3 vL; uniform float uMoss; varying vec3 vN').replace(',uGloss; uniform vec3 uTintBad;', '; uniform vec3 uTintBad;').replace('void main(){', SKINFS + 'void main(){').replace('vec3 n=normalize(vN), v=normalize(uCam-vP);', 'vec3 n=normalize(vN), v=normalize(uCam-vP), vc=vC; float uGloss=vG,em=0.,fr=0.; if(vE<=0.) cover(vc,n,uGloss,em,distance(uCam,vP));').replace('vec3 c=vC*(', 'if(vM.x>13.5&&vM.x<14.5){ vec2 m=vec2(floor(vM.w+.01),floor(fract(vM.w+.01)*10.+.01)),g=abs(fract(vM.yz*m)-.5)*2.,z=max(smoothstep(vec2(.8),vec2(.88),g)*step(vec2(.5),m-.4),smoothstep(vec2(.86),vec2(.92),abs(vM.yz-.5)*2.)); fr=max(z.x,z.y)*(1.-smoothstep(18.,46.,distance(uCam,vP))); vc=mix(vc,vec3(.05,.035,.025),fr); uGloss*=1.-fr; } vec3 c=vec3(1.,.16,.02)*em+vc*(').replace('(.03+vC*.22)', '(.03+vc*.22)').replace('+vC*vE*(4.2-1.8*day)', '+vC*vE*(1.-fr)*(4.2-1.8*day)').replace('env*mix(vC,', 'env*mix(vc,')];

  // Улицы лежат на рельефе лентами. aC: поперёк -1..1, вдоль, вид покрытия, ширина (минус — между городами: над водой это мост)
  // Камни: трещины, крапинки, пыль у подножия и мох сверху
  S.rock = [S.flora[0].replace('void main(){', 'varying vec4 vQ; varying vec3 vK; void main(){ vK=aN; vQ=vec4(aP,aRnd.x*9.);'), LITFS.replace('void main(){', NZ + PATTERN + 'varying vec4 vQ; varying vec3 vK; uniform float uMoss; void main(){').replace('vec3 n=normalize(vN), v=normalize(uCam-vP);', `vec3 n=normalize(vN), v=normalize(uCam-vP), vc=vC; { float l=distance(uCam,vP),k=1.-smoothstep(30.,80.,l); if(k>0.){ vec4 a=nz(vQ.xyz*1.1+vQ.w),b=nz(vQ.xyz*7.+vQ.w),d=nz(vQ.xyz*2.7-vQ.w); vec3 o=vc; float w=.006+l*.0012; vc*=.92+.3*b.w+.34*a.w; vec3 g=abs(vK); vec2 q=g.y>.62?vQ.xz:g.x>g.z?vQ.zy:vQ.xy; q=q*vec2(1.,.72)+vQ.w+vec2(a.y,d.x)*.22; vc*=1.-.62*rubble(q,.62,.004+w*.35,w*.7).y*smoothstep(-.12,.1,d.z); vc*=1.-.3*rubble(q+3.7,.24,.002,w*.6).y*smoothstep(.0,.2,a.z); vc*=1.-.35*smoothstep(.12,.3,b.x); float up=dot(n,vUp); vc=mix(vc,vec3(.075,.12,.035)*(.8+b.w),smoothstep(.35,.8,up*.8+a.z*.9)*uMoss*.8); vc=mix(o,max(vc,0.),k); } }`).replace('vec3 c=vC*(', 'vec3 c=vc*(').replace('(.03+vC*.22)', '(.03+vc*.22)')];

  S.road = [COMMON + `attribute vec3 aP; attribute vec4 aC;` + DRAPE + `uniform vec3 uCam; varying vec3 vP; varying vec4 vQ;
void main(){ float q=length(aP); vec3 d=aP/q; float r=land(d); if(aC.w<0.&&uSeaR>0.) r=max(r,uSeaR+.32); r+=(q-1.)*50.; vQ=vec4(aC.xyz,abs(aC.w)); vP=d*(r+.06+(aC.z>7.5&&aC.z<9.5?.05:0.)); float l=distance(uCam,vP); gl_Position=uVP*vec4(vP+d*l*.0016+normalize(uCam-vP)*(.035+l*.013),1); }`,
  COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ; uniform vec3 uCam,uSun,uSky; uniform float uAtm;
void main(){ vec3 d=normalize(vP); float l=distance(uCam,vP),near=1.-smoothstep(10.,38.,l),k=vQ.z,a=1.,e=abs(vQ.x),fk=k<5.?fract(k):0.; vec2 q=vec2(vQ.x*vQ.w*.5,vQ.y); if(fk>.36) e=length(q)/(vQ.w*.5); if(fk>.2) e=1.-(1.-e)*max(1.,vQ.w/1.4); /* доля .3 — раструб, .42 — круг: край у них одной ширины при любом размере */ vec4 n1=nz(vP*1.9),n2=nz(vP*9.); vec3 c;
  if(k<.5){ c=mix(vec3(.2,.13,.075),vec3(.29,.2,.12),n1.w*.5+.5)*(1.+n2.w*.22*near); a=1.-smoothstep(.55,1.,e+n1.w*.4); }
  else if(k<2.5){ float z=k<1.5?4.2:6.5; vec2 p=q*z; p.x+=mod(floor(p.y),2.)*.5; vec2 g=abs(fract(p)-.5),id=floor(p); float h=fract(sin(dot(id,vec2(12.9,78.2)))*437.5),m=smoothstep(.5,.38,max(g.x,g.y)); c=(k<1.5?vec3(.24,.215,.19):vec3(.125,.12,.125))*(.75+.5*h*near)*mix(1.,.45+.55*m,near); c*=1.+n1.w*.25; if(k<1.5) a=1.-smoothstep(.86,1.,e+n1.w*.12); }
  else if(k<3.5) c=vec3(.052,.053,.058)*(1.+n1.w*.3+n2.w*.25*near);
  else if(k<4.5){ vec2 g=abs(fract(q*2.4)-.5); c=vec3(.33,.32,.31)*(1.+n1.w*.14)*mix(1.,.68+.32*smoothstep(.5,.45,max(g.x,g.y)),near); }
  else if(k<5.5) c=vec3(.62,.62,.58)*(1.+n2.w*.2);
  else if(k<6.5){ c=vec3(.17,.155,.14)*(1.+n2.w*.7); if(e<.72&&fract(vQ.y*2.3)<.42) c=vec3(.085,.055,.035)*(1.+n2.w*.3); a=1.-smoothstep(.8,1.,e+n1.w*.2); }
  else if(k<7.5) c=vec3(.21,.13,.07)*(.8+.35*step(.12,fract(vQ.y*3.)));
  else if(k<8.5) c=vec3(.4,.4,.43);
  else c=mix(vec3(.15,.125,.095),vec3(.1,.13,.06),smoothstep(-.2,.5,n1.w))*(1.+n2.w*.5*near);
  if(k<2.5&&fk<.2&&vQ.w>1.1){ float w=vQ.w>2.2?abs(abs(q.x)-vQ.w*.25):abs(q.x),r=(1.-smoothstep(.02,.075,abs(w-.27)+n2.w*.02))*smoothstep(-.35,.1,n1.w+.25)*near; c=mix(c,k<.5?vec3(.1,.065,.038):c*.55+vec3(.03,.022,.014),r*.75); } /* колея: где ездят обозы, земля продавлена, а в булыжнике держится грязь */
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); c*=vec3(1.3,1.2,1.05)*dif*day+amb; if(a<.02) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Земля Ада. Пятна без ровного края: каждое сходит на нет само. iP — середина и полуширина плитки, iF — вперёд и полудлина,
  // iU — вид, seed, сила, добавка; iT — сдвиг плитки от середины пятна и размеры пятна. Большое пятно собрано из плиток
  // Случайное число по номеру. Вход и выход округлены: видеокарты под Windows передают даже постоянное число с дрожью в последнем знаке,
  // а синус раздувает её в миллионы раз — соседние точки одной плиты получали разные номера, и рисунок земли рассыпался и мигал
  const HASH = `float hs(float x){ return floor(fract(sin(floor(x*1024.+.5)/1024.*12.9898+4.137)*4375.5453)*8192.)/8192.; }
`;
  const SOIL = COMMON + `attribute vec3 aP; attribute vec4 iP,iF,iU,iT;` + DRAPE + `uniform vec3 uCam; varying vec3 vP; varying vec4 vQ,vK; varying vec2 vS;
void main(){ vec3 u=iP.xyz,r=normalize(cross(u,iF.xyz)),f=cross(r,u); vec2 w=iT.xy+aP.xz*vec2(iP.w,iF.w); vec3 d=normalize(u*uR+r*w.x+f*w.y); vP=d*(land(d)+.055); float l=distance(uCam,vP); vQ=vec4(w/iT.zw,w); vK=iU; vS=iT.zw; gl_Position=uVP*vec4(vP+d*l*.0016+normalize(uCam-vP)*(.035+l*.013),1); }`;
  S.soil = [SOIL,
  COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ,vK; varying vec2 vS; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTime,uSeaR;
` + HASH + `// чешуя: место внутри чешуйки (меньше 1) или 9, если её здесь нет
float scale(vec2 p,float row,float sd,float r,out float h){ float o=.5*mod(row,2.),x=floor(p.x-o)+.5+o; h=hs(x*1.7+row*5.3+sd); if(hs(x*3.1+row*2.3+sd)<smoothstep(.55,1.,r)) return 9.; return length((p-vec2(x,row))*vec2(1.3,.8))/.7; }
void main(){ vec2 q=vQ.xy,g=vQ.zw; float k=floor(vK.x+.5),sd=floor(vK.y+.5),ex=vK.w,r=length(q),l=distance(uCam,vP),near=1.-smoothstep(10.,45.,l),a=0.,hot=0.,t=atan(q.x,q.y)/6.2831853+.5; vec4 n1=nz(vP*1.6),n2=nz(vP*8.); vec3 c=vec3(.012,.009,.009),d=normalize(vP);
  if(k<.5){ // гарь языками вокруг огня; ex — костная пыль
    float m=9.+floor(hs(sd)*5.),x=t*m,i=floor(x),f=x-i; f=f*f*(3.-2.*f); float b=mix(hs(mod(i,m)+sd),hs(mod(i+1.,m)+sd),f); b=.36+.46*b*b+n1.w*.13; a=1.-smoothstep(b*.25,b,r);
    if(ex>.5){ c=vec3(.19,.15,.12)*(1.+n2.w*.5*near); a*=.62*smoothstep(-.5,.4,n2.w+.5*(1.-r)); } else { a*=.93; hot=smoothstep(.3,.7,n2.w)*(1.-smoothstep(.1,.5,r))*(.4+.15*sin(uTime*2.+n1.w*20.)); } }
  else if(k<1.5){ // трещины от середины: ветвятся и тоньшают до волоска; ex — где они начинаются
    float n=6.+floor(hs(sd+3.)*3.),i0=floor(t*n); for(int j=-1;j<2;j++){ float id=mod(i0+float(j),n),h=hs(id+sd*1.7),h2=hs(id*3.1+sd),an=((i0+float(j)+.5+(h-.5)*.6)/n-.5)*6.2831853; vec2 e=vec2(sin(an),cos(an)); float u=dot(q,e),v=q.x*e.y-q.y*e.x+.05*sin(u*11.+h*30.)+.022*sin(u*29.+h2*40.),len=.6+.4*h2; if(u<0.) continue;
      for(int b=0;b<2;b++){ if(b==1){ float u1=len*(.32+.25*h),s=h2>.5?1.:-1.,be=.5+.4*h; vec2 z=vec2(u-u1,v); u=z.x*cos(be)+z.y*sin(be)*s; v=z.y*cos(be)-z.x*sin(be)*s+.03*sin(u*17.+h*9.); len*=.42; } if(u<0.||u>len) continue; float y=1.-u/len,w=(b==0?.034:.022)*(.7+.6*h)*pow(y,.7),wm=max(w,l*.0021/vS.x),k1=w/wm,o=abs(v)/wm; /* волосок тоньше точки экрана не рвётся на штрихи, а бледнеет */ a=max(a,(1.-smoothstep(1.,3.4,o))*.85*min(1.,y*3.)*k1); hot=max(hot,(1.-smoothstep(.3,1.,o))*(.35+.65*y)*k1*(.82+.18*sin(uTime*1.1-u*9.+h*6.))); } }
    float o=smoothstep(ex,ex+.03,r); a*=o; hot*=o; }
  else if(k<2.5){ // борозды от когтей
    for(int j=0;j<4;j++){ float z=float(j)-1.5,h=hs(z+sd),len=.98-.2*abs(z)-.2*h,y=q.y/len,w=.12*(1.-y*y); if(w<=0.) continue; float o=abs(q.x-z*.45-.25*q.y*q.y*(hs(sd+9.)-.5)-.03*sin(q.y*8.+h*9.))/w,lip=smoothstep(.8,1.1,o)*(1.-smoothstep(1.2,2.,o)),cut=1.-smoothstep(.5,1.,o); c=mix(c,vec3(.17,.1,.075),lip); a=max(a,max(cut*.95,lip*.6)); hot=max(hot,(1.-smoothstep(.05,.45,o))*.55*(1.-y*y)*step(.35,h)); } }
  else if(k<3.5){ // серная корка
    float b=.58+.26*n1.w+.1*n2.w,z=n2.w*.5+.5; a=(1.-smoothstep(b-.3,b,r))*(.45+.5*smoothstep(.2,.6,z)); c=mix(vec3(.25,.13,.01),vec3(.62,.45,.05),z)*(.8+.5*smoothstep(b-.5,b-.1,r)); }
  else if(k<4.5){ // чешуя: к краю чешуек всё меньше, ровной границы нет
    vec2 p=g/vec2(1.3,.8); float rw=floor(p.y),h,h1,z=r+n1.w*.12,o=scale(p,rw+1.,sd,z,h),o1=scale(p,rw,sd,z,h1); bool up=o<1.; if(up||o1<1.35){ float e=up?o:o1,v=up?h:h1; c=vec3(.052,.034,.032)*(.6+.9*v)*(1.+n2.w*.2*near)*(up?1.:.62+.38*smoothstep(1.,1.3,o)); c+=vec3(.085,.05,.038)*smoothstep(.72,.95,e)*(up?1.:0.); a=.96; if(!up&&o<8.) hot=(1.-smoothstep(1.,1.12,o))*step(.45,h)*(.5+.4*sin(uTime*.7+h*40.))*(1.-smoothstep(.5,.95,r)); } }
  else if(k<5.5){ // след взрыва: воронка и тонкие лучи
    float x=t*17.,i=floor(x),h=hs(mod(i,17.)+sd),len=.35+.65*h*h,o=abs(x-i-.5)*2.; a=max(1.-smoothstep(.2,.42,r+n1.w*.1),(1.-smoothstep(.1,.9,o+r/len*.5))*(1.-smoothstep(len*.4,len,r)))*.92; hot=exp(-pow((r-.17-n1.w*.04)/.05,2.))*.75*(.6+.4*n2.w); }
  else if(k<6.5){ // желоб с расплавом: от горна к наковальне
    float y=q.y,e=1.-y*y,v=g.x+(.3*sin(y*3.6+sd)+.09*sin(y*11.+sd*3.))*e*(1.+ex),w=(.2+ex*(.55+.35*smoothstep(.55,1.,y)))*(1.+.35*n1.w)*smoothstep(1.,.85,ex>0.?-y:abs(y))+.0001,o=abs(v)/w; /* ex — насколько это уже река: у жерла она сужена, в озеро впадает раструбом */ c=mix(c,vec3(.115,.08,.068),smoothstep(.95,1.4,o)*(1.-smoothstep(1.7,2.4,o))); a=1.-smoothstep(ex>0.?1.35:1.9,ex>0.?1.8:2.6,o); hot=(1.-smoothstep(.3,1.05,o))*(.8+.2*sin(g.y*2.6-uTime*2.4+sd));
    if(ex>0.){ float f=nz(vec3(v*1.7,g.y*.5-uTime*.5,sd)).w,s=nz(vec3(v*4.,g.y*1.1-uTime*.8,sd+5.)).x; hot*=1.25+1.5*f; hot=mix(hot,.12,smoothstep(.12,.3,s+f*.6)*smoothstep(.1,.6,o)*.8); } } // по реке плывёт остывшая корка
  else if(k<7.5){ // лужа: чёрная под клетками, ex — выплеснутое варево
    float w=t*6.2831853,b=.55+.15*sin(w*3.+sd)+.1*sin(w*5.+sd*2.3)+n1.w*.1,f=pow(1.-max(dot(normalize(uCam-vP),d),0.),3.); a=(1.-smoothstep(b-.07,b,r))*.94; c=(ex>.5?vec3(.2,.016,.004):vec3(.02,.009,.012))+uSky*f*.5; hot=ex>.5?.4*smoothstep(b-.4,b-.12,r)*a*(.7+.3*sin(uTime*1.7+w*2.)):0.; }
  else if(k<8.5){ // ряды, процарапанные копьями: у каждого своя длина
    float z=.66,y=(g.y+.2*sin(g.x*.55+sd)+.07*n1.w)/z,i=floor(y),R=length(g)/max(r,.001),hl=sqrt(max(0.,R*R-i*i*z*z))*(.55+.45*hs(i+sd)),w=.2*smoothstep(0.,2.4,hl-abs(g.x+(hs(i*2.+sd)-.5)*3.))+.0001,o=abs(fract(y)-.5)/w,lip=smoothstep(.8,1.1,o)*(1.-smoothstep(1.2,2.2,o)); c=mix(c,vec3(.15,.095,.075),lip); a=max(1.-smoothstep(.5,1.,o),lip*.55)*step(.004,w); hot=(1.-smoothstep(.1,.5,o))*smoothstep(.15,.6,n1.w)*.6*step(.05,w); }
  else if(k>9.5&&k<10.5){ // цепочка следов лап: подушка, четыре пальца, когти. ex — как круто псы заворачивали
    float x=g.x-ex*g.y*g.y,s=x>0.?1.:0.,u=g.y/.34+.5*s+hs(sd),i=floor(u),h=hs(i+s*31.+sd); vec2 p=(vec2(abs(x)-.1-.05*h,(fract(u)-.5)*.34+.07*(h-.5)))/.072; float o=length(vec2(p.x,p.y*1.2+.55))-.62,z=9.;
    for(int j=0;j<4;j++){ float w=(float(j)-1.5)*.5; vec2 e=vec2(sin(w),cos(w)); o=min(o,length((p-e*1.02)*vec2(1.35,1.))-.27); z=min(z,length(p-e*1.55)-.1); } o=min(o,z);
    float cut=1.-smoothstep(-.06,.09,o),lip=smoothstep(.02,.12,o)*(1.-smoothstep(.16,.4,o)); c=mix(c,vec3(.17,.11,.08),lip); a=max(cut*.92,lip*.4)*step(.14,h)*(1.-smoothstep(.72,1.,abs(q.y)))*(1.-smoothstep(16.,34.,l)); }
  else if(k>10.5){ // двор, изрытый псами: рыхлая земля, комья и мелкие царапины. Края нет: к нему земля просто реже
    float b=.72+.26*n1.w,z=n2.w*.5+.5; a=(1.-smoothstep(b-.5,b,r))*(.4+.45*smoothstep(.15,.75,z+.35*(b-r))); c=mix(vec3(.032,.02,.016),vec3(.105,.064,.045),z);
    vec2 u=g*3.1,i=floor(u),f=fract(u)-.5; float h=hs(i.x*1.3+i.y*7.1+sd),h2=hs(h*91.+i.x),h3=hs(h2*53.+i.y),w=.07+.2*h3*h3; f-=vec2(h-.5,h2-.5)*(1.-2.*w); float o=length(f*mat2(1.,h3-.5,.5-h,1.3))/w+.45*nz(vP*4.).w; if(h2>.7&&o<1.&&near>0.){ c=mix(c,mix(vec3(.05,.03,.022),vec3(.2,.13,.095),smoothstep(-1.,1.,dot(f,vec2(.6,.8))/w+n2.w*.5)),near); a=max(a,near*a*1.6*(1.-smoothstep(.75,1.,o))); }
    u=g/1.15+7.3; i=floor(u); f=(fract(u)-.5)*1.15; h=hs(i.x*3.7+i.y*1.9+sd*1.3); if(h>.4){ float an=h*37.; f=vec2(f.x*cos(an)-f.y*sin(an),f.x*sin(an)+f.y*cos(an)); float y=f.y/.26,v=f.x/.07+.6*y*y*(h-.7),t1=clamp(floor(v+.5),-1.,1.),n=.2*(1.-y*y)*(1.-.25*abs(t1)),e=abs(v-t1)/max(n,.001); if(n>0.){ c=mix(c,vec3(.19,.12,.085),smoothstep(.8,1.1,e)*(1.-smoothstep(1.3,2.2,e))*near); c=mix(c,vec3(.01),(1.-smoothstep(.5,1.,e))*near); a=max(a,(1.-smoothstep(.5,1.,e))*.9*near*smoothstep(.95,.7,r)); } } }
  else { // земля под огненными шарами: полоса копоти и упавшие капли, к цели (q.y=1) всё гуще
    float u=q.y*.5+.5,st=nz(vec3(g.x*5.,g.y*.4,sd)).w,e=abs(q.x)+n1.w*.34+st*.22,b=.34+.3*u; a=(1.-smoothstep(b-.1,b+.36,e))*(.3+.62*smoothstep(-.3,.35,st+n2.w*.5+u*.45))*smoothstep(0.,.16,u)*(1.-smoothstep(.9,1.,u)); c=mix(c,vec3(.075,.034,.02),smoothstep(.05,.5,n2.w+st*.4)*.7);
    vec2 p=g*2.7,i=floor(p),f=fract(p)-.5; float h=hs(i.x*3.1+i.y*5.7+sd),h2=hs(h*71.+i.x),h3=hs(h2*37.+i.y); f-=(vec2(h2,h3)-.5)*.6; float o=length(f)/(.08+.22*h3*h3)+n2.w*.35; if(h<.1+.5*u&&abs(q.x)<.82&&u<.97){ a=max(a,(1.-smoothstep(.8,1.25,o))*.95); hot=(1.-smoothstep(.2,.8,o))*(.3+.6*h2)*(.7+.3*sin(uTime*(1.+h2)+h*40.)); } }
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); c=c*(vec3(1.3,1.2,1.05)*dif*day+amb)+mix(vec3(.8,.045,.003),vec3(1.5,.4,.035),hot)*hot*1.15; a=max(a,min(1.,hot*2.))*vK.z; float sh=k>5.5&&k<6.5?.4:0.; a*=smoothstep(uSeaR-sh-.02,uSeaR-sh+.12,length(vP)); /* по лаве ничего не рисуем, только река вливается в неё */ if(a<.012) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Земля четырёх светочей. По четыре рисунка на орден, вид = орден * 4 + номер. Ровного края нет ни у одного: плиты, столбы и пятна к краю просто редеют
  S.turf = [SOIL, COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ,vK; varying vec2 vS; uniform vec3 uCam,uSun,uSky,uCol; uniform float uAtm,uTime;
#define FINE if(l<30.){ n2=nz(vP*8.)*(1.-smoothstep(17.,30.,l)); z=n2.w*.5+.5; } // мелкий шум — только там, где пятно и правда есть
` + HASH + `// ячейки: x — расстояние до шва, y — номер, z — до середины; m — где середина
vec3 cell(vec2 p,float sd,out vec2 m){ vec2 i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)),c=i+o; float h=hs(c.x*1.3+c.y*7.7+sd); vec2 e=o+.5+.34*(vec2(h,hs(h*71.+c.x))*2.-1.)-f; float l=dot(e,e); if(l<a){ b=a; a=l; id=h; m=p+e; } else if(l<b) b=l; } return vec3(sqrt(b)-sqrt(a),id,sqrt(a)); }
// ломаная: случайные высоты, соединённые прямыми
float zig(float u,float s){ float i=floor(u); return mix(hs(i+s),hs(i+1.+s),u-i)-.5; }
void main(){ vec2 q=vQ.xy,g=vQ.zw,m; float k=floor(vK.x+.5),sd=floor(vK.y+.5),ex=vK.w,r=length(q),l=distance(uCam,vP),near=1.-smoothstep(14.,55.,l),a=0.,hot=0.,t=atan(q.x,q.y)/6.2831853+.5,mn=min(vS.x,vS.y); if(r>1.&&abs(k-2.)>.5&&abs(k-14.)>.5||abs(k-8.)<.5&&r<ex) discard; vec4 n1=nz(vP*1.6),n2=vec4(0.); vec3 c=vec3(.01),d=normalize(vP),eye=normalize(uCam-vP); float gl=pow(1.-max(dot(eye,d),0.),3.),z=n2.w*.5+.5,b=.7+.26*n1.w,soft=1.-smoothstep(b-.5,b,r);
  if(k<3.5){ // --- Веридан: белый камень, мох, листья и стекло из света
    if(k<.5){ // плиты, вросшие в мох. ex — свет в швах
      vec3 v=cell(g/1.05,sd,m); float rc=length(m*1.05/vS)+.16*(v.y-.5),on=step(smoothstep(.3,1.-.62/mn,rc),hs(v.y*57.+sd)); if(on<.5) discard; FINE float s=smoothstep(.05,.13,v.x+.02*n2.w); c=vec3(.31,.37,.32)*(.62+.6*v.y)*(1.+n2.w*.22*near)*(1.+.3*(1.-smoothstep(.13,.24,v.x))); c=mix(c,vec3(.035,.1,.045),smoothstep(.1,.7,n1.w+rc-.35)*.8); a=on*s*.96; hot=ex*on*(1.-smoothstep(0.,.07,v.x))*(1.-smoothstep(.1,.75,rc))*(.45+.3*sin(uTime*1.3-length(m)*1.2)); }
    else if(k<1.5){ // мох, в нём светятся споры
      FINE a=soft*(.42+.45*z); c=mix(vec3(.012,.045,.02),vec3(.05,.16,.06),z); vec2 u=g*3.4,i=floor(u),f=fract(u)-.5; float h=hs(i.x*3.1+i.y*5.3+sd),h2=hs(h*61.); f-=vec2(h-.5,h2-.5)*.7; hot=step(.5,hs(h2*37.))*exp(-dot(f,f)*90.)*(.35+.65*pow(.5+.5*sin(uTime*(.4+h)+h2*40.),2.))*smoothstep(.1,.6,soft)*1.3*near; }
    else if(k<2.5){ // лист: черешок у q.y=-1, острие у q.y=1. По жилкам от светоча бежит свет
      float y=q.y*.5+.5,x=abs(q.x),w=2.55*pow(max(y,0.),.6)*pow(max(1.-y,0.),.85)*(1.+.07*sin(y*46.+sd))+.0001,o=x/w,W=w*vS.x; if(y<=0.||y>=1.||o>1.06) discard; FINE float s=y-x*vS.x/vS.y*.42+.1*x*x,e=abs(fract(s*8.+.25*step(0.,q.x))-.5)*vS.y*.25,rib=x*vS.x/(.022+.05*(1.-y)),in1=1.-smoothstep(.94,1.,o);
      a=in1*(.5+.25*z); c=mix(vec3(.01,.05,.022),vec3(.03,.13,.05),z)*(1.-.35*smoothstep(.02,.12,e)); float run=.35+.65*pow(.5+.5*sin(y*9.-uTime*1.1+sd),3.); hot=max(1.-smoothstep(.5,1.,rib),max((1.-smoothstep(.012,.034,e))*(1.-.6*o)*in1,(1.-smoothstep(.015,.05,abs(o-.95)*W))*.75*step(o,1.05)))*run*smoothstep(0.,.05,y); }
    else if(ex<.5){ // брызги застывшего света: осколки зелёного стекла вокруг удара
      float x=t*15.,i=floor(x),h=hs(mod(i,15.)+sd),len=.3+.7*h*h,o=abs(x-i-.5)*2.,s=1.-r/len; float f=smoothstep(0.,.1,s-o*.92); c=vec3(.015,.11,.045)*(.5+1.2*h)*(1.+.5*sign(x-i-.5))+uSky*gl*.6; a=max(f*.88,(1.-smoothstep(.1,.24,r))*.9); hot=f*(1.-smoothstep(0.,.12,s-o*.92))*.4+(1.-smoothstep(0.,.2,r))*.35*(.7+.3*sin(uTime*1.6+sd)); }
    else { // отпечатки колец: каждое вспыхивает и гаснет в свой черёд
      vec2 u=g/1.05,i=floor(u),f=(fract(u)-.5)*1.05; float h=hs(i.x*2.3+i.y*9.1+sd),h2=hs(h*83.),R=.13+.2*h2; f-=vec2(h-.5,hs(h2*29.)-.5)*(1.05-2.*R); float rc=length((i+.5)*1.05/vS),e=abs(length(f)-R),on=step(rc+.35*h2,.95); a=on*(1.-smoothstep(.03,.06,e))*.7*near; c=vec3(.012,.04,.02); hot=on*(1.-smoothstep(.008,.026,e))*(.12+.88*pow(.5+.5*sin(uTime*.55+h*50.),4.))*mix(.5,1.,near); }
  } else if(k<7.5){ // --- Кхарат: базальтовые столбы, золото в трещинах, глаза в тени, следы молний
    if(k<4.5){ vec2 S=vec2(1.,1.7320508),p=g/.82; vec4 h4=vec4(floor(p/S)+.5,floor(p/S-.5)+.5),o4=vec4(p-h4.xy*S,p-(h4.zw+.5)*S); bool u=dot(o4.xy,o4.xy)<dot(o4.zw,o4.zw); vec2 e=u?o4.xy:o4.zw; m=p-e; vec2 ci=u?h4.xy:h4.zw+.5; float h=hs(ci.x*3.1+ci.y*7.7+sd),h2=hs(h*47.),rc=length(m*.82/vS)+.2*(h-.5),on=step(smoothstep(.28,1.-.5/mn,rc),h2),w=max(dot(abs(e),S*.5),abs(e.x)),an=h*44.;
      if(on<.5) discard; FINE c=vec3(.062,.053,.043)*(.45+1.5*h)*(1.+n2.w*.25*near)*(1.+1.1*dot(e,vec2(cos(an),sin(an)))); c=mix(c,vec3(.17,.13,.07),smoothstep(.4,.44,w)*(1.-smoothstep(.45,.47,w))*.6*near); c*=1.-.8*smoothstep(.46,.49,w); a=on*.97; hot=on*(ex*smoothstep(.465,.495,w)*(1.-smoothstep(.1,.7,rc))*(.4+.25*sin(uTime*2.+h*30.))+step(.965,h)*.16*(.6+.4*sin(uTime*.9+h2*30.))*smoothstep(.42,.36,w)); }
    else if(k<5.5){ // трещины, залитые золотом
      vec2 p=g/1.7+.35*vec2(n1.x,n1.z); vec3 v=cell(p,sd,m); float w=.055*smoothstep(1.,.25,r+.15*n1.w)*smoothstep(-.55,.1,nz(vP*.7+sd).w+.45*(1.-r)),o=v.x/(w+.0001); if(o>2.||w<.006) discard; FINE c=mix(vec3(.012,.01,.008),vec3(.72,.42,.05)*(.75+.5*z)+vec3(.9,.7,.3)*pow(max(dot(reflect(-uSun,normalize(d+.35*(n2.xyz))),eye),0.),14.),1.-smoothstep(.75,1.,o)); a=(1.-smoothstep(1.3,2.,o))*step(.006,w); hot=(1.-smoothstep(.2,.9,o))*.16*step(.006,w)*(.6+.4*sin(uTime*.8+v.y*20.)); }
    else if(k<6.5){ // тень, из которой кто-то смотрит
      a=soft*.93; c=vec3(.006,.005,.004); vec2 u=g/1.25,i=floor(u),f=(fract(u)-.5)*1.25; float h=hs(i.x*4.3+i.y*2.9+sd),h2=hs(h*67.); f-=vec2(h-.5,h2-.5)*.55; float an=(h-.5)*1.1; f=vec2(f.x*cos(an)-f.y*sin(an),f.x*sin(an)+f.y*cos(an)); float op=smoothstep(.05,.3,sin(uTime*(.25+.3*h)+h2*50.)+.25)*step(.04,abs(fract(uTime*.13+h*7.)-.5)); vec2 e=vec2(abs(f.x)-.115,f.y); e.y-=e.x*.4; float v=e.x/.085,o=abs(e.y)/(.05*op*max(1.-v*v,0.)+.0005); hot=step(.42,h2)*step(length((i+.5)*1.25/vS),.5)*step(abs(v),1.)*(1.-smoothstep(.6,1.,o))*smoothstep(.006,.016,abs(e.x)+.004)*1.25*smoothstep(.02,.2,op); }
    else { // след молнии: оплавленные зигзаги, по ним ещё бегут искры
      float n=5.+floor(hs(sd+3.)*3.),i0=floor(t*n); for(int j=-1;j<2;j++){ float id=mod(i0+float(j),n),h=hs(id*1.7+sd),h2=hs(id*3.9+sd),an=((i0+float(j)+.5+(h-.5)*.7)/n-.5)*6.2831853; vec2 e=vec2(sin(an),cos(an)); float u=dot(q,e),v=q.x*e.y-q.y*e.x,len=.55+.45*h2; if(u<0.) continue; v+=.2*zig(u*7.,h*90.)*smoothstep(0.,.15,u);
        for(int s=0;s<2;s++){ if(s==1){ float u1=len*(.3+.3*h),be=h2>.5?.75:-.75; vec2 y=vec2(u-u1,v); u=y.x*cos(be)+y.y*sin(be); v=y.y*cos(be)-y.x*sin(be)+.13*zig(u*11.,h2*70.); len*=.45; } if(u<0.||u>len) continue; float y=1.-u/len,w=(s==0?.026:.017)*(.4+.6*y),o=abs(v)/w; a=max(a,(1.-smoothstep(1.,4.,o))*.9*min(1.,y*4.)); hot=max(hot,(1.-smoothstep(.3,1.,o))*(.18+.4*y+1.1*step(.86,hs(floor(uTime*7.)*.37+id+sd))*step(abs(y-fract(uTime*1.7+h)),.25))); } } if(a<.01) discard; FINE c=mix(vec3(.012,.01,.008),vec3(.12,.1,.07),z*.4); }
  } else if(k<11.5){ // --- Гематр: сосуды, прожжённые ямы, иглы кристаллов, разводы глины
    if(k<8.5){ FINE float f=n1.w*.62+.38*nz(vP*.55).w+.1*n2.w,w=.075*smoothstep(1.,.35,r)*smoothstep(ex,ex+.05,r)+.0001,o=abs(f)/w,R=length(g),bt=pow(.5+.5*sin(uTime*2.6-R*.75),5.); c=mix(vec3(.05,.007,.006),vec3(.3,.02,.016),1.-smoothstep(.2,1.,o)); c+=vec3(.25,.12,.1)*pow(max(1.-abs(o-.35)*3.,0.),2.)*.4; a=(1.-smoothstep(1.,1.6,o))*step(.004,w)*.95; hot=(1.-smoothstep(.1,.75,o))*(.1+.75*bt)*step(.004,w); }
    else if(k<9.5){ // ямы, прожжённые плевками: края ещё плавятся
      FINE for(int j=0;j<2;j++){ float s=j==0?1.5:.72; vec2 u=g/s+float(j)*3.3,i=floor(u),f=(fract(u)-.5)*s; float h=hs(i.x*5.1+i.y*1.7+sd+float(j)),h2=hs(h*59.),R=s*(.1+.2*h2); f-=vec2(h-.5,hs(h2*31.)-.5)*(s-2.2*R); float rc=length((i+.5-float(j)*3.3)*s/vS),o=length(f)/R+.3*n1.w+.14*n2.w; if(rc+.4*h>1.-.45/mn||o>1.9) continue; a=max(a,(1.-smoothstep(.95,1.8,o))*.9); c=mix(vec3(.06,.018,.014),vec3(.005,.002,.002),1.-smoothstep(.6,.95,o)); c=mix(c,vec3(.12,.036,.027),smoothstep(.95,1.1,o)*(1.-smoothstep(1.1,1.4,o))); hot=max(hot,exp(-pow((o-.86)/.1,2.))*(.35+.55*pow(.5+.5*sin(uTime*(.6+h)+h2*30.),2.))+(1.-smoothstep(.1,.5,o))*.18*(.5+.5*sin(uTime*2.+h*40.))); } }
    else if(k<10.5){ // корка из игл: растут пучками
      vec3 v=cell(g/1.1,sd,m); vec2 e=g/1.1-m; float rc=length(m*1.1/vS),x=(atan(e.x,e.y)/6.2831853+.5)*13.,i=floor(x),h=hs(mod(i,13.)+v.y*40.),o=abs(x-i-.5)*2.,len=(.35+.5*h)*(1.05-.6*rc),s=1.-v.z/len,f=smoothstep(0.,.14,s-o); c=mix(vec3(.09,.006,.008),vec3(.42,.03,.03),h*h)*(1.+.55*sign(x-i-.5))+uSky*gl*.35; a=f*.95*step(rc+.3*v.y,1.08-.7/mn); hot=a*(1.-smoothstep(0.,.3,s-o))*.12+a*step(.9,h)*.3*(.6+.4*sin(uTime*1.5+h*50.)); }
    else { // глина, перемешанная копытами: разводы, как на мраморе
      FINE float w=n1.w*1.5+nz(vP*.6).w*1.6+n2.w*.12+(g.x*.3+g.y*.12),s=sin(w*6.),x=smoothstep(-.7,.8,s); c=mix(vec3(.05,.009,.008),vec3(.24,.05,.036),x)*(1.+n2.w*.25*near); c=mix(c,vec3(.42,.23,.17),smoothstep(.93,.995,sin(w*6.+.9))*.4); a=soft*.9; }
  } else { // --- Нихель: пепел, щупальца тьмы, следы рук, счёт мёртвых
    if(k<12.5){ // рябь пепла: ветер гонит её от светоча
      FINE float y=(g.y+.5*sin(g.x*.45+sd)+.5*n1.w+.06*n2.w)/.5,f=fract(y),p=smoothstep(0.,.72,f)*(1.-smoothstep(.72,1.,f)); c=mix(vec3(.022,.022,.028),vec3(.2,.2,.22),p)*(1.+n2.w*.2*near); a=soft*mix(.72,.86-.5*p,near); }
    else if(k<13.5){ // тьма, что расползается от корня и закручивается
      float an=1.15*r*r*(ex>.5?-1.:1.)+.05*sin(uTime*.25+r*5.); vec2 p=vec2(q.x*cos(an)-q.y*sin(an),q.x*sin(an)+q.y*cos(an)); float T=atan(p.x,p.y)/6.2831853+.5,n=11.,i0=floor(T*n),best=9.; for(int j=-1;j<2;j++){ float id=mod(i0+float(j),n),h=hs(id+sd),a0=((i0+float(j)+.5+(h-.5)*.55)/n-.5)*6.2831853; vec2 e=vec2(sin(a0),cos(a0)); float u=dot(p,e),v=p.x*e.y-p.y*e.x+.055*sin(u*9.+h*30.-uTime*.35)*u,len=.55+.45*hs(h*77.); if(u<0.) continue; float w=.17*pow(max(1.-u/len,0.),.75)*(1.-.35*u)+.0001; best=min(best,abs(v)/w); } best=min(best,r/.3); c=vec3(.004,.004,.007); a=(1.-smoothstep(.9,1.15,best))*.97; hot=(1.-smoothstep(.02,.16,abs(best-.98)))*.22*(1.-smoothstep(.5,1.,r)); }
    else if(k<14.5){ // тот, кто вылез, полз на руках: ладони по бокам, между ними борозды от ног
      float x=g.x+.09*sin(g.y*1.9+sd); if(abs(x)>.5||l>44.) discard; FINE float s=x>0.?1.:0.,u=g.y/.62+.5*s+hs(sd),i=floor(u),h=hs(i+s*31.+sd); vec2 p=vec2(abs(x)-.2-.05*h,(fract(u)-.5)*.62)/.115; p.x+=p.y*.25*(h-.3); float o=length(vec2(p.x,p.y*.85+.35))-.62; for(int j=0;j<4;j++){ float an=(float(j)-1.5)*.34+.1*(h-.5); vec2 e=vec2(sin(an),cos(an)); float v=clamp(dot(p,e),.3,1.55-.16*abs(float(j)-1.3)); o=min(o,length(p-e*v)-.12-.05*step(1.1,v)); } { vec2 e=vec2(-.86,.3); float v=clamp(dot(p,e),.3,1.05); o=min(o,length(p-e*v)-.13); }
      float cut=1.-smoothstep(-.05,.1,o),dr=max(1.-smoothstep(.022,.05,abs(x-.055)),1.-smoothstep(.018,.045,abs(x+.06)))*smoothstep(-.6,.2,n2.w+.4),end=(1.-smoothstep(.7,1.,abs(q.y))); c=mix(vec3(.05,.05,.06),vec3(.012,.012,.017),cut); a=max(cut*.9,dr*.6)*end*(1.-smoothstep(22.,44.,l)); }
    else { // зарубки: по пять, последняя наискось. Кто-то ведёт счёт
      if(l>52.) discard; FINE vec2 S=vec2(.78,.62),u=g/S,i=floor(u),f=(fract(u)-.5)*S; float h=hs(i.x*6.1+i.y*2.7+sd),h2=hs(h*43.),rc=length((i+.5)*S/vS),cnt=floor(h2*7.)+1.; f+=vec2(h-.5,h2-.5)*.1; float an=(h-.5)*.5; f=vec2(f.x*cos(an)-f.y*sin(an),f.x*sin(an)+f.y*cos(an)); float j=clamp(floor(f.x/.095+2.),0.,3.),x=f.x-(j-1.5)*.095-.018*sin(f.y*9.+h*40.+j*3.),len=.17+.03*hs(h+j),o=j<cnt?max(abs(x)/.02,abs(f.y)/len):9.; if(cnt>4.) o=min(o,max(abs(f.y-f.x*.75+.012*sin(f.x*14.))/.022,abs(f.x)/.24)); o+=.25*n2.w; a=step(rc+.45*hs(h*13.),1.02-.35/mn)*(1.-smoothstep(.75,1.15,o))*.9*(1.-smoothstep(26.,52.,l)); c=vec3(.014,.014,.019); }
  }
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); hot*=1.25-.35*day; c=c*(vec3(1.3,1.2,1.05)*dif*day+amb)+(uCol+.25*hot)*hot; a=max(a,min(1.,hot*1.6))*vK.z; if(a<.012) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Земля Безмолвия: что осталось после войны. Рисунки свои, ни один не взят у других планет. Ровного края нет: плиты и пятна к краю редеют
  // 0 улицы, 1 бетонные плиты, 2 стекло, 3 лучи от взрыва, 4 сухая грязь, 5 гусеницы, 6 светящаяся лужа, 7 щебень, 8 пепел, 9 тени людей, 10 лишайник, 11 потёки, 12 следы мутантов, 13 борозда
  // Дороги особых планет: одно полотно через развилки, мосты и причалы (сетки — js/paving.js). aP — направление, aH — высота настила или насыпи, 0 — по рельефу
  // aC: поперёк, вдоль, сила (у концов сходит на нет), полуширина. aE: сколько до общей кромки, сколько за порогом развилки (меньше нуля — устье), 0 земля … 1 настил, 2 откос насыпи, меньше нуля — место чужой ветки
  // uKind: 0 Веридан, 1 Кхарат, 2 Гематр, 3 Нихель, 4 Ад, 5 Безмолвие, 6 рельсы Безмолвия
  S.lane = [COMMON + `attribute vec3 aP; attribute vec4 aC,aE; attribute float aH;` + DRAPE + `uniform vec3 uCam; varying vec3 vP; varying vec4 vQ,vE;
void main(){ vec3 d=normalize(aP); float g=max(land(d),uSeaR>0.?uSeaR+.03:0.),k=aH>0.?clamp(aE.z,0.,1.):0.; vP=d*(max(g,aH-.03*k)+.05); float l=distance(uCam,vP); vQ=aC; vE=aE; gl_Position=uVP*vec4(vP+d*l*.0016*(1.-k)+normalize(uCam-vP)*(.03+l*mix(.012,.0035,k)),1); }`,
  COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ,vE; uniform vec3 uCam,uSun,uSky,uCol; uniform float uAtm,uTime,uKind;
` + HASH + `float h2(vec2 p){ return floor(fract(sin(dot(floor(p+.5),vec2(41.37,289.13)))*7583.217)*8192.)/8192.; }
vec3 vor(vec2 p){ vec2 i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)); float h=h2(i+o),k=fract(h*57.31); vec2 d=o+vec2(h,k)*.8+.1-f; float e=dot(d,d); if(e<a){ b=a; a=e; id=fract(h*91.7); } else if(e<b) b=e; } return vec3(sqrt(b)-sqrt(a),id,sqrt(a)); }
vec4 hex(vec2 p){ vec2 r=vec2(1.,1.732),h=r*.5,a=mod(p,r)-h,b=mod(p-h,r)-h,g=dot(a,a)<dot(b,b)?a:b,i=abs(g); return vec4(.5-max(i.x,dot(i,vec2(.5,.866))),p-g,0.); } // до края, номер
void main(){ if(vE.w<0.) discard; float x=vQ.x,y=vQ.y,w=vQ.w,ax=abs(x),e=vE.x,t=vE.y,kd=vE.z,l=distance(uCam,vP),near=1.-smoothstep(16.,60.,l),px=l*.0011,a=1.,hot=0.,mo=step(t,0.); vec3 d=normalize(vP),c,gl=uCol; vec4 n1=nz(vP*1.1),n2=near>0.?nz(vP*7.)*near:vec4(0.); float z=n2.w*.5+.5;
  // px — размер точки экрана: тоньше неё линии не рисуем, иначе вдали они рвутся в пунктир
  if(kd>1.5){ // откос насыпи: камень под цвет дороги, к земле сходит на нет
    vec3 v=vor(vec2(x*w*1.7,y)*2.3+n2.xy*.1); vec3 b=uKind<.5?vec3(.19,.23,.2):uKind<1.5?vec3(.07,.058,.045):uKind<2.5?vec3(.17,.085,.06):uKind<3.5?vec3(.075,.076,.088):uKind<4.5?vec3(.04,.031,.028):uKind>6.5?vec3(.16,.14,.1):vec3(.095,.09,.07); c=b*(.6+.7*v.y)*(.75+.5*z)*mix(1.,.45+.55*smoothstep(.02,.16,v.x),near); a=1.-smoothstep(.55,1.,x+n1.w*.25); }
  else if(uKind<.5){ // белые плиты вразбежку, под ними свет; по кромке он бежит к городу. Порог развилки — тёмный ряд со светлой жилой
    vec2 u=vec2(x/.8,y/1.25); u.y+=.5*mod(floor(u.x),2.); vec2 i=floor(u),f=abs(fract(u)-.5); float h=h2(i),s=min((.5-f.x)*.8,(.5-f.y)*1.25),sl=t>0.&&t<.36?1.:0.,q=.045+px; c=vec3(.33,.4,.35)*(.8+.34*h)*(.9+.2*z)*(1.+n1.w*.18); c*=mix(1.,.34+.66*smoothstep(.02,.05,s),near); hot=(1.-smoothstep(0.,.035,s))*.3*near*step(.45,fract(h*7.3))*smoothstep(.36,.42,e); float k=1.-smoothstep(q*.35,q,abs(e-.3)),b=max(smoothstep(.24,.2,e),sl),ks=sl*(1.-smoothstep(q*.35,q,abs(t-.18)))*step(.3,e); c=mix(c,vec3(.05,.1,.07),b); hot=max(hot*(1.-b),max(k,ks)*(.62+.6*pow(.5+.5*sin(y*.45-uTime*1.6),8.))*min(1.,.08/q)); a=smoothstep(.0,.07,e+n1.w*.05*(1.-kd)); }
  else if(uKind<1.5){ // шестигранные торцы базальта, золотой зигзаг и кромка. Порог — золотая полоса
    vec4 q=hex(vec2(x,y)*2.0784); float h=h2(q.yz*7.),b=t>0.&&t<.3?1.:0.,wd=.03+px*.6; c=vec3(.062,.052,.042)*(.6+.9*h)*(.8+.45*z); c*=mix(1.,.3+.7*smoothstep(.02,.09,q.x),near); float v=abs(fract((y+ax*.75)/2.5)-.5)*2.5,g=(1.-smoothstep(.045,.045+wd,v))*step(ax,.62)*(1.-b)*step(.12,abs(t-.15))+(1.-smoothstep(.04,.04+wd,abs(e-.22)))+b*(1.-smoothstep(.05,.05+wd,abs(t-.15)))*step(.2,e); c*=1.-.55*b; c=mix(c,vec3(.52,.33,.05)*(.75+.5*z)*(1.+n1.w*.3),min(g,1.)*.92); hot=min(g,1.)*.05; a=smoothstep(.0,.07,e+n1.w*.05*(1.-kd)); }
  else if(uKind<2.5){ // утоптанная глина: колеи от полозьев, следы раздвоенных копыт, осколки костей, по краю кости и красный хрусталь. К мосту из глины проступает настил из костяных плах
    float m=.18*n1.w+.1*n1.x,far=smoothstep(.15,1.3,abs(t)); c=mix(vec3(.16,.07,.05),vec3(.29,.145,.1),smoothstep(-.4,.4,n1.w+n2.w*.35))*(.75+.5*z); c*=1.-.42*far*(1.-mo)*(1.-smoothstep(.04,.13,abs(ax-.4+.05*n1.x))); vec2 u=vec2(x+(x>0.?0.:7.),y)*vec2(1.5,1.25),i=floor(u),f=fract(u)-.5; float h=h2(i+3.); f-=(vec2(h,fract(h*37.))-.5)*.4; f.y*=x>0.?-1.:1.; vec2 q=vec2(abs(f.x)-.1,f.y); float p=length(q*vec2(1.5,.75)+vec2(0.,.03)*q.y); c*=1.-.62*(1.-smoothstep(.085,.115,p))*step(h,.8)*near*step(.35,abs(t)); vec2 s=vec2(x,y)*vec2(3.1,2.3),j=floor(s),g=fract(s)-.5; float b=h2(j+9.); float sh=length(vec2(g.x*cos(b*6.)+g.y*sin(b*6.),(g.y*cos(b*6.)-g.x*sin(b*6.))*3.2)); c=mix(c,vec3(.42,.35,.25)*(.7+.5*z),(1.-smoothstep(.2,.26,sh))*step(mix(.9,.78,mo),b)*near); vec3 v=vor(vec2(x,y)*2.6); float cr=step(.72,v.y)*(1.-smoothstep(.2,.42,v.z))*smoothstep(.5,.2,e)*(1.-kd); c=mix(c,vec3(.3,.012,.012),cr); hot=cr*(.25+.3*fract(v.y*9.)); a=smoothstep(.02,.4,e+m);
    float sd=x>0.?1.:0.,by=y/.5+sd*.5,bh=h2(vec2(floor(by),3.+sd)),an=(bh-.5)*1.3,L=.11+.07*fract(bh*17.); vec2 k=vec2(e-.24-.1*fract(bh*7.),(fract(by)-.5)*.5); k=abs(vec2(k.x*cos(an)+k.y*sin(an),k.y*cos(an)-k.x*sin(an))); float bd=min(length(vec2(k.x,max(k.y-L,0.)))-.032,length(k-vec2(.03,L))-.04),bo=mix((1.-smoothstep(.05,.13,abs(e-.28)))*.42,(1.-smoothstep(-.012,.012,bd))*step(bh,.88),near)*(1.-mo)*(1.-kd); c=mix(c,vec3(.56,.48,.36)*(.7+.5*z),bo); hot*=1.-bo; a=max(a,bo);
    if(kd>0.){ float r=floor(y/.35714),ph=h2(vec2(r,5.)),fy=(fract(y/.35714)-.5)*.35714,ew=e-.02-.09*h2(vec2(r,sign(x)+8.)),bw=.15-.012*ph,sg=min(bw-abs(fy),ew),bn=smoothstep(-.008,.012,sg); vec3 pc=vec3(.5,.43,.32)*(.62+.45*ph)*(.78+.45*z)*(1.-.45*smoothstep(.04,.16,abs(fy)))*(1.-.35*step(.86,h2(vec2(floor(x*7.+ph*9.),r)))*near); pc*=1.-.3*(1.-smoothstep(.0,.03,abs(fy+.03*n1.x)))*near; float up=smoothstep(.0,.16,kd*1.35-.18-.5*ph+.16*n1.w)*bn; c=mix(mix(c,vec3(.03,.012,.01),smoothstep(.75,1.,kd)),pc,up); hot*=1.-up; a=max(a*(1.-smoothstep(.8,1.,kd)),up); if(kd>.97) a=smoothstep(-.02,.02,ew); } }
  else if(uKind<3.5){ // могильные плиты в пепле: каждая со сколом, щели чёрные. В устье ряды продолжаются вбок, у кромки плиты обтёсаны
    float r=floor(y/1.25),o=h2(vec2(r,4.))*.5-.25,sx=x>o?1.:-1.,n=max(0.,floor((ax-w)/.95)+1.),x0=n>0.?w+(n-1.)*.95:sx*o,x1=n>0.?x0+.95:w; vec2 i=vec2(sx*(n+.5)+7.,r),f=vec2(ax*(n>0.?1.:sx*sign(x))-(x0+x1)*.5,fract(y/1.25)*1.25-.625); float h=h2(i+vec2(17.,2.)),hw=(x1-x0)*.5-.06-.1*h*step(n,.5)*(1.-kd),an=(h-.5)*.14*(1.-.6*kd); f=vec2(f.x*cos(an)+f.y*sin(an),f.y*cos(an)-f.x*sin(an)); vec2 g=vec2(hw,.545)-abs(f); float s=min(min(g.x,g.y),(g.x+g.y-.13)*.7)+n2.x*.02; s=min(s,min(e-.05,abs(t)-.045)); vec3 st=vec3(.15,.152,.17)*(.55+.75*h)*(.75+.5*z); st*=1.-.45*(1.-smoothstep(.0,.05,abs(f.y+f.x*(h-.5)*1.4+n1.w*.25-.1)))*step(.55,h); st*=1.-.5*near*step(.7,fract(h*9.))*(max((1.-smoothstep(.025,.045,abs(f.x)))*step(abs(f.y),.3),(1.-smoothstep(.025,.045,abs(f.y-.12)))*step(abs(f.x),.17))); float k=smoothstep(.0,.035,s); c=mix(vec3(.028,.028,.033)*(.8+.5*z),st,k); a=max(k*.97*max(step(h2(i+5.),.93),kd),smoothstep(.0,.35,e+n1.w*.3)*.8); a=max(a,kd)*smoothstep(-.02,.06,e); }
  else if(uKind<4.5){ // железные полосы на шлаке, в щелях жар. Порог — рельс поперёк ветки
    float r=floor(y/.625),h=h2(vec2(r,2.)),f=abs(fract(y/.625)-.5)*.625,s=.3125-f-.035,b=t>0.&&t<.5?1.:0.,in_=e-.1-(.06+.34*h2(vec2(r,sign(x)+3.)))*(1.-b)*(1.-.85*kd); if(b>.5){ h=.35; f=abs(t-.25); s=.19-f; } else s=min(s,abs(t-.25)-.27); vec3 ir=mix(vec3(.05,.045,.047),vec3(.13,.058,.03),smoothstep(-.1,.45,n1.w+n2.w*.5+.3*h-.15))*(.65+.5*h)*(.75+.5*z); ir*=1.+.7*(1.-smoothstep(.0,.025,abs(s-.02)))*near; vec2 rv=b>.5?vec2((fract(x/.55)-.5)*.55,f):vec2(in_-.14,f); ir*=1.+near*(1.6*(1.-smoothstep(.028,.04,length(rv)))-.5*(1.-smoothstep(.04,.06,length(rv)))); float k=smoothstep(-.012,.012,min(s,in_)); c=mix(vec3(.017,.013,.012)*(.7+.8*z),ir,k); hot=(1.-k)*step(0.,in_)*(.35+.4*n1.w+.2*sin(y*.7+uTime*.6))*smoothstep(-.35,.2,n1.x+.25); hot=max(hot,0.)*.8; a=max(k,smoothstep(.0,.42,e+n1.w*.3)*.92); a=max(a,kd*smoothstep(-.02,.04,e)); }
  else if(uKind<5.5){ // шоссе: асфальт колот плитами, двойная осевая, обочина осыпалась. У развилки краевая огибает угол, вдоль сквозной идёт пунктиром, у ветки — стоп-линия
    vec2 pl=floor(vec2(x,y)/vec2(1.3,2.5)); float h=h2(pl); vec2 q=abs(fract(vec2(x,y)/vec2(1.3,2.5))-.5); float wd=.028+px*.5,li=1./(1.+px*8.),sm=min((.5-q.x)*1.3,(.5-q.y)*2.5)+n2.y*.05,o=vor(vec2(x*.9+n2.x*.12,y*.55+n2.y*.12)+7.).x*.55+(1.-smoothstep(-.12,.2,n1.x+n1.w*.4)),fr=vor(vec2(x,y)*2.1+n2.xy*.16).x*.4+(1.-smoothstep(.08,.4,n1.y+n1.w*.3))*.5,pit=smoothstep(.36,.48,n1.z+.12*n2.w); sm=min(sm,abs(t)); c=vec3(.052,.053,.048)*(.72+.5*h)*(.8+.45*z);
    float lx=1.-smoothstep(wd*.7,wd*1.3,abs(ax-.07)),le=1.-smoothstep(wd*.7,wd*1.3,abs(e-.2)),ld=(1.-smoothstep(wd*.7,wd*1.3,abs(ax-w+.2)))*step(.32,e)*step(.5,fract(y/.625)),ls=step(abs(t-.42),.1)*step(.32,e),mk=max(max(lx*step(.95,t)*(1.-mo),le*.8),max(ld*step(8.,t)*.8,ls)); c=mix(c,vec3(.36,.34,.2),mk*li*smoothstep(-.35,.25,n2.w+n1.y)*.7); c*=mix(1.,.35,(1.-smoothstep(.0,.045,sm))*.8*near); c*=mix(1.,.34,(1.-smoothstep(.01,.05,o))*near)*mix(1.,.62,(1.-smoothstep(.01,.06,fr))*near); c=mix(c,vec3(.075,.07,.045)*(.6+.8*z),pit); a=smoothstep(.0,.05,e-(.1*max(0.,n1.x+n2.w*.3)+.16*smoothstep(.1,.35,n1.z-n1.y*.5))*(1.-kd)); a=max(a,smoothstep(.0,.3,e+.1)*.35); }
  else if(uKind>6.5){ // старый тракт Лукоречья: тёплые плиты вразбежку, в швах трава, кромка из тёсаного камня; у развилки поперечный ряд, на мосту плиты плотнее
    vec2 u=vec2(x/.92+.5,y/1.25); float r=floor(u.y),o=(h2(vec2(r,8.))-.5)*.9; u.x+=o; vec2 i=vec2(floor(u.x),r),f=abs(fract(u)-.5); float h=h2(i+vec2(5.,1.)),cu=step(e,.24),kr=floor(y/.625),kh=h2(vec2(kr,sign(x)+9.)),s=mix(min((.5-f.x)*.92,(.5-f.y)*1.25),min(min(e-.02,.24-e),(.5-abs(fract(y/.625)-.5))*.625),cu),tr=step(abs(t-.2),.2)*step(.24,e); if(tr>.5){ vec2 v=vec2(x/.625,0.); h=h2(vec2(floor(v.x),4.)); s=min((.5-abs(fract(v.x)-.5))*.625,.2-abs(t-.2)); } s+=n2.x*.02;
    float ht=cu>.5?kh:h,sunk=step(.8,fract(ht*13.7))*(1.-kd)*(1.-tr); vec3 st=mix(vec3(.21,.185,.14),vec3(.34,.3,.225),ht)*(.75+.5*z)*(1.+n1.w*.22); if(cu>.5) st=vec3(.27,.255,.21)*(.75+.5*ht)*(.8+.4*z); st*=1.-.4*near*(1.-smoothstep(.0,.03,abs(f.y+.3*(f.x-.25)+n1.x*.2)))*step(.8,ht); vec3 gr=mix(vec3(.055,.1,.022),vec3(.1,.15,.04),z); float in_=smoothstep(.01,mix(.055,.03,kd),s),mz=smoothstep(.12,.4,n1.w+.35*n2.w)*(1.-kd); in_=mix(.86,in_,near); in_*=1.-.75*max(sunk*.7,mz); c=mix(mix(gr,vec3(.09,.085,.065),kd),st,in_); a=max(in_,.72+.28*kd)*smoothstep(-.02,.05,e+n1.w*.07*(1.-kd)); }
  else { // рельсы: щебень, шпалы, две нитки; местами всё занесло пеплом
    float q=y/.4,r=floor(q),h=h2(vec2(r,6.)),f=abs(fract(q)-.5)*.4,ra=abs(ax-.33),rl=1.-smoothstep(.024,.034,ra),sl=(1.-smoothstep(.07,.088,f+.02*n2.x))*step(ax,.5+.05*h)*step(h,.92); c=vec3(.085,.082,.062)*(.45+.9*mix(.5,h2(vec2(x,y)*11.),near))*(.8+.4*z); c=mix(c,vec3(.05,.034,.02)*(.7+.7*h)*(.8+.4*z),sl); c*=1.-.5*(1.-smoothstep(.03,.1,ra)); c=mix(c,vec3(.19,.1,.055)*(.75+.5*z),rl); c=mix(c,vec3(.3,.29,.24),(1.-smoothstep(.005,.014,ra))*.55); a=max(smoothstep(.0,.34,e+n1.w*.22)*.92,rl)*(1.-.9*smoothstep(.2,.46,n1.y+n1.w*.4)); }
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); hot*=1.25-.35*day; c=c*(vec3(1.3,1.2,1.05)*dif*day+amb)+(uKind>3.5?mix(vec3(.8,.045,.003),vec3(1.5,.4,.035),hot):uCol+.25*hot)*hot; a=max(a,min(1.,hot*1.6))*vQ.z; if(a<.012) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Рисунок земли Лукоречья: 0 светлые плиты, 1 двор с соломой, 2 грядки, 3 копыта, 4 сапоги, 5 грязь, 6 светящаяся вода, 7 цветы, 8 гарь, 9 жаркие трещины, 10 листья, 11 паутина, 12 камни тропы, 13 мягкая тень, 14 тёмные плиты
  S.lore = [SOIL, COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ,vK; varying vec2 vS; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTime;
#define FINE if(l<34.){ n2=nz(vP*7.)*(1.-smoothstep(19.,34.,l)); z=n2.w*.5+.5; }
` + HASH + `float h2(vec2 p){ return floor(fract(sin(dot(floor(p+.5),vec2(41.37,289.13)))*7583.217)*8192.)/8192.; }
vec3 vor(vec2 p,float sd){ vec2 i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)); float h=h2(i+o+sd),k=fract(h*57.31); vec2 d=o+vec2(h,k)*.8+.1-f; float e=dot(d,d); if(e<a){ b=a; a=e; id=fract(h*91.7); } else if(e<b) b=e; } return vec3(sqrt(b)-sqrt(a),id,sqrt(a)); }
float flags(vec2 g,float sd,out float id){ float w=1.1,y=g.y/w,r=floor(y),o=h2(vec2(r,sd))*3.; float x=g.x/1.45+o,i=floor(x); id=h2(vec2(i+r*17.,sd+3.)); vec2 f=abs(vec2(fract(x)-.5,fract(y)-.5)); return min((.5-f.x)*1.45,(.5-f.y)*w); } // плиты рядами вразбежку: до шва
void main(){ vec2 q=vQ.xy,g=vQ.zw; float k=floor(vK.x+.5),sd=floor(vK.y+.5),ex=vK.w,r=length(q),l=distance(uCam,vP),a=0.,hot=0.,z=.5,wet=0.,id=0.; vec4 n1=nz(vP*.85),n2=vec4(0.); vec3 c=vec3(.03),glow=vec3(1.,.42,.08),d=normalize(vP); if(l>170.) discard; float nr=1.-smoothstep(22.,70.,l);
  if(k<.5||k>13.5){ // мощёный двор: плиты рядами, по краю выпадают, в швах трава. 14 — тёмные плиты замка, из швов тянет мглой
    FINE float s=flags(g+n1.xy*.04,sd,id)+n2.x*.02,e=1.-r,keep=step(id*.4,e*1.6+n1.w*.1); if(e<-.02) discard; bool dk=k>1.; vec3 st=dk?mix(vec3(.05,.058,.06),vec3(.09,.1,.1),id):mix(vec3(.23,.21,.17),vec3(.36,.32,.25),id); st*=(.75+.5*z)*(1.+n1.w*.25); float in_=smoothstep(.015,.05,s); vec3 gr=dk?vec3(.02,.028,.026):vec3(.06,.1,.03); c=mix(gr*(.6+.8*z),st,mix(.85,in_,nr)); a=keep*mix(.88,.75+.25*in_,nr); if(dk) c+=vec3(.05,.08,.075)*(1.-in_)*nr*(.5+.5*sin(uTime*.4+id*9.)); }
  else if(k<1.5){ // двор: утоптанная земля и клочки соломы
    FINE float b=smoothstep(1.,.45,r+n1.w*.35); vec2 u=g*3.1,i=floor(u),f=fract(u)-.5; float h=h2(i+sd),an=h*6.3,o=length(vec2(f.x*cos(an)+f.y*sin(an),(f.y*cos(an)-f.x*sin(an))*7.)); float st=step(h,.42)*(1.-smoothstep(.3,.42,o))*nr; c=mix(vec3(.13,.095,.055),vec3(.21,.16,.09),smoothstep(-.4,.4,n1.w+n2.w*.4))*(.75+.5*z); c=mix(c,vec3(.5,.39,.16)*(.7+.6*h),st); a=b*.8; a=max(a,st*b); }
  else if(k<2.5){ // грядки: вскопанные ряды и тёмные борозды
    if(max(abs(q.x),abs(q.y))>.94+.05*n1.w) discard; FINE float w=fract(g.x/.62)-.5,ri=1.-smoothstep(.12,.36,abs(w)+.05*n2.w); c=mix(vec3(.05,.032,.018),vec3(.16,.1,.055),ri)*(.75+.6*z); a=.94; }
  else if(k<4.5){ // следы: 3 — копыта парой полумесяцев, 4 — сапоги вереницей. ex — круговая дорожка по краю
    FINE float t=ex>.5?atan(q.x,q.y)*vS.x*.93:g.y,x=ex>.5?(r-.93)*vS.x:g.x; if(abs(x)>1.4) discard; vec2 u=vec2(x*2.2,t*(k<3.5?1.55:1.9)),i=floor(u),f=fract(u)-.5; float h=h2(i+sd); vec2 p=f-vec2(h-.5,fract(h*37.)-.5)*.35; float o; if(k<3.5) o=abs(length(vec2(p.x,p.y*1.15+.02))-.18)-.055+step(.1,-p.y)*.4; else { float sg=mod(i.y,2.)<.5?1.:-1.; p.x-=sg*.12; o=min(length(p*vec2(2.2,1.)-vec2(0.,.12))-.2,length(p*vec2(2.4,1.8)+vec2(0.,.3))-.13); }
    float cut=(1.-smoothstep(-.02,.03,o))*step(h,.86)*(1.-smoothstep(1.,1.4,abs(x)+.3*n1.w)); if(ex<.5) cut*=1.-smoothstep(.6,1.,r); c=vec3(.07,.05,.03)*(.7+.5*z); float dust=(1.-smoothstep(.7,1.4,abs(x)+.4*n1.w))*(ex<.5?1.-smoothstep(.55,1.,r):1.); c=mix(vec3(.17,.125,.075)*(.8+.4*z),c,cut); a=max(cut*.85*nr,dust*.62); }
  else if(k<5.5){ // грязь: мокрая, с лужицами
    float b=.72+.26*n1.w; if(r>b+.12) discard; FINE float pd=smoothstep(.1,.24,n1.y+.15*n2.w); c=mix(vec3(.075,.055,.035),vec3(.035,.03,.024),pd)*(.75+.5*z); a=(1.-smoothstep(b-.2,b+.1,r))*.9; wet=.35+.65*pd; }
  else if(k<6.5){ // светящаяся вода: зелёные огоньки со дна
    float t=atan(q.x,q.y),b=.7+.09*sin(t*3.+sd)+.06*sin(t*5.+sd*1.7)+.12*n1.w; if(r>b+.1) discard; FINE float in_=1.-smoothstep(b-.06,b,r); c=mix(vec3(.05,.045,.025),vec3(.012,.05,.042),in_); a=mix((1.-smoothstep(b,b+.1,r))*.8,.94,in_); float sw=nz(vec3(g*.7+vec2(sin(uTime*.1+g.y),cos(uTime*.12+g.x))*.3,uTime*.05)).w; hot=in_*(.12+.5*smoothstep(.05,.45,sw)); glow=vec3(.18,.85,.5); wet=in_; }
  else if(k<7.5){ // цветы россыпью: пять лепестков, у каждого свой наклон
    float dn=1.-smoothstep(.55,1.,r+.35*n1.w); if(dn<.02||l>70.) discard; FINE for(int j=0;j<2;j++){ vec2 u=g*(j==0?2.5:3.7)+float(j)*5.3,i=floor(u); float h=h2(i+sd),k1=fract(h*53.7),k2=fract(h*171.3); if(h>dn*.62) continue; vec2 f=fract(u)-.5-vec2(k1-.5,k2-.5)*.45; float an=atan(f.x,f.y)+k1*6.3,o=length(f)*(1.+.24*cos(an*5.)),pt=1.-smoothstep(.16,.2,o); vec3 pc=k2<.45?vec3(.86,.8,.7):k2<.75?vec3(.75,.42,.12):vec3(.5,.3,.72); pc=mix(pc*(.6+.4*smoothstep(0.,.18,o)),vec3(.82,.6,.1),1.-smoothstep(.04,.06,length(f))); c=mix(c,pc,pt); a=max(a,pt*(1.-smoothstep(45.,70.,l))); } }
  else if(k<8.5){ // гарь: чёрное пятно, по краю пепел
    float b=.66+.3*n1.w; if(r>b+.22) discard; FINE c=mix(vec3(.016,.014,.013),vec3(.12,.11,.1),smoothstep(b-.2,b+.1,r+.2*n2.w))*(.8+.5*z); a=(1.-smoothstep(b-.1,b+.2,r+.1*n2.w))*.92; }
  else if(k<9.5){ // жар под коркой: только у горы-горна
    float b=.75+.22*n1.w; if(r>b) discard; vec3 v=vor(g*.8+n1.xy*.3,sd); FINE float f=smoothstep(b,b*.45,r),cr=1.-smoothstep(.0,.03+.09*f,v.x+.02*n2.w); c=vec3(.028,.022,.021)*(.7+.7*v.y)*(.8+.4*z); hot=cr*f*(.55+.35*sin(uTime*.5+v.y*17.)); a=max(f*.85,cr*f); }
  else if(k<10.5){ // опавшие листья: сливовые, медные, жёлтые
    float dn=1.-smoothstep(.4,1.,r+.3*n1.w); if(dn<.02) discard; FINE c=vec3(.1,.06,.035)*(.7+.6*z); a=dn*.45; if(l<80.) for(int j=0;j<3;j++){ vec2 u=g*2.9+float(j)*3.7,i=floor(u); float h=h2(i+sd+float(j)),k1=fract(h*61.3),an=k1*6.3; if(h>dn*.9) continue; vec2 f=fract(u)-.5-(vec2(k1,fract(h*17.))-.5)*.4; f=vec2(f.x*cos(an)-f.y*sin(an),f.x*sin(an)+f.y*cos(an)); float o=abs(f.x)*2.6+f.y*f.y*7.; float lf=1.-smoothstep(.24,.32,o); vec3 lc=(k1<.4?vec3(.34,.1,.13):k1<.72?vec3(.45,.2,.06):vec3(.55,.4,.1))*(.75+.5*h); lc*=1.-.35*(1.-smoothstep(.0,.03,abs(f.x))); c=mix(c,lc,lf); a=max(a,lf*(1.-smoothstep(55.,80.,l))); } }
  else if(k<11.5){ // паутина на траве: спицы и кольца провисают между ними
    if(r>1.||l>70.) discard; float t=atan(q.x,q.y)/6.28318*18.,ft=abs(fract(t)-.5),R1=length(g),wd=.012+l*.0012; FINE float sp=1.-smoothstep(wd*.5,wd,(.5-ft)*.349*R1),rr=R1*(1.+.16*(ft*ft-.25)*4.)/.42+.6*hs(floor(t)+sd),rg=1.-smoothstep(wd,wd*2.,abs(fract(rr)-.5)*.42); float on=max(sp,rg)*smoothstep(1.,.7,r+.25*n1.w); c=vec3(.6,.64,.68)*(.8+.4*z); a=on*.75*(1.-smoothstep(40.,70.,l)); }
  else if(k<12.5){ // камни тропы: круглые, врозь, вокруг мох
    if(r>1.) discard; vec3 v=vor(g*1.05,sd); FINE float o=v.z+.06*n2.w+.05*n1.w,st=(1.-smoothstep(.36,.42,o))*step(length(q)+.25*v.y,1.02); c=mix(vec3(.05,.09,.03)*(.7+.6*z),vec3(.27,.26,.23)*(.7+.5*v.y)*(.75+.5*z)*(1.-.4*smoothstep(.22,.4,o)),st); a=max(st,(1.-smoothstep(.42,.56,o))*.6*smoothstep(1.,.75,r)); }
  else { // мягкая тень под густым деревом: хвоя и мох
    FINE a=(1.-smoothstep(.2,1.,r+.2*n1.w))*.6; c=mix(vec3(.022,.03,.02),vec3(.06,.075,.03),smoothstep(-.2,.4,n1.w+n2.w*.5))*(.7+.6*z); }
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); c=c*(vec3(1.3,1.2,1.05)*dif*day+amb); if(wet>0.) c+=vec3(1.1,1.05,.95)*pow(max(dot(normalize(d+n1.xyz*.1+n2.xyz*.08),normalize(uSun+normalize(uCam-vP))),0.),70.)*day*wet*.5;
  c+=glow*hot*(1.3-.5*day); a=max(a,min(1.,hot*1.5))*vK.z*(1.-smoothstep(130.,168.,l)); if(a<.012) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];
  S.blight = [SOIL, COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ,vK; varying vec2 vS; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTime;
#define FINE if(l<34.){ n2=nz(vP*7.)*(1.-smoothstep(19.,34.,l)); z=n2.w*.5+.5; }
` + HASH + `float h2(vec2 p){ return floor(fract(sin(dot(floor(p+.5),vec2(41.37,289.13)))*7583.217)*8192.)/8192.; }
vec3 vor(vec2 p,float sd){ vec2 i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)); float h=h2(i+o+sd),k=fract(h*57.31); vec2 d=o+vec2(h,k)*.8+.1-f; float e=dot(d,d); if(e<a){ b=a; a=e; id=fract(h*91.7); } else if(e<b) b=e; } return vec3(sqrt(b)-sqrt(a),id,sqrt(a)); } // ширина шва, номер, до середины
float bone(vec2 p,vec2 a,vec2 b,float r){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.))-r; }
float man(vec2 p,float s,float w){ p/=s; float d=length(p-vec2(0.,.93))-.075; d=min(d,bone(p,vec2(0.,.52),vec2(0.,.76),.085)); d=min(d,bone(p,vec2(-.04,.48),vec2(-.09,.02),.042)); d=min(d,bone(p,vec2(.04,.48),vec2(.1+w*.06,.04),.042)); d=min(d,bone(p,vec2(-.08,.78),vec2(-.2,.52-w*.02),.032)); d=min(d,bone(p,vec2(.08,.78),w>.5?vec2(.24,1.):vec2(.2,.5),.032)); return d*s; }
void main(){ vec2 q=vQ.xy,g=vQ.zw; float k=floor(vK.x+.5),sd=floor(vK.y+.5),ex=vK.w,r=length(q),l=distance(uCam,vP),a=0.,hot=0.,z=.5,wet=0.; vec4 n1=nz(vP*.85),n2=vec4(0.); vec3 c=vec3(.03,.03,.026),d=normalize(vP);
  if(k<.5){ // мёртвая улица: сетка кварталов, асфальт колот плитами, разметка стёрта. ex — шаг сетки
    // плиты, осевая и краевые те же, что у шоссе (S.lane, uKind 5), и стоят по той же сетке: шоссе входит в улицу без шва
    float P=ex>0.?ex:8.4,hw=1.15; vec2 u=g+n1.xy*.06,i=floor(u/P+.5),f=u-i*P,e=abs(f); bool sx=e.x<hw,sz=e.y<hw; vec2 g0=g-i*P,t=sx?g0:g0.yx,pq=vec2(t.x/1.3,(sx?g.y:g.x)/2.5),pl=floor(pq),pc=(sx||sz)?(sx?vec2(g.x,(pl.y+.5)*2.5):vec2((pl.y+.5)*2.5,g.y)):(floor(u/vec2(1.9,2.3))+.5)*vec2(1.9,2.3); float h=h2(pl+(sx?i.x:i.y+31.)*7.+sd),rc=length(pc/vS)+n1.w*.1,on=step(rc+.38*h*h,1.); if(ex>11.5&&ex<12.5&&length(pc-vec2(${(-KS.U.BLAST[0]).toFixed(1)},${KS.U.BLAST[1].toFixed(1)}))<${KS.U.BLAST[2].toFixed(1)}*(1.+.26*h)) on=0.; bool in_=!sx&&!sz&&min(e.x,e.y)>hw+.75; if(on<.5&&!in_||l>170.) discard; // у воронки плиты сорвало
    float edge=min(e.x,e.y); if(sx||sz){ FINE float px=l*.0011,wd=.028+px*.5,li=1./(1.+px*8.),o=abs(n1.w*.8+n1.x*.35+n2.x*.05),pit=smoothstep(.3,.42,n1.z+.12*n2.w),ax=abs(t.x),y=abs(t.y),mk=0.; c=vec3(.052,.053,.048)*(.72+.5*h)*(.8+.45*z); a=.95;
        if(!(sx&&sz)&&y>1.35){ mk=max(1.-smoothstep(wd*.7,wd*1.3,abs(ax-.07)),(1.-smoothstep(wd*.7,wd*1.3,abs(ax-hw+.2)))*.8)*step(2.35,y); mk=max(mk,step(1.4,y)*step(y,2.05)*step(fract(t.x*2.4),.5)*step(ax,1.02)); } c=mix(c,vec3(.36,.34,.2),mk*li*smoothstep(-.35,.25,n2.w+n1.y)*.7);
        vec2 sq=fract(pq)-.5; float seam=min((.5-abs(sq.x))*1.3,(.5-abs(sq.y))*2.5)+n2.y*.05; c*=mix(1.,.35,(1.-smoothstep(.0,.045,seam))*.8); c*=mix(1.,.28,1.-smoothstep(.0,.05,o)); c=mix(c,vec3(.075,.07,.045)*(.6+.8*z),pit); }
    else if(edge<hw+.75){ FINE vec2 s=fract(u/.5)-.5,si=floor(u/.5); float h1=h2(si+sd); c=vec3(.15,.15,.122)*(.6+.6*h1)*(.75+.5*z); if(edge<hw+.11) c=vec3(.2,.2,.165)*(.7+.6*z); else { c*=.45+.55*smoothstep(.5,.44,max(abs(s.x),abs(s.y))); a=-step(.74,h1); } a+=.93; }
    else { FINE a=.55*smoothstep(-.25,.35,n1.w+n2.w*.4)*(1.-smoothstep(.78,1.,r+.12*n1.w)); if(ex>11.5&&ex<12.5) a*=smoothstep(1.02,1.4,length(g-vec2(${(-KS.U.BLAST[0]).toFixed(1)},${KS.U.BLAST[1].toFixed(1)}))/${KS.U.BLAST[2].toFixed(1)}+.1*n1.w); c=vec3(.085,.083,.062)*(.6+.8*z); } a*=1.-smoothstep(120.,168.,l); }
  else if(k<1.5){ // бетонные плиты: полоса (ex 0) или стоянка (ex 1)
    vec2 S=vec2(2.05,2.05),u=g/S,i=floor(u),f=fract(u)-.5; float h=h2(i+sd),rc=max(abs((i.x+.5)*S.x/vS.x),abs((i.y+.5)*S.y/vS.y)); if(rc+.3*h*h*h>1.06) discard; FINE float seam=(.5-max(abs(f.x),abs(f.y)))*2.05; c=vec3(.165,.166,.138)*(.7+.42*h)*(.78+.45*z); c*=mix(.35,1.,smoothstep(.01,.06,seam+n2.y*.03)); c*=1.-.7*(1.-smoothstep(0.,.04,abs(n1.w+n2.x*.06-.1)))*step(.3,h);
    float mk=0.; if(ex<.5){ mk=step(abs(g.x),.09)*step(fract(g.y*.21),.55); mk=max(mk,step(abs(abs(q.x)-.93),.02)); mk=max(mk,step(.86,abs(q.y))*step(abs(q.y),.955)*step(fract(g.x*.95),.55)*step(abs(q.x),.84)); float sk=smoothstep(.12,.5,nz(vec3(g.x*2.6,g.y*.16,sd)).w)*(1.-abs(q.x)); c*=1.-.6*sk; } else { mk=step(abs(fract(g.x/.86)-.5),.045)*step(.32,abs(q.y))*step(abs(q.y),.9); }
    c=mix(c,vec3(.42,.42,.31),mk*smoothstep(-.3,.3,n2.w+n1.y)*.7); a=.95; float pit=smoothstep(.3,.45,n1.z+.1*n2.w); c=mix(c,vec3(.04,.038,.028),pit); }
  else if(k<2.5){ // песок, спёкшийся в зелёное стекло: наплывы, пузыри, светящиеся швы
    float b=.7+.3*n1.w; if(r>b+.12) discard; FINE vec3 v=vor(g*.62+n1.xy*.35,sd); float seam=1.-smoothstep(.0,.11,v.x),fr=pow(1.-max(dot(normalize(uCam-vP),d),0.),3.); c=mix(vec3(.02,.05,.022),vec3(.07,.15,.05),v.y)*(.7+.6*smoothstep(.7,0.,v.z)); a=(1.-smoothstep(b-.14,b+.1,r+.12*n2.w))*.95; hot=seam*(.45+.3*sin(uTime*.7+v.y*20.))*(1.-smoothstep(b*.4,b,r))+.06; c+=uSky*fr*.7; wet=.8; }
  else if(k<3.5){ // от взрыва наружу: пыль и гарь тонкими струями
    if(r>.98||r<ex) discard; vec2 e=q/max(r,.001); float s=nz(vec3(e*5.5,r*1.3+sd)).w+.7*nz(vec3(e*15.,r*2.1+sd)).w; a=smoothstep(-.12,.5,s+.5*(1.-r)-.18)*(1.-smoothstep(.25,.96,r+.2*n1.w))*.86; if(a<.02) discard; FINE c=mix(vec3(.018,.017,.014),vec3(.1,.098,.075),smoothstep(.1,.55,n2.w+.3*s))*(.8+.4*z); }
  else if(k<4.5){ // дно высохшей воды: корка лопнула многоугольниками и загнулась по краям
    float b=.74+.3*n1.w; if(r>b) discard; vec3 v=vor(g*1.15+n1.xy*.18,sd); FINE float gap=smoothstep(.03,.13,v.x+.02*n2.w); c=mix(vec3(.018,.018,.013),vec3(.17,.165,.115)*(.68+.5*v.y),gap)*(.8+.4*z); c*=1.+.42*(smoothstep(.1,.18,v.x)-smoothstep(.2,.34,v.x)); a=(1.-smoothstep(b-.2,b,r+.25*v.y-.12))*.95; }
  else if(k<5.5){ // следы гусениц: две колеи с грунтозацепами ёлочкой. ex — поворот
    if(l>75.) discard; float x=g.x-ex*g.y*g.y,y=abs(abs(x)-.42)/.16; FINE float w=fract(g.y*5.2+abs(abs(x)-.42)*3.4),bar=smoothstep(.08,.2,w)*(1.-smoothstep(.55,.7,w)); a=(1.-smoothstep(.85,1.05,y+.2*n2.w))*(.62+.33*bar); c=mix(vec3(.022,.021,.016),vec3(.095,.09,.062),bar*.55)*(.8+.4*z); float lip=smoothstep(.95,1.1,y)*(1.-smoothstep(1.15,1.5,y)); c=mix(c,vec3(.13,.125,.09),lip); a=max(a,lip*.5)*(1.-smoothstep(.72,1.,abs(q.y)+.18*n1.w))*(1.-smoothstep(48.,75.,l)); }
  else if(k<6.5){ // лужа отходов: светится, по краю накипь, со дна идут пузыри
    float t=atan(q.x,q.y),b=.62+.1*sin(t*3.+sd)+.07*sin(t*7.+sd*2.1)+.16*n1.w; if(r>b+.2) discard; FINE float in_=1.-smoothstep(b-.05,b,r),rim=(1.-smoothstep(b,b+.16,r+.05*n2.w))*(1.-in_),fr=pow(1.-max(dot(normalize(uCam-vP),d),0.),3.); c=mix(vec3(.05,.052,.02),vec3(.035,.1,.012),in_)*(.8+.4*z); a=max(in_*.96,rim*.8);
    float sw=nz(vec3(g*.9+vec2(sin(uTime*.13+g.y),cos(uTime*.11+g.x))*.3,uTime*.06)).w; hot=in_*(.3+.34*smoothstep(-.1,.4,sw)+.3*smoothstep(b-.3,b,r)); if(l<30.){ vec2 u=g*2.6,i=floor(u); float h=h2(i+sd),tm=fract(uTime*(.16+.2*h)+h*7.),rd=.3*smoothstep(0.,.85,tm),o=length(fract(u)-.5-vec2(h-.5,fract(h*31.)-.5)*.35); if(h>.45){ float ring=(1.-smoothstep(0.,.05,abs(o-rd)))*step(tm,.88); hot+=in_*(ring*.75+(1.-smoothstep(rd*.6,rd,o))*.18*step(tm,.88)); } } c+=uSky*fr*.4*in_; wet=in_; }
  else if(k<7.5){ // щебень: битый бетон, кирпич и стекло. К краю осколки реже и мельче
    if(r>1.||l>95.) discard; float dn=1.-smoothstep(.15,1.,r+.3*n1.w); FINE a=.62*dn*smoothstep(-.3,.3,n1.w+n2.w*.5); c=vec3(.095,.092,.072)*(.55+.9*z);
    for(int j=0;j<2;j++){ float S=j==0?.62:.27; vec2 u=g/S+float(j)*7.3,i=floor(u); float h=h2(i+sd),hb=fract(h*37.7),hc=fract(h*173.3); if(h>dn*.95+.02) continue; float an=h*40.; vec2 f=fract(u)-.5-vec2(hb-.5,hc-.5)*.3; f=vec2(f.x*cos(an)-f.y*sin(an),f.x*sin(an)+f.y*cos(an)); vec2 sz=vec2(.16+.17*hb,.1+.12*hc),e=abs(f+vec2(0.,f.x*(hb-.5)*.5))-sz; float o=max(e.x,e.y),sh=max(abs(f.x+.05)-sz.x,abs(f.y+.06)-sz.y); if(o>0.&&sh<.05){ c=mix(c,vec3(.012),.75*(1.-smoothstep(0.,.05,sh))); a=max(a,.7*(1.-smoothstep(0.,.05,sh))); } if(o<=0.){ c=(hc<.24?vec3(.17,.075,.042):hc<.34?vec3(.04,.085,.06):vec3(.185,.185,.155))*(.55+.55*hb+.4*n2.w)*(1.+.45*smoothstep(-.05,0.,o)); a=.97; } } a*=1.-smoothstep(62.,95.,l); }
  else if(k<8.5){ // намело пепла: мягкие гряды и рябь по ветру
    float b=.62+.4*n1.w; if(r>b+.25) discard; FINE float w=g.x*.8+.9*n1.x+.5*sin(g.y*.6+sd),rp=sin(g.y*5.5+w*3.+n1.z*6.)*.5+.5; c=vec3(.2,.2,.165)*(.72+.2*rp+.3*z)*(.85+.3*n1.y); a=(1.-smoothstep(b-.45,b+.2,r))*(.62+.3*rp); }
  else if(k<9.5){ // тени: вспышка выбелила землю, а под людьми она осталась тёмной
    if(l>60.) discard; FINE float b=1.-smoothstep(.45,.98,r+.18*n1.w); vec2 p=vec2(g.x,(g.y+vS.y*.72)*.56); float s=.62*vS.y/1.05,o=9.; if(ex<.5) o=man(p,s,1.); else if(ex<1.5){ o=min(man(p-vec2(-.13,0.)*vS.x,s,0.),man(p-vec2(.2,0.)*vS.x,s*.58,0.)); } else if(ex<2.5){ o=man(p-vec2(-.2,0.)*vS.x,s,0.); vec2 e=(p-vec2(.3,0.)*vS.x)/s; float m=min(bone(e,vec2(-.14,.3),vec2(.16,.31),.065),bone(e,vec2(.22,.42),vec2(.3,.4),.05)); m=min(m,min(bone(e,vec2(-.13,.28),vec2(-.15,.02),.025),bone(e,vec2(.14,.28),vec2(.16,.02),.025))); m=min(m,bone(e,vec2(-.18,.32),vec2(-.28,.46),.02)); m=min(m,bone(e,vec2(-.32,.55),vec2(.2,.4),.007)); o=min(o,m*s); } else { vec2 e=p/s; float m=min(abs(length(e-vec2(-.26,.2))-.18),abs(length(e-vec2(.26,.2))-.18))-.016; m=min(m,min(bone(e,vec2(-.26,.2),vec2(-.06,.46),.014),min(bone(e,vec2(-.06,.46),vec2(.2,.46),.014),min(bone(e,vec2(.2,.52),vec2(.26,.2),.014),bone(e,vec2(-.06,.46),vec2(.02,.2),.014))))); m=min(m,bone(e,vec2(.2,.56),vec2(.12,.58),.016)); m=min(m,bone(e,vec2(-.12,.54),vec2(0.,.54),.025)); o=m*s; }
    float f=1.-smoothstep(-.006,.022,o+.008*n2.w); c=mix(vec3(.3,.3,.235)*(.75+.5*z),vec3(.013,.013,.011),f); a=max(b*(.55+.35*smoothstep(-.3,.3,n2.w)),f*.94)*(1.-smoothstep(38.,60.,l)); }
  else if(k<10.5){ // лишайник, которому радиация по вкусу: кольца роста, светится по краю
    if(l>110.||r>1.) discard; vec3 v=vor(g*.85+n1.xy*.25,sd); float gr=.34+.3*v.y,on=step(length(q)+.3*v.y,1.),o=v.z+.17*n1.w+.05*n1.x; FINE o+=.07*n2.w; float in_=1.-smoothstep(gr-.03,gr,o),rg=(.5+.5*sin(o*31.-v.y*9.))*(.45+.55*smoothstep(-.3,.3,n2.w+n1.y)); c=mix(vec3(.05,.07,.03),vec3(.11,.145,.055),rg)*(.7+.6*z); a=in_*on*.88; hot=in_*on*(smoothstep(gr-.13,gr-.03,o)*.42+.07)*(.8+.2*sin(uTime*.9+v.y*30.)); }
  else if(k<11.5){ // потёки от обломков: ржавая вода и масло (ex 0) или светящаяся дрянь (ex 1)
    float u=q.y*.5+.5; FINE for(int j=0;j<6;j++){ float x=(float(j)-2.5)/3.,h=hs(float(j)+sd),h1=hs(h*31.+sd),len=.45+.55*h; if(u>len) continue; float s=u/len,w=(.09+.1*h1)*(1.-s*.75)*(1.+.7*exp(-pow((s-.93)/.07,2.))),o=abs(q.x-x*(.75+.45*u)-.07*sin(u*9.+h*30.)-.03*n1.w)/w; a=max(a,(1.-smoothstep(.55,1.,o+.15*n2.w))*(1.-smoothstep(.9,1.,s))); } a*=smoothstep(0.,.06,u)*.88; c=ex>.5?vec3(.03,.085,.012):mix(vec3(.018,.016,.013),vec3(.1,.047,.02),smoothstep(-.1,.4,n1.w+.4*n2.w)); hot=ex>.5?a*(.4+.2*sin(u*14.-uTime*1.3+sd)):0.; wet=.6; }
  else if(k<12.5){ // следы мутантов: трёхпалая лапа, а между следами борозда от хвоста. ex — поворот
    if(l>36.) discard; FINE float x=g.x-ex*g.y*g.y,s=x>0.?1.:0.,u=g.y/.5+.5*s+hs(sd),i=floor(u),h=hs(i+s*17.+sd); vec2 p=vec2((abs(x)-.15-.03*h)*(s*2.-1.),(fract(u)-.5)*.5+.05*(h-.5))/.105; float o=length(p*vec2(1.2,.95)+vec2(0.,.5))-.42; for(int j=0;j<3;j++){ float w=(float(j)-1.)*.62; vec2 e=vec2(sin(w),cos(w)); o=min(o,bone(p,e*.3,e*(1.15+.2*step(abs(w),.1)),.13)); o=min(o,length(p-e*1.55)-.06); }
    float tail=abs(x-.035*sin(g.y*3.+sd))/.03,cut=max(1.-smoothstep(-.05,.1,o),(1.-smoothstep(.4,1.,tail))*smoothstep(-.4,.2,n1.w+n2.w)),lip=max(smoothstep(.04,.14,o)*(1.-smoothstep(.18,.4,o)),smoothstep(1.,1.4,tail)*(1.-smoothstep(1.5,2.4,tail))*.6); c=mix(vec3(.02,.019,.014),vec3(.15,.145,.105),lip*(1.-cut)); a=max(cut*.9,lip*.45)*(1.-smoothstep(.7,1.,abs(q.y)))*(1.-smoothstep(18.,36.,l)); }
  else { // борозда: здесь по земле проехало что-то тяжёлое. К концу (вперёд) глубже
    float u=q.y*.5+.5,w=(.36+.34*u)*(1.+.25*n1.w),o=abs(q.x+.08*sin(u*7.+sd))/w; if(o>1.7) discard; FINE float cut=1.-smoothstep(.55,.95,o+.12*n2.w),lip=smoothstep(.75,1.05,o)*(1.-smoothstep(1.15,1.65,o+.2*n2.w)),gr=nz(vec3(g.x*4.5,g.y*.35,sd)).w; c=mix(vec3(.12,.112,.078)*(.6+.8*z),vec3(.026,.024,.018)*(1.+1.2*gr),cut); a=max(cut*.95,lip*.85)*smoothstep(0.,.22,u+.1*n1.x)*(1.-smoothstep(.93,1.,u+.04*n1.x)); }
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); c=c*(vec3(1.3,1.2,1.05)*dif*day+amb); if(wet>0.) c+=vec3(1.1,1.15,.8)*pow(max(dot(normalize(d+n1.xyz*.12+n2.xyz*.1),normalize(uSun+normalize(uCam-vP))),0.),60.)*day*wet*.6;
  c+=mix(vec3(.05,.34,.02),vec3(.34,1.35,.13),min(hot,1.))*hot*(1.2-.4*day); a=max(a,min(1.,hot*1.5))*vK.z; if(a<.012) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Стены, железо и уголь Безмолвия. Четвёртое число цвета — из чего это: 0 бетон и кирпич, -1 краска по железу (цвет у каждой копии свой), -2 голое железо, -3 уголь, 2 и больше — светится.
  // Износ считается по месту на самой модели, а iU.w сдвигает его, поэтому у двух одинаковых домов разные пятна
  S.ruin = [COMMON + `attribute vec3 aP,aN; attribute vec4 aC,aM,iP,iF,iU,iT;` + DRAPE + `uniform vec3 uCam; varying vec3 vN,vC,vUp,vP,vO; varying vec2 vG; varying vec4 vM;
void main(){ vM=aM; vec3 u=normalize(iU.xyz),r=normalize(cross(u,iF.xyz)),f=cross(r,u),o=iP.xyz; float s=iP.w; if(dot(o,o)<4.) o*=land(o); mat3 m=mat3(r,u,f); vec3 a=aP; if(iF.w<-.5) a.z=a.z*iT.z+a.x*abs(a.z)*(a.z>0.?iT.y:iT.x)/2.53; /* пролёт моста: торцы скошены к соседям, перила вытянуты по месту */ vP=o+m*(a*s); vec3 at=vP; if(iF.w>.5){ vec3 d=normalize(o+m*vec3(aP.x*s,0.,aP.z*s)); vP=d*(land(d)+aP.y*s); at=vP+normalize(uCam-vP)*(.02+distance(uCam,vP)*.012); }
  vN=m*aN; vUp=normalize(o); vC=aC.rgb; if(aC.a<-.5&&aC.a>-1.5) vC*=iT.rgb; vO=aP*s+iU.w*vec3(91.,37.,53.); vG=vec2(aC.a,iT.w>.5?mix(.5,1.,smoothstep(-.1,.6,aP.y)):1.); gl_Position=uVP*vec4(at,1); gl_Position.z-=(floor(length(aN)+.5)-1.)*2.4e-6*gl_Position.w; }`,
  COMMON + VEIL + NZ + `varying vec3 vN,vC,vUp,vP,vO; varying vec2 vG; varying vec4 vM; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTime;
` + PATTERN + `void main(){ vec3 n=normalize(vN),v=normalize(uCam-vP),c=vC; if(dot(n,v)<0.) n=-n; float l=distance(uCam,vP),near=1.-smoothstep(16.,55.,l),day=smoothstep(-.18,.25,dot(vUp,uSun)),g=vG.x,up=dot(n,vUp),wall=1.-smoothstep(.3,.75,abs(up)),gl=0.,sh=0.;
  if(g>1.5) gl=(g-1.)*.55; else { vec4 a=nz(vO*1.1),b=vec4(0.); float st=nz(vec3(vO.x*3.1,vO.y*.42,vO.z*3.1)).w; if(near>0.) b=nz(vO*6.3)*near;
    if(near>0.&&(vM.x>19.5||vM.x>.5&&vM.x<3.5||vM.x>9.5&&vM.x<11.)){ vec2 j=joint(floor(vM.x+.5),vM.yz,.004+l*.0011); c*=1.+near*(.22*j.x-.11-.5*j.y); } if(g>-.5){ c*=.88+.42*a.w+.24*b.w; c*=1.-.52*wall*smoothstep(0.,.42,st+.25*a.x); c=mix(c,vec3(.02,.019,.016),smoothstep(.12,.42,a.z+.25*b.x)*.78); /* потёки и копоть */ if(near>0.){ float wd=.062*smoothstep(.02,.34,a.x+.35*b.z); if(wd>0.) c*=1.-.66*near*(1.-smoothstep(wd*.25,wd,abs(nz(vO*vec3(1.9,.95,1.9)+7.).w+b.y*.12+b.w*.08))); } /* трещины: обрывками, рваные, больше сверху вниз — целая линия уровня замыкалась бы в кольцо */ c=mix(c,vec3(.075,.11,.035),smoothstep(.12,.42,-st+.2*b.w)*wall*.42); } // зелёный налёт
    else if(g>-2.5){ float ru=smoothstep(-.14,.2,a.w*.9+b.w*.45+st*.35*wall+(g<-1.5?.1:-.04)); c=mix(c*(.85+.35*b.w),mix(vec3(.055,.024,.011),vec3(.2,.088,.03),b.z*.7+.5),ru*.86); c=mix(c,vec3(.015),smoothstep(.15,.45,a.y)*.7); sh=.55*(1.-ru); } // краска слезла, рыжие пятна, гарь
    else c*=.8+.75*b.w+.35*a.w;
    c=mix(c,vec3(.18,.182,.142)*(.9+.3*b.w),smoothstep(.55,.9,up)*smoothstep(-.4,.15,a.x+b.z*.3)*.62); c*=vG.y; } // пепел на всём, что смотрит вверх
  float dif=max(dot(n,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); vec3 o=c*(vec3(1.3,1.2,1.05)*dif*day+amb*(.75+.25*up))+c*gl*(4.2-1.8*day); o+=pow(1.-max(dot(n,v),0.),3.)*(.02+c*.18)*(day+.2); if(sh>0.) o+=(uSky*.35+.1)*pow(max(dot(n,normalize(uSun+v)),0.),30.)*sh*day;
  gl_FragColor=veil(outc(o,1.),vP,uCam,uSun,uSky,uAtm); }`];

  // Тень дома или жителя: коробка, протянутая от солнца по земле. iP — место и полуширина, iF — вперёд и полудлина, iU.x — высота, iU.y — сила
  S.cast = [COMMON + `attribute vec3 aP; attribute vec4 iP,iF,iU;` + DRAPE + `uniform vec3 uCam,uSun; varying vec2 vQ,vS,vH; varying float vA,vR;
void main(){ vec3 u=iP.xyz,r=normalize(cross(u,iF.xyz)),f=cross(r,u); vH=vec2(iP.w,iF.w); float sy=dot(uSun,u); vS=-vec2(dot(uSun,r),dot(uSun,f))/max(sy,.34)*iU.x; vR=iU.z; vec2 lo=min(-vH,-vH+vS)-.1,hi=max(vH,vH+vS)+.1; vQ=mix(lo,hi,aP.xz*.5+.5); vec3 d=normalize(u*uR+r*vQ.x+f*vQ.y); vec3 p=d*(land(d)+.05); float l=distance(uCam,p); vA=iU.y*smoothstep(-.02,.2,sy); gl_Position=uVP*vec4(p+d*l*.002+normalize(uCam-p)*(.045+l*.015),1); }`,
  `varying vec2 vQ,vS,vH; varying float vA,vR; void main(){ if(vR>.5){ vec2 q=vQ/vH,s=vS/vH; float t=clamp(dot(q,s)/(dot(s,s)+1e-5),0.,1.),k=1.-smoothstep(vR>1.5?.88:.5,1.,length(q-s*t)); if(k<=0.) discard; gl_FragColor=vec4(0.,.012,.03,vA*k*(1.-t*.45)); return; } vec2 s=vS+vec2(1e-4),a=(vQ-vH)/s,b=(vQ+vH)/s,lo=min(a,b),hi=max(a,b); float t0=max(max(lo.x,lo.y),0.),t1=min(min(hi.x,hi.y),1.),w=t1-t0; if(w<=0.) discard; float soft=mix(.03,.3,t0); gl_FragColor=vec4(0.,.012,.03,vA*smoothstep(0.,soft,w)*(1.-t0*.35)); }`];

  // Огни: iP — место и размер, iT — цвет и яркость середины. Плоские (iT.w<0) лежат на земле пятном света
  S.lights = [COMMON + `attribute float aV; attribute vec4 iP,iT; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp; varying vec2 vQ; varying vec4 vT; void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vT=iT; vec3 u=normalize(iP.xyz),a=normalize(cross(u,vec3(.3,.8,.5))); vec3 p=iP.xyz+(iT.w<0.?a*vQ.x+cross(u,a)*vQ.y:uRight*vQ.x+uUp*vQ.y)*iP.w; float l=distance(uCam,p); gl_Position=uVP*vec4(p+normalize(uCam-p)*(iT.w<0.?.05+l*.02:.12),1); }`,
    `varying vec2 vQ; varying vec4 vT; void main(){ float r=length(vQ); if(r>1.) discard; float k=1.-r; gl_FragColor=vec4(vT.rgb*(vT.w<0.?k*k*(1.+k):k*k*k*.5+vT.w*exp(-r*r*60.)*1.5),0.); }`];

  // Дым труб и пламя костров: клубы — функция времени. iP — откуда и масштаб, iT — три случайных числа и вид (0 дым, 1 пламя, 2 копоть, 3 струя воды, 4 искры, 8 радиоактивная дымка у самой земли, 9 пузыри в луже)
  S.smoke = [COMMON + `attribute float aV; attribute vec4 iP,iT; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uSun,uSky; uniform float uTime; varying vec2 vQ; varying vec4 vC;
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 u=normalize(iP.xyz),a=normalize(cross(u,vec3(.3,.8,.5))),b=cross(u,a),p=iP.xyz; float k=iT.w,s=iP.w,day=smoothstep(-.18,.25,dot(u,uSun)),z,fl=1.; vec3 lit=vec3(1.1,1.05,.98)*day+uSky*.25+.05;
  float L=k<.5?6.5:k<1.5?.75:k<2.5?9.:k<3.5?.9:k>10.5?3.4:k>9.5?17.:k>8.5?1.9:k>7.5?17.:1.6,t=fract(uTime/L+iT.x),e=iT.y-.5,g=iT.z-.5;
  if(k>10.5){ p+=a*(e*1.3+.12*sin(t*9.+iT.z*30.))*s+b*(g*1.3+.12*cos(t*8.+iT.y*30.))*s+u*(.35-1.15*t)*s; z=.035*s*(.35+.65*abs(sin(t*14.+iT.y*20.))); vC=vec4(mix(iT.y<.35?vec3(1.,.55,.62):iT.y<.7?vec3(1.,.95,.9):vec3(1.,.8,.35),vec3(1.),.1)*lit*.8,smoothstep(0.,.1,t)*(1.-smoothstep(.85,1.,t))); } // лепестки
  else if(k>8.5&&k<9.5){ float w=smoothstep(0.,.7,t); p+=a*e*1.7*s+b*g*1.7*s+u*(.03+.02*w)*s; z=(.02+.06*w*(.6+iT.z*.8))*s*step(t,.82); vC=vec4(vec3(.2,.85,.12)*(.5+.5*w),.55); }
  else if(k>7.5){ float w=sin(t*3.14159),h=(.5+.9*iT.z)*s; z=(1.05+.75*t)*h; fl=.3+.12*iT.y; p+=a*(e*2.3+.45*(t-.5)*sin(iT.z*40.))*s+b*(g*2.3+.45*(t-.5)*cos(iT.z*40.))*s; p+=u*(fl*z+.05*s+.25*t*s*iT.y); float l=distance(p,uCam); vC=vec4(k>9.5?vec3(.3,.35,.37)*(day*.95+.1)+vec3(.02,.03,.035):vec3(.17,.33,.075)*(day*.95+.1)+vec3(.03,.11,.012),w*.3*smoothstep(z*.6,z*2.2,l)); }
  else if(k<.5||k>1.5&&k<2.5){ float big=k<.5?1.:1.9; p+=u*t*L*.34*s*big+a*(t*t*1.6*big+e*t*.7)*s+b*(g*t*.8+sin(t*5.+iT.y*6.)*.08)*s; z=(.1+t*.55*big)*s; vC=vec4((k<.5?vec3(.62):vec3(.17,.155,.15))*lit,smoothstep(0.,.08,t)*(1.-t)*(k<.5?.34:.55)); }
  else if(k<1.5){ p+=u*t*.62*s+(a*e+b*g)*.42*s*(1.-t*.7); z=.17*s*(1.-t*.75); float q=smoothstep(0.,.15,t)*(1.-t); vC=vec4(mix(vec3(1.7,.95,.28),vec3(1.2,.17,.02),t)*q*1.3,0.); if(k>1.1){ z*=1.35; vC=vec4(mix(vec3(1.5,.62,.1),vec3(1.,.1,.01),t)*q*1.5,-q*.9); } }
  else if(k<3.5){ p+=u*(t*1.7-t*t*1.65)*s+(a*e+b*g)*t*1.1*s; z=.045*s; vC=vec4(vec3(.5,.62,.7)*lit*.8,.5); }
  else if(k<4.5||k>6.5){ p+=u*t*1.9*s+(a*e+b*g)*(.3+t)*s; z=.018*s; vC=vec4((k<5.?vec3(2.,.8,.2):vec3(.3,2.,.7))*(1.-t),0.); }
  else if(k<5.5){ p+=u*t*.8*s+(a*e+b*g)*.6*s*(1.-t*.5); z=.2*s*(1.-t*.7); vC=vec4(mix(vec3(1.7,.35,.16),vec3(.8,.02,.02),t)*smoothstep(0.,.15,t)*(1.-t)*1.2,0.); }
  else { p+=u*t*.35*s+(a*e+b*g)*(.4+t*1.4)*s; z=(.12+t*.3)*s; vC=vec4(vec3(.13,.13,.14)*lit,smoothstep(0.,.1,t)*(1.-t)*.6); }
  if(uGrade.a>0.) vC.rgb=mix(vC.rgb,mix(vec3(dot(vC.rgb,vec3(.32,.58,.1))),vC.rgb,.5)*uGrade.rgb,uGrade.a*.8);
  gl_Position=uVP*vec4(p+(uRight*vQ.x+uUp*vQ.y*fl)*z,1); }`,
    `varying vec2 vQ; varying vec4 vC; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float k=1.-r; vec3 c=vC.rgb; if(vC.a>0.) c=pow(1.-exp(-c*1.35),vec3(1./2.2)); gl_FragColor=vC.a>0.?vec4(c*vC.a*k,vC.a*k):vec4(c*k*k,-vC.a*k); }`];
  // --- свет орденов (js/orders.js). Всё идёт в режиме pre: яркий свет прибавляется к кадру, чёрный — закрывает его
  // Фигуры из света: iP — место и размер, iF — вперёд и растяжение вдоль него, iU — вверх и сила, iT — цвет и признак чёрного света
  // iT.w: растяжение вдоль верха, минус — чёрный свет. Под землю фигуры не уходят: вершина, попавшая ниже грунта или воды, ложится на них
  S.light = [COMMON + `attribute vec3 aP,aN; attribute vec4 aC,iP,iF,iU,iT;` + DRAPE + `varying vec3 vN,vP; varying vec4 vT; varying vec3 vA;
void main(){ vec3 u=normalize(iU.xyz),r=normalize(cross(u,iF.xyz)),f=cross(r,u),k=vec3(1.,abs(iT.w),iF.w>0.?iF.w:1.); mat3 m=mat3(r,u,f); vP=iP.xyz+m*(aP*k*iP.w); float l=length(vP),g=max(land(vP/l),uSeaR)+.07; if(l<g) vP*=g/l;
  vN=m*(aN/k); vT=vec4(iT.rgb,step(iT.w,0.)); vA=vec3(aC.a,iU.w,aP.y); gl_Position=uVP*vec4(vP,1); }`,
    `varying vec3 vN,vP,vA; varying vec4 vT; uniform vec3 uCam; uniform float uTime;
void main(){ float rim=1.-abs(dot(normalize(vN),normalize(uCam-vP))),r2=rim*rim,scan=.5+.5*sin(vA.z*22.-uTime*5.),hot=r2*rim,ed=max(vA.x,0.); // минус в яркости рёбер — это сияние вокруг тела: сквозь него видно хозяина
  if(vT.w>.5){ gl_FragColor=vec4((vec3(.006,.006,.012)+vT.rgb*(hot*.95+ed*.6))*vA.y,(vA.x<0.?.16+.5*r2:.74+.26*r2)*vA.y); return; }
  gl_FragColor=vec4((vT.rgb*(.17+.14*scan+1.05*r2+ed)+vec3(1.)*hot*.4)*vA.y,vA.y*(.22+.3*r2)); }`];
  // Волна света на земле и воде: iP — середина и радиус гребня, iF — ось и ширина шлейфа, iT — цвет и сила (минус — чёрный свет). aP: по кругу и поперёк, 1 — гребень
  S.wave = [COMMON + `attribute vec3 aP; attribute vec4 iP,iF,iT;` + DRAPE + `uniform vec3 uCam; varying float vK; varying vec4 vT;
void main(){ vec3 z=cross(iP.xyz,iF.xyz),d=normalize(iP.xyz+(iF.xyz*aP.x+z*aP.y)*(iP.w-(1.-aP.z)*iF.w)/uR); vec3 p=d*(max(land(d),uSeaR)+.08); float l=distance(uCam,p); vK=aP.z; vT=iT; gl_Position=uVP*vec4(p+d*l*.002+normalize(uCam-p)*(.06+l*.014),1); }`,
    `varying float vK; varying vec4 vT; void main(){ float a=abs(vT.w),e=smoothstep(1.,.93,vK),b=vK*vK*e,h=pow(vK,9.)*e; if(vT.w<0.){ gl_FragColor=vec4((vec3(.01,.01,.02)*b+vT.rgb*h*.9)*a,(b*.8+h*.15)*a); return; } gl_FragColor=vec4((vT.rgb*b*.5+mix(vT.rgb,vec3(1.),.45)*h*.8)*a,b*.12*a); }`];
  // Лучи, следы и молнии: отрезок от iP к iF, четвёртое число — полуширина. iU: яркость в начале и в конце, вид (2 — бегущие волны), сдвиг
  S.streak = [`attribute float aV; attribute vec4 iP,iF,iU,iT; uniform mat4 uVP; uniform vec3 uCam; varying vec3 vQ; varying vec4 vU,vT;
void main(){ vec2 q=vec2(mod(aV,2.)*2.-1.,floor(aV*.5)); vec3 d=iF.xyz-iP.xyz,p=mix(iP.xyz,iF.xyz,q.y); float w=max(mix(iP.w,iF.w,q.y),distance(uCam,p)*.0011); vQ=vec3(q,length(d)); vU=iU; vT=iT; gl_Position=uVP*vec4(p+normalize(cross(d,uCam-p)+vec3(1e-6))*q.x*w,1); }`,
    `varying vec3 vQ; varying vec4 vU,vT; uniform float uTime; void main(){ float k=1.-abs(vQ.x),a=mix(vU.x,vU.y,vQ.y); if(vU.z>1.5) a*=.6+.4*sin(vQ.y*vQ.z*2.2-uTime*9.+vU.w);
  if(vT.w>.5){ gl_FragColor=vec4(vT.rgb*smoothstep(0.,.3,k)*(1.-smoothstep(.3,.7,k))*.55*a,a*smoothstep(0.,.45,k)*.94); return; }
  gl_FragColor=vec4((vT.rgb*k*k*.7+mix(vT.rgb,vec3(1.),.6)*pow(k,6.)*.9)*a,0.); }`];
  // Светящиеся жилы на земле: aP — середина, aN — вбок, aC — поперёк -1..1, вдоль, сдвиг, полуширина в долях радиуса. Издалека линия не тоньше пикселя
  S.way = [COMMON + `attribute vec3 aP,aN; attribute vec4 aC;` + DRAPE + `uniform vec3 uCam; varying vec4 vQ;
void main(){ float k=uR/160.,l0=distance(uCam,aP*uR)/uR; vec3 d=normalize(aP+aN*aC.x*max(aC.w,l0*.0016)); float r=max(uR*(1.+textureCubeLod(uHeight,d,0.).r*uAmp)+det(d*uR)*step(50.,uR),uSeaR); vec3 p=d*(r+.06*k); float l=distance(uCam,p); vQ=vec4(aC.xyz,l/k); gl_Position=uVP*vec4(p+d*l*.002+normalize(uCam-p)*(.02*k+l*.013),1); }`,
    `varying vec4 vQ; uniform vec3 uCol; uniform float uTime,uDark,uFade; void main(){ if(uDark>1.5){ // лава: рваный край, тёмная корка по бокам, жар посередине медленно течёт
    float y=vQ.y,z=vQ.z*7.,w=.56+.17*sin(y*1.3+z)+.13*sin(y*2.9+z*1.7)+.08*sin(y*6.1+z*.6),q=1.-abs(vQ.x+.17*sin(y*1.9+z*1.3)+.07*sin(y*5.3+z))/w,hot=smoothstep(0.,.45,q),rim=smoothstep(-.55,-.1,q); if(rim<=0.) discard;
    gl_FragColor=vec4((mix(vec3(.75,.05,.002),vec3(1.5,.42,.04),smoothstep(.3,1.,q))*hot*(.8+.2*sin(y*.8-uTime*.9+z))+vec3(.016,.01,.009)*rim*(1.-hot))*uFade,max(hot,rim*.8)*uFade); return; }
  float k=1.-abs(vQ.x),run=mod(vQ.y*.045-uTime*.5+vQ.z,3.),a=(.5+1.3*exp(-run*3.))*uFade;
  if(uDark>.5){ gl_FragColor=vec4(uCol*pow(k,5.)*a*.8,smoothstep(0.,.5,k)*.8*uFade); return; } gl_FragColor=vec4((uCol*k*k*.55+mix(uCol,vec3(1.),.45)*pow(k,5.)*.6)*a,0.); }`];
  // Под водой далёкое не вырастает из точки, а проступает из мути уже в полный размер: vFd — насколько проступило
  const MELT = LITFS.replace('void main(){', 'varying float vFd;\nvoid lit0(){') + `
void main(){ lit0(); if(uWat.w>.5&&vFd<1.) gl_FragColor.rgb=mix(deepCol(normalize(vP-uCam),uCam,uSun),gl_FragColor.rgb,vFd); }`;
  // Рыбы, птицы, медузы: изгиб тела считает сама вершина. uMode: 0 хвост вбок, 1 взмах плавников, 2 пульс купола, 3 птица, 4 хвост вверх-вниз, 5 змея
  S.fish = [`attribute vec3 aP,aN; attribute vec4 aC,iP,iF; uniform mat4 uVP; uniform vec3 uCam; uniform int uMode; uniform float uAmp,uFar; varying vec3 vN,vC,vUp,vP; varying float vE,vFd;
void main(){ vec3 p=aP,n=aN; float w=.5-p.z,ph=iF.w,ax=abs(p.x);
  if(uMode==0){ float s=sin(ph-w*3.4)*uAmp; p.x+=s*w*w; n.z+=s*w*n.x*1.5; }
  else if(uMode==1){ p.y+=sin(ph-w*1.6)*uAmp*max(ax-.06,0.)*(.5+ax); }
  else if(uMode==2){ float s=sin(ph),k=1.+uAmp*s*(1.-smoothstep(-.1,.4,p.y)*.6); if(p.y>-.02) p.xz*=k; else { p.xz=p.xz*mix(k,1.,min(-p.y,1.))+vec2(sin(ph*.7+p.y*5.+p.x*4.),cos(ph*.6+p.y*4.+p.z*4.))*.13*-p.y; } p.y*=1.-uAmp*.5*s; }
  else if(uMode==3&&ph<0.){ /* сидит: крылья сложены вдоль спины */ float k=min(-ph,1.),o=max(ax-.09,0.); p.x=sign(p.x)*(min(ax,.09)+o*mix(1.,.05,k)); p.z-=o*.62*k; p.y+=k*(.03-o*.05)*step(.05,ax); }
  else if(uMode==3){ float s=sin(ph); p.y+=uAmp*max(ax-.05,0.)*(s+.25)-uAmp*.5*max(ax-.45,0.)*cos(ph); p.x*=1.-.18*abs(s)*step(.05,ax); p.y-=s*.06; }
  else if(uMode==4){ float s=sin(ph-w*2.2)*uAmp; p.y+=s*w*w; }
  else { float s=sin(ph-w*8.)*uAmp*(.25+w*.75); p.x+=s; }
  vec3 u0=normalize(iP.xyz),f=normalize(iF.xyz),r=normalize(cross(u0,f)),u=cross(f,r); mat3 m=mat3(r,u,f);
  vFd=uFar>0.?1.-smoothstep(uFar*.7,uFar,distance(uCam,iP.xyz)):1.; vP=iP.xyz+m*p*iP.w*(iP.w>4.?1.:smoothstep(.5+iP.w*.8,2.+iP.w*1.5,distance(uCam,iP.xyz))); vN=m*n; vC=aC.rgb; vE=aC.a; vUp=u0; gl_Position=uVP*vec4(vP,1); }`, MELT];
  // Кораллы и водоросли качаются на волне
  S.coral = [`attribute vec3 aP,aN; attribute vec4 aC,iP,iS,iT; uniform mat4 uVP; uniform float uTime,uSway,uTall; uniform vec3 uCam; varying vec3 vN,vC,vUp,vP; varying float vE,vFd;
void main(){ vec3 d=normalize(iP.xyz),a0=normalize(cross(d,abs(d.y)<.9?vec3(0,1,0):vec3(1,0,0))),b0=cross(d,a0),u=normalize(d+a0*iS.z+b0*iS.w); if(uTall>.5) u=d; vec3 a=normalize(cross(u,b0)),b=cross(u,a); float c=cos(iS.x),s=sin(iS.x); mat3 m=mat3(a*c+b*s,u,b*c-a*s);
  vFd=iT.a; float sc=iP.w,hz=clamp(dot(uCam-iP.xyz,d),0.,sc),nr=uTall>.5?smoothstep(1.2,3.,distance(uCam,iP.xyz+d*hz)):smoothstep(1.4+sc*.9,3.4+sc*1.6,distance(uCam,iP.xyz+d*hz)); // у самой камеры коралл сжимается, чтобы не заслонять корабль
  sc*=nr; float w=uTall>.5?1.7*nr:sc; vec3 p=aP; vec3 q=vec3(p.x*w,p.y*sc,p.z*w); float y=max(p.y,0.);
  float t1=sin(uTime*.8+iS.y*9.+dot(d,vec3(70.,50.,60.))),t2=cos(uTime*.63+iS.x+y*2.2); vP=iP.xyz+m*q+(a0*(t1+.4*sin(uTime*1.9+y*4.+iS.x))+b0*t2)*uSway*y*y*(uTall>.5?.38:.09*sc);
  vN=m*aN; vC=aC.rgb*iT.rgb; vE=aC.a; vUp=d; gl_Position=uVP*vec4(vP,1); }`, MELT];
  // Те же рыбы и кораллы, когда смотришь сквозь воду сверху. Рисуются после моря: точка остаётся на своём луче зрения, но глубину берёт
  // чуть ближе поверхности воды, так волна её не прячет. Чем толще вода над ней, тем она прозрачнее. Что из них заслоняют берег, причал и корабль,
  // решает разметка (…mark): до моря те же модели с настоящей глубиной помечают в трафарете точки, где их видно, и потом рисуются только по ним
  for (const k of ['fish', 'coral']) S[k + 'mark'] = [S[k][0], 'void main(){ gl_FragColor=vec4(0.); }'], S[k + 'top'] = [S[k][0].replace('void main(){', `uniform float uSeaR,uTemp; varying float vA,vDep;
void main(){`).replace('gl_Position=uVP*vec4(vP,1);', `{ vec3 rd=vP-uCam; float l=length(rd); rd/=l; float bq=dot(uCam,rd),D=bq*bq-dot(uCam,uCam)+uSeaR*uSeaR,ts=D>0.?min(-bq-sqrt(D),l):l; vec3 w0=normalize(uCam+rd*ts);
  float mu=max(-dot(rd,w0),0.),dep=max(uSeaR-length(vP),0.),m=min(.45/max(mu,.15),ts*.3); vDep=dep; float path=dep/sqrt(1.-(1.-mu*mu)*.565); // путь света в воде с преломлением, как у самого моря
  vA=vFd*exp(-path*.17)*(1.-smoothstep(11.,15.,dep))*(1.-.75*pow(1.-mu,4.))*(1.-smoothstep(54.,82.,l))*smoothstep(.2,.25,uTemp-pow(abs(w0.y),2.5)*.3); gl_Position=uVP*vec4(uCam+rd*(ts-m*(1.-.8*(l-ts)/(l-ts+12.))),1); }`),
    LITFS.replace('void main(){', 'varying float vA,vDep;\nvoid lit0(){') + `
void main(){ if(vA<.015) discard; lit0(); gl_FragColor=vec4(gl_FragColor.rgb*exp(-vDep*vec3(.11,.03,.02)),vA); }`];
  // Толща воды позади всего, косые лучи солнца и взвесь
  const RAY = `attribute float aV; uniform vec3 uRayX,uRayY,uRayZ; varying vec3 vW; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vW=uRayZ+uRayX*p.x+uRayY*p.y; gl_Position=vec4(p,.99999,1); }`;
  S.deep = [RAY, COMMON + VEIL + `varying vec3 vW; uniform vec3 uCam,uSun; void main(){ gl_FragColor=vec4(deepCol(normalize(vW),uCam,uSun),1.); }`];
  S.shafts = [RAY, COMMON + NZ + VEIL + `varying vec3 vW; uniform vec3 uCam,uSun; void main(){ vec3 rd=normalize(vW),up=normalize(uCam),rs=normalize(uSun+up*1.5); float R=uAir.z*uAir.x,day=smoothstep(-.05,.35,dot(up,uSun)),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),s=0.; if(day<.01) discard;
  for(int i=0;i<9;i++){ vec3 p=uCam+rd*(1.2+(float(i)+j)*1.9); float dep=R-length(p); if(dep<0.) break; vec3 q=p+rs*(dep/max(dot(rs,up),.3)); float n=nz(q*.55+uWT*vec3(.06,.04,-.05)).w+nz(q*1.35-uWT*vec3(.05,-.07,.04)).x*.6; s+=smoothstep(.16,.62,n)*exp(-dep*.09-float(i)*.13); }
  float mu=max(dot(rd,rs),0.); gl_FragColor=vec4((uWat.rgb*1.4+vec3(.05,.09,.09))*s*day*(.16+.5*mu*mu),0.); }`];
  S.motes = [COMMON + `attribute float aV; attribute vec3 aH,aG; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uCol; uniform float uTime,uBox,uSize,uAl; uniform int uKind; uniform vec3 uFall,uAim; uniform samplerCube uHeight; uniform float uR,uAmp,uSeaR; varying vec2 vQ; varying vec3 vC;
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; gl_Position=vec4(2,2,2,1); vC=vec3(0); vec3 dr=vec3(sin(uTime*.11+aG.x*40.),cos(uTime*.09+aG.y*40.),sin(uTime*.1+aG.z*40.))*.05; vec3 q=fract(aH-uCam/uBox+dr+uFall)-.5; vec3 p=uCam+q*uBox; float s=uSize*(.4+aG.x*aG.x*1.6),a=1.-smoothstep(.36,.5,length(q));
  if(uKind==1){ vec3 d=normalize(p); float g=uR*(1.+textureCubeLod(uHeight,d,0.).r*uAmp); if(g<uSeaR+.1) return; p=d*(g+.25+aG.y*aG.y*2.6+sin(uTime*.7+aG.z*30.)*.2); a*=pow(.5+.5*sin(uTime*(1.2+aG.x)+aG.y*40.),4.)*(1.-smoothstep(uBox*.3,uBox*.5,distance(p,uCam))); }
  else if(uKind==3){ a*=smoothstep(.6,2.5,distance(p,uCam)); vC=uCol*a*uAl; vec3 w=normalize(cross(uAim,p-uCam)); gl_Position=uVP*vec4(p+w*vQ.x*(.006+.0011*distance(p,uCam))+uAim*vQ.y*s,1); return; } // струи дождя вдоль полёта
  else if(uKind==2) a*=smoothstep(.5,2.,distance(p,uCam)); // то, что сыплется с неба: пепел, снег, пыль, искры
  else { float dep=uSeaR-length(p); if(dep<.05) return; a*=smoothstep(.3,1.4,distance(p,uCam)); }
  vC=uCol*a*uAl; gl_Position=uVP*vec4(p+(uRight*vQ.x+uUp*vQ.y)*s,1); }`,
    `varying vec2 vQ; varying vec3 vC; uniform vec3 uCol; uniform float uSolid; void main(){ float r=length(vQ); if(r>1.) discard; float k=1.-r; if(uSolid>.5){ gl_FragColor=vec4(uCol,vC.r/max(uCol.r,.001)*smoothstep(0.,.5,k)); return; } gl_FragColor=vec4(vC*(k*k+exp(-r*r*18.)),0.); }`];
  S.blob = [`attribute float aV; uniform mat4 uVP; uniform vec3 uC,uN; uniform vec2 uS; uniform vec3 uF; varying vec2 vQ; void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 a=normalize(cross(uN,uF)),b=cross(a,uN); gl_Position=uVP*vec4(uC+a*vQ.x*uS.x+b*vQ.y*uS.y,1); }`,
    `varying vec2 vQ; uniform float uAl; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; gl_FragColor=vec4(0.,.01,.02,(1.-r)*uAl); }`];

  // Трава и камни под ногами: ячейки вокруг камеры, координаты — из номера ячейки
  const COVER = COMMON + `
#ifdef SAGA
uniform samplerCube uLand;
#endif
attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aCell,aRnd; // клетка и случайные числа, посчитанные из её номера
uniform samplerCube uNormal; uniform float uSea,uLife,uTemp,uWet,uCells,uMax,uScale; uniform int uFaceI,uStone; uniform vec3 uCamP,uVegA,uVegB,uFlower,uRockA,uRockB;` + PLACE + PART + `
void main(){ vec3 r=vec3(aCell.zw,aRnd.x), r2=aRnd.yzw,vA=uVegA,vB=uVegB; float bald=0.;
  gl_Position=vec4(2,2,2,1); vN=vC=vUp=vP=vec3(0); vE=0.; vec3 d=faceDir(uFaceI,(aCell.xy+r.xy)/uCells*2.-1.);
  vec4 H=textureCubeLod(uHeight,d,0.); float base=uR*(1.+H.r*uAmp)+det(d*uR), far=distance(d*base,uCamP)/uMax; if(far>1.) return;
  float a=H.r-uSea; if(uWet>.5&&a<.02) return; vec3 nn=normalize(textureCubeLod(uNormal,d,0.).xyz*2.-1.); float slope=1.-dot(nn,d);
  float cover=uLife/3.*1.25-.12, veg=smoothstep(0.,.16,cover-(1.-smoothstep(.1,.75,H.g))*.75)*(1.-smoothstep(.42,.75,a))*(1.-smoothstep(.13,.28,slope))*step(.01,uLife);
#ifdef SAGA
  vec4 ti=textureCubeLod(uLand,d,0.); vA=ti.rgb*ti.rgb*1.5; vB=ti.rgb*ti.rgb*.62; bald=smoothstep(.12,.42,ti.a)+smoothstep(.72,.86,d.y); veg*=1.-min(bald,1.);
#endif
  float snow=1.-smoothstep(.16,.25,uTemp-max(a,0.)*.42-pow(abs(d.y),2.5)*.3); float sc=uScale*mix(.6,1.4,r2.x)*(1.-smoothstep(.65,1.,far));
  if(uStone==1){ if(r.z>.16||veg>.7&&r2.z>.2) return; vC=mix(uRockB,uRockA,r2.y)*aC.rgb; sc*=.4+r2.z*r2.z*1.6; }
  else { if(veg*(1.-snow)<r.z+.06||H.a>.2) return; vC=mix(vB,vA,smoothstep(.3,.75,H.b+r2.y*.25))*aC.rgb; if(r2.z>.955){ vC=mix(vC,uFlower,aC.a); sc*=1.25; } }
  vec3 p=aP; if(uStone==0) p.xz+=vec2(sin(uTime*1.7+dot(d,vec3(90.,40.,70.))*2.),cos(uTime*1.3+r.x*6.))*.16*p.y*p.y; place(d,r2.y*6.283,sc,-.015,p,uStone==1?aN:normalize(aN+vec3(0,1.6,0)),base); if(uStone==0) part(p.y*sc,.6); }`;
  S.cover = [COVER, LITFS]; S.sagacover = ['#define SAGA\n' + COVER, LITFS];

  // Извержения: частицы без состояния. Возраст каждой — функция времени, сила — та же ventPower, что в JS.
  // uKind: 0 фонтан лавы, 1 столб пепла, 2 гейзер, 3 вулканические бомбы, 4 дым за бомбами, 5 молния в пепле, 6 пыльный вихрь
  S.erupt = [COMMON + VEIL + `uniform mat4 uVP; uniform vec3 uO,uUpD,uRight,uUp,uCam,uSun,uSky,uTint; uniform float uTime,uPhase,uPeriod,uScale,uAtm,uTall,uHot,uLid; uniform int uKind; uniform vec3 uSh; attribute float aV; attribute vec3 aH,aG; varying vec2 vQ; varying vec4 vC,vA; varying vec3 vL,vS;
float env(float t){ float x=mod(t+uPhase,uPeriod)/uPeriod; return uKind==2||uKind==7?smoothstep(.55,.6,x)*(1.-smoothstep(.8,.95,x)):.25+.75*smoothstep(.35,.45,x)*(1.-smoothstep(.8,.98,x)); }
float h1(float x){ return fract(sin(x*91.7+uSh.x*37.)*4375.85); }
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 h=fract(aH+uSh),g=fract(aG+uSh.yzx); gl_Position=vec4(2,2,2,1); vC=vA=vec4(0); vL=vS=vec3(0);
  vec3 a=normalize(cross(uUpD,vec3(.3,.8,.5))),b=cross(uUpD,a),p,ax=uRight,ay=uUp; float s,sx=1.,day=smoothstep(-.18,.25,dot(uUpD,uSun)); vS=vec3(dot(uSun,uRight),dot(uSun,uUp),-dot(uSun,normalize(uO-uCam)));
  if(uKind==5){ float i=floor(aH.x*14.),y0=uTall*(.12+.3*h1(uSh.y*50.)),dy=uTall*.035; // ломаная: конец одного звена — начало следующего
    vec3 q0=uO+uUpD*(y0+i*dy)+(a*(h1(i+uSh.y*99.)-.5)+b*(h1(i+uSh.z*99.+31.)-.5))*uTall*.13,q1=uO+uUpD*(y0+(i+1.)*dy)+(a*(h1(i+1.+uSh.y*99.)-.5)+b*(h1(i+1.+uSh.z*99.+31.)-.5))*uTall*.13; vec3 e=q1-q0,w=normalize(cross(e,uCam-q0));
    p=mix(q0,q1,vQ.y*.5+.5)+w*vQ.x*(.25+.012*distance(uCam,q0))*(1.3-i/16.); vC=vec4(vec3(1.6,1.7,2.6)*uScale,0.); gl_Position=uVP*vec4(p,1); return; }
  if(uKind==6){ float u=fract(uTime*mix(.1,.2,h.y)+h.x),y=u*uTall,r=(.3+pow(u,1.7)*uTall*.17)*(.75+.5*g.x),an=h.z*6.283+uTime*(5.5-3.6*u); p=uO+uUpD*y+(a*(cos(an)*r+sin(uTime*.9+u*3.)*u*1.3)+b*(sin(an)*r+cos(uTime*.7+u*2.6)*u*1.3)); s=(.3+u*uTall*.1)*mix(.6,1.3,g.y);
    vC=vec4(uTint*(.35+1.9*day),.36*smoothstep(0.,.08,u)*(1.-smoothstep(.45,1.,u))*uScale); vL=vec3(g.x*30.,h.z*30.,uTime*.2); }
  else if(uKind==7){ float L=mix(1.6,3.2,h.y),u=fract(uTime/L+h.x),age=u*L,e=env(uTime-age); if(e<.04) return; float an=h.z*6.2831853; vec3 rad=a*cos(an)+b*sin(an); // морозный туман вокруг струи
    p=uO+uUpD*uTall*(.05+.85*mix(.4,1.,g.y)*e*(1.-(1.-u)*(1.-u)))+rad*(.2+u*uTall*.07*g.z)+a*age*age*.12; s=uTall*(.035+.075*u)*mix(.7,1.3,g.x); vC=vec4(uTint*(.35+2.6*day),.42*smoothstep(0.,.1,u)*(1.-smoothstep(.35,1.,u))*uScale); vL=vec3(g.x*30.,h.z*30.,age*.3); }
  else if(uKind==1){ float L=mix(17.,27.,h.y),u=fract(uTime/L+h.x),age=u*L,e=env(uTime-age); if(e<.05) return; // столб: быстро вверх, потом зонтиком в стороны и по ветру
    float top=uTall*(.45+.6*e)*mix(.72,1.08,g.x),k=1.-exp(-age*.21),y=top*k,um=smoothstep(.5,1.,k); float an=h.z*6.2831853; vec3 rad=a*cos(an)+b*sin(an);
    p=uO+uUpD*y+rad*(.4+y*.1*g.y+um*uTall*.3*u*(.35+g.z))+a*(age*age*.011*uTall*.045+age*.05); s=(.55+uTall*.028*(1.+age*.34)+um*uTall*.05)*mix(.75,1.25,g.z); float grow=smoothstep(0.,.05,u);
    vC=vec4(uTint*(.12+1.05*day)+uSky*.1*day,grow*(1.-smoothstep(.5,1.,u))*mix(.5,.92,e)); vL=vec3(g.x*40.,h.z*40.,age*.13); vA.a=uHot*exp(-age*.55)*1.5*e; s*=uScale; p=uO+(p-uO)*uScale; }
  else if(uKind==4){ float L=mix(3.4,6.,h.y),t=uTime-aG.x*.8,u=fract(t/L+h.x),age=u*L,e=env(t-age); if(e<.4||age+aG.x*.8>L) return; float an=h.z*6.2831853; vec3 rad=a*cos(an)+b*sin(an); float v=mix(9.,17.,g.y)*(.6+.4*e),sp=mix(1.5,6.5,g.z);
    p=uO+((uUpD*v+rad*sp)*age-uUpD*age*age*2.9)*uScale; s=(.28+aG.x*1.5)*uScale; vC=vec4(uTint*(.12+1.05*day),(1.-aG.x)*.6*smoothstep(0.,.1,u)); vL=vec3(h.x*40.,aG.x*9.,h.z*20.); vA.a=(1.-smoothstep(0.,.35,aG.x))*(1.-u)*1.4; }
  else { float L=uKind==3?mix(3.4,6.,h.y):uKind==0?mix(1.6,3.4,h.y):mix(.7,1.4,h.y),u=fract(uTime/L+h.x),age=u*L,e=env(uTime-age); if(e<.03+(uKind==0?g.x*.9:uKind==3?.4:0.)) return; float an=h.z*6.2831853; vec3 rad=a*cos(an)+b*sin(an);
    float v=(uKind==3?mix(9.,17.,g.y):uKind==0?mix(4.,12.,g.y*g.y):mix(3.,5.2,g.y))*(uKind==3?.6+.4*e:.55+.45*e),sp=uKind==3?mix(1.5,6.5,g.z):uKind==0?mix(.3,2.8,g.z):mix(.05,.5,g.z),gr=uKind==3?2.9:uKind==0?3.4:2.6; float c=1.-u;
    vec3 vel=uUpD*v+rad*sp-uUpD*age*2.*gr; p=uO+((uUpD*v+rad*sp)*age-uUpD*age*age*gr)*uScale; s=mix(.07,.2,g.x)*(uKind==0?1.1:.9)*(1.-u*.5)*uScale;
    if(uKind==3){ s=mix(.3,.62,g.x)*uScale; vC=vec4(mix(vec3(.9,.09,.01),vec3(3.,1.1,.22),c*c),1.); vL=vec3(g.x*30.,h.z*30.,h.x*30.); }
    else { vC=vec4(uKind==2&&uHot<.5?uTint*(.3+.9*day)*(.35+c):mix(vec3(1.5,.13,.02),vec3(2.6,1.3,.35),c*c)*(.4+c),0.); // брызги вытянуты вдоль полёта
      vec3 to=normalize(uCam-p),f=vel-to*dot(vel,to); float l=length(f); if(l>.01){ ay=f/l; ax=cross(ay,to); sx=.7; s*=1.; ay*=1.+min(l*.22,2.4); } } }
  float cap=1.-smoothstep(-s*1.2,s*.6,length(p)-uLid); if(vC.a>0.&&uKind!=3) vC.a*=cap; else vC*=cap; if(cap<=0.){ gl_Position=vec4(2,2,2,1); return; } /* выше дна туч дым — уже сами тучи */
  vec3 w=p+(ax*vQ.x*sx+ay*vQ.y)*s; vec3 v=p-uCam; float l=length(v); if(uAir.w>.01&&uKind!=0&&uKind!=2){ vec4 f=airAlong(uCam/uAir.x,v/l,l/uAir.x,uAir.y,uAir.z,uAtm*3.6,uSun,uSky,4,0.,.27)*uAir.w; vA.rgb=f.rgb; gl_Position=uVP*vec4(w,1); vC.rgb=outc(max(vC.rgb,0.),1.).rgb*(1.-f.a)+f.rgb; if(uKind==1||uKind==4) vA.a*=1.-f.a*.6; return; }
  if(vC.a>0.) vC.rgb=outc(vC.rgb,1.).rgb; gl_Position=uVP*vec4(w,1); }`,
    COMMON + NZ + `varying vec2 vQ; varying vec4 vC,vA; varying vec3 vL,vS; uniform int uKind;
void main(){ if(uKind==5){ float k=1.-abs(vQ.x); gl_FragColor=vec4(vC.rgb*(k*k*.5+smoothstep(.72,.95,k)*1.6),0.); return; }
  float r=dot(vQ,vQ); if(r>1.) discard; float k=1.-r;
  if(uKind==0||uKind==2){ gl_FragColor=vec4(vC.rgb*(k*k+smoothstep(.75,1.,k)),0.); return; }
  if(uKind==3){ float n=nz(vL+vec3(vQ*1.4,0.)).w+nz(vL+vec3(vQ*3.7,4.)).w*.5; if(r>.7+n*.5) discard; gl_FragColor=vec4(mix(vC.rgb*.16+.02,vC.rgb,smoothstep(.02,.3,abs(n)+.3-r*.4)),1.); return; }
  vec4 z=nz(vL+vec3(vQ*1.25,0.)),z2=nz(vL*1.7+vec3(vQ*3.1,0.)); float d=smoothstep(0.,.55,k+z.w*.75+z2.w*.4-.12); // клуб: рваный край, своя тень
  vec3 n=normalize(vec3(vQ+z.xy*.8+z2.xy*.4,sqrt(max(k,0.))+.25)); float li=.5+.55*dot(n,vS)+z2.w*.35; if(uKind>5) li=mix(li,1.,.62); vec3 c=vC.rgb*clamp(li,.28,1.25)+vec3(1.,.32,.06)*vA.a*(.55+z.w);
  float al=d*vC.a*smoothstep(0.,.32,k); gl_FragColor=vec4(c*al,al); }`];

  // --- кольца, орбиты, пояса, фон
  S.ring = [`attribute float aV; uniform mat4 uVP; uniform vec4 uModel; uniform vec3 uAx,uAz; uniform vec2 uRad; varying vec2 vR; varying vec3 vP;
void main(){ vec2 p=(vec2(mod(aV,2.),floor(aV*.5))*2.-1.)*uRad.y; vR=p; vP=(uAx*p.x+uAz*p.y); gl_Position=uVP*vec4(uModel.xyz+vP*uModel.w,1); }`, COMMON + `
varying vec2 vR; varying vec3 vP; uniform vec2 uRad; uniform vec3 uCol,uSun; uniform float uSeedF;
void main(){ float r=length(vR); if(r<uRad.x||r>uRad.y) discard; float n=gn(vec3(r*9.,uSeedF,1.))*.8+gn(vec3(r*37.,uSeedF,5.))*.5+.55;
  float a=n*smoothstep(uRad.x,uRad.x+.06,r)*(1.-smoothstep(uRad.y-.12,uRad.y,r)); float t=dot(vP,uSun); float sh=t<0.&&length(vP-uSun*t)<1.?.12:1.;
  gl_FragColor=outc(uCol*(.55+.7*n)*sh,clamp(a,0.,.85)); }`];
  S.orbit = [`attribute float aV; uniform mat4 uVP; uniform vec3 uC; uniform vec2 uO; varying float vA; void main(){ float a=aV/192.*6.2831853; vA=a; vec3 p=vec3(cos(a),sin(a)*sin(uO.y),sin(a)*cos(uO.y))*uO.x+uC; gl_Position=uVP*vec4(p,1); }`,
    `varying float vA; uniform vec4 uCol; uniform float uPh; void main(){ float t=fract((vA-uPh)/6.2831853); gl_FragColor=vec4(uCol.rgb,uCol.a*(.25+.75*t*t)); }`];
  S.belt = [COMMON + `uniform mat4 uVP; uniform vec4 uB; uniform float uTime,uPx; attribute vec3 aH,aG; varying vec3 vC;
void main(){ vec3 h=aH,g=aG; float r=uB.x+(h.x+g.x-1.)*uB.y; float a=h.y*6.2831853+uTime*.0242*pow(14./r,1.5);
  vec4 p=uVP*vec4(cos(a)*r,(h.z-.5)*uB.y*.35,sin(a)*r,1); gl_Position=p; gl_PointSize=clamp(uPx*(.05+.16*g.y*g.y)/p.w,1.,14.); vC=mix(vec3(.5,.42,.34),vec3(.75,.7,.62),g.z)*(.5+.5*g.y); }`,
    `varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; gl_FragColor=vec4(vC*(1.15-.6*(p.x*.5+p.y*.5+.5)),1); }`];
  S.sky = [COMMON + `uniform mat4 uVP; uniform float uPx,uFade; attribute vec3 aH,aG; varying vec3 vC;
void main(){ vec3 h=aH,g=aG; float y=h.x*2.-1.; if(g.x<.5) y*=y*y*.6+.05; float a=h.y*6.2831853,q=sqrt(1.-y*y);
  gl_Position=(uVP*vec4(cos(a)*q,y,sin(a)*q,0.)).xyww; float m=pow(h.z,9.); gl_PointSize=uPx*(1.1+3.2*m); vC=mix(vec3(1.,.72,.5),vec3(.7,.85,1.),g.y)*(.25+.75*m+.2*g.z)*uFade; }`,
    `varying vec3 vC; void main(){ float d=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(vC*smoothstep(1.,.1,d),0.); }`];
  S.nebula = [`attribute float aV; uniform vec3 uRayX,uRayY,uRayZ; varying vec3 vW; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vW=uRayZ+uRayX*p.x+uRayY*p.y; gl_Position=vec4(p,.99999,1); }`, COMMON + NZ + `
varying vec3 vW; uniform vec3 uSeed,uNA,uNB; uniform float uFade; void main(){ vec3 d=normalize(vW); float f=nfbm(d*1.7+uSeed+nz(d*2.+uSeed).x*.8,4)+.5, g=nfbm(d*2.6-uSeed,3)+.5;
  float b=exp(-d.y*d.y*7.); vec3 c=mix(uNA,uNB,smoothstep(.3,.7,g))*pow(max(f-.3,0.),2.)*(.07+.34*b); gl_FragColor=vec4(mix(vec3(.012,.02,.02),outc(c+vec3(.004,.007,.006),1.).rgb,uFade),1.); }`];

  S.glow = [`attribute float aV; uniform mat4 uVP; uniform vec3 uC,uRight,uUp; uniform float uS; varying vec2 vP; void main(){ vP=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; gl_Position=uVP*vec4(uC+(uRight*vP.x+uUp*vP.y)*uS,1); }`,
    `varying vec2 vP; uniform vec3 uCol; uniform float uCore; void main(){ float r=length(vP); if(r>1.) discard; float k=1.-r; float g=k*k*k*.55+uCore*exp(-r*r*60.)*1.6; gl_FragColor=vec4(uCol*g,0.); }`];

  S.ray = [`attribute float aV; uniform mat4 uVP; uniform vec3 uO,uUpD,uCam; uniform float uLen,uRad; varying vec2 vP; void main(){ vP=vec2(mod(aV,2.)*2.-1.,floor(aV*.5)); vec3 w=normalize(cross(uUpD,uCam-uO)); gl_Position=uVP*vec4(uO+uUpD*vP.y*uLen+w*vP.x*uRad*(1.+vP.y*.8),1); }`,
    `varying vec2 vP; uniform vec3 uCol; void main(){ float k=1.-abs(vP.x); gl_FragColor=vec4(uCol*(k*k*.5+pow(k,8.)*.8)*(1.-vP.y)*(1.-vP.y),0.); }`];

  // --- галактика
  S.stars = [`attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; uniform float uPx,uTime,uBloom,uFade; varying vec3 vC; varying float vS;
void main(){ gl_Position=uVP*vec4(aP,1); float s=clamp(uPx*aC.w/gl_Position.w,1.6*uPx/900.+1.2,64.); gl_PointSize=s; vS=s; float tw=.86+.14*sin(uTime*1.7+aP.x*13.+aP.z*7.);
  vC=mix(aC.rgb,vec3(.55,1.,.45),uBloom*.45)*tw*clamp(s/4.,.45,1.)*uFade; }`,
    `varying vec3 vC; varying float vS; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); float g=pow(max(1.-r,0.),2.6)*.9+smoothstep(.34,.12,r); float x=max(0.,1.-abs(p.x)*14.)*max(0.,1.-abs(p.y))+max(0.,1.-abs(p.y)*14.)*max(0.,1.-abs(p.x)); g+=x*.35*step(14.,vS); gl_FragColor=vec4(mix(vC,vec3(1),smoothstep(.3,.05,r)*.7)*g,0.); }`];
  S.disk = [`attribute float aV; uniform mat4 uVP; uniform float uR,uY; varying vec2 vP; void main(){ vec2 p=(vec2(mod(aV,2.),floor(aV*.5))*2.-1.)*uR; vP=p; gl_Position=uVP*vec4(p.x,uY,p.y,1); }`, COMMON + `
varying vec2 vP; uniform float uBloom,uDim,uLayer; void main(){ float r=length(vP); if(r>118.) discard; float a=atan(vP.y,vP.x);
  float n=fbm(vec3(vP*.045,2.+uLayer),5), n2=fbm(vec3(vP*.13,9.+uLayer*3.),4);
  float ph=a-log(max(r,2.)/7.)*${U.TWIST.toFixed(2)}+n*1.1; float arm=pow(.5+.5*cos(ph*${U.ARMS.toFixed(1)}),1.6);
  float fall=smoothstep(116.,35.,r); float d=arm*fall*(.45+n2*1.3)+exp(-r*r/160.)*1.5; float dust=smoothstep(.05,.35,n2+n*.4)*arm*.7;
  vec3 c=mix(vec3(.1,.34,.33),vec3(.62,.3,.2),smoothstep(.0,.35,n+.12)); c=mix(c,vec3(1.,.74,.42),exp(-r*r/420.)); c=mix(c,vec3(.32,.85,.22),uBloom*.65);
  gl_FragColor=vec4(max(c*d*(1.-dust*.6),0.)*.42*uDim,0.); }`];
})();
