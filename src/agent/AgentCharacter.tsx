import { useState, type CSSProperties } from 'react';
import { RotateCcw } from 'lucide-react';

/** Base of each petal sits at the origin and the tip points up. */
const PETAL = 'M0 0 C-15 -8 -17 -32 0 -48 C17 -32 15 -8 0 0Z';

/** A flame tongue with the same footing: wide base, tip curling to the right. */
const TONGUE = 'M-15 8 C-17 -10 -11 -24 -3 -36 C1 -42 3 -46 2 -52 C9 -44 15 -32 15 -18 C16 -8 15 0 15 8Z';

/**
 * Each petal of the flower, and the flame it folds into on the character's head. Rotations stay
 * close to the flower's so the petals fold upward instead of spinning. Bases sit inside the head
 * so the flames melt into it, and the left side is mirrored so every tip curls outward.
 */
const PETALS = [
  { from: 0, to: 4, x: 101, y: 92, sx: 1.05, sy: 1.6, flicker: 1.1 },
  { from: 60, to: 34, x: 112, y: 95, sx: 0.95, sy: 1.3, flicker: 1.35 },
  { from: 120, to: 66, x: 120, y: 104, sx: 0.8, sy: 0.85, flicker: 0.95 },
  { from: 180, to: 180, x: 100, y: 124, sx: 0.5, sy: 0.35, flicker: 1.2 },
  { from: 240, to: 294, x: 80, y: 104, sx: -0.8, sy: 0.8, flicker: 1.05 },
  { from: 300, to: 326, x: 89, y: 95, sx: -0.95, sy: 1.15, flicker: 1.25 },
];

/** A rounder petal for the four-petal flower the water character grows from. */
const WATER_PETAL = 'M0 6 C-24 -4 -21 -40 0 -50 C21 -40 24 -4 0 6Z';

/** A wave crest with the same footing, curling over to the right. */
const CREST = 'M-14 8 C-16 -10 -12 -28 0 -38 C8 -45 20 -44 22 -34 C16 -38 8 -35 7 -26 C6 -16 13 -4 14 8Z';

/** The four petals become the crest, two small side curls, and the chin that tapers into the neck. */
const WATER_PETALS = [
  { from: 0, to: -6, x: 97, y: 76, sx: 1.25, sy: 1.3, flicker: 1.6 },
  { from: 90, to: 40, x: 117, y: 82, sx: 0.55, sy: 0.6, flicker: 1.3 },
  { from: 180, to: 180, x: 100, y: 138, sx: 0.55, sy: 0.45, flicker: 1.4 },
  { from: 270, to: 322, x: 83, y: 82, sx: -0.6, sy: 0.62, flicker: 1.2 },
];

const CENTER = { x: 100, y: 112 };

/** Filter region in the character's own coordinates, with room for glow around the figure. */
const REGION = { filterUnits: 'userSpaceOnUse', x: -40, y: -40, width: 280, height: 340 } as const;

const STYLES = `
.ac-root * { transform-box: view-box; }
.ac-bloom { transform-origin: 100px 112px; animation: ac-bloom 0.7s cubic-bezier(.2,.8,.3,1) both, ac-unblur 1s 1s ease-out both; }
.ac-petal { transform-origin: 0 0; animation: ac-fold 1.05s 1s cubic-bezier(.6,0,.25,1) both; }
.ac-coral { animation: ac-out 0.7s 1.15s ease-in both; }
.ac-flame { animation: ac-in 0.7s 1.05s ease-out both; }
.ac-tongue { transform-box: fill-box; transform-origin: 50% 100%; animation: ac-flicker var(--flicker) 2.1s ease-in-out infinite alternate; }
.ac-sway { transform-box: fill-box; transform-origin: 30% 100%; animation: ac-sway var(--flicker) 2.1s ease-in-out infinite alternate; }
.ac-head { transform-origin: 100px 112px; animation: ac-head 0.9s 1.15s cubic-bezier(.3,1.3,.5,1) both; }
.ac-seed { transform-origin: 100px 112px; animation: ac-out 0.4s 1s ease-in both; }
.ac-body { transform-origin: 100px 146px; animation: ac-grow 0.75s 1.8s cubic-bezier(.3,1.4,.5,1) both; }
.ac-face { transform-origin: 100px 116px; animation: ac-open 0.35s 2.25s ease-out both; }
.ac-eyes { transform-box: fill-box; transform-origin: 50% 50%; animation: ac-blink 4.5s 4.6s infinite; }
.ac-smile-small { animation: ac-out 0.3s 2.75s both; }
.ac-smile-big { animation: ac-in 0.3s 2.75s both; }
.ac-cheeks { animation: ac-in 0.4s 2.8s both; }
.ac-arm { transform-origin: 111px 161px; animation: ac-raise 0.45s 2.45s cubic-bezier(.3,1.3,.5,1) both, ac-wave 0.42s 2.9s ease-in-out 5 alternate; }
.ac-float { animation: ac-float 3.2s 3s ease-in-out infinite; }
.ac-ground { transform-origin: 100px 253px; animation: ac-in 0.5s 1.9s both, ac-ground 3.2s 3s ease-in-out infinite; }
.ac-ember { animation: ac-ember var(--rise) var(--delay) ease-out infinite; opacity: 0; }

@keyframes ac-bloom { from { transform: scale(.35) rotate(-40deg); opacity: 0; } to { transform: scale(1) rotate(0); opacity: 1; } }
@keyframes ac-unblur { from { filter: blur(2.2px); } to { filter: blur(0); } }
@keyframes ac-fold {
  from { transform: translate(${CENTER.x}px, ${CENTER.y}px) rotate(var(--from)) scale(1); }
  to { transform: translate(var(--x), var(--y)) rotate(var(--to)) scale(var(--sx), var(--sy)); }
}
@keyframes ac-out { to { opacity: 0; } }
@keyframes ac-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ac-head { from { transform: scale(.12); } to { transform: scale(1); } }
@keyframes ac-grow { from { transform: scaleY(0) scaleX(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes ac-open { from { transform: scaleY(0); opacity: 0; } to { transform: scaleY(1); opacity: 1; } }
@keyframes ac-flicker { from { transform: scale(1, 1) skewX(0deg); } to { transform: scale(.93, 1.09) skewX(4deg); } }
@keyframes ac-sway { from { transform: rotate(-3deg) scale(1); } to { transform: rotate(5deg) scale(1.03, .97); } }
@keyframes ac-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(.1); } }
@keyframes ac-raise { from { transform: rotate(80deg); opacity: 0; } to { transform: rotate(0); opacity: 1; } }
@keyframes ac-wave { from { transform: rotate(8deg); } to { transform: rotate(-18deg); } }
@keyframes ac-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes ac-ground { 0%, 100% { transform: scale(1); } 50% { transform: scale(.88); } }
@keyframes ac-ember { 0% { transform: translate(0, 0) scale(1); opacity: 0; } 15% { opacity: .9; } 100% { transform: translate(var(--drift), -34px) scale(.3); opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
  .ac-root * { animation-duration: 1ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; }
  .ac-tongue, .ac-sway, .ac-eyes, .ac-float, .ac-ground, .ac-ember { animation: none !important; }
}
`;

