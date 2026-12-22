"""Layered print, drawn in scene coordinates. Sky is painted in the web scene."""
import random,math
import cairocffi as ca
from functools import lru_cache
from math import pi,cos,sin,sqrt
import numpy as np
from PIL import Image
from pathlib import Path
W,H,S=1200,760,2
random.seed(417); R=random.random; U=random.uniform; pick=random.choice
s=ca.ImageSurface(ca.FORMAT_ARGB32,W*S,H*S)
p=ca.Context(s); p.scale(S,S);p.set_line_join(ca.LINE_JOIN_ROUND);p.set_line_cap(ca.LINE_CAP_ROUND)
@lru_cache(None)
def rgb(c):
 return tuple(int(c[i:i+2],16)/255 for i in (0,2,4))
def color(c,o=1):
 p.set_source_rgba(*rgb(c),o)
def rect(x,y,w,h,c,o=1):
 p.rectangle(x,y,w,h);color(c,o);p.fill()
def dot(x,y,r,c,o=1):
 p.arc(x,y,r,0,pi*2);color(c,o);p.fill()
def line(pts,c,th=1,a=1):
 p.move_to(*pts[0])
 for pt in pts[1:]:p.line_to(*pt)
 p.set_line_width(th);color(c,a);p.stroke()
def poly(pts,c,a=1):
 p.move_to(*pts[0])
 for pt in pts[1:]:p.line_to(*pt)
 p.close_path();color(c,a);p.fill()
def beam(x,y,x2,y2,c,th=1,a=1):line([(x,y),(x2,y2)],c,th,a)
def box(x,y,w,h,fill,border,weight=1):
 rect(x,y,w,h,fill);p.rectangle(x,y,w,h);p.set_line_width(weight);color(border);p.stroke()
ink='163E34'; deep='0E3028'; sky='F7F3E7'; wall='F3E8CB'; sage='849783';light='ADC0A5';gold='B59254';mid='426859'
def hills():
 for i in range(128):
  x=U(30,1200); y=U(405,465); w=U(18,65);h=U(14,65)
  pts=[]
  for t in range(32):
   a=t/31*pi
   pts.append((x+w*cos(a),y-h*sin(a)*U(.85,1.12)))
  poly(pts+[ (x-w,518),(x+w,518)],pick([light,'799281','9aab94','66897c']),.78)
  for k in range(60):
   xx=U(-1,1)
   dot(x+xx*w,y-sqrt(1-xx**2)*h*U(.69,1.08),U(.6,2.5),mid,.6)
def tree(x,y,height,col=ink,shadow=deep,sun=sage,depth=4):
 ends=[]
 def twig(x,y,h,lev,drift):
  k=U(.37,.7); ux=x+h*(drift+U(-.18,.18)); uy=y-h*U(.7,.97)
  mx=(x+ux)*.5+U(-.09,.09)*h;my=y-h*k
  line([(x,y),(mx,my),(ux,uy)],shadow,max(.65,h*.09))
  line([(x-h*.023,y),(mx-h*.023,my),(ux,uy)],col,max(.43,h*.042))
  if lev>0:
   for side in [-1,0,1]:twig(ux,uy+R()*h*.18,h*U(.48,.68),lev-1,side*U(.27,1.27)+drift*.14)
  else:ends.append((ux,uy))
 twig(x,y,height*.49,depth,U(-.14,.14))
 for u,v in sorted(ends,key=lambda x:-x[1]):
  rad=height*U(.038,.118)
  pts=[]
  for j in range(23):
   t=2*pi*j/23;l=rad*U(.58,1.27);pts.append((u+l*cos(t)*1.32,v+l*sin(t)*.74))
  poly(pts,pick([shadow,col,col,col,sun]),U(.77,1))
  for i in range(64):
   t=U(0,pi*2);f=rad*U(.49,1.48);xx,yy=u+cos(t)*f*1.14,v+sin(t)*f*.66
   k=pick([sun,col,col]) if yy<v else pick([col,shadow,shadow])
   l=U(.4,1.5)+rad*.055
   poly([(xx-l*1.7,yy+l),(xx,yy-l*1.15),(xx+l,yy),(xx+l*1.6,yy-l),(xx+l,yy+l)],k,.86)
   if R()<.22: beam(xx,yy,xx+l*1.3,yy-1,pick([sky,light]),.7,.66)
