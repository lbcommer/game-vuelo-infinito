const HEAD = `precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;\n`;

// ---------- cielo: dispersión simple con Rayleigh, Mie y ozono, a una tabla (acimut relativo al sol, elevación)
export const SKY_LUT = HEAD + /* glsl */`
in vec2 vUv; out vec4 o;
uniform vec3 uSun; uniform float uTurb; uniform float uCamY; uniform vec3 uRay; uniform vec3 uMoon;
const float R0=6371e3, R1=6451e3;
float hit(vec3 p, vec3 d, float r){ float b=dot(p,d), c=dot(p,p)-r*r, q=b*b-c; return q<0.0?-1.0:-b+sqrt(q); }
vec3 dens(float h){ return vec3(exp(-h/8500.0), exp(-h/1300.0), max(0.0,1.0-abs(h-25e3)/15e3)); }
vec3 ext(vec3 od){ return uRay*od.x + vec3(21e-6*1.11*uTurb)*od.y + vec3(0.65,1.88,0.085)*1e-6*od.z; }
vec3 one(vec3 ro, vec3 rd, vec3 L){
  float tm = hit(ro,rd,R1); float g = dot(ro,rd); float gc = g*g-dot(ro,ro)+R0*R0;
  if(gc>0.0 && g<0.0) tm = min(tm, -g-sqrt(gc));
  const int N=20; float mu=dot(rd,L); float gg=0.80;
  float pR=0.0596831*(1.0+mu*mu), pM=0.1193662*(1.0-gg*gg)*(1.0+mu*mu)/((2.0+gg*gg)*pow(1.0+gg*gg-2.0*gg*mu,1.5));
  vec3 od=vec3(0.0), sum=vec3(0.0); float t0=0.0;
  for(int i=0;i<N;i++){ float x=(float(i)+1.0)/float(N); float t1=tm*x*x; float dt=t1-t0; vec3 p=ro+rd*(t0+dt*0.5); t0=t1;
    float h=length(p)-R0; vec3 d=dens(max(h,0.0))*dt; od+=d;
    float b=dot(p,L); float dc=b*b-dot(p,p)+(R0-300.0)*(R0-300.0); float vis = (dc>0.0&&b<0.0)?0.0:1.0;
    float tl=hit(p,L,R1); vec3 ol=vec3(0.0); float s0=0.0;
    for(int j=0;j<6;j++){ float y=(float(j)+1.0)/6.0; float s1=tl*y*y; float ds=s1-s0; float hh=length(p+L*(s0+ds*0.5))-R0; s0=s1; ol+=dens(max(hh,0.0))*ds; }
    vec3 T=exp(-ext(od-d*0.5)); vec3 S=exp(-ext(ol))*vis;
    vec3 sR=uRay*d.x, sM=vec3(21e-6*uTurb)*d.y;
    vec3 ms = 0.055*exp(-ext(ol)*0.22)*smoothstep(-0.16,0.12,dot(normalize(p),L));
    sum += T*(S*(sR*pR+sM*pM) + ms*(sR+sM)); }
  return sum;
}
void main(){
  float az=vUv.x*3.14159265; float v=vUv.y*2.0-1.0; float el=sign(v)*v*v*1.5707963;
  vec2 sh=normalize(uSun.xz+vec2(1e-6,0.0)); vec2 pr=vec2(-sh.y,sh.x);
  vec2 hd=cos(az)*sh+sin(az)*pr; vec3 rd=vec3(hd.x*cos(el),sin(el),hd.y*cos(el));
  vec3 ro=vec3(0.0,R0+max(uCamY,60.0),0.0);
  vec3 c=20.0*one(ro,rd,uSun);
  c += vec3(0.0020,0.0030,0.0058)*(0.6+0.8*exp(-abs(el)*3.0));
  o=vec4(c,1.0);
}
`;

export const COMMON = /* glsl */`
uniform sampler2D uSkyLut, uCloud; uniform vec3 uSun, uKey, uKeyCol, uAmbUp, uAmbHor, uBounce, uCam; uniform float uTime, uHaze, uDust, uNight, uCloudCov; uniform vec2 uCloudO; uniform float uFar;
// tiempo: cielo cerrado, turbiedad por la precipitación, suelo mojado, nieve recién caída y último rayo (posición, intensidad)
uniform float uGloom, uMurk, uWet, uPowder; uniform vec3 uGloomC; uniform vec4 uBolt;
vec3 gloomy(vec3 c){ return mix(c,uGloomC*dot(c,vec3(0.2126,0.7152,0.0722))*0.62,uGloom*0.92); } // igual que gloomy() en main.js
vec3 boltLight(vec3 N,vec3 p){ if(uBolt.w<=0.0) return vec3(0.0); vec3 d=uBolt.xyz-p; float l=length(d); return vec3(0.72,0.82,1.0)*uBolt.w*max(dot(N,d/l),0.0)/(1.0+l*l/4.0e6); }
// tormenta de arena: polvo entre dos planos (uSandW: dirección del viento y distancias de la cámara al frente y a la cola).
// uSand: fuerza; uSandO: origen en el sistema del viento, para que el ruido no salte, y altura del suelo en la zona; uSandC: color del polvo
vec3 skyLut(vec3 d); uniform float uSand; uniform vec4 uSandW; uniform vec3 uSandO; uniform vec3 uSandC;
vec3 sandy(vec3 col,vec3 rd,float d){
  if(uSand<=0.0) return col; float s=dot(rd.xz,uSandW.xy); s=abs(s)<1e-4?1e-4:s; float t0=uSandW.z/s, t1=uSandW.w/s; float a=max(0.0,min(t0,t1)), b=min(d,max(t0,t1)); if(b<=a) return col;
  vec3 q=uCam+rd*a; q.y-=uSandO.z; vec2 f=vec2(dot(q.xz,uSandW.xy)+uSandO.x*0.15, dot(q.xz,vec2(-uSandW.y,uSandW.x))+uSandO.y); // visto de lejos, el frente es un muro con bultos
  float n=texture(uCloud,vec2(f.y/6144.0,q.y/2600.0-uTime*0.006)).r*0.6+texture(uCloud,vec2(f.y/2048.0,q.y/900.0-uTime*0.012)+0.4).r*0.4; n=smoothstep(0.25,0.75,n);
  float w=smoothstep(0.0,1400.0,a), H=mix(420.0,1500.0,w), top=550.0+1500.0*texture(uCloud,vec2(f.y/12288.0,0.31)).r+(n-0.5)*520.0, y0=max(q.y,0.0), L=b-a, y1=max(y0+rd.y*L,-30.0), k=(y1-y0)/H;
  float od=uSand*1.5e-3*(1.0+1.5*w)*L*(abs(k)>1e-3?(exp(-y0/H)-exp(-y1/H))/k:exp(-y0/H))*mix(1.0,smoothstep(top+130.0,top-130.0,q.y),w); vec3 T=exp(-od*vec3(0.85,1.0,1.25));
  float mu=max(dot(rd,uKey),0.0); vec3 c=uSandC*(uAmbUp*0.62+uKeyCol*(0.055+0.16*pow(mu,5.0)))*mix(1.0,(0.42+0.75*n)*mix(0.7,1.0,smoothstep(0.0,700.0,q.y)),w);
  c=mix(skyLut(normalize(vec3(rd.x,0.03,rd.z))),c,exp(-a*2.2e-5)); return col*T+c*(1.0-T); }
// arcoíris: arco a 42° del punto opuesto al sol y otro más débil e invertido a 51°
uniform float uBow;
vec3 bow(vec3 rd){ if(uBow<=0.0) return vec3(0.0); float a=degrees(acos(clamp(-dot(rd,uSun),-1.0,1.0))); float x=(a-39.9)/2.7, y=(53.8-a)/3.6;
  vec3 m=vec3(0.80,0.52,0.24), p=(vec3(x)-m)/vec3(0.20,0.19,0.17), s=(vec3(y)-m)/vec3(0.20,0.19,0.17); vec3 c=exp(-p*p)+0.30*exp(-s*s); c.r+=0.30*exp(-pow((x-0.04)/0.10,2.0));
  c+=0.10*smoothstep(41.0,38.0,a)*smoothstep(0.0,38.0,a); return c*uBow*(uKeyCol*0.052+uAmbUp*0.09); }
vec3 skyLut(vec3 d){
  vec2 sh=normalize(uSun.xz+vec2(1e-6,0.0)); vec2 h=d.xz/max(length(d.xz),1e-5);
  float az=acos(clamp(dot(h,sh),-1.0,1.0))/3.14159265; float el=asin(clamp(d.y,-1.0,1.0))/1.5707963;
  float v=sign(el)*sqrt(abs(el))*0.5+0.5; return gloomy(texture(uSkyLut, vec2(az, v)).rgb);
}
float cloudAt(vec2 xz){ // xz mundo mod periodo
  vec3 a=texture(uCloud, xz/24576.0).rgb, b=texture(uCloud, xz/6144.0+0.37).rgb;
  float d=a.r*0.66+b.r*0.26+(1.0-b.g)*0.16; return smoothstep(1.0-uCloudCov, 1.0-uCloudCov+0.24, d);
}
float cloudShadow(vec3 p){ vec2 q=p.xz+uCloudO+uKey.xz/max(uKey.y,0.12)*(2900.0-p.y); return 1.0-0.62*cloudAt(q); }
// perspectiva aérea: extinción por canal + bruma baja
vec3 aerial(vec3 col, vec3 p, float mist){
  vec3 v=p-uCam; float d=length(v); vec3 dir=v/d;
  float H=900.0; float y0=max(uCam.y,0.0), dy=v.y; float k=dy/H;
  float od=d*exp(-y0/H)*(abs(k)>1e-3?(1.0-exp(-k))/k:1.0);
  float Hm=75.0; float km=dy/Hm; float odm=d*exp(-y0/Hm)*(abs(km)>1e-3?(1.0-exp(-min(km,60.0)))/km:1.0);
  float full=smoothstep(uFar*0.55,uFar*0.96,length(v.xz));
  vec3 e=vec3(4.6,6.6,10.5)*1e-6*d*uHaze + vec3(5.2,5.8,6.9)*1e-5*od*uHaze*uDust + vec3(4.6e-4)*odm*mist + vec3(1.55,1.6,1.68)*1e-4*d*uMurk;
  vec3 T=exp(-e)*(1.0-full);
  vec3 fd=normalize(vec3(dir.x,max(dir.y,0.0)*0.6+0.012,dir.z)); vec3 fc=skyLut(fd)*mix(0.62,1.0,smoothstep(-0.30,0.02,dir.y));
  float mu=max(dot(dir,uSun),0.0);
  vec3 mc=mix(fc, uAmbUp*0.32+uKeyCol*0.055*(0.6+1.6*pow(mu,6.0)), 0.55);
  float mw=clamp(odm*mist*4.6e-4/(e.g+1e-6),0.0,1.0)*(1.0-full);
  return sandy(col*T + mix(fc,mc,mw)*(1.0-T) + bow(dir)*(1.0-exp(-d/2200.0)),dir,d);
}
`;

