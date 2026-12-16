// Flowing currents: a quiet WebGL glow that drifts around one corner of each
// active stream card, echoing the three converging lines of the Streams mark.
//
// One shared canvas sits over the panel without catching clicks. Each card
// gets its own corner, direction and rhythm, derived from its id, so a card
// looks the same every time the panel redraws. Reduced motion shows a still
// current; a hidden panel stops drawing entirely.

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_view;      // drawn area in CSS px (card plus margin on each side)
uniform vec2 u_size;      // card size in CSS px
uniform float u_margin;
uniform float u_radius;
uniform float u_time;
uniform float u_seed;
uniform float u_motion;   // 0 for reduced motion
uniform float u_alpha;
uniform vec2 u_corner;    // 1.0 means mirror that axis
uniform float u_dir;      // which way the pulse travels around the corner
uniform vec3 u_base;
uniform vec3 u_glow;

float roundedBox(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
    // Card-local CSS px, origin at the card's top-left.
    vec2 px = vec2(v_uv.x, 1.0 - v_uv.y) * u_view - u_margin;
    float edge = roundedBox(px - u_size * 0.5, u_size * 0.5, u_radius);

    // Fold so the chosen corner is at the origin with the card toward +x, +y.
    vec2 q = mix(px, u_size - px, u_corner);
    float along = (q.x - q.y) * u_dir;   // distance travelled around the corner
    float reach = min(170.0, min(u_size.x, u_size.y) * 1.15);
    float fade = 1.0 - smoothstep(reach * 0.3, reach, length(q));

    float t = u_time * u_motion;
    float light = 0.0;
    float pulseLight = 0.0;
    for (int i = 0; i < 3; i++) {
        float fi = float(i);
        // Three currents that drift apart and back together, like the mark.
        float breathe = 0.5 + 0.5 * sin(along * 0.03 + u_seed * 6.2831 + fi * 1.9 + t * 0.22);
        float offset = (fi - 1.0) * 3.6 * breathe - 1.2;
        float d = abs(edge - offset);
        float line = exp(-d * d / 0.55) * 0.55 + exp(-d / 3.2) * 0.09;

        // A slow packet of light travels along each current, then rests.
        float period = 8.5 + fi * 1.4 + u_seed * 4.0;
        float phase = fract(t / period + u_seed + fi * 0.27);
        float head = mix(-reach, reach, phase / 0.65);
        float pulse = step(phase, 0.65) * exp(-pow((along - head) / (reach * 0.2), 2.0)) * u_motion;

        light += line * (0.26 + 1.25 * pulse);
        pulseLight += line * pulse;
    }

    float a = clamp(light * fade * u_alpha, 0.0, 1.0);
    vec3 color = mix(u_base, u_glow, clamp(pulseLight * 1.6, 0.0, 1.0));
    gl_FragColor = vec4(color * a, a);
}`;

const MARGIN = 14;
const RADIUS = 10;
const FRAME_MS = 1000 / 30;

// Light: Current deepening toward a clear teal. Dark: Sage brightening to Foam.
const PALETTES = {
    light: { base: [0.263, 0.482, 0.494], glow: [0.29, 0.6, 0.6], alpha: 0.62 },
    dark: { base: [0.647, 0.769, 0.714], glow: [0.86, 0.93, 0.9], alpha: 0.78 },
};

/** A stable number in [0, 1) for a string, so each card keeps its own look. */
function hash(text, salt = 0) {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 100000) / 100000;
}

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ enabled: boolean, isDark: () => boolean, targets: () => Iterable<HTMLElement> }} options
 */
export function startCurrents(canvas, options) {
    const noop = { refresh() {}, setEnabled() {} };
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
    if (!gl) return noop;

    let program;
    try {
        program = gl.createProgram();
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch {
        return noop;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);

    const uniform = Object.fromEntries(
        ["u_view", "u_size", "u_margin", "u_radius", "u_time", "u_seed", "u_motion", "u_alpha", "u_corner", "u_dir", "u_base", "u_glow"].map(
            (name) => [name, gl.getUniformLocation(program, name)],
        ),
    );

    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let enabled = options.enabled;
    let frame = 0;
    let lastDraw = 0;
    const started = performance.now();

    function resize() {
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.round(innerWidth * ratio);
        const height = Math.round(innerHeight * ratio);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        return ratio;
    }

    function draw(now) {
        const ratio = resize();
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);

        const targets = enabled ? [...options.targets()] : [];
        if (targets.length === 0) return false;

        const palette = options.isDark() ? PALETTES.dark : PALETTES.light;
        const motion = reducedMotion.matches ? 0 : 1;
        gl.uniform1f(uniform.u_margin, MARGIN);
        gl.uniform1f(uniform.u_radius, RADIUS);
        gl.uniform1f(uniform.u_time, (now - started) / 1000);
        gl.uniform1f(uniform.u_motion, motion);
        gl.uniform1f(uniform.u_alpha, palette.alpha);
        gl.uniform3fv(uniform.u_base, palette.base);
        gl.uniform3fv(uniform.u_glow, palette.glow);

        for (const card of targets) {
            const rect = card.getBoundingClientRect();
            if (rect.bottom < -MARGIN || rect.top > innerHeight + MARGIN || rect.width === 0) continue;
            const id = card.dataset.id ?? "";
            const corner = Math.floor(hash(id, 1) * 4);
            const x = Math.round((rect.left - MARGIN) * ratio);
            const y = Math.round((innerHeight - rect.bottom - MARGIN) * ratio);
            const w = Math.round((rect.width + MARGIN * 2) * ratio);
            const h = Math.round((rect.height + MARGIN * 2) * ratio);
            gl.viewport(x, y, w, h);
            gl.scissor(x, y, w, h);
            gl.uniform2f(uniform.u_view, rect.width + MARGIN * 2, rect.height + MARGIN * 2);
            gl.uniform2f(uniform.u_size, rect.width, rect.height);
            gl.uniform1f(uniform.u_seed, hash(id, 2));
            gl.uniform2f(uniform.u_corner, corner & 1, corner >> 1);
            gl.uniform1f(uniform.u_dir, hash(id, 3) < 0.5 ? -1 : 1);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        return motion === 1;
    }

    // Animate only while something is moving and the panel is visible; a
    // still frame is redrawn on demand otherwise (layout, theme, scroll).
    function loop(now) {
        frame = 0;
        if (document.hidden) return;
        if (now - lastDraw >= FRAME_MS) {
            lastDraw = now;
            if (!draw(now)) return;
        }
        frame = requestAnimationFrame(loop);
    }

    function refresh() {
        if (frame) return;
        frame = requestAnimationFrame((now) => {
            lastDraw = 0;
            loop(now);
        });
    }

    for (const target of [window, document]) {
        target.addEventListener(target === window ? "resize" : "visibilitychange", refresh);
    }
    addEventListener("scroll", refresh, { passive: true });
    reducedMotion.addEventListener("change", refresh);
    new ResizeObserver(refresh).observe(document.body);
    canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => location.reload());

    refresh();
    return {
        refresh,
        setEnabled(value) {
            enabled = value;
            refresh();
        },
    };
}