def reflection():
 s.flush()
 # Lay down reflected strokes beneath the bank, shortening as the ink thins.
 k=ca.ImageSurface(ca.FORMAT_ARGB32,W*S,H*S)
 q=ca.Context(k);q.set_source_surface(s);q.paint();k.set_device_scale(S,S)
 for j in range(0,181):
  y=552+j; dy=503-j*1.64
  for i in range(22):
   x=U(65,1160);w=U(10,135);h=U(.55,2.7);dx=U(-4,4)*(1+j*.017)
   p.save();p.rectangle(x,y,w,h);p.clip();p.set_source_surface(k,dx,y-dy);p.paint_with_alpha((1-j/194)**.99*.5);p.restore()
 for i in range(850):
  x=U(66,1120);y=U(552,721)
  beam(x,y,x+U(4,94),y+U(-.4,.4),pick([ink,sage,mid,sky]),U(.4,1.8),U(.09,.56)*(721-y)/169)
def output(name):
 s.flush()
 b=np.frombuffer(s.get_data(),dtype=np.uint8).reshape(H*S,W*S,4)
 y,x=np.mgrid[:H*S,:W*S].astype('f')/S
 r=np.random.default_rng(117)
 def smooth(t):t=t.clip(0,1);return t*t*(3-2*t)
 fade=smooth((x-11+np.sin(y/31)*13)/186)*smooth((W-x+np.sin(y/12)*8+11)/108)*smooth((H-y)/145)
 a=b[:,:,3].astype('f')
 jitter=r.normal(size=a.shape)*4.8
 out=np.empty_like(b)
 for ch in range(3):
  out[:,:,ch]=(b[:,:,2-ch].astype('f')*255/np.maximum(1,a)+jitter).clip(0,255)
 out[:,:,3]=(a*fade*(1-(r.random(a.shape)<.016)*.61)).clip(0,255)
 im=Image.fromarray(out)
 if name=='lab':im=im.resize((1280,811),Image.Resampling.LANCZOS)
 im.save(f'src/art/{name}.webp',quality=84,method=5)
 if name:
  thumb=Image.new('RGB',im.size,'#f7f4eb');thumb.paste(im,mask=im.getchannel('A'));thumb.resize((W,H),Image.Resampling.LANCZOS).save(f'qa/{name}.png')
 p.save();p.set_operator(ca.OPERATOR_CLEAR);p.paint();p.restore()

# Architecture in drawing coordinates. No photograph is incorporated.
# Visual reference: SCUT Guangzhou International Campus, 校园风光
# 公共实验楼, 潋滟湖光, 长桥卧波, 校区晚霞. https://www2.scut.edu.cn/gzic/30322/list.htm
brick='B66143'; toast='E8AB79'; sienna='8e4b35'; wood='653b2d'
tile='4A6D61'; moss='70815b';metal='31564f'; glass='87a9a0'; glare='f9eac2'
def clip(pts):
 p.save();p.move_to(*pts[0])
 for a in pts[1:]:p.line_to(*a)
 p.close_path();p.clip()
def bricks(x,y,w,h,c=brick,shade=False):
 rect(x,y,w,h,c)
 for j in range(1,int(h/2.45)+1):
  v=y+j*2.45
  beam(x,v,x+w,v,pick([toast,wall,'fff9df']),U(.33,.59),U(.38,.77))
  if j%3==1:beam(x,v+.6,x+w,v+.6,wood,.33,.43)
  for k in range(int(w/8)):
   u=x+k*8+j%2*4;beam(u,v-2.22,u,v,pick([wall,toast]),.36,.5)
   if R()<.21:rect(u+.33,v-2.1,5.9,1.75,pick([sienna,wood,toast]),R()*.54)
 if shade:
  for j in range(0,int(w+h),3):
   beam(x+max(0,j-h),y+min(j,h),x+min(j,w),y+max(0,j-w),ink,.53,.5)
