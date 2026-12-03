import * as T from '../../vendor/three.module.js';

// 复用场景自身的深度。台阶下方、窗框、车身与路面的交界都能互相遮光。
export function createStreetPass(renderer) {
  if(!renderer.extensions.has('EXT_color_buffer_float'))return (scene,camera)=>renderer.render(scene,camera);
  const size=new T.Vector2();
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:Math.min(4,renderer.capabilities.maxSamples)});
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const uniforms={frame:{value:target.texture},depth:{value:target.depthTexture},clip:{value:new T.Vector2()},
    texel:{value:new T.Vector2()},focal:{value:new T.Vector2()}};
  const shader=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 uv0;
    void main(){uv0=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D frame;
    uniform sampler2D depth;
    uniform vec2 clip, texel, focal;
    varying vec2 uv0;
    float eyeDepth(vec2 uv){
      float raw=texture2D(depth,uv).r;
      return clip.x*clip.y/(clip.y-raw*(clip.y-clip.x));
    }
    vec3 eye(vec2 uv,float z){return vec3((uv*2.-1.)*z/focal,-z);}
    void main(){
      float z=eyeDepth(uv0);
      vec3 color=texture2D(frame,uv0).rgb;
      if(z<100.){
        vec3 p=eye(uv0,z);
        vec3 n=cross(dFdx(p),dFdy(p));
        n=normalize(n+vec3(0.,0.,1e-8));
        if(dot(n,-p)<0.)n=-n;
        float blocked=0.;
        for(int i=0;i<16;i++){
          float fi=float(i);
          float radius=mix(.17,1.85,(fi+.5)/16.);
          float angle=fi*2.39996323;
          vec2 off=vec2(cos(angle),sin(angle))*focal*.5*radius/z;
          vec2 uv=clamp(uv0+off,texel,1.-texel);
          vec3 delta=eye(uv,eyeDepth(uv))-p;
          float distanceToSample=max(length(delta),.001);
          float face=max(0.,dot(n,delta)/distanceToSample-.075);
          float contact=1.-smoothstep(.14,2.1,distanceToSample);
          blocked+=face*contact*smoothstep(.012,.045,distanceToSample);
        }
        color*=1.-min(.31,blocked*.12)*(1.-smoothstep(48.,100.,z));
      }
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const triangle=new T.BufferGeometry();
  triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const quad=new T.Mesh(triangle,shader);
  quad.frustumCulled=false;
  const screen=new T.Scene();screen.add(quad);
  const ortho=new T.Camera();
  return (scene,camera,active)=>{
    if(!active){renderer.render(scene,camera);return;}
    renderer.getDrawingBufferSize(size);
    if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
    uniforms.clip.value.set(camera.near,camera.far);
    uniforms.texel.value.set(1/size.x,1/size.y);
    uniforms.focal.value.set(camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5]);
    renderer.setRenderTarget(target);
    try {renderer.render(scene,camera);} finally {renderer.setRenderTarget(null);}
    renderer.render(screen,ortho);
  };
}
