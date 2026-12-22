#version 140
#include "/render/materials/fog.glsl"
in highp vec2 var_uv;
in mediump vec3 var_light;
in mediump float var_fog;
out vec4 out_color;
uniform mediump sampler2D tex0;
void main() { out_color = vec4(tuk_shade(texture(tex0, var_uv).rgb, var_light, var_fog), 1.0); }
