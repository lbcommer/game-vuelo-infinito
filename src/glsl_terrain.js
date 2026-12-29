// Generación del mundo en GPU. Todo depende de uSeed y uWorld*: otro juego de parámetros = otro planeta.
export const NOISE = /* glsl */`
uniform uint uSeed;
uvec2 pcg2(uvec2 v){
  v = v*1664525u + 1013904223u;
  v.x += v.y*1664525u; v.y += v.x*1664525u;
  v ^= v>>16u;
  v.x += v.y*1664525u; v.y += v.x*1664525u;
  v ^= v>>16u;
  return v;
}
vec2 hash2(ivec2 p, uint s){
  return vec2(pcg2(uvec2(p) + uvec2(s*7919u + uSeed, s*104729u + uSeed*31u)) >> 8u) / 16777216.0;
}
vec2 grad2(ivec2 p, uint s){ float a = hash2(p,s).x*6.2831853; return vec2(cos(a), sin(a)); }
// ruido de gradiente con derivadas (valor, d/dx, d/dy), aprox. [-1,1]
vec3 gnd(vec2 p, uint s){
  vec2 fl = floor(p); ivec2 i = ivec2(fl); vec2 f = p - fl;
  vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  vec2 du = 30.0*f*f*(f*(f-2.0)+1.0);
  vec2 ga = grad2(i,s), gb = grad2(i+ivec2(1,0),s), gc = grad2(i+ivec2(0,1),s), gd = grad2(i+ivec2(1,1),s);
  float va = dot(ga,f), vb = dot(gb,f-vec2(1,0)), vc = dot(gc,f-vec2(0,1)), vd = dot(gd,f-vec2(1,1));
  return 1.45*vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd),
    ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va));
}
float gn(vec2 p, uint s){ return gnd(p,s).x; }
`;