export const SKY_FRAG = HEAD + COMMON + /* glsl */`
in vec2 vUv; out vec4 o; uniform mat4 uInvPV; uniform vec3 uMoon; uniform float uCube, uAur, uGlow; uniform mat3 uStar;
// aurora: cortinas de luz que ondulan despacio
vec3 aurora(vec3 d){ vec3 c=vec3(0.0); if(uAur<=0.0||d.y<0.02) return c;
  for(int i=0;i<20;i++){ float f=float(i)/20.0; vec2 p=d.xz/(d.y+0.12)*(1.0+f*0.50)*0.060; float w=textureLod(uCloud,p*0.55+uTime*0.0006,3.0).r, u=p.x*2.6+p.y*1.1+(w-0.5)*2.6+0.18, g=abs(fract(u)-0.5)*2.0;
    float k=exp(-g*g*90.0)*(0.35+0.9*textureLod(uCloud,vec2(p.y*1.9-p.x*0.7+uTime*0.0016,floor(u)*0.37),1.0).r)*smoothstep(0.30,0.62,textureLod(uCloud,p*0.32-uTime*0.0009+0.3,3.0).r+0.12);
    c+=k*mix(vec3(0.06,0.95,0.45),vec3(0.55,0.14,0.80),smoothstep(0.15,0.85,f))*exp(-f*2.0); }
  return c*uAur*uGlow*0.34*smoothstep(0.02,0.18,d.y); }
float hs(vec3 p){ p=fract(p*vec3(443.897,441.423,437.195)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
vec3 stars(vec3 d){ vec3 q=d*170.0; vec3 i=floor(q), f=fract(q)-0.5; float r=hs(i); vec3 c=vec3(0.0);
  if(r>0.982){ vec3 of=(vec3(hs(i+1.7),hs(i+4.1),hs(i+8.3))-0.5)*0.5; float m=pow(hs(i+2.9),7.0)*1.0+0.05; float g=exp(-dot(f-of,f-of)*130.0); c=mix(vec3(1.0,0.82,0.65),vec3(0.7,0.82,1.0),hs(i+5.5))*m*g; }
  float band=exp(-pow(dot(d,normalize(vec3(0.35,0.55,-0.75))),2.0)*16.0); vec2 u=vec2(atan(d.z,d.x)*0.9549297,d.y*1.3); // 6 vueltas exactas: sin costura donde atan salta
  float n=textureLod(uCloud,u*0.5,0.0).r*textureLod(uCloud,u*vec2(1.6666667,1.7)+0.3,0.0).r; c+=vec3(0.55,0.62,0.85)*band*smoothstep(0.12,0.55,n)*0.075; return c; }
void main(){
  vec4 a=uInvPV*vec4(vUv*2.0-1.0,-1.0,1.0), b=uInvPV*vec4(vUv*2.0-1.0,1.0,1.0); vec3 rd=normalize(b.xyz/b.w-a.xyz/a.w);
  vec3 c=skyLut(rd);
  if(uCube>0.5 && rd.y<0.0){ o=vec4(sandy(mix(c,uBounce,smoothstep(0.0,-0.12,rd.y)),rd,400.0),1.0); return; }
  if(rd.y>-0.02 && uNight>0.01){ c+=stars(uStar*rd)*uNight*smoothstep(-0.01,0.22,rd.y)*0.9; c+=aurora(rd); }
  // sol
  float mu=dot(rd,uSun); float ang=acos(clamp(mu,-1.0,1.0)); vec3 sunT=uKeyCol/20.0;
  if(uSun.y>-0.06 && rd.y>-0.02){ float disk=smoothstep(0.0098,0.0082,ang); c+=max(sunT,vec3(0.0))*(disk*420.0*(1.0-uGloom)*(1.0-uGloom)+ 5.0*exp(-ang*42.0)+0.8*exp(-ang*11.0))*smoothstep(-0.06,0.0,uSun.y); }
  // luna grande con cráteres y fase
  float ma=acos(clamp(dot(rd,uMoon),-1.0,1.0)); float mr=0.040;
  if(ma<mr*1.05 && rd.y>-0.02){ vec3 x=normalize(cross(vec3(0,1,0),uMoon)), y=cross(uMoon,x); vec2 q=vec2(dot(rd,x),dot(rd,y))/sin(mr); float r2=dot(q,q); if(r2<1.0){ float z=sqrt(1.0-r2); vec3 n=normalize(x*q.x+y*q.y-uMoon*z);
      vec2 mu2=q*(0.6+0.4*(1.0-z)); float t=texture(uCloud,mu2*0.10+0.2).r*0.7+texture(uCloud,mu2*0.33+0.6).g*0.5; float lit=smoothstep(-0.05,0.6,dot(n,uSun));
      vec3 mc=vec3(0.92,0.88,0.80)*(0.35+0.8*smoothstep(0.3,0.9,t))*lit; float day=1.0-uNight; float ed=smoothstep(1.0,0.96,r2); c=mix(c, c*mix(0.12,1.0,day)+mc*mix(0.55,0.42,day), ed); } }
  c+=vec3(0.5,0.6,0.9)*0.02*exp(-ma*9.0)*uNight;
  // nubes: capa a 2900 m con luz hacia el sol
  float ch=2900.0-uCam.y;
  if(rd.y*ch>0.0){ float t=ch/rd.y; float ds=t*length(rd.xz); if(ds<90000.0){ vec2 p=uCam.xz+rd.xz*t+uCloudO; float d=cloudAt(p);
      if(d>0.001){ vec2 L=uKey.xz/max(uKey.y,0.25)*260.0; float d1=cloudAt(p+L), d2=cloudAt(p+L*2.6); float tr=exp(-(d*0.7+d1*1.3+d2*0.9)); float mk=max(dot(rd,uKey),0.0);
        float nn=texture(uCloud,p/14000.0+0.13).r*0.55+texture(uCloud,p/3700.0).r*0.30+texture(uCloud,p/1300.0+0.4).r*0.15; vec3 cc=uKeyCol*(0.030+0.21*tr)*(0.75+2.2*pow(mk,14.0)*(1.0-d*0.7)) + mix(uAmbUp,uAmbHor,0.4)*0.30*(1.0-0.35*d);
        cc=mix(cc,uAmbUp*mix(0.42,1.30,smoothstep(0.34,0.66,nn)),uGloom*0.9); vec2 bq=p-uBolt.xz; cc+=vec3(0.66,0.76,1.0)*uBolt.w*0.55*(0.35+1.3*nn)*(exp(-dot(bq,bq)/5.0e6)+0.10);
        float f=exp(-ds*(2.7e-5*uHaze+0.55e-4*uMurk)); vec3 hz=skyLut(normalize(vec3(rd.x,max(rd.y,0.012),rd.z))); cc=mix(hz,cc,f);
        float al=(1.0-exp(-d*3.2))*max(smoothstep(90000.0,30000.0,ds),uGloom*smoothstep(90000.0,82000.0,ds)); c=mix(c,cc,al); } } }
  if(uCube<0.5) c+=bow(rd); c=sandy(c,rd,60000.0);
  o=vec4(min(c,vec3(600.0)),1.0);
}
`;