interface VolumeProps {
  id: string;
  /** How soft the shape's edges read, which sets how round it looks. */
  depth: number;
  /** Shadow that hugs the edges away from the light. */
  shade: { color: string; opacity: number; dx: number; dy: number };
  /** Light that catches the edges facing the light. */
  rim?: { color: string; opacity: number; dx: number; dy: number };
  /** Glossy highlight from a light up and to the left. */
  shine: { strength: number; tightness: number; x: number; y: number; z: number; color: string };
  /** Light the shape gives off, for fire. */
  glow?: { blur: number; opacity: number };
  /** A brighter inner core, for fire. */
  core?: { inset: number; blur: number; color: string };
}

/**
 * Turns a flat shape into a lit, rounded one: edge shading, rim light, a specular highlight, and
 * for fire, a hot core and glow. Works from the shape's alpha, so it follows any outline.
 */
function Volume({ id, depth, shade, rim, shine, glow, core }: VolumeProps) {
  const merge = ['glow', 'SourceGraphic', 'shadeFill', 'rimFill', 'coreFill', 'shineIn'].filter(
    (name) => (name !== 'glow' || glow) && (name !== 'rimFill' || rim) && (name !== 'coreFill' || core),
  );
  return (
    <filter id={id} {...REGION} colorInterpolationFilters="sRGB">
      {glow && (
        <>
          <feGaussianBlur in="SourceGraphic" stdDeviation={glow.blur} result="glowBlur" />
          <feComponentTransfer in="glowBlur" result="glow">
            <feFuncA type="linear" slope={glow.opacity} />
          </feComponentTransfer>
        </>
      )}
      <feGaussianBlur in="SourceAlpha" stdDeviation={depth} result="soft" />
      <feOffset in="soft" dx={shade.dx} dy={shade.dy} result="shadeShift" />
      <feComposite in="SourceAlpha" in2="shadeShift" operator="arithmetic" k2="1" k3="-1" result="shadeMask" />
      <feFlood floodColor={shade.color} floodOpacity={shade.opacity} />
      <feComposite in2="shadeMask" operator="in" result="shadeFill" />
      {rim && (
        <>
          <feOffset in="soft" dx={rim.dx} dy={rim.dy} result="rimShift" />
          <feComposite in="SourceAlpha" in2="rimShift" operator="arithmetic" k2="1" k3="-1" result="rimMask" />
          <feFlood floodColor={rim.color} floodOpacity={rim.opacity} />
          <feComposite in2="rimMask" operator="in" result="rimFill" />
        </>
      )}
      {core && (
        <>
          <feMorphology in="SourceAlpha" operator="erode" radius={core.inset} result="coreShape" />
          <feGaussianBlur in="coreShape" stdDeviation={core.blur} result="coreSoft" />
          <feFlood floodColor={core.color} />
          <feComposite in2="coreSoft" operator="in" result="coreLit" />
          <feComposite in="coreLit" in2="SourceAlpha" operator="in" result="coreFill" />
        </>
      )}
      <feSpecularLighting
        in="soft"
        surfaceScale="5"
        specularConstant={shine.strength}
        specularExponent={shine.tightness}
        lightingColor={shine.color}
        result="shine"
      >
        <fePointLight x={shine.x} y={shine.y} z={shine.z} />
      </feSpecularLighting>
      <feComposite in="shine" in2="SourceAlpha" operator="in" result="shineIn" />
      <feMerge>
        {merge.map((name) => (
          <feMergeNode key={name} in={name} />
        ))}
      </feMerge>
    </filter>
  );
}

function Goo({ id }: { id: string }) {
  return (
    <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
      <feColorMatrix in="blur" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" result="goo" />
      <feComposite in="SourceGraphic" in2="goo" operator="atop" />
    </filter>
  );
}

/** A soft contact shadow under the feet that shrinks as the character floats up. */
function GroundShadow({ id }: { id: string }) {
  return (
    <>
      <radialGradient id={id}>
        <stop offset="0" stopColor="#0b1030" stopOpacity="0.32" />
        <stop offset="1" stopColor="#0b1030" stopOpacity="0" />
      </radialGradient>
      <ellipse className="ac-ground" cx="100" cy="253" rx="26" ry="5" fill={`url(#${id})`} />
    </>
  );
}

