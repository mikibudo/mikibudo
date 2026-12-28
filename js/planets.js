// Planets and skies. Surfaces are generated on the graphics card once per system.
import * as THREE from 'three';

const NOISE = /* glsl */`
float hash(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<7;i++){ s+=a*noise(p); p=p*2.03+vec3(17.1,9.2,4.7); a*=.5; } return s; }
float ridge(vec3 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*(1.-abs(noise(p)*2.-1.)); p=p*2.1+vec3(5.3,11.7,8.1); a*=.5; } return s; }
`;

// One shader for every kind of world. pass 0 = colour, 1 = height, 2 = glow, 3 = clouds
const SURFACE = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform int kind; uniform int pass; uniform vec3 tint; uniform float seed;
${NOISE}
// Round craters scattered over the surface.
float craters(vec3 p){
  vec3 c = floor(p); float h = 0.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 o = c + vec3(x,y,z);
    vec3 q = o + .2 + .6*vec3(hash(o),hash(o+7.7),hash(o+3.1));
    float r = .15 + .3*hash(o+1.9), d = length(p-q)/r;
    h += smoothstep(1.,.75,d)*-.6 + smoothstep(.25,0.,abs(d-1.))*.35;
  }
  return h;
}
void main(){
  float lon = vUv.x*6.2831853, lat = (vUv.y-.5)*3.14159265;
  vec3 n = vec3(-cos(lon)*cos(lat), sin(lat), sin(lon)*cos(lat));
  vec3 p = n*2. + seed;
  vec3 warp = vec3(fbm(p*1.3), fbm(p*1.3+5.2), fbm(p*1.3+9.7));
  vec3 col = tint, glow = vec3(0.); float h = 0.;
  if(kind==0){ // living world with oceans
    float land = fbm(p*1.1 + warp*1.6);
    float m = ridge(p*2.5+warp);
    float sea = .53;
    float shore = smoothstep(sea-.004, sea+.012, land);
    vec3 water = mix(vec3(.008,.035,.09), vec3(.02,.16,.22), smoothstep(sea-.12, sea, land));
    float dry = smoothstep(.42,.62, fbm(p*1.9+20.) + .12 - abs(n.y)*.25);
    vec3 ground = mix(tint*vec3(.32,.4,.25), vec3(.36,.27,.15), dry);
    ground = mix(ground, vec3(.22,.19,.16), smoothstep(.62,.78,m)*smoothstep(sea,sea+.1,land));
    float ice = smoothstep(.78,.86, abs(n.y) + (fbm(p*5.)-.5)*.25);
    col = mix(mix(water, ground*(.65+.7*fbm(p*9.)), shore), vec3(.8,.86,.9), ice);
    h = shore*(.3 + m*.5*smoothstep(sea,sea+.12,land)) + ice*.1;
    float city = step(.66, noise(p*70.))*smoothstep(.56,.7,fbm(p*6.))*shore*(1.-ice);
    glow = vec3(1.,.62,.28)*city*1.4;
  } else if(kind==1){ // desert and rock
    float a = fbm(p*1.5+warp*1.8), m = ridge(p*2.+warp*.8);
    h = a*.6 + m*.5 + craters(n*5.+seed)*.12;
    col = mix(tint*.38, tint*1.05, smoothstep(.3,.7,a)) * (.6+.6*m);
    col = mix(col, tint*vec3(.5,.36,.28), smoothstep(.55,.7,fbm(p*3.+30.)));
  } else if(kind==2){ // ice
    float a = fbm(p*1.6+warp), cr = pow(ridge(p*2.2+warp*1.4),6.);
    h = a*.6 - cr*.9;
    col = mix(tint*.75, vec3(.9,.95,1.), smoothstep(.35,.65,a));
    col = mix(col, vec3(.08,.22,.36), clamp(cr*2.2,0.,.85));
  } else if(kind==3){ // airless, cratered
    float a = fbm(p*2.+warp);
    h = a*.5 + craters(n*4.+seed)*.3 + craters(n*11.+seed)*.12;
    col = tint*(.45+.8*a)*(1.+.35*craters(n*4.+seed));
  } else if(kind==4){ // gas giant
    float y = n.y*6. + (fbm(vec3(n.xz*2.,n.y*7.)+seed)-.5)*1.6 + (warp.x-.5)*.8;
    float b = fbm(vec3(y*1.6, seed, 2.)), s = fbm(vec3(n.xz*3.+warp.xy*2., y*3.));
    col = mix(tint*.45, mix(tint*1.35, vec3(.9,.82,.76), .35), smoothstep(.3,.68,b));
    col *= .7+.6*s;
    vec3 eye = normalize(vec3(.5,-.35,.8)); float d = length((n-eye)*vec3(1.,2.,1.));
    col = mix(col, tint*vec3(1.7,1.,.9)*(.7+.5*sin(d*40.+s*6.)*.3), smoothstep(.28,.18,d));
  } else { // lava
    float a = fbm(p*1.6+warp*1.5), cr = ridge(p*1.7+warp*1.7);
    h = a*.8 - smoothstep(.72,.86,cr)*.4;
    col = vec3(.075,.06,.06)*(.5+1.3*a);
    float f = smoothstep(.70,.88,cr)*smoothstep(.36,.56,a);
    glow = mix(vec3(1.,.13,.02), vec3(1.,.62,.16), f)*f*3.;
  }
  if(pass==0) gl_FragColor = vec4(col,1.);
  else if(pass==1) gl_FragColor = vec4(vec3(h),1.);
  else if(pass==2) gl_FragColor = vec4(glow,1.);
  else {
    vec3 w = vec3(fbm(p*1.5+40.),fbm(p*1.5+50.),fbm(p*1.5+60.));
    float c = smoothstep(.5,.72, fbm(vec3(p.x,p.y*1.7,p.z)*1.7+w*1.9));
    gl_FragColor = vec4(vec3(1.), c*.92);
  }
}`;

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const KINDS = ['terran', 'desert', 'ice', 'rock', 'gas', 'lava'];

function bake(renderer, planet, seed, pass, width) {
  const rt = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping, anisotropy: 8, depthBuffer: false,
  });
  quad.material = new THREE.ShaderMaterial({
    uniforms: { kind: { value: KINDS.indexOf(planet.kind) }, pass: { value: pass }, tint: { value: new THREE.Color(planet.color) }, seed: { value: seed } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }',
    fragmentShader: SURFACE, depthTest: false, toneMapped: false, blending: THREE.NoBlending,
  });
  renderer.setRenderTarget(rt);
  renderer.render(quad, quadCam);
  renderer.setRenderTarget(null);
  quad.material.dispose();
  return rt;
}

const ATMO_VERT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN; varying vec3 vW;
void main(){
  vN = normalize(mat3(modelMatrix)*normal);
  vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
}`;
const ATMO_FRAG = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 tint; uniform vec3 sunDir; uniform float outer; varying vec3 vN; varying vec3 vW;
void main(){
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vN); float d = dot(n, normalize(cameraPosition - vW));
  float rim = outer > .5 ? pow(clamp(-d*2.4,0.,1.),2.6) : pow(1.-clamp(d,0.,1.),3.2)*.75;
  float lit = smoothstep(-.35,.5,dot(n,sunDir));
  gl_FragColor = vec4(tint*rim*(lit*1.25+.02),1.);
}`;

export function makePlanet(renderer, planet, seed, sunDir, detail = 2048) {
  const g = new THREE.Group();
  const targets = [];
  const tex = (pass, width) => { const rt = bake(renderer, planet, seed, pass, width); targets.push(rt); return rt.texture; };
  const r = planet.radius;
  const hasGlow = planet.kind === 'lava' || planet.kind === 'terran';
  const surface = new THREE.Mesh(new THREE.SphereGeometry(r, 128, 80), new THREE.MeshStandardMaterial({
    map: tex(0, detail), roughness: planet.kind === 'ice' ? 0.55 : 0.92, metalness: 0, envMapIntensity: 0.12,
    ...(planet.kind === 'gas' ? {} : { bumpMap: tex(1, detail), bumpScale: r * 0.035 }),
    ...(hasGlow ? { emissive: 0xffffff, emissiveMap: tex(2, detail), emissiveIntensity: planet.kind === 'lava' ? 1.6 : 0.55 } : {}),
  }));
  if (planet.kind === 'terran') {
    // City lights show only on the night side.
    surface.material.onBeforeCompile = (sh) => {
      sh.uniforms.uSun = { value: sunDir };
      sh.fragmentShader = `uniform vec3 uSun;\n${sh.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance *= smoothstep(.12, -.15, dot(normalize(vNormal), (viewMatrix * vec4(uSun, 0.)).xyz));`);
    };
  }
  g.add(surface);
  let clouds = null;
  if (planet.clouds) {
    clouds = new THREE.Mesh(new THREE.SphereGeometry(r * 1.012, 96, 64), new THREE.MeshStandardMaterial({
      map: tex(3, detail), transparent: true, opacity: planet.clouds, roughness: 1, metalness: 0, depthWrite: false, envMapIntensity: 0.12,
    }));
    g.add(clouds);
  }
  if (planet.air) {
    for (const [size, side, outer] of [[1.018, THREE.FrontSide, 0], [1.09, THREE.BackSide, 1]]) {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r * size, 96, 64), new THREE.ShaderMaterial({
        uniforms: { tint: { value: new THREE.Color(planet.air) }, sunDir: { value: sunDir }, outer: { value: outer } },
        vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, side, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      })));
    }
  }
  if (planet.ring) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 1;
    const ctx = c.getContext('2d');
    for (let x = 0; x < 512; x++) {
      const t = x / 512;
      const a = Math.max(0, Math.sin(t * Math.PI)) * (0.45 + 0.3 * Math.sin(t * 61 + seed) + 0.1 * Math.sin(t * 173)) * (Math.abs(t - 0.62) < 0.03 ? 0.05 : 1);
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, a)})`;
      ctx.fillRect(x, 0, 1, 1);
    }
    const map = new THREE.CanvasTexture(c);
    const geo = new THREE.RingGeometry(r * 1.35, r * 2.2, 160, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) geo.attributes.uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) / r - 1.35) / 0.85, 0.5);
    const ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(planet.ring).multiplyScalar(0.6), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.set(-1.25, 0.25, 0);
    g.add(ring);
  }
  g.userData.dispose = () => targets.forEach((t) => t.dispose());
  g.userData.spin = (dt) => { surface.rotation.y += dt * 0.004; if (clouds) clouds.rotation.y += dt * 0.007; };
  return g;
}

