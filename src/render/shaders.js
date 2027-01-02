// シェーダー。照らし方は全部同じ関数（光の格子＋太陽の影＋動く光＋もや）で、壁・人・銃・扉が同じ明るさになる。
export const MAX_DL = 8;

export const COMMON = `
const float PI = 3.14159265;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), u.x), mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), u.x), u.y); }
`;

// 照らし方
export const LIGHT = `
uniform highp sampler3D uLG;      // 光の格子: x=角i, y=角j, z=方向*NLy + 階*3 + 高さ段
uniform highp sampler2D uWM;      // 壁の印（光を壁の向こうへ混ぜない）
uniform highp sampler2D uAO;      // 床の近くの暗がり
uniform highp sampler2D uDLR;     // 動く光ごとに、届く部屋（光が壁を抜けない）
uniform vec4 uLGd;                // W1, D1, NLy, NL
uniform vec4 uMapD;               // W, D, CS, LH
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uShadowOn; uniform mat4 uShadowVP; uniform highp sampler2DShadow uShadow; uniform float uShadowTexel; uniform float uInSun;
uniform float uShadowOn2; uniform mat4 uShadowVP2; uniform highp sampler2DShadow uShadow2;
uniform vec3 uSkyCol; uniform float uAmbMin; uniform float uOuter; uniform float uWar; uniform float uFogFar; uniform float uGrassD;
uniform vec4 uDLp[${MAX_DL}]; uniform vec4 uDLc[${MAX_DL}]; uniform vec4 uDLd[${MAX_DL}]; uniform int uDLn;
uniform vec3 uCam; uniform vec3 uFogCol; uniform float uFogD; uniform float uFogIn; uniform float uTime;
uniform float uRoofY;

// 光の格子の座標（壁のマスでは、その面の側の角に寄せる）
vec3 lgCoord(vec3 p, vec3 n, out float L){
  float CSz = uMapD.z, LHz = uMapD.w;
  L = clamp(floor((p.y + 0.05 + n.y * 0.08) / LHz), 0.0, uLGd.w - 1.0);
  float yl = p.y - L * LHz;
  float fh = yl <= 0.12 ? 0.0 : (yl >= 2.66 ? 2.0 : (yl < 1.4 ? (yl - 0.12) / 1.28 : 1.0 + (yl - 1.4) / 1.26));
  vec2 c = (p.xz + n.xz * 0.02) / CSz;
  vec2 ci = floor(c), f = c - ci;
  ivec2 ii = ivec2(clamp(ci, vec2(0.0), uMapD.xy - 1.0));
  int m = int(texelFetch(uWM, ivec2(ii.x, ii.y + int(L) * int(uMapD.y)), 0).r * 255.0 + 0.5);
  if ((m & 1) != 0) c.y = ci.y + (f.y < 0.5 ? 0.0 : 1.0);
  if ((m & 2) != 0) c.x = ci.x + (f.x < 0.5 ? 0.0 : 1.0);
  return vec3(c, L * 3.0 + fh);
}
vec4 lgFetch(vec3 c, float dir){
  float NLy = uLGd.z;
  return texture(uLG, vec3((c.x + 0.5) / uLGd.x, (c.y + 0.5) / uLGd.y, (dir * NLy + c.z + 0.5) / (6.0 * NLy)));
}
// 6方向の光（ambient cube）。a.x = 太陽が見える度合い、a.y = 空が見える度合い（屋外らしさ）
vec3 gridLight(vec3 p, vec3 n, out vec2 a){
  float L; vec3 c = lgCoord(p, n, L);
  vec3 n2 = n * n;
  vec4 px = n.x >= 0.0 ? lgFetch(c, 0.0) : lgFetch(c, 1.0);
  vec4 py = n.y >= 0.0 ? lgFetch(c, 2.0) : lgFetch(c, 3.0);
  vec4 pz = n.z >= 0.0 ? lgFetch(c, 4.0) : lgFetch(c, 5.0);
  vec4 up = lgFetch(c, 2.0), dn = lgFetch(c, 3.0);
  a = vec2(up.a, dn.a);
  return px.rgb * n2.x + py.rgb * n2.y + pz.rgb * n2.z;
}
float aoAt(vec3 p, vec3 n){
  float CSz = uMapD.z, LHz = uMapD.w;
  float L = clamp(floor((p.y + 0.05 + n.y * 0.08) / LHz), 0.0, uLGd.w - 1.0);
  float yl = p.y - L * LHz;
  vec2 q = (p.xz + n.xz * 0.06) / CSz * 4.0;
  float W4 = uMapD.x * 4.0, D4 = uMapD.y * 4.0;
  float v = texture(uAO, vec2(q.x / W4, (q.y + L * D4) / (D4 * uLGd.w))).r;
  float side = 1.0 - abs(n.y);
  // 壁の足元と天井ぎわ
  float k = mix(1.0, v, n.y > 0.5 ? 1.0 : (n.y < -0.5 ? 0.5 : 0.8));
  k *= mix(1.0, mix(0.72, 1.0, smoothstep(0.0, 0.45, yl)) * mix(0.86, 1.0, smoothstep(2.8, 2.45, yl)), side);
  return k;
}
// 遠くの影（大規模戦。±300m・1 画素 約 0.3m）。-1 は範囲の外
float sunShadowFar(vec3 p, vec3 n){
  if (uShadowOn2 < 0.5) return -1.0;
  vec4 c = uShadowVP2 * vec4(p + n * 0.35, 1.0);
  vec3 q = c.xyz * 0.5 + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || q.z > 1.0) return -1.0;
  float b = 0.0006, s = 0.0, t = 1.0 / 2048.0;
  s += texture(uShadow2, vec3(q.xy + vec2(-0.7, -0.7) * t, q.z - b));
  s += texture(uShadow2, vec3(q.xy + vec2(0.7, -0.7) * t, q.z - b));
  s += texture(uShadow2, vec3(q.xy + vec2(-0.7, 0.7) * t, q.z - b));
  s += texture(uShadow2, vec3(q.xy + vec2(0.7, 0.7) * t, q.z - b));
  float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
  return mix(1.0, s * 0.25, smoothstep(0.0, 0.08, e));
}
float sunShadow(vec3 p, vec3 n){
  vec4 c = uShadowVP * vec4(p + n * 0.04, 1.0);
  vec3 q = c.xyz * 0.5 + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || q.z > 1.0) return sunShadowFar(p, n);
  float b = 0.0015, s = 0.0, t = uShadowTexel;
  s += texture(uShadow, vec3(q.xy + vec2(-0.6, -0.6) * t, q.z - b));
  s += texture(uShadow, vec3(q.xy + vec2(0.6, -0.6) * t, q.z - b));
  s += texture(uShadow, vec3(q.xy + vec2(-0.6, 0.6) * t, q.z - b));
  s += texture(uShadow, vec3(q.xy + vec2(0.6, 0.6) * t, q.z - b));
  // 影の範囲の縁では、遠くの影へなめらかに移す（遠くの影が無ければ影なしへ）
  float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)), w = smoothstep(0.0, 0.12, e);
  if (w >= 1.0) return s * 0.25;
  float f = sunShadowFar(p, n);
  return mix(f >= 0.0 ? f : 1.0, s * 0.25, w);
}
vec3 dynLights(vec3 p, vec3 n, float room){
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_DL}; i++) {
    if (i >= uDLn) break;
    float vis = texelFetch(uDLR, ivec2(int(room + 0.5), i), 0).r;
    if (vis <= 0.0) continue;
    vec4 lp = uDLp[i]; vec4 lc = uDLc[i];
    vec3 Lv = lp.xyz - p; float d2 = dot(Lv, Lv); float d = sqrt(d2); vec3 L = Lv / max(d, 1e-4);
    float win = clamp(1.0 - pow(d / lp.w, 4.0), 0.0, 1.0); win *= win;
    float nl = max(dot(n, L), 0.0) * 0.85 + 0.15 * max(dot(n, L) * 0.5 + 0.5, 0.0) * step(0.5, lc.a);
    float k = win * nl / (d2 + 0.3);
    if (lc.a > 0.5) { // 懐中電灯（円すい）
      vec4 dd = uDLd[i];
      float ca = dot(-L, dd.xyz);
      float cone = smoothstep(dd.w, mix(dd.w, 1.0, 0.55), ca);
      float hot = 1.0 + 1.6 * smoothstep(mix(dd.w, 1.0, 0.75), 1.0, ca);
      k *= cone * hot;
    }
    acc += lc.rgb * k * vis;
  }
  return acc;
}
// 光とまとめ: 下地の色 alb にかける光（HDR）
float gSun = -1.0; // shade が読んだ、日の当たり方（影の地図）。つやの計算が同じ所をもう一度読まないように、取っておく。-1 は読んでいない
vec3 shade(vec3 p, vec3 n, vec3 alb, float room, float ao, out float outdoor){
  // マップの外まわり: 空の明るさと太陽だけ（光の格子の外。影は描かない）
  if (uOuter > 0.5) {
    outdoor = 1.0;
    vec3 g0 = uSkyCol * (0.5 + 0.4 * max(n.y, 0.0) + 0.1 * max(-n.y, 0.0));
    if (uWar > 0.5) {
      // 大規模戦の世界: room = 日の当たり方（外 1・建物の中 0）。近くは太陽の影
      float inr = 1.0 - clamp(room, 0.0, 1.0), sv = 1.0 - inr, nds0 = dot(n, uSunDir);
      if (uShadowOn > 0.5 && nds0 > 0.0) {
        if (sv > 0.0) { float s = sunShadow(p, n); if (s >= 0.0) sv *= s; gSun = sv; }
        // 11-27（重くなった・発熱）: 窓から差す日は画質「高」だけ（中の面の 1 画素ごとに影の地図を 4 回読むので重い）
        else if (uInSun > 0.5) {
          // 建物の中（11-26）: 近くの影の地図の中だけ、窓・戸口・壊れた穴から差す日を入れる（床に日だまり。前は中は日がまったく当たらなかった）。
          //  遠くの影の地図は粗く壁を抜けるので使わない。影の地図の縁へ向かって消す
          vec4 c = uShadowVP * vec4(p + n * 0.04, 1.0); vec3 q = c.xyz * 0.5 + 0.5;
          float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
          if (e > 0.0 && q.z < 1.0) {
            float b = 0.0015, t = uShadowTexel, s = 0.0;
            s += texture(uShadow, vec3(q.xy + vec2(-0.6, -0.6) * t, q.z - b));
            s += texture(uShadow, vec3(q.xy + vec2(0.6, -0.6) * t, q.z - b));
            s += texture(uShadow, vec3(q.xy + vec2(-0.6, 0.6) * t, q.z - b));
            s += texture(uShadow, vec3(q.xy + vec2(0.6, 0.6) * t, q.z - b));
            sv = s * 0.25 * 0.85 * smoothstep(0.0, 0.1, e);
          }
        }
      }
      outdoor = mix(0.45, 1.0, clamp(room, 0.0, 1.0));
      // 面の向きで空の光を変える（11-26: 建物の中や影の中で、どの壁も同じ明るさになり、向きや段がわからなかった）。
      //  太陽の側を向く壁は明るく、反対は暗く（空の明るい側からの光）。東西と南北でも少し差をつける
      vec2 sa = normalize(uSunDir.xz + vec2(1e-4, 0.0));
      float sd = (1.0 - abs(n.y)) * (0.14 * dot(n.xz, sa) + 0.05 * n.x);
      vec3 g1 = uSkyCol * (0.5 + 0.4 * max(n.y, 0.0) + 0.1 * max(-n.y, 0.0) + sd);
      // 建物の中: 天井（下向きの面）は暗め。窓から入って床・壁に返った日の光を少し足す
      g1 *= mix(1.0, 1.0 - 0.3 * max(-n.y, 0.0), inr);
      vec3 bounce = uSunCol * (0.085 + 0.03 * n.y) * inr;
      // 地面の照り返し（12-04 21:27「根本的なグラフィックの作りはリアルに」）: 日の当たった地面（土と草）が返す、温かい色の弱い光。
      //  横の面（壁の下の方・人の脚・車の側面）と下を向いた面（ひさし・車の下）に。空の青だけだった影の中が、実際の屋外のように少し温かくなる
      vec3 gb = uSunCol * vec3(0.105, 0.098, 0.074) * (0.55 * (1.0 - abs(n.y)) + 1.0 * max(-n.y, 0.0)) * (1.0 - inr);
      return alb * ((g1 * 0.84 + gb + uAmbMin + bounce) * ao +uSunCol * max(nds0, 0.0) * 0.92 * sv + dynLights(p, n, 0.0));
    }
    return alb * ((g0 + uAmbMin) * ao + uSunCol * max(dot(n, uSunDir), 0.0) * 0.92);
  }
  vec2 a;
  vec3 g = gridLight(p, n, a);
  // 屋根の上（光の格子の外）
  if (p.y > uRoofY - 0.02) { g = uSkyCol * (0.55 + 0.35 * max(n.y, 0.0)); a = vec2(1.0, 1.0); }
  outdoor = a.y;
  float occ = aoAt(p, n) * ao;
  float nds = dot(n, uSunDir);
  float sv = a.x;
  if (uShadowOn > 0.5 && nds > 0.0) { float s = sunShadow(p, n); if (s >= 0.0) sv = min(s, clamp(a.x * 3.0, 0.0, 1.0)); }
  vec3 sun = uSunCol * max(nds, 0.0) * sv;
  vec3 dl = dynLights(p, n, room);
  return alb * ((g + uAmbMin) * occ + sun * mix(0.85, 1.0, occ) + dl);
}
// 水（12-11 05:19「水に浸かっている部分や水に潜っている人の見え方…水の中は外から見えにくく、深くなるほど見えにくく浅いほど見えやすく」）:
//  川の水面と真ん中（z ごとの表 uRiv: 水面・川の真ん中の x・川の幅の半分）。水面より下の所は、水の中を通る光の道のり（深さ ÷ 見下ろす角度）
//  だけ濁った水の色に沈む（1m あたり uWat.z）。浅い所・真上から見る所はよく見え、深い所・低い角度からはほとんど見えない。
//  目が水の下（uWat.x）: 水の中の道のりで濁りに沈む（水面より上の物は水面までの分だけ）。uWat.y: いちばん高い水面（それより上は調べない）
uniform vec4 uWat; uniform vec3 uWatC; uniform vec4 uRiv[48]; uniform vec2 uRivZ; uniform float uWatL;
float waterAtP(vec3 p){
  if (uWat.w < 0.5 || p.y > uWat.y) return -1e9;
  float f = clamp((p.z - uRivZ.x) / uRivZ.y, 0.0, 46.999); int i = int(f); float t = f - float(i);
  vec4 a = uRiv[i], b = uRiv[i + 1];
  return abs(p.x - mix(a.y, b.y, t)) < mix(a.z, b.z, t) ? mix(a.x, b.x, t) : -1e9;
}
vec3 fog(vec3 col, vec3 p, float outdoor){
  float d = length(p - uCam);
  if (uWat.w > 0.5) {
    if (uWat.x > 0.5) {
      float Lw = p.y < uWatL ? d : d * clamp((uWatL - uCam.y) / max(1e-3, p.y - uCam.y), 0.0, 1.0);
      return mix(col, uWatC * 0.75, 1.0 - exp(-Lw * uWat.z * 1.3));
    }
    float wl = waterAtP(p);
    if (p.y < wl) {
      float dep = wl - p.y, L = dep * d / max(0.25, uCam.y - p.y);
      col = mix(col * vec3(0.78, 0.9, 0.86), uWatC, 1.0 - exp(-L * uWat.z));
    }
  }
  float dens = uFogD * mix(uFogIn, 1.0, outdoor);
  float f = 1.0 - exp(-d * dens);
  // 描く距離の端では、もやに溶かす（遠くの形が急に消えないように）
  if (uFogFar > 0.0) f = max(f, smoothstep(uFogFar * 0.72, uFogFar, d));
  return mix(col, uFogCol, f);
}
`;

