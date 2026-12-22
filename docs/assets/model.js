// Draws small servers with soft shadows, in plain WebGL 2. No library, and nothing is loaded from elsewhere.
// Everything solid is one rounded box, drawn many times: programs, trays, cables, and (with a radius as large as the box) logins.

const BOX_SHADER = `#version 300 es
in vec3 corner; in vec3 normal;
in vec3 center; in vec3 half_size; in float radius; in vec3 color; in float lamp; // lamp: -1 shines by itself, 0 has no front panel, 1 is on, 2 is off
uniform mat4 camera;
out vec3 n; out vec3 c; out float y; out vec3 l; flat out vec3 size; flat out float state;
void main() {
  float r = min(radius, min(half_size.x, min(half_size.y, half_size.z)));
  vec3 p = center + corner * (half_size - r) + normal * r;
  n = normal; c = color; y = p.y; l = p - center; size = half_size; state = lamp;
  gl_Position = camera * vec4(p, 1.0);
}`;
const BOX_COLOR = `#version 300 es
precision highp float;
in vec3 n; in vec3 c; in float y; in vec3 l; flat in vec3 size; flat in float state;
uniform vec3 sun; uniform vec3 shade; uniform vec3 on; uniform vec3 stop;
out vec4 result;
float inside(float far, float soft) { return 1.0 - smoothstep(-soft, soft, far); }
void main() {
  if (state < -0.5) { result = vec4(c, 1.0); return; }
  vec3 m = normalize(n);
  float light = 0.22 + 0.1 * (1.0 + m.y) + 0.74 * max(dot(m, sun), 0.0);
  light *= mix(0.8, 1.0, smoothstep(0.0, 0.5, y)); // a little darker where it meets the floor
  vec3 color = mix(mix(shade, c, 0.45), c, clamp(light, 0.0, 1.0));
  float edge = 1.0 - max(abs(m.x), max(abs(m.y), abs(m.z)));
  color += c * smoothstep(0.03, 0.25, edge) * max(dot(m, sun), 0.0) * 0.28; // edges catch the light
  if (state > 0.5 && max(abs(m.x), abs(m.z)) > 0.985) { // a front panel: air slots, and a small lamp that says whether it has power
    float across = abs(m.z) > abs(m.x) ? l.x * sign(m.z) : -l.z * sign(m.x);
    float soft = max(fwidth(across), 0.004);
    float slot = abs(fract(across * 6.5) - 0.5) / 6.5;
    float area = inside(abs(across - size.x * 0.22) - size.x * 0.56, soft) * inside(abs(l.y) - size.y * 0.42, soft);
    color = mix(color, shade, inside(slot - 0.034, soft) * area * 0.42);
    float far = length(vec2(across + size.x * 0.7, l.y));
    vec3 glow = state < 1.5 ? on : stop;
    color = mix(color, glow, inside(far - 0.055, soft));
    color += glow * exp(-far * far * 90.0) * 0.22;
  }
  result = vec4(color, 1.0);
}`;
// A soft light around each login
const GLOW_SHADER = `#version 300 es
in vec2 at;
in vec4 spot; in vec3 color; // spot: a point and a radius
uniform mat4 camera; uniform vec3 right; uniform vec3 up;
out vec2 p; flat out vec3 c;
void main() {
  p = at * 2.0 - 1.0; c = color;
  gl_Position = camera * vec4(spot.xyz + (right * p.x + up * p.y) * spot.w, 1.0);
  gl_Position.z -= 2.6 / gl_Position.w; // a little nearer, so that the machine it touches doesn't cut it off
}`;
const GLOW_COLOR = `#version 300 es
precision highp float;
in vec2 p; flat in vec3 c;
uniform float night;
out vec4 result;
void main() {
  float a = pow(max(0.0, 1.0 - length(p)), 2.2) * mix(0.3, 0.5, night);
  result = vec4(c * a, a * (1.0 - night)); // by night it adds light, by day it tints
}`;
const SHADOW_SHADER = `#version 300 es
in vec2 at;
in vec4 place; in vec2 rise; // place: x, z and half sizes. rise: height, and the floor it stands on
uniform mat4 camera; uniform vec3 sun;
out vec2 p; flat out vec4 b; flat out float h;
void main() {
  vec2 slant = -sun.xz / sun.y * rise.x;
  vec2 low = min(vec2(0.0), slant) - place.zw - 0.9, high = max(vec2(0.0), slant) + place.zw + 0.9;
  p = mix(low, high, at); b = place; h = rise.x;
  gl_Position = camera * vec4(place.x + p.x, rise.y, place.y + p.y, 1.0);
}`;
const SHADOW_COLOR = `#version 300 es
precision highp float;
in vec2 p; flat in vec4 b; flat in float h;
uniform vec3 sun; uniform vec3 shadow; uniform float night;
out vec4 result;
float box(vec2 q, float blur) {
  vec2 d = abs(q) - b.zw;
  float far = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  return 1.0 - smoothstep(-blur, blur, far);
}
void main() {
  vec2 slant = -sun.xz / sun.y;
  float shade = 0.0;
  for (int i = 0; i < 14; i++) { // slices of the block, each with a softer edge than the one below
    float up = h * float(i) / 13.0;
    shade = max(shade, box(p - slant * up, 0.05 + up * 0.22) * (1.0 - 0.45 * float(i) / 13.0));
  }
  float contact = box(p, 0.5) * smoothstep(0.0, 0.4, h);
  float a = (shade * 0.3 + contact * 0.2) * mix(1.0, 1.7, night);
  a += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  result = vec4(shadow * a, a);
}`;