const SKY_FRAG = /* glsl */`
varying vec3 vDir; uniform vec3 a; uniform vec3 b; uniform vec3 sunDir; uniform vec3 sunCol; uniform float seed; uniform float env;
${NOISE}
void main(){
  vec3 d = normalize(vDir), p = d*1.7+seed;
  vec3 w = vec3(fbm(p),fbm(p+3.3),fbm(p+7.1));
  float n1 = fbm(p*1.2+w*2.2), n2 = fbm(p*1.6+w*1.6+12.);
  float band = exp(-pow(dot(d,normalize(vec3(.35,1.,-.25)))*1.9,2.));
  float dust = smoothstep(.42,.72,ridge(p*1.5+w*1.3));
  float cloud = smoothstep(.42,.82,n1)*(.25+band);
  vec3 col = a*cloud*1.15 + b*smoothstep(.46,.85,n2)*(.15+band)*.95;
  col += mix(a,b,.5)*pow(cloud,3.)*1.8;
  col *= 1.-dust*.62*band;
  col += vec3(.0025,.0035,.007);
  float s = max(dot(d,sunDir),0.);
  col += sunCol*(pow(s,18.)*.05);
  if(env<.5) col *= .72;
  if(env>.5) col = col*3.5 + sunCol*pow(s,90.)*9. + vec3(.03,.04,.06);
  gl_FragColor = vec4(col,1.);
}`;

export function makeSky(renderer, sys, seed, sunDir, detail = 1024) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms: { a: { value: new THREE.Color(sys.sky[0]) }, b: { value: new THREE.Color(sys.sky[1]) }, sunDir: { value: sunDir }, sunCol: { value: new THREE.Color(sys.star) }, seed: { value: seed }, env: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: SKY_FRAG, side: THREE.BackSide, toneMapped: false,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), mat));
  const shoot = (size) => {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    new THREE.CubeCamera(0.1, 100, rt).update(renderer, scene);
    return rt;
  };
  const back = shoot(detail);
  mat.uniforms.env.value = 1;
  const envCube = shoot(128);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(envCube.texture);
  envCube.dispose(); pmrem.dispose(); mat.dispose();
  return { background: back.texture, environment: env.texture, dispose() { back.dispose(); env.dispose(); } };
}