// 拡大時に大きな地図座標の積を引き算すると、小さな回転で像が逆行し得る。
// 画面内のXYは先に視点を引いてから投影する。深度と透視除算、照明用の世界座標は従来どおり。
const CAMERA_CLIP = `
uniform mat4 uVP;
uniform vec3 uCam;
vec4 cameraClip(vec3 pos) {
  vec2 xy = (uVP * vec4(pos - uCam, 0.0)).xy;
  return vec4(xy, (uVP * vec4(pos, 1.0)).zw);
}`;

// ---- 世界（静的なメッシュと、行列で動かす物）
export const WORLD_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in float aLayer;
layout(location=4) in vec3 aCol; layout(location=5) in float aAO; layout(location=6) in float aRoom; layout(location=7) in float aEmit;
${CAMERA_CLIP}
uniform mat4 uModel; uniform float uRoomOverride;
out vec3 vPos; out vec3 vNrm; out vec2 vUV; flat out float vLayer; out vec3 vCol; out float vAO; flat out float vRoom; flat out float vEmit;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPos = wp.xyz; vNrm = normalize(mat3(uModel) * aNrm); vUV = aUV; vLayer = aLayer; vCol = aCol; vAO = aAO;
  vRoom = uRoomOverride >= 0.0 ? uRoomOverride : aRoom; vEmit = aEmit;
  gl_Position = cameraClip(wp.xyz);
}`;

export const WORLD_FS = `
uniform highp sampler2DArray uTex; uniform float uEmitK; uniform vec3 uTint; uniform float uGlass; uniform float uVM; uniform float uCrack; uniform float uGrime; uniform vec2 uAlb; uniform vec2 uWet;
uniform vec4 uCrk[8];
uniform int uCrkN;
uniform vec2 uCrS;
in vec3 vPos; in vec3 vNrm; in vec2 vUV; flat in float vLayer; in vec3 vCol; in float vAO; flat in float vRoom; flat in float vEmit;
layout(location=0) out vec4 oCol;
#ifdef INNER
// ハッチを閉じた車内（運転席の潜望鏡の車）: 日も、動く光も、もやも届かない。上の shade の「大規模戦・建物の中」と、むら・つやの式から、要る所だけを残した物
void main(){
  vec3 n = normalize(vNrm), vc = vCol;
  if (uAlb.x != 1.0) { float aL = max(dot(vCol, vec3(0.2126, 0.7152, 0.0722)), 1e-4); vc = vCol * (pow(aL, uAlb.x) * uAlb.y / aL); }
  vec3 alb = texture(uTex, vec3(vUV, vLayer)).rgb * vc;
  float g1 = texture(uTex, vec3(vUV * 0.37 + 0.13, 9.0)).r;
  if (uGrime > 0.0) {
    alb *= mix(1.0, (g1 * 0.62 + texture(uTex, vec3(vUV * 1.7 + 0.71, 1.0)).r * 0.38) / 0.85, 0.42 * uGrime);
    float l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(vec3(l), alb, 1.0 - 0.16 * uGrime) * (1.0 - 0.2 * uGrime * smoothstep(0.42, 0.9, l));
  }
  vec2 sa = normalize(uSunDir.xz + vec2(1e-4, 0.0));
  float dn = max(-n.y, 0.0), sd = (1.0 - abs(n.y)) * (0.14 * dot(n.xz, sa) + 0.05 * n.x);
  vec3 col = alb * ((uSkyCol * (0.5 + 0.4 * max(n.y, 0.0) + 0.1 * dn + sd) * (1.0 - 0.3 * dn) * 0.84 + uAmbMin + uSunCol * (0.085 + 0.03 * n.y)) * vAO);
  float isM = abs(vLayer - 10.0) < 0.5 ? 1.0 : 0.0, gl = isM > 0.5 ? 1.0 : abs(vLayer - 19.0) < 0.5 ? 0.62 : abs(vLayer - 20.0) < 0.5 ? 0.28 : 0.0;
  if (gl > 0.0) {
    vec3 v = normalize(uCam - vPos), F0 = mix(vec3(0.06), clamp(alb * 1.5, 0.0, 1.0), 0.65 * isM), F = F0 + (1.0 - F0) * pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.7;
    float ry = reflect(-v, n).y;
    col = col * (1.0 - 0.22 * isM) + mix(uSunCol * vec3(0.11, 0.1, 0.08), uSkyCol * (0.75 + 0.35 * clamp(ry, 0.0, 1.0)), smoothstep(-0.25, 0.3, ry)) * F * (0.5 + 0.85 * gl) * 0.25 * gl * vAO;
  }
  if (vEmit > 0.0) col += alb * vEmit * uEmitK * 2.2;
  oCol = vec4(col, 1.0);
}
#else
void main(){
  float wearT = -1.0; // 大きなむら（層 9）。1 回だけ読んで、つやの計算でも使う
  vec3 n = normalize(vNrm);
  // 草（emit < 0）: 遠い所から点を間引いて消す（塊の四角い境目を見せない）。裏も表と同じ向きの光
  // 葉の板（emit = -2）: 裏も表と同じ向きの光（丸い房のような明るさ）。草（emit = -1）: 遠い所から点を間引いて消す
  if (vEmit < -1.5) {}
  else if (vEmit < -0.5) {
    float gd = length(vPos.xz - uCam.xz), fade = clamp((gd - uGrassD * 0.55) / (uGrassD * 0.45), 0.0, 1.0);
    if (fract(sin(dot(floor(vPos.xz * 9.0), vec2(12.9898, 78.233))) * 43758.5453) < fade) discard;
  } else if (!gl_FrontFacing) n = -n;
  vec4 tx = texture(uTex, vec3(vUV, vLayer));
  // 抜きのある板（葉・針葉・草の株）: 透明の所は描かない
  if (tx.a < 0.5) discard;
  // 下地の色の幅（12-04 21:27「根本的なグラフィックの作りはリアルに」）: 色は画面の色（sRGB）で決めてあり、そのまま光をかけると
  //  暗い物と明るい物の差が実物より小さく、全体が淡いおもちゃのような色になる。大規模戦では色を uAlb.x 乗して実物の反射率の幅へ広げ、
  //  中くらいの明るさ（0.55）はそのままになるよう uAlb.y 倍する（明るさの平均は変えずに、黒っぽい物は黒く・白っぽい物は白く）
  //  12-10 18:55「高彩度に寄りすぎ」: 前は色ごとに累乗していたので、色の濃さまで強まった。明るさだけに掛け、色の比（彩度）は元のまま
  vec3 vc = vCol; if (uAlb.x != 1.0) { float aL = max(dot(vCol, vec3(0.2126, 0.7152, 0.0722)), 1e-4); vc = vCol * (pow(aL, uAlb.x) * uAlb.y / aL); }
  vec3 alb = tx.rgb * vc * uTint;
  // 大規模戦の地面: 大きな模様を重ねて、くり返しを目立たせない
  if (uWar > 0.5 && abs(vLayer - 8.0) < 0.5) alb *= 0.72 + 0.4 * texture(uTex, vec3(vUV * 0.11 + 0.37, 9.0)).r;
#ifndef GLASS
  // 使い込んだつやのない面（12-04 21:26「ツヤツヤした素人の作った 3D モデル感…もっとマットな質感で戦場感」）: 人の手で作った物の面
  //  （壁・車・木・布・銃など。地面・草・葉・肌は除く）に、土ぼこり・雨だれ・手あかのような大きなむら（約 1.4m）と細かいむら
  //  （約 0.3m）を重ね、塗った色を少し褪せさせ、白すぎる面（実物の反射率より明るい下地）を抑える。座標は面の UV（動く物でもずれない）。
  //  画質「低」は省く（uGrime 0）
  if (uGrime > 0.0 && vEmit > -0.5 && vLayer < 22.5 && abs(vLayer - 8.0) > 0.5 && abs(vLayer - 9.0) > 0.5 && abs(vLayer - 14.0) > 0.5 && abs(vLayer - 21.0) > 0.5) {
    float g1 = texture(uTex, vec3(vUV * 0.37 + 0.13, 9.0)).r, g2 = texture(uTex, vec3(vUV * 1.7 + 0.71, 1.0)).r; wearT = g1;
    // くり返しを崩す（12-10 12:44「表面の細かい模様、質感、傷、風合い、劣化などを細かく描写」）: 傷・しみ・ひびが同じ形で
    //  並んで見えないよう、模様に向きのない面（無地・コンクリート・しっくい・カーペット・アスファルト・金属・布・生地・ナイロン・塗装・ゴム）は
    //  同じ層を左右反転・0.71 倍で読み直し、大きなむら（g1）で混ぜる（上下は保つ: 雨だれは下へ流れたまま）。れんが・板・タイルなど目地の
    //  ある面は目地がずれるので混ぜない
    //  （12-10 17:12「発熱、フレームレート低下」: 読み直しは近く（20m まで。そこから 6m で薄れる）だけ。遠くは模様が細かくて繰り返しは見えない）
    float Ly = vLayer, dcam = distance(uCam, vPos);
    if (dcam < 26.0 && uGrime > 0.75) if (Ly < 1.5 || abs(Ly - 3.0) < 0.5 || abs(Ly - 6.0) < 0.5 || abs(Ly - 7.0) < 0.5 || abs(Ly - 10.0) < 0.5 || abs(Ly - 12.0) < 0.5 || abs(Ly - 15.0) < 0.5 || (Ly > 17.5 && Ly < 20.5)) {
      vec3 t2 = texture(uTex, vec3(vec2(-vUV.x, vUV.y) * 0.71 + vec2(0.29, 0.47), vLayer)).rgb;
      alb = mix(alb, t2 * vc * uTint, smoothstep(0.36, 0.64, g1) * smoothstep(26.0, 20.0, dcam));
    }
    float gm = (g1 * 0.62 + g2 * 0.38) / 0.85;
    alb *= mix(1.0, gm, 0.42 * uGrime);
    float l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(vec3(l), alb, 1.0 - 0.16 * uGrime);
    alb *= 1.0 - 0.2 * uGrime * smoothstep(0.42, 0.9, l);
  }
#endif
  float yl = vPos.y - floor((vPos.y + 0.05) / uMapD.w) * uMapD.w;
  // 巾木（塗装の内壁の足元）と回り縁（天井ぎわの細い帯）
  // （大規模戦の建物では描かない: 高さが世界の 3m ごとに固定で、外の壁に白い帯が出ていた）
  if (uWar < 0.5 && abs(vLayer - 3.0) < 0.5 && abs(n.y) < 0.5) {
    if (yl < 0.1 && yl > -0.01) alb = vec3(0.8, 0.78, 0.74) * (0.86 + 0.14 * smoothstep(0.085, 0.1, yl));
    else if (yl > 2.745 && yl < 2.81) alb = mix(alb, vec3(0.86, 0.85, 0.82), 0.85) * (0.92 + 0.08 * smoothstep(2.745, 2.76, yl));
  }
  // 濡れた車（12-11 05:22「乗り物も同様に濡れる」）: 水に浸かった高さ uWet.x（世界の y）より下は暗く（ほこり・泥が濡れる）、つやが出る
  float wk = 0.0;
#ifndef GLASS
  if (uWet.y > 0.0) { float edge = uWet.x + 0.05 * sin(vPos.x * 7.0 + vPos.z * 5.0) - 0.35 * (1.0 - uWet.y); wk = uWet.y * (1.0 - smoothstep(edge - 0.1, edge + 0.03, vPos.y)); alb *= 1.0 - 0.45 * wk; }
#endif
  float outdoor;
  vec3 col = shade(vPos, n, alb, vRoom, vAO, outdoor);
#ifndef GLASS
  if (wk > 0.0) { vec3 v = normalize(uCam - vPos); float nv = max(dot(n, v), 0.0), nh = max(dot(n, normalize(uSunDir + v)), 0.0); col += (uSunCol * (pow(nh, 64.0) * 1.2 + pow(nh, 10.0) * 0.08) * max(dot(n, uSunDir), 0.0) + uSkyCol * (0.04 + pow(1.0 - nv, 3.0) * 0.25)) * wk * vAO; }
  // 金属・塗装・ゴムの艶（12-11 00:21「極端にマットにしすぎかも。特に乗り物や金属のオブジェクトは反射や艶がなさすぎて違和感。
  //  前述した光の作り込みに合わせて」）: 太陽の照り（Blinn–Phong・影のない所だけ）と、空と地面の映り込み（フレネル: 正面は弱く、
  //  かすめる角度ほど強い）。金属（層 10）は照りに下地の色が乗り（鉄・アルミ）、塗装（19: 軍用のつやの少ない塗り）とゴム（20）は白い弱い照り。
  //  傷み・ほこりのむら（grime の大きなむら）で、すれた所ほど艶があり、ほこりの所は鈍い。建物の中は空が映らない
  if (uWar > 0.5 && vEmit > -0.5) {
    float isM = abs(vLayer - 10.0) < 0.5 ? 1.0 : 0.0, gl = isM > 0.5 ? 1.0 : abs(vLayer - 19.0) < 0.5 ? 0.62 : abs(vLayer - 20.0) < 0.5 ? 0.28 : 0.0;
    if (gl > 0.0) {
      vec3 v = normalize(uCam - vPos);
      float nv = max(dot(n, v), 0.0), wear = wearT >= 0.0 ? wearT : texture(uTex, vec3(vUV * 0.37 + 0.13, 9.0)).r;
      float shin = mix(18.0, 120.0, gl * smoothstep(0.25, 0.8, wear)) ;
      vec3 F0 = mix(vec3(0.06), clamp(alb * 1.5, 0.0, 1.0), 0.65 * isM);
      vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 4.0) * 0.7;
      float out1 = clamp(vRoom, 0.0, 1.0), nds = dot(n, uSunDir), sv = out1;
      if (gSun >= 0.0) sv = gSun;
      else if (uShadowOn > 0.5 && nds > 0.0 && sv > 0.0) { float sh = sunShadow(vPos, n); if (sh >= 0.0) sv *= sh; }
      vec3 h = normalize(uSunDir + v);
      float nh = max(dot(n, h), 0.0);
      // 鋭い照り（磨れた所）と、広くぼんやりした照り（塗装の面全体のつや）
      float sp = (pow(nh, shin) * (shin + 8.0) / 25.0 + 0.35 * pow(nh, 6.0)) * max(nds, 0.0);
      vec3 r = reflect(-v, n);
      vec3 env = mix(uSunCol * vec3(0.11, 0.1, 0.08), uSkyCol * (0.75 + 0.35 * clamp(r.y, 0.0, 1.0)), smoothstep(-0.25, 0.3, r.y));
      col *= 1.0 - 0.22 * isM;
      col += (uSunCol * sp * sv * F * 1.5 + env * F * (0.5 + 0.85 * gl) * mix(0.25, 1.0, out1)) * gl * vAO;
    }
  }
