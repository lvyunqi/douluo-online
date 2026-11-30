import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

// Run against a built CI artifact. Transform feedback measures the actual shader.
const url=new URL(process.env.ASSET_LAB_URL ?? "http://127.0.0.1:48194/");
url.search=new URLSearchParams({asset:"avatar-valley",outfit:"hanfu",view:"full"});
const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
const output=process.env.CLOTH_SHOTS;
try {
  if (output) await mkdir(output,{recursive:true});
  const page=await browser.newPage({viewport:{width:1100,height:780}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  await page.addInitScript(()=>{
    const proto=WebGL2RenderingContext.prototype;
    const source=proto.shaderSource, attach=proto.attachShader, link=proto.linkProgram;
    const targets=new WeakSet(), programs=new WeakSet();
    proto.shaderSource=function(shader,text){
      if(text.includes("posed.xyz=drape(posed.xyz,p);") && !text.includes("#define AVATAR_FACE")) {
        targets.add(shader);
        text=text.replace("void main(){","out vec3 qaPosed;\nvoid main(){")
          .replace("posed.xyz=drape(posed.xyz,p);","posed.xyz=drape(posed.xyz,p); qaPosed=posed.xyz;");
      }
      return source.call(this,shader,text);
    };
    proto.attachShader=function(program,shader){
      if(targets.has(shader)) programs.add(program);
      return attach.call(this,program,shader);
    };
    proto.linkProgram=function(program){
      if(programs.has(program)) this.transformFeedbackVaryings(program,["qaPosed"],this.INTERLEAVED_ATTRIBS);
      return link.call(this,program);
    };
    const draw=proto.drawElements;
    proto.drawElements=function(mode,count,type,offset){
      const gl=this, program=gl.getParameter(gl.CURRENT_PROGRAM);
      if(window.qaCapture && programs.has(program)) {
        window.qaCapture=false;
        const previousArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        const readAttribute=(name,ArrayType)=>{
          const location=gl.getAttribLocation(program,name);
          const buffer=gl.getVertexAttrib(location,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
          gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
          const values=new ArrayType(gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE)/ArrayType.BYTES_PER_ELEMENT);
          gl.getBufferSubData(gl.ARRAY_BUFFER,0,values);
          return values;
        };
        const rest=readAttribute("position",Float32Array), pins=readAttribute("clothPin",Uint8Array);
        const vertices=rest.length/3;
        const indexType=type===gl.UNSIGNED_INT ? Uint32Array : Uint16Array;
        const indices=new indexType(count);
        gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER,offset,indices);
        gl.bindBuffer(gl.ARRAY_BUFFER,previousArray);
        const previousFeedback=gl.getParameter(gl.TRANSFORM_FEEDBACK_BINDING);
        const previousBuffer=gl.getParameter(gl.TRANSFORM_FEEDBACK_BUFFER_BINDING);
        const feedback=gl.createTransformFeedback(), buffer=gl.createBuffer();
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);
        gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);
        gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,vertices*12,gl.STREAM_READ);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS,0,vertices);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        const posed=new Float32Array(vertices*3);
        gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,posed);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,previousFeedback);
        gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,previousBuffer);
        gl.deleteTransformFeedback(feedback); gl.deleteBuffer(buffer);
        const legs=Array.from({length:6},(_,i)=>Array.from(gl.getUniform(program,gl.getUniformLocation(program,`clothLegs[${i}]`))));
        window.qaCloth={posed:Array.from(posed),pins:Array.from(pins),indices:Array.from(indices),legs};
      }
      return draw.call(this,mode,count,type,offset);
    };
  });
  await page.goto(String(url));
  await page.waitForFunction(()=>window.assetLab?.inspect("avatar-valley").metrics.status==="就绪",null,{timeout:45000});
  await page.evaluate(()=>assetLab.setPlaying(false));
  const results=await page.evaluate(()=>{
    const capsules=[[0,1,.88],[3,4,.88],[1,2,.72],[4,5,.72]];
    const distance=(p,a,b)=>{
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
      const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y+(p[2]-a[2])*z)/(x*x+y*y+z*z)));
      return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y,p[2]-a[2]-t*z);
    };
    const result={frames:0,vertices:0,triangleSamples:0,vertexPenetration:0,trianglePenetration:0,worst:null,outfits:{}};
    const clips=["Run","Sprint","Walk","Jump_Loop","Jump_Start","Walk_Bwd"];
    for(const outfit of ["hanfu","ginkgo","academy"]) {
      const garment={vertexPenetration:0,trianglePenetration:0,worst:null};
      result.outfits[outfit]=garment;
      assetLab.configure("avatar-valley",{outfit,gaussian:false});
      for(const clip of clips) {
        assetLab.configure("avatar-valley",{clip});
        const duration=assetLab.inspect("avatar-valley").metrics.duration;
        for(const wind of [0,2]) {
          assetLab.configure("avatar-valley",{wind});
          for(let step=0;step<12;step++) {
            const seconds=duration*(step+.25)/12;
            assetLab.seek(seconds);
            window.qaCapture=true; assetLab.capture();
            const {posed,pins,indices,legs}=window.qaCloth;
            result.frames++;
            const check=(p,triangle)=>{
              if(!p.every(Number.isFinite)) throw Error("Non-finite cloth vertex");
              for(const [a,b,radius] of capsules) {
                const penetration=Math.max(0,radius-distance(p,legs[a],legs[b]));
                const key=triangle ? "trianglePenetration" : "vertexPenetration";
                if(penetration>garment[key]) {
                  garment[key]=penetration;
                  garment.worst={clip,wind,seconds,triangle,point:p,capsule:a};
                }
                if(penetration>result[key]) {
                  result[key]=penetration;
                  result.worst={outfit,clip,wind,seconds,triangle,point:p,capsule:a};
                }
              }
            };
            for(let i=0;i<pins.length;i+=3) if(pins[i]>0) {
              check(posed.slice(i,i+3),false); result.vertices++;
            }
            for(let i=0;i<indices.length;i+=3) {
              const ids=indices.slice(i,i+3);
              if(ids.some(id=>pins[id*3]===0)) continue;
              const points=ids.map(id=>posed.slice(id*3,id*3+3));
              for(const weights of [[1/3,1/3,1/3],[.5,.5,0],[0,.5,.5],[.5,0,.5]]) {
                const p=[0,1,2].map(k=>points.reduce((sum,v,j)=>sum+v[k]*weights[j],0));
                check(p,true); result.triangleSamples++;
              }
            }
          }
        }
      }
    }
    return result;
  });
  console.log(JSON.stringify(results,null,2));
  if(output) {
    await writeFile(`${output}/collision.json`,JSON.stringify(results,null,2));
    for(const outfit of ["hanfu","ginkgo","academy"]) {
      await page.evaluate(outfit=>{
        assetLab.configure("avatar-valley",{outfit,clip:"Run",heading:68,wind:1.1,gaussian:true});
        assetLab.focus("avatar-valley","full");assetLab.seek(.16);
      },outfit);
      const png=await page.evaluate(()=>assetLab.capture());
      await writeFile(`${output}/${outfit}-run.png`,Buffer.from(png.split(",")[1],"base64"));
    }
  }
  assert.deepEqual(errors,[]);
  assert.ok(results.vertices>10000 && results.triangleSamples>10000);
  assert.ok(results.vertexPenetration<.001,"Cloth vertices penetrate the leg colliders");
  assert.ok(results.trianglePenetration<.025,"Cloth triangles cut through the leg colliders");
} finally {await browser.close();}