def panel(x,y,w,h,n=3,m=2,op=1):
 rect(x,y,w,h,deep,op)
 dx=w/n;dy=h/m
 for i in range(n):
  for j in range(m):
   rect(x+i*dx+.7,y+j*dy+.67,max(.48,dx-.94),max(.6,dy-.84),pick([glass,tile,'3e726a',light,'819e94','b1b89c'] if j<1 else [metal,metal,tile,mid,'5a7d6b','6c9083',gold]),op)
   if R()<.55:rect(x+i*dx+1,y+j*dy+1,dx*.23,dy-.9,glare,U(.36,.9))
 for i in range(1,n):beam(x+i*dx,y,x+i*dx,y+h,ink,.76)
 beam(x,y,x+w,y,ink,1.23)
 beam(x,y+h,x+w,y+h,wall,1.16)
 poly([(x,y),(x+w,y),(x+w,y+h*.077),(x,y+h*.4)],ink,.59)
def roof(x,y,w,h,ang=1):
 # Chinese green glazed tile, deep contemporary wide eave
 pts=[(x,y+h),(x+h*1.9*ang,y),(x+w-h*1.65,y),(x+w,y+h)]
 poly(pts,tile);line(pts+[pts[0]],ink,1.3)
 for i in range(1,int(w/2)):
  f=i*2/w; a=x+h*1.9*ang+(w-h*(1.9*ang+1.65))*f
  beam(a,y,x+i*2,y+h-.71,pick([sky,wall,light,sage]),U(.39,1.11),U(.54,.84))
 for i in range(1,int(h/2.4)):
  beam(x+h*1.9*ang*(1-i*2.4/h),y+i*2.4,x+w-1.65*(h-i*2.4),y+i*2.4,deep,.72,.55)
 beam(x+h*1.9*ang,y-1,x+w-1.65*h,y-.88,light,1.7)
 for i,(k,c) in enumerate([(0,deep),(1,wall),(2,ink),(3,light),(4,ink)]):rect(x+k,y+h+i,w-2*k,1.3,c)
def window(x,y,w,h,top=False):
 rect(x-.4,y-.78,w+1.46,h+1.8,wall)
 panel(x+.62,y+.31,w-1,h-1,2,3)
 rect(x+.4,y+.31,1.52,h-1,wood)
 if top:rect(x-1.4,y+4,w+3,1.38,wall);rect(x-1,y+5.6,w+2,.86,wood)
def arched(cx,y,r):
 def a(w,off=0):
  return [(cx-w*cos(i/60*pi),y+off-w*sin(i/60*pi))for i in range(61)]
 poly(a(r+1.2),wood);line(a(r+1.2),ink,1.32)
 poly(a(r-2),deep);line(a(r-1),toast,1)
 for i in range(17):
  theta=i/16*pi
  beam(cx-r*cos(theta),y-r*sin(theta),cx-(r+2)*cos(theta),y-(r+2)*sin(theta),wood,.5)
 poly(a(r*.66),ink);line(a(r*.69),sienna,1)
 poly(a(r*.49),sky)
 for j in range(14):
  x=U(-r*.49,r*.49);rect(cx+x,y-U(0,r*.39),1.55,r*.26,pick([sage,mid,moss,light]),.75)
 beam(cx-r,y,cx+r,y,deep,1.42)