export const WORLD = /* glsl */`
uniform vec4 uBias;      // dunas, cañón, montaña, selva
uniform float uColdBias;
uniform vec4 uRel;       // altura de cada relieve
uniform float uVolc, uLava, uCrater, uDry; // montañas volcánicas, lava, cráteres de impacto, sin mares
uniform float uTexel;    // tamaño del texel del nivel: se omiten octavas que no caben

float oct(float wl){ return smoothstep(2.0, 5.0, wl/uTexel); }

// pesos: x dunas, y cañón, z montaña, w selva;  cold aparte
vec4 climate(vec2 p, out float cold){
  vec2 w = p + 2400.0*vec2(gn(p/9000.0, 11u), gn(p/9000.0, 12u)) + 420.0*vec2(gn(p/1900.0,13u), gn(p/1900.0,14u));
  cold = smoothstep(0.12, 0.42, gn(w/34000.0, 15u) + uColdBias);
  vec2 q = w/19000.0;
  vec4 s = vec4(gn(q,21u), gn(q+7.3,22u), gn(q+3.1,23u), gn(q+5.7,24u));
  s += uBias; s.w -= cold*0.7; s.z += cold*0.25;
  s = exp(10.0*s);
  return s / (s.x+s.y+s.z+s.w);
}

float duneRow(vec2 p, float L, vec2 dir, float crest, uint s){
  vec2 q = p/L;
  float ph = dot(q,dir) + 0.75*gn(q*0.42, s) + 0.22*gn(q*1.15, s+1u);
  float t = fract(ph);
  float x = t/crest, y = (t-crest)/(1.0-crest);
  float up = x*(0.45+0.55*x);
  float dn = 1.0-y; dn = dn*(0.72+0.28*dn);
  float prof = t < crest ? up : dn;
  float a = smoothstep(-0.75, 0.55, gn(q*0.55+3.7, s+2u));
  return pow(prof, 1.12)*a;
}
float dunesH(vec2 p){
  float big = 0.5+0.5*gn(p/2600.0, 31u);
  float h = 88.0*duneRow(p, 640.0, vec2(0.94,0.34), 0.70, 32u)*(0.35+0.85*big);
  h += 17.0*duneRow(p, 210.0, vec2(0.80,0.60), 0.70, 36u)*(0.4+0.6*(1.0-big));
  h += 2.6*duneRow(p, 58.0, vec2(0.97,0.22), 0.68, 40u)*oct(58.0);
  h += 34.0*gn(p/1700.0, 44u);
  return h;
}

float terraces(float v, float n, float a, float b){
  float x = clamp(v,0.0,1.0)*n; float i = min(floor(x), n-1.0); float f = x-i;
  return (i + 0.20*f + 0.80*smoothstep(a, b, f))/n;
}
float canyonH(vec2 p, out float wall){
  vec2 q = p + 620.0*vec2(gn(p/2900.0,51u), gn(p/2900.0,52u)) + 150.0*vec2(gn(p/760.0,53u), gn(p/760.0,54u));
  float r  = abs(gn(q/6200.0, 55u))*1.25;
  float r2 = abs(gn(q/2700.0, 56u))*0.62 + 0.035;
  float d = min(r, r2); d = mix(d, r*r2/(r+r2)*1.6, 0.35);
  float er = 0.0;
  er += 0.040*gn(p/520.0, 57u);
  er += 0.020*(abs(gn(p/210.0, 58u))*2.0-0.6)*smoothstep(-0.5,0.5,gn(p/980.0,66u)); er += 0.022*gn(p/170.0+gn(p/300.0,67u), 68u);
  er += 0.011*(abs(gn(p/84.0, 59u))*2.0-0.6)*oct(84.0);
  er += 0.0045*gn(p/27.0, 60u)*oct(27.0);
  // agujas y mesetas aisladas en el fondo
  float bt = gn(q/1050.0, 61u);
  float isl = smoothstep(0.26, 0.62, bt)*0.27*smoothstep(0.03,0.10,d);
  float v = (max(d, isl) + er - 0.045)/0.21;
  float t = terraces(v + 0.035*gn(p/640.0,69u), 4.0, 0.72, 0.84);
  float t2 = terraces(v, 11.0, 0.55, 0.85);
  float h = mix(t, t2, 0.22)*470.0;
  h += clamp(v,0.0,1.6)*22.0 + 14.0*gn(p/900.0,62u);
  h += 1.4*gn(p/38.0,63u)*oct(38.0) + 0.5*gn(p/11.0,64u)*oct(11.0);
  wall = v;
  return h - 40.0;
}

// Barrancos orientados por la pendiente: cada octava surca la ladera que dejó la anterior
vec3 gully(vec2 p, vec2 side, uint s){
  vec2 fl = floor(p); ivec2 i = ivec2(fl); vec2 f = p-fl;
  vec2 cs = vec2(0.0); float wt = 0.0;
  for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){
    vec2 o = vec2(x,y); vec2 r = hash2(i+ivec2(x,y), s);
    vec2 d = f - o - (r-0.5)*0.9;
    float w = max(0.0, exp(-dot(d,d)*2.0) - 0.011);
    float a = dot(d, side)*6.2831853 + r.x*1.7;
    cs += w*vec2(cos(a), sin(a)); wt += w;
  }
  cs /= wt; float l = length(cs);
  return vec3(cs / max(l, 0.55), l);
}
float mountainH(vec2 p, out float ero){
  vec2 w = p + 500.0*vec2(gn(p/4300.0,71u), gn(p/4300.0,72u));
  vec3 a = gnd(w/6400.0, 73u), b = gnd(w/2700.0, 74u), c = gnd(w/1250.0, 75u);
  float A = 1250.0;
  float n = 0.50 + 0.56*a.x + 0.30*b.x + 0.12*c.x;
  vec2 g = 0.56*a.yz/6400.0 + 0.30*b.yz/2700.0 + 0.12*c.yz/1250.0;
  float sq = max(n, 0.0);
  float h = A*sq*(0.45+0.62*sq); g *= A*(0.45+1.24*sq);
  float amp = 125.0, wl = 820.0; ero = 0.0; float cum = 0.0;
  float fade = smoothstep(0.02, 0.35, sq);
  for(int k=0;k<5;k++){
    float o = oct(wl*0.6); if(o<=0.0) break;
    float sl = length(g); vec2 dir = sl>1e-5 ? g/sl : vec2(1,0);
    vec2 side = vec2(-dir.y, dir.x);
    vec3 cs = gully(p/wl, side, 80u+uint(k));
    float st = amp*o*fade*smoothstep(0.03, 0.55, sl);
    h += st*(cs.x-0.25);
    g += st*(-cs.y)*side*6.2831853/wl*0.85;
    ero += cs.x*st/125.0; cum += amp/125.0;
    amp *= 0.47; wl *= 0.48;
  }
  ero = clamp(0.5+0.5*ero/1.2, 0.0, 1.0);
  h += 5.0*(1.0-2.0*abs(gn(p/46.0,91u)))*oct(46.0)*fade + 1.6*gn(p/14.0,92u)*oct(14.0)*fade;
  return h;
}

float jungleH(vec2 p){
  float h = 60.0 + 95.0*gn(p/1900.0,101u) + 38.0*gn(p/720.0,102u) + 9.0*gn(p/210.0,103u);
  // torres kársticas
  vec2 w = p + 60.0*vec2(gn(p/260.0,104u), gn(p/260.0,105u)) + 16.0*vec2(gn(p/70.0,106u), gn(p/70.0,107u));
  float zone = smoothstep(-0.15, 0.35, gn(p/5200.0,108u));
  vec2 q = w/780.0; vec2 fl = floor(q); float tw = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    ivec2 c = ivec2(fl)+ivec2(x,y); vec2 r = hash2(c,110u), r2 = hash2(c,111u);
    if(r2.x > 0.72) continue;
    float d = length((q - vec2(c) - 0.2 - 0.6*r)*vec2(1.0, 0.75+0.5*r2.y))*780.0;
    float R = 95.0 + 165.0*r2.y*r2.y;
    float t = 1.0 - smoothstep(R*0.50, R*0.98, d); t = mix(t, sqrt(max(t,0.0)), 0.45);
    tw = max(tw, t*(0.75+0.25*t)*(150.0+300.0*r.x));
  }
  h += tw*uRel.w*zone*(1.0-0.80*smoothstep(13.0,55.0,uTexel));
  // río serpenteante
  vec2 m = p + 520.0*vec2(gn(p/2300.0,121u), gn(p/2300.0,122u));
  float r = abs(gn(m/5200.0,123u));
  float bank = smoothstep(0.018, 0.085, r);
  h = mix(-26.0, max(h, 5.0), bank);
  float k = 1.0-smoothstep(0.0,0.12,abs(fract(p.x)*0.0));
  h += 3.2*gn(p/19.0,124u)*oct(19.0)*bank;
  return h;
}

// Volcanes: conos con cráter, coladas y ríos de lava. L: lava (0..1). El sorteo de conos se repite en plumes.js
float volcanoH(vec2 p, out float L){
  float h = 45.0 + 75.0*gn(p/2600.0,131u) + 26.0*gn(p/900.0,132u); L = 0.0;
  float ri = 1.0-2.0*abs(gn(p/230.0 + 0.6*gn(p/400.0,133u),134u)); h += 9.0*ri*oct(230.0) + 3.4*(1.0-2.0*abs(gn(p/61.0,140u)))*oct(61.0) + 0.9*gn(p/15.0,141u)*oct(15.0);
  vec2 q = p/7400.0; ivec2 fl = ivec2(floor(q)); float cone = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    ivec2 c = fl+ivec2(x,y); vec2 r = hash2(c,135u), r2 = hash2(c,136u); if(r2.x > 0.82) continue;
    vec2 e = (q-vec2(c)-0.2-0.6*r)*7400.0; float d = length(e), R = 1500.0+1700.0*r2.y; if(d > R*1.45) continue;
    vec2 u = e/max(d,1.0); float H = R*(0.31+0.11*r.y), rim = 0.10+0.05*r.x; float t = d/R; t *= 1.0+0.16*gn(e/900.0+r*9.0,137u)*smoothstep(rim,rim*3.0,t);
    float rg = abs(gn(u*4.0+r*31.0,138u))*0.62 + abs(gn(u*11.0+r*17.0+e/2600.0,139u))*0.40;
    float s = max(1.0-t,0.0), v = H*pow(s,2.0)*(1.0-0.34*rg*smoothstep(rim,rim*3.5,t)); float top = H*(1.0-rim)*(1.0-rim), dp = 45.0+70.0*r2.y;
    v = mix(v, top-dp, smoothstep(rim*1.02,rim*0.62,t));
    if(r2.x < 0.55 && uLava > 0.0){
      float l = smoothstep(rim*0.78,rim*0.55,t);
      for(int k=0;k<2;k++){ float a = 6.2831853*(k==0?r.y:r2.y*3.7+0.31); vec2 f = vec2(cos(a),sin(a)); float al = dot(e,f), ac = dot(e,vec2(-f.y,f.x)) + 0.14*al*gn(vec2(al/620.0,r.x*50.0+float(k)*9.0),142u);
        float w = max(20.0+0.022*al, uTexel*0.8); float g = smoothstep(w*1.7,w*0.5,abs(ac))*smoothstep(rim*R*0.95,rim*R*1.1,al)*smoothstep(R*1.35,R*(0.8+0.4*r.x),al); v -= 9.0*g; l = max(l,g); }
      L = max(L,l); }
    cone = max(cone, v); }
  h = h*(1.0-0.5*smoothstep(0.0,300.0,cone)) + cone;
  vec2 m = p + 480.0*vec2(gn(p/2100.0,143u), gn(p/2100.0,144u)); float g = uLava*smoothstep(0.0,0.12,gn(p/9500.0,146u))*(1.0-smoothstep(60.0,140.0,cone)); // ríos en el llano
  if(g > 0.0){ float w = 0.0065+uTexel*0.00012, f = g*smoothstep(w*1.9,w*0.8,abs(gn(m/6100.0,145u))); h -= 10.0*f; L = max(L,f); }
  return h;
}
// Cráteres de impacto en tres tamaños
float cratersH(vec2 p){
  float h = 0.0, C = 6400.0;
  for(int k=0;k<3;k++){ if(C*0.12 < uTexel*2.0) break; vec2 q = p/C+float(k)*0.37; ivec2 fl = ivec2(floor(q));
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 c = fl+ivec2(x,y); vec2 r = hash2(c,150u+uint(k)*2u), r2 = hash2(c,151u+uint(k)*2u); if(r2.x > 0.66) continue;
      vec2 e = q-vec2(c)-0.2-0.6*r; float Rn = 0.09+0.25*r2.y*r2.y, d = length(e)/Rn; if(d > 1.75) continue; d *= 1.0+0.10*gn(e/Rn*1.4+r*40.0,157u);
      float D = min(Rn*C*0.27,230.0)*(0.55+0.45*r.x), rim = 0.24*D; float b = d < 1.0 ? max((d*d-1.0)*D+rim, mix(-0.60*D,(d*d-1.0)*D+rim,0.12)) : rim*exp(-(d-1.0)*(d-1.0)/0.055);
      if(k==0) b += 0.32*D*exp(-d*d/0.016); h += b; }
    C *= 0.27; }
  return h;
}

// h, erosión, pesos empaquetados, frío
vec4 world(vec2 p){
  float cold; vec4 w = climate(p, cold);
  vec4 k = max(w-0.004, 0.0); k /= (k.x+k.y+k.z+k.w);
  float base = 60.0 + 60.0*gn(p/13000.0, 1u);
  float h = base, ero = 0.5, wall = 0.0;
  if(k.x>0.0) h += k.x*(dunesH(p)*uRel.x + 70.0);
  if(k.y>0.0) h += k.y*(canyonH(p, wall)*uRel.y + 60.0);
  if(k.z>0.0 && uVolc>0.5){ float l; h += k.z*(volcanoH(p, l) + 60.0); ero = 0.5 + 2.0*l*k.z; } // la lava viaja en el canal de erosión
  else if(k.z>0.0){ float e; h += k.z*(mountainH(p, e)*uRel.z + 60.0); ero = mix(0.5, e, k.z); }
  if(k.w>0.0) h += k.w*(jungleH(p) - base*0.9);
  if(uCrater>0.0) h += uCrater*cratersH(p);
  if(uDry>0.5 && h<40.0) h = 3.0 + 37.0*exp((h-40.0)/37.0); // sin mares: los fondos quedan como lechos secos
  vec3 b = floor(k.yzw*255.0+0.5);
  return vec4(h, ero, b.x + b.y*256.0 + b.z*65536.0, cold);
}
`;

