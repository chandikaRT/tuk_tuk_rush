#version 140
// Sunset, sun and Colombo's skyline, turning as the road bends.
in highp vec2 var_ndc;
out vec4 out_color;
uniform mediump sampler2D tex_sky;
uniform mediump sampler2D tex_line;
uniform fs_uniforms { highp vec4 view; highp vec4 line; };   // heading (radians), horizon height (-1..1), tan(half width), tan(half height)
void main()
{
    float a = view.x + atan(var_ndc.x * view.z);
    float up = (var_ndc.y - view.y) * view.w;                 // height above the horizon, as a slope
    vec3 c = texture(tex_sky, vec2(a / 2.1 + 0.5, clamp(up * 2.1, 0.01, 0.99))).rgb;
    float y = up / 0.3;
    if (y > 0.0 && y < 1.0) { vec4 s = texture(tex_line, vec2(a / 1.6, y)); c = mix(c, s.rgb / max(s.a, 0.01), s.a * 0.75 * line.x); }
    c = mix(vec3(0.965, 0.863, 0.706), c, smoothstep(-0.01, 0.10, up));
    out_color = vec4(c, 1.0);
}