#endif
#ifdef GLASS
  if (vEmit > 4.5) {
    // 建てる物を置く前の半透明の形（12-10 19:02。render/ghost.js）: 色は uTint（置ける＝緑・置けない＝赤）。縁（7）は濃く、
    //  面は薄く、土のう（5）は袋の段と継ぎ目・HESCO（6）は金網の升目をうっすら。ゆっくり明るさが脈打つ（置く前の物と分かる）
    float lit = 0.62 + 0.38 * max(dot(n, uSunDir), 0.0), pul = 0.88 + 0.12 * sin(uTime * 4.2);
    if (vEmit > 6.5) { oCol = vec4(uTint * lit * 1.05, 0.82 * pul); return; }
    float ln = 0.0;
    if (vEmit > 5.5) { vec2 g = vUV / 0.27, f = 0.5 - abs(fract(g) - 0.5), w = max(fwidth(g), vec2(1e-4)); ln = 1.0 - smoothstep(0.6, 1.6, min(f.x / w.x, f.y / w.y)); }
    else {
      float row = floor(vUV.y / 0.19), gy = vUV.y / 0.19, fy = 0.5 - abs(fract(gy) - 0.5), wy = max(fwidth(gy), 1e-4);
      float gx = vUV.x / 0.46 + 0.5 * mod(row, 2.0), fx = 0.5 - abs(fract(gx) - 0.5), wx = max(fwidth(gx), 1e-4);
      ln = max(1.0 - smoothstep(0.6, 1.6, fy / wy), (1.0 - smoothstep(0.6, 1.6, fx / wx)) * 0.7);
    }
    oCol = vec4(uTint * lit * (0.85 + 0.25 * ln), (0.2 + 0.32 * ln) * pul);
    return;
  }
  if (vEmit > 2.5) {
    // 川の水面（12-10 12:10「リバーサイドなのに水がない」）: 下流（南 +z）へ流れる細かい波（向き・長さの違う 5 つを重ね、
    //  遠いほど弱く＝ちらつかない）で面の向きを揺らし、空と向こう岸の映り込み（フレネル: 真上から見ると 2%、低い角度ほど鏡）・
    //  太陽のきらめき。水そのものは濁った緑茶色（頂点の色＝影の落ちた明るさ col）で、深いほど暗く濃い。浅い岸ぎわ（vUV.x 0〜1 = 深さ）は
    //  透けて底が見え、水ぎわは薄く白っぽい
    vec3 v = normalize(uCam - vPos);
    float dc = length(uCam - vPos), att = 1.0 / (1.0 + dc * 0.045);
    vec2 p = vPos.xz - vec2(0.0, 0.85) * uTime;
    vec2 gr = vec2(0.0);
    // 長い波は弱く（規則正しい縞に見えない）、細かいさざ波は模様（ノイズ）の傾きで不規則に。2 枚を違う速さで流して重ねる
    vec2 d1 = vec2(0.2, 0.98), d2 = vec2(-0.55, 0.83), d3 = vec2(0.86, 0.5);
    gr += d1 * (0.018 * 1.1) * cos(dot(p, d1) * 1.1 - uTime * 0.9);
    gr += d2 * (0.014 * 1.9) * cos(dot(p, d2) * 1.9 - uTime * 1.4);
    gr += d3 * (0.010 * 3.1) * cos(dot(p, d3) * 3.1 - uTime * 1.9);
    vec2 q1 = vPos.xz * 0.075 + vec2(0.0, -0.06) * uTime, q2 = vPos.xz * 0.19 + vec2(0.03, -0.17) * uTime;
    float e1 = 0.035, e2 = 0.02;
    float a1 = texture(uTex, vec3(q1, 9.0)).r, a2 = texture(uTex, vec3(q2, 9.0)).r;
    gr += vec2(texture(uTex, vec3(q1 + vec2(e1, 0.0), 9.0)).r - a1, texture(uTex, vec3(q1 + vec2(0.0, e1), 9.0)).r - a1) * 0.55;
    gr += vec2(texture(uTex, vec3(q2 + vec2(e2, 0.0), 9.0)).r - a2, texture(uTex, vec3(q2 + vec2(0.0, e2), 9.0)).r - a2) * 0.5 * att;
    vec3 nw = normalize(vec3(-gr.x * att, 1.0, -gr.y * att));
    vec3 r = reflect(-v, nw);
    float cv = max(dot(nw, v), 0.0), F = 0.02 + 0.98 * pow(1.0 - cv, 5.0);
    vec3 sky = mix(uSkyCol * 1.2 + vec3(0.05), uSkyCol * vec3(0.62, 0.74, 1.0), smoothstep(0.0, 0.7, r.y));
    // 低い角度の映り込みは向こう岸の草木（暗い緑）
    vec3 env = mix(vec3(0.13, 0.15, 0.1) * (uSunCol * 0.35 + uSkyCol * 0.5), sky, smoothstep(0.03, 0.22, r.y));
    float sun = clamp(outdoor, 0.0, 1.0);
    float sp = min(pow(max(dot(r, uSunDir), 0.0), 260.0) * 4.0 + pow(max(dot(r, uSunDir), 0.0), 30.0) * 0.06, 3.0) * sun;
    float dk = clamp(vUV.x, 0.0, 1.0);
    vec3 body = col * mix(0.95, 0.42, smoothstep(0.05, 0.9, dk));
    vec3 cw = mix(body, env, clamp(F * 0.92, 0.0, 0.85)) + uSunCol * sp;
    // 水ぎわの薄い泡
    float edge = 1.0 - smoothstep(0.0, 0.06, dk);
    cw = mix(cw, col * 1.25 + vec3(0.03), edge * 0.35 * (0.6 + 0.4 * sin(p.x * 3.1 + p.y * 2.3 + uTime)));
    // 透け具合（12-11 05:19「水の中は外から見えにくく、深くなるほど見えにくく浅いほど見えやすく」）: 水の下の物（川底・人）は fog() が
    //  水の中を通る道のりの分だけ濁りに沈めるので、水面そのものは半分ほどの濃さ（真上から浅い所の人は見え、斜めや深い所は沈む）
    float al = clamp(mix(0.35, 0.66, smoothstep(0.0, 0.55, dk)) + F * 0.32 + sp * 0.2, 0.0, 0.96) * (1.0 - edge * 0.55);
    oCol = vec4(fog(cw, vPos, outdoor), al);
    return;
  }
  if (vEmit > 1.5) {
    // 金網: ひし形の針金だけ残す
    vec2 g = vec2(vUV.x + vUV.y, vUV.x - vUV.y) * 12.0;
    vec2 f = abs(fract(g) - 0.5);
    float wire = 1.0 - smoothstep(0.035, 0.07, min(f.x, f.y));
    if (wire < 0.5) discard;
    oCol = vec4(fog(col, vPos, outdoor), 1.0);
    return;
  }
  // ガラスの映り込み（12-04 15:38「乗り物および建物の全てのガラスはガラスらしいリアルな反射を」）:
  //  映る向き r の空（地平は明るく、上は濃い）・地面（下を向いた r は暗い地面の色）と、太陽のきらめき。
  //  強さはフレネル（正面から見ると 4%、斜めほど強く鏡のよう。シュリックの式）。屋内（outdoor が小さい）は映り込みを弱く
  vec3 v = normalize(uCam - vPos);
  if (dot(n, v) < 0.0) n = -n;
  vec3 r = reflect(-v, n);
  float cv = max(dot(n, v), 0.0), F = 0.04 + 0.96 * pow(1.0 - cv, 5.0);
  vec3 sky = mix(uSkyCol * 1.25 + vec3(0.06), uSkyCol * vec3(0.62, 0.74, 1.0), smoothstep(0.0, 0.7, r.y));
  vec3 gnd = mix(vec3(0.20, 0.21, 0.18), uSkyCol * 0.55, smoothstep(-0.35, 0.0, r.y));
  vec3 env = r.y >= 0.0 ? sky : gnd;
  //  見やすさ（12-04 15:45「リアルに細かくこだわってほしいが極端に視認性が妨げられることはないように」）: 映り込みは最大 7 割まで
  //  （真横から見ても向こうが少し透ける）。中から見る（裏の面: 車の中・建物の中から外）時は、明るい外が勝って映り込みはほとんど見えないので 3 割。
  //  太陽のきらめきは小さな点だけ（まぶしすぎない上限）
  float sp = min(pow(max(dot(r, uSunDir), 0.0), 380.0) * 5.0 + pow(max(dot(r, uSunDir), 0.0), 24.0) * 0.12, 3.0);
  float outK = mix(0.4, 1.0, clamp(outdoor, 0.0, 1.0)), inK = gl_FrontFacing ? 1.0 : 0.3;
  vec3 refl = (env + uSunCol * sp * clamp(outdoor, 0.0, 1.0)) * outK;
  float rk = clamp(0.06 + F * 0.8, 0.0, 0.7) * inK;
  col = mix(col * 0.34, refl, rk);
  float al = clamp(0.18 + 0.58 * F + sp * 0.25, 0.0, 0.82) * mix(0.55, 1.0, inK);
  // 当たった所からのひび（12-10 18:51「車の窓ガラスの割れ方…細かくこだわって」）: 当たった点ごとに、白く砕けた芯・
  //  放射状のひび（7〜11 本。先へ細く、少しぎざぎざ）・同心の輪のひび（放射のひびの間を結ぶ多角形。2〜3 重の一部）・
  //  まわりのうっすらした白い曇り。強い弾ほど大きく（uCrk: u, v, 強さ, 種。uCrS: 窓の幅と高さ m）
  float ck = 0.0, frs = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= uCrkN) break;
    vec4 c = uCrk[k];
    vec2 dp = (vUV - c.xy) * uCrS;
    float r = length(dp), s = c.z, R = 0.05 + 0.12 * s;
    if (r > R * 1.2) continue;
    float an = atan(dp.y, dp.x), sd = c.w;
    float n = floor(7.0 + 4.0 * fract(sd * 7.13));
    float t = an / 6.28318 * n + sd * 3.7 + 0.08 * sin(r * 160.0 + sd * 11.0);
    float ia = floor(t + 0.5), fa = abs(t - ia);
    float Li = R * (0.5 + 0.5 * fract(sin(ia * 91.7 + sd * 13.1) * 4375.5));
    float lw = (0.0009 + 0.0016 * (1.0 - r / R)) * 1.0;
    float spoke = (1.0 - smoothstep(lw * 0.5, lw * 1.4, fa * 6.28318 / n * r)) * (1.0 - smoothstep(Li * 0.85, Li, r));
    // 輪: 放射のひびの間で弦に沿う（多角形）
    float rp = r * cos((t - ia) * 6.28318 / n) / cos(3.14159 / n);
    float ring = 0.0;
    for (int j = 0; j < 3; j++) {
      float rj = R * (0.2 + 0.24 * float(j)) * (0.9 + 0.2 * fract(sd * float(j + 3) * 1.7));
      float on = step(0.35, fract(sin(ia * 17.3 + float(j) * 5.1 + sd * 7.7) * 4375.5));
      ring = max(ring, on * (1.0 - smoothstep(lw * 0.6, lw * 1.6, abs(rp - rj))) * step(rj, R * 0.95));
    }
    float core = 1.0 - smoothstep(0.004 + 0.006 * s, 0.009 + 0.011 * s, r);
    ck = max(ck, max(max(spoke, ring * 0.9), core));
    frs += 0.32 * s * (1.0 - smoothstep(0.0, R, r));
  }
  if (ck + frs > 0.0) {
    float c2 = clamp(ck + frs * 0.5, 0.0, 1.0);
    col = mix(col, vec3(0.86, 0.88, 0.9), c2 * 0.82);
    al = max(al, clamp(ck * 0.9 + frs * 0.45, 0.0, 0.95));
  }
  // 全体の細かいひび（uCrack 0〜1。耐久が半分を切ると窓全体に広がって白く濁る）
  if (uCrack > 0.45) {
    vec2 p = vUV * vec2(9.0, 5.0), ci = floor(p), cf = fract(p);
    float d1 = 9.0, d2 = 9.0;
    for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) {
      vec2 g = vec2(float(xx), float(yy)), o = fract(sin(vec2(dot(ci + g, vec2(127.1, 311.7)), dot(ci + g, vec2(269.5, 183.3)))) * 43758.5453);
      float d = length(g + o - cf); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    float h = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453);
    float uk = (uCrack - 0.45) / 0.55;
    float line = (1.0 - smoothstep(0.0, 0.04 + 0.04 * uk, d2 - d1)) * step(h, uk * 1.1);
    float c = clamp(line + uk * 0.3, 0.0, 1.0);
    col = mix(col, vec3(0.86, 0.88, 0.9), c * 0.8);
    al = max(al, c * 0.85);
  }
  oCol = vec4(fog(col, vPos, outdoor), al);
