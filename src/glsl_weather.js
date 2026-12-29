const HEAD = `precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;\n`;

// Lluvia y nieve: trazos en una caja que se repite alrededor de la cámara. Cada trazo se alarga según la velocidad
// relativa a la cámara, así que a gran velocidad vienen de frente.
export const PRECIP_VERT = HEAD + /* glsl */`
in vec3 position; in vec4 iSeed; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 uBox, uOffR, uOffS, uVelR, uVelS; uniform float uAmt, uFlake, uPx, uTime, uEmber; out vec2 vQ; out float vA; flat out float vS, vE;
void main(){
  bool sn=iSeed.w<uFlake; float k=fract(iSeed.w*97.31); vS=sn?1.0:0.0; vE=sn&&fract(iSeed.w*531.7)<0.10?uEmber:0.0; vQ=position.xy; gl_Position=vec4(2.0,2.0,2.0,0.0); vA=0.0; if(k>uAmt) return;
  vec3 p=mod(iSeed.xyz*uBox+(sn?uOffS:uOffR),uBox)-0.5*uBox; if(sn) p+=0.35*sin(uTime*vec3(1.3,0.9,1.7)*(0.6+k)+iSeed.zxy*40.0);
  vec3 v=sn?uVelS*0.007:uVelR*0.015; mat3 V=mat3(viewMatrix); vec3 a=V*p, b=V*(p-v); if(max(a.z,b.z)>-2.6) return; // ni dentro de la cabina ni detrás
  float r=sn?0.030+0.022*k:0.010, w=max(r,-a.z*uPx*(sn?1.15:0.85)); vec3 d=b-a; float l=length(d); d=l>1e-4?d/l:vec3(0,1,0);
  vec3 s=normalize(cross(d,normalize(a))+vec3(1e-5,0,0)); vec3 q=mix(a,b,position.x*0.5+0.5)+s*position.y*w+(sn?d*position.x*w:vec3(0.0));
  vA=(sn?0.95:0.5)*min(1.0,r/w*2.2)*(1.0-smoothstep(0.62,1.0,length(p/uBox)*2.0)); gl_Position=projectionMatrix*vec4(q,1.0);
}
`;
export const PRECIP_FRAG = HEAD + /* glsl */`
in vec2 vQ; in float vA; flat in float vS, vE; out vec4 o; uniform vec3 uAmbUp, uKeyCol, uTint; uniform float uGlow; // vE: pavesas encendidas
// con suavizado de bordes, vQ puede salirse de [-1,1] en trazos muy finos
void main(){ vec2 q=clamp(abs(vQ),0.0,1.0); float a=vA*(1.0-0.75*q.y*q.y)*(vS>0.5?1.0-q.x*q.x*q.x*q.x:1.0-0.8*q.x); vec3 c=(uAmbUp*1.25+uKeyCol*0.12)*(vS>0.5?1.15*uTint:1.25*uTint)+vE*uGlow*vec3(1.6,0.42,0.06); o=vec4(c*a,a); }
`;
// Rayo: cinta de cara a la cámara, con un grosor mínimo en píxeles para que se vea de lejos
export const BOLT_VERT = HEAD + /* glsl */`
in vec3 position; in vec3 dir; in vec2 aux; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 uCam, uO; uniform float uPx; out float vX; out float vB;
void main(){ vec3 p=position+uO; vec3 e=uCam-p; float d=length(e); vec3 s=normalize(cross(dir,e/d)); vX=sign(aux.x); vB=aux.y; p+=s*vX*max(abs(aux.x),d*uPx*(1.0+2.2*aux.y)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }
`;
export const BOLT_FRAG = HEAD + /* glsl */`
in float vX; in float vB; out vec4 o; uniform float uI;
void main(){ float x=clamp(1.0-abs(vX),0.0,1.0); o=vec4(vec3(0.62,0.74,1.0)*uI*vB*(x*x*1.0+pow(x,6.0)*3.0),0.0); }
`;
// Cristal de la cabina: no pinta nada, solo deja en el alfa la marca de dónde hay cristal a la vista; las gotas salen en el revelado
export const GLASS_VERT = HEAD + `in vec3 position; uniform mat4 projectionMatrix; void main(){ gl_Position=projectionMatrix*vec4(position.xy*14.0,-2.4,1.0); }`;
export const GLASS_FRAG = HEAD + `out vec4 o; void main(){ o=vec4(0.0,0.0,0.0,8.0); }`;
