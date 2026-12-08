// Nastrizza – der Film. Raymarching in WebGL: vom Teig bis zur Bewertung.
// Alles wird live im Browser gerechnet (Signed Distance Fields, weiche Schatten, AO, Filmlook).
(function () {
  'use strict';

  var FS = "precision highp float;\nuniform vec2 uRes; uniform float uTime, uKap, uFade, uSS;\nuniform vec3 uCamPos, uCamTar;\nuniform float uKnet;                       // 1 Kneten\nuniform float uSheet, uCrank;              // 2 Walzen\nuniform float uCut, uSep;                  // 3 Schneiden\nuniform float uBelag;                      // 4 Belegen\nuniform float uPeelZ, uStripY, uStripZ;    // 5-7 Ofen\nuniform float uBake;                       // Bräunung\nuniform float uFin;                        // 8 Finishing\nuniform float uSchnitt, uGap, uEss;        // 9 Schneiden & Genießen\nuniform float uMedal, uStars;              // 10 Bewerten\n\n#define LS 35.0\n#define WS 14.0\n#define DICK 0.28\nfloat hash(float n){ return fract(sin(n)*43758.5453123); }\nfloat hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }\nfloat noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);\n  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x), mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x), f.y); }\nfloat fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }\nfloat sdBox(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0); }\nfloat sdRBox(vec3 p, vec3 b, float r){ return sdBox(p, b-r)-r; }\nfloat sdCapZ(vec3 p, float h, float r){ p.z-=clamp(p.z,-h,h); return length(p)-r; }\nfloat sdCylY(vec3 p, float h, float r){ vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h); return min(max(d.x,d.y),0.0)+length(max(d,0.0)); }\nfloat sdCylZ(vec3 p, float h, float r){ vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h); return min(max(d.x,d.y),0.0)+length(max(d,0.0)); }\nfloat sdEll(vec3 p, vec3 r){ float k0=length(p/r), k1=length(p/(r*r)); return k0*(k0-1.0)/k1; }\nfloat sdTorusZ(vec3 p, vec2 t){ vec2 q=vec2(length(p.xy)-t.x,p.z); return length(q)-t.y; }\nfloat smin(float a, float b, float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }\nmat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }\nfloat sdStar(vec2 p, float r, float rf){\n  const vec2 k1=vec2(0.809016994375,-0.587785252292); const vec2 k2=vec2(-k1.x,k1.y);\n  p.x=abs(p.x); p-=2.0*max(dot(k1,p),0.0)*k1; p-=2.0*max(dot(k2,p),0.0)*k2; p.x=abs(p.x); p.y-=r;\n  vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.0,r);\n  return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }\nvec2 U(vec2 a, vec2 b){ return a.x<b.x ? a : b; }\n\n// Ein Belag-Element fällt mit kleiner Verzögerung auf den Streifen\nfloat fallen(float prog, float idx, float n){ float tt = prog*(n*0.35+1.0) - idx*0.35; return tt<=0.0 ? -1.0 : max(0.0,1.0-tt); }\n\n// Nastrizza-Streifen: q relativ zur Mitte der Unterseite, x längs (35 cm), z quer (14 cm)\n// typ 0 Margherita, 1 Salami, 2 Zucchini & Ziegenkäse, 3 Schinken & Pilze\nvec2 streifen(vec3 q, float typ, float belag, float bake, float fin){\n  float rand = smoothstep(WS*0.5-1.2, WS*0.5-0.2, abs(q.z)) + smoothstep(LS*0.5-1.2, LS*0.5-0.2, abs(q.x));\n  float puff = 0.16*bake*clamp(rand,0.0,1.0);\n  float bub = bake*0.07*smoothstep(0.66,0.8,noise(q.xz*0.8));\n  vec2 r = vec2(sdRBox(q-vec3(0.0,DICK*0.5,0.0), vec3(LS*0.5,DICK*0.5+puff,WS*0.5), 0.12)-bub, 2.0);\n  if (r.x > 3.0 || belag <= 0.0) return r;\n  float top = DICK+0.02;\n  bool rot_ = typ < 1.5;\n  // Grundbelag\n  float edge = -LS*0.5 + clamp(belag*3.0,0.0,1.0)*(LS+2.0) + (noise(q.zx*vec2(0.6,0.3))-0.5)*1.8;\n  float ds = sdRBox(q-vec3(0.0,top+0.03,0.0), vec3(LS*0.5-0.7,0.05,WS*0.5-0.8), 0.04);\n  ds = max(ds, q.x-edge);\n  r = U(r, vec2(ds, rot_ ? 3.0 : 21.0));\n  float pb = clamp(belag*1.6-0.45, 0.0, 1.0);\n  float melt = bake;\n  if (pb > 0.0) for (int i=0;i<10;i++){\n    float fi=float(i);\n    float cx = -LS*0.5 + (fi+0.5)*LS/10.0 + (hash(fi*3.1+typ)-0.5)*1.2;\n    float cz = (mod(fi,2.0)-0.5)*WS*0.42 + (hash(fi*7.7+typ)-0.5)*1.6;\n    if (abs(q.x-cx) > 3.0) continue;\n    float f = fallen(pb, fi, 10.0); if (f < 0.0) continue;\n    float h = top + f*f*2.5;\n    vec3 lq = q - vec3(cx, h, cz); lq.xz = rot(hash(fi+typ*5.0)*6.28)*lq.xz;\n    if (typ < 0.5){\n      if (mod(fi,2.0) < 0.5){\n        float gr = 0.85+0.4*hash(fi*1.9);\n        vec3 rr = vec3((1.25+0.75*melt)*gr, (0.42-0.3*melt)*gr, (1.0+0.6*melt)*gr);\n        float dc = sdEll(lq-vec3(0.0,0.3*gr-0.2*melt,0.0), rr) - 0.2*(noise(q.xz*1.6+fi)-0.5);\n        r = U(r, vec2(dc, 4.0));\n      } else {\n        float dt = max(length(lq-vec3(0.0,0.05,0.0))-0.8, -lq.y+0.05);\n        r = U(r, vec2(dt, 5.0));\n      }\n    } else if (typ < 1.5){\n      float dsal = sdCylY(lq-vec3(0.0,0.09+0.06*bake*(length(lq.xz)/1.8),0.0), 0.07, 1.75)-0.03;\n      r = U(r, vec2(dsal, 20.0));\n    } else if (typ < 2.5){\n      float dz = sdCylY(lq-vec3(0.0,0.08,0.0), 0.05, 1.35)-0.03;\n      float di = sdCylY(lq-vec3(0.0,0.10,0.0), 0.05, 1.18)-0.02;\n      r = U(r, vec2(dz, 22.0)); r = U(r, vec2(di, 28.0));\n      if (mod(fi,3.0) < 0.5){\n        float dg = sdEll(lq-vec3(1.6,0.35-0.15*melt,0.9), vec3(0.85+0.3*melt,0.45-0.15*melt,0.75+0.3*melt)) - 0.1*noise(q.xz*3.0);\n        r = U(r, vec2(dg, 23.0));\n      }\n    } else {\n      if (mod(fi,2.0) < 0.5){\n        vec3 hq = lq; hq.y -= 0.25 + 0.18*sin(hq.x*2.2);\n        float dh = sdEll(hq, vec3(1.9,0.14,1.2));\n        r = U(r, vec2(dh, 24.0));\n      } else {\n        vec3 mq = lq-vec3(0.0,0.12,0.0);\n        float cap = max(length(mq.xz*vec2(1.0,1.25))-1.0, abs(mq.y)-0.09);\n        float stiel = sdBox(mq-vec3(0.0,0.0,-0.75), vec3(0.32,0.09,0.55));\n        r = U(r, vec2(min(cap,stiel)-0.02, 25.0));\n      }\n    }\n  }\n  // Finishing nach dem Backen\n  if (fin > 0.0) for (int k=0;k<7;k++){\n    float fk=float(k);\n    float cx = -LS*0.5 + (fk+0.5)*LS/7.0 + (hash(fk*5.3+typ)-0.5)*1.5;\n    float cz = (hash(fk*9.1+typ)-0.5)*WS*0.55;\n    if (abs(q.x-cx) > 3.0) continue;\n    float f = fallen(fin, fk, 7.0); if (f < 0.0) continue;\n    vec3 lq = q - vec3(cx, top+0.55+f*f*3.0, cz); lq.xz = rot(hash(fk+typ)*6.28)*lq.xz;\n    if (typ < 0.5){\n      lq.y -= 0.05*lq.x*lq.x;\n      r = U(r, vec2(sdEll(lq, vec3(1.2,0.08,0.6)), 6.0));\n    } else if (typ < 1.5){\n      r = U(r, vec2(sdRBox(lq, vec3(0.9,0.06,0.55), 0.04), 27.0));\n    } else {\n      vec3 rq = lq; rq.y -= 0.15*sin(rq.x*3.0);\n      float dr = sdEll(rq, vec3(1.7,0.06,0.42));\n      rq = lq; rq.xz = rot(1.2)*rq.xz; rq.y -= 0.12*sin(rq.x*3.5)+0.1;\n      dr = min(dr, sdEll(rq, vec3(1.4,0.06,0.36)));\n      r = U(r, vec2(dr, 26.0));\n      if (typ > 2.5 && mod(fk,2.0) < 0.5) r = U(r, vec2(sdRBox(lq-vec3(0.9,0.2,0.5), vec3(0.8,0.05,0.5), 0.03), 27.0));\n    }\n  }\n  return r;\n}\n\n// Teigball beim Kneten: drücken, falten, rund wirken\nvec2 teigball(vec3 p){\n  float k = uKnet;\n  float drueck = 0.5-0.5*cos(k*6.2832*3.0);\n  vec3 c = vec3(0.0, 4.2-1.9*drueck, 0.0);\n  vec3 r = vec3(5.0+2.4*drueck, 4.2-1.9*drueck, 4.6+1.2*drueck);\n  vec3 q = p-c; q.xz = rot(k*2.2)*q.xz;\n  float d = sdEll(q, r);\n  // Knöchel-Abdrücke beim Drücken\n  for (int i=0;i<3;i++){ float fi=float(i); vec3 kq = q-vec3(-1.6+fi*1.6, r.y+0.55, 0.6*sin(fi*2.0)); d = max(d, -(length(kq)-1.05*drueck)); }\n  // Faltkante\n  d += 0.18*smoothstep(0.2,0.0,abs(q.z))*(1.0-drueck);\n  d -= 0.15*(noise(p.xz*0.9+k*3.0)-0.5);\n  return vec2(d*0.8, 2.0);\n}\n\nvec2 maschine(vec3 p){\n  float d = 1e9;\n  d = min(d, sdRBox(p-vec3(0.0,8.5,8.7), vec3(4.2,6.0,0.55), 0.35));\n  d = min(d, sdRBox(p-vec3(0.0,8.5,-8.7), vec3(4.2,6.0,0.55), 0.35));\n  d = min(d, sdRBox(p-vec3(0.0,14.6,0.0), vec3(4.4,0.5,9.2), 0.4));\n  d = min(d, sdRBox(p-vec3(-1.2,2.7,0.0), vec3(3.0,0.5,9.2), 0.4));\n  d = min(d, sdRBox(p-vec3(0.0,0.6,0.0), vec3(5.2,0.6,9.4), 0.5));\n  vec2 r = vec2(d, 7.0);\n  r = U(r, vec2(sdCapZ(p-vec3(0.3,9.9,0.0), 8.1, 0.95), 16.0));\n  r = U(r, vec2(sdCapZ(p-vec3(0.3,7.95,0.0), 8.1, 0.95), 16.0));\n  vec3 kq = p-vec3(0.3,8.9,9.4); r = U(r, vec2(sdCylZ(kq,0.6,0.55), 7.0));\n  vec3 aq = kq-vec3(0.0,0.0,0.8); aq.xy = rot(uCrank)*aq.xy;\n  r = U(r, vec2(sdRBox(aq-vec3(0.0,2.6,0.0), vec3(0.45,2.8,0.3), 0.2), 7.0));\n  r = U(r, vec2(sdCylZ(aq-vec3(0.0,5.2,1.5), 1.4, 0.55), 17.0));\n  r = U(r, vec2(sdCylZ(p-vec3(-2.0,12.0,-9.5),0.5,1.0), 17.0));\n  r = U(r, vec2(sdRBox(p-vec3(-4.6,0.8,0.0), vec3(1.0,0.6,2.0), 0.2), 7.0));\n  return r;\n}\nfloat bahnY(float x){ float t=max(x-4.5,0.0); return max(8.95-0.55*t*t/(1.0+0.1*t), 0.0); }\n\nvec2 ofen(vec3 p){\n  vec2 r = vec2(sdBox(p-vec3(0.0,-1.5,0.0), vec3(29.0,1.5,15.0)), 9.0);\n  float innen = min(p.z+14.0, min(29.0-abs(p.x), 12.0-p.y));\n  innen = max(innen, p.z-15.0);\n  r = U(r, vec2(innen, 10.0));\n  float front = max(abs(p.z-16.0)-1.0, -sdBox(p-vec3(0.0,5.5,16.0), vec3(28.0,5.5,3.0)));\n  front = max(front, sdBox(p-vec3(0.0,6.0,16.0), vec3(40.0,24.0,2.0)));\n  r = U(r, vec2(front, 29.0));\n  for (int i=0;i<3;i++){ float fi=float(i); vec3 hq=p-vec3(0.0,11.0,-12.0+fi*4.0); r=U(r, vec2(length(vec2(max(abs(hq.x)-26.0,0.0), length(hq.yz)))-0.22, 11.0)); }\n  return r;\n}\nvec2 schieber(vec3 p, float z){\n  vec3 q = p-vec3(0.0,0.0,z);\n  float d = sdRBox(q-vec3(0.0,0.2,0.0), vec3(20.0,0.2,9.5), 0.2);\n  d = min(d, sdRBox(q-vec3(0.0,0.35,9.5+22.0), vec3(1.6,0.35,22.0), 0.3));\n  return vec2(d, 8.0);\n}\n\nvec2 brett(vec3 p){ return vec2(sdRBox(p-vec3(0.0,0.6,0.0), vec3(22.0,0.6,34.0), 0.4), 18.0); }\n\nvec2 map(vec3 p){\n  vec2 r = vec2(p.y, 1.0);\n#if SZENE == 0\n    r = U(r, teigball(p));\n#elif SZENE == 1\n    r = U(r, maschine(p));\n    if (uSheet > 0.0){\n      float y = bahnY(p.x);\n      float d = (abs(p.y-y-DICK*0.5)-DICK*0.5)*0.5;\n      d = max(d, abs(p.z)-WS*0.5);\n      d = max(d, max(0.9-p.x, p.x-(1.0+uSheet*130.0)));\n      r = U(r, vec2(d, 2.0));\n    }\n    r = U(r, vec2(sdEll(p-vec3(-12.0,1.6*(1.0-uSheet)+0.3,0.0), vec3(3.2,2.0,3.0)*(1.0-0.8*uSheet)+0.3), 2.0));\n#elif SZENE == 2\n    // 1,30 m lange Bahn, in 35-cm-Stücke geschnitten\n    for (int i=0;i<4;i++){\n      float fi=float(i);\n      float x0 = fi*LS, len = fi<3.5 && fi>2.5 ? 130.0-3.0*LS : LS;\n      float cx = x0+len*0.5 + fi*uSep*2.5;\n      if (abs(p.x-cx) > len*0.5+2.0) continue;\n      vec3 q = p-vec3(cx,0.0,0.0);\n      float d = sdRBox(q-vec3(0.0,DICK*0.5,0.0), vec3(len*0.5,DICK*0.5,WS*0.5), 0.12);\n      r = U(r, vec2(d, 2.0));\n    }\n    float cutX = 35.0*floor(uCut)+35.0; float cz = -12.0 + 24.0*fract(uCut);\n    if (uCut < 3.0){\n      vec3 cq = p-vec3(cutX + floor(uCut)*uSep*2.5 + 1.25*uSep, 2.6+DICK, cz);\n      r = U(r, vec2(sdCylY(cq.yxz, 0.06, 2.6)-0.04, 16.0));\n      r = U(r, vec2(sdCylY(cq.yxz, 0.5, 0.5), 7.0));\n      vec3 hq = cq-vec3(3.0,2.4,0.0); hq.xy = rot(0.6)*hq.xy;\n      r = U(r, vec2(sdRBox(hq, vec3(3.4,0.55,0.55), 0.45), 17.0));\n    }\n#elif SZENE == 3\n    for (int s=0;s<4;s++){\n      float fs=float(s); float zc = -24.0+fs*16.0;\n      if (abs(p.z-zc) > 10.0) continue;\n      float prog = clamp(uBelag*2.2 - (3.0-fs)*0.4, 0.0, 1.0);\n      r = U(r, streifen(p-vec3(0.0,0.0,zc), fs, prog, 0.0, 0.0));\n    }\n#elif SZENE >= 4 && SZENE <= 6\n    r = ofen(p);\n    r = U(r, schieber(p, uPeelZ));\n    r = U(r, streifen(p-vec3(0.0,uStripY,uStripZ), 0.0, 1.0, uBake, 0.0));\n#elif SZENE == 7 || SZENE == 8\n    r = U(r, brett(p));\n    for (int s=0;s<4;s++){\n      float fs=float(s); float zc = -24.0+fs*16.0;\n      if (abs(p.z-zc) > 10.0) continue;\n      float fin = clamp(uFin*1.3 - fs*0.1, 0.0, 1.0);\n      if (uKap < 7.5){ r = U(r, streifen(p-vec3(0.0,1.2,zc), fs, 1.0, 1.0, fin)); continue; }\n      // in vier Stücke geschnitten, dann nach und nach genommen\n      float seg = LS/4.0;\n      for (int k=0;k<4;k++){\n        float fk=float(k); float c0=-LS*0.5+seg*(fk+0.5); float c1=c0+(fk-1.5)*uGap;\n        float id = fs*4.0+fk;\n        float wann = hash(id*3.7)*0.75;\n        float weg = clamp((uEss - wann)/0.22, 0.0, 1.0);\n        if (hash(id*1.3) < 0.45) weg = 0.0;\n        vec3 q = p-vec3(0.0,1.2,zc);\n        q -= vec3(0.0, weg*weg*60.0, 0.0);\n        if (abs(q.x-c1) > seg*0.5+1.5 || weg >= 0.999) continue;\n        q.x += c0-c1;\n        vec2 pc = streifen(q, fs, 1.0, 1.0, 1.0);\n        pc.x = max(pc.x, abs(q.x-c0)-seg*0.5);\n        r = U(r, pc);\n      }\n    }\n    if (uKap > 7.5 && uSchnitt < 3.0){\n      float cutX = -LS*0.5 + LS*0.25*(floor(uSchnitt)+1.0); float cz = -34.0 + 68.0*fract(uSchnitt);\n      vec3 cq = p-vec3(cutX + (floor(uSchnitt)-1.0)*uGap, 1.2+2.6+1.2, cz);\n      r = U(r, vec2(sdCylY(cq.yxz, 0.06, 2.6)-0.04, 16.0));\n      r = U(r, vec2(sdCylY(cq.yxz, 0.5, 0.5), 7.0));\n      vec3 hq = cq-vec3(3.0,2.4,0.0); hq.xy = rot(0.6)*hq.xy;\n      r = U(r, vec2(sdRBox(hq, vec3(3.4,0.55,0.55), 0.45), 17.0));\n    }\n#else\n    r = U(r, brett(p));\n    for (int s=0;s<4;s++){ float fs=float(s); float zc=-24.0+fs*16.0; if (abs(p.z-zc)>10.0) continue; r = U(r, streifen(p-vec3(0.0,1.2,zc), fs, 1.0, 1.0, 1.0)); }\n    for (int m=0;m<3;m++){\n      float fm=float(m); float t0=uMedal-fm*0.45; if (t0<=0.0) continue;\n      float fall = max(0.0,1.0-t0*1.4); fall=fall*fall*20.0;\n      vec3 mq = p-vec3((fm-1.0)*10.0, 12.0+fall+0.5*sin(uTime*1.6+fm), 22.0);\n      mq.xz = rot(sin(uTime*0.9+fm*1.3)*0.55)*mq.xz;\n      float md = sdCylZ(mq, 0.4, 3.2);\n      md = min(md, sdTorusZ(mq, vec2(3.2,0.32)));\n      md = min(md, max(sdStar(mq.xy*vec2(1.0,-1.0), 1.8, 0.45), abs(mq.z)-0.6));\n      r = U(r, vec2(md, 12.0+fm));\n      vec3 bq = mq-vec3(0.0,5.2,-0.4); bq.x = abs(bq.x); bq.xy = rot(-0.35)*bq.xy;\n      r = U(r, vec2(sdBox(bq-vec3(1.05,0.0,0.0), vec3(0.85,2.4,0.06)), fm<0.5 ? 19.0 : 30.0+fm));\n    }\n    for (int s=0;s<5;s++){\n      float fs=float(s); vec3 sq = p-vec3((fs-2.0)*6.6, 24.0, 18.0);\n      float pop = clamp(uStars-fs, 0.0, 1.0); float sc = 0.65+0.35*pop+0.12*sin(pop*3.14);\n      sq.xz = rot(sin(uTime*1.2+fs)*0.3)*sq.xz; sq /= sc;\n      float sd = max(sdStar(sq.xy, 2.5, 0.42), abs(sq.z)-0.45)-0.1;\n      r = U(r, vec2(sd*sc, pop>0.5 ? 15.0 : 33.0));\n    }\n#endif\n  return r;\n}\n\nvec3 normale(vec3 p){ vec3 n=vec3(0.0); for(int i=0;i<4;i++){ vec3 e=0.5773*(2.0*vec3(float(((i+3)/2)-2*((i+3)/4)),float((i/2)-2*(i/4)),float(i-2*(i/2)))-1.0); n+=e*map(p+0.003*e).x; } return normalize(n); }\nfloat schatten(vec3 ro, vec3 rd, float k){ float res=1.0, t=0.05; for(int i=0;i<28;i++){ float h=map(ro+rd*t).x; res=min(res,k*h/t); t+=clamp(h,0.04,2.0); if(res<0.002||t>90.0) break; } return clamp(res,0.0,1.0); }\nfloat ao(vec3 p, vec3 n){ float o=0.0, s=1.0; for(int i=0;i<5;i++){ float h=0.06+0.25*float(i); o+=(h-map(p+n*h).x)*s; s*=0.7; } return clamp(1.0-1.5*o,0.0,1.0); }\n\nvec3 material(float m, vec3 p, vec3 n, out float spec, out float glanz, out vec3 emis){\n  spec=0.04; glanz=16.0; emis=vec3(0.0);\n  if (m<1.5){\n    float g=fbm(vec2(p.x*0.05,p.z*0.9)); vec3 c=mix(vec3(0.20,0.11,0.06),vec3(0.36,0.21,0.11),g); c*=0.8+0.25*noise(p.xz*0.4);\n    if (uKap < 1.5){ float mehl = smoothstep(0.45,0.75,fbm(p.xz*0.25+3.0))*smoothstep(30.0,8.0,length(p.xz-vec2(uKap*0.0,0.0))); c = mix(c, vec3(0.92,0.89,0.84), mehl*0.85); }\n    spec=0.06; glanz=30.0; return c;\n  }\n  if (m<2.5){\n    vec3 roh=vec3(0.94,0.87,0.70)*(0.92+0.1*noise(p.xz*3.0));\n    float spots = smoothstep(0.55,0.85,fbm(p.xz*0.7));\n    vec3 gold = mix(vec3(0.90,0.66,0.34), vec3(0.60,0.33,0.12), clamp(spots*0.7,0.0,1.0));\n    gold = mix(gold, vec3(0.25,0.13,0.06), smoothstep(0.82,0.96,fbm(p.xz*1.5))*0.8);\n    return mix(roh, gold, uBake*step(2.5,uKap));\n  }\n  if (m<3.5){ vec3 c=mix(vec3(0.40,0.035,0.015),vec3(0.26,0.02,0.01),fbm(p.xz*0.8)); float kr=step(0.965,hash2(floor(p.xz*9.0))); c=mix(c,vec3(0.07,0.13,0.03),kr*0.85); c=mix(c,c*vec3(0.85,0.72,0.6),uBake*0.5); spec=0.45; glanz=70.0; return c; }\n  if (m<4.5){ vec3 c=mix(vec3(0.97,0.95,0.88), vec3(0.99,0.90,0.66), uBake); float br=smoothstep(0.45,0.8,fbm(p.xz*1.6))*uBake; c=mix(c,vec3(0.88,0.62,0.28),br); spec=0.35; glanz=45.0; return c; }\n  if (m<5.5){ vec3 c=vec3(0.78,0.10,0.05); if (n.y>0.85) c=vec3(0.92,0.35,0.22); spec=0.5; glanz=80.0; return c; }\n  if (m<6.5){ spec=0.3; glanz=50.0; return vec3(0.07,0.30,0.05)*(0.8+0.4*noise(p.xz*5.0)); }\n  if (m<7.5){ spec=0.95; glanz=110.0; return vec3(0.42,0.43,0.45)*(0.9+0.15*noise(vec2(p.y*6.0,p.x*0.4))); }\n  if (m<8.5){ float g=fbm(vec2(p.x*0.05,p.z*1.4)); spec=0.05; return mix(vec3(0.55,0.36,0.18),vec3(0.74,0.52,0.30),g); }\n  if (m<9.5){ spec=0.02; return vec3(0.70,0.60,0.48)*(0.85+0.2*fbm(p.xz*0.5)) - 0.18*smoothstep(0.7,0.9,fbm(p.xz*0.35+7.0)); }\n  if (m<10.5){ spec=0.35; glanz=24.0; float fl=fbm(vec2(p.x*0.25+uTime*0.6, p.y*0.5-uTime*1.4)); emis=vec3(1.6,0.45,0.08)*smoothstep(-13.6,-14.0,p.z)*smoothstep(7.0,0.0,p.y)*(0.25+0.9*fl); return vec3(0.10,0.085,0.08); }\n  if (m<11.5){ emis=vec3(3.0,0.9,0.25)*(0.9+0.1*sin(uTime*7.0)); return vec3(0.1); }\n  if (m<12.5){ spec=0.95; glanz=140.0; return vec3(0.95,0.62,0.14); }\n  if (m<13.5){ spec=0.9; glanz=120.0; return vec3(0.80,0.82,0.86); }\n  if (m<14.5){ spec=0.9; glanz=110.0; return vec3(0.70,0.36,0.14); }\n  if (m<15.5){ emis=vec3(1.4,0.95,0.25); spec=0.8; glanz=80.0; return vec3(1.0,0.78,0.2); }\n  if (m<16.5){ spec=0.9; glanz=140.0; return vec3(0.80,0.81,0.83); }\n  if (m<17.5){ spec=0.3; glanz=40.0; return vec3(0.05,0.05,0.05); }\n  if (m<18.5){ float g=fbm(vec2(p.x*0.04,p.z*0.8)); return mix(vec3(0.66,0.47,0.27),vec3(0.80,0.61,0.37),g); }\n  if (m<19.5){ return vec3(0.75,0.08,0.10); }\n  if (m<20.5){ vec3 c=vec3(0.48,0.06,0.07); float fett=step(0.9,hash2(floor(p.xz*4.0))); c=mix(c,vec3(0.95,0.85,0.8),fett*0.8); c*=1.0-0.25*uBake; spec=0.4; glanz=60.0; return c; }\n  if (m<21.5){ vec3 c=vec3(0.95,0.91,0.80)*(0.93+0.1*noise(p.xz*2.0)); c=mix(c,vec3(0.90,0.72,0.42),uBake*smoothstep(0.5,0.85,fbm(p.xz*1.2))); spec=0.25; glanz=40.0; return c; }\n  if (m<22.5){ spec=0.4; glanz=50.0; return vec3(0.10,0.32,0.08); }\n  if (m<23.5){ vec3 c=vec3(0.98,0.97,0.93); c=mix(c,vec3(0.90,0.72,0.40),uBake*smoothstep(0.55,0.85,fbm(p.xz*2.0))); spec=0.3; return c; }\n  if (m<24.5){ vec3 c=mix(vec3(0.88,0.55,0.55),vec3(0.95,0.75,0.72),noise(p.xz*2.5)); spec=0.35; glanz=50.0; return c; }\n  if (m<25.5){ vec3 c=mix(vec3(0.82,0.72,0.58),vec3(0.55,0.40,0.28),smoothstep(0.4,0.9,noise(p.xz*3.0))); c*=1.0-0.2*uBake; return c; }\n  if (m<26.5){ spec=0.3; glanz=40.0; return vec3(0.12,0.38,0.08)*(0.85+0.3*noise(p.xz*6.0)); }\n  if (m<27.5){ spec=0.2; return vec3(0.96,0.90,0.70); }\n  if (m<28.5){ spec=0.3; return vec3(0.80,0.84,0.62); }\n  if (m<29.5){ spec=0.5; glanz=40.0; return vec3(0.16,0.15,0.15); }\n  if (m<31.5){ return vec3(0.10,0.25,0.65); }\n  if (m<32.5){ return vec3(0.10,0.50,0.25); }\n  spec=0.3; return vec3(0.22,0.20,0.17);\n}\n\nbool imOfen(){\n#if SZENE >= 4 && SZENE <= 6\n  return true;\n#else\n  return false;\n#endif\n}\nvec3 himmel(vec3 rd){\n  if (imOfen()) return vec3(0.03,0.02,0.015);\n  vec3 c = mix(vec3(0.10,0.085,0.07), vec3(0.03,0.025,0.02), clamp(rd.y*1.5+0.3,0.0,1.0));\n  c += vec3(0.25,0.16,0.08)*pow(max(dot(rd,normalize(vec3(0.6,0.35,0.4))),0.0),6.0);\n  c += vec3(1.8,1.6,1.35)*smoothstep(0.86,0.97,dot(rd,normalize(vec3(0.4,0.85,0.35))));\n  return c;\n}\n\nvec3 render(vec3 ro, vec3 rd){\n  float t=0.1; vec2 h; float glow=0.0;\n  for(int i=0;i<110;i++){ h=map(ro+rd*t);\n    if (imOfen()){ vec3 gp=ro+rd*t; float dy=gp.y-11.0; glow += 0.006/(0.1+dy*dy*3.0)*step(gp.z,14.0); }\n    if (h.x<0.0015*t) break; t+=h.x*0.9; if(t>260.0) break; }\n  vec3 col = himmel(rd);\n  if (t<260.0){\n    vec3 p=ro+rd*t, n=normale(p);\n    float spec, gl; vec3 emis;\n    vec3 alb = material(h.y, p, n, spec, gl, emis);\n    vec3 L1, c1, L2, c2, amb;\n    if (imOfen()){\n      L1=normalize(vec3(0.15,1.0,-0.25)); c1=vec3(3.0,1.5,0.6);\n      L2=normalize(vec3(0.0,0.35,-1.0)); c2=vec3(1.1,0.42,0.12); amb=vec3(0.18,0.09,0.045);\n      if (p.z > 14.0){ c1*=0.25; c2*=0.3; amb=vec3(0.06,0.05,0.045); }\n    } else {\n      L1=normalize(vec3(0.55,0.75,0.45)); c1=vec3(2.3,2.0,1.65);\n      L2=normalize(vec3(-0.6,0.35,-0.3)); c2=vec3(0.25,0.30,0.42); amb=vec3(0.10,0.10,0.11);\n    }\n    float sh = schatten(p+n*0.03, L1, 10.0);\n    float o = ao(p, n);\n    float dif = clamp(dot(n,L1),0.0,1.0)*sh;\n    float wrap = clamp((dot(n,L1)+0.35)/1.35,0.0,1.0);\n    if ((h.y>3.5 && h.y<4.5) || (h.y>22.5 && h.y<23.5)) dif = mix(dif, wrap*(0.5+0.5*sh), 0.5);\n    float dif2 = clamp(dot(n,L2),0.0,1.0);\n    vec3 hv = normalize(L1-rd);\n    float sp = pow(clamp(dot(n,hv),0.0,1.0), gl)*spec*sh*(gl/16.0);\n    float fre = pow(1.0-clamp(dot(n,-rd),0.0,1.0),5.0);\n    vec3 refl = himmel(reflect(rd,n));\n    col = alb*(c1*dif + c2*dif2 + amb*o*(0.6+0.4*n.y)) + c1*sp + refl*spec*fre*2.0*o + emis;\n    if ((h.y>11.5 && h.y<16.5) || (h.y>6.5 && h.y<7.5)) col += alb*refl*spec*2.2;\n    float nebel = 1.0-exp(-t*t*0.000012);\n    col = mix(col, himmel(rd), nebel);\n  }\n  col += vec3(1.0,0.45,0.12)*glow*0.35;\n  return col;\n}\n\nvoid main(){\n  vec3 ww=normalize(uCamTar-uCamPos), uu=normalize(cross(ww,vec3(0,1,0))), vv=cross(uu,ww);\n  vec2 q = (2.0*gl_FragCoord.xy-uRes)/uRes.y;\n  vec3 rd = normalize(q.x*uu+q.y*vv+1.9*ww);\n  vec3 col = render(uCamPos, rd);\n  col = col/(1.0+col*0.55);\n  col = pow(col, vec3(0.4545));\n  col = mix(col, col*col*(3.0-2.0*col), 0.35);\n  vec2 uv = gl_FragCoord.xy/uRes;\n  col *= 0.55+0.45*pow(16.0*uv.x*uv.y*(1.0-uv.x)*(1.0-uv.y),0.22);\n  col += (hash2(uv*uRes+fract(uTime)*91.0)-0.5)*0.025;\n  gl_FragColor = vec4(col*uFade,1.0);\n}\n";

  var VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.0,1.0); }';

  // ---------- Drehbuch ----------
  var KAP = [
    { d: 6, titel: 'Kneten', text: 'Mehl, Wasser, Salz, Olivenöl und Hefe zu einem glatten Teig verkneten.' },
    { d: 7, titel: 'Walzen', text: 'Durch die Nudelmaschine bis Stufe 4: eine Bahn von 1,30 m, 14 cm breit, etwa 1,8 mm dünn.' },
    { d: 7, titel: 'Auf Länge schneiden', text: 'Aus der Bahn werden 35-cm-Stücke. Der Rest wird eine Nastrolla.' },
    { d: 9, titel: 'Belegen', text: 'Vier Sorten: Margherita, Salami, Zucchini-Ziegenkäse, Schinken-Pilze.' },
    { d: 6, titel: 'Einschießen', text: 'Mit dem Schieber auf den heißen Stein, ein kurzer Ruck, und sie liegt.' },
    { d: 6, titel: 'Backen', text: '3 bis 5 Minuten. Der Käse schmilzt, die Ränder werden knusprig.' },
    { d: 5, titel: 'Rausholen', text: 'Schieber drunter und raus damit.' },
    { d: 6, titel: 'Finishing', text: 'Basilikum, Grana und Rucola erst nach dem Backen.' },
    { d: 8, titel: 'Schneiden & Genießen', text: 'In Stücke schneiden, und schon greift jeder zu.' },
    { d: 7, titel: 'Bewerten', text: 'Bei der Nastrizzata vergibt jeder seine Sterne und Medaillen.' }
  ];
  var START = [], GES = 0; // Kapitelstartzeiten
  KAP.forEach(function (k) { START.push(GES); GES += k.d; });
  function ss(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  var NAMEN = ['uKnet', 'uSheet', 'uCrank', 'uCut', 'uSep', 'uBelag', 'uPeelZ', 'uStripY', 'uStripZ', 'uBake', 'uFin', 'uSchnitt', 'uGap', 'uEss', 'uMedal', 'uStars'];

  function zustand(z) {
    z = ((z % GES) + GES) % GES;
    var k = 0; while (k < KAP.length - 1 && z >= START[k + 1]) k++;
    var t = z - START[k], d = KAP[k].d, u = t / d;
    var s = { uKap: k, uTime: z, uFade: Math.min(ss(0, 0.45, t), 1 - ss(d - 0.4, d, t)) };
    NAMEN.forEach(function (n) { s[n] = 0; });
    s.uCut = 3; s.uSchnitt = 3; s.uPeelZ = 200; s.uStripZ = 0;
    var cp, ct;
    if (k === 0) {
      s.uKnet = t / d;
      cp = mix([14, 13, 18], [10, 11, 15], u); ct = [0, 2.5, 0];
    } else if (k === 1) {
      s.uSheet = ss(0.5, 6.6, t) * 0.5; s.uCrank = -t * 2.6;
      cp = mix([26, 16, 30], [36, 14, 30], u); ct = mix([6, 5, 0], [22, 2, 0], u);
    } else if (k === 2) {
      s.uCut = Math.min(3, ss(0.2, 5.2, t) * 3); s.uSep = ss(5.0, 6.6, t);
      var cx = t < 5.2 ? 35 * (1 + Math.min(2, Math.floor(s.uCut))) : 65; var weit = ss(4.8, 6.6, t);
      cp = mix([cx - 12, 24, 30], [65, 70, 80], weit); ct = mix([cx, 0, 0], [65, 0, 0], weit);
    } else if (k === 3) {
      s.uBelag = ss(0.2, 8.4, t);
      var zt = 24 - 48 * ss(0.5, 8.5, t); cp = [14, 26, zt + 30]; ct = [0, 0, zt];
    } else if (k === 4) {
      var rein = ss(0.4, 3.0, t), raus = ss(3.6, 4.6, t);
      s.uPeelZ = 46 * (1 - rein) + 60 * raus;
      s.uStripZ = raus > 0 ? 0 : s.uPeelZ; s.uStripY = raus > 0 ? 0 : 0.4;
      cp = mix([8, 12, 42], [4, 11, 34], u); ct = [0, 2, 2];
    } else if (k === 5) {
      s.uBake = ss(0.3, 5.6, t); s.uPeelZ = 200;
      cp = mix([4, 9, 30], [-6, 7, 24], u); ct = mix([0, 1, -1], [-4, 1, -1], u);
    } else if (k === 6) {
      s.uBake = 1;
      var unter = ss(0.3, 2.0, t), weg = ss(2.6, 4.6, t);
      s.uPeelZ = 46 * (1 - unter) + 50 * weg;
      s.uStripY = unter > 0.98 ? 0.4 : 0; s.uStripZ = unter > 0.98 ? s.uPeelZ : 0;
      cp = mix([-6, 11, 34], [4, 13, 42], u); ct = [0, 2, 6];
    } else if (k === 7) {
      s.uBake = 1; s.uFin = ss(0.4, 5.4, t);
      var zf = 24 - 48 * ss(0.3, 5.6, t); cp = [12, 22, zf + 26]; ct = [0, 1, zf];
    } else if (k === 8) {
      s.uBake = 1; s.uFin = 1; s.uSchnitt = Math.min(3, ss(0.2, 3.6, t) * 3); s.uGap = 0.8 * ss(3.4, 4.4, t); s.uEss = ss(4.4, 7.8, t);
      cp = mix([10, 26, 34], [18, 44, 58], ss(3.6, 8, t)); ct = mix([0, 1, 16], [0, 1, 4], ss(3.6, 8, t));
    } else {
      s.uBake = 1; s.uFin = 1; s.uMedal = Math.max(0, t - 0.4); s.uStars = Math.max(0, (t - 2.2) * 2.4);
      cp = mix([0, 22, 56], [0, 20, 48], u); ct = [0, 13, 10];
    }
    s.uCamPos = cp; s.uCamTar = ct;
    return { k: k, t: t, u: s };
  }

  // ---------- Player ----------
  // WebGL wird erst beim ersten Abspielen eingerichtet. Beim Laden der Seite zeigt ein fertiges Standbild den Film,
  // damit das Kompilieren des großen Shaders den Browser nie beim Seitenaufruf blockiert.
  function starte(huelle) {
    var canvas = huelle.querySelector('canvas'), poster = huelle.querySelector('.film-poster');
    var ut = huelle.querySelector('.film-ut'), uz = huelle.querySelector('.film-uz'), kapEl = huelle.querySelector('.film-kap'),
        knopf = huelle.querySelector('.film-play'), uhr = huelle.querySelector('.film-uhr'), fehler = huelle.querySelector('.film-fehler');
    var gl = null, ext = null, progs = [], prog = null, loc = {}, bereit = false, wirdBereit = false, buf = null;
    var zeit = 0, laeuft = false, sichtbar = true, letzte = 0, skala = 0.5, fps = [];

    function zeigeFehler(t) { fehler.textContent = t; fehler.hidden = false; knopf.disabled = true; }
    // Jede Szene hat ihren eigenen, kleinen Shader: schnell übersetzt, auch auf schwächeren Grafiktreibern
    function kompiliere(k) {
      if (progs[k]) return progs[k];
      function sh(typ, src) { var x = gl.createShader(typ); gl.shaderSource(x, src); gl.compileShader(x); return x; }
      var p = gl.createProgram();
      var fs = sh(gl.FRAGMENT_SHADER, '#define SZENE ' + k + '\n' + FS);
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, fs); gl.linkProgram(p);
      progs[k] = { p: p, fs: fs, loc: {}, ok: null };
      return progs[k];
    }
    function fertig(k) {
      var e = progs[k]; if (!e) return false;
      if (e.ok !== null) return e.ok;
      if (ext && !gl.getProgramParameter(e.p, ext.COMPLETION_STATUS_KHR)) return false;
      e.ok = !!gl.getProgramParameter(e.p, gl.LINK_STATUS);
      if (!e.ok) console.error('Szene ' + k + ':', gl.getShaderInfoLog(e.fs) || gl.getProgramInfoLog(e.p));
      return e.ok;
    }
    function vorladen() {
      // im Hintergrund nacheinander alle Szenen übersetzen
      var k = 0;
      (function weiter() {
        while (k < KAP.length && progs[k] && fertig(k)) k++;
        if (k >= KAP.length) return;
        if (!progs[k]) kompiliere(k);
        setTimeout(weiter, ext ? 60 : 400);
      })();
    }
    function einrichten(sofort, fertigCb) {
      if (bereit) { fertigCb(); return; }
      if (wirdBereit) return;
      wirdBereit = true;
      gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' }) || canvas.getContext('experimental-webgl');
      if (!gl) { zeigeFehler('Dein Browser kann den Film leider nicht darstellen (WebGL fehlt).'); return; }
      ext = sofort ? null : gl.getExtension('KHR_parallel_shader_compile');
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var k0 = zustand(zeit).k;
      kompiliere(k0);
      knopf.textContent = 'Wird vorbereitet …'; knopf.disabled = true;
      var start = Date.now();
      (function warte() {
        if (fertig(k0)) { bereit = true; knopf.disabled = false; vorladen(); fertigCb(); return; }
        if (progs[k0].ok === false) { zeigeFehler('Der Film lässt sich auf diesem Gerät leider nicht berechnen.'); return; }
        if (Date.now() - start > 45000) { zeigeFehler('Die Grafik dieses Geräts braucht zu lange für den Film. Das Standbild bleibt stehen.'); return; }
        setTimeout(warte, 60);
      })();
    }
    function nimm(k) {
      if (!progs[k]) kompiliere(k);
      if (!fertig(k)) return false;
      var e = progs[k];
      if (prog !== e.p) {
        prog = e.p; loc = e.loc; gl.useProgram(prog);
        var al = gl.getAttribLocation(prog, 'a'); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      }
      return true;
    }
    function u(name, v) {
      if (!(name in loc)) loc[name] = gl.getUniformLocation(prog, name);
      if (loc[name] === null) return;
      if (v.length === 3) gl.uniform3fv(loc[name], v); else if (v.length === 2) gl.uniform2fv(loc[name], v); else gl.uniform1f(loc[name], v);
    }
    function groesse(ss) {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var f = ss > 1 ? 1 : skala;
      var w = Math.round(canvas.clientWidth * dpr * f), h = Math.round(canvas.clientHeight * dpr * f);
      var max = 1280 * 720; if (w * h > max) { var k = Math.sqrt(max / (w * h)); w = Math.round(w * k); h = Math.round(h * k); }
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    }
    function bild(ss) {
      if (!bereit) return;
      var z = zustand(zeit);
      if (!nimm(z.k)) return false;
      groesse(ss);
      u('uRes', [canvas.width, canvas.height]); u('uSS', ss || 1);
      Object.keys(z.u).forEach(function (n) { u(n, z.u[n]); });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.style.opacity = '1'; if (poster) { poster.style.opacity = '0'; poster.style.pointerEvents = 'none'; }
    }
    var aktKap = -1;
    function aktualisiereUI() {
      var z = zustand(zeit);
      if (z.k !== aktKap) {
        aktKap = z.k; ut.textContent = KAP[z.k].titel; uz.textContent = KAP[z.k].text;
        Array.prototype.forEach.call(kapEl.children, function (b, i) { b.setAttribute('aria-current', i === z.k ? 'true' : 'false'); });
      }
      var sek = Math.floor(zeit % GES);
      uhr.textContent = Math.floor(sek / 60) + ':' + String(sek % 60).padStart(2, '0') + ' / ' + Math.floor(GES / 60) + ':' + String(GES % 60).padStart(2, '0');
    }
    function schleife(ts) {
      if (!laeuft) return;
      var dt = letzte ? Math.min(0.1, (ts - letzte) / 1000) : 0; letzte = ts;
      var naechste = (zeit + dt) % GES;
      if (!fertig(zustand(naechste).k)) { if (!progs[zustand(naechste).k]) kompiliere(zustand(naechste).k); dt = 0; naechste = zeit; }
      zeit = naechste;
      if (sichtbar) {
        bild(1);
        fps.push(dt); if (fps.length > 20) {
          var m = fps.reduce(function (a, b) { return a + b; }, 0) / fps.length; fps = [];
          if (m > 1 / 26 && skala > 0.3) skala = Math.max(0.3, skala * 0.85);
          else if (m < 1 / 50 && skala < 0.9) skala = Math.min(0.9, skala * 1.1);
        }
      }
      aktualisiereUI();
      requestAnimationFrame(schleife);
    }
    function spiele() {
      einrichten(false, function () { laeuft = true; letzte = 0; knopf.textContent = 'Pause'; knopf.setAttribute('aria-pressed', 'true'); requestAnimationFrame(schleife); });
    }
    function halte() { laeuft = false; if (bereit) { knopf.textContent = 'Abspielen'; knopf.setAttribute('aria-pressed', 'false'); } }

    KAP.forEach(function (k, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = (i + 1) + ' ' + k.titel;
      b.onclick = function () { zeit = START[i] + 0.01; aktualisiereUI(); if (laeuft) return; if (bereit) bild(1); else spiele(); };
      kapEl.appendChild(b);
    });
    knopf.addEventListener('click', function () { if (laeuft) halte(); else spiele(); });
    canvas.addEventListener('click', function () { if (laeuft) halte(); else spiele(); });
    if (poster) poster.addEventListener('click', function () { if (!laeuft) spiele(); });
    new IntersectionObserver(function (e) { sichtbar = e[0].isIntersecting; if (!sichtbar && laeuft) halte(); }, { threshold: 0.2 }).observe(huelle);
    document.addEventListener('visibilitychange', function () { if (document.hidden && laeuft) halte(); });
    aktualisiereUI();
    window.NastrizzaFilm = { zustand: zustand, GES: GES, START: START,
      setze: function (z, ss) { zeit = z; einrichten(true, function () { bild(ss || 1); aktualisiereUI(); }); } };
  }

  function init() { var h = document.getElementById('film'); if (h) starte(h); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
