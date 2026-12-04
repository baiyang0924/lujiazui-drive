import * as THREE from '../../vendor/three.module.js'
import { Water } from '../../vendor/three-Water.js'

const fragment = /* glsl */`
uniform sampler2D mirrorSampler;
uniform sampler2D normalSampler;
uniform sampler2D channelMap;
uniform vec3 sunDirection;
uniform vec3 eye;
uniform float time;
uniform vec2 wakeKnots[10];
varying vec4 mirrorCoord;
varying vec4 worldPosition;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>

float random2(vec2 p) {
  vec3 h = fract(vec3(p.xyx) * .1031);
  h += dot(h, h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}
float fieldNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(random2(i), random2(i+vec2(1,0)), f.x),
             mix(random2(i+vec2(0,1)), random2(i+1.), f.x), f.y);
}
// Project onto four connected segments of each ferry's actual route. A curved wake
// remains behind the bend and spreads after the hull passes.
vec2 wakeAt(vec2 p) {
  float froth=0., swell=0.;
  for(int boat=0; boat<2; boat++) {
    int first=boat*5;
    vec2 history=wakeKnots[first]-wakeKnots[first+1];
    vec2 forward=history/max(length(history),.001);
    vec2 fromBow=wakeKnots[first]+forward*30.0-p;
    float aft=dot(fromBow,forward);
    float across=abs(dot(fromBow,vec2(-forward.y,forward.x)));
    float bow=exp(-abs(across-(.75+.155*aft))/.58)
      *smoothstep(-.8,1.4,aft)*(1.-smoothstep(10.,27.,aft));
    froth+=bow*.54;
    float best=10000., age=0., lateral=0.;
    for(int i=0; i<4; i++) {
      int k=boat*5+i;
      vec2 first=wakeKnots[k], edge=wakeKnots[k+1]-first;
      float length2=dot(edge,edge);
      float t=clamp(dot(p-first,edge)/max(.0001,length2),0.,1.);
      float d=length(p-first-edge*t);
      if(d<best && length2>.2) {
        best=d;
        age=(float(i)+t)*24.;
        lateral=dot(p-first,vec2(-edge.y,edge.x))/sqrt(length2);
      }
    }
    if(best<37.) {
      float eddy=fieldNoise(p*.17+vec2(time*.09,-time*.07));
      float spread=3.0+age*.23+(eddy-.5)*(.9+age*.035);
      float dist=abs(lateral)-spread;
      float decay=(1.-smoothstep(54.,95.,age))*smoothstep(.0,1.8,age);
      float width=2.5+age*.102;
      float core=exp(-best*best/(width*width))*exp(-age*.043);
      float v=exp(-abs(dist)/(.7+age*.018))*exp(-age*.021);
      float swirl=fieldNoise(p*.54+time*.15);
      float weather=.40+.60*eddy;
      froth += decay*(core*(.28+1.25*eddy*swirl)+v*(.13+swirl*.39));
      swell += decay*exp(-abs(dist)*.32)*sin(dist*2.23-age*.095-time*1.35+eddy*2.65)*.19*weather;
    }
  }
  return vec2(min(froth,1.),swell);
}

void main(){
  #include <logdepthbuf_fragment>
  vec2 p=worldPosition.xz;
  vec4 field=texture2D(channelMap,(p-vec2(-1216.,-1344.))/vec2(2304.,3712.));
  float bank=field.r*field.r*190.;
  vec2 flow=normalize(field.gb*2.-1.+vec2(.0001));
  vec2 side=vec2(-flow.y,flow.x);
  float pier=clamp(field.a*2.-1.,0.,1.);
  vec3 viewDirection=normalize(eye-worldPosition.xyz);
  float viewDistance=length(eye-worldPosition.xyz);
  vec2 horizontal=normalize(viewDirection.xz+vec2(.0001));
  vec2 screenRight=vec2(horizontal.y,-horizontal.x);
  float current=mix(.24,.91,smoothstep(1.,70.,bank));
  vec2 drift=p-flow*time*current;
  // Long streaks advect along the charted channel, with slower water at the quay.
  vec2 streamline=vec2(dot(p,flow)-time*current,dot(p,side));
  float streak=fieldNoise(streamline*vec2(.042,.34)+vec2(0.,fieldNoise(drift*.025)*1.9));
  float gust=fieldNoise(drift*.027+vec2(time*.024,0.));
  float plume=fieldNoise(drift*.009+vec2(.52,3.1));
  float wind= .68+.63*gust;
  // Measured photographic wave radiance is sampled in metres. Independent advected
  // swatches and derivative mipmapping preserve detail nearby without distant tiling.
  vec2 axes=vec2(dot(drift,vec2(.82,-.57)),dot(drift,vec2(.57,.82)));
  vec2 uv1=axes/vec2(15.2,10.6)+vec2(time*.024,time*.041)+vec2(gust*.38,plume*.36);
  vec2 uv2=vec2(axes.x*.9+axes.y*.41,-axes.x*.41+axes.y*.9)/vec2(24.8,18.7)
    +vec2(-time*.018,time*.046)+vec2(plume*.53,gust*.38);
  float a=texture2D(normalSampler,uv1).r-.5;
  float b=texture2D(normalSampler,uv2).g-.5;
  float line=dot(p,vec2(.59,.81));
  float roll=sin(line*1.48+gust*5.0+dot(p,flow)*.045-time*1.55);
  float crossWave=sin(dot(p,vec2(-.38,.92))*.75+plume*7.2-time*.89);
  float lod=1.-smoothstep(45.,620.,viewDistance);
  float nearBank=1.-smoothstep(2.,22.,bank);
  float rebound=nearBank*sin(bank*2.9-time*2.35+gust*4.)*.045;
  vec2 wake=wakeAt(p);
  vec2 slope=vec2(.59,.81)*(a*.94+b*.41+roll*.032*lod)*wind
    +vec2(-.38,.92)*(b*.58+crossWave*.028)+side*(rebound+wake.y+(streak-.5)*.115);
  vec3 n=normalize(vec3(slope.x,1.,slope.y));
  vec2 reflected=mirrorCoord.xy/mirrorCoord.w;
  vec2 disturb=vec2(dot(slope,screenRight)*.053,dot(slope,horizontal)*.096);
  reflected+=disturb;
  float blur=mix(.009,.0038,smoothstep(16.,350.,viewDistance));
  vec3 reflectedColor=texture2D(mirrorSampler,reflected).rgb*.28;
  reflectedColor+=texture2D(mirrorSampler,reflected+vec2(.001,blur*2.9)).rgb*.22;
  reflectedColor+=texture2D(mirrorSampler,reflected-vec2(.0013,blur*2.4)).rgb*.22;
  reflectedColor+=texture2D(mirrorSampler,reflected+vec2(-.002,blur*.95)).rgb*.14;
  reflectedColor+=texture2D(mirrorSampler,reflected+vec2(.0018,-blur*.8)).rgb*.14;
  float facing=clamp(dot(n,viewDirection),0.,1.);
  float fresnel=.04+.62*pow(1.-facing,4.7);
  float deep=smoothstep(5.,105.,bank);
  vec3 sediment=mix(vec3(.157,.140,.110),vec3(.118,.125,.117),deep);
  sediment=mix(sediment,vec3(.154,.145,.123),.32*plume);
  float facets=(a*.95+b*.68)*wind;
  vec3 body=sediment*(.95+facets*.89+gust*.10+streak*.11);
  float skyFacets=dot(slope,horizontal);
  vec3 color=mix(body,reflectedColor,.08+fresnel*.34);
  color=mix(color,vec3(.220,.240,.237),.055+deep*.095);
  color+=vec3(.23,.239,.231)*skyFacets+vec3(.035,.040,.044)*(a+b)*lod+vec3(.022,.018,.014)*(gust-.5);
  vec3 halfDirection=normalize(viewDirection+sunDirection);
  float glitter=pow(max(0.,dot(n,halfDirection)),mix(62.,103.,lod));
  color+=vec3(.42,.37,.26)*glitter*(.24+.58*lod);
  color*=1.-pier*.12;
  float touch=(1.-smoothstep(.15,1.35,bank))*smoothstep(.01,.91,sin(bank*5.-time*2.2+gust*13.))*smoothstep(.5,.85,gust);
  color=mix(color,vec3(.41,.40,.32),touch*.22);
  color=mix(color,vec3(.55,.55,.46),wake.x*(.65+clamp(a*1.2,-.2,.2)));
  gl_FragColor=vec4(max(color,vec3(.004)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export async function createRiverWater(geometry) {
  const loader = new THREE.TextureLoader()
  const files = ['huangpu-facets.webp', 'channel-field.png']
  const [waves, field] = await Promise.all(files.map(file => loader.loadAsync(
    new URL('../../data/river-water/' + file, import.meta.url).href)))
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping
  waves.anisotropy = 8
  field.flipY = false
  const water = new Water(geometry, {
    textureWidth: 1024, textureHeight: 768, waterNormals: waves,
    sunDirection: new THREE.Vector3(-.58, .70, -.41).normalize(), fog: true,
  })
  water.material.uniforms.channelMap = { value: field }
  const knots = Array.from({ length: 10 }, () => new THREE.Vector2(-1e5, -1e5))
  water.material.uniforms.wakeKnots = { value: knots }
  water.material.fragmentShader = fragment
  water.name = '黄浦江实时倒影'
  water.rotation.x = -Math.PI / 2
  return { water, knots }
}