#else
  if (vEmit > 0.0) col += alb * vEmit * uEmitK * 2.2;
  // 一人称の銃と腕: 周りの明るさに合わせて、上からの光・つや・ふちを少し足す（黒い銃の形が分かるように）
  if (uVM > 0.0) {
    // 周りが暗くても形が読めるよう、明るさの下限（0.45）を持つ「撮影用の光」: 上からの主光・左の補助光・つや・ふち
    vec3 v = normalize(uCam - vPos);
    vec3 irr = col / max(alb, vec3(0.02));
    float E = clamp(dot(irr, vec3(0.3333)), 0.45, 2.5);
    vec3 kd = normalize(vec3(0.25, 0.9, 0.15));
    vec3 kf = normalize(vec3(-0.8, 0.3, -0.2));
    float ndl = max(dot(n, kd), 0.0), ndf = max(dot(n, kf), 0.0);
    vec3 h = normalize(kd + v);
    // つやは金属（削り出しの角・ボルト）にだけ、広く弱く。樹脂・塗装・布・肌はつやなし（12-04 21:26 マットに）。ふちの明るさも弱く
    float isMetal = 1.0 - step(0.5, abs(vLayer - 10.0));
    float sp = pow(max(dot(n, h), 0.0), 18.0) * (0.012 + 0.045 * isMetal);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
    col += (alb * (0.5 * ndl + 0.16 * ndf + 0.2) + vec3(sp) + alb * rim * 0.16) * E * uVM;
  }
  oCol = vec4(fog(col, vPos, outdoor), 1.0);
