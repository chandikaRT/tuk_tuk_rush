#ifndef TUK_FOG
#define TUK_FOG
vec3 tuk_shade(vec3 srgb, vec3 light, float fog)
{
    vec3 c = srgb * sqrt(light);          // same as squaring, lighting and taking the root (gamma 2)
    return mix(c, vec3(0.965, 0.863, 0.706), fog);
}
#endif
