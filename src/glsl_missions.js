import { COMMON, CLIP } from './glsl_scene.js';
import { NOISE, WORLD } from './glsl_terrain.js';
const HEAD = `precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;\n`;

// Altura del mundo en puntos sueltos: una fila por punto; las columnas son una rejilla uK x uK alrededor
export const GEN_POINTS = HEAD + NOISE + WORLD + /* glsl */`
uniform vec2 uPts[64]; uniform int uK; uniform float uStep; out vec4 o;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec2 off=vec2(c.x%uK,c.x/uK)-float(uK-1)*0.5; o=world(uPts[c.y]+off*uStep); }
`;

const OUT = `out vec3 vP; out vec3 vN; out vec3 vC; out vec2 vL; out float vMist; out float vGl; out float vCold;\n`;
// Objetivos, apoyados en el mismo relieve que se dibuja. Con SHADOW, su sombra proyectada sobre el terreno.
export const TARGET_VERT = HEAD + CLIP + OUT + /* glsl */`
in vec3 position; in vec3 normal; in vec3 color; in vec2 aux; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 uCam, uKey; uniform vec2 uPos; uniform float uRot, uTilt, uLift, uWreck, uCurv, uTime;
int lod(vec2 rel){ int l=0; for(int k=0;k<uLevels-1;k++){ vec2 d=abs(rel-uCtr[l]); if(max(d.x,d.y)<uTex0*float(1<<l)*float(uT)*0.36) break; l++; } return l; }
void main(){
  int l=lod(uPos); vec4 t=fetchH(uPos,l); vec3 b=unpackB(t.b); vec2 g=-texture(uNrm,vec3(uvL(uPos,l),float(l))).xy;
  vec3 p=position, n=normal; float s=aux.y*(1.0-uWreck)*uTime*0.9; float c=cos(s), k=sin(s); p.xz=mat2(c,k,-k,c)*p.xz; n.xz=mat2(c,k,-k,c)*n.xz;
  if(uWreck>0.0&&p.y>0.0){ vec3 q=p; p.y*=mix(1.0,0.42,uWreck*smoothstep(2.0,14.0,q.y)); p+=uWreck*vec3(sin(q.y*0.9+q.z*0.6),0.35*sin(q.x*0.8+q.z),sin(q.x*0.5-q.y*0.7))*min(q.y*0.10,1.3); }
  c=cos(uRot); k=sin(uRot); p.xz=mat2(c,-k,k,c)*p.xz; n.xz=mat2(c,-k,k,c)*n.xz;
  p.y+=dot(clamp(g,-0.7,0.7),p.xz)*uTilt; float h=max(hBil(uPos,l,4.0),0.0)+uLift;
  vP=vec3(uPos.x,h,uPos.y)+p; vN=n; vC=color; vL=texture(uLit,vec3(uvL(uPos,l),float(l))).rg; vMist=b.z+b.y*0.2+t.a*0.35; vGl=aux.x*(1.0-uWreck); vCold=t.a;
#ifdef SHADOW
  float up=max(p.y,0.0); vec2 q=vP.xz-uKey.xz/max(uKey.y,0.13)*up; int m=lod(q); float dd=length(q-uCam.xz); vP=vec3(q.x,max(hBil(q,m,4.0),0.0)+0.25+dd*0.0015,q.y); vL=texture(uLit,vec3(uvL(q,m),float(m))).rg;
#endif
  vec2 cd=vP.xz-uCam.xz; vec3 w=vP; w.y-=dot(cd,cd)*uCurv; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0);
}
`;
export const MISSILE_VERT = HEAD + OUT + /* glsl */`
in vec3 position; in vec3 normal; in vec3 color; in vec2 aux; uniform mat4 projectionMatrix, viewMatrix, modelMatrix; uniform vec3 uCam; uniform float uCurv;
void main(){ vec4 p=modelMatrix*vec4(position,1.0); vP=p.xyz; vN=mat3(modelMatrix)*normal; vC=color; vL=vec2(1.0); vMist=0.0; vGl=aux.x; vCold=0.0; vec2 cd=p.xz-uCam.xz; p.y-=dot(cd,cd)*uCurv; gl_Position=projectionMatrix*viewMatrix*p; }
`;
export const TARGET_FRAG = HEAD + COMMON + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vC; in vec2 vL; in float vMist; in float vGl; in float vCold; out vec4 o; uniform sampler2D uDet; uniform vec2 uWp; uniform float uWreck, uGlow;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec2 wp=vP.xz+uWp; vec3 a=abs(N); vec2 q=a.y>max(a.x,a.z)?wp:(a.x>a.z?vec2(wp.y,vP.y):vec2(wp.x,vP.y));
  vec4 d=texture(uDet,q/19.0), e=texture(uDet,q/64.0); vec3 alb=vC*(0.62+0.42*d.b+0.38*e.b); alb=mix(alb,vec3(0.022,0.019,0.017)*(0.5+d.b),uWreck*0.94);
  alb=mix(alb,vec3(0.82,0.85,0.90),smoothstep(0.35,0.8,vCold)*smoothstep(0.55,0.9,N.y+0.3*(d.b-0.5))*(1.0-0.7*uWreck)); alb*=1.0-0.30*uWet*(1.0-vCold);
  float sh=vL.x*cloudShadow(vP), nl=max(dot(N,uKey),0.0), ao=mix(1.0,vL.y,0.5); vec3 H=normalize(V+uKey);
  vec3 col=alb*0.3183*uKeyCol*nl*sh+alb*(mix(uAmbHor,uAmbUp,0.5+0.5*N.y)+uBounce*(0.6-0.5*N.y)*0.8)*ao+uKeyCol*sh*nl*0.018*pow(max(dot(N,H),0.0),24.0)*(1.0-uWreck)+alb*boltLight(N,vP);
  float bl=vGl>1.5?step(0.0,sin(uTime*4.0))*1.6:vGl*mix(0.10,0.9,uNight); col+=vC*bl*uGlow;
  o=vec4(aerial(col,vP,vMist*(0.55+0.9*texture(uCloud,wp/4096.0).r)),1.0);
}
`;
// oscurece el terreno solo en la parte que aporta la luz directa
export const SHADOW_FRAG = HEAD + COMMON + /* glsl */`
in vec3 vP; in vec2 vL; out vec4 o;
void main(){ vec3 k=uKeyCol*0.3183*max(uKey.y,0.02)*vL.x*cloudShadow(vP), a=uAmbUp*0.9+uBounce*0.3; float f=exp(-length(vP-uCam)/6000.0); o=vec4(mix(vec3(1.0),a/(a+k+1e-6),0.92*f),1.0); }
`;

// fuego y humo. iDat: tamaño, opacidad, calor, giro
export const FX_VERT = HEAD + /* glsl */`
in vec3 position; in vec3 iPos; in vec4 iDat; in vec3 iCol; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 uCam; uniform float uCurv; out vec2 vQ; out vec4 vD; out vec3 vP; out vec3 vCol;
void main(){ vQ=position.xy; vD=iDat; vCol=iCol; vP=iPos; vec3 w=iPos; vec2 cd=w.xz-uCam.xz; w.y-=dot(cd,cd)*uCurv; vec4 v=viewMatrix*vec4(w,1.0); float a=iDat.w; v.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*iDat.x; gl_Position=projectionMatrix*v; }
`;
export const FX_FRAG = HEAD + COMMON + /* glsl */`
in vec2 vQ; in vec4 vD; in vec3 vP; in vec3 vCol; out vec4 o; uniform float uGlow;
void main(){ float r=dot(vQ,vQ); if(r>1.0) discard; float n=texture(uCloud,vQ*0.17+vD.w*vec2(0.37,0.61)).r*0.55+texture(uCloud,vQ*0.42+vD.w*vec2(0.71,0.23)).r*0.45; n=clamp((n-0.5)*2.7+0.5,0.0,1.0);
  float a=clamp(vD.y*smoothstep(0.0,0.32,n*0.85+0.45-r*1.15)*(1.0-smoothstep(0.7,1.0,r)),0.0,1.0); if(a<0.004) discard;
  vec3 c=vCol*(uKeyCol*0.3183*(0.35+0.45*(vQ.y*0.5+0.5)*uKey.y+0.15)*(0.35+1.1*n)+uAmbUp*(0.45+0.8*n)+uBounce*0.4); float h=vD.z*(1.0-0.55*r)*smoothstep(0.20,0.75,n);
  c=aerial(c,vP,0.0); c+=mix(vec3(1.0,0.13,0.015),vec3(1.0,0.66,0.26),clamp(h*0.8,0.0,1.0))*h*h*uGlow*1.9*exp(-length(vP-uCam)/14000.0); o=vec4(c*a,a); }
`;