#endif
}
#endif`;

// ---- 人（骨17本のスキン）
export const SKIN_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in float aLayer;
layout(location=4) in float aPal; layout(location=5) in float aJoint; layout(location=6) in float aAO;
${CAMERA_CLIP}
uniform mat4 uBones[17]; uniform vec3 uPal[16];
out vec3 vPos; out vec3 vNrm; out vec2 vUV; flat out float vLayer; out vec3 vCol; out float vAO;
void main(){
  mat4 B = uBones[int(aJoint + 0.5)];
  vec4 wp = B * vec4(aPos, 1.0);
  vPos = wp.xyz; vNrm = normalize(mat3(B) * aNrm); vUV = aUV; vLayer = aLayer; vAO = aAO;
  vCol = uPal[int(aPal + 0.5)];
  gl_Position = cameraClip(wp.xyz);
}`;
export const SKIN_FS = `
uniform highp sampler2DArray uTex; uniform float uRoom; uniform vec3 uFlash; uniform vec2 uAlb; uniform vec2 uWet;
in vec3 vPos; in vec3 vNrm; in vec2 vUV; flat in float vLayer; in vec3 vCol; in float vAO;
layout(location=0) out vec4 oCol;
void main(){
  vec3 n = normalize(vNrm);
  vec3 vc = vCol; if (uAlb.x != 1.0) { float aL = max(dot(vCol, vec3(0.2126, 0.7152, 0.0722)), 1e-4); vc = vCol * (pow(aL, uAlb.x) * uAlb.y / aL); }
  vec3 alb = texture(uTex, vec3(vUV, vLayer)).rgb * vc;
  // 濡れ（12-11 05:22）: 濡れた高さ uWet.x（世界の y）より下の服・肌は暗く（布が水を吸う）、つやが出る。境目は少し波打ち、
  //  乾きかけ（uWet.y が小さい）は境目の近くから乾く
  float wk = 0.0;
  if (uWet.y > 0.0) { float edge = uWet.x + 0.035 * sin(vPos.x * 23.0 + vPos.z * 19.0) - 0.25 * (1.0 - uWet.y); wk = uWet.y * (1.0 - smoothstep(edge - 0.06, edge + 0.02, vPos.y)); { float l = dot(alb, vec3(0.2126, 0.7152, 0.0722)); alb = mix(vec3(l), alb, 1.0 + 0.25 * wk) * (1.0 - 0.45 * wk); } }
  float outdoor;
  vec3 col = shade(vPos, n, alb, uRoom, vAO, outdoor);
  // ふちの明るさ（ローポリでも形が分かるように、弱いリムライト）
  vec3 v = normalize(uCam - vPos);
  if (wk > 0.0) { float nv = max(dot(n, v), 0.0), nh = max(dot(n, normalize(uSunDir + v)), 0.0); col += (uSunCol * (pow(nh, 40.0) * 0.7 + pow(nh, 8.0) * 0.04) * max(dot(n, uSunDir), 0.0) + uSkyCol * pow(1.0 - nv, 4.0) * 0.06) * wk * (0.25 + 0.75 * outdoor); }
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += alb * rim * 0.05 * (0.3 + outdoor) + uFlash * alb;
  oCol = vec4(fog(col, vPos, outdoor), 1.0);
}`;

// ---- 影（太陽）
export const SHADOW_VS = `
layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform mat4 uModel;
void main(){ gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
export const SHADOW_SKIN_VS = `
layout(location=0) in vec3 aPos; layout(location=5) in float aJoint;
uniform mat4 uVP; uniform mat4 uBones[17];
void main(){ gl_Position = uVP * uBones[int(aJoint + 0.5)] * vec4(aPos, 1.0); }`;
export const SHADOW_FS = `void main(){}`;
// 影（抜きのある板の透明な所は影を落とさない）
export const SHADOW_CUT_VS = `
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUV; layout(location=3) in float aLayer;
uniform mat4 uVP; uniform mat4 uModel; out vec2 vUV; flat out float vLayer;
void main(){ vUV = aUV; vLayer = aLayer; gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
export const SHADOW_CUT_FS = `
uniform highp sampler2DArray uTex; in vec2 vUV; flat in float vLayer;
void main(){ if (vLayer > 22.5 && texture(uTex, vec3(vUV, vLayer)).a < 0.5) discard; }`;

// ---- 空
export const FS_VS = `
out vec2 vUV;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0); }`;
export const SKY_FS = `
uniform mat4 uInvVP; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunD; uniform vec3 uSunC; uniform float uNight;
in vec2 vUV; layout(location=0) out vec4 oCol;
void main(){
  vec4 a = uInvVP * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uCam);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(uHorizon, uZenith, pow(h, 0.55)) : mix(uHorizon, uGround, smoothstep(0.0, -0.25, h));
  float sd = max(dot(d, uSunD), 0.0);
  col += uSunC * (pow(sd, 900.0) * 30.0 + pow(sd, 18.0) * 0.25 + pow(sd, 3.0) * 0.06) * (1.0 - uNight * 0.6);
  if (h > 0.0) {
    // 雲（平面に投げた値ノイズ）
    vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(uTime * 0.004, 0.0);
    float c = vnoise(cp) * 0.55 + vnoise(cp * 2.3) * 0.3 + vnoise(cp * 5.1) * 0.15;
    float cl = smoothstep(0.55, 0.76, c) * smoothstep(0.0, 0.18, h);
    vec3 ccol = mix(uHorizon * 1.15, vec3(1.0), 0.6) * (1.0 - uNight * 0.92);
    col = mix(col, ccol, cl * 0.75);
    if (uNight > 0.5) { float s = hash12(floor(d.xz / (h + 0.3) * 260.0)); col += vec3(step(0.9975, s) * 0.8 * smoothstep(0.05, 0.3, h)); }
  }
  // もやと同じ色へ寄せる（地平線）
  col = mix(col, uFogCol, uFogFar > 0.0 ? max(smoothstep(0.12, 0.0, h) * 0.9, smoothstep(0.0, -0.05, h)) : smoothstep(0.25, 0.0, abs(h)) * 0.6);
  oCol = vec4(col, 1.0);
}`;

// ---- 粒子・弾痕・曳光（ビルボード）
export const FX_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aUV;
${CAMERA_CLIP}
out vec4 vCol; out vec4 vUV; out vec3 vPos;
void main(){ vCol = aCol; vUV = aUV; vPos = aPos; gl_Position = cameraClip(aPos); }`;
export const FX_FS = `
in vec4 vCol; in vec4 vUV; in vec3 vPos;
layout(location=0) out vec4 oCol;
void main(){
  // vUV.xy: -1..1、vUV.z: 形（0 丸いやわらか、1 四角、2 輪、3 弾痕、4 火花の線）、vUV.w: 光を受けるか
  vec2 q = vUV.xy;
  float a;
  int k = int(vUV.z + 0.5);
  if (k == 0) a = smoothstep(1.0, 0.25, length(q));
  else if (k == 1) a = 1.0;
  else if (k == 2) { float r = length(q); a = smoothstep(1.0, 0.85, r) * smoothstep(0.55, 0.8, r); }
  else if (k == 3) { float r = length(q); float c = smoothstep(0.45, 0.3, r); float ring = smoothstep(1.0, 0.55, r) * 0.55; a = max(c, ring); }
  else { a = smoothstep(1.0, 0.0, abs(q.y)) * smoothstep(1.0, 0.7, abs(q.x)); }
  vec3 col = vCol.rgb;
  if (vUV.w > 0.5) {
    vec2 aa; vec3 g = uOuter > 0.5 ? uSkyCol * 0.7 + uSunCol * 0.32 : gridLight(vPos, vec3(0.0, 1.0, 0.0), aa) * 0.6 + gridLight(vPos, normalize(uCam - vPos), aa) * 0.4;
    col *= g + uAmbMin + dynLights(vPos, vec3(0.0, 1.0, 0.0), 0.0) * 0.0;
    if (k == 3) { float r = length(q); col *= mix(0.25, 1.0, smoothstep(0.3, 0.6, r)); }
  }
  oCol = vec4(col * vCol.a * a, vCol.a * a);
}`;

