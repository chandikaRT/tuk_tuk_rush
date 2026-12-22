#version 140
// The tuk model's yellow panels repainted in each racer's colour; black trim and shading are kept.
#include "/render/materials/fog.glsl"
#include "/render/materials/shadow.glsl"
in highp vec2 var_uv;
in mediump vec3 var_light;
in mediump vec3 var_sun;
in highp vec3 var_shadow;
in mediump float var_fog;
out vec4 out_color;
uniform mediump sampler2D tex0;
uniform fs_uniforms { mediump vec4 paint; highp vec4 shade; };
void main()
{
    vec4 c = texture(tex0, var_uv);
    if (c.a < 0.5) discard;
    vec3 t = c.rgb / c.a;
    float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
    float d = hi - lo;
    // Yellow: red and green high, blue low, green between half and all of the red
    float yellow = step(0.08, d) * step(0.3, d / max(hi, 0.001)) * step(t.b, t.g) * step(t.b, t.r) * smoothstep(0.42, 0.52, (t.g - lo) / max(d, 0.001));
    t = mix(t, paint.rgb * clamp(hi * 1.15, 0.0, 1.2), yellow);
    out_color = vec4(tuk_shade(t, var_light + var_sun * tuk_lit(var_shadow, shade), var_fog), 1.0);
}