// ---------- terreno
export const CLIP = /* glsl */`
uniform sampler2DArray uH, uNrm, uLit; uniform int uT; uniform float uTex0; uniform int uLevels;
uniform vec2 uUvO[10]; uniform vec2 uCtr[10];
vec2 uvL(vec2 rel, int l){ return (rel/(uTex0*float(1<<l)) + uUvO[l] + 0.5)/float(uT); }
vec4 fetchH(vec2 rel, int l){ ivec2 i=ivec2(floor(rel/(uTex0*float(1<<l))+uUvO[l]+0.5)); i=((i%uT)+uT)%uT; return texelFetch(uH, ivec3(i,l),0); }
float hBil(vec2 rel, int l, float st){ // malla de paso st texeles
  float tx=uTex0*float(1<<l)*st; vec2 q=(rel-uCtr[l])/tx; vec2 fl=floor(q+1e-3); vec2 f=clamp(q-fl,0.0,1.0); vec2 b=fl*tx+uCtr[l];
  return mix(mix(fetchH(b,l).r,fetchH(b+vec2(tx,0),l).r,f.x), mix(fetchH(b+vec2(0,tx),l).r,fetchH(b+vec2(tx),l).r,f.x), f.y); }
vec3 unpackB(float v){ return vec3(mod(v,256.0), mod(floor(v/256.0),256.0), floor(v/65536.0))/255.0; }
`;

export const TERRAIN_VERT = HEAD + CLIP + /* glsl */`
in vec3 position; uniform mat4 projectionMatrix, viewMatrix; uniform int uL; uniform float uCell, uHalf; uniform vec3 uCam; uniform float uCurv;
out vec3 vP; out vec3 vB; out vec3 vX; // vX: frío, morph, altura real
void main(){
  vec2 rel=position.xy*uCell+uCtr[uL]; vec4 t=fetchH(rel,uL);
  vec2 d=abs(position.xy)/uHalf; float m=smoothstep(0.72,0.95,max(d.x,d.y)); if(uL==uLevels-1) m=0.0;
  float h=t.r; if(m>0.0) h=mix(h,hBil(rel,uL+1,4.0),m);
  vP=vec3(rel.x,max(h,0.0),rel.y); vB=unpackB(t.b); vX=vec3(t.a,m,h);
  vec2 c=rel-uCam.xz; vec3 q=vP; q.y-=dot(c,c)*uCurv;
  gl_Position=projectionMatrix*viewMatrix*vec4(q,1.0);
}
`;

