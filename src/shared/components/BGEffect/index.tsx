import React, { useEffect, useRef, useCallback } from 'react';
import styles from './BGEffect.module.scss';

export interface FaultyTerminalProps extends React.HTMLAttributes<HTMLDivElement> {
  scale?: number;
  digitSize?: number;
  timeScale?: number;
  scanlineIntensity?: number;
  glitchAmount?: number;
  flickerAmount?: number;
  noiseAmp?: number;
  tint?: string;
  mouseReact?: boolean;
  mouseStrength?: number;
  pageLoadAnimation?: boolean;
  brightness?: number;
  maxFPS?: number;
}

const vertexShader = `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragmentShader = `
precision mediump float;

varying vec2 vUv;
uniform float iTime;
uniform vec3 iResolution;
uniform float uScale;
uniform float uDigitSize;
uniform float uScanlineIntensity;
uniform float uGlitchAmount;
uniform float uFlickerAmount;
uniform float uNoiseAmp;
uniform vec3 uTint;
uniform vec2 uMouse;
uniform float uMouseStrength;
uniform float uUseMouse;
uniform float uPageLoadProgress;
uniform float uUsePageLoadAnimation;
uniform float uBrightness;

float time;

float hash21(vec2 p){
  p = fract(p * 234.56);
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  return sin(p.x * 10.0) * sin(p.y * (3.0 + sin(time * 0.091))) + 0.2;
}

float fbm(vec2 p){
  p *= 1.1;
  float f = 0.0;
  f += 0.5 * uNoiseAmp * noise(p);
  p = p * 2.0 + vec2(time * 0.02);
  f += 0.227 * uNoiseAmp * noise(p);
  return f;
}

float pattern(vec2 p) {
  vec2 q = vec2(fbm(p + vec2(1.0)), fbm(p + vec2(6.2)));
  return fbm(p + 2.0 * q);
}

float digit(vec2 p){
    float aspect = iResolution.x / iResolution.y;
    p.x *= aspect;

    vec2 grid = vec2(30.0);
    vec2 s = floor(p * grid) / grid;
    p = p * grid;
    
    float intensity = pattern(s * 0.1) * 1.3 - 0.03;
    
    if(uUseMouse > 0.5){
        vec2 mouseWorld = uMouse * uScale;
        mouseWorld.x *= aspect;
        float distToMouse = distance(s, mouseWorld);
        float mouseInfluence = exp(-distToMouse * 8.0) * uMouseStrength * 10.0;
        intensity += mouseInfluence;
        float ripple = sin(distToMouse * 20.0 - iTime * 5.0) * 0.1 * mouseInfluence;
        intensity += ripple;
    }
    
    if(uUsePageLoadAnimation > 0.5){
        float cellRandom = fract(sin(dot(s, vec2(12.9898, 78.233))) * 43758.5453);
        float cellDelay = cellRandom * 0.8;
        float cellProgress = clamp((uPageLoadProgress - cellDelay) / 0.2, 0.0, 1.0);
        float fadeAlpha = smoothstep(0.0, 1.0, cellProgress);
        intensity *= fadeAlpha;
    }
    
    p = fract(p) * uDigitSize;
    
    float px5 = p.x * 5.0;
    float py5 = (1.0 - p.y) * 5.0;
    float x = fract(px5);
    float y = fract(py5);
    
    float i = floor(py5) - 2.0;
    float j = floor(px5) - 2.0;
    float n = i * i + j * j;
    float f = n * 0.0625;
    
    float isOn = step(0.1, intensity - f);
    float brightness = isOn * (0.2 + y * 0.8) * (0.75 + x * 0.25);
    
    return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0) * brightness;
}

float onOff(float a, float b, float c){
  return step(c, sin(iTime + a * cos(iTime * b))) * uFlickerAmount;
}

float displace(vec2 look){
    float y = look.y - mod(iTime * 0.25, 1.0);
    float window = 1.0 / (1.0 + 50.0 * y * y);
    return sin(look.y * 20.0 + iTime) * 0.0125 * onOff(4.0, 2.0, 0.8) * (1.0 + cos(iTime * 60.0)) * window;
}

