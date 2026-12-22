#ifndef TUK_SHADOW
#define TUK_SHADOW
// How much sun reaches a point: 0 in full shade, 1 in the open. tex_shadow holds how far the sun sees (render/tuk.render_script).
// shade: strength (0 = shadows off), one texel, bias
uniform highp sampler2D tex_shadow;
float tuk_near(highp vec2 uv, highp float z) { return step(z, dot(texture(tex_shadow, uv), vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0))); }
float tuk_lit(highp vec3 p, highp vec4 shade)
{
    if (shade.x <= 0.0) return 1.0;
    float edge = smoothstep(1.0, 0.82, max(abs(p.x), abs(p.y)));      // the sun's picture only covers what's near
    if (edge <= 0.0) return 1.0;
    highp vec2 uv = p.xy * 0.5 + 0.5, at = uv / shade.y - 0.5, f = fract(at);
    highp vec2 o = (floor(at) + 0.5) * shade.y;
    highp float z = p.z * 0.5 + 0.5 - shade.z;
    // Four neighbours, blended, give a soft edge
    float a = mix(tuk_near(o, z), tuk_near(o + vec2(shade.y, 0.0), z), f.x);
    float b = mix(tuk_near(o + vec2(0.0, shade.y), z), tuk_near(o + shade.yy, z), f.x);
    return 1.0 - (1.0 - mix(a, b, f.y)) * edge * shade.x;
}
#endif