export const TERRAIN_FRAG = HEAD + '#ifndef WALL_N\n#define WALL_N 30\n#define WALL_R 1.27\n#endif\n' + COMMON + CLIP + /* glsl */`
in vec3 vP; in vec3 vB; in vec3 vX; out vec4 o; uniform int uL;
uniform sampler2D uDet, uTree, uStrata; uniform vec2 uWp; // desplazamiento del origen mod 4096
uniform vec3 uSandA, uSandB, uRock, uLeafA, uLeafB, uWaterC; uniform float uVolc, uLife, uSnow, uIce, uGlow, uCrater; uniform vec3 uShip; uniform mat3 uShipInv; uniform float uShipOn;
float wallShadow(vec3 p, vec3 n){ float s=1.0; float hl=max(length(uKey.xz),1e-3); vec3 d=uKey/hl; vec3 q0=p+n*(uTex0*float(1<<uL)*1.2); float t=uTex0*float(1<<uL)*1.5;
  for(int k=0;k<WALL_N;k++){ vec3 q=q0+d*t; int l=max(uL,int(floor(log2(max(t*0.05/uTex0,1.0))))); for(int m=0;m<4;m++){ if(l>=uLevels) break; vec2 e=abs(q.xz-uCtr[l]); if(max(e.x,e.y)<uTex0*float(1<<l)*(float(uT)*0.5-3.0)) break; l++; } if(l>=uLevels) break;
    float g=uTex0*float(1<<l); vec2 u=q.xz/g+uUvO[l]; vec2 f=fract(u); ivec2 i=ivec2(floor(u)); i=((i%uT)+uT)%uT; ivec2 i2=(i+1)%uT; float h=mix(mix(texelFetch(uH,ivec3(i,l),0).r,texelFetch(uH,ivec3(i2.x,i.y,l),0).r,f.x),mix(texelFetch(uH,ivec3(i.x,i2.y,l),0).r,texelFetch(uH,ivec3(i2,l),0).r,f.x),f.y);
    s=min(s,(q.y-h)/(t*0.045+1.0)); if(s<-1.0) break; t*=WALL_R; } return smoothstep(-1.0,1.0,s*1.4+0.2); }
vec4 det(sampler2D s, vec2 p, float per){ return texture(s, p/per); }
float shipShadow(vec3 p){ if(uShipOn<0.5||uKey.y<0.03) return 1.0; vec3 a=uShipInv*(p-uShip), d=uShipInv*uKey; if(abs(d.y)<0.02) return 1.0; float t=-a.y/d.y; if(t<0.0) return 1.0;
  vec2 q=(a+d*t).xz; q.x=abs(q.x); float soft=0.12+t*0.010;
  float body=max(q.x-0.75-0.045*(q.y+9.0), max(-q.y-10.0,q.y-6.5)); body=max(body, q.x-1.7);
  vec2 n1=normalize(vec2(8.2,-6.2)); float le=dot(q-vec2(1.0,-1.6),n1); float te=dot(q-vec2(1.0,5.0),normalize(vec2(-2.6,6.2))); float w=max(max(le,te),q.x-7.3);
  return mix(1.0,smoothstep(-soft,soft,min(body,w)), clamp(1.2-t/260.0,0.0,0.92)); }
void main(){
  vec4 nA=texture(uNrm, vec3(uvL(vP.xz,uL),float(uL))); vec2 lA=texture(uLit, vec3(uvL(vP.xz,uL),float(uL))).rg;
  if(vX.y>0.003){ nA=mix(nA,texture(uNrm, vec3(uvL(vP.xz,uL+1),float(uL+1))),vX.y); lA=mix(lA,texture(uLit, vec3(uvL(vP.xz,uL+1),float(uL+1))).rg,vX.y); }
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec2 wp=vP.xz+uWp; float y=vP.y;
  vec3 N0=normalize(vec3(nA.x,1.0,nA.y)); float up=N0.y; float ero=nA.z, cv=nA.w; float lava=0.0; if(uVolc>0.5){ lava=clamp((ero-0.5)*0.5,0.0,1.0); ero=0.5; }
  float wC=vB.x,wM=vB.y,wJ=vB.z,wD=max(0.0,1.0-wC-wM-wJ); float cold=vX.x;
  float near=exp(-dist/260.0), mid=exp(-dist/1500.0), farr=exp(-dist/9000.0);
  // detalle: plano para suelos, vertical para paredes
  vec4 d1=det(uDet,wp,16.0), d2=det(uDet,wp.yx*vec2(1,-1),128.0), d3=det(uDet,wp,1024.0);
  vec2 sidep=abs(N0.x)>abs(N0.z)?vec2(wp.y,y):vec2(wp.x,y);
  vec4 s1=det(uDet,sidep*vec2(1.0,1.6),32.0), s2=det(uDet,sidep*vec2(1.0,2.2),256.0);
  float vert=smoothstep(0.80,0.58,up);
  float gr=mix(d1.b,s1.b,vert)-0.45, md=mix(d2.b,s2.b,vert)-0.45, lg=d3.b-0.45;
  // --- arena
  float tone=clamp(0.5+0.9*lg+0.4*md,0.0,1.0);
  vec3 sand=mix(uSandA,uSandB,tone); sand*=1.0+0.10*gr*near+0.10*cv;
  // --- roca estratificada
  float sy=y+10.0*(d3.a-0.5)+4.5*md+ (d2.a-0.5)*5.0;
  vec3 st=texture(uStrata,vec2(sy/512.0,0.25)).rgb; vec3 stf=texture(uStrata,vec2(sy/61.0,0.75)).rgb;
  vec3 strata=st*mix(vec3(1.0),stf*1.7,0.55*mix(0.35,1.0,mid)); strata*=1.0+0.55*md*farr+0.45*gr*mid;
  strata=mix(strata,strata*vec3(0.55,0.42,0.40),smoothstep(0.62,0.80,det(uDet,sidep*vec2(3.5,0.35),256.0).b)*vert*0.55); // barniz del desierto
  vec3 cliffC=mix(uSandA*0.92,strata,0.88);
  // --- roca de montaña
  vec3 rockM=uRock*(0.86+0.75*md*farr+0.5*gr*mid)*mix(0.72,1.22,ero); rockM=mix(rockM,rockM*st*2.6,0.22); rockM*=0.80+0.55*s2.b*vert+0.2*(1.0-vert); rockM=mix(rockM,vec3(dot(rockM,vec3(0.33)))*vec3(0.90,0.96,1.08)*0.85,0.92*cold);
  vec3 scree=mix(uSandA*vec3(0.62,0.62,0.66),uRock*1.25,0.5)*(0.9+0.35*lg);
  // --- vegetación
  vec4 t1=det(uTree,wp,96.0), t2=det(uTree,wp.yx,512.0);
  float leafN=clamp(0.45+0.9*lg+0.7*(t1.a-0.5)*mid+0.5*(t2.a-0.5),0.0,1.0);
  vec3 leaf=mix(uLeafA,uLeafB,leafN)*mix(0.80,mix(0.32,1.25,t1.b),mid*0.9+0.1)*mix(1.0,mix(0.62,1.20,t2.b),0.6);
  // mezcla por zonas
  float sandMask=smoothstep(0.60,0.80,up+0.10*md);
  vec3 alb=vec3(0.0);
  alb+=wD*mix(cliffC,sand,mix(1.0,sandMask,0.25));
  vec3 cSand=mix(sand,st*1.25,0.38)*(1.0+0.3*md);
  float shrub=smoothstep(0.60,0.72,det(uDet,wp,64.0).b)*smoothstep(0.9,0.97,up)*0.5*mid*uLife;
  cSand=mix(cSand,vec3(0.115,0.115,0.055),shrub*wC);
  alb+=wC*mix(cliffC,cSand,smoothstep(0.70,0.90,up+0.08*md));
  float mg=smoothstep(0.62,0.86,up+0.18*(1.0-ero)-0.05+0.15*md);
  float treeline=smoothstep(760.0,420.0,y+260.0*lg)*smoothstep(0.60,0.76,up)*(1.0-wD*0.8)*(1.0-0.55*cold);
  vec3 mcol=mix(rockM,scree,mg*0.75); vec3 alp=mix(vec3(0.085,0.088,0.035),vec3(0.145,0.125,0.055),tone)*(0.75+0.7*t1.b*mid+0.25*(1.0-mid)); treeline*=uLife; mcol=mix(mcol,alp,treeline*0.88);
  if(uVolc>0.5) mcol=mix(mcol,mix(uRock*vec3(1.9,0.95,0.72),uRock*0.75,smoothstep(0.35,0.65,s2.b)),0.55*smoothstep(0.35,0.75,d3.a)*(1.0-treeline)); // óxido y colada
  alb+=wM*mcol;
  float jRock=smoothstep(0.50,0.36,up+0.16*md+0.10*gr*mid); float strk=det(uDet,sidep*vec2(3.0,0.30),256.0).b, strk2=det(uDet,sidep*vec2(2.0,0.35),48.0).b; vec3 karst=mix(vec3(0.25,0.235,0.20),vec3(0.085,0.085,0.070),clamp(smoothstep(0.35,0.72,strk)*0.8+(strk2-0.45)*1.2*mid,0.0,1.0))*(0.75+0.9*gr*mid+0.5*s2.b); karst=mix(karst,uLeafB*0.8,smoothstep(0.50,0.66,s2.b+0.25*(up-0.3))*0.65);
  vec3 jcol=mix(leaf*mix(0.62,1.0,smoothstep(1200.0,2600.0,dist)),karst,jRock); float shore=smoothstep(7.0,1.5,y+4.0*md); jcol=mix(jcol,uSandA*vec3(0.62,0.60,0.52),shore*0.85);
  alb+=wJ*jcol;
  // --- nieve
  float fine=md*0.8+gr*0.7*mid; float fresh=cold*(1.0+0.45*uPowder); float line=mix(1080.0,-60.0,fresh)+170.0*lg+110.0*md; float snow=smoothstep(line-40.0,line+60.0,y+120.0*(0.5-ero))*smoothstep(0.50,0.60,up+0.16*(0.5-ero)+0.20*fine);
  snow=max(snow, smoothstep(0.62,0.72,fresh+0.35*fine+0.2*lg)*smoothstep(0.43,0.53,up+0.12*(0.5-ero)+0.22*fine)*0.98);
  snow*=uSnow*(1.0-smoothstep(0.02,0.20,lava)); vec3 snowC=vec3(0.86,0.89,0.94)*(0.95+0.10*md); alb=mix(alb,snowC,snow);
  float wetG=uWet*(1.0-snow)*(1.0-0.6*vert); alb*=mix(vec3(1.0),vec3(0.52,0.50,0.50),wetG); alb=max(alb,vec3(0.004));
  // normal con relieve fino
  float veg=clamp(wJ*(1.0-jRock)*(1.0-shore)+wM*treeline*0.75,0.0,1.0)*(1.0-snow*0.6);
  vec2 g=(d1.rg-0.5)*0.9*near*mix(0.25,1.0,max(wC,wM))*(1.0-veg) + (d2.rg-0.5)*vec2(1.0)*mid*mix(0.10,0.75,max(wC,wM))*(1.0-0.75*snow);
  // rizaduras de arena por el viento
  float rip=wD*(1.0-snow*0.7)*sandMask*(1.0-0.75*uCrater); if(rip>0.05&&dist<900.0){ float ph=dot(wp,vec2(1.9635,0.7363))+5.0*(d2.b)+3.0*d3.b+1.2*(d1.b); float fw=fwidth(ph); float a=(1.0-smoothstep(0.7,2.2,fw)); g+=vec2(0.94,0.34)*cos(ph)*0.20*a*rip; alb*=1.0+0.07*sin(ph)*a*rip; }
  if(veg>0.02){ g+=(t1.rg-0.5)*2.6*veg*mix(0.35,1.0,mid)*(dist<9000.0?1.0:0.0)+(t2.rg-0.5)*1.4*veg; }
  vec3 N=N0; N.xz+=g*mix(1.0,0.35,vert);
  if(vert>0.0){ vec2 sg=((s1.rg-0.5)*1.1*mid+(s2.rg-0.5)*1.2*farr)*vert; vec3 tx=abs(N0.x)>abs(N0.z)?vec3(0,0,1):vec3(1,0,0); N+=tx*sg.x*1.2+vec3(0,1,0)*sg.y*1.2; }
  N=normalize(N);
  // --- luz
  float lx=lA.x; if(vert>0.02&&dist<7000.0) lx=mix(lx,wallShadow(vP,N0),vert*smoothstep(7000.0,5500.0,dist)); float sh=lx*cloudShadow(vP)*shipShadow(vP), ao=lA.y; ao*=mix(1.0,0.45+0.9*t1.b,veg*mid); ao*=clamp(1.0-0.55*max(cv,0.0),0.4,1.0)*mix(1.0,clamp(0.72+0.7*mix(d1.b,s1.b,vert),0.5,1.1),near);
  float ndl=dot(N,uKey); float nl=mix(max(ndl,0.0), clamp((ndl+0.22)/1.22,0.0,1.0), 0.35*wD+0.55*veg+0.5*snow);
  nl*=smoothstep(-0.12,0.10,dot(N0,uKey));
  float ndv=max(dot(N,V),0.0); nl*=mix(1.0,1.12-0.25*ndv,0.6);
  vec3 dir=uKeyCol*nl*sh;
  vec3 amb=mix(uAmbHor,uAmbUp,0.5+0.5*N.y)*ao + uBounce*(1.0-0.55*N.y)*mix(ao,1.0,0.35)*(0.35+0.65*lA.x)*1.1;
  vec3 col=alb*0.3183*dir + alb*amb + alb*boltLight(N,vP)*ao;
  if(wetG>0.01){ vec3 wn=normalize(vec3(N.x*0.5,N.y,N.z*0.5)), R=reflect(-V,wn); R.y=abs(R.y)+0.02; float pud=smoothstep(0.42,0.62,texture(uDet,wp/128.0).b)*smoothstep(0.80,0.97,up); col+=skyLut(normalize(R))*wetG*ao*(0.012+(0.10+0.55*pud)*pow(1.0-max(dot(wn,V),0.0),5.0)); }
  // translucidez de hojas y brillo de nieve/arena
  float bl=pow(max(dot(-V,uKey),0.0),4.0); col+=veg*alb*vec3(1.3,1.5,0.4)*uKeyCol*sh*bl*0.35;
  vec3 Hh=normalize(V+uKey); float nh=max(dot(N,Hh),0.0); col+=uKeyCol*sh*nl*(snow*0.055*pow(nh,24.0)+ (1.0-snow)*(1.0-veg)*0.012*pow(nh,12.0));
  if(dist<220.0&&(wD>0.4||snow>0.5)){ vec2 gq=floor(wp*9.0); float r=fract(sin(dot(gq,vec2(12.9898,78.233)))*43758.5453); col+=uKeyCol*sh*nl*step(0.9965,r)*pow(max(dot(normalize(N+vec3(fract(r*991.0)-0.5,0.0,fract(r*577.0)-0.5)*0.9),Hh),0.0),40.0)*0.5*exp(-dist/80.0); }
  // --- lava: costra oscura que se agrieta y deja ver el fondo
  if(lava>0.02){ float c1=det(uDet,wp+vec2(uTime*0.9,uTime*0.5),64.0).b, c2=det(uDet,wp.yx+vec2(uTime*0.6,-uTime*0.4),32.0).b, c3=det(uDet,wp-vec2(uTime*0.7,0.0),256.0).b; float cr=mix(0.47,mix(c1,c2,0.45),mid)*0.65+c3*0.35; float core=smoothstep(0.42,0.62,lava+(cr-0.45)*0.5*mid), hot=smoothstep(0.58,0.34,cr);
    col=mix(col,col*0.35,core); col+=uGlow*(core*mix(0.10,1.25,hot)*mix(vec3(1.0,0.085,0.008),vec3(1.0,0.42,0.07),hot*hot)+vec3(1.0,0.13,0.02)*0.085*smoothstep(0.03,0.42,lava)*(1.0-core)); }
  // --- agua
  float wat=smoothstep(0.35,-0.25,vX.z);
  if(wat>0.0){ float tt=uTime; vec2 w1=(det(uDet,wp+vec2(tt*1.3,tt*0.7),64.0).rg-0.5),w2=(det(uDet,wp.yx-vec2(tt*0.9,-tt*1.1),23.0*16.0/16.0+9.0).rg-0.5),w3=(det(uDet,wp+vec2(-tt*3.0,tt*2.0),512.0).rg-0.5);
    float ws=0.085*exp(-dist/2500.0)+0.012; vec3 n=normalize(vec3((w1.x+w2.x)*ws+w3.x*0.035,1.0,(w1.y+w2.y)*ws+w3.y*0.035)); vec3 R=reflect(-V,n); R.y=abs(R.y)+0.004; float f=0.02+0.98*pow(1.0-max(dot(n,V),0.0),5.0);
    vec3 rc=skyLut(normalize(R)); float cl=0.0; if(R.y>0.05){ vec2 cp=vP.xz+R.xz*(2900.0/R.y)+uCloudO; cl=cloudAt(cp)*smoothstep(0.05,0.2,R.y); } rc=mix(rc,uKeyCol*0.12+uAmbUp*0.3,cl*0.7);
    rc=mix(rc, uLeafA*(uAmbUp*0.35+uKeyCol*0.05), clamp((1.0-ao)*1.7-R.y*1.4,0.0,0.85));
    float dp=clamp(-vX.z/14.0,0.0,1.0); vec3 body=mix(uSandA*0.28,uWaterC,smoothstep(0.0,0.45,dp))*(uKeyCol*0.3183*max(uKey.y,0.0)*sh+uAmbUp*ao);
    float sp=pow(max(dot(n,Hh),0.0),900.0)*18.0+pow(max(dot(n,Hh),0.0),120.0)*0.35; vec3 wc=mix(body,rc,f)+uKeyCol*sp*sh*f*4.0;
    float foam=smoothstep(0.10,0.0,dp)*smoothstep(0.55,0.7,det(uDet,wp+vec2(tt*0.4),32.0).b)*0.35; wc=mix(wc,(uKeyCol*0.25*sh+uAmbUp)*0.7,foam);
    float fz=uIce*smoothstep(0.45,0.75,cold); if(fz>0.0){ float ck=smoothstep(0.60,0.68,det(uDet,wp,256.0).b)*0.5+smoothstep(0.55,0.75,d3.b)*0.4; vec3 ia=mix(vec3(0.30,0.44,0.52),vec3(0.78,0.84,0.90),clamp(ck,0.0,1.0)); vec3 iR=reflect(-V,vec3(0.0,1.0,0.0)); wc=mix(wc,ia*(uKeyCol*0.3183*max(uKey.y,0.0)*sh+uAmbUp*ao)+skyLut(normalize(iR+vec3(0.0,0.01,0.0)))*(0.03+0.5*pow(1.0-max(V.y,0.0),5.0)),fz); }
    col=mix(col,wc,wat); }
  float mist=(wJ*1.0+wM*0.20+cold*0.35)*(0.55+0.9*texture(uCloud,wp/4096.0).r);
  o=vec4(aerial(col,vP,mist),1.0);
}
`;

