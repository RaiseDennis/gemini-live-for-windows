// Gemini Live's "Borealis" pill glow, ported line for line from the AGSL RuntimeShader in the Google
// app for Android to HLSL (shader model 5) for a SwapChainPanel. Only the language changed: mix/fract
// became lerp/frac, scalar-splat constructors became casts, and the output is cut to the capsule and
// premultiplied, since the panel composites over the desktop where Android's view was clipped.
// The uniforms keep Android's packing; `borealis-uniforms.ts` fills them in the same order.
export const BOREALIS_SHADER = `
cbuffer Borealis : register(b0) {
  float4 uParams[6];
  float4 uBaseColors[3];
  float4 uEdgeColors[5];
  float4 uShadowColor;
  float4 uSurfaceColor;
  float4 uFrame;
};

float4 vs_main(uint id : SV_VertexID) : SV_Position {
  return float4(float2((id << 1) & 2, id & 2) * float2(2, -2) + float2(-1, 1), 0, 1);
}

float3 borealisGradient(float3 c1, float3 c2, float3 c3, float x) {
  float3 g = lerp(c1, c2, smoothstep(0.0, 0.44, x));
  return lerp(g, c3, smoothstep(0.44, 1.0, x));
}

float3 borealisCoreColor(float3 base1, float3 base2, float3 base3, float listeningMix, float x) {
  float3 l1 = float3(143.0, 170.0, 235.0) / 255.0;
  float3 l2 = float3(152.0, 190.0, 237.0) / 255.0;
  return borealisGradient(lerp(base1, l1, listeningMix), lerp(base2, l2, listeningMix),
    lerp(base3, l2, listeningMix), x);
}

// A box with squircle corners: |x|^4 + |y|^4 = r^4 instead of a circle's squares, so the sides run into
// the corners with no visible join. Divided by its slope, it is close to a true distance, which keeps the
// edge and the rim as even as a circle's
float borealisSquircleBoxSD(float2 p, float2 halfSize, float radius) {
  float r = min(radius, min(halfSize.x, halfSize.y));
  float2 q = abs(p) - halfSize + r;
  float2 c = max(q, 0.0) / max(r, 1e-4);
  float2 c2 = c * c;
  float n = sqrt(sqrt(dot(c2, c2)));
  float2 slope = c2 * c / max(n * n * n, 1e-4);
  float corner = (n - 1.0) * r / max(length(slope), 0.8);
  return n > 1e-3 ? corner : min(max(q.x, q.y), 0.0) - r;
}

float borealisDither(float2 pixel) {
  return frac(sin(dot(pixel, float2(12.9898, 78.233))) * 43758.5453) - 0.5;
}

static const float kBlur = 10.0;
static const float kCornerRadius = 55.0;
static const float kHugRadius = 60.0;
static const float kHugInset = 40.0;
static const float kForegroundWidth = 0.6;
static const float kEdgeRectWidth = 0.7;
static const float kBackgroundHeightScale = 1.5;
static const float kEdgeBlurScale = 10.0;
static const float kEdgeBlurMin = 0.55;
static const float kEdgeWaveAmount = 2.0;
static const float kNoiseFrequency = 4.0;
static const float kBaselineAmp0 = 0.18;
static const float kBaselineAmp1 = 0.09;
static const float kBaselineAmp2 = 0.07;
static const float kBelowMix = 0.4;
static const float kProcessingAmplitude = 0.16;
static const float kProcessingFrequency = 8.0;
static const float kNoiseDriftSpeed = 0.1;
static const float kEdgeScrollSpeed = 0.4;
static const float kProcessingSpeed = 5.5;
static const float kHighlightIntensity = 2.0;
static const float kHighlightOffset = 0.29;
static const float kHighlightSoftness = 0.59;
static const float kEdgeSpread = 0.19;
static const float kShadowWidth = 20.0;
static const float kLightIntensity = 0.45;
static const float kFresnel = 0.27;

float random2(float2 uv) {
  return frac(sin(dot(uv, float2(11.31723, 232.2384))) * 73268.6452);
}

float3 hash3(float3 p) {
  float r_xy = random2(float2(p.x, p.y));
  return float3(r_xy, random2(float2(p.y, p.x)), r_xy);
}

float simplex3d(float3 p) {
  const float SKEW = 0.3333333;
  const float UNSKEW = 0.1666667;
  float3 s = floor(p + (p.x + p.y + p.z) * SKEW);
  float3 u = s - (s.x + s.y + s.z) * UNSKEW;
  float3 c0 = p - u;
  float3 en = step((float3)0.0, c0 - c0.yzx);
  float3 offset1 = en * (1.0 - en.zxy);
  float3 offset2 = 1.0 - en.zxy * (1.0 - en);
  float3 offset3 = (float3)1.0;
  float3 c1 = c0 - offset1 + UNSKEW;
  float3 c2 = c0 - offset2 + UNSKEW * 2.0;
  float3 c3 = c0 - offset3 + UNSKEW * 3.0;
  float4 w = max(0.6 - float4(dot(c0, c0), dot(c1, c1), dot(c2, c2), dot(c3, c3)), 0.0);
  float4 nc = float4(dot(hash3(s), c0), dot(hash3(s + offset1), c1), dot(hash3(s + offset2), c2),
    dot(hash3(s + offset3), c3));
  nc *= w * w * w * w;
  return dot((float4)32.0, nc);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / max(edge1 - edge0, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float3 edgeGradient(float3 c1, float3 c2, float3 c3, float3 c4, float3 c5, float u) {
  float x = 1.0 - u;
  float s = kEdgeSpread;
  float3 g = lerp(c1, c2, smootherstep(0.125 - s, 0.125 + s, x));
  g = lerp(g, c3, smootherstep(0.375 - s, 0.375 + s, x));
  g = lerp(g, c4, smootherstep(0.625 - s, 0.625 + s, x));
  g = lerp(g, c5, smootherstep(0.750 - s, 0.750 + s, x));
  return lerp(g, c1, smootherstep(0.875 - s, 0.875 + s, x));
}

float edgeGradientX(float x, float edgeWidth) {
  return (x - 0.5) * (0.7 / max(edgeWidth, 0.05)) + 0.5;
}

float noiseZoneMask(float x, float falloffStart, float falloffSoftness) {
  float ax = abs(x - 0.5) * 2.0;
  float start = clamp(falloffStart, 0.0, 1.2);
  float width = lerp(0.01, 0.85, clamp(falloffSoftness, 0.0, 1.0));
  return 1.0 - smootherstep(start, start + width, ax);
}

float gelHugRise(float x, float start, float radius) {
  if (radius < 1e-5) {
    return 0.0;
  }
  float u = max(0.0, abs(x - 0.5) - clamp(start, 0.0, 1.0) * 0.5);
  float uc = min(u, radius);
  return radius - sqrt(max(radius * radius - uc * uc, 0.0)) +
    max(u - radius, 0.0) * 4.0 * min(radius / 0.02, 1.0);
}

float roundedRectSDF(float2 uv, float2 size, float2 pos, float radius, float heightScale,
                     float sideSoftness) {
  float2 d = abs(uv - pos) - size;
  d.y *= heightScale;
  d.x /= max(sideSoftness, 0.0001);
  d += radius;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
}

float4 screenOver(float4 destination, float4 source) {
  float3 k = source.rgb * source.a;
  return float4(destination.rgb * (1.0 - k) + k * destination.a, destination.a);
}

float4 addOver(float4 destination, float4 source) {
  return float4(min(destination.rgb + source.rgb * source.a, 1.0), destination.a);
}

float4 ps_main(float4 position : SV_Position) : SV_Target {
  float2 fragCoord = position.xy;
  float2 viewportSize = uParams[0].xy;
  float2 topDownUv = fragCoord / max(viewportSize, float2(1.0, 1.0));
  float pointsToPixels = max(uParams[0].z, 0.0001);
  float plateCornerRadius = uParams[0].w;
  float gelTime = uParams[1].x;
  float progress = uParams[1].y;
  float audioLevel = uParams[1].z;
  float noiseDensityRaw = uParams[1].w;
  float processingWave = uParams[2].x;
  float gelHeightRaw = uParams[2].y;
  float gelVoiceRaw = uParams[2].z;
  float haloHeightRaw = uParams[2].w;
  float listeningMix = uParams[3].x;
  float heightScale = uParams[3].y;
  float gelPosRaw = uParams[3].z;
  float bgBlurScale = uParams[3].w;
  float bgNoiseScale = uParams[4].x;
  float sideSoftness = uParams[4].y;
  float waveAmplitudeRaw = uParams[4].z;
  float noiseFalloffStart = uParams[4].w;
  float noiseFalloffSoftness = uParams[5].x;
  float edgeHeightRaw = uParams[5].y;
  float edgeLiftRaw = uParams[5].z;
  float edgeWidthUniform = uParams[5].w;

  float lightAdditive = uBaseColors[0].w;
  float lightAngle = uBaseColors[1].w;
  float rimWidthUniform = uBaseColors[2].w;
  float rimSoftnessUniform = uEdgeColors[0].w;
  float bevelDepth = uEdgeColors[1].w;
  float shadowAmount = uShadowColor.w;
  float lightAlpha = uSurfaceColor.w;

  float resolutionX = max(1.0, viewportSize.x);
  float pointsToUV = pointsToPixels * uFrame.w / resolutionX;
  float aspectY = viewportSize.y / resolutionX;
  float hS = max(heightScale, 0.0001);
  float blur = kBlur * pointsToUV;

  float2 uv = float2(1.0 - topDownUv.x, topDownUv.y * aspectY);
  float hugStart = 1.0 - 2.0 * kHugInset * pointsToUV;
  uv.y += gelHugRise(uv.x, hugStart, kHugRadius * pointsToUV);
  float screenY = uv.y;
  uv.y = aspectY - (aspectY - uv.y) / hS;
  float2 nUv = float2(uv.x, aspectY - uv.y);

  float3 backgroundColor = borealisGradient(
    uBaseColors[0].xyz, uBaseColors[1].xyz, uBaseColors[2].xyz, 1.0 - uv.x);
  float3 foregroundColor = borealisCoreColor(
    uBaseColors[0].xyz, uBaseColors[1].xyz, uBaseColors[2].xyz, listeningMix, 1.0 - uv.x);
  float4 outputColor = float4(backgroundColor, 0.0);

  float noiseDensity = noiseDensityRaw * 0.5;
  float zoneMask = noiseZoneMask(uv.x, noiseFalloffStart, noiseFalloffSoftness);

  float cornerRadius = kCornerRadius * pointsToUV;
  float gelPosition = gelPosRaw * pointsToUV;
  float gelVoice = gelVoiceRaw * pointsToUV;
  float gelHeight = gelHeightRaw * pointsToUV - gelVoice * (1.0 - zoneMask);
  float gelWaveAmp = waveAmplitudeRaw * pointsToUV;
  float edgeHeight = edgeHeightRaw * pointsToUV;

  float3 colorEdgeColor = edgeGradient(
    uEdgeColors[0].xyz, uEdgeColors[1].xyz, uEdgeColors[2].xyz,
    uEdgeColors[3].xyz, uEdgeColors[4].xyz,
    frac(edgeGradientX(1.0 - uv.x, edgeWidthUniform) - gelTime * kEdgeScrollSpeed));

  float baseUvx = uv.x - noiseDensity * 0.5;
  float baseLineWaveNoise =
    sin(baseUvx * noiseDensity * 30.0) * (gelWaveAmp * kBaselineAmp0) * sin(gelTime) +
    sin(baseUvx * noiseDensity * 15.0) * (gelWaveAmp * kBaselineAmp1) * sin(gelTime + 1.0) +
    sin(baseUvx * noiseDensity * 20.0) * (gelWaveAmp * kBaselineAmp2) * sin(gelTime + 2.0);

  float wNoise = simplex3d(float3(
    baseUvx * (noiseDensity * kNoiseFrequency) - gelTime * kNoiseDriftSpeed,
    nUv.y * 0.1 * (noiseDensity * kNoiseFrequency),
    gelTime)) * gelWaveAmp * audioLevel;

  wNoise = lerp(wNoise,
    wNoise + sin(uv.x * kProcessingFrequency + gelTime * kProcessingSpeed) * gelWaveAmp * kProcessingAmplitude,
    processingWave);
  wNoise = lerp(-wNoise * kBelowMix, wNoise, step(gelPosition, nUv.y));
  wNoise = (baseLineWaveNoise + wNoise) * zoneMask;

  float bgBlur = blur * bgBlurScale;
  float haloLine = (haloHeightRaw - 6.0 * audioLevel * (1.0 - zoneMask)) * pointsToUV;
  float edgeBlur = blur * kEdgeBlurScale;
  float blurG = blur / hS;
  float bgBlurG = bgBlur / hS;
  float edgeBlurG = edgeBlur / hS;
  float edgeDensity = noiseDensity * 1.5;
  float edgeLift = edgeLiftRaw * pointsToUV;
  float colorEdgeHeight = edgeHeight + edgeLift +
    (kEdgeWaveAmount * zoneMask) * (
      (sin(uv.x * edgeDensity * 1.0 + gelTime * 2.0) - 0.5) * edgeHeight +
      (cos(uv.x * edgeDensity * 12.0 + (-gelTime + 1.0) * 1.5) - 0.5) * edgeHeight +
      (sin(uv.x * edgeDensity * 8.0 + (-gelTime + 10.0) * 3.0) - 0.5) * edgeHeight);

  float ext = hS < 1.0 ? max(1.0, (2.0 * aspectY + blur + bgBlur + edgeBlur) / hS) : 1.0;

  float bgHeight = haloLine * (3.0 - kBackgroundHeightScale);
  float bgSd = roundedRectSDF(nUv,
    float2(kForegroundWidth + bgBlur * 0.5, ext - bgBlurG * 0.5 + wNoise * bgNoiseScale),
    float2(0.5, ext + bgHeight + gelPosition), cornerRadius, hS, sideSoftness);
  float backgroundMask = smoothstep(0.0, max(bgBlur, 1e-5), bgSd);

  float fgSd = roundedRectSDF(nUv,
    float2(kForegroundWidth + blur * 0.5, ext - blurG * 0.5 + wNoise),
    float2(0.5, ext + gelHeight + gelPosition), cornerRadius, hS, sideSoftness);
  float foregroundMask = smoothstep(0.0, max(blur, 1e-5), fgSd);

  float edgeW = lerp(edgeBlur, edgeBlur * 0.75, colorEdgeHeight) * (kEdgeBlurMin / 0.75);
  float edgeSd = roundedRectSDF(nUv,
    float2(kEdgeRectWidth + edgeBlur * 0.5, ext - edgeBlurG * 0.5 + wNoise),
    float2(0.5, ext + gelHeight + colorEdgeHeight + gelPosition), cornerRadius, hS, sideSoftness);
  float colorEdgeMask = smoothstep(0.0, max(edgeW, 1e-5), edgeSd);

  outputColor = lerp(outputColor, float4(backgroundColor, 1.0), backgroundMask);
  outputColor = lerp(outputColor, float4(colorEdgeColor, 1.0), colorEdgeMask);
  outputColor = lerp(outputColor, float4(foregroundColor, 1.0), foregroundMask);

  float highlightY = aspectY - screenY;
  float hNoise = simplex3d(float3(
    (uv.x + wNoise * 0.5) * (0.8 + noiseDensity),
    highlightY * (3.0 + noiseDensity) - gelTime * 0.2,
    gelTime * 0.5 + uv.x * (0.1 + processingWave))) + kHighlightOffset;
  hNoise *= hNoise;
  hNoise = lerp(0.0, hNoise, max(colorEdgeMask, foregroundMask));
  float highlight = hNoise * kHighlightIntensity;
  hNoise = lerp(smoothstep(0.0, 1.0, highlight), clamp(sqrt(max(highlight, 0.0)) * 0.85, 0.0, 1.0),
    kHighlightSoftness) * zoneMask;

  float3 blendRgb = clamp((float3)hNoise * foregroundColor, 0.0, 1.0);
  outputColor.rgb = 1.0 - ((1.0 - outputColor.rgb) * (1.0 - blendRgb));

  float4 gel = float4(outputColor.rgb, clamp(outputColor.a * progress, 0.0, 1.0));

  // The fold takes uFrame.y points off the plate's left and uFrame.z off its top, so it shrinks to the orb
  // in its still bottom right corner while the panel itself never moves or resizes
  float2 inset = uFrame.yz;
  float2 plateHalfSize = viewportSize / pointsToPixels * 0.5;
  float2 p = topDownUv * viewportSize / pointsToPixels - plateHalfSize;
  p -= inset * 0.5;
  plateHalfSize = max(plateHalfSize - inset * 0.5, (float2)1.0);
  float plateSd = borealisSquircleBoxSD(p, plateHalfSize, plateCornerRadius);

  float d = max(-plateSd, 0.0);
  float2 nRaw = float2(p.x / max(plateHalfSize.x, 1.0), (p.y / max(plateHalfSize.y, 1.0)) * 0.55);
  float nLen = length(nRaw);
  float2 n = nRaw / max(nLen, 1e-4);
  float angleRad = lightAngle * 0.017453292519943295;
  float2 light = float2(sin(angleRad), -cos(angleRad));
  float facing = dot(nRaw, light) / max(nLen, 0.35);

  float rimWidth = max(rimWidthUniform, 0.01);
  float softness = clamp(rimSoftnessUniform, 0.0, 10.0);
  float rim = 1.0 - smoothstep(rimWidth * (1.0 - softness) * 0.999, rimWidth * (1.0 + softness), d);
  float rimLight = rim * lerp(0.15, 1.0, smoothstep(-0.35, 1.0, facing));

  float t = clamp(d / max(min(plateHalfSize.x, plateHalfSize.y), 0.01), 0.0, 1.0);
  float oneMinusT = 1.0 - t;
  float oneMinusT2 = oneMinusT * oneMinusT;
  float tilt = oneMinusT2 * clamp(bevelDepth, 0.0, 1.0);
  float relief = facing * tilt;
  float bevelLight = smoothstep(-0.15, 0.85, relief) * tilt * 1.4;
  float bevelShade = smoothstep(-0.15, 0.85, -relief) * tilt * 1.4;
  float shadow = (1.0 - smoothstep(0.0, kShadowWidth, d)) * smoothstep(-0.35, 0.75, -facing);
  float fresnel = oneMinusT2 * oneMinusT * abs(n.x);

  float lx = clamp(p.x / max(2.0 * plateHalfSize.x, 1.0) + 0.5, 0.0, 1.0);
  float lightA = clamp(kLightIntensity * (rimLight + bevelLight + fresnel * kFresnel), 0.0, 1.0);
  float shadeA = clamp(shadowAmount * shadow + bevelShade * 0.5, 0.0, 1.0);
  float3 lightColor = borealisCoreColor(
    uBaseColors[0].xyz, uBaseColors[1].xyz, uBaseColors[2].xyz, listeningMix, lx);
  float lightWeight = clamp(lightA / max(lightA + shadeA, 0.05), 0.0, 1.0);
  float3 wrapRgb = lerp(uShadowColor.xyz, lightColor, lightWeight);
  float amount = 1.0 - (1.0 - lightA) * (1.0 - shadeA);
  float inside = clamp(0.5 - plateSd * pointsToPixels, 0.0, 1.0);
  float wrapAlpha = clamp(amount * inside * lightAlpha, 0.0, 1.0);
  float4 wrap = float4(wrapRgb * smoothstep(0.015, 0.52, wrapAlpha), wrapAlpha);

  float4 gelPremul = float4(gel.rgb * gel.a, gel.a);
  float4 lightGel = screenOver(gelPremul, wrap);
  float4 screenedSurface = float4(uSurfaceColor.xyz * (1.0 - lightGel.a) + lightGel.rgb, 1.0);
  float4 darkGel = addOver(gelPremul, wrap);
  float4 addedSurface = float4(min(uSurfaceColor.xyz * (1.0 - darkGel.a) + darkGel.rgb, 1.0), 1.0);
  float4 color = lerp(screenedSurface, addedSurface, lightAdditive);
  color.rgb = clamp(color.rgb + borealisDither(fragCoord) / 255.0, 0.0, 1.0);

  // Cut to the capsule and faded with the pill, premultiplied for the panel
  float coverage = inside * uFrame.x;
  return float4(color.rgb * coverage, coverage);
}
`;