const SUN = [-0.46, 0.8, 0.38].map((v) => v / Math.hypot(0.46, 0.8, 0.38));

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) || "shader");
  return made;
}

// A cube whose edges can be rounded: each point knows its corner, and which way it faces.
function roundedBox(steps = 4) {
  const line = [];
  for (const side of [-1, 1]) for (let i = 0; i <= steps; i++) line.push([side < 0 ? i / steps - 1 : i / steps, side]);
  const points = [];
  const triangles = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const face of [-1, 1]) {
      const first = points.length / 6;
      for (const [v, vSide] of line) {
        for (const [u, uSide] of line) {
          const corner = [];
          const normal = [];
          [corner[axis], corner[(axis + 1) % 3], corner[(axis + 2) % 3]] = [face, uSide, vSide];
          [normal[axis], normal[(axis + 1) % 3], normal[(axis + 2) % 3]] = [face, Math.tan((u * Math.PI) / 4), Math.tan((v * Math.PI) / 4)];
          const length = Math.hypot(...normal);
          points.push(...corner, ...normal.map((x) => x / length));
        }
      }
      const n = line.length;
      for (let j = 0; j < n - 1; j++) {
        for (let i = 0; i < n - 1; i++) {
          const a = first + j * n + i;
          const [b, c, d] = [a + 1, a + n, a + n + 1];
          triangles.push(...(face > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
        }
      }
    }
  }
  return [new Float32Array(points), new Uint16Array(triangles)];
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

// The directions right, up and towards the viewer, for a camera that is turned and tilted.
export function axes(turn, tilt) {
  const back = [Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)];
  const right = unit(cross([0, 1, 0], back));
  return [right, cross(back, right), back];
}

// Looks at a point from a distance.
export function look({ target, turn, tilt, far }, ratio) {
  const [right, up, back] = axes(turn, tilt);
  const eye = target.map((v, i) => v + back[i] * far);
  const zoom = 4.2; // a long lens, so that the blocks hardly distort
  const [near, end] = [1, 200];
  const rows = [
    [...right.map((v) => (v * zoom) / ratio), 0],
    [...up.map((v) => v * zoom), 0],
    [...back.map((v) => (-v * (end + near)) / (end - near)), (-2 * end * near) / (end - near)],
    [...back.map((v) => -v), 0],
  ];
  const matrix = new Float32Array(16);
  rows.forEach((row, r) => {
    for (let c = 0; c < 3; c++) matrix[c * 4 + r] = row[c];
    matrix[12 + r] = row[3] - dot(row, eye);
  });
  return matrix;
}

export function project(matrix, [x, y, z]) {
  const at = (r) => matrix[r] * x + matrix[4 + r] * y + matrix[8 + r] * z + matrix[12 + r];
  const w = at(3);
  return [0.5 + at(0) / w / 2, 0.5 - at(1) / w / 2];
}

