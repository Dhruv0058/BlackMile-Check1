import * as T from '/three.js';

import {EffectComposer} from '/sandbox/fx/postprocessing/EffectComposer.js';
import {RenderPass} from '/sandbox/fx/postprocessing/RenderPass.js';
import {UnrealBloomPass} from '/sandbox/fx/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from '/sandbox/fx/postprocessing/ShaderPass.js';
import {OutputPass} from '/sandbox/fx/postprocessing/OutputPass.js';

// Composite from scene depth so fog and flashlight scattering stop at opaque geometry.
export function createRenderEffects(renderer,scene,camera,world) {
  const target=new T.WebGLRenderTarget(1,1,{
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
  });
  const empty=new T.Texture();
  const uniforms={
    image:{value:target.texture},sceneDepth:{value:target.depthTexture},resolution:{value:new T.Vector2(1,1)},
    viewToWorld:{value:camera.matrixWorld},invProjection:{value:camera.projectionMatrixInverse},
    time:{value:0},night:{value:0},zone:{value:new T.Vector3(0,0,-1)},
    shade:{value:new T.Color('#252031')},lampColour:{value:new T.Color()},
    lamp:{value:0},ao:{value:1},lampOrigin:{value:new T.Vector3()},lampDirection:{value:new T.Vector3()},
    lampDepth:{value:empty},lampView:{value:new T.Matrix4()},hasLampShadow:{value:0},
    sunDepth:{value:empty},sunView:{value:new T.Matrix4()},
    sunDirection:{value:world.sunDirection},sunStrength:{value:0}
  };
  const material=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D image,sceneDepth,lampDepth,sunDepth;
      uniform vec2 resolution;
      uniform mat4 viewToWorld,invProjection,lampView,sunView;
      uniform vec3 zone,shade,lampColour,lampOrigin,lampDirection,sunDirection;
      uniform float time,night,lamp,ao,hasLampShadow,sunStrength;
      varying vec2 tex;
      #include <packing>
      float hash(vec2 p){return fract(sin(dot(p,vec2(27.619,91.141)))*43758.5453);}
      float fogNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      vec3 viewAt(vec2 p,float d) {
        vec4 v=invProjection*vec4(p*2.-1.,d*2.-1.,1.);
        return v.xyz/v.w;
      }
      float shadow(vec3 world) {
        if(hasLampShadow<.5)return 1.;
        vec4 p=lampView*vec4(world,1.);p.xyz/=p.w;
        float edge=min(min(p.x,1.-p.x),min(p.y,1.-p.y));
        if(p.z>1.||edge<=0.)return 1.;
        float visible=smoothstep(p.z-.0013,p.z+.0008,unpackRGBAToDepth(texture2D(lampDepth,p.xy)));
        return mix(1.,visible,smoothstep(0.,.14,edge));
      }
      void main() {
        vec3 color=texture2D(image,tex).rgb;
        float depth=texture2D(sceneDepth,tex).r;
        vec3 view=viewAt(tex,depth);
        float distanceToSurface=length(view);
        if(depth<.99997&&ao>.1) {
          float obscured=0.,sampling=clamp(26./max(1.,-view.z),1.2,14.);
          for(int i=0;i<8;i++) {
            float n=float(i),a=n*2.399+hash(gl_FragCoord.xy)*1.82;
            vec2 uv=clamp(tex+vec2(cos(a),sin(a))*(3.+n*.73)*sampling/resolution,vec2(.001),vec2(.999));
            float other=-viewAt(uv,texture2D(sceneDepth,uv).r).z;
            float delta=-view.z-other;
            obscured+=smoothstep(.12,.50,delta)*(1.-smoothstep(.9,3.7,delta));
          }
          color*=1.-min(.43,obscured*.085*ao);
        }
        if(lamp>.01||zone.z>=0.||sunStrength>.01) {
          float lengthToCover=min(distanceToSurface,zone.z>=0.?132.:sunStrength>.01?82.:49.);
          vec3 origin=viewToWorld[3].xyz,ray=normalize(mat3(viewToWorld)*view);
          float toxic=0.,lit=0.,sunlit=0.,stepLength=lengthToCover/9.;
          float jitter=.28+hash(gl_FragCoord.xy)*.41;
          for(int i=0;i<9;i++) {
            vec3 world=origin+ray*((float(i)+jitter)*stepLength);
            float cloud=fogNoise(world.xz*.054+vec2(time*.075,-time*.056)+world.y*.035);
            if(zone.z>=0.) {
              float over=length(world.xz-zone.xy)-zone.z;
              float wall=smoothstep(-6.,18.,over+(cloud-.5)*18.);
              toxic+=wall*(.33+cloud*.90)*stepLength;
            }
            if(lamp>.01) {
              vec3 v=world-lampOrigin;
              float range=length(v),beam=smoothstep(.966,.994,dot(normalize(v+vec3(.0001)),lampDirection));
              float halo=smoothstep(.938,.979,dot(normalize(v+vec3(.0001)),lampDirection));
              lit+=(beam*.85+halo*.15)*exp(-range*.075)*shadow(world)*stepLength*(.33+cloud*.5)*smoothstep(.25,2.2,range);
            }
            if(sunStrength>.01) {
              vec3 sp=(sunView*vec4(world,1.)).xyz;
              if(all(greaterThan(sp,vec3(0.)))&&all(lessThan(sp,vec3(1.)))) {
                float open=step(sp.z-.0017,unpackRGBAToDepth(texture2D(sunDepth,sp.xy)));
                sunlit+=open*stepLength*(.42+cloud*.58);
              }
            }
          }
          color=mix(color,shade,1.-exp(-toxic*.042));
          color+=lampColour*lit*lamp*(.009+night*.017);
          float forward=pow(max(0.,dot(ray,sunDirection)),5.);
          color+=vec3(1.,.63,.25)*sunStrength*sunlit*(.0002+.0028*forward);
        }
        gl_FragColor=vec4(color,1.);

      }
    `
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);quad.frustumCulled=false;
  const screen=new T.Scene();screen.add(quad);
  const ortho=new T.Camera(),drawing=new T.Vector2();
  const composer=new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.addPass(new RenderPass(screen,ortho));
  const glow=new UnrealBloomPass(new T.Vector2(1,1),.21,.38,1.05);
  composer.addPass(glow);
  const film=new ShaderPass({
    uniforms:{tDiffuse:{value:null},time:{value:0},damage:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform sampler2D tDiffuse;uniform float time,damage;varying vec2 v;
    void main(){vec2 edge=v-.5;vec3 c=texture2D(tDiffuse,v).rgb;
      c.r=mix(c.r,texture2D(tDiffuse,v+edge*.004*damage).r,damage);
      float grain=fract(sin(dot(gl_FragCoord.xy+mod(time,61.),vec2(12.98,78.23)))*43758.);
      gl_FragColor=vec4(max(vec3(0.),c*(1.-.34*dot(edge,edge))+(grain-.5)*.008),1.);}`
  });
  composer.addPass(film);composer.addPass(new OutputPass());
  return function render(quality,s,local,now,spot) {
    if(quality==='balanced') {renderer.render(scene,camera);return;}
    renderer.getDrawingBufferSize(drawing);
    if(target.width!==drawing.x||target.height!==drawing.y) {target.setSize(drawing.x,drawing.y);composer.setSize(drawing.x,drawing.y);}
    uniforms.resolution.value.copy(drawing);
    uniforms.ao.value=quality==='ultra'?1:.58;
    uniforms.time.value=now*.001;uniforms.night.value=s?.night??0;
    const zone=s?.zone;
    uniforms.zone.value.set(zone?.x??0,zone?.z??0,zone?.radius??-1);
    uniforms.lamp.value=spot?(local.beam===1?1:local.beam===2?.46:0):0;
    if(spot) {
      uniforms.lampOrigin.value.copy(spot.position);
      uniforms.lampDirection.value.copy(spot.target.position).sub(spot.position).normalize();
    }
    uniforms.lampColour.value.set(local.beam===2?0xcc1718:0xffeed4);
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    const shadow=spot?.castShadow?spot.shadow:null;
    uniforms.hasLampShadow.value=shadow?.map?1:0;
    uniforms.lampDepth.value=shadow?.map?.texture??empty;
    if(shadow) uniforms.lampView.value.copy(shadow.matrix);
    const sunShadow=world.sun.castShadow?world.sun.shadow:null;
    uniforms.sunDepth.value=sunShadow?.map?.texture??empty;
    uniforms.sunStrength.value=sunShadow?.map?(1-uniforms.night.value)*(quality==='ultra'?1:.56):0;
    if(sunShadow) uniforms.sunView.value.copy(sunShadow.matrix);
    film.uniforms.time.value=now*.001;
    film.uniforms.damage.value=Math.min(1,Math.max(s?.self?.outside?.65:0,(s?.self?.hit??0)*2));
    composer.render();
  };
}



