import { forwardRef, useImperativeHandle, useRef } from 'react';

export type DayNightDialUpdate = {
  body: 'sun' | 'moon' | 'none';
  progress: number;
  warmth: number;
  holding: boolean;
  opacity: number;
  dayNumber: number;
};

export type DayNightDialHandle = {
  update: (input: DayNightDialUpdate) => void;
};

const clamp01 = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const quarterPixel = (value: number) => Math.round(value * 4) / 4;
const SUN_ORANGE = [255, 138, 42] as const;
const SUN_YELLOW = [255, 210, 63] as const;
const sunColorAt = (warmth: number) => {
  const t = clamp01(warmth);
  const rgb = SUN_ORANGE.map((start, index) => Math.round(start + (SUN_YELLOW[index] - start) * t));
  return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
};

const DayNightDial = forwardRef<DayNightDialHandle>(function DayNightDial(_props, forwardedRef) {
  const rootRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const astroRef = useRef<SVGGElement>(null);
  const sunRef = useRef<SVGGElement>(null);
  const moonRef = useRef<SVGGElement>(null);
  const sunFillRef = useRef<SVGCircleElement>(null);
  const haloRef = useRef<SVGCircleElement>(null);
  const dayNumberRef = useRef<HTMLSpanElement>(null);
  const lastRef = useRef({
    transform: '',
    opacity: '',
    body: '',
    warmth: '',
    sky: '',
    holding: false,
    dayNumber: '',
    ariaLabel: '',
  });

  useImperativeHandle(forwardedRef, () => ({
    update(input) {
      const root = rootRef.current;
      const sky = skyRef.current;
      const astro = astroRef.current;
      const sun = sunRef.current;
      const moon = moonRef.current;
      const sunFill = sunFillRef.current;
      const dayNumber = dayNumberRef.current;
      if (!root || !sky || !astro || !sun || !moon || !sunFill || !dayNumber) return;

      const progress = clamp01(input.progress);
      const warmth = clamp01(input.warmth);
      const opacity = String(clamp01(input.opacity));
      const radius = 22;
      const center = 29;
      const angle = Math.PI * progress;
      const x = quarterPixel(center - radius * Math.cos(angle));
      const y = quarterPixel(center - radius * Math.sin(angle));
      const transform = `translate(${x} ${y})`;
      const body = input.body;
      const skyMode = body === 'none' || (body === 'moon' && (progress > 0.5001 || input.opacity < 0.999))
        || (body === 'sun' && input.opacity < 0.999) ? 'dawn' : body === 'moon' ? 'night' : 'day';
      const ariaPhase = skyMode === 'dawn' ? 'amanhecendo' : skyMode === 'night' ? 'noite' : 'dia';
      const ariaLabel = `Dia ${Math.max(0, Math.floor(input.dayNumber))}, ${ariaPhase}`;
      const last = lastRef.current;

      if (last.transform !== transform) {
        astro.setAttribute('transform', transform);
        last.transform = transform;
      }
      if (last.opacity !== opacity) {
        astro.setAttribute('opacity', opacity);
        last.opacity = opacity;
      }
      if (last.body !== body) {
        sun.setAttribute('display', body === 'sun' ? 'inline' : 'none');
        moon.setAttribute('display', body === 'moon' ? 'inline' : 'none');
        root.dataset.body = body;
        last.body = body;
      }
      const sunColor = sunColorAt(warmth);
      if (last.warmth !== sunColor) {
        sunFill.setAttribute('fill', sunColor);
        last.warmth = sunColor;
      }
      if (last.sky !== skyMode) {
        sky.dataset.mode = skyMode;
        last.sky = skyMode;
      }
      if (last.holding !== input.holding) {
        root.classList.toggle('is-holding', input.holding);
        last.holding = input.holding;
      }
      const nextDayNumber = String(Math.max(0, Math.floor(input.dayNumber)));
      if (last.dayNumber !== nextDayNumber) {
        dayNumber.textContent = nextDayNumber;
        last.dayNumber = nextDayNumber;
      }
      if (last.ariaLabel !== ariaLabel) {
        root.setAttribute('aria-label', ariaLabel);
        last.ariaLabel = ariaLabel;
      }
    },
  }), []);

  return (
    <div ref={rootRef} className="day-night-dial" data-body="none" role="img" aria-label="Relógio dia e noite">
      <div ref={skyRef} className="day-night-dial__sky" data-mode="day">
        <i className="day-night-dial__star day-night-dial__star--one" />
        <i className="day-night-dial__star day-night-dial__star--two" />
        <i className="day-night-dial__star day-night-dial__star--three" />
      </div>
      <svg className="day-night-dial__astro" viewBox="0 0 58 58" aria-hidden="true">
        <defs>
          <clipPath id="day-night-dial-sky-clip">
            <path d="M0 29 A29 29 0 0 1 58 29 Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#day-night-dial-sky-clip)">
          <g ref={astroRef} transform="translate(7 29)" opacity="0">
            <circle ref={haloRef} className="day-night-dial__halo" cx="0" cy="0" r="10" />
            <g ref={sunRef} display="none">
              <circle cx="0" cy="0" r="6.5" fill="#ff8a2a" />
              <circle ref={sunFillRef} cx="0" cy="0" r="5.6" fill="#ff8a2a" />
            </g>
            <g ref={moonRef} display="none">
              <path d="M0 -7.5 A7.5 7.5 0 1 0 0 7.5 A5.7 7.5 0 0 1 0 -7.5Z" fill="#e8ecff" />
              <circle cx="-2.7" cy="-2.4" r="0.7" fill="#fff" opacity="0.75" />
            </g>
          </g>
        </g>
      </svg>
      <div className="day-night-dial__horizon" aria-hidden="true" />
      <div className="day-night-dial__lower" aria-hidden="true">
        <span ref={dayNumberRef}>0</span>
      </div>
    </div>
  );
});

export default DayNightDial;
