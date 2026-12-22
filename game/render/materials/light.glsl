// The web version's sunset light: warm sky above, brown bounce from the ground, low sun.
// Values are linear light, already divided by pi as three.js does.
#ifndef TUK_LIGHT
#define TUK_LIGHT
vec3 tuk_light(vec3 n)
{
    vec3 hemi = mix(vec3(0.129, 0.099, 0.068), vec3(0.509, 0.444, 0.343), n.y * 0.5 + 0.5);
    float sun = max(dot(n, vec3(-0.518, 0.829, 0.207)), 0.0);
    return hemi + sun * vec3(0.700, 0.486, 0.247);
}
#endif