export function createRenderer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const [boxes, shadows, glows] = [[BOX_SHADER, BOX_COLOR], [SHADOW_SHADER, SHADOW_COLOR], [GLOW_SHADER, GLOW_COLOR]].map((pair) => program(gl, ...pair));
  const buffer = (kind, data) => {
    const made = gl.createBuffer();
    gl.bindBuffer(kind, made);
    if (data) gl.bufferData(kind, data, gl.STATIC_DRAW);
    return made;
  };
  const layout = (owner, parts, each) => {
    const stride = parts.reduce((sum, [, size]) => sum + size, 0) * 4;
    let offset = 0;
    for (const [name, size] of parts) {
      const place = gl.getAttribLocation(owner, name);
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(place, each);
      offset += size * 4;
    }
  };
  // A trail dot is a few pixels across. Give it a simpler mesh than a server.
  function shape(steps) {
    const [points, triangles] = roundedBox(steps);
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    buffer(gl.ARRAY_BUFFER, points);
    layout(boxes, [["corner", 3], ["normal", 3]], 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    const data = buffer(gl.ARRAY_BUFFER);
    layout(boxes, [["center", 3], ["half_size", 3], ["radius", 1], ["color", 3], ["lamp", 1]], 1);
    return { array, data, count: triangles.length };
  }
  const block = shape(4);
  const dot = shape(2);

  const shadowShape = gl.createVertexArray();
  gl.bindVertexArray(shadowShape);
  buffer(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  layout(shadows, [["at", 2]], 0);
  const shadowData = buffer(gl.ARRAY_BUFFER);
  layout(shadows, [["place", 4], ["rise", 2]], 1);
  const glowShape = gl.createVertexArray();
  gl.bindVertexArray(glowShape);
  buffer(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  layout(glows, [["at", 2]], 0);
  const glowData = buffer(gl.ARRAY_BUFFER);
  layout(glows, [["spot", 4], ["color", 3]], 1);
  gl.bindVertexArray(null);

  const uniforms = (owner, matrix, look) => {
    gl.useProgram(owner);
    gl.uniformMatrix4fv(gl.getUniformLocation(owner, "camera"), false, matrix);
    gl.uniform3fv(gl.getUniformLocation(owner, "sun"), SUN);
    gl.uniform3fv(gl.getUniformLocation(owner, "shade"), look.shade);
    gl.uniform3fv(gl.getUniformLocation(owner, "shadow"), look.shadow);
    gl.uniform3fv(gl.getUniformLocation(owner, "on"), look.on);
    gl.uniform3fv(gl.getUniformLocation(owner, "stop"), look.stop);
    gl.uniform3fv(gl.getUniformLocation(owner, "right"), look.right);
    gl.uniform3fv(gl.getUniformLocation(owner, "up"), look.up);
    gl.uniform1f(gl.getUniformLocation(owner, "night"), look.night);
  };

  return {
    resize() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const [w, h] = [Math.round(canvas.clientWidth * scale), Math.round(canvas.clientHeight * scale)];
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
      return w / Math.max(h, 1);
    },
    // trays, solid and trails: 11 numbers for each box. ground and raised: 6 for each shadow, on the floor and on the tray. halos: 7 for each light.
    draw(matrix, { trays, solid, ground, raised, trails, halos }, look) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const box = (list, mesh = block) => {
        if (!list.length) return;
        uniforms(boxes, matrix, look);
        gl.enable(gl.DEPTH_TEST);
        gl.bindVertexArray(mesh.array);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.data);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.DYNAMIC_DRAW);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, list.length / 11);
      };
      const shadow = (list) => {
        if (!list.length) return;
        uniforms(shadows, matrix, look);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.bindVertexArray(shadowShape);
        gl.bindBuffer(gl.ARRAY_BUFFER, shadowData);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length / 6);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      };
      shadow(ground);
      box(trays);
      shadow(raised);
      box(solid);
      box(trails, dot);
      if (halos.length) {
        uniforms(glows, matrix, look);
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        gl.bindVertexArray(glowShape);
        gl.bindBuffer(gl.ARRAY_BUFFER, glowData);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(halos), gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, halos.length / 7);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    },
  };
}