def atrium(cx,base,scale=1):
 # Six recessed bays and a tall open screen above the tunnel.
 p.save();p.translate(cx,base);p.scale(scale,scale)
 bricks(-36,-104,72,104)
 rect(-36,-97,72,45,'6f4538')
 panel(-35,-103,70,51,12,4)
 panel(-32,-53,64,14,12,2)
 # Side walls set behind the open brick screen.
 for sign in [-1,1]:
  p.save();p.scale(sign,1);bricks(34,-118,12,118,sienna,True)
  poly([(32,-105),(38,-117),(38,0),(31,0)],wood,.86)
  p.restore()
 for i in range(7):
  x=(i-3)*10.25; y=-129+abs(i-3)*5.23
  rect(x-1.65,y,3.4,-y-38,brick)
  beam(x-1.53,y,x-1.53,-38,toast,.91);beam(x+1.65,y,x+1.65,-38,wood,1.17)
  for k in range(0,int(-y-38),3):beam(x-1.65,y+k,x+1.65,y+k,wall,.34,.85)
 line([(-31,-111),(0,-127),(31,-111)],sienna,4)
 line([(-32,-113),(0,-129),(32,-113)],toast,1.54)
 line([(-31,-109),(0,-125),(31,-109)],wood,1.08)
 beam(-33,-38,33,-38,wood,1.52)
 rect(-13,-38,26,2.7,deep);rect(-12,-38,24,1.43,wall)
 arched(0,0,21);rect(-1,-28,2,5,wood)
 p.restore()
def laboratory(cx,base):
 p.save();p.translate(cx,base)
 for sign in [-1,1]:
  p.save();p.scale(sign,1)
  bricks(44,-96,151,96,pick([brick,'A35C43']))
  panel(46,-105,150,19,25,3)
  panel(46,-85,31,32,6,3)
  bricks(62,-88,134,85)
  bricks(42,-66,48,65)
  for j in range(4):
   for i in range(10):
    x=47+i*14.7; y=-82+j*21
    if j==0 and i<2:continue
    if j==3:rect(x+1,-17,8.1,17,ink);rect(x+7,-17,1.6,17,toast);rect(x+2,-15,2.4,15,tile)
    else:window(x,y,9.7,17,j==0)
  roof(39,-117,171,10)
  rect(47,-102,148,3,ink,.59)
  p.restore()
 atrium(0,0)
 p.restore()
def endblock(x,base,mirror=False):
 p.save();p.translate(x,base);p.scale(-1 if mirror else 1,1)
 # Perforated red staircase drum marked D3 and actual diagonal landings.
 pts=[(106,-118),(160,-87),(160,0),(106,0)]
 clip(pts)
 bricks(105,-117,57,118,sienna,True)
 for i in range(6):
  x=115+i*7.5
  for j in range(4):window(x,-98+i*3.16+j*22,5,16-j*.63)
 for j in range(3):beam(108,-111+21*j,163,-83+17*j,wall,1.67)
 p.restore()
 line([(102,-125),(161,-93),(161,-90)],ink,3)
 panel(79,-120,36,119,7,6)
 bricks(0,-120,96,120)
 rect(93,-120,5,120,wood)
 panel(12,-134,83,14,16,3)
 roof(-6,-144,119,12)
 p.save();p.arc(42,-88,19.45,0,2*pi);p.clip()
 rect(21,-112,42,48,wood)
 for i in range(-20,46,18):
  a=-88+i
  poly([(15,a-11),(62,a+10),(62,a+16),(15,a-4)],mid if i==-20 else toast)
  if i==-2:line([(17,a+14),(65,a-10)],wall,6)
 p.restore()
 p.arc(42,-88,19.49,0,2*pi);p.set_line_width(1.54);color(wood);p.stroke()
 p.arc(42,-88,20.41,math.pi*.16,pi*.84);p.set_line_width(1.33);color(wall);p.stroke()
 p.save()
 if mirror:p.translate(25,0);p.scale(-1,1)
 p.select_font_face('DejaVu Sans',ca.FONT_SLANT_NORMAL,ca.FONT_WEIGHT_BOLD)
 p.set_font_size(11);color(wall);p.move_to(4,-104);p.show_text('D3')
 p.restore();p.restore()