void main() {
    time = iTime * 0.333;
    vec2 p = vUv * uScale;
    
    // Scanlines
    float bar = step(mod(p.y + time * 20.0, 1.0), 0.2) * 0.4 + 1.0;
    bar *= uScanlineIntensity;
    
    // Glitch displacement
    float displacement = displace(p);
    p.x += displacement * uGlitchAmount;
    
    // Get digit pattern
    float middle = digit(p);
    
    // Simple blur for glow
    float sum = digit(p + vec2(0.002, 0.0)) + digit(p - vec2(0.002, 0.0)) + 
                digit(p + vec2(0.0, 0.002)) + digit(p - vec2(0.0, 0.002));
    
    vec3 col = vec3(0.9) * middle + sum * 0.025 * bar;
    
    // Calculate alpha BEFORE applying tint (based on pattern brightness)
    float alpha = max(col.r, max(col.g, col.b));
    
    col *= uTint;
    col *= uBrightness;
    
    gl_FragColor = vec4(col, alpha);
}
`;

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const num = parseInt(h, 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export default function FaultyTerminal({
  scale = 1.5,
  digitSize = 2,
  timeScale = 1,
  scanlineIntensity = 0.2,
  glitchAmount = 1,
  flickerAmount = 0.4,
  noiseAmp = 0.7,
  tint = '#ffffff',
  mouseReact = true,
  mouseStrength = 0.5,
  pageLoadAnimation = true,
  brightness = 0.3,
  maxFPS = 30,
  className,
  style,
  ...rest
}: FaultyTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<any>(null);
  const programRef = useRef<any>(null);
  const mouseRef = useRef({ x: 0.5, y: 0.5 });
  const smoothMouseRef = useRef({ x: 0.5, y: 0.5 });
  const loadAnimationStartRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const pausedTimeRef = useRef<number>(0);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const ctn = containerRef.current;
    if (!ctn || !mouseReact) return;
    const rect = ctn.getBoundingClientRect();
    mouseRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: 1 - (e.clientY - rect.top) / rect.height
    };
  }, [mouseReact]);

  useEffect(() => {
    const ctn = containerRef.current;
    if (!ctn) return;

    // Reset timing refs on mount
    startTimeRef.current = 0;
    pausedTimeRef.current = 0;

    // Create WebGL context directly
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      console.error('WebGL not supported');
      return;
    }

    // Clear with transparent background
    gl.clearColor(0, 0, 0, 0);

    // Create shaders
    const createShader = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vertShader = createShader(gl.VERTEX_SHADER, vertexShader);
    const fragShader = createShader(gl.FRAGMENT_SHADER, fragmentShader);
    
    if (!vertShader || !fragShader) return;

    // Create program
    const program = gl.createProgram();
    if (!program) return;
    
    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);
    
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(program));
      return;
    }

    gl.useProgram(program);
    programRef.current = program;

    // Create triangle geometry
    const positions = new Float32Array([
      -1, -1, 0, 0,
      3, -1, 2, 0,
      -1, 3, 0, 2
    ]);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const positionLoc = gl.getAttribLocation(program, 'position');
    const uvLoc = gl.getAttribLocation(program, 'uv');

    gl.enableVertexAttribArray(positionLoc);
    gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);

    // Get uniform locations
    const uniforms = {
      iTime: gl.getUniformLocation(program, 'iTime'),
      iResolution: gl.getUniformLocation(program, 'iResolution'),
      uScale: gl.getUniformLocation(program, 'uScale'),
      uDigitSize: gl.getUniformLocation(program, 'uDigitSize'),
      uScanlineIntensity: gl.getUniformLocation(program, 'uScanlineIntensity'),
      uGlitchAmount: gl.getUniformLocation(program, 'uGlitchAmount'),
      uFlickerAmount: gl.getUniformLocation(program, 'uFlickerAmount'),
      uNoiseAmp: gl.getUniformLocation(program, 'uNoiseAmp'),
      uTint: gl.getUniformLocation(program, 'uTint'),
      uMouse: gl.getUniformLocation(program, 'uMouse'),
      uMouseStrength: gl.getUniformLocation(program, 'uMouseStrength'),
      uUseMouse: gl.getUniformLocation(program, 'uUseMouse'),
      uPageLoadProgress: gl.getUniformLocation(program, 'uPageLoadProgress'),
      uUsePageLoadAnimation: gl.getUniformLocation(program, 'uUsePageLoadAnimation'),
      uBrightness: gl.getUniformLocation(program, 'uBrightness'),
    };

    // Set initial uniform values
    const tintVec = hexToRgb(tint);
    gl.uniform1f(uniforms.uScale, scale);
    gl.uniform1f(uniforms.uDigitSize, digitSize);
    gl.uniform1f(uniforms.uScanlineIntensity, scanlineIntensity);
    gl.uniform1f(uniforms.uGlitchAmount, glitchAmount);
    gl.uniform1f(uniforms.uFlickerAmount, flickerAmount);
    gl.uniform1f(uniforms.uNoiseAmp, noiseAmp);
    gl.uniform3fv(uniforms.uTint, tintVec);
    gl.uniform2fv(uniforms.uMouse, [0.5, 0.5]);
    gl.uniform1f(uniforms.uMouseStrength, mouseStrength);
    gl.uniform1f(uniforms.uUseMouse, mouseReact ? 1 : 0);
    gl.uniform1f(uniforms.uPageLoadProgress, 0);
    gl.uniform1f(uniforms.uUsePageLoadAnimation, pageLoadAnimation ? 1 : 0);
    gl.uniform1f(uniforms.uBrightness, brightness);

    const resize = () => {
      const w = ctn.offsetWidth || 1;
      const h = ctn.offsetHeight || 1;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform3f(uniforms.iResolution, canvas.width, canvas.height, canvas.width / canvas.height);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(ctn);
    resize();

    let lastFrame = 0;
    const frameInterval = 1000 / maxFPS;
    const timeOffset = Math.random() * 100;
    
    const update = (t: number) => {
      rafRef.current = requestAnimationFrame(update);
      
      // Initialize start time on first frame
      if (startTimeRef.current === 0) {
        startTimeRef.current = t;
      }
      
      if (document.hidden || t - lastFrame < frameInterval) return;
      lastFrame = t;
      
      // Use relative time from start
      const elapsedTime = (t - startTimeRef.current + pausedTimeRef.current) * 0.001;
      gl.uniform1f(uniforms.iTime, (elapsedTime + timeOffset) * timeScale);
      
      if (pageLoadAnimation && loadAnimationStartRef.current === 0) {
        loadAnimationStartRef.current = t;
      }
      if (pageLoadAnimation && loadAnimationStartRef.current > 0) {
        const progress = Math.min((t - loadAnimationStartRef.current) / 2000, 1);
        gl.uniform1f(uniforms.uPageLoadProgress, progress);
      }
      
      if (mouseReact) {
        const damping = 0.12;
        smoothMouseRef.current.x += (mouseRef.current.x - smoothMouseRef.current.x) * damping;
        smoothMouseRef.current.y += (mouseRef.current.y - smoothMouseRef.current.y) * damping;
        gl.uniform2f(uniforms.uMouse, smoothMouseRef.current.x, smoothMouseRef.current.y);
      }
      
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    
    // Handle page visibility changes
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Page is hidden - pause
        pausedTimeRef.current = performance.now() - startTimeRef.current + pausedTimeRef.current;
      } else {
        // Page is visible again - reset start time
        startTimeRef.current = performance.now();
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    rafRef.current = requestAnimationFrame(update);

    ctn.addEventListener('mousemove', handleMouseMove, { passive: true });
    ctn.appendChild(canvas);
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';

    rendererRef.current = { gl, uniforms, tintVec };

    return () => {
      cancelAnimationFrame(rafRef.current);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      ctn.removeEventListener('mousemove', handleMouseMove as any);
      if (canvas.parentElement === ctn) ctn.removeChild(canvas);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    
    const { gl, uniforms } = renderer;
    
    gl.uniform1f(uniforms.uScale, scale);
    gl.uniform1f(uniforms.uDigitSize, digitSize);
    gl.uniform1f(uniforms.uScanlineIntensity, scanlineIntensity);
    gl.uniform1f(uniforms.uGlitchAmount, glitchAmount);
    gl.uniform1f(uniforms.uFlickerAmount, flickerAmount);
    gl.uniform1f(uniforms.uNoiseAmp, noiseAmp);
    gl.uniform1f(uniforms.uMouseStrength, mouseStrength);
    gl.uniform1f(uniforms.uUseMouse, mouseReact ? 1 : 0);
    gl.uniform1f(uniforms.uUsePageLoadAnimation, pageLoadAnimation ? 1 : 0);
    gl.uniform1f(uniforms.uBrightness, brightness);
    
    const tintVec = hexToRgb(tint);
    gl.uniform3fv(uniforms.uTint, tintVec);
  }, [scale, digitSize, scanlineIntensity, glitchAmount, flickerAmount, 
      noiseAmp, mouseStrength, mouseReact, pageLoadAnimation, brightness, tint]);

  return <div ref={containerRef} className={styles.faultyTerminalContainer} style={style} {...rest} />;
}