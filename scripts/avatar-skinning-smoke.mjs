import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

// Read the CI-built vertex shader through transform feedback, before cloth.
const url = new URL(process.env.ASSET_LAB_URL ?? "http://127.0.0.1:48198/");
url.search = new URLSearchParams({asset:"avatar-valley",outfit:"training",view:"full"});
const output = process.env.SKIN_SHOTS;
const browser = await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
try {
  if (output) await mkdir(output,{recursive:true});
  const page = await browser.newPage({viewport:{width:1100,height:900}});
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" || /GL_INVALID|Shader Error/.test(m.text())) errors.push(m.text());});
  await page.addInitScript(()=>{
    const proto=WebGL2RenderingContext.prototype;
    const source=proto.shaderSource, attach=proto.attachShader, link=proto.linkProgram;
    const targets=new WeakSet(), programs=new WeakSet();
    proto.shaderSource=function(shader,text){
      if(text.includes("posed.xyz=drape(posed.xyz,p);") && !text.includes("#define AVATAR_FACE")) {
        targets.add(shader);
        text=text.replace("void main(){","out vec3 qaX,qaY,qaZ,qaPosition;\nvoid main(){")
          .replace("vec4 posed=bone*vec4(p,1.);","vec4 posed=bone*vec4(p,1.); qaX=bone[0].xyz; qaY=bone[1].xyz; qaZ=bone[2].xyz; qaPosition=posed.xyz;");
      }
      return source.call(this,shader,text);
    };
    proto.attachShader=function(program,shader){
      if(targets.has(shader)) programs.add(program);
      return attach.call(this,program,shader);
    };
    proto.linkProgram=function(program){
      if(programs.has(program)) this.transformFeedbackVaryings(program,["qaX","qaY","qaZ","qaPosition"],this.INTERLEAVED_ATTRIBS);
      return link.call(this,program);
    };
    const draw=proto.drawElements;
    proto.drawElements=function(mode,count,type,offset){
      const gl=this, program=gl.getParameter(gl.CURRENT_PROGRAM);
      if(window.qaCapture && programs.has(program)) {
        window.qaCapture=false;
        const previousArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        const attribute=(name,ArrayType)=>{
          const location=gl.getAttribLocation(program,name);
          const buffer=gl.getVertexAttrib(location,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
          gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
          const values=new ArrayType(gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE)/ArrayType.BYTES_PER_ELEMENT);
          gl.getBufferSubData(gl.ARRAY_BUFFER,0,values);
          return values;
        };
        const rest=attribute("position",Float32Array), binding=attribute("binding",Uint8Array);
        gl.bindBuffer(gl.ARRAY_BUFFER,previousArray);
        const vertices=rest.length/3;
        const previousFeedback=gl.getParameter(gl.TRANSFORM_FEEDBACK_BINDING);
        const previousBuffer=gl.getParameter(gl.TRANSFORM_FEEDBACK_BUFFER_BINDING);
        const feedback=gl.createTransformFeedback(), buffer=gl.createBuffer();
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);
        gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);
        gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,vertices*48,gl.STREAM_READ);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS,0,vertices);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        const posed=new Float32Array(vertices*12);
        gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,posed);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,previousFeedback);
        gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,previousBuffer);
        gl.deleteTransformFeedback(feedback); gl.deleteBuffer(buffer);
        const dual=Array.from({length:78},(_,i)=>Array.from(gl.getUniform(program,gl.getUniformLocation(program,`skinDual[${i}]`))));
        window.qaSkin={posed,rest,binding,dual};
      }
      return draw.call(this,mode,count,type,offset);
    };
  });
  await page.goto(String(url));
  await page.waitForFunction(()=>window.assetLab?.inspect("avatar-valley").metrics.status==="就绪",null,{timeout:45000});
  const results=await page.evaluate(()=>{
    assetLab.setPlaying(false);
    const clips=Array.from(document.querySelectorAll('select option')).map(o=>o.value)
      .filter(name=>/^(Idle|Jump|Walk|Jog|Run|Sprint|AM_|TPose)/.test(name));
    const result={frames:0,vertices:0,weighted:0,determinantError:0,positionError:0,pairs:{},minimumLinearDeterminant:1};
    const multiply=(a,b)=>[
      a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
      a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
      a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
      a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2],
    ];
    const check=()=>{
      const {posed,rest,binding,dual}=window.qaSkin;
      for(let i=0;i<rest.length/3;i++) {
        const at=i*12, x=posed.subarray(at,at+3),y=posed.subarray(at+3,at+6),z=posed.subarray(at+6,at+9);
        const determinant=x[0]*(y[1]*z[2]-y[2]*z[1])-y[0]*(x[1]*z[2]-x[2]*z[1])+z[0]*(x[1]*y[2]-x[2]*y[1]);
        if(!Number.isFinite(determinant)) throw Error("Non-finite skin transform");
        result.determinantError=Math.max(result.determinantError,Math.abs(determinant-1));
        const [a,b,byteWeight]=binding.subarray(i*3,i*3+3), weight=byteWeight/255;
        const ar=dual[a*2],br=dual[b*2],ad=dual[a*2+1],bd=dual[b*2+1];
        const dot=ar.reduce((sum,v,j)=>sum+v*br[j],0), sign=dot<0?-1:1;
        const real=ar.map((v,j)=>v*(1-weight)+br[j]*weight*sign);
        const d=ad.map((v,j)=>v*(1-weight)+bd[j]*weight*sign);
        const length=Math.hypot(...real);
        for(let j=0;j<4;j++){real[j]/=length;d[j]/=length;}
        const conjugate=[-real[0],-real[1],-real[2],real[3]];
        const point=[...rest.subarray(i*3,i*3+3),0];
        const rotated=multiply(multiply(real,point),conjugate), translation=multiply(d,conjugate);
        for(let j=0;j<3;j++) {
          if(!Number.isFinite(posed[at+9+j])) throw Error("Non-finite skin position");
          result.positionError=Math.max(result.positionError,Math.abs(posed[at+9+j]-rotated[j]-2*translation[j]));
        }
        result.vertices++;
        if(a!==b && weight>0 && weight<1) {
          result.weighted++;
          const pair=[a,b].sort((x,y)=>x-y).join("/");
          result.pairs[pair]=(result.pairs[pair]??0)+1;
          result.minimumLinearDeterminant=Math.min(result.minimumLinearDeterminant,1-4*weight*(1-weight)*(1-dot*dot));
        }
      }
      result.frames++;
    };
    for(const outfit of ["training","hanfu"]) {
      assetLab.configure("avatar-valley",{outfit,gaussian:false});
      for(const clip of new Set(clips)) {
        assetLab.configure("avatar-valley",{clip});
        const duration=assetLab.inspect("avatar-valley").metrics.duration;
        for(let step=0;step<8;step++) {
          assetLab.seek(duration*(step+.5)/8);
          window.qaCapture=true; assetLab.capture(); check();
        }
      }
    }
    return result;
  });
  assert.ok(results.frames>=400);
  assert.ok(results.determinantError<2e-5,JSON.stringify(results));
  assert.ok(results.positionError<2e-4,JSON.stringify(results));
  for(const pair of ["0/37","37/38","1/38","3/4","5/6","4/23","6/24","7/8","9/10"]) assert.ok(results.pairs[pair]>0,pair);
  assert.ok(results.minimumLinearDeterminant<.5);
  if(output) {
    await writeFile(`${output}/metrics.json`,JSON.stringify(results,null,2));
    for(const [clip,time] of [["Jump_Start",.4722222363],["Idle_Tired",2.5000000745],["Sprint",.5625000224],["Jump_Land",.4486111055]]) {
      for(const outfit of ["training","hanfu"]) {
        const png=await page.evaluate(({clip,time,outfit})=>{
          assetLab.configure("avatar-valley",{clip,outfit,heading:95,gaussian:false});
          assetLab.focus("avatar-valley","full");assetLab.seek(time);return assetLab.capture();
        },{clip,time,outfit});
        await writeFile(`${output}/${clip}-${outfit}.png`,Buffer.from(png.split(",")[1],"base64"));
      }
    }
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(results,null,2));
} finally { await browser.close(); }
