/* relief.js — own WebGL1 height-field relief, parameters from the traced spec:
   simScale .4, spread via neighbour average, decay, pointer raises height
   (radius 280, rise .25) weighted by texture luminance (pow .8, mix .3–1);
   render: reliefIntensity 18, parallax 8, ambient .08/.25, diffuse 2.2,
   specular 1.8, shininess 32, pointer light h400 r600 i1.5, shadow .4,
   low [.07,.07,.07] high [.95,.07,.07], minAlpha .35, texture repeat 3x3. */
(function () {
  var canvas = document.getElementById('relief');
  if (!canvas) return;
  var gl = canvas.getContext('webgl', { alpha: true, antialias: false });
  if (!gl) { canvas.parentElement.style.background = '#242324'; return; }

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function prog(vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p); return p;
  }
  var VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var simP = prog(VS,
    'precision highp float;varying vec2 v;uniform sampler2D h;uniform sampler2D img;' +
    'uniform vec2 px;uniform vec2 m;uniform float add;' +
    'void main(){float c=texture2D(h,v).r;' +
    'float avg=(texture2D(h,v+vec2(px.x,0.)).r+texture2D(h,v-vec2(px.x,0.)).r+' +
    'texture2D(h,v+vec2(0.,px.y)).r+texture2D(h,v-vec2(0.,px.y)).r)*.25;' +
    'float n=mix(c,avg,.32); n*=.985;' +
    'float d=distance(v*vec2(1600.,900.),m);' +
    'float lum=pow(dot(texture2D(img,v*3.).rgb,vec3(.299,.587,.114)),.8);' +
    'float w=mix(.3,1.,lum);' +
    'n+=add*max(0.,1.-d/280.)*.25*w;' +
    'gl_FragColor=vec4(clamp(n,0.,1.5),0.,0.,1.);}');
  var renP = prog(VS,
    'precision highp float;varying vec2 v;uniform sampler2D h;uniform sampler2D img;' +
    'uniform vec2 px;uniform vec2 m;uniform float t;' +
    'void main(){float hc=texture2D(h,v).r;' +
    'float hx=texture2D(h,v+vec2(px.x*3.,0.)).r; float hy=texture2D(h,v+vec2(0.,px.y*3.)).r;' +
    'vec2 g=vec2(hx-hc,hy-hc)*18.;' +
    'vec3 N=normalize(vec3(-g.x,-g.y,1.));' +
    'vec2 par=v+vec2(m.x-.5,-(m.y-.5))*0.008*8.;' +
    'vec3 base=texture2D(img,par*3.).rgb;' +
    'vec3 L=normalize(vec3((m.x-.5)*2.,-(m.y-.5)*2.,400./600.));' +
    'float dif=max(dot(N,L),0.)*2.2;' +
    'vec3 V=vec3(0.,0.,1.); vec3 H=normalize(L+V);' +
    'float spec=pow(max(dot(N,H),0.),32.)*1.8;' +
    'float amb=mix(.08,.25,hc);' +
    'vec3 tint=mix(vec3(.07),vec3(.95,.07,.07),clamp(hc,0.,1.));' +
    'vec3 col=base*(amb+dif)+spec*tint;' +
    'col*=1.-.4*clamp(hc,0.,1.);' +
    'float a=mix(.35,1.,clamp(hc*1.4,0.,1.));' +
    'gl_FragColor=vec4(col,a);}');

  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  var W = 0, H = 0, fbs = [];
  function makeFB(w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEX_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEX_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEX_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEX_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb: fb, tex: tex };
  }
  var imgTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, imgTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEX_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEX_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEX_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEX_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([36, 35, 36, 255]));
  var img = new Image();
  img.onload = function () {
    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  };
  img.src = 'images/clinic/core.jpg';

  function resize() {
    var r = canvas.parentElement.getBoundingClientRect();
    var w = Math.max(2, Math.floor(r.width * .4)), h = Math.max(2, Math.floor(r.height * .4));
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = Math.floor(r.width); canvas.height = Math.floor(r.height);
    fbs = [makeFB(W, H), makeFB(W, H)];
  }
  resize(); addEventListener('resize', resize);

  var mx = .5, my = .5, tx = .5, ty = .5, down = 0;
  addEventListener('pointermove', function (e) {
    var r = canvas.getBoundingClientRect();
    tx = (e.clientX - r.left) / Math.max(1, r.width);
    ty = 1 - (e.clientY - r.top) / Math.max(1, r.height);
  }, { passive: true });
  addEventListener('pointerdown', function () { down = 1; }, { passive: true });
  addEventListener('pointerup', function () { down = 0; }, { passive: true });

  function bind(p) {
    gl.useProgram(p);
    var loc = gl.getAttribLocation(p, 'p');
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }
  var frame = 0;
  (function loop() {
    requestAnimationFrame(loop);
    var r = canvas.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    if (!fbs.length) return;
    mx += (tx - mx) * .12; my += (ty - my) * .12;
    var idle = .35 + .35 * Math.sin(frame * .008);
    var add = Math.max(down, idle * .4);
    for (var s = 0; s < 2; s++) {
      var src = fbs[frame % 2], dst = fbs[(frame + 1) % 2];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, W, H);
      bind(simP);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(gl.getUniformLocation(simP, 'h'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, imgTex);
      gl.uniform1i(gl.getUniformLocation(simP, 'img'), 1);
      gl.uniform2f(gl.getUniformLocation(simP, 'px'), 1 / W, 1 / H);
      gl.uniform2f(gl.getUniformLocation(simP, 'm'), mx * 1600, my * 900);
      gl.uniform1f(gl.getUniformLocation(simP, 'add'), add);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      frame++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    bind(renP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbs[frame % 2].tex);
    gl.uniform1i(gl.getUniformLocation(renP, 'h'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.uniform1i(gl.getUniformLocation(renP, 'img'), 1);
    gl.uniform2f(gl.getUniformLocation(renP, 'px'), 1 / W, 1 / H);
    gl.uniform2f(gl.getUniformLocation(renP, 'm'), mx, my);
    gl.uniform1f(gl.getUniformLocation(renP, 't'), frame);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  })();
})();