// ---- 後処理: 明るい所を取り出して縮める、広げる、仕上げ
export const DOWN_FS = `
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThresh;
in vec2 vUV; layout(location=0) out vec4 oCol;
void main(){
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUV + uTexel * vec2(-1.0, -1.0)).rgb; c += texture(uSrc, vUV + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(uSrc, vUV + uTexel * vec2(-1.0, 1.0)).rgb; c += texture(uSrc, vUV + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uThresh > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uThresh, uThresh * 2.2, l); }
  oCol = vec4(min(c, vec3(60.0)), 1.0);
}`;
export const UP_FS = `
uniform sampler2D uSrc; uniform vec2 uTexel;
in vec2 vUV; layout(location=0) out vec4 oCol;
void main(){
  vec3 c = texture(uSrc, vUV + uTexel * vec2(-1.0, 0.0)).rgb + texture(uSrc, vUV + uTexel * vec2(1.0, 0.0)).rgb
         + texture(uSrc, vUV + uTexel * vec2(0.0, -1.0)).rgb + texture(uSrc, vUV + uTexel * vec2(0.0, 1.0)).rgb;
  oCol = vec4(c * 0.25, 1.0);
}`;
export const COMP_FS = `
uniform sampler2D uSrc; uniform sampler2D uBloom; uniform float uBloomK; uniform float uExposure; uniform float uVig;
uniform float uNVG; uniform float uFlashW; uniform float uDamage; uniform float uSupp; uniform float uGas; uniform float uTime2; uniform float uSat; uniform vec4 uGrade; uniform vec3 uLift; uniform vec3 uGain; uniform float uBlur; uniform vec2 uTexel2; uniform float uPeek; uniform float uSmoke;
uniform sampler2D uPip; uniform vec4 uPipC; uniform float uThermal; uniform vec4 uSunG; uniform vec3 uSunGC;
uniform vec4 uUW; uniform float uPress; uniform sampler2D uSoft;
in vec2 vUV; layout(location=0) out vec4 oCol;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  // オプティワンド: 小さなカメラの広角のゆがみ
  vec2 uv = vUV;
  if (uPeek > 0.5 && uPeek < 1.5) { vec2 d = uv - 0.5; uv = 0.5 + d * (0.9 + 0.32 * dot(d, d)); }
  // 水の中（12-11。uUW.x）: 水の揺らぎで像がわずかに波打つ
  if (uUW.x > 0.0) uv += uUW.x * vec2(sin(uv.y * 23.0 + uTime2 * 1.7), cos(uv.x * 19.0 + uTime2 * 1.3)) * 0.0022;
  vec3 c = texture(uSrc, uv).rgb;
  if (uBlur > 0.0) {
    vec3 b = vec3(0.0); float t = uBlur * 3.0;
    b += texture(uSrc, uv + uTexel2 * vec2(t, 0.0)).rgb; b += texture(uSrc, uv - uTexel2 * vec2(t, 0.0)).rgb;
    b += texture(uSrc, uv + uTexel2 * vec2(0.0, t)).rgb; b += texture(uSrc, uv - uTexel2 * vec2(0.0, t)).rgb;
    c = mix(c, b * 0.25, clamp(uBlur, 0.0, 1.0));
  }
  // 制圧（0.1.160）: まん中はそのまま、ふちだけをぼかして色を少し抜く（視野が狭まる）。暗くはしない。スコープの像は、この後に描くのでぼけない
  if (uPress > 0.0) {
    vec2 dq = uv - 0.5; float e = smoothstep(0.075 - 0.04 * uPress, 0.34, dot(dq, dq)) * uPress;
    // ぼけた絵は、縦横 4 分の 1 の大きさで先に作っておく（uSoft）。ここで 8 回ずつ読むより、塗りが軽い（0.1.161）
    c = mix(c, texture(uSoft, uv).rgb, min(1.0, e * 1.5) * 0.82); c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), 0.35 * e);
  }
  // スコープの中の像（倍率の低いスコープ）: レンズの丸の中だけ、拡大して描いた世界。縁はレンズの筒の影で暗く
  float pipIn = 0.0;
  if (uPipC.w > 0.5) {
    vec2 d = (vUV - uPipC.xy) / uTexel2;
    float rp = length(d) / uPipC.z;
    if (rp < 1.0) {
      c = texture(uPip, d / (2.0 * uPipC.z) + 0.5).rgb;
      c *= 1.0 - 0.75 * smoothstep(0.72, 1.0, rp);
      pipIn = 1.0;
    }
  }
  if (uBloomK > 0.0 && pipIn < 0.5) c += texture(uBloom, uv).rgb * uBloomK;
  // 熱の照準器（FLIR。11-27）: 景色は暗い灰色に押し込め、人（描く時にとても明るくしてある）は白く浮かせる。細かいちらつき
  if (uThermal > 0.5) {
    float l = dot(c, vec3(0.30, 0.59, 0.11));
    float env = 0.08 + 0.32 * smoothstep(0.0, 1.4, l);
    float hot = smoothstep(2.2, 6.5, l);
    float n = hash12(floor(vUV * vec2(480.0, 270.0)) + floor(uTime2 * 24.0)) - 0.5;
    c = vec3(mix(env, 0.98, hot) + n * 0.035) / max(uExposure, 0.01);
  }
  c *= uExposure;
  // 太陽のまぶしさ（12-10 22:14「太陽、日光…視界の移り方、視界への影響もリアルに」）: 目の中で散る光（ベーリンググレア）。
  //  太陽のまわりの明るいにじみ（角度の 2 乗に反比例に近い）・まつ毛と瞳のふちの細い光の筋（毛様体コロナ。弱く）・
  //  太陽の方を向いているほど画面全体に白っぽいもや（暗い所が持ち上がり、逆光の人影の見分けがつきにくくなる）。uSunG = (画面の x, y, 見え方, 向き)
  if (uSunG.z > 0.0 || uSunG.w > 0.0) {
    vec2 sdv = (vUV - uSunG.xy) * vec2(uTexel2.y / uTexel2.x, 1.0);
    float sr = length(sdv), sa = atan(sdv.y, sdv.x);
    float halo = uSunG.z * (0.6 / (1.0 + sr * sr * 300.0) + 0.1 * exp(-sr * 4.0));
    float rays = uSunG.z * pow(abs(sin(sa * 9.0 + 0.6) * sin(sa * 5.0 + 1.7)), 8.0) * exp(-sr * 6.0) * 0.3;
    c += uSunGC * (halo + rays + uSunG.w * 0.055);
  }
  vec2 q = vUV - 0.5;
  float r2 = dot(q * vec2(1.6, 1.0), q * vec2(1.6, 1.0));
  if (uNVG > 0.5) {
    float l = dot(c, vec3(0.30, 0.59, 0.11));
    l = l * 6.0 + 0.015;
    float n = hash12(floor(vUV * vec2(640.0, 360.0)) + floor(uTime2 * 30.0)) - 0.5;
    l = max(0.0, l + n * 0.09);
    c = vec3(0.25, 1.0, 0.35) * l;
    c *= smoothstep(0.62, 0.42, r2);
  }
  vec3 m = aces(c);
  // 暗い所のつま先（12-10 18:55「全体的にやや高コントラスト、高彩度に寄りすぎて黒つぶれ気味…程よく暗所での視認性低下は設けたい」）:
  //  ACES は 0.1 より暗い所を急に黒へ落とし（0.02 → 0.01）、色の比も広げる（影ほど濃い色）。uGrade.w の分だけ、暗い所を直線（×1.15）に戻す。
  //  0.12 より明るい所は ACES のまま。真っ暗は真っ暗のまま（持ち上げない）で、暗い部屋は暗いが、影の中の物の形は見える
  if (uGrade.w > 0.0) m = mix(m, mix(c * 1.15, m, smoothstep(0.0, 0.12, c)), uGrade.w);
  float lum = dot(m, vec3(0.2126, 0.7152, 0.0722));
  m = mix(vec3(lum), m, uSat);
  m = pow(m, vec3(1.0 / 2.2));
  // 色の調整（大規模戦。
  //  暗い所を青灰色に少し持ち上げる（もやのかかった空気）。uGrade = (コントラスト, 持ち上げ, 明るい所の色抜き, 暗い所のつま先)）
  if (uGrade.x > 0.0) {
    float l2 = dot(m, vec3(0.2126, 0.7152, 0.0722));
    // 明るい所の色抜きは、日の当たった草や葉（緑・黄み）に効かせる。空の青はそのまま
    m = mix(vec3(l2), m, 1.0 - uGrade.z * smoothstep(0.3, 0.8, l2) * smoothstep(-0.02, 0.05, m.g - m.b));
    m = (m - 0.46) * uGrade.x + 0.46;
    m = m * (1.0 - uGrade.y) + uLift * uGrade.y;
    m *= uGain;
  }
  m *= 1.0 - uVig * smoothstep(0.15, 0.75, r2);
  if (uPeek > 1.5) {
    // ミラー: 丸い鏡の中だけ見える。縁は金属の輪、外は暗い
    vec2 qa = q * vec2(uTexel2.y / uTexel2.x, 1.0);
    float rr = length(qa);
    m *= 1.0 - 0.3 * smoothstep(0.28, 0.44, rr);
    float rim = smoothstep(0.43, 0.437, rr) * (1.0 - smoothstep(0.452, 0.462, rr));
    m = mix(m, vec3(0.02), smoothstep(0.437, 0.441, rr));
    m += vec3(0.42, 0.44, 0.47) * rim * (0.6 + 0.4 * qa.y / max(rr, 0.001));
  } else if (uPeek > 0.5) {
    // オプティワンド: 色の薄い小さな画面。ざらつきと走査線、四隅が暗い
    float l = dot(m, vec3(0.299, 0.587, 0.114));
    m = mix(vec3(l), m, 0.3) * vec3(0.93, 1.0, 1.05);
    float n = hash12(floor(vUV * vec2(420.0, 240.0)) + floor(uTime2 * 24.0)) - 0.5;
    m += n * 0.07;
    m *= 0.93 + 0.07 * sin(vUV.y * 760.0);
    vec2 e2 = abs(q) * 2.0;
    m *= 1.0 - 0.85 * smoothstep(0.82, 1.0, max(e2.x * 0.96, e2.y));
  }
  // 水の中（12-11）: 濁った緑に寄り、明るさのむらと四隅の暗さ。息が苦しい（uUW.y: 酸素が減った 0〜1・uUW.z: 溺れて傷を受けている脈）:
  //  ふちから暗く色が抜けていき（視野が狭くなる）、溺れている間は脈に合わせて暗くなる
  if (uUW.x > 0.0) {
    float l3 = dot(m, vec3(0.3, 0.59, 0.11));
    m = mix(m, vec3(0.15, 0.24, 0.2) * (0.45 + 1.4 * l3), 0.5 * uUW.x);
    m *= 1.0 - 0.4 * uUW.x * smoothstep(0.08, 0.8, r2);
  }
  if (uUW.y > 0.0) {
    float e = smoothstep(0.02, 0.62 - 0.38 * uUW.y, r2) * uUW.y;
    m = mix(m, vec3(dot(m, vec3(0.33))) * 0.3, clamp(e, 0.0, 1.0));
    m *= 1.0 - 0.18 * uUW.y - 0.35 * uUW.z;
  }
  // 制圧（弾がかすめた）: ふちが暗くなり色が抜ける
  if (uSupp > 0.0) { float e = smoothstep(0.05, 0.6, r2) * uSupp; m = mix(m, vec3(dot(m, vec3(0.33))) * 0.55, e * 0.8); }
  if (uDamage > 0.0) { float e = smoothstep(0.1, 0.7, r2) * uDamage; m = mix(m, vec3(0.45, 0.02, 0.01), e * 0.7); }
  if (uGas > 0.0) { m = mix(m, m * vec3(1.05, 0.95, 0.75) + vec3(0.06, 0.05, 0.0), uGas * 0.6); }
  // 煙の中: 灰色に覆われる（明るさは少し残す）
  if (uSmoke > 0.0) { m = mix(m, vec3(0.42, 0.43, 0.45) * (0.82 + 0.22 * dot(m, vec3(0.3333))), clamp(uSmoke, 0.0, 0.97)); }
  m = mix(m, vec3(1.0), clamp(uFlashW, 0.0, 1.0));
  // ディザ
  m += (hash12(vUV * 1000.0 + uTime2) - 0.5) / 255.0;
  oCol = vec4(m, 1.0);
}`;
export const FXAA_FS = `
uniform sampler2D uSrc; uniform vec2 uTexel;
in vec2 vUV; layout(location=0) out vec4 oCol;
float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  vec3 rgbNW = texture(uSrc, vUV + vec2(-1.0, -1.0) * uTexel).rgb, rgbNE = texture(uSrc, vUV + vec2(1.0, -1.0) * uTexel).rgb;
  vec3 rgbSW = texture(uSrc, vUV + vec2(-1.0, 1.0) * uTexel).rgb, rgbSE = texture(uSrc, vUV + vec2(1.0, 1.0) * uTexel).rgb;
  vec3 rgbM = texture(uSrc, vUV).rgb;
  float lNW = lu(rgbNW), lNE = lu(rgbNE), lSW = lu(rgbSW), lSE = lu(rgbSE), lM = lu(rgbM);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 a = 0.5 * (texture(uSrc, vUV + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uSrc, vUV + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture(uSrc, vUV + dir * -0.5).rgb + texture(uSrc, vUV + dir * 0.5).rgb);
  float lB = lu(b);
  oCol = vec4((lB < lMin || lB > lMax) ? a : b, 1.0);
}`;
export const COPY_FS = `uniform sampler2D uSrc; in vec2 vUV; layout(location=0) out vec4 oCol; void main(){ oCol = vec4(texture(uSrc, vUV).rgb, 1.0); }`;