// ---------- vegetación y rocas instanciadas: rejilla infinita alrededor de la cámara, apoyada en el relieve de la GPU
export const PLANT_VERT = HEAD + CLIP + /* glsl */`
in vec3 position; in vec3 normal; in vec2 iCell; in vec3 color; in vec2 uv; out vec2 vU; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 uCam; uniform vec2 uGridO, uGridIdx; uniform float uStep, uGridN, uCurv, uR0, uR1; uniform int uKind; uniform float uTime, uLife, uVolc, uCrater; uniform int uNC; uniform vec3 uClear[10]; // uClear: claros alrededor de los objetivos (x, z, radio)
out vec3 vP; out vec3 vN; out vec3 vC; out vec2 vL; flat out float vR; flat out float vCold; out float vMist;
uvec2 pcg2(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v; }
vec2 h2(ivec2 p,uint s){ return vec2(pcg2(uvec2(p)+uvec2(s*7919u,s*104729u))>>8u)/16777216.0; }
void main(){
  ivec2 id=ivec2(uGridIdx)+ivec2(iCell); vec2 r=h2(id,uint(uKind)*5u+1u), r2=h2(id,uint(uKind)*5u+2u), r3=h2(id,uint(uKind)*5u+3u);
  vec2 rel=uGridO+(iCell+r)*uStep; vec2 cd=rel-uCam.xz; float dist=length(cd);
  int l=0; for(int k=0;k<uLevels-1;k++){ vec2 d=abs(rel-uCtr[l]); if(max(d.x,d.y)<uTex0*float(1<<l)*float(uT)*0.36) break; l++; }
  vec4 t=fetchH(rel,l); vec3 b=unpackB(t.b); vec4 n=texture(uNrm,vec3(uvL(rel,l),float(l))); vec3 gN=normalize(vec3(n.x,1.0,n.y));
  float h=hBil(rel,l,4.0); float s=0.0; float wD=max(0.0,1.0-b.x-b.y-b.z);
  if(uKind==0){ float d=b.z*smoothstep(0.36,0.52,gN.y)*step(3.5,h); d*=uLife; s=step(r2.x,d*1.02)*step(0.15,d)*mix(0.85,1.60,r2.y*r2.y)*(1.0-0.9*t.a); }
  else if(uKind==1){ float cl=smoothstep(-0.2,0.5,sin(rel.x*0.004+float(id.y)*0.0)+sin(rel.y*0.0051)); float d=(b.y*smoothstep(720.0,380.0,h+(r3.x-0.5)*220.0)*0.95*(1.0-0.6*uVolc)*uLife+b.z*t.a*0.6)*smoothstep(0.62,0.78,gN.y)*step(3.0,h); s=step(r2.x,d*(0.55+0.45*cl))*step(0.12,d)*mix(0.55,1.35,r2.y); }
  else { float d=(b.x*0.50*smoothstep(0.72,0.95,gN.y)+b.y*0.35+wD*(0.004+0.05*uCrater)); s=step(r2.x,d)*mix(0.18,1.0,pow(r2.y,5.0))*1.0; }
  s*=1.0-smoothstep(uR1*0.80,uR1,dist); if(uR0>0.0) s*=smoothstep(uR0*0.85,uR0,dist);
  if(s>=0.01) for(int k=0;k<uNC;k++) if(distance(rel,uClear[k].xy)<uClear[k].z) s=0.0;
  if(s<0.01){ gl_Position=vec4(2.0,2.0,2.0,0.0); vP=vN=vC=vec3(0.0); vU=vec2(-1.0); vL=vec2(0.0); vR=0.0; vCold=0.0; vMist=0.0; return; }
  float a=r3.y*6.2831853; float c=cos(a), si=sin(a); vec3 p=position; vec3 nn=normal;
  if(uKind==2){ p*=vec3(1.0,0.6+0.6*r3.x,0.8+0.4*r.x); }
  else p*=vec3(1.0,0.85+0.35*r3.x,1.0);
  p.xz=mat2(c,si,-si,c)*p.xz; nn.xz=mat2(c,si,-si,c)*nn.xz; p*=s;
  vP=vec3(rel.x,h,rel.y)+p-vec3(0.0,uKind==2?0.5*s:1.0*s,0.0); vN=nn; vC=color; vU=uv; vR=r3.x; vCold=t.a; vL=texture(uLit,vec3(uvL(rel,l),float(l))).rg; vMist=b.z+b.y*0.2+t.a*0.35;
  vec3 q=vP; q.y-=dot(cd,cd)*uCurv; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.0);
}
`;
export const PLANT_FRAG = HEAD + COMMON + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vC; in vec2 vL; flat in float vR; flat in float vCold; in float vMist; in vec2 vU; out vec4 o; uniform int uKind; uniform sampler2D uLeaf,uDet,uTree,uStrata; uniform vec3 uLeafA,uLeafB,uRock,uStone; uniform vec2 uWp;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); vec2 wp=vP.xz+uWp; vec3 a=abs(N); vec2 q=a.y>max(a.x,a.z)?wp:(a.x>a.z?vec2(wp.y,vP.y):vec2(wp.x,vP.y));
  float near=exp(-dist/500.0); vec3 alb; float sh=vL.x*cloudShadow(vP), ao=vL.y; float tl=0.0, al=1.0;
  if(uKind==2){ vec4 d=texture(uDet,q/12.0); N=normalize(N+vec3(d.r-0.5,0.0,d.g-0.5)*1.3*near); alb=mix(texture(uStrata,vec2(vP.y/512.0,0.25)).rgb,uStone,0.55)*(0.75+0.9*(d.b-0.4))*mix(0.65,1.0,vR); alb=mix(alb,vec3(0.85,0.88,0.93),vCold*smoothstep(0.35,0.7,N.y)); }
  else { vec4 d=texture(uTree,q/(uKind==0?22.0:15.0)); vec4 e=texture(uDet,q/7.0); N=normalize(N+(d.r-0.5)*2.0*vec3(a.z+a.y,0.0,a.x)*near+(d.g-0.5)*2.0*vec3(0.0,1.0-a.y,a.y)*near+(vec3(e.r,e.g,e.b)-0.5)*0.9*near);
    if(uKind==0) alb=mix(uLeafA,uLeafB,clamp(vR*1.15+0.35*(d.a-0.5),0.0,1.0))*mix(1.0,mix(0.35,1.65,smoothstep(0.12,0.72,d.b)),0.35+0.65*near)*1.05; else alb=mix(vec3(0.030,0.048,0.022),vec3(0.070,0.085,0.034),vR)*mix(0.9,mix(0.4,1.6,d.b),near);
    if(vU.x>=0.0){ vec4 lf=texture(uLeaf,vU); float w=max(fwidth(lf.a),0.02); float md=exp(-dist/900.0); al=clamp((lf.a-mix(0.30,0.42,md))/w+0.5,0.0,1.0); if(al<0.02) discard; float lm=lf.r/max(lf.a,0.05); N=normalize(vN); if(dot(N,V)<-0.2) N=normalize(N+V*0.5);
      alb=mix(uLeafA,uLeafB,clamp(vR*0.95+0.30*(lm-0.4)+0.25*(texture(uDet,wp/300.0).b-0.45),0.0,1.0))*mix(1.0,lm*2.1,0.35+0.65*md)*1.35; N=normalize(N+vec3(lm-0.5,0.0,0.5-lm)*0.5*md); } else if(uKind==0) alb*=0.35; else { float lf=texture(uTree,q/5.0).b; if(lf<0.50*(1.0-clamp(dot(N,V),0.0,1.0))&&dist<420.0) discard; alb*=mix(0.4,1.6,smoothstep(0.2,0.7,lf)); }
    alb*=vC.r; ao*=vC.r*0.75+0.25; tl=1.0; if(uKind==1||vCold>0.3) alb=mix(alb,vec3(0.80,0.84,0.90),smoothstep(0.25,0.75,vCold)*smoothstep(0.15,0.55,N.y+0.5*(d.b-0.5))); }
  alb*=1.0-0.30*uWet*(1.0-vCold); float ndl=dot(N,uKey); float nl=mix(max(ndl,0.0),clamp((ndl+0.35)/1.35,0.0,1.0),tl*0.45);
  vec3 col=alb*0.3183*uKeyCol*nl*sh+alb*(mix(uAmbHor,uAmbUp,0.5+0.5*N.y)*ao+uBounce*(0.6-0.5*N.y)*ao*0.8)+alb*boltLight(N,vP)*ao;
  col+=tl*alb*vec3(1.3,1.5,0.4)*uKeyCol*sh*pow(max(dot(-V,uKey),0.0),4.0)*0.30*vC.r;
  o=vec4(aerial(col,vP,vMist*(0.55+0.9*texture(uCloud,wp/4096.0).r)),al);
}
`;

// polvo, nieve o agua levantados por la nave
export const DUST_VERT = HEAD + /* glsl */`
in vec3 position; in vec3 iPos; in vec4 iDat; in vec3 iCol; uniform mat4 projectionMatrix, viewMatrix; out vec2 vQ; out vec4 vD; out vec3 vP; out vec3 vCol;
void main(){ vQ=position.xy; vD=iDat; vCol=iCol; vec4 v=viewMatrix*vec4(iPos,1.0); float a=iDat.w; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; v.xy+=q*iDat.x; vP=iPos; gl_Position=projectionMatrix*v; if(iDat.y<=0.0) gl_Position=vec4(2.0,2.0,2.0,0.0); }
`;
export const DUST_FRAG = HEAD + COMMON + /* glsl */`
in vec2 vQ; in vec4 vD; in vec3 vP; in vec3 vCol; out vec4 o;
void main(){ float r=dot(vQ,vQ); if(r>1.0) discard; float n=texture(uCloud,vQ*0.09+vD.zw*0.37).r*0.65+texture(uCloud,vQ*0.23+vD.wz*0.61).r*0.45; float a=vD.y*(1.0-smoothstep(0.05,1.0,r))*smoothstep(0.24,0.60,n);
  vec3 c=vCol*(uKeyCol*0.3183*(0.55+0.5*pow(max(dot(normalize(vP-uCam),uKey),0.0),3.0))*(0.75+0.5*n)+uAmbUp*0.9+uBounce*0.4); o=vec4(aerial(c,vP,0.0)*a,a); }
