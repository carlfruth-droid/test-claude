// Nastrizza – der Film. Raymarching in WebGL: vom Teig bis zur Bewertung.
// Alles wird live im Browser gerechnet (Signed Distance Fields, weiche Schatten, AO, Filmlook).
(function () {
  'use strict';

  var FS = [
    'precision highp float;',
    'uniform vec2 uRes; uniform float uTime, uKap, uFade, uSS;',
    'uniform vec3 uCamPos, uCamTar;',
    'uniform float uSheet, uLump, uRoll, uCrank;',            // Kapitel 1
    'uniform float uCutX, uCutZ, uOff;',                       // Kapitel 2
    'uniform float uSauce, uCheese, uTom, uBasil;',            // Kapitel 3
    'uniform float uBake, uMelt;',                              // Kapitel 4
    'uniform float uGap, uLift, uBite;',                        // Kapitel 5
    'uniform float uMedal, uStars;',                            // Kapitel 6
    '',
    '#define L 30.0',
    '#define WID 11.0',
    'float hash(float n){ return fract(sin(n)*43758.5453123); }',
    'float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
    'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x), mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x), f.y); }',
    'float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }',
    'float sdBox(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0); }',
    'float sdRBox(vec3 p, vec3 b, float r){ return sdBox(p, b-r)-r; }',
    'float sdCapZ(vec3 p, float h, float r){ p.z-=clamp(p.z,-h,h); return length(p)-r; }',
    'float sdCylY(vec3 p, float h, float r){ vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h); return min(max(d.x,d.y),0.0)+length(max(d,0.0)); }',
    'float sdCylZ(vec3 p, float h, float r){ vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h); return min(max(d.x,d.y),0.0)+length(max(d,0.0)); }',
    'float sdEll(vec3 p, vec3 r){ float k0=length(p/r), k1=length(p/(r*r)); return k0*(k0-1.0)/k1; }',
    'float sdTorusZ(vec3 p, vec2 t){ vec2 q=vec2(length(p.xy)-t.x,p.z); return length(q)-t.y; }',
    'float smin(float a, float b, float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }',
    'mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }',
    'float sdStar(vec2 p, float r, float rf){',
    '  const vec2 k1=vec2(0.809016994375,-0.587785252292); const vec2 k2=vec2(-k1.x,k1.y);',
    '  p.x=abs(p.x); p-=2.0*max(dot(k1,p),0.0)*k1; p-=2.0*max(dot(k2,p),0.0)*k2; p.x=abs(p.x); p.y-=r;',
    '  vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.0,r);',
    '  return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }',
    'vec2 U(vec2 a, vec2 b){ return a.x<b.x ? a : b; }',
    '',
    // Nastrizza-Streifen mit Belag in Streifen-Koordinaten (x längs, z quer, y=0 Unterseite)
    'vec2 nastrizza(vec3 q, float sauce, float cheese, float tom, float basil, float melt){',
    '  float puff = 0.12*uBake*smoothstep(4.6,5.4,abs(q.z));',
    '  float bub = uBake*0.10*smoothstep(0.62,0.8,noise(q.xz*0.9));',
    '  vec2 r = vec2(sdRBox(q-vec3(0.0,0.32,0.0), vec3(L*0.5,0.32+puff,WID*0.5), 0.3)-bub, 2.0);',
    '  if (r.x > 3.0) return r;',
    '  float top = 0.64;',
    '  if (sauce > 0.0){',
    '    float edge = -L*0.5 + sauce*(L+2.0) + (noise(q.zx*vec2(0.7,0.3))-0.5)*1.6;',
    '    float ds = sdRBox(q-vec3(0.0,top+0.03,0.0), vec3(L*0.5-0.55,0.07,WID*0.5-0.7), 0.06);',
    '    ds = max(ds, q.x-edge);',
    '    r = U(r, vec2(ds, 3.0));',
    '  }',
    '  for (int i=0;i<10;i++){',
    '    float fi=float(i); float cx=-L*0.5+(fi+0.5)*L/10.0+(hash(fi*3.1)-0.5)*0.9; float cz=(hash(fi*7.7)-0.5)*WID*0.45;',
    '    if (abs(q.x-cx)>3.0) continue;',
    '    float tt = cheese*10.0 - fi*0.55;',
    '    if (tt <= 0.0) continue;',
    '    float fall = max(0.0, 1.0-tt); fall = fall*fall*4.0;',
    '    float gr = 0.8+0.45*hash(fi*1.9);',
    '    vec3 c = vec3(cx, top+0.40*gr-0.26*melt+fall, cz);',
    '    vec3 rr = vec3((1.2+0.75*melt)*gr, (0.42-0.3*melt)*gr, (0.95+0.6*melt)*gr);',
    '    vec3 lq = q-c; lq.xz = rot(hash(fi*2.3)*3.0)*lq.xz;',
    '    float dc = sdEll(lq, rr) - 0.22*(noise(q.xz*1.6+fi)-0.5) - 0.04*noise(q.xz*6.0);',
    '    r = U(r, vec2(dc, 4.0));',
    '  }',
    '  if (tom > 0.0) for (int j=0;j<6;j++){',
    '    float fj=float(j); float cx=-L*0.5+(fj+0.5)*L/6.0+1.4; float cz=(mod(fj,2.0)-0.5)*WID*0.38;',
    '    if (abs(q.x-cx)>2.0) continue;',
    '    float tt = tom*6.0 - fj*0.6; if (tt<=0.0) continue;',
    '    float fall = max(0.0,1.0-tt); fall=fall*fall*8.0;',
    '    vec3 c = vec3(cx, top+0.12+fall-0.12*melt, cz);',
    '    float dt = max(length(q-c)-0.78, -(q.y-c.y));',
    '    r = U(r, vec2(dt, 5.0));',
    '  }',
    '  if (basil > 0.0) for (int k=0;k<5;k++){',
    '    float fk=float(k); float cx=-L*0.5+(fk+0.5)*L/5.0-0.8; float cz=(hash(fk*5.3)-0.5)*WID*0.4;',
    '    if (abs(q.x-cx)>2.2) continue;',
    '    float tt = basil*5.0 - fk*0.7; if (tt<=0.0) continue;',
    '    float fall = max(0.0,1.0-tt); fall=fall*fall*6.0;',
    '    vec3 lq = q-vec3(cx, top+0.45+fall, cz); lq.xz = rot(hash(fk)*6.28)*lq.xz;',
    '    lq.y -= 0.12*lq.x*lq.x*0.3;',
    '    float db = sdEll(lq, vec3(1.15,0.08,0.55));',
    '    r = U(r, vec2(db, 6.0));',
    '  }',
    '  return r;',
    '}',
    '',
    // Nudelmaschine (Kapitel 1)
    'vec2 maschine(vec3 p){',
    '  vec3 q = p-vec3(0.0,0.0,0.0);',
    '  float d = 1e9;',
    '  d = min(d, sdRBox(q-vec3(0.0,8.5,6.9), vec3(4.2,6.0,0.55), 0.35));',
    '  d = min(d, sdRBox(q-vec3(0.0,8.5,-6.9), vec3(4.2,6.0,0.55), 0.35));',
    '  d = min(d, sdRBox(q-vec3(0.0,14.6,0.0), vec3(4.4,0.5,7.4), 0.4));',
    '  d = min(d, sdRBox(q-vec3(-1.2,2.7,0.0), vec3(3.0,0.5,7.4), 0.4));',
    '  d = min(d, sdRBox(q-vec3(0.0,0.6,0.0), vec3(5.2,0.6,7.6), 0.5));',
    '  vec2 r = vec2(d, 7.0);',
    '  vec3 rq = q-vec3(0.3,9.9,0.0); r = U(r, vec2(sdCapZ(rq, 6.3, 0.95), 16.0));',
    '  rq = q-vec3(0.3,7.95,0.0); r = U(r, vec2(sdCapZ(rq, 6.3, 0.95), 16.0));',
    '  vec3 kq = q-vec3(0.3,8.9,7.6); r = U(r, vec2(sdCylZ(kq,0.6,0.55), 7.0));',
    '  vec3 aq = kq-vec3(0.0,0.0,0.8); aq.xy = rot(uCrank)*aq.xy;',
    '  r = U(r, vec2(sdRBox(aq-vec3(0.0,2.6,0.0), vec3(0.45,2.8,0.3), 0.2), 7.0));',
    '  r = U(r, vec2(sdCylZ(aq-vec3(0.0,5.2,1.5), 1.4, 0.55), 17.0));',
    '  vec3 dq = q-vec3(-2.0,12.0,-7.7); r = U(r, vec2(sdCylZ(dq,0.5,1.0), 17.0));',
    '  return r;',
    '}',
    'float bahnY(float x){ float t=max(x-4.5,0.0); return max(8.95-0.5*t*t/(1.0+0.12*t), 0.0); }',
    'vec2 teigbahn(vec3 p){',
    '  if (uSheet <= 0.0) return vec2(1e9, 2.0);',
    '  float y = bahnY(p.x);',
    '  float d = (abs(p.y-y-0.3)-0.3)*0.5;',
    '  d = max(d, abs(p.z)-WID*0.5);',
    '  d = max(d, max(0.9-p.x, p.x-(1.0+uSheet*30.0)));',
    '  return vec2(d, 2.0);',
    '}',
    '',
    'vec2 map(vec3 p){',
    '  vec2 r = vec2(p.y, 1.0);',
    '  if (uKap < 0.5){',
    '    r = U(r, maschine(p));',
    '    r = U(r, teigbahn(p));',
    '    if (uLump > 0.0) r = U(r, vec2(sdEll(p-vec3(-7.5,1.8*uLump+0.2,0.0), vec3(4.0,1.9,4.0)*vec3(0.7+0.3*uLump,uLump,0.7+0.3*uLump)), 2.0));',
    '  } else if (uKap < 1.5){',
    '    float peel = sdRBox(p-vec3(2.0,0.25,0.0), vec3(20.0,0.25,8.5), 0.25);',
    '    peel = min(peel, sdRBox(p-vec3(28.0,0.3,0.0), vec3(7.0,0.3,1.6), 0.3));',
    '    r = U(r, vec2(peel, 8.0));',
    '    vec3 q = p-vec3(0.0,0.5,0.0);',
    '    float sheet = sdRBox(q-vec3(0.0,0.3,0.0), vec3(L*0.5,0.3,WID*0.5), 0.28);',
    '    r = U(r, vec2(sheet, 2.0));',
    '    vec3 oq = q-vec3(L*0.5+2.4+uOff*9.0,0.0,uOff*3.0);',
    '    r = U(r, vec2(sdRBox(oq-vec3(0.0,0.3,0.0), vec3(2.2,0.3,WID*0.5), 0.28), 2.0));',
    '    vec3 cq = p-vec3(uCutX, 3.75, uCutZ);',
    '    r = U(r, vec2(sdCylY(cq.yxz, 0.06, 2.6)-0.04, 16.0));',
    '    r = U(r, vec2(sdCylY(cq.yxz, 0.5, 0.5), 7.0));',
    '    vec3 hq = cq-vec3(3.0,2.4,0.0); hq.xy = rot(0.6)*hq.xy;',
    '    r = U(r, vec2(sdRBox(hq, vec3(3.4,0.55,0.55), 0.45), 17.0));',
    '  } else if (uKap < 2.5){',
    '    float peel = sdRBox(p-vec3(2.0,0.25,0.0), vec3(20.0,0.25,8.5), 0.25);',
    '    peel = min(peel, sdRBox(p-vec3(28.0,0.3,0.0), vec3(7.0,0.3,1.6), 0.3));',
    '    r = U(r, vec2(peel, 8.0));',
    '    r = U(r, nastrizza(p-vec3(0.0,0.5,0.0), uSauce, uCheese, uTom, 0.0, 0.0));',
    '  } else if (uKap < 3.5){',
    '    r = vec2(sdBox(p-vec3(0.0,-1.0,0.0), vec3(26.0,1.0,13.0)), 9.0);',
    '    float back = min(p.z+11.0, min(25.0-abs(p.x), 11.5-p.y));',
    '    r = U(r, vec2(back, 10.0));',
    '    for (int i=0;i<3;i++){ float fi=float(i); vec3 hq=p-vec3(0.0,10.9,-9.6+fi*3.4); r=U(r, vec2(length(vec2(length(vec2(max(abs(hq.x)-21.0,0.0),0.0)),length(hq.yz)))-0.2, 11.0)); }',
    '    r = U(r, nastrizza(p, 1.0, 1.0, 1.0, 0.0, uMelt));',
    '  } else if (uKap < 4.5){',
    '    r = U(r, vec2(sdRBox(p-vec3(0.0,0.6,0.0), vec3(19.0,0.6,9.0), 0.4), 18.0));',
    '    float seg = L/6.0;',
    '    for (int i=0;i<6;i++){',
    '      float fi=float(i); float c0=-L*0.5+seg*(fi+0.5); float c1=c0+(fi-2.5)*uGap;',
    '      vec3 q = p-vec3(0.0,1.2,0.0);',
    '      if (i==3 && uLift>0.0){',
    '        vec3 ctr = vec3(c1, 0.0, 0.0) + vec3(-3.0,8.0,9.0)*uLift;',
    '        q = q-ctr; q.yz = rot(0.75*uLift)*q.yz; q.xy = rot(0.35*uLift)*q.xy; q += vec3(c0,0.0,0.0);',
    '        vec2 pc = nastrizza(q, 1.0, 1.0, 1.0, 1.0, 1.0);',
    '        pc.x = max(pc.x, abs(q.x-c0)-seg*0.5);',
    '        pc.x = max(pc.x, -(length((q-vec3(c0,0.6,WID*0.5+0.4))*vec3(1.0,1.6,1.0))-3.4*uBite));',
    '        r = U(r, pc);',
    '        continue;',
    '      }',
    '      if (abs(p.x-c1) > seg*0.5+1.5) continue;',
    '      q.x += c0-c1;',
    '      vec2 pc = nastrizza(q, 1.0, 1.0, 1.0, 1.0, 1.0);',
    '      pc.x = max(pc.x, abs(q.x-c0)-seg*0.5);',
    '      r = U(r, pc);',
    '    }',
    '  } else {',
    '    r = U(r, vec2(sdRBox(p-vec3(0.0,0.6,-6.0), vec3(19.0,0.6,9.0), 0.4), 18.0));',
    '    r = U(r, nastrizza(p-vec3(0.0,1.2,-6.0), 1.0, 1.0, 1.0, 1.0, 1.0));',
    '    for (int m=0;m<3;m++){',
    '      float fm=float(m); float t0=uMedal-fm*0.45; if (t0<=0.0) continue;',
    '      float fall = max(0.0,1.0-t0*1.4); fall=fall*fall*16.0;',
    '      vec3 mq = p-vec3((fm-1.0)*6.5, 6.0+fall+0.35*sin(uTime*1.6+fm), 4.0);',
    '      mq.xz = rot(sin(uTime*0.9+fm*1.3)*0.55)*mq.xz;',
    '      float md = sdCylZ(mq, 0.28, 2.1);',
    '      md = min(md, sdTorusZ(mq, vec2(2.1,0.22)));',
    '      float st = sdStar(mq.xy*vec2(1.0,-1.0), 1.15, 0.45);',
    '      md = min(md, max(st, abs(mq.z)-0.42));',
    '      r = U(r, vec2(md, 12.0+fm));',
    '      vec3 bq = mq-vec3(0.0,3.4,-0.3); bq.x = abs(bq.x); bq.xy = rot(-0.35)*bq.xy;',
    '      r = U(r, vec2(sdBox(bq-vec3(0.7,0.0,0.0), vec3(0.55,1.6,0.05)), 19.0+fm));',
    '    }',
    '    for (int s=0;s<5;s++){',
    '      float fs=float(s); vec3 sq = p-vec3((fs-2.0)*4.4, 13.6, 2.0);',
    '      float pop = clamp(uStars-fs, 0.0, 1.0); float sc = 0.65+0.35*pop+0.12*sin(pop*3.14);',
    '      sq.xz = rot(sin(uTime*1.2+fs)*0.3)*sq.xz; sq /= sc;',
    '      float sd = max(sdStar(sq.xy, 1.7, 0.42), abs(sq.z)-0.35)-0.08;',
    '      r = U(r, vec2(sd*sc, pop>0.5 ? 15.0 : 22.0));',
    '    }',
    '  }',
    '  return r;',
    '}',
    '',
    'vec3 normale(vec3 p){ vec2 e=vec2(0.0025,0.0); return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x, map(p+e.yxy).x-map(p-e.yxy).x, map(p+e.yyx).x-map(p-e.yyx).x)); }',
    'float schatten(vec3 ro, vec3 rd, float k){ float res=1.0, t=0.05; for(int i=0;i<40;i++){ float h=map(ro+rd*t).x; res=min(res,k*h/t); t+=clamp(h,0.03,1.2); if(res<0.002||t>60.0) break; } return clamp(res,0.0,1.0); }',
    'float ao(vec3 p, vec3 n){ float o=0.0, s=1.0; for(int i=0;i<5;i++){ float h=0.06+0.22*float(i); o+=(h-map(p+n*h).x)*s; s*=0.7; } return clamp(1.0-1.6*o,0.0,1.0); }',
    '',
    'vec3 material(float m, vec3 p, vec3 n, out float spec, out float glanz, out vec3 emis){',
    '  spec=0.04; glanz=16.0; emis=vec3(0.0);',
    '  if (m<1.5){ float g=fbm(vec2(p.x*0.08,p.z*1.2)); vec3 c=mix(vec3(0.20,0.11,0.06),vec3(0.36,0.21,0.11),g); c*=0.8+0.25*noise(p.xz*0.5); spec=0.06; glanz=30.0; return c; }',
    '  if (m<2.5){',
    '    vec3 roh=vec3(0.94,0.87,0.70)*(0.92+0.1*noise(p.xz*4.0));',
    '    float rand = smoothstep(4.4,5.5,abs(p.z));',
    '    float spots = smoothstep(0.55,0.85,fbm(p.xz*0.9));',
    '    vec3 gold = mix(vec3(0.90,0.66,0.34), vec3(0.62,0.34,0.13), clamp(rand*0.8+spots*0.6,0.0,1.0));',
    '    gold = mix(gold, vec3(0.22,0.12,0.06), smoothstep(0.8,0.95,fbm(p.xz*1.7))*rand);',
    '    spec=0.05; glanz=12.0; return mix(roh, gold, uBake);',
    '  }',
    '  if (m<3.5){ vec3 c=mix(vec3(0.40,0.035,0.015),vec3(0.26,0.02,0.01),fbm(p.xz*0.9)); float kr=step(0.965,hash2(floor(p.xz*9.0))); c=mix(c,vec3(0.07,0.13,0.03),kr*0.85); c=mix(c,c*vec3(0.85,0.75,0.65),uBake*0.6); spec=0.45; glanz=70.0; return c; }',
    '  if (m<4.5){ vec3 c=mix(vec3(0.97,0.95,0.88), vec3(0.99,0.90,0.66), uMelt*uBake); float br=smoothstep(0.45,0.8,fbm(p.xz*1.6))*uMelt*uBake; c=mix(c,vec3(0.88,0.62,0.28),br); c=mix(c,vec3(0.55,0.30,0.12),smoothstep(0.82,0.95,fbm(p.xz*2.7))*uBake); spec=0.35; glanz=45.0; return c; }',
    '  if (m<5.5){ vec3 c=vec3(0.78,0.10,0.05); if (n.y>0.85) c=mix(vec3(0.95,0.45,0.30),vec3(0.85,0.15,0.08),smoothstep(0.2,0.6,fract(atan(p.z,p.x)*0.95))); spec=0.5; glanz=80.0; return c; }',
    '  if (m<6.5){ spec=0.25; glanz=50.0; return vec3(0.08,0.32,0.06)*(0.8+0.4*noise(p.xz*5.0)); }',
    '  if (m<7.5){ spec=0.95; glanz=110.0; return vec3(0.42,0.43,0.45)*(0.9+0.15*noise(vec2(p.y*6.0,p.x*0.4))); }',
    '  if (m<8.5){ float g=fbm(vec2(p.x*0.06,p.z*1.6)); spec=0.05; return mix(vec3(0.55,0.36,0.18),vec3(0.72,0.50,0.28),g); }',
    '  if (m<9.5){ spec=0.02; return vec3(0.70,0.60,0.48)*(0.85+0.2*fbm(p.xz*0.6)) - 0.18*smoothstep(0.7,0.9,fbm(p.xz*0.4+7.0)); }',
    '  if (m<10.5){ spec=0.35; glanz=24.0; float fl=fbm(vec2(p.x*0.25+uTime*0.6, p.y*0.5-uTime*1.4)); emis=vec3(1.6,0.45,0.08)*smoothstep(-10.6,-11.0,p.z)*smoothstep(7.0,0.0,p.y)*(0.25+0.9*fl); return vec3(0.10,0.085,0.08); }',
    '  if (m<11.5){ emis=vec3(3.0,0.9,0.25)*(0.9+0.1*sin(uTime*7.0)); return vec3(0.1); }',
    '  if (m<12.5){ spec=0.95; glanz=140.0; return vec3(0.95,0.62,0.14); }',
    '  if (m<13.5){ spec=0.9; glanz=120.0; return vec3(0.80,0.82,0.86); }',
    '  if (m<14.5){ spec=0.9; glanz=110.0; return vec3(0.70,0.36,0.14); }',
    '  if (m<15.5){ emis=vec3(1.4,0.95,0.25); spec=0.8; glanz=80.0; return vec3(1.0,0.78,0.2); }',
    '  if (m<16.5){ spec=0.9; glanz=140.0; return vec3(0.80,0.81,0.83); }',
    '  if (m<17.5){ spec=0.3; glanz=40.0; return vec3(0.05,0.05,0.05); }',
    '  if (m<18.5){ float g=fbm(vec2(p.x*0.05,p.z*1.0)); return mix(vec3(0.66,0.47,0.27),vec3(0.80,0.61,0.37),g); }',
    '  if (m<19.5){ return vec3(0.75,0.08,0.10); }',
    '  if (m<20.5){ return vec3(0.10,0.25,0.65); }',
    '  if (m<21.5){ return vec3(0.10,0.50,0.25); }',
    '  spec=0.3; return vec3(0.22,0.20,0.17);',
    '}',
    '',
    'vec3 himmel(vec3 rd){',
    '  if (uKap > 2.5 && uKap < 3.5) return vec3(0.05,0.02,0.01);',
    '  vec3 c = mix(vec3(0.10,0.085,0.07), vec3(0.03,0.025,0.02), clamp(rd.y*1.5+0.3,0.0,1.0));',
    '  c += vec3(0.25,0.16,0.08)*pow(max(dot(rd,normalize(vec3(0.6,0.35,0.4))),0.0),6.0);',
    '  c += vec3(1.8,1.6,1.35)*smoothstep(0.86,0.97,dot(rd,normalize(vec3(0.4,0.85,0.35))));',
    '  return c;',
    '}',
    '',
    'vec3 render(vec3 ro, vec3 rd){',
    '  float t=0.1; vec2 h; float glow=0.0;',
    '  for(int i=0;i<140;i++){ h=map(ro+rd*t); if (uKap>2.5&&uKap<3.5){ vec3 gp=ro+rd*t; float dy=gp.y-10.9; glow += 0.006/(0.1+dy*dy*3.0)*step(gp.z,0.5); }',
    '    if (h.x<0.0015*t) break; t+=h.x*0.9; if(t>160.0) break; }',
    '  vec3 col = himmel(rd);',
    '  if (t<160.0){',
    '    vec3 p=ro+rd*t, n=normale(p);',
    '    float spec, gl; vec3 emis;',
    '    vec3 alb = material(h.y, p, n, spec, gl, emis);',
    '    vec3 L1, c1, L2, c2; vec3 amb;',
    '    if (uKap>2.5 && uKap<3.5){',
    '      L1=normalize(vec3(0.15,1.0,-0.25)); c1=vec3(3.0,1.5,0.6);',
    '      L2=normalize(vec3(0.0,0.35,-1.0)); c2=vec3(1.1,0.42,0.12); amb=vec3(0.18,0.09,0.045);',
    '    } else {',
    '      L1=normalize(vec3(0.55,0.75,0.45)); c1=vec3(2.3,2.0,1.65);',
    '      L2=normalize(vec3(-0.6,0.35,-0.3)); c2=vec3(0.25,0.30,0.42); amb=vec3(0.10,0.10,0.11);',
    '    }',
    '    float sh = schatten(p+n*0.02, L1, 10.0);',
    '    float o = ao(p, n);',
    '    float dif = clamp(dot(n,L1),0.0,1.0)*sh;',
    '    float wrap = clamp((dot(n,L1)+0.35)/1.35,0.0,1.0);',
    '    if (h.y>3.5 && h.y<4.5) dif = mix(dif, wrap*(0.5+0.5*sh), 0.5);',
    '    float dif2 = clamp(dot(n,L2),0.0,1.0);',
    '    vec3 hv = normalize(L1-rd);',
    '    float sp = pow(clamp(dot(n,hv),0.0,1.0), gl)*spec*sh*(gl/16.0);',
    '    float fre = pow(1.0-clamp(dot(n,-rd),0.0,1.0),5.0);',
    '    vec3 refl = himmel(reflect(rd,n));',
    '    col = alb*(c1*dif + c2*dif2 + amb*o*(0.6+0.4*n.y)) + c1*sp + refl*spec*fre*2.0*o + emis;',
    '    if ((h.y>11.5 && h.y<16.5) || (h.y>6.5 && h.y<7.5)) col += alb*refl*spec*2.2;',
    '    float nebel = 1.0-exp(-t*t*0.00004);',
    '    col = mix(col, himmel(rd), nebel);',
    '  }',
    '  col += vec3(1.0,0.45,0.12)*glow*0.35;',
    '  return col;',
    '}',
    '',
    'void main(){',
    '  vec3 tot=vec3(0.0);',
    '  vec3 ww=normalize(uCamTar-uCamPos), uu=normalize(cross(ww,vec3(0,1,0))), vv=cross(uu,ww);',
    '  for(int a=0;a<2;a++) for(int b=0;b<2;b++){',
    '    if (float(a)>=uSS || float(b)>=uSS) continue;',
    '    vec2 o = vec2(float(a),float(b))/max(uSS,1.0)-0.25*(uSS-1.0);',
    '    vec2 q = (2.0*(gl_FragCoord.xy+o)-uRes)/uRes.y;',
    '    vec3 rd = normalize(q.x*uu+q.y*vv+1.9*ww);',
    '    tot += render(uCamPos, rd);',
    '  }',
    '  vec3 col = tot/(uSS*uSS);',
    '  col = col/(1.0+col*0.55);',
    '  col = pow(col, vec3(0.4545));',
    '  col = mix(col, col*col*(3.0-2.0*col), 0.35);',
    '  vec2 uv = gl_FragCoord.xy/uRes;',
    '  col *= 0.55+0.45*pow(16.0*uv.x*uv.y*(1.0-uv.x)*(1.0-uv.y),0.22);',
    '  col += (hash2(uv*uRes+fract(uTime)*91.0)-0.5)*0.025;',
    '  gl_FragColor = vec4(col*uFade,1.0);',
    '}'
  ].join('\n');

  var VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.0,1.0); }';

  // ---------- Drehbuch ----------
  var KAP = [
    { d: 7, titel: 'Der Teig', text: 'Ein Stück Teig, durch die Nudelmaschine gekurbelt, Stufe für Stufe bis etwa 1,8 mm.' },
    { d: 5, titel: 'Der Streifen', text: 'Erst beim Ausrollen wird abgetrennt: 30 bis 35 cm, so lang wie Schieber und Stein.' },
    { d: 8, titel: 'Belegen', text: 'Sauce, Mozzarella, Kirschtomaten. Ruhig großzügig, der gleichmäßige Boden hält das aus.' },
    { d: 7, titel: 'Backen', text: '3 bis 5 Minuten auf dem heißen Stein. Der Käse schmilzt, die Ränder werden knusprig.' },
    { d: 8, titel: 'Genießen', text: 'Basilikum drauf, in Stücke schneiden, und das erste ist schon weg.' },
    { d: 7, titel: 'Bewerten', text: 'Bei der Nastrizzata vergibt jeder seine Sterne und Medaillen.' }
  ];
  var START = [], GES = 0; // Kapitelstartzeiten
  KAP.forEach(function (k) { START.push(GES); GES += k.d; });
  function ss(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }

  function zustand(z) {
    z = ((z % GES) + GES) % GES;
    var k = 0; while (k < KAP.length - 1 && z >= START[k + 1]) k++;
    var t = z - START[k], d = KAP[k].d, u = t / d;
    var s = { uKap: k, uTime: z, uFade: Math.min(ss(0, 0.5, t), 1 - ss(d - 0.45, d, t)) };
    ['uSheet', 'uLump', 'uRoll', 'uCrank', 'uCutX', 'uCutZ', 'uOff', 'uSauce', 'uCheese', 'uTom', 'uBasil', 'uBake', 'uMelt', 'uGap', 'uLift', 'uBite', 'uMedal', 'uStars'].forEach(function (n) { s[n] = 0; });
    var cp, ct;
    if (k === 0) {
      s.uSheet = ss(0.6, 6.5, t); s.uLump = 1 - 0.85 * ss(0.6, 6.5, t); s.uCrank = -t * 2.6;
      cp = mix([24, 15, 27], [19, 11, 22], u); ct = mix([5, 6, 0], [9, 4, 0], u);
    } else if (k === 1) {
      s.uCutX = 15.2; s.uCutZ = -9 + 18 * ss(0.4, 3.0, t); s.uOff = ss(3.0, 4.6, t);
      cp = mix([10, 25, 22], [6, 21, 19], u); ct = [6, 0.5, 0];
    } else if (k === 2) {
      s.uSauce = ss(0.2, 3.2, t); s.uCheese = ss(2.8, 6.0, t); s.uTom = ss(5.0, 7.4, t);
      cp = mix([-20, 12, 15], [12, 11, 15], ss(0, 8, t)); ct = mix([-8, 0.5, 0], [6, 0.5, 0], ss(0, 8, t));
    } else if (k === 3) {
      s.uBake = ss(0.5, 6.0, t); s.uMelt = ss(0.3, 4.5, t); s.uSauce = 1; s.uCheese = 1; s.uTom = 1;
      cp = mix([3, 9.5, 17], [-4, 7.5, 12], u); ct = mix([0, 0.8, -1.5], [-3, 0.6, -0.5], u);
    } else if (k === 4) {
      s.uBake = 1; s.uMelt = 1; s.uSauce = 1; s.uCheese = 1; s.uTom = 1; s.uBasil = 1;
      s.uGap = 0.9 * ss(1.2, 3.0, t); s.uLift = ss(3.4, 5.6, t); s.uBite = ss(5.9, 6.4, t);
      cp = mix([12, 12, 20], [5, 13, 24], ss(2, 7, t)); ct = mix([0, 1, 0], [-1, 4, 3], ss(3, 6.5, t));
    } else {
      s.uBake = 1; s.uMelt = 1; s.uMedal = Math.max(0, t - 0.4); s.uStars = Math.max(0, (t - 2.2) * 2.4);
      cp = mix([0, 10, 27], [0, 9, 24], u); ct = [0, 8, 0];
    }
    s.uCamPos = cp; s.uCamTar = ct;
    return { k: k, t: t, u: s };
  }

  // ---------- Player ----------
  function starte(huelle) {
    var canvas = huelle.querySelector('canvas');
    var gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true }) || canvas.getContext('experimental-webgl');
    var ut = huelle.querySelector('.film-ut'), uz = huelle.querySelector('.film-uz'), kapEl = huelle.querySelector('.film-kap'),
        knopf = huelle.querySelector('.film-play'), uhr = huelle.querySelector('.film-uhr');
    if (!gl) { huelle.querySelector('.film-fehler').hidden = false; return; }
    function sh(typ, src) { var s = gl.createShader(typ); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    var prog = gl.createProgram();
    try { gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); }
    catch (e) { console.error(e); huelle.querySelector('.film-fehler').hidden = false; return; }
    gl.linkProgram(prog); gl.useProgram(prog);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var al = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    var loc = {};
    function u(name, v) {
      if (!(name in loc)) loc[name] = gl.getUniformLocation(prog, name);
      if (loc[name] === null) return;
      if (v.length === 3) gl.uniform3fv(loc[name], v); else if (v.length === 2) gl.uniform2fv(loc[name], v); else gl.uniform1f(loc[name], v);
    }

    KAP.forEach(function (k, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = (i + 1) + ' ' + k.titel;
      b.onclick = function () { zeit = START[i] + 0.01; if (!laeuft) bild(2); aktualisiereUI(); };
      kapEl.appendChild(b);
    });

    var zeit = 0, laeuft = false, sichtbar = false, letzte = 0, skala = 0.6, fps = [];
    function groesse(ss) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(canvas.clientWidth * dpr * (ss > 1 ? 1 : skala)), h = Math.round(canvas.clientHeight * dpr * (ss > 1 ? 1 : skala));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    }
    function bild(ss) {
      groesse(ss);
      var z = zustand(zeit);
      u('uRes', [canvas.width, canvas.height]); u('uSS', ss || 1);
      Object.keys(z.u).forEach(function (n) { u(n, z.u[n]); });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    var aktKap = -1;
    function aktualisiereUI() {
      var z = zustand(zeit);
      if (z.k !== aktKap) {
        aktKap = z.k; ut.textContent = KAP[z.k].titel; uz.textContent = KAP[z.k].text;
        Array.prototype.forEach.call(kapEl.children, function (b, i) { b.setAttribute('aria-current', i === z.k ? 'true' : 'false'); });
      }
      var sek = Math.floor(zeit % GES);
      uhr.textContent = '0:' + String(sek).padStart(2, '0') + ' / 0:' + String(GES).padStart(2, '0');
    }
    function schleife(ts) {
      if (!laeuft) return;
      var dt = letzte ? Math.min(0.1, (ts - letzte) / 1000) : 0; letzte = ts;
      zeit = (zeit + dt) % GES;
      if (sichtbar) {
        var t0 = performance.now(); bild(1); gl.finish && 0;
        fps.push(dt); if (fps.length > 20) {
          var m = fps.reduce(function (a, b) { return a + b; }, 0) / fps.length; fps = [];
          if (m > 1 / 26 && skala > 0.35) skala = Math.max(0.35, skala * 0.85);
          else if (m < 1 / 50 && skala < 1) skala = Math.min(1, skala * 1.1);
        }
      }
      aktualisiereUI();
      requestAnimationFrame(schleife);
    }
    function spiele() { laeuft = true; letzte = 0; knopf.textContent = 'Pause'; knopf.setAttribute('aria-pressed', 'true'); requestAnimationFrame(schleife); }
    function halte() { laeuft = false; knopf.textContent = 'Abspielen'; knopf.setAttribute('aria-pressed', 'false'); setTimeout(function () { bild(2); }, 30); }
    knopf.addEventListener('click', function () { if (laeuft) halte(); else spiele(); });
    canvas.addEventListener('click', function () { if (laeuft) halte(); else spiele(); });
    var io = new IntersectionObserver(function (e) {
      sichtbar = e[0].isIntersecting;
      if (sichtbar && !huelle.dataset.poster) { huelle.dataset.poster = '1'; zeit = START[4] + 1.0; bild(2); aktualisiereUI(); }
      if (!sichtbar && laeuft) halte();
    }, { threshold: 0.25 });
    io.observe(canvas);
    window.addEventListener('resize', function () { if (!laeuft && huelle.dataset.poster) bild(2); });
    window.NastrizzaFilm = { zustand: zustand, GES: GES, START: START, setze: function (z, ss) { zeit = z; bild(ss || 2); aktualisiereUI(); } };
  }

  function init() { var h = document.getElementById('film'); if (h) starte(h); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