def tower(cx,base,k=1):
 p.save();p.translate(cx,base);p.scale(k,k)
 bricks(-16,-167,32,167)
 bricks(-16,-167,8,167,sienna,True)
 beam(-8,-165,-8,0,wood,1.54)
 beam(15,-164,15,0,toast,1.49)
 for i in range(5):
  x=2;y=-147+i*30
  rect(x,y,2.7,10,wood);beam(x+2.03,y+1,x+2.03,y+10,wall,.8)
 rect(-17,-165,34,2,wood);rect(-15,-166,32,1,toast)
 poly([(-16,-165),(-16,-198),(0,-214),(15,-198),(15,-165)],brick)
 poly([(-16,-165),(-16,-198),(-9,-193),(-9,-165)],sienna)
 poly([(-17,-198),(-5,-218),(1,-219),(17,-198),(4,-207),(-9,-193)],tile)
 poly([(-17,-198),(-5,-218),(4,-207),(-9,-193)],'628075')
 line([(-17,-198),(-5,-218),(1,-219),(17,-198)],ink,1.13)
 line([(-9,-193),(4,-207),(16,-194)],wood,2.55)
 line([(-9,-195),(4,-209),(16,-196)],toast,1.08)
 beam(0,-216,0,-227,ink,.85)
 for x in [-14.8,-10.8,-6,1.6,9]:
  w=1.84 if x<-7 else 3.88;y=-203+abs(x-1.8)*.75
  rect(x,y,w,-y-171,ink)
  rect(x+w*.14,y+3,w*.25,-y-177,wall)
  beam(x-.66,y+2,x-.66,-170,toast,.67)
 rect(-2,-168,11,3,wood);beam(-3,-168,10,-168,wall,1.2)
 p.restore()


def hall(x,b):
 p.save();p.translate(x,b)
 bricks(-96,-41,192,41)
 bricks(38,-41,56,41,sienna,True)
 panel(-85,-55,158,16,24,3)
 roof(-118,-71,213,14,1.5)
 for i in range(11):
  u=-95+i*17
  if -18<u<24:continue
  window(u,-22,9,22)
 arched(5,0,16)
 p.restore()
def service(x,b):
 p.save();p.translate(x,b)
 bricks(146,-169,195,162,sienna,True)
 panel(179,-161,151,124,18,12)
 for i in range(18):rect(189+i*8,-167,2.8,122,toast)
 panel(13,-101,249,91,31,8)
 bricks(59,-119,201,28)
 panel(70,-111,161,13,26,2)
 bricks(87,-68,203,23)
 panel(96,-63,184,11,30,2)
 bricks(161,-29,138,29)
 panel(172,-25,120,21,12,2)
 pts=[(-24,-92),(60,-119),(60,-3),(-24,-2)]
 clip(pts);bricks(-25,-120,86,120,sienna,True)
 for i in range(9):panel(-19+i*8,-57-i*2,6,56+i*2,1,5)
 p.restore()
 for i in [91,45]:beam(64,-i,271,-i,glare,2)
 p.restore()
def closeBank(reflect=True):
 for i in range(940):
  x=U(40,1180);y=U(481,550);w=U(3,68)
  beam(x,y,x+w,min(y+U(-.9,.9),550),pick([mid,wall,sage,moss,ink]),U(.28,2.23),U(.4,.87))
 for i in range(6):
  y=538+i*1.9
  line([(x,y+2.6*math.sin(x/86+i*.12)) for x in range(35,1180,5)],ink,1.2,.85)
 for i in range(500):
  x=U(30,1170);y=U(503,541)
  beam(x,y,x+U(-2,4),y-U(2,13),pick([ink,tile,mid,light,glare]),U(.28,1),U(.38,.9))
 if reflect:reflection()
