import { dialPose } from './dial-pose.js';
import * as T from '../vendor/three/three.module.min.js';

export function createDialFinish(surface, redraw) {
 const canvas = document.createElement('canvas');
 const gl = canvas.getContext('webgl2',{alpha:false,antialias:true}) ||
   canvas.getContext('webgl',{alpha:false,antialias:true});
 if (!gl || (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) && !gl.getExtension('OES_standard_derivatives')) return null;
 const render = new T.WebGLRenderer({canvas,context:gl,antialias:true});
 render.outputColorSpace = T.SRGBColorSpace;
 const scene = new T.Scene();
 const camera = new T.OrthographicCamera(-2,2,1,-1,.01,60);
 const main = new T.Group();
 scene.add(main);
 const clamp = x=>Math.max(0,Math.min(1,x));
 const s = (a,b,x)=>{const n=clamp((x-a)/(b-a));return n*n*(3-2*n);};
// Store facet coverage in a mipmapped tile. At a grazing angle many little facets
// share a pixel; filtering their coverage preserves the finish on the curved ends.
function facetTexture(){
 const size=96, pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++) for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size;
  const dx=2*((u+v)%1)-1,dy=2*((u-v+1)%1)-1;
  const ax=Math.abs(dx),ay=Math.abs(dy), weights=[0,0,0,0];
  const mix=clamp(.5+(ax-ay)*6),edge=.48+.52*s(.00,.22,1-Math.max(ax,ay));
  weights[dx>0?0:1]=mix*edge;weights[dy>0?2:3]=(1-mix)*edge;
  for(let k=0;k<4;k++)pixels[(y*size+x)*4+k]=Math.round(weights[k]*255);
 }
 const tex=new T.DataTexture(pixels,size,size);tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.anisotropy=Math.min(8,render.capabilities.getMaxAnisotropy());tex.needsUpdate=true;return tex;
}
const steelFacet=facetTexture();
// Analytic strip lights on a turned surface. No environment capture is
// needed at startup. Work in display space, as for the deck and face below.
function brushedSteel(kind, base) {
 const uniforms = {kind:{value:kind},base:{value:new T.Color(...base)},
   facet:{value:steelFacet},accent:{value:0}};
 return new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:`
 varying vec3 p,n,world;
 void main(){
   p=position;world=(modelMatrix*vec4(position,1.)).xyz;
   n=normalize(mat3(modelMatrix)*normal);
   gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,fragmentShader:`
 precision highp float;
 uniform float kind,accent;
 uniform vec3 base;
 uniform sampler2D facet;
 varying vec3 p,n,world;
 float strip(float x,float w){return exp(-x*x/(w*w));}
 float steel(vec3 normal, vec3 v) {
   vec3 r=reflect(-v,normal);
   float panel=strip(r.x-.26,.52)*strip(r.y-.35,.62)*smoothstep(-.1,.7,r.z);
   float softbox=strip(r.x+.80,.26)*strip(r.y-.20,.8);
   return .035+.52*panel+.33*softbox+.05*max(r.y,0.);
 }
 void main(){
   vec3 N=normalize(n);if(!gl_FrontFacing)N=-N;
   vec3 V=normalize(cameraPosition-world), R=reflect(-V,N);
   float ang=atan(p.z,p.x);
   float key=strip(R.x+.74,.30)+.45*strip(R.x-.65,.51);
   float slit=strip(R.x+.9,.048)+.5*strip(R.x-.92,.035);
   float side=1.-abs(N.y);
   // Narrow reflected strips trace a turning ring even on its flat shoulder.
   float angular=strip(sin(ang-.46),.24)+.43*strip(cos(ang+.4),.32);
   float polish=(.05+.23*key+.18*slit)*side+max(0.,N.y)*(.074+.52*angular);
   vec3 col=base+vec3(.94,.91,1.)*polish*kind;
   col*=.63+.37*smoothstep(-.2,.24,world.y);
   col+=vec3(.115,.035,.045)*accent*side*smoothstep(.1,.94,N.x);
   if(kind==2.){
     vec3 tangent=vec3(-sin(ang),0.,cos(ang)),vertical=vec3(0,1,0);
     vec4 cover=texture2D(facet,vec2(ang*166./6.2831853,p.y*27.));
     vec3 a=(tangent+vertical)*.47,b=(tangent-vertical)*.47;
     vec4 lights=vec4(steel(normalize(N+a),V),steel(normalize(N-a),V),
       steel(normalize(N+b),V),steel(normalize(N-b),V));
     float edge=smoothstep(.0,.053,p.y)*(1.-smoothstep(.207,.25,p.y));
     float strength=mix(1.1,1.75,accent)*(.85+.30*key)*(.57+.43*edge);
     col=base+vec3(.94,.92,.99)*dot(cover,lights)*strength;
     col+=vec3(.095,.033,.05)*smoothstep(-.35,.95,N.x)*accent;
     if(abs(N.y)>.75)col=base+.48*polish;
   }
   gl_FragColor=vec4(col,1.);
 }`});
}
const black = brushedSteel(.14,[.028,.021,.039]);
const edge = brushedSteel(.48,[.044,.031,.053]);
const metal = brushedSteel(1.18,[.088,.075,.092]);
const knurl = brushedSteel(2,[.041,.027,.046]);
function group(parent=main){const g=new T.Group();parent.add(g);return g;}
function mesh(parent,geo,mat){const o=new T.Mesh(geo,mat);parent.add(o);return o;}
function profile(parent,points,mat){return mesh(parent,new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),192),mat);}
function disk(parent,r,h,y,mat){let o=mesh(parent,new T.CylinderGeometry(r,r,h,128),mat);o.position.y=y;return o;}
function ring(parent,inner,outer,h,mat){return profile(parent,[[inner,0],[outer-.014,0],[outer,.014],[outer,h-.012],[outer-.011,h],[inner,h],[inner,0]],mat);}
const bottom=group(),mid=group(),head=group(),spindle=group();
ring(bottom,.802,.972,.245,edge);const bottomSeam=ring(bottom,.953,.977,.012,black);bottomSeam.position.y=.107;
// Closed shoulders carry the cap when the two machined seams open.
disk(bottom,.81,.067,.052,black);
ring(bottom,.758,.804,.136,black).position.y=.087;
ring(bottom,.78,.802,.016,metal).position.y=.229;
ring(bottom,.39,.59,.038,metal).position.y=.095;
ring(bottom,.515,.60,.052,black).position.y=.124;
ring(mid,.811,.983,.25,knurl);
ring(mid,.954,.983,.015,edge).position.y=.246;
ring(mid,.485,.82,.153,black).position.y=.014;
ring(mid,.784,.823,.085,edge).position.y=.156;
ring(mid,.52,.66,.029,metal).position.y=.161;
ring(mid,.783,.81,.019,metal).position.y=.237;
const piston=disk(main,.326,1,0,edge);
disk(spindle,.65,.12,.03,black);
ring(spindle,.52,.64,.016,metal).position.y=.077;
const tooth=new T.InstancedMesh(new T.BoxGeometry(.026,.091,.057),metal,64);spindle.add(tooth);
for(let i=0;i<64;i++){let a=i/64*Math.PI*2;const obj=new T.Object3D();obj.position.set(.66*Math.sin(a),.035,.66*Math.cos(a));obj.rotation.y=a;obj.updateMatrix();tooth.setMatrixAt(i,obj.matrix);}
// A stepped skirt nests inside the knurled sleeve at rest and slides out on lift.
ring(head,.40,.593,.036,metal).position.y=-.291;
disk(head,.577,.06,-.239,black);
profile(head,[[.63,-.285],[.826,-.285],[.84,-.269],[.84,-.18],
 [.88,-.162],[.881,-.08],[.92,-.055],[.92,-.045],[.63,-.045]],edge);
profile(head,[[.01,-.095],[.61,-.09],[.69,-.052],[.87,-.050],[.959,-.042],[.967,-.022],[.968,-.006],[.961,.004]],edge);
// The lettering shares the metal surface, so the reflection can refract its
// glyphs during the impulse and settle back to a sharp numeric readout.
function engraving() {
 const canvas = document.createElement('canvas');
 canvas.width = canvas.height = 512;
 const ctx = canvas.getContext('2d');
 const map = new T.CanvasTexture(canvas);
 map.anisotropy = Math.min(4,render.capabilities.getMaxAnisotropy());
 let key;
 return {map, paint(reading) {
   const next = reading.value + '/' + reading.legend;
   if (key === next) return;
   key = next;
   ctx.clearRect(0,0,512,512);
   ctx.fillStyle = 'white';
   ctx.textAlign = 'center';
   ctx.font = reading.value === '搜索' ? '600 96px "Microsoft YaHei", sans-serif' : '550 94px monospace';
   ctx.fillText(reading.value,256,272,360);
   ctx.font = '600 24px sans-serif';
   ctx.fillText(reading.legend,256,320,390);
   map.needsUpdate = true;
 }};
}
const onInk = engraving(), volumeInk = engraving();
const capUniforms={gauge:{value:-1},time:{value:0},amp:{value:0},smoke:{value:0},transition:{value:0},tap:{value:new T.Vector2()},onInk:{value:onInk.map},volInk:{value:volumeInk.map}};
const capMat=new T.ShaderMaterial({uniforms:capUniforms,extensions:{derivatives:true},vertexShader:`
 uniform float time,amp;uniform vec2 tap; varying vec2 pos;
 void main(){pos=position.xz;vec3 q=position;float r=length(pos-tap);
 float envelope=exp(-((r-.35-time*.21)/.55)*((r-.35-time*.21)/.55))*(1.-smoothstep(.82,.962,length(pos)));
 q.y+=.022*(1.-dot(pos,pos))+.029*amp*envelope*sin(13.8*r-7.8*time);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}`,fragmentShader:`
 precision highp float;uniform float time,amp,smoke,transition,gauge;uniform vec2 tap;
 uniform sampler2D onInk,volInk;varying vec2 pos;
 float bell(float v,float w){return exp(-v*v/(w*w));}
 void main(){vec2 d=pos-tap;float r=length(d),rad=length(pos);vec2 dir=d/max(r,.003);
 float opening=.393-.104*pos.x-.085*pos.y+.19*bell(pos.y+.57+.24*pos.x,.29);
 opening-=.098*bell(rad,.43);
 float smoked=.114+.053*bell(pos.x+.12,.85)-.057*pos.y-.025*pos.x+.063*bell(rad,.37);
 float shade=mix(opening,smoked,smoke)-.022*smoothstep(.92,.964,rad);
 float rim=bell(rad-.947,.010)*(.025+.12*max(0.,dot(normalize(pos+.00001),vec2(-.42,-.91))));
 float brush=.046*bell(pos.y+.44+.28*pos.x,.25)*(1.-.7*smoke);
 vec3 col=vec3(shade+.005,shade-.003,shade+.014)+vec3(rim+brush);
 // Cut a fine, directional reflection into the lacquer. Fade machining
 // lines at grazing angles so they do not alias on a phone screen.
 float azimuth=atan(pos.y,pos.x);
 float glint=pow(abs(cos(azimuth+.71)),16.)*smoothstep(.16,.9,rad);
 float tool=.5+.5*sin(390.*rad);
 col+=vec3(.93,.94,1.)*(.041*glint+.012*tool*(1.-smoothstep(.005,.013,fwidth(rad))));
 col-=.108*smoke*smoothstep(.76,.963,rad);
 float travel=.16+.40*time;
 float envelope=bell(r-travel,.47)*(1.-smoothstep(.79,.965,rad));
 float phase=13.8*r-7.8*time;
 float slope=amp*envelope*cos(phase);
 float direction=dot(dir,normalize(vec2(-.24,-.97)));
 float directional=.38+.62*max(0.,direction);
 float crest=pow(max(0.,slope),1.8),trough=pow(max(0.,-slope),1.35);
 col+=vec3(.71,.70,.75)*crest*directional;
 float returning=pow(max(0.,-slope),2.)*max(0.,-direction);
 col+=vec3(.46,.45,.49)*returning;
 col-=vec3(.17,.17,.18)*trough*(1.-.75*max(0.,-direction));
 col*=1.-.32*amp*envelope*(1.-crest);
 vec2 uv=vec2(.5+pos.x/1.924,.5-pos.y/1.924);
 uv+=vec2(dir.x,-dir.y)*slope*.030;
 float angle=-.14*amp*sin(time*5.);mat2 rot=mat2(cos(angle),-sin(angle),sin(angle),cos(angle));
 uv=.5+rot*(uv-.5);
 // The etched scale has 24 intervals across 270 degrees. Its hand
 // points to the fraction of the searchable corpus returned by the API.
 float theta=atan(pos.x,-pos.y);
 float sector=theta/4.712389+.5;
 float notch=abs(fract(sector*24.+.5)-.5);
 float longTick=step(abs(fract(sector*6.+.5)-.5),.05);
 float aa=max(.005,fwidth(rad));
 float marks=(1.-smoothstep(.024,.085,notch))*step(abs(theta),2.38)
    *smoothstep(.754-aa-longTick*.05,.754+aa-longTick*.05,rad)
    *(1.-smoothstep(.822-aa,.822+aa,rad));
 float inscribed=smoke*(1.-amp);
 col+=vec3(.82,.83,.91)*inscribed*marks*(.28+.28*longTick);
 float sweep=(sector-gauge)*4.712389;
 float hand=bell(sweep,.020)*smoothstep(.61,.64,rad)*(1.-smoothstep(.821,.844,rad));
 float indicator=bell(sweep,.085)*bell(rad-.74,.13);
 if(gauge>=0.) col+=vec3(1.,.83,.72)*(hand+.28*indicator)*inscribed;
 float glimmer=bell(rad-.71,.013)*bell(theta-.21,.30);
 col+=vec3(.58)*glimmer*(1.-inscribed);
 float oldWeight=1.-smoothstep(.0,.51,transition), newWeight=smoothstep(.45,1.,transition);
 float ink=texture2D(onInk,uv).a*oldWeight+texture2D(volInk,uv).a*newWeight;
 vec2 bevel=vec2(.0025,-.004);
 float lip=texture2D(onInk,uv-bevel).a*oldWeight+texture2D(volInk,uv-bevel).a*newWeight;
 col*=1.-.48*max(0.,lip-ink);
 float halo=smoke*.036*bell(rad,.32)+.003*(fract(sin(dot(gl_FragCoord.xy,vec2(17.13,3.71)))*18362.5)-.5);
 col=mix(col+halo,vec3(.98,.966,.984),ink*(1.-.44*abs(slope)));
 gl_FragColor=vec4(col,1.);}`});
// Dense concentric mesh permits the wave to move the actual surface as well as its reflection.
const capGeo=new T.RingGeometry(.0001,.962,180,56);capGeo.rotateX(-Math.PI/2);
const lid=mesh(head,capGeo,capMat);lid.position.y=.006;
const Gmat=new T.ShaderMaterial({uniforms:{glow:{value:0},close:{value:0},travel:{value:0}},vertexShader:`varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,fragmentShader:`
varying vec3 w;uniform float glow,close,travel;float band(float x,float d){return exp(-x*x/(d*d));}
void main(){vec2 p=w.xz;float r=length(p);float a=atan(p.y,p.x);
 vec3 c=mix(vec3(.27,.263,.29),vec3(.138,.127,.155),smoothstep(-2.,3.,p.y+.34*p.x));
 c+=.018*exp(-dot(p+vec2(.9,1.),p+vec2(.9,1.))*.2);
 float edge=p.y+6.48-.51*p.x;c+=.042*exp(-abs(edge)*.9)*(1.-close);
 vec2 shadowUV=(p-vec2(-.24-.13*travel,.18+.11*travel))/vec2(1.04+.12*travel,.82);
 float penumbra=1.-smoothstep(.63,1.56+.19*travel,length(shadowUV));
 c*=1.-(.40+.13*travel)*penumbra;
 float contact=exp(-dot(p-vec2(.08,.18),p-vec2(.08,.18))*2.75);
 c*=1.-mix(.58,.91,close)*contact;c*=1.-.78*exp(-((r-.976)/.018)*((r-.976)/.018));c-=.038*exp(-dot((p-vec2(.13,.60))*vec2(1.,.69),(p-vec2(.13,.60))*vec2(1.,.69))*1.8);
 float track=1.335;float gap=mod(a+6.283+.65-close*2.15,6.283);float visible=1.-smoothstep(.06,.10,gap)*(1.-smoothstep(1.30,1.34,gap));
 float ring=band(r-track,.009)*visible;c*=1.-ring*.86;c+=.057*band(r-track-.012,.004)*visible;
 float src=clamp((a-.16)/2.70,0.,1.);float led=smoothstep(-.09,.06,a-.16)*(1.-smoothstep(2.71,2.84,a))*smoothstep(src,src+.065,glow);
 c+=led*(vec3(1.15,.87,.62)*band(r-track,.007)+vec3(.53,.10,.11)*band(r-track,.022)+vec3(.21,.026,.049)*band(r-track,.13)+vec3(.071,.015,.009)*band(r-track,.39));
 float leading=band(src-glow,.055)*smoothstep(.0,.08,glow)*step(.16,a)*step(a,2.84);
 c+=leading*vec3(.87,.53,.26)*band(r-track,.065);
 float seam=p.y+2.33-.105*p.x*p.x-.1*p.x+.13*smoothstep(.95,1.15,p.x);c-=.087*band(seam,.012)+.037*band(seam+.17,.012)*(1.-smoothstep(-.1,1.,p.x));
 gl_FragColor=vec4(c,1.);}`});
