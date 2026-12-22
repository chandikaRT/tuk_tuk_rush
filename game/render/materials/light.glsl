// The web version's sunset light: warm sky above, brown bounce from the ground, low sun.
// Values are linear light, already divided by pi as three.js does.
#ifndef TUK_LIGHT
#define TUK_LIGHT
// From the sky and the ground, which reaches everywhere, and from the sun, which shadows keep out
vec3 tuk_sky(vec3 n) { return mix(vec3(0.150, 0.116, 0.084), vec3(0.560, 0.494, 0.392), n.y * 0.5 + 0.5); }
vec3 tuk_sun(vec3 n) { return max(dot(n, vec3(-0.22, 0.86, 0.46)), 0.0) * vec3(0.780, 0.550, 0.290); }
#endif
