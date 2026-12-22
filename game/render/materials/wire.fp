#version 140
in mediump float var_alpha;
in mediump float var_edge;
out vec4 out_color;
void main() { out_color = vec4(0.10, 0.09, 0.11, var_alpha * smoothstep(1.0, 0.4, abs(var_edge))); }
