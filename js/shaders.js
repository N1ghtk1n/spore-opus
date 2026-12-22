(function () {
  'use strict';
  const KS = window.KS, U = KS.U, S = KS.S = {};

  const COMMON = `
const float PI=3.14159265;
vec4 outc(vec3 c,float a){ c=1.-exp(-c*1.35); return vec4(pow(c,vec3(1./2.2)),a); }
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
    if(type==4.){ h=mix(h,s+edge*.02,1.-smoothstep(.5,1.,d)); continue; }
    d*=1.+edge*.5;
    if(type==0.){ h+=s*(d<1.?(d*d-1.)*.75:0.)+s*.42*exp(-pow((d-1.)*(d<1.?5.:2.6),2.)); }
    else if(type==1.){ float cone=s*pow(max(0.,1.-d),1.7); h+=cone; float cup=1.-smoothstep(.1,.17,d); h-=s*.4*cup;
      vec3 t1=normalize(cross(b.xyz,vec3(.31,.72,.62))),t2=cross(b.xyz,t1); float an=atan(dot(p,t2),dot(p,t1)); float str=abs(sin(an*2.5+float(i)+gn(p*16.)*1.6+d*2.)); // русла лавы по склонам
      float flow=(1.-smoothstep(.05,.2,str))*(1.-smoothstep(.55,1.,d)); lava=max(lava,max(cup,flow)); h-=flow*.025*s; }
    else { h+=s*(1.-smoothstep(.72,1.,d)); }
  }
  float dp=uSeaH-h; if(dp>0.) h-=dp*1.7*smoothstep(0.,.1,dp); // морское дно круто уходит вниз, берег остаётся на месте
  gl_FragColor=vec4(h, fbm(q*1.6+30.,4)*1.6+.5, fbm(q*5.+60.,3)*1.6+.5, lava);
}`];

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
uniform mat4 uVP; uniform vec4 uModel; uniform float uAmp,uLevel,uR,uWave,uTime; uniform vec3 uCam; uniform samplerCube uHeight;
varying vec3 vDir,vWorld; varying float vH;
void main(){
  vec2 uv=iNode.yz+aGrid.xy*iNode.w; vDir=faceDir(int(iNode.x),uv*2.-1.);
  float h=uLevel,add=0.; vH=0.;
  if(uLevel<-9.){ h=textureCubeLod(uHeight,vDir,0.).r; vH=h; if(uR>0.) add=det(vDir*uR)/uR; }
  else if(uWave>0.){ float dep=uLevel-textureCubeLod(uHeight,vDir,0.).r; vec3 p=vDir*uR; add=wav(p,uTime)*uWave*smoothstep(-.004,.03,dep)*(1.-smoothstep(70.,220.,distance(p,uCam)))/uR; vH=add*uR; }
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
  float dt=(t1-t0)/float(n), sum=0., lit=0., H=(top-1.)*thick; vec3 warm=vec3(0);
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

  S.terrain = [PATCH, COMMON + CLIMATE + NZ + VEIL + `
varying vec3 vDir,vWorld; varying float vH;
uniform samplerCube uHeight,uNormal; uniform vec3 uRockA,uRockB,uSand,uVegA,uVegB,uFlower,uWaterCol; uniform vec4 uShip; uniform float uDetail,uR;
void main(){
  vec3 d=normalize(vDir); vec4 H=textureCube(uHeight,d), N=textureCube(uNormal,d);
  vec3 n=normalize(N.xyz*2.-1.); float a=H.r-uSea, m=H.g, v=H.b, fine=0.;
  if(uDetail>0.){
    float dist=distance(vWorld,uCam), k=1.-smoothstep(60.,220.,dist), k2=1.-smoothstep(8.,45.,dist), k3=1.-smoothstep(2.,13.,dist);
    if(k2>0.){ vec4 z=nz(d*uR*5.3); fine+=z.w*.6*k2; n=normalize(n+z.xyz*.36*k2); }
    if(k3>0.){ vec4 z=nz(d*uR*19.); fine+=z.w*.5*k3; n=normalize(n+z.xyz*.3*k3); }
    if(k>0.){ vec4 z=nz(d*uR*1.5); fine+=(z.w*.7+z.x*z.y)*k; n=normalize(n+z.xyz*.32*k); }
  }
  v+=fine*.5; m+=fine*.18; float slope=1.-dot(n,d), cav=N.a;
  vec3 c=mix(uRockB,uRockA,smoothstep(.25,.8,v*.55+.5*smoothstep(-.4,.8,a)));
  c=mix(c,uRockB*.75,smoothstep(.12,.38,slope));
  c*=.72+.56*cav;
  float dry=smoothstep(.5,.72,uTemp)*(1.-smoothstep(.1,.5,a)); c=mix(c,uSand,dry*.7*(1.-smoothstep(.1,.3,slope)));
  c=mix(c,uSand,uWet*(1.-smoothstep(.015,.06,a+(v-.5)*.03)));
  // растительность: 1 — пятна, 3 — сплошной покров
  float cover=uLife/3.*1.25-.12;
  float veg=smoothstep(.0,.16,cover-(1.-smoothstep(.1,.75,m))*.75)*smoothstep(.02,.06,a)*(1.-smoothstep(.42,.75,a+(v-.5)*.3))*(1.-smoothstep(.16,.36,slope))*step(.01,uLife);
  vec3 vc=mix(uVegB,uVegA,smoothstep(.3,.75,v)); vc=mix(vc,uFlower,smoothstep(.7,.95,v)*smoothstep(.5,.7,m)*mix(.6,.16,uDetail)*step(1.5,uLife));
  c=mix(c,vc,veg);
  if(a<0.&&uWet>.5) c=mix(c,uWaterCol*.6,smoothstep(0.,-.25,a)*.7);
  float lt=localTemp(a,d,v);
  float snow=(1.-smoothstep(.16,.25,lt))*(1.-smoothstep(.25,.5,slope))*smoothstep(.12,.3,uAtm); c=mix(c,vec3(.86,.9,.95),snow);
  vec3 col=c*light(n,d);
  float hot=smoothstep(.78,.9,uTemp);
  if(hot>0.){ float crack=1.-smoothstep(0.,.055,abs(nz(d*13.+H.b*2.).w)); crack*=1.-smoothstep(-.02,.4,a); col+=vec3(2.6,.62,.09)*hot*(crack+(1.-smoothstep(-.03,.05,a))*.7)*(.8+.2*sin(uTime*1.3+v*20.)); }
  float act=smoothstep(.64,.74,uTemp)*H.a;
  if(act>.01){ float f=nz(d*uR*.55+vec3(0,uTime*.12,0)).w+nz(d*uR*1.9-uTime*.09).x*.5; col=mix(col,vec3(.03,.012,.01),act*.8); col+=vec3(3.2,.75,.09)*act*smoothstep(-.25,.45,f+.18)*(.85+.25*sin(uTime*1.7+v*9.)); }
  if(uShip.w>0.){ float r=distance(d,uShip.xyz)/uShip.w; col*=1.-.55*(1.-smoothstep(.25,1.,r)); }
  float rim=pow(1.-max(dot(normalize(uCam-vWorld),d),0.),3.); col+=uSky*rim*uAtm*.35*smoothstep(-.1,.4,dot(d,uSun))*(1.-uDetail);
  gl_FragColor=veil(outc(col,1.),vWorld,uCam,uSun,uSky,uAtm);
}`];

  S.sea = [PATCH, COMMON + CLIMATE + NZ + VEIL + `
varying vec3 vDir,vWorld; varying float vH; uniform samplerCube uHeight; uniform vec3 uWaterCol,uSand; uniform vec4 uShip; uniform float uDetail,uR,uWave;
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
  vec3 shallow=mix(uWaterCol*2.6+vec3(.02,.09,.08),uSand,.18); vec3 c=mix(shallow,uWaterCol*.55,sqrt(dd));
  float al=mix(.45,.96,smoothstep(0.,.4,dd));
  vec3 L=light(n,d); vec3 col=c*L;
  float fr=pow(1.-max(dot(view,n),0.),4.); col=mix(col,uSky*(.25+.75*day)*.8,fr*.6*uAtm);
  col+=vec3(1.4,1.25,1.)*pow(max(dot(n,normalize(uSun+view)),0.),160.)*day*(1.-ice)*1.3;
  float fz=nz(d*uR*1.3+uTime*.2).w, roll=sin(depth*210.+uTime*1.25+fz*2.2); // прибой катится к берегу
  float foam=(1.-smoothstep(.0,.016,depth+fz*.007)); foam=max(foam,smoothstep(.72,1.,roll)*(1.-smoothstep(.012,.06,depth))*(.55+fz)); vec4 z2=nz(d*uR*3.4+uTime*.3); foam=max(foam,smoothstep(.09,.19,vH+fz*.03)*smoothstep(-.02,.3,z2.w+nz(d*uR*11.).x*.6)*(1.-smoothstep(30.,110.,cd))*.8); foam*=(1.-hot); col+=foam*L*.5; al=max(al,foam*.9);
  if(ice>0.){ vec3 ic=vec3(.7,.82,.9)*(.85+.3*H.b); ic-=.22*(1.-smoothstep(0.,.03,abs(nz(d*22.).w))); col=mix(col,ic*light(d,d),ice); } al=mix(al,.97,ice);
  if(hot>0.){ float f=nfbm(d*9.+uTime*.02,4); vec3 lava=mix(vec3(.12,.02,.01),vec3(3.2,.8,.1),smoothstep(-.12,.2,f+nz(d*30.+uTime*.05).w*.12)); col=mix(col,lava,hot); al=mix(al,1.,hot); }
  if(uShip.w>0.){ float r=distance(d,uShip.xyz)/uShip.w; col*=1.-.4*(1.-smoothstep(.25,1.,r)); }
  gl_FragColor=veil(outc(col,al*uWet),vWorld,uCam,uSun,uSky,uAtm);
}`];

  // Объёмные облака: луч идёт сквозь слой между двумя сферами и на каждом шаге спрашивает плотность.
  // Сетка сферы нужна только чтобы запустить луч и чтобы деревья и горы заслоняли облака.
  S.clouds = [PATCH, COMMON + CLIMATE + NZ + VEIL + `
varying vec3 vDir,vWorld; uniform samplerCube uWeather; uniform vec3 uFocus; uniform float uCover,uClear,uFade,uLo,uHi,uDetail; uniform int uSteps,uTop;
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
    float m=dot(d,uSun), day=smoothstep(-.2,.3,m), sun=exp(-sh*1.9)*(.55+.45*h);
    vec3 warm=mix(vec3(1.35,.72,.42),vec3(1.3,1.25,1.18),smoothstep(0.,.4,m)); vec3 c=(warm*sun*1.05+uSky*.35*(.4+.6*h)+.1)*day+vec3(.035,.045,.07)*(.5+.5*h);
    float a=1.-exp(-den*dt/th*7.); sum+=c*a*T; tm+=t*a*T; T*=1.-a; }
  float al=1.-T; if(al<.01) discard; tm/=al; al*=uFade; if(uTop==2) al*=1.-smoothstep(th*12.,th*40.,r0<uLo?t0:b1-b0)*.8;
  gl_FragColor=veil(outc(sum/(1.-T),al),uCam+rd*tm*uModel.w,uCam,uSun,uSky,uAtm);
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
  S.atmo = [`attribute float aV; uniform mat4 uVP; uniform vec4 uModel; uniform vec3 uCam,uRight,uUp,uRayX,uRayY,uRayZ; uniform int uFullscreen; varying vec3 vW;
void main(){ vec2 p=vec2(mod(aV,2.),floor(aV*.5))*2.-1.;
  if(uFullscreen==1){ vW=uCam+(uRayZ+uRayX*p.x+uRayY*p.y)*uModel.w*4.; gl_Position=vec4(p,1,1); }
  else { vec3 t=normalize(uCam-uModel.xyz); vW=uModel.xyz+t*uModel.w*1.16+(uRight*p.x+uUp*p.y)*uModel.w*1.3; gl_Position=uVP*vec4(vW,1); } }`, COMMON + AIR + `
varying vec3 vW; uniform vec4 uModel; uniform vec3 uCam,uSun,uSky; uniform float uAtm,uTop,uSeaR,uSurf; uniform int uFullscreen;
void main(){
  vec3 ro=(uCam-uModel.xyz)/uModel.w, rd=normalize(vW-uCam); float b=dot(ro,rd), rr=dot(ro,ro), P=b*b-rr+uSeaR*uSeaR, tm=1e9, open=1.; if(P>0.){ float t=-b-sqrt(P); if(t>0.){ tm=t; open=0.; } }
  // с земли дневное небо гуще: воздух над головой рассеивает сильнее, чем кажется из космоса
  float lowK=uFullscreen==1?1.-smoothstep(.1,1.1,(sqrt(rr)-uSeaR)/(uTop-uSeaR)):0., boost=1.+11.*lowK*mix(1.,.3,smoothstep(.0,.6,1.-abs(b)/sqrt(rr)));
  gl_FragColor=airAlong(ro,rd,tm,uTop,uSeaR,uAtm*3.6*boost,uSun,uSky,8,open,mix(.27,.55,lowK))*mix(uSurf,1.,open); if(gl_FragColor.a<=0.) discard;
}`];

  // --- объекты: корабль, растения, кристаллы
  const LITFS = COMMON + VEIL + `
varying vec3 vN,vC,vUp,vP; varying float vE; uniform vec3 uSun,uSky,uCam; uniform float uAtm,uGlow,uAlpha,uFlat,uShade,uGloss; uniform vec3 uTintBad;
void main(){ if(uShade>.5){ gl_FragColor=vec4(0.,.01,.02,vE*.42*(1.-smoothstep(60.,140.,distance(vP,uCam)))); return; } if(uGlow>.5){ gl_FragColor=vec4(vC*uAlpha*vE,0.); return; }
  vec3 n=normalize(vN), v=normalize(uCam-vP); float day=uFlat>.5?1.:smoothstep(-.18,.25,dot(vUp,uSun));
  float dif=max(dot(n,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm));
  vec3 c=vC*(vec3(1.3,1.2,1.05)*dif*day+amb)+vC*vE*(4.2-1.8*day); c+=pow(1.-max(dot(n,v),0.),3.)*(.03+vC*.22)*(day+.25);
  c+=pow(max(dot(n,normalize(uSun+v)),0.),50.)*.35*day;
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
  S.props = [COMMON + `attribute vec3 aP; attribute vec3 aN; attribute vec4 aC;
attribute vec4 iD; attribute vec4 iT; attribute vec4 iS;
uniform float uSeaH;` + PLACE + `
void main(){ float h=max(textureCubeLod(uHeight,iD.xyz,0.).r,uSeaH); vC=aC.rgb*iT.rgb; vE=aC.a*iT.a*(.75+.25*sin(uTime*2.+iS.y*7.));
  place(iD.xyz,iS.y+iS.z*uTime,iD.w,iS.x,aP,aN,uR*(1.+h*uAmp)+det(iD.xyz*uR)); }`, LITFS];

  // Лес не хранится: место дерева — функция его номера (R.Grove), сюда приходят только видимые
  S.flora = [COMMON + `attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec3 aDir,aRnd;
uniform samplerCube uNormal; uniform float uSea,uLife,uTemp,uWet; uniform int uKind; uniform vec3 uCamP; uniform float uScale,uShade; uniform vec3 uZone; uniform float uFar;` + PLACE + `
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
  place(d,r.z*6.283,sc,-.06,p,aN,uR*(1.+H.r*uAmp)+det(d*uR)); }`, LITFS];

  // Существа: каждая вершина тянется за четырьмя ближайшими костями
  S.skin = [`attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aB; attribute vec4 aW;
uniform mat4 uVP,uM; uniform vec4 uB[${KS.C.RULE.bones * 3}]; uniform vec3 uUpV,uDye; uniform float uTone; varying vec3 vN,vC,vUp,vP; varying float vE;
void main(){ vec4 p=vec4(aP,1); vec3 q=vec3(0),n=vec3(0);
  { int b=int(aB.x+.5)*3; q+=aW.x*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.x*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.y+.5)*3; q+=aW.y*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.y*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.z+.5)*3; q+=aW.z*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.z*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  { int b=int(aB.w+.5)*3; q+=aW.w*vec3(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p)); n+=aW.w*vec3(dot(uB[b].xyz,aN),dot(uB[b+1].xyz,aN),dot(uB[b+2].xyz,aN)); }
  vec4 w=uM*vec4(q,1); vP=w.xyz; vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*n; vC=aC.a<-.5?aC.rgb*uDye:aC.rgb*(uTone>0.?uTone:1.); vE=max(aC.a,0.); vUp=uUpV; gl_Position=uVP*w; }`, LITFS];

  // --- поселения. Копии одной модели: iP — место и размер, iF — вперёд, iU — вверх и доля горящих окон, iT — краска.
  // Если iP короче двух единиц, это направление от центра планеты: высоту земли шейдер находит сам
  const DRAPE = `uniform mat4 uVP; uniform samplerCube uHeight; uniform float uR,uAmp,uSeaR; float land(vec3 d){ return uR*(1.+textureCubeLod(uHeight,d,0.).r*uAmp)+det(d*uR); }
`;
  S.town = [COMMON + `attribute vec3 aP,aN; attribute vec4 aC,iP,iF,iU,iT;` + DRAPE + `varying vec3 vN,vC,vUp,vP; varying float vE,vG;
void main(){ vec3 u=normalize(iU.xyz),r=normalize(cross(u,iF.xyz)),f=cross(r,u),o=iP.xyz; float s=iP.w; if(dot(o,o)<4.) o*=land(o); mat3 m=mat3(r,u,f);
  vP=o+m*(aP*s); vN=m*aN; vUp=normalize(o); vC=aC.rgb; vE=0.; vG=0.; float g=aC.a;
  if(g<-.5) vC*=iT.rgb; else if(g>.3&&g<2.){ float on=g<.9?0.:step(fract(g)*.97+.012,iU.w); vC=mix(vec3(.045,.065,.085),vC,on); vE=on*.62; vG=1.-on; } else if(g>=2.) vE=(g-1.)*.55;
  if(iT.w>.5) vC*=mix(.55,1.,smoothstep(-.1,.55,aP.y)); gl_Position=uVP*vec4(vP,1); }`, LITFS.replace(/uGloss/g, 'vG').replace(',vG; uniform vec3 uTintBad;', '; varying float vG; uniform vec3 uTintBad;')];

  // Улицы лежат на рельефе лентами. aC: поперёк -1..1, вдоль, вид покрытия, ширина (минус — между городами: над водой это мост)
  S.road = [COMMON + `attribute vec3 aP; attribute vec4 aC;` + DRAPE + `uniform vec3 uCam; varying vec3 vP; varying vec4 vQ;
void main(){ vec3 d=aP; float r=land(d); if(aC.w<0.&&uSeaR>0.) r=max(r,uSeaR+.32); vQ=vec4(aC.xyz,abs(aC.w)); vP=d*(r+.045+(aC.z>7.5?.05:0.)); float l=distance(uCam,vP); gl_Position=uVP*vec4(vP+d*l*.0016+normalize(uCam-vP)*(.015+l*.013),1); }`,
  COMMON + VEIL + NZ + `varying vec3 vP; varying vec4 vQ; uniform vec3 uCam,uSun,uSky; uniform float uAtm;
void main(){ vec3 d=normalize(vP); float l=distance(uCam,vP),near=1.-smoothstep(10.,38.,l),k=vQ.z,a=1.,e=abs(vQ.x); vec2 q=vec2(vQ.x*vQ.w*.5,vQ.y); vec4 n1=nz(vP*1.9),n2=nz(vP*9.); vec3 c;
  if(k<.5){ c=mix(vec3(.2,.13,.075),vec3(.29,.2,.12),n1.w*.5+.5)*(1.+n2.w*.22*near); a=1.-smoothstep(.55,1.,e+n1.w*.4); }
  else if(k<2.5){ float z=k<1.5?4.2:6.5; vec2 p=q*z; p.x+=mod(floor(p.y),2.)*.5; vec2 g=abs(fract(p)-.5),id=floor(p); float h=fract(sin(dot(id,vec2(12.9,78.2)))*437.5),m=smoothstep(.5,.38,max(g.x,g.y)); c=(k<1.5?vec3(.24,.215,.19):vec3(.125,.12,.125))*(.75+.5*h*near)*mix(1.,.45+.55*m,near); c*=1.+n1.w*.25; if(k<1.5) a=1.-smoothstep(.86,1.,e+n1.w*.12); }
  else if(k<3.5) c=vec3(.052,.053,.058)*(1.+n1.w*.3+n2.w*.25*near);
  else if(k<4.5){ vec2 g=abs(fract(q*2.4)-.5); c=vec3(.33,.32,.31)*(1.+n1.w*.14)*mix(1.,.68+.32*smoothstep(.5,.45,max(g.x,g.y)),near); }
  else if(k<5.5) c=vec3(.62,.62,.58)*(1.+n2.w*.2);
  else if(k<6.5){ c=vec3(.17,.155,.14)*(1.+n2.w*.7); if(e<.72&&fract(vQ.y*2.3)<.42) c=vec3(.085,.055,.035)*(1.+n2.w*.3); a=1.-smoothstep(.8,1.,e+n1.w*.2); }
  else if(k<7.5) c=vec3(.21,.13,.07)*(.8+.35*step(.12,fract(vQ.y*3.)));
  else c=vec3(.4,.4,.43);
  float day=smoothstep(-.18,.25,dot(d,uSun)),dif=max(dot(d,uSun)*.8+.2,0.); vec3 amb=mix(vec3(.12,.13,.18),uSky*.4+.12,day*(.4+.6*uAtm)); c*=vec3(1.3,1.2,1.05)*dif*day+amb; if(a<.02) discard; gl_FragColor=veil(outc(c,a),vP,uCam,uSun,uSky,uAtm); }`];

  // Тень дома или жителя: коробка, протянутая от солнца по земле. iP — место и полуширина, iF — вперёд и полудлина, iU.x — высота, iU.y — сила
  S.cast = [COMMON + `attribute vec3 aP; attribute vec4 iP,iF,iU;` + DRAPE + `uniform vec3 uCam,uSun; varying vec2 vQ,vS,vH; varying float vA;
void main(){ vec3 u=iP.xyz,r=normalize(cross(u,iF.xyz)),f=cross(r,u); vH=vec2(iP.w,iF.w); float sy=dot(uSun,u); vS=-vec2(dot(uSun,r),dot(uSun,f))/max(sy,.34)*iU.x; vec2 lo=min(-vH,-vH+vS)-.1,hi=max(vH,vH+vS)+.1; vQ=mix(lo,hi,aP.xz*.5+.5); vec3 d=normalize(u*uR+r*vQ.x+f*vQ.y); vec3 p=d*(land(d)+.03); float l=distance(uCam,p); vA=iU.y*smoothstep(-.02,.2,sy); gl_Position=uVP*vec4(p+d*l*.002+normalize(uCam-p)*(.02+l*.015),1); }`,
  `varying vec2 vQ,vS,vH; varying float vA; void main(){ vec2 s=vS+vec2(1e-4),a=(vQ-vH)/s,b=(vQ+vH)/s,lo=min(a,b),hi=max(a,b); float t0=max(max(lo.x,lo.y),0.),t1=min(min(hi.x,hi.y),1.),w=t1-t0; if(w<=0.) discard; float soft=mix(.03,.3,t0); gl_FragColor=vec4(0.,.012,.03,vA*smoothstep(0.,soft,w)*(1.-t0*.35)); }`];

  // Огни: iP — место и размер, iT — цвет и яркость середины. Плоские (iT.w<0) лежат на земле пятном света
  S.lights = [COMMON + `attribute float aV; attribute vec4 iP,iT; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp; varying vec2 vQ; varying vec4 vT; void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vT=iT; vec3 u=normalize(iP.xyz),a=normalize(cross(u,vec3(.3,.8,.5))); vec3 p=iP.xyz+(iT.w<0.?a*vQ.x+cross(u,a)*vQ.y:uRight*vQ.x+uUp*vQ.y)*iP.w; float l=distance(uCam,p); gl_Position=uVP*vec4(p+normalize(uCam-p)*(iT.w<0.?.05+l*.02:.12),1); }`,
    `varying vec2 vQ; varying vec4 vT; void main(){ float r=length(vQ); if(r>1.) discard; float k=1.-r; gl_FragColor=vec4(vT.rgb*(vT.w<0.?k*k*(1.+k):k*k*k*.5+vT.w*exp(-r*r*60.)*1.5),0.); }`];

  // Дым труб и пламя костров: клубы — функция времени. iP — откуда и масштаб, iT — три случайных числа и вид (0 дым, 1 пламя, 2 копоть, 3 струя воды, 4 искры)
  S.smoke = [COMMON + `attribute float aV; attribute vec4 iP,iT; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uSun,uSky; uniform float uTime; varying vec2 vQ; varying vec4 vC;
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 u=normalize(iP.xyz),a=normalize(cross(u,vec3(.3,.8,.5))),b=cross(u,a),p=iP.xyz; float k=iT.w,s=iP.w,day=smoothstep(-.18,.25,dot(u,uSun)),z; vec3 lit=vec3(1.1,1.05,.98)*day+uSky*.25+.05;
  float L=k<.5?6.5:k<1.5?.75:k<2.5?9.:k<3.5?.9:1.6,t=fract(uTime/L+iT.x),e=iT.y-.5,g=iT.z-.5;
  if(k<.5||k>1.5&&k<2.5){ float big=k<.5?1.:1.9; p+=u*t*L*.34*s*big+a*(t*t*1.6*big+e*t*.7)*s+b*(g*t*.8+sin(t*5.+iT.y*6.)*.08)*s; z=(.1+t*.55*big)*s; vC=vec4((k<.5?vec3(.62):vec3(.17,.155,.15))*lit,smoothstep(0.,.08,t)*(1.-t)*(k<.5?.34:.55)); }
  else if(k<1.5){ p+=u*t*.62*s+(a*e+b*g)*.42*s*(1.-t*.7); z=.17*s*(1.-t*.75); vC=vec4(mix(vec3(1.7,.95,.28),vec3(1.2,.17,.02),t)*smoothstep(0.,.15,t)*(1.-t)*1.3,0.); }
  else if(k<3.5){ p+=u*(t*1.7-t*t*1.65)*s+(a*e+b*g)*t*1.1*s; z=.045*s; vC=vec4(vec3(.5,.62,.7)*lit*.8,.5); }
  else { p+=u*t*1.9*s+(a*e+b*g)*(.3+t)*s; z=.018*s; vC=vec4(vec3(2.,.8,.2)*(1.-t),0.); }
  gl_Position=uVP*vec4(p+(uRight*vQ.x+uUp*vQ.y)*z,1); }`,
    `varying vec2 vQ; varying vec4 vC; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float k=1.-r; vec3 c=vC.rgb; if(vC.a>0.) c=pow(1.-exp(-c*1.35),vec3(1./2.2)); gl_FragColor=vC.a>0.?vec4(c*vC.a*k,vC.a*k):vec4(c*k*k,0.); }`];
  // Рыбы, птицы, медузы: изгиб тела считает сама вершина. uMode: 0 хвост вбок, 1 взмах плавников, 2 пульс купола, 3 птица, 4 хвост вверх-вниз, 5 змея
  S.fish = [`attribute vec3 aP,aN; attribute vec4 aC,iP,iF; uniform mat4 uVP; uniform vec3 uCam; uniform int uMode; uniform float uAmp; varying vec3 vN,vC,vUp,vP; varying float vE;
void main(){ vec3 p=aP,n=aN; float w=.5-p.z,ph=iF.w,ax=abs(p.x);
  if(uMode==0){ float s=sin(ph-w*3.4)*uAmp; p.x+=s*w*w; n.z+=s*w*n.x*1.5; }
  else if(uMode==1){ p.y+=sin(ph-w*1.6)*uAmp*max(ax-.06,0.)*(.5+ax); }
  else if(uMode==2){ float s=sin(ph),k=1.+uAmp*s*(1.-smoothstep(-.1,.4,p.y)*.6); if(p.y>-.02) p.xz*=k; else { p.xz=p.xz*mix(k,1.,min(-p.y,1.))+vec2(sin(ph*.7+p.y*5.+p.x*4.),cos(ph*.6+p.y*4.+p.z*4.))*.13*-p.y; } p.y*=1.-uAmp*.5*s; }
  else if(uMode==3){ float s=sin(ph); p.y+=uAmp*max(ax-.05,0.)*(s+.25)-uAmp*.5*max(ax-.45,0.)*cos(ph); p.x*=1.-.18*abs(s)*step(.05,ax); p.y-=s*.06; }
  else if(uMode==4){ float s=sin(ph-w*2.2)*uAmp; p.y+=s*w*w; }
  else { float s=sin(ph-w*8.)*uAmp*(.25+w*.75); p.x+=s; }
  vec3 u0=normalize(iP.xyz),f=normalize(iF.xyz),r=normalize(cross(u0,f)),u=cross(f,r); mat3 m=mat3(r,u,f);
  vP=iP.xyz+m*p*iP.w*(iP.w>4.?1.:smoothstep(.5+iP.w*.8,2.+iP.w*1.5,distance(uCam,iP.xyz))); vN=m*n; vC=aC.rgb; vE=aC.a; vUp=u0; gl_Position=uVP*vec4(vP,1); }`, LITFS];
  // Кораллы и водоросли качаются на волне
  S.coral = [`attribute vec3 aP,aN; attribute vec4 aC,iP,iS,iT; uniform mat4 uVP; uniform float uTime,uSway,uTall; uniform vec3 uCam; varying vec3 vN,vC,vUp,vP; varying float vE;
void main(){ vec3 d=normalize(iP.xyz),a0=normalize(cross(d,abs(d.y)<.9?vec3(0,1,0):vec3(1,0,0))),b0=cross(d,a0),u=normalize(d+a0*iS.z+b0*iS.w); if(uTall>.5) u=d; vec3 a=normalize(cross(u,b0)),b=cross(u,a); float c=cos(iS.x),s=sin(iS.x); mat3 m=mat3(a*c+b*s,u,b*c-a*s);
  float sc=iP.w*iT.a,hz=clamp(dot(uCam-iP.xyz,d),0.,sc),nr=uTall>.5?smoothstep(1.2,3.,distance(uCam,iP.xyz+d*hz)):smoothstep(1.4+sc*.9,3.4+sc*1.6,distance(uCam,iP.xyz+d*hz)); // у самой камеры коралл сжимается, чтобы не заслонять корабль
  sc*=nr; float w=uTall>.5?1.7*iT.a*nr:sc; vec3 p=aP; vec3 q=vec3(p.x*w,p.y*sc,p.z*w); float y=max(p.y,0.);
  float t1=sin(uTime*.8+iS.y*9.+dot(d,vec3(70.,50.,60.))),t2=cos(uTime*.63+iS.x+y*2.2); vP=iP.xyz+m*q+(a0*(t1+.4*sin(uTime*1.9+y*4.+iS.x))+b0*t2)*uSway*y*y*(uTall>.5?.38:.09*sc);
  vN=m*aN; vC=aC.rgb*iT.rgb; vE=aC.a; vUp=d; gl_Position=uVP*vec4(vP,1); }`, LITFS];
  // Толща воды позади всего, косые лучи солнца и взвесь
  const RAY = `attribute float aV; uniform vec3 uRayX,uRayY,uRayZ; varying vec3 vW; void main(){ vec2 p=vec2(aV==1.?3.:-1.,aV==2.?3.:-1.); vW=uRayZ+uRayX*p.x+uRayY*p.y; gl_Position=vec4(p,.99999,1); }`;
  S.deep = [RAY, COMMON + VEIL + `varying vec3 vW; uniform vec3 uCam,uSun; void main(){ gl_FragColor=vec4(deepCol(normalize(vW),uCam,uSun),1.); }`];
  S.shafts = [RAY, COMMON + NZ + VEIL + `varying vec3 vW; uniform vec3 uCam,uSun; void main(){ vec3 rd=normalize(vW),up=normalize(uCam),rs=normalize(uSun+up*1.5); float R=uAir.z*uAir.x,day=smoothstep(-.05,.35,dot(up,uSun)),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),s=0.; if(day<.01) discard;
  for(int i=0;i<9;i++){ vec3 p=uCam+rd*(1.2+(float(i)+j)*1.9); float dep=R-length(p); if(dep<0.) break; vec3 q=p+rs*(dep/max(dot(rs,up),.3)); float n=nz(q*.55+uWT*vec3(.06,.04,-.05)).w+nz(q*1.35-uWT*vec3(.05,-.07,.04)).x*.6; s+=smoothstep(.16,.62,n)*exp(-dep*.09-float(i)*.13); }
  float mu=max(dot(rd,rs),0.); gl_FragColor=vec4((uWat.rgb*1.4+vec3(.05,.09,.09))*s*day*(.16+.5*mu*mu),0.); }`];
  S.motes = [COMMON + `attribute float aV; attribute vec3 aH,aG; uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uCol; uniform float uTime,uBox,uSize,uAl; uniform int uKind; uniform samplerCube uHeight; uniform float uR,uAmp,uSeaR; varying vec2 vQ; varying vec3 vC;
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; gl_Position=vec4(2,2,2,1); vC=vec3(0); vec3 dr=vec3(sin(uTime*.11+aG.x*40.),cos(uTime*.09+aG.y*40.),sin(uTime*.1+aG.z*40.))*.05; vec3 q=fract(aH-uCam/uBox+dr)-.5; vec3 p=uCam+q*uBox; float s=uSize*(.4+aG.x*aG.x*1.6),a=1.-smoothstep(.36,.5,length(q));
  if(uKind==1){ vec3 d=normalize(p); float g=uR*(1.+textureCubeLod(uHeight,d,0.).r*uAmp); if(g<uSeaR+.1) return; p=d*(g+.25+aG.y*aG.y*2.6+sin(uTime*.7+aG.z*30.)*.2); a*=pow(.5+.5*sin(uTime*(1.2+aG.x)+aG.y*40.),4.)*(1.-smoothstep(uBox*.3,uBox*.5,distance(p,uCam))); }
  else { float dep=uSeaR-length(p); if(dep<.05) return; a*=smoothstep(.3,1.4,distance(p,uCam)); }
  vC=uCol*a*uAl; gl_Position=uVP*vec4(p+(uRight*vQ.x+uUp*vQ.y)*s,1); }`,
    `varying vec2 vQ; varying vec3 vC; void main(){ float r=length(vQ); if(r>1.) discard; float k=1.-r; gl_FragColor=vec4(vC*(k*k+exp(-r*r*18.)),0.); }`];
  S.blob = [`attribute float aV; uniform mat4 uVP; uniform vec3 uC,uN; uniform vec2 uS; uniform vec3 uF; varying vec2 vQ; void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 a=normalize(cross(uN,uF)),b=cross(a,uN); gl_Position=uVP*vec4(uC+a*vQ.x*uS.x+b*vQ.y*uS.y,1); }`,
    `varying vec2 vQ; uniform float uAl; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; gl_FragColor=vec4(0.,.01,.02,(1.-r)*uAl); }`];

  // Трава и камни под ногами: ячейки вокруг камеры, координаты — из номера ячейки
  S.cover = [COMMON + `attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aCell,aRnd; // клетка и случайные числа, посчитанные из её номера
uniform samplerCube uNormal; uniform float uSea,uLife,uTemp,uWet,uCells,uMax,uScale; uniform int uFaceI,uStone; uniform vec3 uCamP,uVegA,uVegB,uFlower,uRockA,uRockB;` + PLACE + `
void main(){ vec3 r=vec3(aCell.zw,aRnd.x), r2=aRnd.yzw;
  gl_Position=vec4(2,2,2,1); vN=vC=vUp=vP=vec3(0); vE=0.; vec3 d=faceDir(uFaceI,(aCell.xy+r.xy)/uCells*2.-1.);
  vec4 H=textureCubeLod(uHeight,d,0.); float base=uR*(1.+H.r*uAmp)+det(d*uR), far=distance(d*base,uCamP)/uMax; if(far>1.) return;
  float a=H.r-uSea; if(uWet>.5&&a<.02) return; vec3 nn=normalize(textureCubeLod(uNormal,d,0.).xyz*2.-1.); float slope=1.-dot(nn,d);
  float cover=uLife/3.*1.25-.12, veg=smoothstep(0.,.16,cover-(1.-smoothstep(.1,.75,H.g))*.75)*(1.-smoothstep(.42,.75,a))*(1.-smoothstep(.13,.28,slope))*step(.01,uLife);
  float snow=1.-smoothstep(.16,.25,uTemp-max(a,0.)*.42-pow(abs(d.y),2.5)*.3); float sc=uScale*mix(.6,1.4,r2.x)*(1.-smoothstep(.65,1.,far));
  if(uStone==1){ if(r.z>.16||veg>.7&&r2.z>.2) return; vC=mix(uRockB,uRockA,r2.y)*aC.rgb; sc*=.4+r2.z*r2.z*1.6; }
  else { if(veg*(1.-snow)<r.z+.06||H.a>.2) return; vC=mix(uVegB,uVegA,smoothstep(.3,.75,H.b+r2.y*.25))*aC.rgb; if(r2.z>.955){ vC=mix(vC,uFlower,aC.a); sc*=1.25; } }
  vec3 p=aP; if(uStone==0) p.xz+=vec2(sin(uTime*1.7+dot(d,vec3(90.,40.,70.))*2.),cos(uTime*1.3+r.x*6.))*.16*p.y*p.y; place(d,r2.y*6.283,sc,-.015,p,uStone==1?aN:normalize(aN+vec3(0,1.6,0)),base); }`, LITFS];

  // Извержения: частицы без состояния. Возраст каждой — функция времени, сила — та же ventPower, что в JS.
  S.erupt = [COMMON + `uniform mat4 uVP; uniform vec3 uO,uUpD,uRight,uUp; uniform float uTime,uPhase,uPeriod,uScale; uniform int uKind; uniform vec3 uSh; attribute float aV; attribute vec3 aH,aG; varying vec2 vQ; varying vec4 vC;
float env(float t){ float x=mod(t+uPhase,uPeriod)/uPeriod; return uKind==2?smoothstep(.55,.6,x)*(1.-smoothstep(.8,.95,x)):.25+.75*smoothstep(.35,.45,x)*(1.-smoothstep(.8,.98,x)); }
void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vec3 h=fract(aH+uSh),g=fract(aG+uSh.yzx);
  float L=uKind==1?mix(5.,9.,h.y):uKind==0?mix(1.6,3.2,h.y):mix(.7,1.4,h.y); float u=fract(uTime/L+h.x),age=u*L,e=env(uTime-age); gl_Position=vec4(2,2,2,1); vC=vec4(0); if(e<.03+(uKind==0?g.x*.9:0.)) return;
  vec3 a=normalize(cross(uUpD,vec3(.3,.8,.5))),b=cross(uUpD,a); float an=h.z*6.2831853; vec3 rad=a*cos(an)+b*sin(an); vec3 p; float s;
  if(uKind==1){ p=uO+uUpD*(age*1.9*(.5+e*.6)+.3)+rad*(.25+age*.42*g.y)+a*age*age*.05; s=.45+age*.42; float sm=(1.-u)*smoothstep(0.,.12,u); vC=vec4(mix(vec3(.5,.13,.03),vec3(.11,.1,.1),smoothstep(0.,.18,u)),sm*.42*(.35+.65*e)); }
  else { float v=(uKind==0?mix(3.5,7.,g.y):mix(3.,5.2,g.y))*(.55+.45*e),sp=uKind==0?mix(.3,2.2,g.z):mix(.05,.5,g.z); p=uO+(uUpD*v+rad*sp)*age-uUpD*age*age*2.6; s=mix(.07,.2,g.x)*(uKind==0?1.2:.9)*(1.-u*.5); float c=1.-u; vC=vec4(mix(vec3(1.3,.13,.02),vec3(1.8,1.,.3),c*c)*(.4+c),0.); }
  p=uO+(p-uO)*uScale; gl_Position=uVP*vec4(p+(uRight*vQ.x+uUp*vQ.y)*s*uScale,1); }`,
    `varying vec2 vQ; varying vec4 vC; uniform int uKind; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float k=1.-r; gl_FragColor=uKind==1?vec4(vC.rgb,vC.a*k):vec4(vC.rgb*(k*k+smoothstep(.75,1.,k)),0.); }`];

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
