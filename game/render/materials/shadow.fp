#version 140
in mediump vec2 var_uv;
in mediump float var_fog;
out vec4 out_color;
uniform fs_uniforms { mediump vec4 soft; };        // how dark; lighter when there are real shadows too
void main()
{
    vec2 e = smoothstep(vec2(1.0), vec2(0.55), abs(var_uv));      // soft-edged rectangle
    out_color = vec4(0.05, 0.03, 0.05, soft.x * e.x * e.y * (1.0 - var_fog));
}
