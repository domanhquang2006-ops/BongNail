import{r as e}from"./rolldown-runtime-hePW80VL.js";import{a as t,t as n}from"./vendor-react-x8AlcCUP.js";import{i as r,n as i,r as a,t as o}from"./vendor-three-BMsLcB94.js";var s=e(t(),1),c=n(),l=`
  uniform float uTime;
  uniform float uWind;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position;
    float wave = sin(p.x * 0.9 + uTime * 0.6 + uSeed) * 0.35
               + sin(p.x * 2.3 - uTime * 0.4 + uSeed * 2.0) * 0.12;
    p.y += wave * (1.0 + uWind * 2.5);
    p.z += cos(p.x * 1.4 + uTime * 0.5 + uSeed) * 0.25;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`,u=`
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float edge = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
    float ends = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
    gl_FragColor = vec4(1.0, 0.596, 0.635, edge * ends * uOpacity);
  }
`,d=[{position:[0,-1.25,-.5],rotationZ:-.12,height:.55,opacity:.18,seed:0},{position:[.6,-1.65,-1.5],rotationZ:-.06,height:.75,opacity:.12,seed:2.1},{position:[-.4,-.85,-2.5],rotationZ:-.18,height:.9,opacity:.08,seed:4.3}];function f({stateRef:e}){let t=(0,s.useRef)(0),n=(0,s.useRef)(1),o=(0,s.useRef)(null),f=(0,s.useMemo)(()=>d.map(e=>new r({vertexShader:l,fragmentShader:u,uniforms:{uTime:{value:0},uWind:{value:0},uSeed:{value:e.seed},uOpacity:{value:e.opacity}},transparent:!0,depthWrite:!1,blending:2,side:2})),[]);return(0,s.useEffect)(()=>()=>f.forEach(e=>e.dispose()),[f]),i((r,i)=>{let s=window.scrollY,c=o.current===null?0:Math.abs(s-o.current)/Math.max(i,.001);o.current=s,t.current=a.lerp(t.current,Math.min(c/3e3,1),.08);let l=e.current.activeChapterId===`chapter-05`?0:1;n.current=a.lerp(n.current,l,Math.min(i*3,.15));let u=r.clock.getElapsedTime();f.forEach((e,r)=>{e.uniforms.uTime.value=u,e.uniforms.uWind.value=t.current,e.uniforms.uOpacity.value=d[r].opacity*n.current})}),(0,c.jsx)(`group`,{children:d.map((e,t)=>(0,c.jsx)(`mesh`,{position:e.position,rotation:[0,0,e.rotationZ],material:f[t],children:(0,c.jsx)(`planeGeometry`,{args:[16,e.height,200,8]})},e.seed))})}var p=900,m=e=>Math.min(1,Math.max(0,e));function h(e){let t=e;return()=>{t=t+1831565813|0;let e=Math.imul(t^t>>>15,1|t);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296}}function g({stateRef:e}){let t=(0,s.useRef)(null),n=(0,s.useMemo)(()=>{let e=h(1337),t=new Float32Array(p*3);for(let n=0;n<p;n++){let r=6+e()*10,i=e()*Math.PI*2,a=Math.acos(2*e()-1);t[n*3]=r*Math.sin(a)*Math.cos(i),t[n*3+1]=r*Math.sin(a)*Math.sin(i),t[n*3+2]=r*Math.cos(a)-6}return t},[]);return i((n,r)=>{if(!t.current)return;t.current.rotation.y+=r*.01;let i=e.current.total*.8;t.current.rotation.x=a.lerp(t.current.rotation.x,i,Math.min(r*2,.1))}),(0,c.jsxs)(`points`,{ref:t,children:[(0,c.jsx)(`bufferGeometry`,{children:(0,c.jsx)(`bufferAttribute`,{attach:`attributes-position`,args:[n,3]})}),(0,c.jsx)(`pointsMaterial`,{size:.03,color:`#efefef`,transparent:!0,opacity:.7,sizeAttenuation:!0,depthWrite:!1})]})}function _(){let e=(0,s.useRef)({total:0,hero:0,horizontal:0,invitation:0,activeChapterId:`chapter-01`});return(0,s.useEffect)(()=>{let t=()=>{let t=e.current,n=window.scrollY,r=window.innerHeight,i=document.documentElement.scrollHeight-r,a=e=>e?e.getBoundingClientRect().top+n:1/0,o=document.querySelector(`[data-runway]`),s=a(o),c=s+(o?.offsetHeight??0)-r,l=a(document.getElementById(`contact`));t.total=i>0?n/i:0,t.hero=0,t.horizontal=0,t.invitation=0,n<r*.25?t.activeChapterId=`chapter-01`:n<s?(t.activeChapterId=`chapter-02`,t.hero=m((n-r*.25)/(s-r*.25))):n<c?(t.activeChapterId=`chapter-03`,t.horizontal=m((n-s)/(c-s))):l-n<r?(t.activeChapterId=`chapter-12`,t.invitation=m((r-(l-n))/r)):t.activeChapterId=`chapter-05`};return t(),window.addEventListener(`scroll`,t,{passive:!0}),window.addEventListener(`resize`,t),()=>{window.removeEventListener(`scroll`,t),window.removeEventListener(`resize`,t)}},[]),e}function v({showRibbons:e=!0}){let t=_();return(0,c.jsxs)(o,{camera:{position:[0,0,5],fov:45},dpr:[1,1.75],gl:{antialias:!0,alpha:!0,powerPreference:`high-performance`},style:{position:`absolute`,inset:0,pointerEvents:`none`},children:[(0,c.jsx)(g,{stateRef:t}),e&&(0,c.jsx)(f,{stateRef:t})]})}export{v as default};