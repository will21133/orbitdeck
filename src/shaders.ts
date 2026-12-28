// Everything that is drawn by the graphics chip. Positions come in pixels of the page.
const HASH = 'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}';
const NOISE = `${HASH}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const NOISE3 = 'float h3(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}float f3(vec3 p){return .53*n3(p)+.27*n3(p*2.1+3.)+.13*n3(p*4.3+7.)+.07*n3(p*8.7+1.);}';
const TO = 'gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,0.,1.);';

/** A rectangle: middle and half sizes, turned by `dir` */
export const RECT = `attribute vec2 p;varying vec2 v;uniform vec2 res;uniform vec4 box;uniform vec2 dir;void main(){v=p;vec2 a=p*box.zw;vec2 q=box.xy+vec2(a.x*dir.x-a.y*dir.y,a.x*dir.y+a.y*dir.x);${TO}}`;
/** Triangles with a colour at each corner; soft at the edges of ribbons */
export const FLAT = [`attribute vec2 p;attribute vec4 c;attribute vec2 e;varying vec4 k;varying vec2 g;uniform vec2 res;void main(){k=c;g=e;vec2 q=p;${TO}}`,
  'precision highp float;varying vec4 k;varying vec2 g;void main(){float a=k.a*clamp((1.-abs(g.x))*g.y+.5,0.,1.);gl_FragColor=vec4(k.rgb*a,a);}'];
export const DOTS = [`attribute vec3 p;attribute vec4 c;varying vec4 k;uniform vec2 res;void main(){k=c;vec2 q=p.xy;gl_PointSize=p.z;${TO}}`,
  'precision mediump float;varying vec4 k;void main(){float d=length(gl_PointCoord-.5)*2.;float a=k.a*(smoothstep(1.,.15,d)*.75+smoothstep(.5,.2,d)*.5);gl_FragColor=vec4(k.rgb*a,min(a,1.));}'];
export const TEXT = [`attribute vec2 p;attribute vec3 u;varying vec3 t;uniform vec2 res;void main(){t=u;vec2 q=p;${TO}}`,
  'precision mediump float;varying vec3 t;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,t.xy)*t.z;}'];
/** A whole orbit without any work for the processor: `p` is the place along it and the side of the line */
export const ORBIT = [`attribute vec2 p;varying float a;varying float e;uniform vec2 res,at;uniform vec4 o;uniform vec2 turn;uniform float show,on,thick;varying float w;
vec2 pos(float g){vec2 r=vec2(cos(g)*o.x,sin(g)*o.x*o.y);return at+vec2(r.x*turn.x-r.y*turn.y,r.x*turn.y+r.y*turn.x);}
void main(){float f=min(p.x,show);float g=o.z-f*6.2831853;vec2 c=pos(g),d=normalize(pos(g-.004)-c);float near=.55+.45*sin(g);
w=(thick*(.7+.6*near)+1.6*exp(-f*13.))*.5+.5;e=p.y;vec2 q=c+vec2(-d.y,d.x)*p.y*w/o.w;a=(.085+on*.4+.62*exp(-f*8.))*(.45+.55*near)*min(1.,show*1.2)*step(p.x,show);${TO}}`,
  'precision highp float;varying float a,e,w;uniform vec3 c;void main(){float k=a*clamp((1.-abs(e))*w+.0,0.,1.);gl_FragColor=vec4(c*k,k);}'];

export const STAR = `precision highp float;varying vec2 v;uniform float t,load,born;uniform vec3 c0,c1,c2;${NOISE}
void main(){float len=max(length(v),1e-4);vec2 dir=v/len;
 float edge=1.+.045*(.25+load)*(fb(dir*3.2+vec2(t*.13,-t*.09))-.47);float r=len*4.2/edge;vec3 col=vec3(0.);float al=0.;
 if(r<1.02){float z=sqrt(max(0.,1.-r*r));vec2 s=v*4.2/(1.+z);
  float g=fb(s*8.+vec2(t*.07,-t*.04)+1.7*fb(s*4.6+t*.08));float fine=n(s*42.+g*6.+t*.3);float dark=fb(s*2.5-vec2(t*.03,0.));
  col=mix(c1,c0,smoothstep(.22,.70,g+.20*z+.07*(fine-.5)));float spot=smoothstep(.53,.80,dark+.10*(g-.5));
  col=mix(col,mix(c1,c2,.62)*(.75+.5*g),spot*.62);col=mix(col,c2*1.12,pow(1.-z,2.6)*.85);col*=.86+.30*z+.12*load;al=smoothstep(1.,.988,r);}
 float o=max(r-1.,0.);float ray=.62+.70*fb(dir*(4.8-o*.5)+vec2(t*.05,-t*(.10+.3*load)));
 float loops=smoothstep(.62,.95,fb(dir*7.+vec2(-t*.05,t*.07)))*exp(-o*9.)*(.5+load);
 float glow=exp(-o*(6.2-2.2*load))*.82*ray+exp(-o*1.5)*(.13+.15*load)+loops*.5;
 float streak=exp(-abs(v.y)*46.)*exp(-abs(v.x)*3.1)*(.10+.22*load);
 glow=(glow+streak)*smoothstep(4.2,2.1,len*4.2);
 vec3 gc=mix(mix(c1,c0,.35),c2,smoothstep(0.,1.3,o));col=mix(gc*glow,col,al)+al*gc*.05;float A=max(al,min(glow,1.));gl_FragColor=vec4(col,A)*born;}`;

/** Giants with bands, rocks, and worlds with seas and clouds; the system itself has a ring */
export const PLANET = `precision highp float;varying vec2 v;uniform vec3 c0,c1,hot,sun;uniform float heat,seed,t,ring,px;${NOISE3}
void main(){vec2 q=v*2.4;float d=length(q);vec3 col=vec3(0.);float al=0.;vec3 L=normalize(sun);
 vec2 rq=vec2(q.x*.978+q.y*.208,(-q.x*.208+q.y*.978)*3.5);float rr=length(rq);
 float bandsR=.45+.55*n3(vec3(rr*19.,seed,1.));float gap=smoothstep(.0,.03,abs(rr-1.86)-.02);
 float ringA=ring*smoothstep(1.34,1.40,rr)*smoothstep(2.32,2.24,rr)*bandsR*gap*.85;
 float shade=1.-.85*smoothstep(1.05,.85,length(q-L.xy*dot(q,L.xy)))*step(dot(q,L.xy),0.);ringA*=mix(1.,shade,.8);
 bool before=(-q.x*.208+q.y*.978)>0.;
 if(d<1.+px){float z=sqrt(max(0.,1.-d*d));vec3 N=vec3(q,z);float a=t*.045+seed;float ca=cos(a),sa=sin(a);
  vec3 s=vec3(N.x*.94+N.y*.34,-N.x*.34+N.y*.94,z);s=vec3(s.x*ca+s.z*sa,s.y,-s.x*sa+s.z*ca);
  float kind=ring>.5?0.:floor(fract(seed*.731)*3.);vec3 base;float bump=0.,spec=0.;
  if(kind<.5){float w=f3(s*2.2+seed);float b=sin(s.y*(8.+4.*fract(seed*3.3))+w*4.2+seed);float f=f3(vec3(s.x*2.,s.y*9.,s.z*2.)+w*2.);
   base=mix(c1*1.5,c0,smoothstep(-.8,.7,b));base=mix(base,mix(c0,vec3(1.),.38),smoothstep(.55,.95,b*.5+f*.8)*.6);base*=.82+.36*f;}
  else if(kind<1.5){float f=f3(s*2.7+seed);float g=f3((s+L*.05)*2.7+seed);bump=(g-f)*5.5+(n3((s+L*.03)*11.)-n3(s*11.))*.8;
   base=mix(c1*1.35,c0,smoothstep(.30,.66,f));base=mix(base,c0*1.25+.08,smoothstep(.60,.74,f)*.7);}
  else{float f=f3(s*2.1+seed);float land=smoothstep(.49,.53,f);float g=f3((s+L*.05)*2.1+seed);bump=(g-f)*4.*land;
   base=mix(mix(c1*1.1,c1*1.9,smoothstep(.36,.5,f)),mix(c0*.85,c0*1.2,f),land);spec=(1.-land)*.55;
   float cl=smoothstep(.52,.72,f3(s*3.1+vec3(t*.012,2.,seed)));base=mix(base,vec3(.93,.95,.97),cl*.78);spec*=1.-cl;}
  float li=dot(N,L);float day=smoothstep(-.10,.85,li+bump*.12*smoothstep(-.1,.3,li));
  col=base*(.030+1.22*day);col+=spec*pow(max(0.,dot(reflect(-L,N),vec3(0.,0.,1.))),14.)*vec3(1.,.95,.86);
  float rim=pow(1.-z,3.);col=mix(col,mix(c0,vec3(1.),.3)*1.05,rim*.62*smoothstep(-.25,.55,li));
  col+=hot*heat*smoothstep(.12,-.25,li)*smoothstep(.50,.72,f3(s*5.+seed))*1.7;col+=hot*heat*.10;
  al=clamp((1.-d)/px+.5,0.,1.);col*=al;}
 float o=max(d-1.,0.);float lit=.5+.5*dot(normalize(q+1e-4),normalize(L.xy+1e-4));
 float g=exp(-o*15.)*(.34*lit)+exp(-o*5.)*(.05+heat*.62);vec3 gc=mix(mix(c0,vec3(1.),.2),hot,clamp(heat*1.6,0.,1.));
 float out1=(1.-al)*g*smoothstep(2.4,1.6,d);col+=gc*out1;float A=max(al,out1);
 if(ringA>0.&&(al<.5||before)){vec3 rc=mix(c0,vec3(1.),.22)*(.72+.35*bandsR);col=mix(col,rc,ringA);A=max(A,ringA);}
 gl_FragColor=vec4(col,A);}`;

/** Ships, submarines and flying cars, seen from above or from the side. The nose points to +x. */
export const CRAFT = `precision highp float;varying vec2 v;uniform vec3 col;uniform float kind,t,power,show,px,flip;
float in_(float d){return clamp(.5-d/px,0.,1.);}
void main(){vec2 q=v*vec2(2.6,2.6);q.y*=flip;vec3 c=vec3(0.);float A=0.;float ay=abs(q.y);vec3 pale=mix(vec3(.96,.95,.92),col,.12);
 if(kind<.5){float x=q.x;
  float flick=.82+.18*sin(t*31.);float fl=(-x-.62);if(fl>0.){float f=exp(-fl*(3.4-1.9*power))*exp(-pow(ay*(7.-2.5*power)/(1.-.18*fl),2.))*flick*smoothstep(0.,.05,fl);c+=mix(col,vec3(1.),exp(-fl*5.))*f*1.25;A+=f;}
  float wing=max(ay-(.42-x)*.78,max(-.72-x+ay*.24,x-.30));wing=max(wing,-(ay-.10));float W=in_(wing);
  float hull=max(ay-.215*pow(clamp((1.08-x)/1.7,0.,1.),.62)*smoothstep(-.80,-.5,x+.10),max(-.70-x,x-1.08));float H=in_(hull);
  vec3 wc=mix(col*.42,col,smoothstep(.75,.0,ay-.08))*(q.y<0.?1.08:.72);wc=mix(wc,vec3(1.),.75*in_(abs(ay-(.42-x)*.78+.045)-.018));
  vec3 hc=pale*(q.y<0.?1.:.66);hc=mix(hc,vec3(.06,.09,.13)+col*.12,in_(length(vec2((x-.36)*.46,q.y))-.085));hc=mix(hc,col,in_(abs(x+.34)-.035)*.9);
  c=mix(c,wc,W);A=max(A,W);c=mix(c,hc,H);A=max(A,H);}
 else if(kind<1.5){float x=q.x;
  float cone=smoothstep(.95,1.05,x)*exp(-(x-1.)*1.5)*smoothstep(.12+(x-1.)*.42,.0,abs(q.y+.02))*.75;c+=mix(col,vec3(1.),.45)*cone;A+=cone*.6;
  float b=ay-.33*sqrt(max(0.,1.-pow((x-.04)/1.0,2.)));b=max(b,abs(x-.04)-1.);float tower=max(abs(x-.10-.12*(q.y+.5))-.17,max(q.y+.05,-.60-q.y));
  float mast=max(abs(x-.02)-.022,max(q.y+.5,-.86-q.y));float fin=max(-(x+.98)-.10,max(x+.72,ay-.44*smoothstep(-.62,-.98,x)));
  float S=max(max(in_(tower),in_(mast)),in_(fin));vec3 sc=col*(.62-.35*q.y);c=mix(c,sc,S);A=max(A,S);
  float B=in_(b);vec3 bc=mix(pale,col*.55,smoothstep(-.22,.30,q.y));bc=mix(bc,col,in_(abs(q.y-.09)-.03));
  for(int i=0;i<3;i++){float d=length(q-vec2(-.18+float(i)*.27,-.06))-.062;bc=mix(bc,vec3(1.,.86,.52),in_(d));}
  c=mix(c,bc,B);A=max(A,B);float pr=exp(-pow((x+1.08)*16.,2.))*exp(-pow(ay*3.2,2.))*(.35+.3*sin(t*24.));c+=pale*pr;A+=pr;}
 else{float x=q.x;
  float cone=smoothstep(.98,1.06,x)*exp(-(x-1.)*2.2)*smoothstep(.09+(x-1.)*.30,.0,abs(q.y-.06))*.85;c+=vec3(1.,.94,.78)*cone;A+=cone*.6;
  float tail=exp(-length((q-vec2(-1.02,.02))*vec2(2.2,5.))*2.2)*(.7+.3*power);c+=vec3(1.,.22,.12)*tail;A+=tail*.6;
  float under=exp(-pow((q.y-.36)*5.,2.))*smoothstep(1.05,.2,abs(x))*.28;c+=col*under;A+=under*.6;
  float b=max(abs(q.y-.08)-.20+.07*x*x,abs(x)-1.);float cab=max(q.y+.06,-(q.y+.42)+.42*pow(abs(x+.08)/.62,2.6));
  float C=in_(cab);vec3 cc=mix(col*.35+.05,mix(col,vec3(1.),.4),smoothstep(-.1,-.42,q.y));c=mix(c,cc,C);A=max(A,C);
  float B=in_(b);vec3 bc=mix(pale,col*.6,smoothstep(-.08,.22,q.y));bc=mix(bc,vec3(1.,.95,.8),in_(length(q-vec2(.93,.05))-.075));bc=mix(bc,vec3(1.,.2,.1),in_(length(q-vec2(-.93,.05))-.075));c=mix(c,bc,B);A=max(A,B);}
 gl_FragColor=vec4(c,min(A,1.))*show;}`;

/** Soft backgrounds are drawn small and enlarged; the grain hides the steps between dark tones */
export const BLIT = `precision highp float;varying vec2 v;uniform sampler2D s;uniform float t;${HASH}void main(){vec3 c=texture2D(s,vec2(v.x*.5+.5,.5-v.y*.5)).rgb;c+=(h(gl_FragCoord.xy*.731+t)-.5)/190.;gl_FragColor=vec4(c,1.);}`;
export const NEBULA = `precision highp float;varying vec2 v;uniform vec3 bg,a,b;uniform float asp,seed;${NOISE}
void main(){vec2 p=vec2(v.x*asp,v.y);vec2 r=vec2(p.x*.96+p.y*.28,-p.x*.28+p.y*.96);float w=fb(r*1.3+seed);float f=fb(r*vec2(1.1,2.3)+w*1.8+seed);
 float band=exp(-pow((r.y+.10-.24*(w-.5))*1.45,2.));float dust=smoothstep(.36,.78,f)*band;float dark=smoothstep(.45,.72,fb(r*vec2(2.1,4.2)+f*2.+9.));
 vec3 c=bg+mix(b,a,smoothstep(.35,.7,fb(r*.9+3.)))*dust*.105*(1.-.75*dark);c+=a*band*.012;c*=1.-.25*smoothstep(.7,1.9,length(p));gl_FragColor=vec4(c,1.);}`;
export const DEEP = `precision highp float;varying vec2 v;uniform vec3 bg,sun,cool;uniform float t,load,lx,asp,open;${NOISE}
void main(){float dep=v.y*.5+.5;float x=(v.x-lx)*asp;
 vec3 c=mix(mix(bg,cool,.19+.10*load),bg*.9,smoothstep(0.,.82,dep));
 float a=x/(dep+.42);float s=n(vec2(a*5.+t*.05,t*.06))*.62+n(vec2(a*13.-t*.07,4.+t*.05))*.40+n(vec2(a*31.+t*.05,9.))*.14;
 s=smoothstep(.54,1.0,s)*exp(-dep*3.1)*exp(-abs(a)*.5);c+=mix(cool,sun,.45)*s*(.24+.62*load)*open;
 c+=sun*exp(-length(vec2(x*.8,(dep+.05)*2.9))*2.5)*(.28+.80*load)*open;
 float cau=pow(1.-abs(n(vec2(x*7.+t*.12,dep*16.-t*.1))*2.-1.),6.);c+=mix(cool,sun,.5)*cau*exp(-dep*9.)*.06*open;
 float hill=.80+.10*fb(vec2(x*1.6+4.,1.))+.03*n(vec2(x*9.,2.));c=mix(c,bg*.55+cool*.018,smoothstep(hill,hill+.012,dep)*.8);
 float hill2=.88+.08*fb(vec2(x*2.3+11.,5.));c=mix(c,bg*.35,smoothstep(hill2,hill2+.008,dep)*.9);
 gl_FragColor=vec4(c,1.);}`;
export const JELLY = `precision highp float;varying vec2 v;uniform vec3 c0,c1,hot;uniform float heat,seed,t,ring,show;
void main(){vec2 q=v*3.;q.y+=1.3;float beat=t*(1.1+2.4*heat)+seed;float s=sin(beat);float sq=1.+.11*s;
 vec2 b=vec2(q.x/sq,q.y*(1.+.09*s));float d=length(vec2(b.x,b.y*(b.y<0.?1.12:1.7)));
 float hem=.36+.045*sin(b.x*15.+seed)+.02*s;float dome=smoothstep(1.,.965,d)*smoothstep(hem+.05,hem,b.y);
 float z=sqrt(max(0.,1.-d*d));float rim=pow(1.-z,1.7);vec3 warm=mix(c0,hot,clamp(heat*1.5,0.,1.));
 float ribs=.5+.5*cos(atan(b.x,1.25-b.y)*26.);
 vec3 col=mix(c1*1.5,c0,.3+.7*rim)*(.24+.95*rim)+c0*.12*ribs*z;
 col+=c0*.46*exp(-dot(b-vec2(-.36,-.5),b-vec2(-.36,-.5))*16.)+vec3(.5)*exp(-dot(b-vec2(-.42,-.58),b-vec2(-.42,-.58))*90.);
 for(int i=0;i<4;i++){float f=float(i)*1.5708+.6;vec2 o=b*vec2(1.,1.3)-vec2(cos(f)*.24,sin(f)*.11-.14);col+=warm*exp(-abs(length(o)-.13)*26.)*(.30+.8*heat);}
 float core=exp(-dot(b*vec2(1.25,1.),b*vec2(1.25,1.))*4.6);col+=warm*core*(.36+1.6*heat);
 if(ring>.5){float k=abs(fract(b.x*4.5)-.5);col+=hot*smoothstep(.16,.05,length(vec2(k*.45,b.y-.2)))*1.1;}
 float T=0.;for(int i=0;i<9;i++){float f=float(i);bool arm=f>5.5;float x0=arm?(f-7.)*.13:(f-2.5)*.31*sq;float y=max(0.,q.y-(arm?.12:.28));
  float w=.11*y*sin(y*2.3-t*(1.1+heat)+f*1.3+seed)+.035*y*sin(y*5.3-t*1.7+f*2.1);float thick=arm?16.+5.*sin(y*14.-t*2.+f):46.;
  float dx=abs(q.x-x0*(1.-y*.11)-w);float len=(arm?1.5:2.3)+1.1*fract(sin(f*12.9+seed)*43.7);
  T+=smoothstep(len,.1,y)*step(.10,q.y)*(exp(-dx*thick)*(arm?.38:.85)+exp(-dx*10.)*.07);}
 float g=exp(-max(d-1.,0.)*2.7)*(.07+.55*heat)*(1.-dome)*smoothstep(3.,2.,length(v*3.));
 vec3 o=col*dome+mix(c0,warm,.7)*T*.62*(1.-dome*.55)+warm*g*.62;
 float A=clamp(dome*(.55+.4*rim+.4*core)+T*.4+g*.25,0.,1.);gl_FragColor=vec4(o,A)*show;}`;
export const SKY = `precision highp float;varying vec2 v;uniform vec3 bg,sun,cool;uniform float t,load,lx,ly,asp,open;${NOISE}
void main(){float x=(v.x-lx)*asp;float up=(ly-v.y);vec3 c=bg*.92;float near=exp(-x*x*.55);
 if(up>0.){c+=mix(sun,cool,.55)*exp(-up*1.9)*.085;c+=sun*exp(-up*4.2)*near*(.15+.17*load)*open;
  float cl=fb(vec2(x*1.5+t*.012,up*8.5));cl=smoothstep(.47,.80,cl+.10*exp(-up*2.));float under=smoothstep(.0,.25,cl)*(1.-.55*cl);
  c=mix(c,bg*1.25+sun*(.05+.34*near*exp(-up*1.8)*(.5+load))*under+cool*.02,cl*.62*smoothstep(1.5,.15,up));}
 gl_FragColor=vec4(c,1.);}`;
/** Towers with two faces. The one towards the sun catches its light. */
export const TOWER = `precision highp float;varying vec2 v;uniform vec3 c0,c1,bg,win,hot,sun;uniform vec2 size;uniform float cell,t,lit,heat,seed,side,mirror,far,load;${NOISE}
void main(){vec2 p=v*.5+.5;if(mirror>.5){p.y=1.-p.y;p.x+=.045*(1.-p.y)*sin(p.y*size.y*.55+t*2.1+seed*9.);}
 if(p.x<0.||p.x>1.)discard;float s=side>0.?p.x:1.-p.x;float kind=fract(seed*7.31);float top=0.;float one=1./size.y;
 if(far<.5){
  if(kind<.30){float cut=.17;if(p.y<cut){s=(s-.15)/.70;if(s<0.||s>1.)discard;if(p.y<cut*.38){s=(s-.2)/.6;if(s<0.||s>1.)discard;}}}
  else if(kind<.55){float roof=min(.10,22.*one);if(p.y<roof){if(abs(s-.44)*size.x>.65)discard;gl_FragColor=vec4(mix(c0,sun,.4)*.55,1.)*(mirror>.5?.12:1.);return;}top=roof;}
  else if(kind<.74){top=.12*(1.-s);if(p.y<top)discard;}
 }
 float fs=far<.5?.27:.20;bool lee=s>1.-fs;float fx=lee?(s-1.+fs)/fs:s/(1.-fs);
 if(lee){float slope=fx*fs*size.x*.34*one;if(p.y<top+slope)discard;p.y-=slope*.8;}
 vec3 wall=lee?mix(c1*.55+bg*.3,mix(c0,sun,.62),(.16+.30*load+.16*fx)*(1.-.35*far)):mix(c1*.30,c1*.62,.35+.65*fx)+bg*.35;
 wall*=lee?.92:1.;float style=fract(seed*3.77);vec2 px=vec2((lee?fs:1.-fs)*size.x,size.y);vec2 cs=style<.36?vec2(cell,cell*1.2):style<.70?vec2(cell*2.6,cell*1.05):vec2(cell*.8,cell*2.3);
 vec2 count=max(vec2(1.),floor(px/cs*vec2(lee?1.6:1.,1.)+.5));vec2 g=vec2(fx,p.y)*count,id=floor(g)+(lee?31.:0.),f=fract(g);float r=h(id+floor(seed*97.));
 float on=step(h(id*1.7+floor(seed*53.)+floor(t*.10+r*7.)),lit*(lee?.8:1.));vec2 soft=count/px*1.1;
 vec2 e=style<.36?vec2(.20,.24):style<.70?vec2(.05,.30):vec2(.24,.10);
 float w=smoothstep(e.x-soft.x*.5,e.x+soft.x*.5,f.x)*smoothstep(1.-e.x+soft.x*.5,1.-e.x-soft.x*.5,f.x)*smoothstep(e.y-soft.y*.5,e.y+soft.y*.5,f.y)*smoothstep(1.-e.y+soft.y*.5,1.-e.y-soft.y*.5,f.y);
 vec3 wc=mix(win,hot,step(1.-heat*.8,h(id+9.)))*(.42+.62*r)*(1.-.25*f.y);wc=mix(wc,vec3(.72,.86,1.)*.7,step(.88,h(id+21.)));
 vec3 glass=lee?wall*1.12+sun*.05*load:wall*1.45+.010+c0*.03*(1.-p.y);vec3 col=mix(wall,mix(glass,wc,on*(1.-.4*far)),w);
 if(!lee)col+=c0*.10*smoothstep(3./size.x,0.,fx*(1.-fs))+mix(c0,sun,.5)*.16*smoothstep(2.2/size.x,0.,(1.-fx)*(1.-fs));
 float roofl=(p.y-top)*size.y;if(far<.5)col+=mix(mix(c0,sun,.35)*.35,hot*1.1,clamp(heat*1.8,0.,1.))*smoothstep(2.4,.6,roofl);
 col=mix(col,bg*1.4+sun*.05+c1*.08,smoothstep(.50,1.,p.y)*(.50+.2*far));col=mix(col,bg*1.3+sun*.045,far*.42);
 float a=mirror>.5?.46*p.y*p.y*(.78+.22*sin(p.y*size.y*1.3+t*3.)):1.;gl_FragColor=vec4(col*a,a);}`;
export const SEA = `precision highp float;varying vec2 v;uniform vec3 bg,sun;uniform float t,load,wide,open;${NOISE}
void main(){float y=v.y*.5+.5;float x=v.x*wide;float fade=smoothstep(1.,.75,y);
 float w=n(vec2(x*5./(.4+y),y*70.-t*.5))*n(vec2(x*2.-t*.1,y*170.));float w2=n(vec2(x*2.6,y*58.-t*.8))*n(vec2(x*7.+t*.2,y*90.));
 vec3 c=sun*exp(-abs(x)*(1.5+3.*y)*1.25)*smoothstep(.12,.52,w)*(1.-y)*(.50+.62*load)*open;
 c+=sun*exp(-y*46.)*exp(-x*x*.10)*.36*open;c+=(bg*.9+sun*.035)*smoothstep(.35,.75,w2)*(1.-y)*.9;
 float A=clamp(max(max(c.r,c.g),c.b),0.,1.)*fade;gl_FragColor=vec4(c*fade,A);}`;
