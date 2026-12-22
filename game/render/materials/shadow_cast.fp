#version 140
in highp vec2 var_uv;
in highp float var_far;
out vec4 out_color;
uniform mediump sampler2D tex0;
void main()
{
    if (texture(tex0, var_uv).a < 0.5) discard;           // leaves and painted cut-outs
    highp vec4 e = fract(clamp(var_far, 0.0, 0.9999) * vec4(1.0, 255.0, 65025.0, 16581375.0));
    out_color = e - e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
}
