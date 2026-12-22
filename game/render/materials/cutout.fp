#version 140
#include "/render/materials/fog.glsl"
#include "/render/materials/shadow.glsl"
in highp vec2 var_uv;
in mediump vec3 var_light;
in mediump vec3 var_sun;
in highp vec3 var_shadow;
in mediump float var_fog;
out vec4 out_color;
uniform mediump sampler2D tex0;
uniform fs_uniforms { highp vec4 shade; };
void main()
{
    vec4 c = texture(tex0, var_uv);
    if (c.a < 0.5) discard;
    out_color = vec4(tuk_shade(c.rgb / c.a, var_light + var_sun * tuk_lit(var_shadow, shade), var_fog), 1.0);   // textures are premultiplied
}