`;

export const GLOW_VERT = HEAD + `in vec3 position; in vec2 uv; out vec2 vQ; uniform mat4 projectionMatrix, modelViewMatrix; void main(){ vQ=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `;
export const FLAME_FRAG = HEAD + /* glsl */`
in vec2 vQ; out vec4 o; uniform float uPow, uTime; uniform vec3 uCol;
void main(){ float x=abs(vQ.x*2.0-1.0), y=clamp(vQ.y,0.0,1.0); float w=mix(1.0,0.12,pow(y,0.7)); float core=1.0-smoothstep(0.0,w,x); float fl=0.9+0.1*sin(uTime*61.0+y*9.0); float dm=0.75+0.35*sin(y*34.0-0.6);
  float a=pow(core,1.7)*pow(1.0-y,1.6)*fl; vec3 c=mix(uCol,vec3(1.0),pow(core,5.0)*(1.0-y)*0.8); o=vec4(c*a*uPow*mix(1.0,dm,core*0.6),0.0); }
`;

// ---------- revelado final
export const POST_DOWN = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
void main(){ vec3 c=vec3(0.0); float w=0.0; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 s=min(texture(uTex,vUv+vec2(x,y)*uPx).rgb,vec3(60.0)); float k=(x==0?2.0:1.0)*(y==0?2.0:1.0); if(uFirst>0.5) k/=1.0+max(s.r,max(s.g,s.b))*0.4; c+=s*k; w+=k; } o=vec4(c/w,1.0); }`;
export const POST_UP = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; void main(){ vec3 c=texture(uTex,vUv).rgb*4.0; c+=2.0*(texture(uTex,vUv+vec2(uPx.x,0)).rgb+texture(uTex,vUv-vec2(uPx.x,0)).rgb+texture(uTex,vUv+vec2(0,uPx.y)).rgb+texture(uTex,vUv-vec2(0,uPx.y)).rgb); c+=texture(uTex,vUv+uPx).rgb+texture(uTex,vUv-uPx).rgb+texture(uTex,vUv+vec2(uPx.x,-uPx.y)).rgb+texture(uTex,vUv+vec2(-uPx.x,uPx.y)).rgb; o=vec4(c/16.0,0.55); }`;
export const POST_FINAL = HEAD + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBloom; uniform float uExp, uT0, uSat, uAsp, uDrops, uTime; uniform vec3 uTint;
// gotas en el cristal de la cabina: cada una devuelve hacia dónde desvía la mirada (xy) y su opacidad (z)
vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec3 bead(vec2 p,float sc,float seed,float per){ float am=uDrops*mix(0.12,1.0,smoothstep(0.22,0.50,length(p*vec2(0.8,1.1)))); // el centro queda más limpio, para leer la proyección
  vec2 g=p*sc, i=floor(g); float t=uTime/per+h3(i+seed).z*17.0, f=fract(t); vec3 h=h3(i+seed+floor(mod(t,512.0))*7.31); if(h.z>am) return vec3(0.0);
  float r=(0.10+0.17*h.x*h.x)*smoothstep(0.0,0.03,f)*(1.0-smoothstep(0.5,1.0,f)); vec2 d=(g-i-0.5-(h.xy-0.5)*0.45)*vec2(1.0,0.86)/max(r,1e-3); float l=dot(d,d); return l>1.0?vec3(0.0):vec3(d*(0.4+0.6*l),smoothstep(1.0,0.6,l)); }
vec3 runner(vec2 p,float N,float seed){ p.y-=0.03; float R=length(p); if(R<0.16) return vec3(0.0); vec2 e=p/R; float a=atan(p.y,p.x)/6.2831853*N, s=floor(a); vec3 hs=h3(vec2(s,seed)); // corren hacia fuera desde el punto de fuga
  float y=log(R)*1.25-uTime*(0.45+0.55*hs.x)+hs.y*9.0, i=floor(y); y-=i; vec3 h=h3(vec2(s,mod(i,512.0)+seed)); if(h.z>uDrops*0.7) return vec3(0.0);
  float x=a-s-0.5-(h.x-0.5)*0.4-0.10*sin(y*11.0+h.y*6.28), w=(0.13+0.13*h.y)*smoothstep(0.10,0.25,R); float head=length(vec2(x/w,(y-0.80)/0.055)); float q=min(x/(w*0.55),1.0); float tail=smoothstep(0.05,0.8,y)*step(y,0.80);
  if(head<1.0) return vec3((vec2(-e.y,e.x)*x/w+e*(y-0.80)/0.055)*(0.4+0.6*head),smoothstep(1.0,0.7,head)); q=abs(x)/(w*0.6); return q<1.0?vec3(vec2(-e.y,e.x)*x/w,(1.0-q*q)*tail*0.85):vec3(0.0); }
vec3 glass(vec2 uv,vec3 c){ float m=smoothstep(2.0,7.0,texture(uTex,uv).a); if(m<=0.0) return c; vec2 p=(uv-0.5)*vec2(uAsp,1.0)/max(min(uAsp,1.0),0.6); float k=0.085; vec3 g=runner(p,40.0,3.0); if(g.z<0.05){ g=bead(p,15.0,1.0,5.0); k=0.07; } if(g.z<0.05){ g=bead(p,29.0,40.0,3.4); k=0.045; } if(g.z<0.05){ g=bead(p,50.0,80.0,2.3); k=0.03; } if(g.z<=0.0) return c;
  vec2 u=clamp(uv-g.xy*vec2(k/uAsp,k),0.002,0.998); vec3 r=texture(uTex,u).rgb*(1.10-0.24*dot(g.xy,g.xy)); r+=texture(uBloom,vec2(0.5,0.85)).rgb*0.55*smoothstep(0.35,0.0,length(g.xy-vec2(-0.30,0.42))); return mix(c,r,g.z*m); }
vec3 aces(vec3 v){ v=mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*v; vec3 a=v*(v+0.0245786)-0.000090537, b=v*(0.983729*v+0.4329510)+0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*(a/b),0.0,1.0); }
void main(){ vec3 c=texture(uTex,vUv).rgb; if(uDrops>0.0) c=glass(vUv,c); vec3 b=texture(uBloom,vUv).rgb; c=mix(c,b,0.055)+b*0.012; vec2 q=(vUv-0.5)*vec2(min(uAsp,1.8),1.0); c*=1.0-0.34*smoothstep(0.25,1.25,dot(q,q)*1.6);
  c*=uExp*uTint; c=aces(c*1.55); float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,uSat); c=pow(max(c,0.0),vec3(1.0/2.2));
  float n=fract(sin(dot(gl_FragCoord.xy+uT0,vec2(12.9898,78.233)))*43758.5453); o=vec4(c+(n-0.5)*0.016,1.0); }
`;

// ---------- mapa
export const MAP_FRAG = HEAD + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uM, uDet; uniform vec2 uOff, uRes; uniform float uMpp, uTx, uN, uK; uniform vec2 uWorld; uniform vec3 uSandA,uSandB,uRock,uLeafA,uLeafB,uMesaA,uMesaB; uniform float uVolc,uLife,uSnow,uIce;
vec4 F(vec2 q){ vec2 fl=floor(q), f=q-fl; ivec2 i=ivec2(fl), m=ivec2(int(uN)-1); vec4 a=texelFetch(uM,clamp(i,ivec2(0),m),0),b=texelFetch(uM,clamp(i+ivec2(1,0),ivec2(0),m),0),c=texelFetch(uM,clamp(i+ivec2(0,1),ivec2(0),m),0),d=texelFetch(uM,clamp(i+ivec2(1,1),ivec2(0),m),0);
  vec4 r=mix(mix(a,b,f.x),mix(c,d,f.x),f.y); vec3 ub=vec3(0.0); float w[4]; w[0]=(1.0-f.x)*(1.0-f.y); w[1]=f.x*(1.0-f.y); w[2]=(1.0-f.x)*f.y; w[3]=f.x*f.y; vec4 s=vec4(a.b,b.b,c.b,d.b); r.b=s.x; return r; }
vec3 U(vec2 q){ ivec2 i=clamp(ivec2(floor(q+0.5)),ivec2(0),ivec2(int(uN)-1)); float v=texelFetch(uM,i,0).b; return vec3(mod(v,256.0),mod(floor(v/256.0),256.0),floor(v/65536.0))/255.0; }
void main(){ vec2 px=vec2(vUv.x-0.5,0.5-vUv.y)*uRes; vec2 q=(px*uMpp-uOff)/uTx+uN*0.5; vec4 t=F(q); float e=1.0;
  float hx=max(F(q+vec2(e,0)).r,0.0)-max(F(q-vec2(e,0)).r,0.0), hz=max(F(q+vec2(0,e)).r,0.0)-max(F(q-vec2(0,e)).r,0.0); vec3 n=normalize(vec3(-hx,2.0*e*uTx/1.7,-hz)); float up=n.y;
  vec3 b=U(q); float wD=max(0.0,1.0-b.x-b.y-b.z); float h=t.r; vec2 wp=uWorld+px*uMpp; vec4 d=texture(uDet,wp/4096.0);
  vec3 sand=mix(uSandA,uSandB,d.b); vec3 mesa=mix(uMesaA,uMesaB,smoothstep(-20.0,480.0,h)); mesa=mix(mesa*0.62,mesa,smoothstep(0.5,0.85,up));
  vec3 mt=mix(mix(uRock*0.9,vec3(0.17,0.17,0.10),uLife*(1.0-0.6*uVolc)),uRock*1.15,smoothstep(300.0,800.0,h)); vec3 jg=mix(uLeafA,uLeafB,d.b)*1.7; vec3 c=wD*sand+b.x*mesa+b.y*mt+b.z*jg;
  float line=mix(1080.0,-60.0,t.a)+150.0*(d.b-0.5); c=mix(c,vec3(0.84,0.88,0.93)*(1.0-0.40*uIce),uSnow*smoothstep(line-60.0,line+130.0,h)*smoothstep(0.45,0.7,up));
  vec3 L=normalize(vec3(-0.62,0.62,-0.50)); float li=max(dot(n,L),0.0)/0.62; vec3 col=c*(vec3(0.26,0.31,0.42)+vec3(1.12,1.02,0.86)*pow(li,1.15));
  if(h<0.0){ float dp=clamp(-h/16.0,0.0,1.0); col=mix(vec3(0.10,0.30,0.31),vec3(0.022,0.105,0.15),dp); }
  if(uVolc>0.5) col=mix(col,vec3(1.0,0.26,0.04),smoothstep(0.30,0.55,(t.g-0.5)*0.5));
  float ci=uK; float g=h/ci; float fw=fwidth(g); float ln=1.0-smoothstep(0.0,1.3,abs(fract(g-0.5)-0.5)/max(fw,1e-4)); float g5=g/5.0; float l5=1.0-smoothstep(0.0,1.5,abs(fract(g5-0.5)-0.5)/max(fwidth(g5),1e-4)); if(h>0.0) col*=1.0-0.16*ln*(1.0-smoothstep(0.35,0.7,fw))-0.24*l5*(1.0-smoothstep(0.4,0.8,fw*0.2));
  vec2 v=vUv-0.5; col*=1.0-0.55*dot(v,v); col=pow(max(col,0.0),vec3(1.0/2.2)); o=vec4(col,1.0); }
`;