def lakefront():
 hills()
 p.save();p.translate(76,11);p.scale(.955,1.319)
 service(778,357)
 laboratory(429,357)
 endblock(105,357)
 endblock(755,357,True)
 tower(590,357)
 hall(689,357)
 p.restore()
 for x in [78,110,159,248,306,345,399,430,520,600,825,849,894,939,1023,1094,1133,1181]:
  tree(x,488,U(49,86),pick([moss,mid]),ink,pick([sage,'b49a4b',light]),3)
 for x in [150,196,331,353,471,556,610,782,985,1033,1093,1120]:
  tree(x,492,U(24,47),mid,deep,moss,2)
 tree(1074,485,136,mid,ink,moss,3);tree(1121,485,169,ink,deep,moss,4)
 tree(101,490,149,mid,ink,moss,4)
 poly([(455,481),(502,481),(595,534),(297,536)],wall,.83)
 for i in range(3):beam(211,479+i*2,948,479+i*2,wall,1)
 closeBank()
def courtyard():
 p.save();p.translate(632,78);p.scale(2.62,2.62);laboratory(0,176)
 p.restore()
 for i in range(1450):
  x=U(28,1150);y=U(537,683)
  beam(x,y,x+U(1,59),y+.38,pick([moss,mid,tile,sage,light]),U(.51,2.4),U(.21,.72)*(700-y)/163)
 for x in [145,236,307,360,484,796,871,921,1019,1114]:
  tree(x,543,U(44,88) if x not in [484,796] else 155,moss,mid,sage,3)
 poly([(580,541),(684,541),(814,699),(421,699)],wall,.82)
 for i in range(0,23):beam(579-i*5.8,541+i*6,685+i*4.95,541+i*6,sienna,.64,.67-i*.024)
def bridge():
 hills()
 p.save();p.translate(190,-29);p.scale(.945,1.18)
 service(497,432);laboratory(92,432);endblock(560,432,True)
 tower(371,432,1.38)
 hall(487,432)
 p.restore()
 for x in [66,130,200,222,259,346,428,501,582,628,716,763,826,959,1057,1112]:
  tree(x,488,U(75,126),pick([moss,mid,ink]),ink,sage,3)
 tree(192,480,207,ink,deep,moss,4)
 # Shallow bent wooden walkway, very dark overhanging roof on short green struts
 def height(x):return 492-19*min(1,(x-613)/354)+max(0,x-967)*.037
 poly([(615,480),(1160,464),(1160,566),(590,554)],sky)
 for i in [735,863,979,1103]:
  a=height(i);poly([(i,a),(i+29,a),(i+21,557),(i-3,557)],sage)
  poly([(i,a),(i+8,a),(i+6,557),(i-3,557)],ink)
  for j in range(0,49,3):beam(i+9,a+j,i+24,a+j,light,.65)
 for x in range(640,1200,38):
  y=height(x)
  rect(x,y-33,4,31,deep);beam(x+1,y-31,x+1,y,wall,1.21)
  line([(x-9,y-25),(x+1.7,y-8),(x+10,y-26)],toast,2)
  for j in range(12):rect(x+j*3.4,y-11,1.3,11,ink)
 for y,c,w in [(-39,ink,11),(-32,tile,6),(-28,deep,5),(-24,brick,3),(-21,glare,1.2),(-13,ink,2),(-11,toast,1),(3,deep,9),(-1,wall,1.7),(6,sienna,1.6)]:
  line([(x,height(x)+y) for x in range(614,1205,13)],c,w)
 for i in range(0,560,4):
  x=616+i;beam(x,height(x)-42,x+3,height(x)-33,sage,.81,.8)
 closeBank()
def clouds():
 for t in range(84):
  x=U(24,1180);y=U(137,385);w=U(23,157)
  for j in range(3):beam(x+U(-24,25),y+j*2.2,x+U(.5,1)*w,y+j*2.2+U(-.1,.4),pick([gold,glare,wall,sage]),U(.32,1.31),U(.3,.75))
 for i,c in enumerate(['d5b276','708e7e','7b8c79']):
  for j in range(34):
   u=U(28,1180);y=U(360,422);w=U(50,150)
   for t in range(25):beam(u,y+t,u+w,y+t+.21,c,.64,(1-abs(t/25-.5)*2)*.28)
if __name__=='__main__':
 lakefront();output('academy')
 courtyard();output('lab')
 bridge();output('bridge')
 clouds();output('ridge')
