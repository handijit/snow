const BALL_VERTEX = `
attribute vec2 corner;
varying vec2 point;
uniform float extent;
void main() {
  point = vec2(corner.x, -corner.y) * extent;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const BALL_FRAGMENT = `
precision highp float;
varying vec2 point;
uniform mat3 turn;
uniform float radius;
uniform float cssRadius;
uniform vec3 snow;
uniform vec3 shade;
float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z) * 2.0 - 1.0;
}
vec4 noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 du = 6.0 * f * (1.0 - f);
  float a = hash(i);
  float b = hash(i + vec3(1.0, 0.0, 0.0));
  float c = hash(i + vec3(0.0, 1.0, 0.0));
  float d = hash(i + vec3(1.0, 1.0, 0.0));
  float e = hash(i + vec3(0.0, 0.0, 1.0));
  float g = hash(i + vec3(1.0, 0.0, 1.0));
  float h = hash(i + vec3(0.0, 1.0, 1.0));
  float k = hash(i + vec3(1.0, 1.0, 1.0));
  vec4 left = vec4(a, c, e, h);
  vec4 right = vec4(b, d, g, k);
  vec4 row = mix(left, right, u.x);
  vec4 rowSlope = (right - left) * du.x;
  vec2 plane = mix(row.xz, row.yw, u.y);
  vec2 planeX = mix(rowSlope.xz, rowSlope.yw, u.y);
  vec2 planeY = (row.yw - row.xz) * du.y;
  return vec4(
    mix(plane.x, plane.y, u.z),
    mix(planeX.x, planeX.y, u.z),
    mix(planeY.x, planeY.y, u.z),
    (plane.y - plane.x) * du.z
  );
}
void main() {
  float reach = length(point);
  vec2 edge = point / max(reach, 0.0001);
  vec3 rimPoint = vec3(edge, 0.0) * turn;
  float rim = 1.0 + noise(rimPoint * 2.1 + 40.0).x * 0.05
    + noise(rimPoint * 6.0 + 20.0).x * 0.026
    + noise(rimPoint * 17.0 + 60.0).x * 0.011;
  float alpha = clamp((rim - reach) * radius + 0.5, 0.0, 1.0);
  if (alpha <= 0.0) discard;
  vec2 flatPoint = point / rim;
  vec3 normal = vec3(flatPoint, sqrt(max(0.0, 1.0 - dot(flatPoint, flatPoint))));
  vec3 local = normal * turn;
  vec4 bumps = noise(local * 2.6 + 40.0) * 0.42;
  bumps += noise(local * 6.5 + 20.0) * 0.32;
  bumps += noise(local * 15.0 + 60.0) * 0.24;
  bumps += noise(local * 34.0 + 80.0) * 0.17 * smoothstep(14.0, 34.0, cssRadius);
  bumps += noise(local * 78.0 + 10.0) * 0.12 * smoothstep(36.0, 80.0, cssRadius);
  vec3 bent = normalize(normal - (turn * bumps.yzw) * 0.36);
  vec3 sun = normalize(vec3(-0.45, -0.74, 0.62));
  float wrapped = clamp((dot(bent, sun) + 0.38) / 1.3, 0.0, 1.0);
  float form = clamp((dot(normal, sun) + 0.55) / 1.45, 0.0, 1.0);
  float light = wrapped * mix(0.72, 1.0, form);
  light += max(0.0, bent.y) * 0.10 + (1.0 - normal.z) * 0.05;
  float cavity = clamp(0.96 + bumps.x * 0.5, 0.62, 1.0);
  float glint = step(0.93, hash(floor(local * cssRadius * 1.1) + 7.0)) * 0.10 * wrapped;
  float tone = clamp(light * cavity + glint, 0.0, 1.0);
  vec3 color = mix(shade, snow, vec3(tone, pow(tone, 0.95), pow(tone, 0.86)));
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export { BALL_FRAGMENT, BALL_VERTEX };