export const VERT_FS = /* glsl */`
in vec3 position; out vec2 vUv;
void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HEAD = `precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;\n`;

// texel toroidal -> índice de texel en el mundo
const TORO = /* glsl */`
uniform ivec2 uBase; uniform int uT;
ivec2 worldIdx(ivec2 t){ ivec2 b = ((uBase % uT) + uT) % uT; return uBase + ((t - b + uT) % uT); }
`;

export const GEN_HEIGHT = HEAD + NOISE + WORLD + TORO + /* glsl */`
out vec4 o;
void main(){ o = world(vec2(worldIdx(ivec2(gl_FragCoord.xy)))*uTexel); }
`;

export const GEN_PROBE = HEAD + NOISE + WORLD + /* glsl */`
uniform vec2 uOrg; out vec4 o;
void main(){ o = world(uOrg + floor(gl_FragCoord.xy)*uTexel*1.0); }
`;

export const GEN_NORMAL = HEAD + TORO + /* glsl */`
uniform sampler2DArray uH; uniform int uL; uniform float uTexel; out vec4 o;
float H(ivec2 i){ return max(texelFetch(uH, ivec3(((i%uT)+uT)%uT, uL), 0).r, 0.0); }
void main(){
  ivec2 t = ivec2(gl_FragCoord.xy); ivec2 w = worldIdx(t), r = w-uBase;
  ivec2 lo = max(-r, ivec2(-1)), hi = min(ivec2(uT-1)-r, ivec2(1));
  vec4 c = texelFetch(uH, ivec3(t,uL), 0);
  float dx = (H(t+ivec2(hi.x,0)) - H(t+ivec2(lo.x,0)))/(float(hi.x-lo.x)*uTexel);
  float dz = (H(t+ivec2(0,hi.y)) - H(t+ivec2(0,lo.y)))/(float(hi.y-lo.y)*uTexel);
  int k = 3; ivec2 l3 = max(-r, ivec2(-k)), h3 = min(ivec2(uT-1)-r, ivec2(k));
  float cv = (H(t+ivec2(h3.x,0))+H(t+ivec2(l3.x,0))+H(t+ivec2(0,h3.y))+H(t+ivec2(0,l3.y)))*0.25 - max(c.r,0.0);
  o = vec4(-dx, -dz, c.g, clamp(cv/(uTexel*3.0), -1.0, 1.0));
}
`;

// sombras del sol y oclusión marchando por el relieve (niveles gruesos a lo lejos)
export const MARCH = /* glsl */`
uniform sampler2DArray uH; uniform int uT; uniform int uLevels; uniform float uTex0;
uniform vec2 uCtr[10]; uniform vec2 uUvO[10];   // centro de cada nivel (rel. al origen) y desfase toroidal en texeles
float hAt(vec2 rel, int l){
  float tx = uTex0*float(1<<l); vec2 q = rel/tx + uUvO[l]; vec2 fl = floor(q); vec2 f = q-fl; ivec2 i = ivec2(fl);
  i = ((i%uT)+uT)%uT; ivec2 j = (i+1)%uT;
  float a=texelFetch(uH,ivec3(i,l),0).r, b=texelFetch(uH,ivec3(j.x,i.y,l),0).r, c=texelFetch(uH,ivec3(i.x,j.y,l),0).r, d=texelFetch(uH,ivec3(j,l),0).r;
  return max(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), 0.0);
}
int pick(vec2 rel, int l){
  for(int k=0;k<6;k++){ if(l>=uLevels) return -1;
    vec2 d = abs(rel-uCtr[l]); if(max(d.x,d.y) < uTex0*float(1<<l)*(float(uT)*0.5-3.0)) return l; l++; }
  return -1;
}
float sunShadow(vec3 p, vec3 L, int l0, float px){
  float hl = length(L.xz); if(L.y < -0.05) return 0.0;
  vec2 d = L.xz/max(hl,1e-4); float sl = L.y/max(hl,1e-4);
  float s = 1.0, t = px*1.6;
  for(int k=0;k<46;k++){
    float y = p.y + t*sl; if(y > 2600.0) break;
    int want = max(l0, int(floor(log2(max(t*0.045/uTex0, 1.0)))));
    vec2 q = p.xz + d*t; int l = pick(q, want); if(l<0) break;
    float clr = (y - hAt(q,l))/(t*0.022 + px*0.7);
    s = min(s, clr); if(s < -1.0) break;
    t = t*1.135 + px*0.6;
  }
  return smoothstep(-1.0, 1.0, s);
}
`;
export const GEN_LIGHT = HEAD + MARCH + /* glsl */`
uniform ivec2 uBase; uniform int uL; uniform float uTexel; uniform vec3 uKey; uniform vec2 uOrgIdx; out vec4 o;
ivec2 worldIdx(ivec2 t){ ivec2 b = ((uBase % uT) + uT) % uT; return uBase + ((t - b + uT) % uT); }
void main(){
  ivec2 t = ivec2(gl_FragCoord.xy); vec2 rel = vec2(worldIdx(t)-uBase)*uTexel + uOrgIdx;
  float h = max(texelFetch(uH, ivec3(t,uL),0).r, 0.0);
  float sh = sunShadow(vec3(rel.x, h+uTexel*0.12, rel.y), uKey, uL, uTexel);
  float ao = 0.0; float j = fract(sin(dot(vec2(t%7),vec2(12.99,78.2)))*43758.5)*0.8;
  for(int a=0;a<8;a++){
    float an = (float(a)+j)*0.785398; vec2 d = vec2(cos(an),sin(an)); float mx = 0.0; float r = uTexel*2.5;
    for(int k=0;k<5;k++){ vec2 q = rel+d*r; int l = pick(q, uL+k/2); if(l<0) break;
      mx = max(mx, (hAt(q,l)-h)/r * (1.0-float(k)*0.08)); r *= 2.5; }
    ao += 1.0 - mx/sqrt(1.0+mx*mx);
  }
  o = vec4(sh, ao/8.0, 0.0, 1.0);
}
`;
export const SHIP_LIGHT = HEAD + MARCH + /* glsl */`
uniform vec3 uP; uniform vec3 uKey; out vec4 o;
void main(){ o = vec4(sunShadow(uP, uKey, 0, uTex0*4.0), 0.0, 0.0, 1.0); }
`;

// textura de detalle repetible: normal xy, altura, cavidad.  uMode 0 = roca/grano, 1 = copas de árbol, 2 = nubes
export const GEN_DETAIL = HEAD + /* glsl */`
uniform int uMode; uniform float uN; out vec4 o;
uvec2 pcg2(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v; }
vec2 h2(ivec2 p,int per,uint s){ p=((p%per)+per)%per; return vec2(pcg2(uvec2(p)+uvec2(s*7919u,s*104729u))>>8u)/16777216.0; }
float gn(vec2 p,int per,uint s){ vec2 fl=floor(p); ivec2 i=ivec2(fl); vec2 f=p-fl; vec2 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  float r[4]; for(int k=0;k<4;k++){ ivec2 c=ivec2(k&1,k>>1); float a=h2(i+c,per,s).x*6.2831853; r[k]=dot(vec2(cos(a),sin(a)),f-vec2(c)); }
  return 1.45*mix(mix(r[0],r[1],u.x),mix(r[2],r[3],u.x),u.y); }