function FlameCharacter() {
  const embers = [
    { x: 92, y: 40, rise: '1.9s', delay: '2.6s', drift: '-6px', r: 1.6 },
    { x: 114, y: 52, rise: '2.3s', delay: '3.3s', drift: '7px', r: 1.3 },
    { x: 104, y: 30, rise: '2.1s', delay: '4.1s', drift: '2px', r: 1.1 },
  ];
  return (
    <svg viewBox="0 0 200 260" className="ac-root h-full w-full overflow-visible" role="img" aria-label="The payer response agent, a small flame character, waving hello">
      <style>{STYLES}</style>
      <defs>
        <radialGradient id="ac-fire" cx="100" cy="122" r="100" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd86a" />
          <stop offset="0.3" stopColor="#ffab42" />
          <stop offset="0.55" stopColor="#ff7a30" />
          <stop offset="0.8" stopColor="#f24e2a" />
          <stop offset="1" stopColor="#c92a22" />
        </radialGradient>
        <linearGradient id="ac-limb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffcf5c" />
          <stop offset="0.55" stopColor="#ff8a3a" />
          <stop offset="1" stopColor="#e2402c" />
        </linearGradient>
        <linearGradient id="ac-skirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262a63" />
          <stop offset="1" stopColor="#3b418f" />
        </linearGradient>
        <radialGradient id="ac-iris" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#7a3a16" />
          <stop offset="1" stopColor="#2a0d03" />
        </radialGradient>
        <linearGradient id="ac-mouth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a1606" />
          <stop offset="1" stopColor="#a8380f" />
        </linearGradient>
        <Goo id="ac-goo" />
        <Volume
          id="ac-fire3d"
          depth={4.5}
          shade={{ color: '#a3150f', opacity: 0.75, dx: -4, dy: -5 }}
          shine={{ strength: 0.4, tightness: 18, x: 70, y: 40, z: 130, color: '#ffe3a0' }}
          glow={{ blur: 7, opacity: 0.7 }}
          core={{ inset: 12, blur: 7, color: '#ffd76a' }}
        />
        <Volume
          id="ac-limb3d"
          depth={2.2}
          shade={{ color: '#a3150f', opacity: 0.7, dx: -2, dy: -1.5 }}
          rim={{ color: '#fff0b0', opacity: 0.7, dx: 1.5, dy: 1 }}
          shine={{ strength: 0.35, tightness: 18, x: 70, y: 120, z: 90, color: '#fff1c4' }}
          glow={{ blur: 3, opacity: 0.55 }}
        />
        <Volume
          id="ac-cloth3d"
          depth={3}
          shade={{ color: '#0a0c2a', opacity: 0.6, dx: -3, dy: -3 }}
          rim={{ color: '#ffb36b', opacity: 0.45, dx: 2, dy: 2 }}
          shine={{ strength: 0.25, tightness: 10, x: 80, y: 170, z: 70, color: '#c9d0ff' }}
        />
      </defs>

      <GroundShadow id="ac-ground" />

      <g className="ac-float">
        <g className="ac-body">
          <g filter="url(#ac-limb3d)">
            <rect x="96.5" y="140" width="7" height="18" rx="3.5" fill="url(#ac-limb)" />
            <path d="M92 210 C90 226 86 238 84 252 C92 240 97 226 99 210Z" fill="url(#ac-limb)" />
            <path d="M101 210 C103 226 110 238 116 252 C112 238 109 224 108 210Z" fill="url(#ac-limb)" />
            <path d="M89 157 C82 165 80 176 87 183" stroke="url(#ac-limb)" strokeWidth="5" strokeLinecap="round" fill="none" />
            <path d="M88 156 Q100 151 112 156 L108 181 Q100 184 92 181Z" fill="url(#ac-limb)" />
          </g>
          <g filter="url(#ac-cloth3d)">
            <path d="M90 179 Q100 183 110 179 L119 207 Q100 214 81 207Z" fill="url(#ac-skirt)" />
          </g>
          <path d="M95 182 L91 208 M100 183 L100 210 M105 182 L109 208" stroke="#141737" strokeWidth="1" opacity="0.45" />
          <path d="M83 204 Q100 210 117 204" stroke="#6b7bff" strokeWidth="1.4" fill="none" opacity="0.7" />
          <g className="ac-arm">
            <g filter="url(#ac-limb3d)">
              <path d="M111 161 C123 158 133 150 139 139" stroke="url(#ac-limb)" strokeWidth="5" strokeLinecap="round" fill="none" />
              <circle cx="141" cy="135" r="5.5" fill="#ffc24f" />
              <path d="M138 131 L136.5 126.5 M141.5 130 L141.5 125 M144.5 131 L146 126.5" stroke="#ffc24f" strokeWidth="2.4" strokeLinecap="round" />
            </g>
          </g>
        </g>

        <g className="ac-bloom">
          <g className="ac-coral">
            {PETALS.map((petal) => (
              <g key={`coral-${petal.from}`} className="ac-petal" style={petalVars(petal)}>
                <path d={PETAL} fill="#f26b4f" opacity="0.55" />
                <path d="M0 -4 L0 -40" stroke="#d9452c" strokeWidth="1.2" opacity="0.5" />
              </g>
            ))}
          </g>
          {/* One gradient across the head and every flame, so the fire reads as a single shape. */}
          <mask id="ac-fire-shape" maskUnits="userSpaceOnUse" x="-40" y="-40" width="280" height="340">
            <g filter="url(#ac-goo)">
              {PETALS.map((petal) => (
                <g key={`flame-${petal.from}`} className="ac-petal" style={petalVars(petal)}>
                  <path d={TONGUE} fill="#fff" className="ac-tongue" style={{ ['--flicker' as string]: `${petal.flicker}s` }} />
                </g>
              ))}
              <circle className="ac-head" cx={CENTER.x} cy={CENTER.y} r="35" fill="#fff" />
            </g>
          </mask>
          <g className="ac-flame" filter="url(#ac-fire3d)">
            <rect x="-40" y="-40" width="280" height="340" fill="url(#ac-fire)" mask="url(#ac-fire-shape)" />
          </g>
          <circle className="ac-seed" cx={CENTER.x} cy={CENTER.y} r="4.5" fill="#fff" />
        </g>

        {embers.map((ember) => (
          <circle
            key={ember.x}
            className="ac-ember"
            cx={ember.x}
            cy={ember.y}
            r={ember.r}
            fill="#ffd27a"
            style={{ ['--rise' as string]: ember.rise, ['--delay' as string]: ember.delay, ['--drift' as string]: ember.drift }}
          />
        ))}

        <g className="ac-face">
          <path d="M82 104 Q88 100 94 103" stroke="#8a3412" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <path d="M106 103 Q112 100 118 104" stroke="#8a3412" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <g className="ac-eyes">
            <ellipse cx="88.5" cy="112" rx="4.6" ry="3.8" fill="url(#ac-iris)" />
            <ellipse cx="111.5" cy="112" rx="4.6" ry="3.8" fill="url(#ac-iris)" />
            <path d="M83.4 110.4 Q88.5 106.8 93.8 110" stroke="#3a1405" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <path d="M106.2 110 Q111.5 106.8 116.6 110.4" stroke="#3a1405" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <circle cx="90.2" cy="110.8" r="1.3" fill="#fff" />
            <circle cx="113.2" cy="110.8" r="1.3" fill="#fff" />
            <circle cx="87.4" cy="113.6" r="0.6" fill="#fff" opacity="0.7" />
            <circle cx="110.4" cy="113.6" r="0.6" fill="#fff" opacity="0.7" />
          </g>
          <g className="ac-cheeks">
            <ellipse cx="81" cy="121" rx="4.5" ry="2.6" fill="#ff4a2e" opacity="0.4" />
            <ellipse cx="119" cy="121" rx="4.5" ry="2.6" fill="#ff4a2e" opacity="0.4" />
          </g>
          <path className="ac-smile-small" d="M93 124 Q100 127 107 124" stroke="#7a2a0e" strokeWidth="2" strokeLinecap="round" fill="none" />
          <g className="ac-smile-big">
            <path d="M90 122 Q100 134 110 122 Q100 127 90 122Z" fill="url(#ac-mouth)" stroke="#6a1e08" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M91.5 123 Q100 126.2 108.5 123 L108 124.4 Q100 127.6 92 124.4Z" fill="#fff6e6" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function WaterCharacter() {
  return (
    <svg viewBox="0 0 200 260" className="ac-root h-full w-full overflow-visible" role="img" aria-label="The drafting agent, a small water character with a clipboard, waving hello">
      <style>{STYLES}</style>
      <defs>
        <radialGradient id="aw-water" cx="88" cy="88" r="105" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#cfe5ff" />
          <stop offset="0.22" stopColor="#8bb8ff" />
          <stop offset="0.45" stopColor="#5a84f2" />
          <stop offset="0.75" stopColor="#4655d8" />
          <stop offset="1" stopColor="#5a3fc0" />
        </radialGradient>
        <linearGradient id="aw-limb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9cc6ff" />
          <stop offset="0.6" stopColor="#5a84f2" />
          <stop offset="1" stopColor="#4a5be0" />
        </linearGradient>
        <linearGradient id="aw-sweater" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a6e36a" />
          <stop offset="1" stopColor="#f5d846" />
        </linearGradient>
        <radialGradient id="aw-sclera" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#eef2fb" />
          <stop offset="1" stopColor="#b9c6e8" />
        </radialGradient>
        <radialGradient id="aw-iris" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#8aa6f0" />
          <stop offset="0.55" stopColor="#3e55b8" />
          <stop offset="1" stopColor="#1c2668" />
        </radialGradient>
        <linearGradient id="aw-mouth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#140d3c" />
          <stop offset="1" stopColor="#2f2380" />
        </linearGradient>
        <linearGradient id="aw-teeth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d9e1f4" />
        </linearGradient>
        <radialGradient id="aw-tongue" cx="0.5" cy="0.3" r="0.7">
          <stop offset="0" stopColor="#a3b4ff" />
          <stop offset="1" stopColor="#5a6be0" />
        </radialGradient>
        <Goo id="aw-goo" />
        <Volume
          id="aw-water3d"
          depth={5}
          shade={{ color: '#1d1a78', opacity: 0.7, dx: -6, dy: -8 }}
          rim={{ color: '#eaf5ff', opacity: 0.85, dx: 4, dy: 5 }}
          shine={{ strength: 1.15, tightness: 34, x: 68, y: 48, z: 90, color: '#ffffff' }}
        />
        <Volume
          id="aw-limb3d"
          depth={2.2}
          shade={{ color: '#1d1a78', opacity: 0.65, dx: -2, dy: -1.5 }}
          rim={{ color: '#eaf5ff', opacity: 0.8, dx: 1.5, dy: 1 }}
          shine={{ strength: 0.7, tightness: 28, x: 70, y: 120, z: 80, color: '#ffffff' }}
        />
        <Volume
          id="aw-cloth3d"
          depth={3}
          shade={{ color: '#4c6a10', opacity: 0.55, dx: -3, dy: -3 }}
          rim={{ color: '#ffffff', opacity: 0.4, dx: 2, dy: 2 }}
          shine={{ strength: 0.3, tightness: 12, x: 80, y: 160, z: 70, color: '#ffffe0' }}
        />
        <filter id="aw-lift" {...REGION}>
          <feDropShadow dx="0.8" dy="1.4" stdDeviation="1" floodColor="#0b1030" floodOpacity="0.35" />
        </filter>
      </defs>

      <GroundShadow id="aw-ground" />

      <g className="ac-float">
        <g className="ac-body" style={{ transformOrigin: '100px 150px' }}>
          <g filter="url(#aw-limb3d)">
            <rect x="96" y="140" width="8" height="24" rx="4" fill="url(#aw-limb)" opacity="0.92" />
            <path d="M86 204 C85 220 85 236 87 248 Q92 251 95 247 C96 234 97 220 98 206Z" fill="url(#aw-limb)" />
            <path d="M102 206 C103 220 104 234 105 247 Q108 251 113 248 C115 236 115 220 114 204Z" fill="url(#aw-limb)" />
            <path d="M83 168 C75 178 75 190 83 197" stroke="url(#aw-limb)" strokeWidth="5" strokeLinecap="round" fill="none" />
          </g>
          <g filter="url(#aw-cloth3d)">
            <path d="M82 166 Q100 156 118 166 L121 205 Q100 211 79 205Z" fill="url(#aw-sweater)" />
          </g>
          <path d="M91 160 Q100 165 109 160" stroke="#6fb33e" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M81 183 Q100 194 119 183" stroke="#e0457b" strokeWidth="3" fill="none" />
          <path d="M100 166 L100 206" stroke="#7a9a2a" strokeWidth="0.8" opacity="0.4" />
          <g filter="url(#aw-lift)" transform="rotate(-10 76 190)">
            <rect x="68" y="180" width="17" height="22" rx="2" fill="#ffffff" stroke="#2b2f6b" strokeWidth="1.5" />
            <rect x="72.5" y="177.5" width="8" height="4" rx="1.2" fill="#2b2f6b" />
            <path d="M71 187 H82 M71 191 H82 M71 195 H78" stroke="#4c5ef2" strokeWidth="1.3" strokeLinecap="round" />
          </g>
          <g filter="url(#aw-limb3d)">
            <circle cx="83" cy="197" r="4" fill="#8dbaff" />
          </g>
          <g className="ac-arm" style={{ transformOrigin: '117px 167px' }}>
            <g filter="url(#aw-limb3d)">
              <path d="M117 167 C129 163 138 154 143 142" stroke="url(#aw-limb)" strokeWidth="5" strokeLinecap="round" fill="none" />
              <circle cx="145" cy="137" r="6" fill="#8dbaff" />
              <path
                d="M140.5 133 L138.5 125.5 M144 131.5 L143.5 123 M147.8 131.8 L149 124 M150.5 135 L155 129.5 M140 139.5 L134.5 137.5"
                stroke="#8dbaff"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          </g>
        </g>

        <g className="ac-bloom">
          <g className="ac-coral">
            {WATER_PETALS.map((petal) => (
              <g key={`petal-${petal.from}`} className="ac-petal" style={petalVars(petal)}>
                <path d={WATER_PETAL} fill="#3f68e6" opacity="0.5" />
              </g>
            ))}
          </g>
          <mask id="aw-water-shape" maskUnits="userSpaceOnUse" x="-40" y="-40" width="280" height="340">
            <g filter="url(#aw-goo)">
              {WATER_PETALS.map((petal) => (
                <g key={`crest-${petal.from}`} className="ac-petal" style={petalVars(petal)}>
                  <path d={CREST} fill="#fff" className="ac-sway" style={{ ['--flicker' as string]: `${petal.flicker}s` }} />
                </g>
              ))}
              <ellipse className="ac-head" cx="100" cy="108" rx="31" ry="40" fill="#fff" />
            </g>
          </mask>
          <g className="ac-flame">
            <g filter="url(#aw-water3d)">
              <rect x="-40" y="-40" width="280" height="340" fill="url(#aw-water)" mask="url(#aw-water-shape)" opacity="0.95" />
            </g>
            <ellipse cx="84" cy="84" rx="4" ry="9" fill="#fff" opacity="0.55" transform="rotate(-25 84 84)" />
            <circle cx="114" cy="80" r="2" fill="none" stroke="#fff" strokeWidth="1" opacity="0.7" />
            <circle cx="119" cy="88" r="1.3" fill="none" stroke="#fff" strokeWidth="0.9" opacity="0.6" />
            <circle cx="108" cy="137" r="1.6" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.5" />
          </g>
          <circle className="ac-seed" cx={CENTER.x} cy={CENTER.y} r="5" fill="#1f3fb8" />
        </g>

        <g className="ac-face" style={{ transformOrigin: '100px 110px' }}>
          <path d="M82 89 Q88 84.5 95 88" stroke="#22307a" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M105 88 Q112 84.5 118 89" stroke="#22307a" strokeWidth="2" strokeLinecap="round" fill="none" />
          <g className="ac-eyes">
            <circle cx="89" cy="99" r="6.5" fill="url(#aw-sclera)" />
            <circle cx="111" cy="99" r="6.5" fill="url(#aw-sclera)" />
            <path d="M82.6 98 A6.5 6.5 0 0 1 95.4 98 Q89 95 82.6 98Z" fill="#7d93d6" opacity="0.35" />
            <path d="M104.6 98 A6.5 6.5 0 0 1 117.4 98 Q111 95 104.6 98Z" fill="#7d93d6" opacity="0.35" />
            <circle cx="90" cy="99.5" r="3.7" fill="url(#aw-iris)" />
            <circle cx="112" cy="99.5" r="3.7" fill="url(#aw-iris)" />
            <circle cx="90" cy="99.5" r="1.6" fill="#0b1238" />
            <circle cx="112" cy="99.5" r="1.6" fill="#0b1238" />
            <circle cx="91.4" cy="97.9" r="1.15" fill="#fff" />
            <circle cx="113.4" cy="97.9" r="1.15" fill="#fff" />
            <circle cx="88.8" cy="101" r="0.55" fill="#fff" opacity="0.8" />
            <circle cx="110.8" cy="101" r="0.55" fill="#fff" opacity="0.8" />
          </g>
          <path d="M97.5 108 Q100 110.5 102.5 108" stroke="#3346b0" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.7" />
          <path className="ac-smile-small" d="M92 119 Q100 124 108 119" stroke="#1f2a78" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <g className="ac-smile-big">
            <path d="M84 115 Q100 142 116 115 Q100 120 84 115Z" fill="url(#aw-mouth)" stroke="#1a2266" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M86.5 116.4 Q100 121 113.5 116.4 L112.4 120 Q100 124.5 87.6 120Z" fill="url(#aw-teeth)" />
            <ellipse cx="100" cy="130" rx="7" ry="3.4" fill="url(#aw-tongue)" />
          </g>
        </g>
      </g>
    </svg>
  );
}

const WAITING_STYLES = `
.awl-root * { transform-box: view-box; }
.awl-forearm { transform-origin: 80px 66px; animation: awl-arm 7s 1s cubic-bezier(.45,0,.3,1) infinite; }
.awl-upper { transform-origin: 74px 57px; animation: awl-upper 7s 1s cubic-bezier(.45,0,.3,1) infinite; }
.awl-head { transform-origin: 66px 62px; animation: awl-head 7s 1s ease-in-out infinite; }
.awl-chest { transform-origin: 90px 67.5px; animation: awl-chest 7s 1s ease-in-out infinite; }
.awl-pupils { animation: awl-look 7s 1s ease-in-out infinite; }
.awl-lid { transform-box: fill-box; transform-origin: 50% 0; transform: scaleY(.5); animation: awl-lid 7s 1s ease-in-out infinite; }
.awl-flat { animation: awl-flat 7s 1s infinite; }
.awl-o { opacity: 0; animation: awl-o 7s 1s infinite; }
.awl-puff { opacity: 0; transform-origin: 67px 56px; animation: awl-puff 7s 1s ease-out infinite; }
.awl-swing { transform-origin: 131px 71px; animation: awl-swing 2.4s ease-in-out infinite alternate; }
.awl-foot { transform-origin: 146px 62px; animation: awl-tap 1.2s ease-in-out infinite alternate; }
.awl-crest { transform-box: fill-box; transform-origin: 30% 100%; animation: ac-sway 1.8s ease-in-out infinite alternate; }

@keyframes awl-upper { 0%, 10% { transform: rotate(0); } 20%, 42% { transform: rotate(-14deg); } 52%, 100% { transform: rotate(0); } }
@keyframes awl-arm { 0%, 10% { transform: rotate(0); } 20%, 42% { transform: rotate(-46deg); } 52%, 100% { transform: rotate(0); } }
@keyframes awl-head { 0%, 12% { transform: rotate(0); } 21%, 41% { transform: rotate(6deg); } 50%, 54% { transform: rotate(0); } 62% { transform: rotate(-4deg) translateY(-1px); } 74%, 100% { transform: rotate(0); } }
@keyframes awl-look { 0%, 13% { transform: translate(0, 0); } 21%, 41% { transform: translate(1.6px, -0.6px); } 49%, 100% { transform: translate(0, 0); } }
@keyframes awl-chest { 0%, 54% { transform: scaleY(1); } 62% { transform: scaleY(1.1); } 74% { transform: scaleY(.97); } 82%, 100% { transform: scaleY(1); } }
@keyframes awl-lid { 0%, 55% { transform: scaleY(.5); } 61%, 72% { transform: scaleY(1); } 78%, 100% { transform: scaleY(.5); } }
@keyframes awl-flat { 0%, 62% { opacity: 1; } 63%, 73% { opacity: 0; } 74%, 100% { opacity: 1; } }
@keyframes awl-o { 0%, 62% { opacity: 0; } 63%, 73% { opacity: 1; } 74%, 100% { opacity: 0; } }
@keyframes awl-puff { 0%, 63% { opacity: 0; transform: translate(0, 0) scale(.5); } 67% { opacity: .9; } 84%, 100% { opacity: 0; transform: translate(6px, -14px) scale(1.2); } }
@keyframes awl-swing { from { transform: rotate(-9deg); } to { transform: rotate(9deg); } }
@keyframes awl-tap { from { transform: rotate(0); } to { transform: rotate(-12deg); } }
@keyframes ac-sway { from { transform: rotate(-3deg) scale(1); } to { transform: rotate(5deg) scale(1.03, .97); } }

@media (prefers-reduced-motion: reduce) {
  .awl-root * { animation: none !important; }
}
`;

/**
 * The drafting agent lying on its back on top of a card, one leg hanging over the edge, waiting on
 * the payer: every few seconds it checks its watch, drops its arm, and sighs. Drawn to the card's
 * width; the card's top edge is at y = 68.
 */
export function WaitingWaterCharacter({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 217 110" className={`awl-root overflow-visible ${className}`} aria-hidden="true">
      <style>{WAITING_STYLES}</style>
      <defs>
        <filter id="awl-blur" {...REGION}>
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <radialGradient id="awl-water" cx="50" cy="36" r="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#cfe5ff" />
          <stop offset="0.3" stopColor="#8bb8ff" />
          <stop offset="0.6" stopColor="#5a84f2" />
          <stop offset="1" stopColor="#4a4fd0" />
        </radialGradient>
        <linearGradient id="awl-limb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9cc6ff" />
          <stop offset="1" stopColor="#4f68e6" />
        </linearGradient>
        <linearGradient id="awl-arm" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#6f97f8" />
          <stop offset="1" stopColor="#3f56d4" />
        </linearGradient>
        <linearGradient id="awl-sweater" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a6e36a" />
          <stop offset="1" stopColor="#f5d846" />
        </linearGradient>
        <radialGradient id="awl-sclera" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c3cfee" />
        </radialGradient>
        <radialGradient id="awl-iris" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#8aa6f0" />
          <stop offset="1" stopColor="#1c2668" />
        </radialGradient>
        <radialGradient id="awl-contact">
          <stop offset="0" stopColor="#0b1030" stopOpacity="0.22" />
          <stop offset="1" stopColor="#0b1030" stopOpacity="0" />
        </radialGradient>
        <Volume
          id="awl-water3d"
          depth={3.5}
          shade={{ color: '#1d1a78', opacity: 0.65, dx: -4, dy: -5 }}
          rim={{ color: '#eaf5ff', opacity: 0.85, dx: 2.5, dy: 3 }}
          shine={{ strength: 1.1, tightness: 32, x: 46, y: 28, z: 60, color: '#ffffff' }}
        />
        <Volume
          id="awl-limb3d"
          depth={1.8}
          shade={{ color: '#1d1a78', opacity: 0.6, dx: -1.5, dy: -1.5 }}
          rim={{ color: '#eaf5ff', opacity: 0.8, dx: 1, dy: 1 }}
          shine={{ strength: 0.6, tightness: 26, x: 100, y: 30, z: 60, color: '#ffffff' }}
        />
        <Volume
          id="awl-cloth3d"
          depth={2.5}
          shade={{ color: '#4c6a10', opacity: 0.5, dx: -2, dy: -3 }}
          rim={{ color: '#ffffff', opacity: 0.4, dx: 1.5, dy: 1.5 }}
          shine={{ strength: 0.35, tightness: 12, x: 85, y: 35, z: 60, color: '#ffffe0' }}
        />
      </defs>

      <ellipse cx="104" cy="67.5" rx="58" ry="3.4" fill="url(#awl-contact)" />

      <g filter="url(#awl-limb3d)">
        <path d="M108 60 C116 49 124 39 130 37.5 C134.5 36.5 137 40 138.5 46 C140.5 53 143 58 145.5 61.5" stroke="url(#awl-limb)" strokeWidth="6.5" strokeLinecap="round" fill="none" />
        <g className="awl-foot">
          <path d="M143 64 C143 59.5 147 58 152 59 C157 60 158.5 63 156 65 C153 66.5 146 66.5 143 64Z" fill="#7aa6fb" />
        </g>
      </g>

      <g filter="url(#awl-limb3d)">
        <path d="M74 57 C64 48 50 33 39 30.5" stroke="url(#awl-limb)" strokeWidth="5.5" strokeLinecap="round" fill="none" />
        <circle cx="38" cy="30.5" r="3.6" fill="#7aa6fb" />
      </g>

      <g className="awl-head">
        <g filter="url(#awl-water3d)">
          <ellipse cx="56" cy="46" rx="15" ry="18" transform="rotate(-18 56 46)" fill="url(#awl-water)" opacity="0.96" />
          <g transform="translate(51.5 32) rotate(-22) scale(0.56)">
            <path d={CREST} fill="url(#awl-water)" className="awl-crest" />
          </g>
        </g>
        <g transform="rotate(-18 56 46)">
          <ellipse cx="48" cy="36" rx="2.2" ry="4.6" fill="#fff" opacity="0.5" transform="rotate(-25 48 36)" />
          <circle cx="66" cy="34" r="1.2" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.6" />
          <path d="M45.5 38.6 Q50 37 54.5 38.7" stroke="#22307a" strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <path d="M58 38.7 Q62.5 37 67 38.6" stroke="#22307a" strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <circle cx="50" cy="45" r="4.2" fill="url(#awl-sclera)" />
          <circle cx="62.5" cy="45" r="4.2" fill="url(#awl-sclera)" />
          <g className="awl-pupils">
            <circle cx="50.6" cy="44.8" r="2.3" fill="url(#awl-iris)" />
            <circle cx="63.1" cy="44.8" r="2.3" fill="url(#awl-iris)" />
            <circle cx="50.6" cy="44.8" r="1" fill="#0b1238" />
            <circle cx="63.1" cy="44.8" r="1" fill="#0b1238" />
            <circle cx="51.5" cy="43.8" r="0.7" fill="#fff" />
            <circle cx="64" cy="43.8" r="0.7" fill="#fff" />
          </g>
          <path className="awl-lid" d="M45.6 45 A4.4 4.4 0 0 1 54.4 45 Z" fill="#6f93f2" />
          <path className="awl-lid" d="M58.1 45 A4.4 4.4 0 0 1 66.9 45 Z" fill="#6f93f2" />
          <path d="M55 50.5 Q56.4 52 57.8 50.5" stroke="#3346b0" strokeWidth="1.1" strokeLinecap="round" fill="none" opacity="0.7" />
          <path className="awl-flat" d="M52.5 56 Q56.5 57.2 60.5 55.8" stroke="#1f2a78" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <ellipse className="awl-o" cx="56.5" cy="56.4" rx="1.9" ry="2.3" fill="#1f2a78" />
        </g>
        <g className="awl-puff">
          <circle cx="67" cy="56" r="1.8" fill="#c9d8fd" stroke="#93b0f3" strokeWidth="0.6" />
          <circle cx="71.5" cy="53" r="2.6" fill="#c9d8fd" stroke="#93b0f3" strokeWidth="0.6" />
          <circle cx="75" cy="48.5" r="1.8" fill="#c9d8fd" stroke="#93b0f3" strokeWidth="0.6" />
        </g>
      </g>

      <g className="awl-chest">
        <g filter="url(#awl-cloth3d)">
          <path d="M66 66 C62 58 66 51.5 76 50.5 C88 49.5 100 51 110 55 C118 58.5 119 65 113 67.5 L70 67.5 C67 67.5 66 67 66 66Z" fill="url(#awl-sweater)" />
        </g>
        <path d="M67.5 58 Q70.5 54 74.5 52.6" stroke="#6fb33e" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M92 50.2 Q95.5 59 93.5 67.5" stroke="#e0457b" strokeWidth="2.6" fill="none" />
      </g>

      <g className="awl-swing">
        <path d="M131 72 C133 81 134 90 135 98" stroke="#0b1030" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.14" filter="url(#awl-blur)" transform="translate(4 3)" />
        <g filter="url(#awl-limb3d)">
          <path d="M131 71 C132.5 80 133.5 89 134.5 97.5" stroke="url(#awl-limb)" strokeWidth="6" strokeLinecap="round" fill="none" />
          <path d="M130.5 96 C129.5 101 132 104.5 137 105 C142 105.5 144.5 103 143 100 C141.5 97.5 137.5 96 133 95.5Z" fill="#7aa6fb" />
        </g>
      </g>
      <g filter="url(#awl-limb3d)">
        <path d="M108 63 C116 66 125 68 131 71.5" stroke="url(#awl-limb)" strokeWidth="7.5" strokeLinecap="round" fill="none" />
      </g>

      <g className="awl-upper">
        <g filter="url(#awl-limb3d)">
          <path d="M74 57 C75.5 61 77.5 64 80 66" stroke="url(#awl-limb)" strokeWidth="5.5" strokeLinecap="round" fill="none" />
        </g>
        <g className="awl-forearm">
          <g filter="url(#awl-limb3d)">
            <path d="M80 66 C87 64 94 59.5 99.5 54.5" stroke="url(#awl-arm)" strokeWidth="5.5" strokeLinecap="round" fill="none" />
            <path d="M98 51 C101 48.5 105.5 49.5 105.5 53 C105.5 56.5 101.5 58 98.8 56.5 C97 55.5 96.6 52.5 98 51Z" fill="#4a68e0" />
          </g>
          <g transform="rotate(-38 93 59.8)">
            <rect x="89.6" y="56.4" width="6.8" height="6.8" rx="1" fill="#2b2f6b" />
            <circle cx="93" cy="59.8" r="3.7" fill="#fff" stroke="#2b2f6b" strokeWidth="1.2" />
            <path d="M93 59.8 L93 57.6 M93 59.8 L94.6 60.6" stroke="#2b2f6b" strokeWidth="0.7" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}

const WRITING_STYLES = `
.fwl-root * { transform-box: view-box; }
.fwl-tongue { transform-box: fill-box; transform-origin: 50% 100%; animation: ac-flicker var(--flicker) ease-in-out infinite alternate; }
.fwl-head { transform-origin: 178px 46px; animation: fwl-head 9s .5s ease-in-out infinite; }
.fwl-eyes { animation: fwl-eyes 9s .5s ease-in-out infinite; }
.fwl-blink { transform-box: fill-box; transform-origin: 50% 50%; animation: ac-blink 4.5s 2s infinite; }
.fwl-pencil { animation: fwl-pencil 9s .5s ease-in-out infinite; }
.fwl-scribble { animation: fwl-scribble .16s linear infinite alternate; }
.fwl-text { animation: fwl-text 9s .5s ease-in-out infinite; }
.fwl-ink { stroke-dasharray: 1; }
.fwl-ink-1 { stroke-dashoffset: 1; animation: fwl-ink-1 9s .5s linear infinite; }
.fwl-ink-2 { stroke-dashoffset: 1; animation: fwl-ink-2 9s .5s linear infinite; }
.fwl-old-1 { animation: fwl-old-1 9s .5s linear infinite; }
.fwl-old-2 { animation: fwl-old-2 9s .5s linear infinite; }
.fwl-leg-l { transform-origin: 175px 68px; animation: fwl-kick 1.7s ease-in-out infinite alternate; }
.fwl-leg-r { transform-origin: 182px 68px; animation: fwl-kick 1.7s .85s ease-in-out infinite alternate; }
.fwl-ember { opacity: 0; animation: fwl-ember var(--rise) var(--delay) ease-out infinite; }

@keyframes fwl-pencil {
  0%, 3% { transform: translate(0, 0); }
  27% { transform: translate(11.9px, -1.65px); }
  30% { transform: translate(6px, -4px); }
  33%, 36% { transform: translate(0, 0); }
  60% { transform: translate(11.9px, -1.65px); }
  64% { transform: translate(5px, -4px); }
  68% { transform: translate(5px, -0.6px); }
  72% { transform: translate(5px, -4px); }
  76% { transform: translate(5px, -0.6px); }
  80% { transform: translate(5px, -4px); }
  90% { transform: translate(0, -2px); }
  96%, 100% { transform: translate(0, 0); }
}
@keyframes fwl-scribble { from { transform: translateY(-0.45px); } to { transform: translateY(0.45px); } }
@keyframes fwl-text { 0%, 27% { transform: translateY(0); } 33%, 60% { transform: translateY(-2.2px); } 66%, 100% { transform: translateY(-4.4px); } }
@keyframes fwl-ink-1 { 0%, 3% { stroke-dashoffset: 1; } 27%, 100% { stroke-dashoffset: 0; } }
@keyframes fwl-ink-2 { 0%, 36% { stroke-dashoffset: 1; } 60%, 100% { stroke-dashoffset: 0; } }
@keyframes fwl-old-1 { 0%, 27% { opacity: 1; } 33%, 100% { opacity: 0; } }
@keyframes fwl-old-2 { 0%, 60% { opacity: 1; } 66%, 100% { opacity: 0; } }
@keyframes fwl-head {
  0%, 3% { transform: rotate(-2deg); } 27% { transform: rotate(3deg); } 33%, 36% { transform: rotate(-2deg); } 60% { transform: rotate(3deg); }
  66%, 84% { transform: rotate(-9deg) translateY(-1px); } 94%, 100% { transform: rotate(-2deg); }
}
@keyframes fwl-eyes {
  0%, 3% { transform: translate(-2px, 3px); } 27% { transform: translate(4px, 3px); } 33%, 36% { transform: translate(-2px, 3px); }
  60% { transform: translate(4px, 3px); } 66%, 84% { transform: translate(3px, -3px); } 94%, 100% { transform: translate(-2px, 3px); }
}
@keyframes fwl-kick { from { transform: rotate(-9deg); } to { transform: rotate(9deg); } }
@keyframes fwl-ember { 0% { transform: translate(0, 0) scale(1); opacity: 0; } 15% { opacity: .9; } 100% { transform: translate(var(--drift), -16px) scale(.3); opacity: 0; } }
@keyframes ac-flicker { from { transform: scale(1, 1) skewX(0deg); } to { transform: scale(.93, 1.09) skewX(4deg); } }
@keyframes ac-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(.1); } }

@media (prefers-reduced-motion: reduce) {
  .fwl-root * { animation: none !important; }
  .fwl-ink { stroke-dashoffset: 0 !important; }
}
`;

/** One handwritten line on the notebook's right page, starting where the pencil tip rests. */
const INK_LINE = 'M180.5 66.4 c0.6 -0.8 1.2 -0.8 1.6 0 s0.8 0.6 1.5 0 s1 -0.9 1.7 0 s0.8 0.6 1.4 0 s0.9 -0.8 1.6 0 s0.8 0.5 1.5 0 s0.9 -0.8 1.6 0 s0.6 0.4 1.1 0';

/**
 * The payer response agent sitting on the edge of a card with a notebook on its lap, legs dangling
 * over the front: it writes two lines, then taps its pencil and thinks. Drawn to the card's width;
 * the card's top edge is at y = 68.
 */
export function WritingFlameCharacter({ className = '' }: { className?: string }) {
  const embers = [
    { x: 171, y: 8, rise: '1.9s', delay: '0.4s', drift: '-3px', r: 0.9 },
    { x: 185, y: 12, rise: '2.3s', delay: '1.3s', drift: '4px', r: 0.75 },
    { x: 178, y: 3, rise: '2.1s', delay: '2.2s', drift: '1px', r: 0.65 },
  ];
  const line = (className: string, offset: number) => (
    <g transform={`translate(0 ${offset}) rotate(-7.9 180.5 66.4)`}>
      <path d={INK_LINE} pathLength={1} className={className} stroke="#3b418f" strokeWidth="0.55" strokeLinecap="round" fill="none" />
    </g>
  );
  return (
    <svg viewBox="0 0 217 110" className={`fwl-root overflow-visible ${className}`} aria-hidden="true">
      <style>{WRITING_STYLES}</style>
      <defs>
        <radialGradient id="fwl-fire" cx="100" cy="122" r="100" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd86a" />
          <stop offset="0.3" stopColor="#ffab42" />
          <stop offset="0.55" stopColor="#ff7a30" />
          <stop offset="0.8" stopColor="#f24e2a" />
          <stop offset="1" stopColor="#c92a22" />
        </radialGradient>
        <linearGradient id="fwl-limb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffcf5c" />
          <stop offset="0.55" stopColor="#ff8a3a" />
          <stop offset="1" stopColor="#e2402c" />
        </linearGradient>
        <linearGradient id="fwl-skirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262a63" />
          <stop offset="1" stopColor="#3b418f" />
        </linearGradient>
        <radialGradient id="fwl-iris" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#7a3a16" />
          <stop offset="1" stopColor="#2a0d03" />
        </radialGradient>
        <linearGradient id="fwl-page" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#eef0f8" />
        </linearGradient>
        <radialGradient id="fwl-contact">
          <stop offset="0" stopColor="#0b1030" stopOpacity="0.22" />
          <stop offset="1" stopColor="#0b1030" stopOpacity="0" />
        </radialGradient>
        <filter id="fwl-blur" {...REGION}>
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <Goo id="fwl-goo" />
        <Volume
          id="fwl-fire3d"
          depth={4.5}
          shade={{ color: '#a3150f', opacity: 0.75, dx: -4, dy: -5 }}
          shine={{ strength: 0.4, tightness: 18, x: 70, y: 40, z: 130, color: '#ffe3a0' }}
          glow={{ blur: 7, opacity: 0.7 }}
          core={{ inset: 12, blur: 7, color: '#ffd76a' }}
        />
        <Volume
          id="fwl-limb3d"
          depth={1.4}
          shade={{ color: '#a3150f', opacity: 0.7, dx: -1.2, dy: -1 }}
          rim={{ color: '#fff0b0', opacity: 0.7, dx: 0.8, dy: 0.6 }}
          shine={{ strength: 0.35, tightness: 18, x: 170, y: 40, z: 60, color: '#fff1c4' }}
          glow={{ blur: 1.6, opacity: 0.5 }}
        />
        <Volume
          id="fwl-cloth3d"
          depth={1.8}
          shade={{ color: '#0a0c2a', opacity: 0.6, dx: -1.6, dy: -1.6 }}
          rim={{ color: '#ffb36b', opacity: 0.45, dx: 1, dy: 1 }}
          shine={{ strength: 0.25, tightness: 10, x: 170, y: 50, z: 50, color: '#c9d0ff' }}
        />
      </defs>

      <ellipse cx="178" cy="68" rx="20" ry="2.4" fill="url(#fwl-contact)" />

      <g className="fwl-leg-l">
        <path d="M173 68 C172.5 76 171 84 168.5 92 C172.5 85 175.5 77 176.8 68Z" fill="#0b1030" opacity="0.13" filter="url(#fwl-blur)" transform="translate(3 2)" />
        <g filter="url(#fwl-limb3d)">
          <path d="M173 68 C172.5 76 171 84 168.5 92 C172.5 85 175.5 77 176.8 68Z" fill="url(#fwl-limb)" />
        </g>
      </g>
      <g className="fwl-leg-r">
        <path d="M180.2 68 C181.5 77 184 85 187.5 92 C184.5 84 184 76 184 68Z" fill="#0b1030" opacity="0.13" filter="url(#fwl-blur)" transform="translate(3 2)" />
        <g filter="url(#fwl-limb3d)">
          <path d="M180.2 68 C181.5 77 184 85 187.5 92 C184.5 84 184 76 184 68Z" fill="url(#fwl-limb)" />
        </g>
      </g>

      <g transform="translate(180.5 66.4)">
        <g className="fwl-pencil">
          <g filter="url(#fwl-limb3d)">
            <path d="M2.25 -3.9 C-2 -6 -6 -7 -9.5 -9.5" stroke="url(#fwl-limb)" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          </g>
        </g>
      </g>

      <g filter="url(#fwl-limb3d)">
        <rect x="176.5" y="43" width="3" height="7" rx="1.5" fill="url(#fwl-limb)" />
        <path d="M171.5 49.5 Q178 46.5 184.5 49.5 L183.5 58 Q178 59.5 172.5 58Z" fill="url(#fwl-limb)" />
      </g>
      <g filter="url(#fwl-cloth3d)">
        <path d="M172.5 57 Q178 59 183.5 57 L189.5 67.5 Q178 70.5 166.5 67.5Z" fill="url(#fwl-skirt)" />
      </g>
      <path d="M176 58.6 L173.5 68.4 M178 59 L178 69 M180 58.6 L182.5 68.4" stroke="#141737" strokeWidth="0.5" opacity="0.45" />
      <g filter="url(#fwl-limb3d)">
        <path d="M172.5 50.5 C167.5 53.5 163.8 57.5 162 62.5" stroke="url(#fwl-limb)" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>

      <path d="M158.5 59.6 L178 61.9 L197.6 58.9 L198 67.7 L178 70.5 L158 68.1Z" fill="#262a63" />
      <path d="M160 59 L178 61 L178 69 L159.5 67Z" fill="url(#fwl-page)" />
      <path d="M178 61 L196 58.5 L196.5 66.5 L178 69Z" fill="url(#fwl-page)" />
      <path d="M178 61 L178 69" stroke="#c6cbe2" strokeWidth="0.6" />
      <path d="M162 61.6 L175.5 63.1 M162 63.8 L175.5 65.3 M162 66 L171 67" stroke="#b9bfdc" strokeWidth="0.6" strokeLinecap="round" />
      <g className="fwl-text">
        <g className="fwl-old-2">{line('', -4.4)}</g>
        <g className="fwl-old-1">{line('', -2.2)}</g>
        {line('fwl-ink fwl-ink-1', 0)}
        {line('fwl-ink fwl-ink-2', 0)}
      </g>

      <g filter="url(#fwl-limb3d)">
        <circle cx="161.4" cy="63.4" r="2.4" fill="#ffc24f" />
      </g>

      <g className="fwl-head">
        <g transform="translate(178 33) rotate(9) scale(0.38) translate(-100 -112)">
          <mask id="fwl-fire-shape" maskUnits="userSpaceOnUse" x="-40" y="-40" width="280" height="340">
            <g filter="url(#fwl-goo)">
              {PETALS.map((petal) => (
                <g key={petal.from} transform={`translate(${petal.x} ${petal.y}) rotate(${petal.to}) scale(${petal.sx} ${petal.sy})`}>
                  <path d={TONGUE} fill="#fff" className="fwl-tongue" style={{ ['--flicker' as string]: `${petal.flicker}s` }} />
                </g>
              ))}
              <circle cx={CENTER.x} cy={CENTER.y} r="35" fill="#fff" />
            </g>
          </mask>
          <g filter="url(#fwl-fire3d)">
            <rect x="-40" y="-40" width="280" height="340" fill="url(#fwl-fire)" mask="url(#fwl-fire-shape)" />
          </g>
          <path d="M82 103 Q88 99.5 94 102.5" stroke="#8a3412" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <path d="M106 102.5 Q112 99.5 118 103" stroke="#8a3412" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <g className="fwl-blink">
            <ellipse cx="88.5" cy="112" rx="5.6" ry="4.8" fill="#fff6e6" />
            <ellipse cx="111.5" cy="112" rx="5.6" ry="4.8" fill="#fff6e6" />
            <g className="fwl-eyes">
              <ellipse cx="88.5" cy="112" rx="3.4" ry="3.2" fill="url(#fwl-iris)" />
              <ellipse cx="111.5" cy="112" rx="3.4" ry="3.2" fill="url(#fwl-iris)" />
              <circle cx="89.8" cy="110.8" r="1.1" fill="#fff" />
              <circle cx="112.8" cy="110.8" r="1.1" fill="#fff" />
            </g>
            <path d="M82.6 110.6 Q88.5 105.6 94.4 110.2" stroke="#3a1405" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            <path d="M105.6 110.2 Q111.5 105.6 117.4 110.6" stroke="#3a1405" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          </g>
          <ellipse cx="81" cy="121" rx="4.5" ry="2.6" fill="#ff4a2e" opacity="0.4" />
          <ellipse cx="119" cy="121" rx="4.5" ry="2.6" fill="#ff4a2e" opacity="0.4" />
          <ellipse cx="106.5" cy="126.6" rx="2.8" ry="2.3" fill="#ff6b86" stroke="#7a2a0e" strokeWidth="0.9" />
          <path d="M94 124.2 Q100 126.6 107 124.2" stroke="#7a2a0e" strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      </g>

      {embers.map((ember) => (
        <circle
          key={ember.x}
          className="fwl-ember"
          cx={ember.x}
          cy={ember.y}
          r={ember.r}
          fill="#ffd27a"
          style={{ ['--rise' as string]: ember.rise, ['--delay' as string]: ember.delay, ['--drift' as string]: ember.drift }}
        />
      ))}

      <g transform="translate(180.5 66.4)">
        <g className="fwl-pencil">
          <g className="fwl-scribble">
            <g transform="rotate(30)">
              <path d="M0 0 L-0.5 -1.2 L0.5 -1.2Z" fill="#33333d" />
              <path d="M-0.5 -1.2 L-1.3 -3.4 L1.3 -3.4 L0.5 -1.2Z" fill="#f2c48d" />
              <rect x="-1.3" y="-12" width="2.6" height="8.6" fill="#ffc93a" />
              <path d="M0.4 -12 L0.4 -3.4" stroke="#e8a61c" strokeWidth="0.5" />
              <rect x="-1.3" y="-13.2" width="2.6" height="1.2" fill="#b8bcc8" />
              <rect x="-1.3" y="-15" width="2.6" height="1.9" rx="0.7" fill="#ff8fa3" />
            </g>
            <g filter="url(#fwl-limb3d)">
              <circle cx="2.25" cy="-3.9" r="2.5" fill="#ffc24f" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

function petalVars(petal: { from: number; to: number; x: number; y: number; sx: number; sy: number }): CSSProperties {
  return {
    ['--from' as string]: `${petal.from}deg`,
    ['--to' as string]: `${petal.to}deg`,
    ['--x' as string]: `${petal.x}px`,
    ['--y' as string]: `${petal.y}px`,
    ['--sx' as string]: petal.sx,
    ['--sy' as string]: petal.sy,
  };
}

/**
 * An agent as a character: a flower mark folds into a figure that waves hello. The payer response
 * agent is a flame, the drafting agent is water. Replays on demand.
 */
export default function AgentCharacter({ variant, className = '' }: { variant: 'flame' | 'water'; className?: string }) {
  const [take, setTake] = useState(0);
  return (
    <div className={`group relative ${className}`}>
      {variant === 'flame' ? <FlameCharacter key={take} /> : <WaterCharacter key={take} />}
      <button
        type="button"
        onClick={() => setTake((current) => current + 1)}
        aria-label="Replay the animation"
        title="Replay"
        className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-outline bg-white text-text-secondary opacity-0 shadow-sm transition-opacity hover:text-primary focus-visible:opacity-100 group-hover:opacity-100"
      >
        <RotateCcw className="h-3 w-3" strokeWidth={2} />
      </button>
    </div>
  );
}