const floor=mesh(scene,new T.PlaneGeometry(100,100),Gmat);floor.rotation.x=-Math.PI/2;

canvas.className='dial-finish';
surface.append(canvas);
canvas.addEventListener('webglcontextlost',event=>{ event.preventDefault(); surface.classList.remove('has-finish'); redraw(); });
canvas.addEventListener('webglcontextrestored',redraw);
new ResizeObserver(redraw).observe(surface);
let previousWidth=0, previousHeight=0;
return (t, contact, before, after, reveal, retracting, load=0) => {
 const width=surface.clientWidth, height=surface.clientHeight;
 if (!width || !height || gl.isContextLost()) return;
 if (previousWidth!==width || previousHeight!==height) {
   render.setPixelRatio(Math.min(1.5,devicePixelRatio));
   render.setSize(width,height,false);
   previousWidth=width; previousHeight=height;
 }
 // Film time is measured against material ②: separate, seat, dolly in, then light.
 const { spread, sleeve, sink, zoom, lift, headY, half, altitude, aim, rotation } = dialPose(t);
 const base=.025-.38*sink+.38*lift;
 bottom.position.y=base;
 mid.position.y=base+.265+.393*sleeve-.415*sink+.32*lift;
 spindle.position.y=mid.position.y-.055-.106*sleeve;
 const bottomOfPiston=base+.11, topOfPiston=headY-.047-.065*load;
 piston.position.y=(topOfPiston+bottomOfPiston)/2;
 piston.scale.y=topOfPiston-bottomOfPiston;
 head.position.y=headY-.065*load;
 head.rotation.y=rotation;
 const force = .061*load+.033*(1.-s(.91,1.37,t))*s(.78,.91,t);
 head.rotation.z=-contact[0]*force;
 head.rotation.x=contact[1]*force;
 camera.left=-half; camera.right=half;
 camera.top=half*height/width;camera.bottom=-camera.top;
 camera.position.set(0,aim+12*Math.sin(altitude),12*Math.cos(altitude));
 camera.lookAt(0,aim,0);camera.updateProjectionMatrix();
 Gmat.uniforms.glow.value=s(7.67,8.98,t)*1.08;
 Gmat.uniforms.close.value=sink;
 Gmat.uniforms.travel.value=spread+.52*(1.-sink+lift);
 for (const m of [metal,black,edge,knurl]) m.uniforms.accent.value=lift;
 const target = after.fraction;
 capUniforms.gauge.value=target == null || reveal < .5 ? -1 : target*s(.5,1,reveal);
 capUniforms.smoke.value=sink;
 capUniforms.time.value=Math.max(0,t-7.49);
 capUniforms.amp.value=retracting ? 0 : s(7.49,7.91,t)*(1.-s(8.43,9.12,t));
 capUniforms.tap.value.set(contact[0],contact[1]);
 capUniforms.transition.value=reveal;
 onInk.paint(before);volumeInk.paint(after);
 render.render(scene,camera);
 surface.classList.add('has-finish');
};
}