float cellf(vec2 p,int per,uint s,out float id){ vec2 fl=floor(p); float m=9.0; id=0.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 c=ivec2(fl)+ivec2(x,y); vec2 r=h2(c,per,s); float R=0.75+0.5*h2(c,per,s+1u).x; float d=length(p-vec2(c)-r)/R; if(d<m){m=d;id=h2(c,per,s+2u).y;} } return m; }
vec2 H(vec2 uv){
  if(uMode==0){ float h=0.0,a=0.5; float per=4.0;
    for(int k=0;k<7;k++){ float n=gn(uv*per,int(per),uint(k)+3u); h+=a*(k%2==0? n : (0.55-abs(n)*1.6)); a*=0.56; per*=2.0; }
    float id; float c=cellf(uv*9.0+0.12*gn(uv*16.0,16,40u),9,50u,id); h+=0.30*smoothstep(0.55,0.0,c)*step(0.45,id);
    return vec2(h*0.5+0.4, 0.5+0.5*gn(uv*3.0,3,60u)); }
  if(uMode==1){ float id,id2; vec2 q=uv+0.012*vec2(gn(uv*20.0,20,1u),gn(uv*20.0,20,2u));
    float c=cellf(q*9.0,9,70u,id); float d=cellf(q*28.0,28,80u,id2); float e=cellf(q*64.0,64,90u,id2);
    float dome=sqrt(max(0.0,1.0-c*c*0.95)); float m=sqrt(max(0.0,1.0-d*d)); float k=sqrt(max(0.0,1.0-e*e));
    return vec2((dome*(0.62+0.38*id)+0.20*m+0.12*k)*0.72, id); }
  float h=0.0,a=0.55,per=3.0; for(int k=0;k<8;k++){ h+=a*gn(uv*per,int(per),uint(k)+100u); a*=0.54; per*=2.0; }
  float b=0.0; a=0.55; per=5.0; for(int k=0;k<7;k++){ b+=a*abs(gn(uv*per,int(per),uint(k)+130u)); a*=0.52; per*=2.0; }
  return vec2(0.5+0.5*h, clamp(b*1.4,0.0,1.0));
}
void main(){ vec2 uv=gl_FragCoord.xy/uN; vec2 c=H(uv); float e=1.0/uN;
  if(uMode==2){ o=vec4(c, 0.5+0.5*gn(uv*4.0,4,170u), 1.0); return; }
  float hx=H(uv+vec2(e,0)).x-H(uv-vec2(e,0)).x, hy=H(uv+vec2(0,e)).x-H(uv-vec2(0,e)).x;
  float s = uMode==0 ? 26.0 : 17.0;
  o=vec4(clamp(0.5-vec2(hx,hy)*s,0.0,1.0), clamp(c.x,0.0,1.0), c.y); }
`;
